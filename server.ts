import express from "express";
import http from "node:http";
import path from "path";
import fs from "fs";
import zlib from "node:zlib";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { v1Router } from "./server/routes/v1Router";
import { adaptiveExperienceRouter } from "./server/routes/adaptiveExperienceRouter";
import { getRobotsTxt, getSitemapXml, getSitemapXmlAsync, getLlmsTxtAsync, getBlogRssXmlAsync, getSecurityTxt, renderStorefrontSeoPage, renderStorefrontSeoPageAsync, getSiteUrl } from "./server/seoEngine";
import { cmsRouter } from "./server/cmsApi";
import { podcastRouter } from "./server/routes/podcastRouter";
import { mediaRouter, uploadsDir } from "./server/mediaHandler";
import { initCmsDatabase, listAllDocuments } from "./server/db/cmsDb";
import { initAdminAuth, apiAccessGuard, adminPageGuard, clearAdminSession, handleBootstrapClaim, isPublicApiRoute } from "./server/security/adminAuth";
import { publicRateLimiter } from "./server/security/rateLimit";
import { processDueScheduledSocialPosts } from "./server/services/socialPublishService";
import { startPodcastWorkerLoop } from "./server/services/podcastStudioService";
import { startWatchlistSchedulerLoop, stopWatchlistSchedulerLoop } from "./server/services/watchlistHunterService";

import { outboxProcessor, CommerceDB } from "./server/db";
import { startDatabaseBackupScheduler } from "./server/services/databaseBackupScheduler";

dotenv.config();

