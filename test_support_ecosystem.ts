/**
 * test_support_ecosystem.ts — Comprehensive Verification Suite for Gordiyeh Support, AI Guardrails,
 * Multimodal Attachments, Human Handoff, Owner Decisions, Legal Docs & Cookie Consent.
 *
 * Runs completely standalone against an isolated /tmp SQLite database + attachment directory
 * and a freshly spawned local HTTP server on an ephemeral port.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import sharp from "sharp";
import { assertSafeTestEnvironment } from "./test_support_auth";

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("Could not allocate ephemeral port")));
      }
    });
  });
}

async function waitForServerReady(baseUrl: string, timeoutMs = 25000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/settings/store-features`);
      if (res.ok) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} failed to become ready within ${timeoutMs}ms`);
}

function spawnServerProcess(envOverrides: Record<string, string>): {
  proc: ChildProcess;
  getLogs: () => string;
} {
  let logs = "";
  const tsxBin = path.join(process.cwd(), "node_modules", ".bin", "tsx");
  const cmd = fs.existsSync(tsxBin) ? tsxBin : "npx";
  const args = fs.existsSync(tsxBin) ? ["server.ts"] : ["tsx", "server.ts"];
  const proc = spawn(cmd, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...envOverrides },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", (chunk) => {
    logs += chunk.toString("utf8");
  });
  proc.stderr?.on("data", (chunk) => {
    logs += chunk.toString("utf8");
  });
  return { proc, getLogs: () => logs };
}

async function stopServerProcess(proc: ChildProcess | null): Promise<void> {
  if (!proc || proc.exitCode !== null) return;
  const pid = proc.pid;
  const killGroup = (sig: NodeJS.Signals) => {
    try {
      if (pid) process.kill(-pid, sig);
    } catch {
      try {
        proc.kill(sig);
      } catch {
        // already exited
      }
    }
  };
  killGroup("SIGTERM");
  await new Promise<void>((resolve) => {
    const t = setTimeout(() => {
      if (proc.exitCode === null) killGroup("SIGKILL");
      resolve();
    }, 3000);
    proc.once("exit", () => {
      clearTimeout(t);
      resolve();
    });
  });
}

let passedCount = 0;
let failedCount = 0;

function check(cond: boolean, label: string, detail?: string) {
  if (cond) {
    passedCount += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failedCount += 1;
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function runSuite() {
  if (!process.env.NODE_ENV) {
    process.env.NODE_ENV = "test";
  }
  assertSafeTestEnvironment();

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gordiyeh-support-test-"));
  const dbPath = path.join(tempDir, "commerce.db");
  const dataDir = path.join(tempDir, "data");
  const attachmentsDir = path.join(tempDir, "support_attachments");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(attachmentsDir, { recursive: true });

  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const adminSecret = "test_support_admin_secret_" + crypto.randomBytes(16).toString("hex");
  const adminPassword = "TestOwnerPassword#2026!";
  const encKey = crypto.randomBytes(32).toString("hex");

  const { proc, getLogs } = spawnServerProcess({
    NODE_ENV: "test",
    PORT: String(port),
    COMMERCE_DB_PATH: dbPath,
    GORDIYEH_DATA_DIR: dataDir,
    SUPPORT_ATTACHMENTS_DIR: attachmentsDir,
    ADMIN_SECRET_KEY: adminSecret,
    ADMIN_PASSWORD: adminPassword,
    DB_ENCRYPTION_KEY: encKey,
    GEMINI_API_KEY: "", // Explicitly blank to test deterministic & honest fallbacks deterministically
  });

  const adminHeaders = (extra: Record<string, string> = {}) => ({
    ...extra,
    Authorization: `Bearer ${adminSecret}`,
  });

  try {
    await waitForServerReady(baseUrl);
    console.log(`Server started for Support Ecosystem tests at ${baseUrl}\n`);

    // ---------------------------------------------------------
    // 1. Analytics Zero-State Honesty (before any tickets/responses)
    // ---------------------------------------------------------
    console.log("1. Analytics Zero-State Honesty");
    {
      const r = await fetch(`${baseUrl}/api/v1/admin/support/analytics`, { headers: adminHeaders() });
      const data = await r.json();
      check(r.status === 200 && data.success === true, "GET /admin/support/analytics returns 200");
      check(data.analytics.firstResponseSampleSize === 0, "Zero-state firstResponseSampleSize === 0");
      check(data.analytics.avgFirstResponseMinutes === null, "Zero-state avgFirstResponseMinutes === null (never fabricated)");
    }

    // ---------------------------------------------------------
    // 2. Legal Documents, Versioning, Customer Register Consents & Cookie Preferences
    // ---------------------------------------------------------
    console.log("\n2. Legal Documents, Versioning, Registration Consents & Cookie Consent");
    {
      const rList = await fetch(`${baseUrl}/api/v1/legal/documents`);
      const listData = await rList.json();
      const slugs = (listData.documents || []).map((d: any) => d.slug);
      check(rList.status === 200 && slugs.includes("terms") && slugs.includes("privacy") && slugs.includes("cookies"), "Seeded terms, privacy, and cookies documents exist");

      const rTerms = await fetch(`${baseUrl}/api/v1/legal/documents/terms`);
      const termsData = await rTerms.json();
      check(rTerms.status === 200 && termsData.document?.version === "1.0.0", "Terms document defaults to version 1.0.0");

      const rUpdate = await fetch(`${baseUrl}/api/v1/admin/legal/documents/terms`, {
        method: "PUT",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          title: termsData.document.title,
          summary: termsData.document.summary,
          sections: termsData.document.sections,
          changeNote: "نسخه آزمون مستندسازی حقوقی",
          version: "1.0.1",
        }),
      });
      const updatedTerms = await rUpdate.json();
      check(
        rUpdate.status === 200 &&
          updatedTerms.document?.version === "1.0.1" &&
          Array.isArray(updatedTerms.document?.versions) &&
          updatedTerms.document.versions.length >= 2,
        "Admin legal document update creates new version 1.0.1 & preserves history"
      );

      // Registration validation
      const regFailTerms = await fetch(`${baseUrl}/api/v1/customer/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "09120001122", acceptTerms: false, acceptPrivacy: true }),
      });
      check(regFailTerms.status === 400, "Customer register rejects acceptTerms: false");

      const regFailPrivacy = await fetch(`${baseUrl}/api/v1/customer/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "09120001122", acceptTerms: true, acceptPrivacy: false }),
      });
      check(regFailPrivacy.status === 400, "Customer register rejects acceptPrivacy: false");

      const regOk = await fetch(`${baseUrl}/api/v1/customer/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: "09120001122",
          fullName: "سارا محمدی",
          acceptTerms: true,
          acceptPrivacy: true,
          acceptMarketingSms: true,
          acceptMarketingEmail: false,
        }),
      });
      const regData = await regOk.json();
      const cs = regData.consents || {};
      const histCats = (cs.history || []).map((c: any) => `${c.category}:${c.accepted}`);
      check(
        regOk.status === 201 &&
          cs.termsAccepted === true &&
          cs.privacyAccepted === true &&
          cs.marketingSms === true &&
          cs.marketingEmail === false &&
          histCats.includes("TERMS_OF_USE:true") &&
          histCats.includes("PRIVACY_NECESSARY:true"),
        "Customer register persists all 4 explicit consent statuses accurately"
      );

      const cookieRes = await fetch(`${baseUrl}/api/v1/privacy/cookie-consent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId: "usr_cookie_test_123456", analytics: true, advertising: false }),
      });
      const cookieData = await cookieRes.json();
      check(
        cookieRes.status === 200 &&
          cookieData.preferences?.essential === true &&
          cookieData.preferences?.analytics === true &&
          cookieData.preferences?.advertising === false,
        "POST /privacy/cookie-consent records essential + granular opt-in/out"
      );
    }

    // ---------------------------------------------------------
    // 3. Support Chat: Escalation, Decline Cooldown, Anti-Repetition, Closure & Dissatisfaction
    // ---------------------------------------------------------
    console.log("\n3. Conversation Flow, Escalation Discipline, Dissatisfaction & Closure");
    const visitorA = "usr_support_visitor_alpha01";
    const sessionA = "sess_alpha_001";
    {
      // Turn 1: normal question -> should NOT escalate prematurely
      const r1 = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          message: "سلام، راهنمای گارانتی و ارسال چطور است؟",
          chatHistory: [],
        }),
      });
      const d1 = await r1.json();
      check(r1.status === 200 && !d1.escalationOffer && !d1.operatorRequested, "Normal turn 1 does not prematurely escalate");

      // Direct human request -> immediate bypass
      const rDirect = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          message: "اپراتور انسانی می‌خوام لطفاً وصل کنید",
          chatHistory: [],
        }),
      });
      const dDirect = await rDirect.json();
      check(
        rDirect.status === 200 && dDirect.operatorRequested === true && dDirect.handoffMode === "OFFLINE_TICKET" && Boolean(dDirect.ticket?.ticketNumber),
        "Direct human request bypasses troubleshooting immediately & creates offline handoff ticket when offline"
      );

      // Constructive criticism -> level === NONE
      const rConstructive = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "بنظرم توضیحاتش می‌تونست کامل‌تر باشه و عکس بیشتری بذارید",
          chatHistory: [],
        }),
      });
      const dConst = await rConstructive.json();
      check(
        rConstructive.status === 200 && dConst.dissatisfaction?.level === "NONE",
        "Constructive criticism is NOT falsely flagged as dissatisfaction (level === NONE)"
      );

      // Serious dissatisfaction WITHOUT word 'شکایت'
      const rSerious = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "اصلاً راضی نیستم، پولم هدر رفت",
          chatHistory: [
            { sender: "user", text: "مشکل دارم" },
            { sender: "bot", text: "چطور می‌تونم کمکتون کنم؟" },
          ],
        }),
      });
      const dSerious = await rSerious.json();
      check(
        rSerious.status === 200 && dSerious.dissatisfaction?.level === "SERIOUS" && Boolean(dSerious.escalationOffer),
        "Serious dissatisfaction without 'شکایت' detected accurately & offers optional escalation on turn >= 2"
      );

      // Persist session with flowState and test DECLINE_ESCALATION cooldown
      const declineRes = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          action: "DECLINE_ESCALATION",
          message: "نه، با خودت ادامه میدم",
        }),
      });
      const dDecline = await declineRes.json();
      check(declineRes.status === 200 && dDecline.escalationOffer === null, "DECLINE_ESCALATION suppresses escalationOffer");

      // Save session state so next call loads escalationDeclinedAtTurn
      await fetch(`${baseUrl}/api/v1/support/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sessionA,
          visitorId: visitorA,
          status: "ACTIVE",
          flowState: dDecline.flowState,
          messages: [
            { id: "m1", sender: "user", text: "اصلاً راضی نیستم، پولم هدر رفت" },
            { id: "m2", sender: "bot", text: dSerious.reply },
          ],
        }),
      });

      const cooldownTurn = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          message: "هنوز کار نمی‌کنه",
        }),
      });
      const dCooldown = await cooldownTurn.json();
      check(cooldownTurn.status === 200 && dCooldown.escalationOffer === null, "Escalation offer remains suppressed during 4-turn decline cooldown");

      // Anti-repetition check (simulate identical bot reply history)
      const generic1 = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "سوال متفرقه تست ضد تکرار",
          chatHistory: [],
        }),
      });
      const dGeneric1 = await generic1.json();
      const repeatCheck = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "سوال متفرقه تست ضد تکرار دوباره",
          chatHistory: [
            { sender: "user", text: "سوال متفرقه تست ضد تکرار" },
            { sender: "bot", text: dGeneric1.reply },
          ],
        }),
      });
      const dRepeat = await repeatCheck.json();
      check(
        repeatCheck.status === 200 && dRepeat.reply !== dGeneric1.reply && dRepeat.reply.includes("پاسخ تکراری"),
        "Anti-repetition guard changes strategy when bot would repeat previous response"
      );

      // Closure intent
      const closureRes = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "مشکلم کامل حل شد، ممنون خداحافظ",
        }),
      });
      const dClose = await closureRes.json();
      check(closureRes.status === 200 && dClose.conversationClosed === true && dClose.suggestedStatus === "RESOLVED", "Closure intent closes conversation gracefully");
    }

    // ---------------------------------------------------------
    // 4. Support Problem Reports (All 6 Categories + Dedup + Admin Review)
    // ---------------------------------------------------------
    console.log("\n4. Support Error/Issue Reports (All 6 Categories + Dedup + Admin Review)");
    {
      const categories = [
        "INCORRECT_ANSWER",
        "TECHNICAL_ERROR",
        "OFFENSIVE_OR_INAPPROPRIATE",
        "REPEATED_OR_IRRELEVANT",
        "WRONG_PRODUCT_OR_ORDER_INFO",
        "OTHER",
      ];
      let firstReportId = "";
      for (const cat of categories) {
        const res = await fetch(`${baseUrl}/api/v1/support/reports`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorId: visitorA,
            sessionId: sessionA,
            category: cat,
            note: `گزارش آزمایشی برای دسته ${cat}`,
            idempotencyKey: `idem_rpt_${cat}`,
          }),
        });
        const body = await res.json();
        check(res.status === 201 && body.created === true && String(body.report?.id || "").startsWith("RPT-"), `Report created for category ${cat}`);
        if (!firstReportId) firstReportId = body.report?.id;
      }

      // Duplicate idempotency key check
      const dupRes = await fetch(`${baseUrl}/api/v1/support/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          category: "INCORRECT_ANSWER",
          note: "گزارش آزمایشی برای دسته INCORRECT_ANSWER",
          idempotencyKey: "idem_rpt_INCORRECT_ANSWER",
        }),
      });
      const dupBody = await dupRes.json();
      check(dupRes.status === 200 && dupBody.created === false && dupBody.report?.id === firstReportId, "Duplicate report submission deduplicated safely");

      const patchRes = await fetch(`${baseUrl}/api/v1/admin/support/reports/${firstReportId}`, {
        method: "PATCH",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          status: "RESOLVED",
          internalNotes: "بررسی شد",
          correctiveAction: "به‌روزرسانی دانش پایه",
        }),
      });
      const patchBody = await patchRes.json();
      check(patchRes.status === 200 && patchBody.report?.status === "RESOLVED", "Admin can review & resolve support reports");
    }

    // ---------------------------------------------------------
    // 5. Multimodal Image Upload Security & Honest Fallback
    // ---------------------------------------------------------
    console.log("\n5. Image Upload Validation, Auth Isolation & Honest Vision Fallback");
    {
      const validPng = await sharp({
        create: { width: 32, height: 32, channels: 3, background: { r: 100, g: 140, b: 90 } },
      })
        .png()
        .toBuffer();

      const formOk = new FormData();
      formOk.append("visitorId", visitorA);
      formOk.append("sessionId", sessionA);
      formOk.append("image", new Blob([validPng], { type: "image/png" }), "damage.png");
      const upOk = await fetch(`${baseUrl}/api/v1/support/attachments`, { method: "POST", body: formOk });
      const upData = await upOk.json();
      const attId = upData.attachment?.id;
      check(upOk.status === 201 && Boolean(attId), "Valid PNG upload succeeds & stores metadata");

      // Spoofed MIME with non-image bytes -> reject
      const spoofForm = new FormData();
      spoofForm.append("visitorId", visitorA);
      spoofForm.append("image", new Blob([Buffer.from("<html><script>alert(1)</script></html>")], { type: "image/png" }), "evil.png");
      const upSpoof = await fetch(`${baseUrl}/api/v1/support/attachments`, { method: "POST", body: spoofForm });
      check(upSpoof.status === 400, "Spoofed MIME / fake magic-bytes file rejected with 400");

      // Oversized payload > 5MB -> reject
      const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 128, 0xab);
      const bigForm = new FormData();
      bigForm.append("visitorId", visitorA);
      bigForm.append("image", new Blob([bigBuf], { type: "image/png" }), "huge.png");
      const upBig = await fetch(`${baseUrl}/api/v1/support/attachments`, { method: "POST", body: bigForm });
      check(upBig.status === 400, "Oversized (>5MB) attachment rejected with 400");

      // Cross-user isolation
      const otherGet = await fetch(`${baseUrl}/api/v1/support/attachments/${attId}?visitorId=usr_intruder_99999999`);
      check(otherGet.status === 403 || otherGet.status === 401, "Cross-user attachment download blocked");

      const ownerGet = await fetch(`${baseUrl}/api/v1/support/attachments/${attId}?visitorId=${visitorA}`);
      check(ownerGet.status === 200, "Owner attachment download succeeds");

      const adminGet = await fetch(`${baseUrl}/api/v1/support/attachments/${attId}`, { headers: adminHeaders() });
      check(adminGet.status === 200, "Admin attachment download succeeds");

      // Send image to chat with blank GEMINI_API_KEY -> must NOT claim image was analyzed
      const chatImg = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          message: "این عکس شکستگی بسته است",
          attachmentIds: [attId],
        }),
      });
      const dImg = await chatImg.json();
      check(
        chatImg.status === 200 && dImg.visionAnalyzed === false && Boolean(dImg.visionUnavailableReason),
        "Without GEMINI_API_KEY, chat reports visionAnalyzed=false & honest visionUnavailableReason"
      );
    }

    // ---------------------------------------------------------
    // 6. Live Availability, Context Transfer & All 6 Ticket Statuses
    // ---------------------------------------------------------
    console.log("\n6. Live Agent Availability, Context Handoff & Ticket Status Lifecycle");
    {
      const availOff = await (await fetch(`${baseUrl}/api/v1/support/availability`)).json();
      check(availOff.liveAvailability?.liveAvailable === false, "Availability starts offline when no agent active");

      const presOn = await fetch(`${baseUrl}/api/v1/admin/support/presence`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ isOnline: true, maxConcurrent: 5 }),
      });
      check(presOn.status === 200, "Admin presence update succeeds");

      const availOn = await (await fetch(`${baseUrl}/api/v1/support/availability`)).json();
      check(availOn.liveAvailability?.liveAvailable === true && availOn.liveAvailability?.onlineAgentsCount >= 1, "Availability becomes liveAvailable=true when agent checks in");

      // Turn live presence off again to create offline handoff ticket with context transfer
      await fetch(`${baseUrl}/api/v1/admin/support/presence`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ isOnline: false }),
      });

      const tktRes = await fetch(`${baseUrl}/api/v1/support/tickets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          customerName: "کاربر تست",
          contact: "09121112233",
          subject: "نیاز به بررسی کارشناس انسانی",
          message: "لطفاً سوابق قبلی چت را مطالعه کنید و تماس بگیرید.",
          source: "OFFLINE_HANDOFF",
        }),
      });
      const tktData = await tktRes.json();
      const ticketId = tktData.ticket?.id;
      check(
        tktRes.status === 201 &&
          String(tktData.ticketNumber || "").startsWith("TKT-") &&
          Array.isArray(tktData.ticket?.contextPacket?.recentHistory) &&
          tktData.ticket.contextPacket.recentHistory.length >= 1,
        "Ticket created with TKT-... number & full ContextPacket preserved from session"
      );

      // Admin reply injects human_agent into session
      const replyRes = await fetch(`${baseUrl}/api/v1/admin/support/sessions/${sessionA}/reply`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ text: "سلام، پیام شما بررسی شد و کارشناس در حال پیگیری است." }),
      });
      check(replyRes.status === 200, "Admin human reply to session succeeds");

      const sessAfter = await (await fetch(`${baseUrl}/api/v1/support/sessions/${sessionA}?visitorId=${visitorA}`)).json();
      const hasHumanMsg = (sessAfter.session?.messages || []).some((m: any) => m.sender === "human_agent");
      check(hasHumanMsg, "Customer session poll shows injected human_agent message");

      // Cycle all 6 ticket statuses
      const statuses = ["NEW", "UNDER_REVIEW", "WAITING_CUSTOMER", "AWAITING_OWNER_DECISION", "ANSWERED", "CLOSED"];
      let allStatusesOk = true;
      for (const st of statuses) {
        const upSt = await fetch(`${baseUrl}/api/v1/admin/support/tickets/${ticketId}`, {
          method: "PATCH",
          headers: adminHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ status: st, adminReply: st === "ANSWERED" ? "پاسخ رسمی ثبت شد." : undefined }),
        });
        const dSt = await upSt.json();
        if (upSt.status !== 200 || dSt.ticket?.status !== st) {
          allStatusesOk = false;
        }
      }
      check(allStatusesOk, "All 6 ticket statuses cycle and persist cleanly");

      // Analytics should now reflect real response sample size >= 1
      const analyticsAfter = await (await fetch(`${baseUrl}/api/v1/admin/support/analytics`, { headers: adminHeaders() })).json();
      check(
        analyticsAfter.analytics?.firstResponseSampleSize >= 1 && analyticsAfter.analytics?.avgFirstResponseMinutes !== null,
        "Analytics computes real firstResponseSampleSize & avgFirstResponseMinutes once an admin responds"
      );
    }

    // ---------------------------------------------------------
    // 7. Catalog Anti-Hallucination (Scenarios A, B, C) & Cross-Customer Order Isolation
    // ---------------------------------------------------------
    console.log("\n7. Anti-Hallucination Catalog Guardrails (A/B/C) & Order Ownership Isolation");
    {
      // Scenario A: Empty active catalog (temporarily move seeded products to KILL_LIST, then restore)
      const existingProdsRes = await fetch(`${baseUrl}/api/v1/products`, { headers: adminHeaders() });
      const existingProdsData = await existingProdsRes.json();
      const origProds = Array.isArray(existingProdsData) ? existingProdsData : (existingProdsData.products || []);
      for (const p of origProds) {
        await fetch(`${baseUrl}/api/v1/products`, {
          method: "POST",
          headers: adminHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ ...p, status: "KILL_LIST" }),
        });
      }

      const rA = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "قیمت دوربین عکاسی چند است؟",
        }),
      });
      const dA = await rA.json();
      check(
        rA.status === 200 &&
          dA.catalogScenario === "A_EMPTY_CATALOG" &&
          Array.isArray(dA.recommendedProducts) &&
          dA.recommendedProducts.length === 0 &&
          !/\d{3,}\s*تومان/.test(dA.reply),
        "Scenario A (Empty DB): refuses to invent products or prices"
      );

      for (const p of origProds) {
        await fetch(`${baseUrl}/api/v1/products`, {
          method: "POST",
          headers: adminHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(p),
        });
      }

      // Seed 2 real products: 1 with retailPrice=0 (Scenario B) and 1 priced product (for Scenario C alternatives & Order test)
      const prodB = {
        id: "prod_unpriced_test",
        sku: "SKU-UNPRICED-1",
        slug: "prod-unpriced-test",
        title: "ترازوی دیجیتال تست",
        titleEn: "Test Digital Scale",
        category: "لوازم خانگی",
        status: "PUBLISHED",
        retailPrice: 0,
        supplierOffers: [{ id: "off1", supplierId: "sup1", costPrice: 0, stock: 3 }],
        selectedOfferId: "off1",
      };
      const prodPriced = {
        id: "prod_priced_test",
        sku: "SKU-PRICED-1",
        slug: "prod-priced-test",
        title: "قمقمه ورزشی استیل دوجداره",
        titleEn: "Steel Insulated Bottle",
        category: "ورزشی",
        status: "PUBLISHED",
        retailPrice: 890000,
        supplierOffers: [{ id: "off2", supplierId: "sup1", costPrice: 600000, stock: 5 }],
        selectedOfferId: "off2",
      };

      const seedB = await fetch(`${baseUrl}/api/v1/products`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(prodB),
      });
      const seedC = await fetch(`${baseUrl}/api/v1/products`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(prodPriced),
      });
      check(seedB.ok && seedC.ok, "Seeded unpriced & priced test products via /api/v1/products");

      // Scenario B: Unverified price (retailPrice === 0)
      const rB = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          focusedProductId: "prod_unpriced_test",
          message: "قیمت ترازوی دیجیتال تست چنده؟",
        }),
      });
      const dB = await rB.json();
      check(
        rB.status === 200 && dB.catalogScenario === "B_UNVERIFIED_PRICE" && !/\d{2,}\s*(تومان|ریال)/.test(dB.reply),
        "Scenario B (Unverified price=0): refuses to fabricate price number"
      );

      // Scenario C: Unlisted item -> sourcingSuggested + consent requirement
      const rC = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          message: "آیا دوچرخه کوهستان کربنی موجود دارید؟",
        }),
      });
      const dC = await rC.json();
      check(
        rC.status === 200 && dC.catalogScenario === "C_UNLISTED_ITEM" && dC.sourcingSuggested === true,
        "Scenario C (Unlisted item): detects C_UNLISTED_ITEM & sets sourcingSuggested=true"
      );

      const srcNoConsent = await fetch(`${baseUrl}/api/v1/support/sourcing-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          productName: "دوچرخه کوهستان کربنی",
          consentGiven: false,
        }),
      });
      check(srcNoConsent.status === 400, "Sourcing request rejects missing explicit consent (400)");

      const srcOk = await fetch(`${baseUrl}/api/v1/support/sourcing-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          productName: "دوچرخه کوهستان کربنی",
          intendedUse: "مسیر کوهستانی",
          contact: "09121112233",
          consentGiven: true,
        }),
      });
      check(srcOk.status === 201, "Sourcing request succeeds when explicit consentGiven=true");

      // Cross-customer order isolation check
      const orderCreate = await fetch(`${baseUrl}/api/v1/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ id: "prod_priced_test", quantity: 1 }],
          customer: {
            fullName: "کاربر محرمانه",
            phone: "09129998877",
            province: "تهران",
            city: "تهران",
            address: "خیابان ولیعصر پلاک ۱۰",
            postalCode: "1415512345",
          },
        }),
      });
      const orderCreatedData = await orderCreate.json();
      const targetOrderNum = orderCreatedData.order?.orderNumber || "ORD-0";
      check(orderCreate.ok && Boolean(orderCreatedData.order?.orderNumber), `Created test order ${targetOrderNum} owned by 09129998877`);

      const crossLookup = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: "usr_different_user_xyz00",
          phone: "09120001122",
          message: `وضعیت سفارش ${targetOrderNum} را بده`,
        }),
      });
      const dCross = await crossLookup.json();
      check(
        crossLookup.status === 200 && dCross.orderAccessBlocked === true && !dCross.order && !dCross.reply.includes("کاربر محرمانه"),
        "Cross-customer order lookup triggers ownership guard & leaks zero customer/order details"
      );
    }

    // ---------------------------------------------------------
    // 8. Owner-Only Financial/Policy Exceptions & SUPPORT_AGENT 403 RBAC Isolation
    // ---------------------------------------------------------
    console.log("\n8. Owner-Only Decision Guardrails & SUPPORT_AGENT Role Enforcement");
    {
      // Create a SUPPORT_AGENT staff account
      const staffPassword = "AgentPass#2026Strong!";
      const createAgent = await fetch(`${baseUrl}/api/v1/admin/staff`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          username: "agent_sara",
          displayName: "سارا (پشتیبان)",
          role: "SUPPORT_AGENT",
          password: staffPassword,
        }),
      });
      check(createAgent.status === 201, "Created SUPPORT_AGENT staff user 'agent_sara'");

      const loginAgent = await fetch(`${baseUrl}/api/v1/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "agent_sara", password: staffPassword }),
      });
      const setCookie = loginAgent.headers.get("set-cookie") || "";
      const agentCookie = setCookie.split(";")[0];
      check(loginAgent.status === 200 && Boolean(agentCookie), "SUPPORT_AGENT logged in via /admin/login cookie");

      // Verify SUPPORT_AGENT permissions include support.manage but NOT support.owner_approve
      const agentMe = await (
        await fetch(`${baseUrl}/api/v1/admin/me`, { headers: { Cookie: agentCookie } })
      ).json();
      check(
        Array.isArray(agentMe.permissions) &&
          agentMe.permissions.includes("support.manage") &&
          !agentMe.permissions.includes("support.owner_approve"),
        "SUPPORT_AGENT has support.manage & lacks support.owner_approve"
      );

      // Customer requests compensation -> AWAITING_OWNER_DECISION
      const excRes = await fetch(`${baseUrl}/api/v1/support/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId: visitorA,
          sessionId: sessionA,
          message: "کالا دیر رسید و خسارت می‌خوام",
        }),
      });
      const dExc = await excRes.json();
      const decisionId = dExc.ownerDecision?.id;
      const excTicketId = dExc.ticket?.id;
      check(
        excRes.status === 200 &&
          dExc.ownerDecisionRequired === true &&
          Boolean(decisionId) &&
          dExc.ticket?.status === "AWAITING_OWNER_DECISION",
        "Compensation request triggers owner-authority-guard & creates AWAITING_OWNER_DECISION ticket"
      );
      const agentInboxRes = await fetch(`${baseUrl}/api/v1/admin/support/inbox`, {
        headers: { Cookie: agentCookie },
      });
      const agentInboxData = await agentInboxRes.json();
      check(
        agentInboxRes.status === 200 &&
          Array.isArray(agentInboxData.ownerDecisions) &&
          agentInboxData.ownerDecisions.length === 0,
        "SUPPORT_AGENT with support.manage VIEW cannot read owner-only financial/policy decision records"
      );


      // SUPPORT_AGENT cannot approve/reject owner decision -> HTTP 403
      const agentTryDecide = await fetch(`${baseUrl}/api/v1/admin/support/owner-decisions/${decisionId}/decide`, {
        method: "POST",
        headers: { Cookie: agentCookie, "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "APPROVED", decisionNote: "تلاش غیرمجاز" }),
      });
      check(agentTryDecide.status === 403, "SUPPORT_AGENT receives HTTP 403 on owner-decisions/:id/decide");

      // SUPPORT_AGENT also cannot bypass via PATCH /tickets/:id ownerDecisionStatus
      const agentTryTicketBypass = await fetch(`${baseUrl}/api/v1/admin/support/tickets/${excTicketId}`, {
        method: "PATCH",
        headers: { Cookie: agentCookie, "Content-Type": "application/json" },
        body: JSON.stringify({ ownerDecisionStatus: "APPROVED" }),
      });
      check(agentTryTicketBypass.status === 403, "SUPPORT_AGENT receives HTTP 403 trying ownerDecisionStatus via PATCH ticket");

      // SUPER_ADMIN (Owner) approves the decision -> propagates to ticket & session
      const ownerDecide = await fetch(`${baseUrl}/api/v1/admin/support/owner-decisions/${decisionId}/decide`, {
        method: "POST",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          decision: "APPROVED",
          decisionNote: "کد اعتبار هدیه برای مشتری تایید شد.",
          notifyCustomer: true,
        }),
      });
      const dOwner = await ownerDecide.json();
      check(
        ownerDecide.status === 200 && dOwner.decision?.status === "APPROVED",
        "SUPER_ADMIN / Owner successfully approves exception decision"
      );
    }

    console.log(`\n========================================`);
    console.log(`Support Ecosystem Tests: ${passedCount} PASSED, ${failedCount} FAILED`);
    console.log(`========================================`);

    if (failedCount > 0) {
      console.error("Server logs:\n", getLogs());
      process.exitCode = 1;
    }
  } catch (err: any) {
    console.error("Test runner fatal error:", err?.message || err);
    console.error("Server logs:\n", getLogs());
    process.exitCode = 1;
  } finally {
    await stopServerProcess(proc);
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

void runSuite();