async function startServer() {
  // Fail fast if administrator credentials are missing or weak (production) before opening any port.
  initAdminAuth();
  const backupScheduler = startDatabaseBackupScheduler(uploadsDir);

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));
  const server = http.createServer(app);
  const cliPortIdx = process.argv.indexOf("--port");
  const cliPort = cliPortIdx !== -1 ? parseInt(process.argv[cliPortIdx + 1] || "", 10) : NaN;
  const PORT = Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : process.env.PORT
    ? parseInt(process.env.PORT, 10)
    : 3000;

  app.use(express.json({ limit: "10mb" }));

  // Lightweight HTTP Gzip Compression for JSON & Text Responses (Zero extra dependency, preserves SSE streams)
  app.use((req, res, next) => {
    if (req.path.includes("/notifications/stream")) {
      return next();
    }
    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    if (!acceptEncoding.includes("gzip")) {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = (body: any) => {
      try {
        const jsonStr = JSON.stringify(body);
        if (jsonStr.length < 1024) {
          return origJson(body);
        }
        const compressed = zlib.gzipSync(Buffer.from(jsonStr, "utf-8"));
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        return res.send(compressed);
      } catch {
        return origJson(body);
      }
    };
    next();
  });

  // Security, CSP & Scoped Asset Cache Headers Middleware
  app.use((req, res, next) => {
    const isProd = process.env.NODE_ENV === "production";
    const isStrictProd = process.env.STRICT_PRODUCTION_ENV === "true";
    const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
    const isAiStudioOrLocal =
      !isProd ||
      !isStrictProd ||
      forwardedHost.includes(".run.app") ||
      forwardedHost.includes("googleusercontent.com") ||
      forwardedHost.includes("aistudio") ||
      forwardedHost.startsWith("localhost") ||
      forwardedHost.startsWith("127.0.0.1");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!isAiStudioOrLocal) {
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
    }
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (!req.path.startsWith("/api/podcast/oauth/") && !req.path.startsWith("/api/v1/podcast/oauth/")) {
      const scriptSrc = isProd ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
      const connectSrc = isProd ? "connect-src 'self' https:" : "connect-src 'self' https: ws: wss:";
      const frameAncestorsDirective = isAiStudioOrLocal ? "" : " frame-ancestors 'self';";
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: blob:; font-src 'self' data:; media-src 'self' data: https: blob:; ${connectSrc}; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://www.aparat.com; object-src 'none';${frameAncestorsDirective} base-uri 'self'; form-action 'self'`
      );
    }
    if (isProd) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    if (/^\/assets\/.*-[a-zA-Z0-9_-]{6,}\.(js|css|webp|woff2|svg|png|jpg)$/i.test(req.path)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else if (/\.(webp|woff2|svg)$/i.test(req.path)) {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }
    next();
  });

  // Uploaded media (persistent disk in production). Falls through to dist/ for build-time assets.
  app.use("/uploads", express.static(uploadsDir, { maxAge: "30d", index: false }));

  // CSRF defense-in-depth: reject cross-site cookie-authenticated mutations on admin endpoints
  app.use("/api", (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      return next();
    }
    if (isPublicApiRoute(method, req.path)) {
      return next();
    }
    const usesHeaderToken = Boolean(req.headers.authorization || req.headers["x-admin-token"]);
    if (!usesHeaderToken && req.headers.cookie?.includes("gordiyeh_admin_session=")) {
      const sourceOrigin = req.headers.origin || req.headers.referer;
      const host = req.get("host");
      if (sourceOrigin && host) {
        try {
          if (new URL(String(sourceOrigin)).host !== host) {
            return res.status(403).json({ error: "CSRF validation failed: origin mismatch" });
          }
        } catch {
          return res.status(403).json({ error: "CSRF validation failed: invalid origin header" });
        }
      }
    }
    next();
  });

  // Deny-by-default API policy + rate limiter for public endpoints
  app.use("/api", apiAccessGuard);
  app.use("/api", publicRateLimiter);
  app.post("/api/admin/bootstrap-claim", handleBootstrapClaim);
  app.post("/api/admin/logout", (_req, res) => {
    clearAdminSession(res);
    res.json({ success: true });
  });

  // Commerce OS Modular Monolith Architecture:
  // 1. Versioned Primary API: /api/v1/*
  // 2. Backward Compatibility Alias: /api/* (supports existing clients & E2E test suites)
  app.use("/api/v1", adaptiveExperienceRouter);
  app.use("/api", adaptiveExperienceRouter);
  app.use("/api/v1", v1Router);
  app.use("/api", v1Router);

  // 3. CMS & Media Asset Endpoints
  app.use("/api/admin/media", mediaRouter);
  app.use("/api/v1/admin/media", mediaRouter);
  app.use("/api", cmsRouter);
  app.use("/api/v1", cmsRouter);
  app.use("/api/v1/podcast", podcastRouter);
  app.use("/api/podcast", podcastRouter);

  // 9. SEO & Crawler Endpoints: robots.txt
  app.get("/robots.txt", (req, res) => {
    const siteUrl = getSiteUrl(req);
    res.type("text/plain; charset=utf-8").send(getRobotsTxt(siteUrl));
  });

  // 10. Dynamic XML Sitemap (Products, Categories, Blog, Pages) with SWR Caching
  app.get("/sitemap.xml", async (req, res) => {
    try {
      const siteUrl = getSiteUrl(req);
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400");
      const sitemapXml = await getSitemapXmlAsync(siteUrl);
      res.send(sitemapXml);
    } catch (err) {
      const fallbackUrl = getSiteUrl(req);
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400");
      res.send(getSitemapXml(fallbackUrl));
    }
  });

  // 10b. LLM Discovery Guides (llms.txt & llms-full.txt) + Blog RSS + RFC 9116 security.txt
  app.get(["/llms.txt", "/.well-known/llms.txt"], async (req, res) => {
    try {
      const siteUrl = getSiteUrl(req);
      const txt = await getLlmsTxtAsync(siteUrl, false);
      res.setHeader("Cache-Control", "public, max-age=1800");
      res.type("text/plain; charset=utf-8").send(txt);
    } catch {
      res.status(500).type("text/plain; charset=utf-8").send("# Gordiyeh Store\n");
    }
  });

  app.get("/llms-full.txt", async (req, res) => {
    try {
      const siteUrl = getSiteUrl(req);
      const txt = await getLlmsTxtAsync(siteUrl, true);
      res.setHeader("Cache-Control", "public, max-age=1800");
      res.type("text/plain; charset=utf-8").send(txt);
    } catch {
      res.status(500).type("text/plain; charset=utf-8").send("# Gordiyeh Store\n");
    }
  });

  app.get("/blog/rss.xml", async (req, res) => {
    try {
      const siteUrl = getSiteUrl(req);
      const rssXml = await getBlogRssXmlAsync(siteUrl);
      res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(rssXml);
    } catch {
      res.status(500).type("text/plain; charset=utf-8").send("Failed to generate blog RSS");
    }
  });

  app.get("/.well-known/security.txt", (req, res) => {
    const siteUrl = getSiteUrl(req);
    res.type("text/plain; charset=utf-8").send(getSecurityTxt(siteUrl));
  });

  // Vite middleware for development
  let vite: any = null;
  if (process.env.NODE_ENV !== "production") {
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server },
      },
      appType: "custom",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    const gzipStaticCache = new Map<string, { data: Buffer; mime: string }>();
    const COMPRESS_MIME_MAP: Record<string, string> = {
      ".js": "application/javascript; charset=utf-8",
      ".mjs": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".txt": "text/plain; charset=utf-8",
      ".xml": "application/xml; charset=utf-8",
    };

    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      const acceptEncoding = String(req.headers["accept-encoding"] || "");
      if (!acceptEncoding.includes("gzip")) return next();
      const ext = path.extname(req.path).toLowerCase();
      const mime = COMPRESS_MIME_MAP[ext];
      if (!mime) return next();

      const relPath = req.path.replace(/^\/+/, "");
      if (!relPath || relPath.includes("..")) return next();
      const absFile = path.resolve(distPath, relPath);
      if (!absFile.startsWith(distPath + path.sep)) return next();

      try {
        let cached = gzipStaticCache.get(absFile);
        if (!cached) {
          if (!fs.existsSync(absFile)) return next();
          const stat = fs.statSync(absFile);
          if (!stat.isFile() || stat.size < 1024) return next();
          const rawBuf = fs.readFileSync(absFile);
          cached = { data: zlib.gzipSync(rawBuf, { level: 6 }), mime };
          if (gzipStaticCache.size < 250) {
            gzipStaticCache.set(absFile, cached);
          }
        }
        res.setHeader("Content-Type", cached.mime);
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        if (/^\/assets\/.*-[a-zA-Z0-9_-]{6,}\.(js|css|svg)$/i.test(req.path)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.setHeader("Cache-Control", "public, max-age=86400");
        }
        return res.status(200).send(cached.data);
      } catch {
        return next();
      }
    });

    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (/[/\\]assets[/\\].*-[a-zA-Z0-9_-]{6,}\.(js|css|woff2|webp|svg|png|jpg)$/i.test(filePath)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "public, max-age=86400");
          }
        },
      })
    );
  }

  // Protected Admin & Tasks route guard: HTTP Basic login (ADMIN_PASSWORD) -> signed session cookie.
  app.use(["/admin", "/tasks"], adminPageGuard);

  // 11. Server-Side Rendering (SSR) & SEO Meta Injection for Public Storefront
  app.get("*", async (req, res, next) => {
    const url = req.originalUrl;

    // Skip API, Vite internal assets, and static files with extensions
    if (url.startsWith("/api") || url.startsWith("/@") || (url.includes(".") && !url.endsWith(".html"))) {
      return next();
    }

    try {
      const baseUrl = getSiteUrl(req);
      const urlPath = req.path;

      const resolveHtmlTemplatePath = () => {
        if (process.env.NODE_ENV === "production") {
          const distTpl = path.join(process.cwd(), "dist", "index.html");
          if (fs.existsSync(distTpl)) return distTpl;
        }
        return path.join(process.cwd(), "index.html");
      };

      // Admin panel stays client-rendered
      if (urlPath.startsWith("/admin")) {
        let template = fs.readFileSync(resolveHtmlTemplatePath(), "utf-8");
        if (vite) {
          template = await vite.transformIndexHtml(url, template);
        }
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        return res.status(200).send(template);
      }

      // Storefront SSR & SEO Render
      let rawTemplate = fs.readFileSync(resolveHtmlTemplatePath(), "utf-8");

      const seoResult = await renderStorefrontSeoPageAsync(urlPath, req.query, baseUrl, rawTemplate);

      // Handle 301 Redirects (keep path-relative to avoid leaking internal proxy host like localhost:3000)
      if (seoResult.status === 301 && seoResult.redirectUrl) {
        return res.redirect(301, seoResult.redirectUrl);
      }

      // Set X-Robots-Tag for noindex or 404 pages
      if (seoResult.isNoindex || seoResult.status === 404) {
        res.setHeader("X-Robots-Tag", seoResult.status === 404 ? "noindex, follow" : "noindex, nofollow");
      }

      let finalHtml = seoResult.html;
      if (vite) {
        finalHtml = await vite.transformIndexHtml(url, finalHtml);
      }

      const acceptEncoding = String(req.headers["accept-encoding"] || "");
      if (acceptEncoding.includes("gzip") && finalHtml.length >= 1024) {
        const compressed = zlib.gzipSync(Buffer.from(finalHtml, "utf-8"), { level: 6 });
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        return res.status(seoResult.status).send(compressed);
      }

      return res.status(seoResult.status).send(finalHtml);
    } catch (err: any) {
      console.error("SSR rendering error:", err);
      return res.status(500).send("Server Error");
    }
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Commerce OS Brain server listening on http://0.0.0.0:${PORT}`);

    // Initialize CMS DB & background workers asynchronously so HTTP port binds immediately
    initCmsDatabase().catch((err: any) => {
      console.error("[CMS:DB] Async initialization error:", err?.message || err);
    });

    outboxProcessor.start(3000);

    try {
      CommerceDB.expireUnpaidOrders(30);
      const recoveredJobs = CommerceDB.recoverInterruptedPodcastJobs();
      if (recoveredJobs > 0) {
        console.log(`[PodcastJobs] Recovered ${recoveredJobs} interrupted jobs on startup.`);
      }
      startPodcastWorkerLoop(async (articleId, slug) => {
        try {
          const docs = await listAllDocuments("article", true);
          return docs.find((d) => d.id === articleId || d.slug === slug) || null;
        } catch {
          return null;
        }
      }, 3000);
      startWatchlistSchedulerLoop(60_000);
    } catch (err: any) {
      console.error("[OrderExpiry] Initial sweep error:", err?.message || err);
    }
  });

  const socialSchedulerTimer = setInterval(() => {
    processDueScheduledSocialPosts().catch((err) => {
      console.error("[SocialScheduler] Tick error:", err?.message || err);
    });
  }, 30000);

  const orderExpiryTimer = setInterval(() => {
    try {
      CommerceDB.expireUnpaidOrders(30);
    } catch (err: any) {
      console.error("[OrderExpiry] Tick error:", err?.message || err);
    }
  }, 60_000);

  // Graceful shutdown handling (Gate 4 & Gate 8)
  const shutdown = () => {
    console.log("Initiating graceful shutdown: stopping outbox worker and closing server...");
    clearInterval(socialSchedulerTimer);
    clearInterval(orderExpiryTimer);
    stopWatchlistSchedulerLoop();
    backupScheduler.stop();
    outboxProcessor.stop();
    const forceExit = setTimeout(() => {
      console.warn("Graceful shutdown timed out; exiting.");
      process.exit(0);
    }, 5000);
    forceExit.unref();
    server.close(() => {
      console.log("Server stopped successfully.");
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer();
