import { CommerceDB } from "../db";
import { validateWebhookUrl } from "../utils/ssrfGuard";

export type PaymentProviderType = "zarinpal" | "zibal" | "idpay" | "sandbox";

export interface PaymentGatewayInternalConfig {
  provider: PaymentProviderType;
  merchantId: string;
  sandbox: boolean;
  callbackUrl: string;
  enabled: boolean;
  source: "env" | "database" | "unconfigured";
}

export interface PaymentGatewayPublicStatus {
  provider: PaymentProviderType;
  sandbox: boolean;
  enabled: boolean;
  configured: boolean;
  liveGatewayReady: boolean;
  callbackUrlValid: boolean;
  liveReadinessIssues: string[];
  expectedCredentialEnvVar: string;
  supportsRefund: boolean;
  hasMerchantId: boolean;
  maskedMerchantId: string;
  callbackUrl: string;
  source: "env" | "database" | "unconfigured";
}

/**
 * Bank refund API integration status per provider.
 * Returns true only when an automated server-to-server bank refund endpoint is implemented.
 */
export function supportsGatewayRefund(_provider?: string): boolean {
  return false;
}

function maskMerchantId(id: string): string {
  const clean = String(id || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

export function validateCallbackUrlForGateway(rawUrl: string): {
  valid: boolean;
  resolvedUrl: string;
  reason?: string;
} {
  const candidate = String(
    rawUrl ||
      process.env.PAYMENT_CALLBACK_URL ||
      (process.env.APP_URL ? `${process.env.APP_URL.trim().replace(/\/+$/, "")}/?payment_callback=1` : "")
  ).trim();

  if (!candidate) {
    return { valid: false, resolvedUrl: "", reason: "CALLBACK_URL_MISSING" };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, resolvedUrl: candidate, reason: "CALLBACK_URL_MALFORMED" };
  }

  const isProd = process.env.NODE_ENV === "production";
  if (parsed.protocol !== "https:" && (isProd || parsed.protocol !== "http:")) {
    return {
      valid: false,
      resolvedUrl: candidate,
      reason: isProd ? "CALLBACK_URL_REQUIRES_HTTPS_IN_PRODUCTION" : "CALLBACK_URL_INVALID_PROTOCOL",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (isProd && (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local"))) {
    return { valid: false, resolvedUrl: candidate, reason: "CALLBACK_URL_LOCALHOST_FORBIDDEN_IN_PROD" };
  }

  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    const ssrf = validateWebhookUrl(candidate);
    if (!ssrf.isSafe) {
      return { valid: false, resolvedUrl: candidate, reason: ssrf.reason || "CALLBACK_URL_UNSAFE" };
    }
  }

  return { valid: true, resolvedUrl: candidate };
}

function getExpectedEnvVarForProvider(provider: PaymentProviderType): string {
  switch (provider) {
    case "zarinpal":
      return "ZARINPAL_MERCHANT_ID";
    case "zibal":
      return "ZIBAL_MERCHANT_ID";
    case "idpay":
      return "IDPAY_API_KEY";
    default:
      return "NONE";
  }
}

export function resolvePaymentGatewayConfig(): PaymentGatewayInternalConfig {
  const saved = (CommerceDB.getIntegration("payment_gateway")?.config || {}) as Record<string, any>;

  const envProvider = String(process.env.PAYMENT_PROVIDER || "").trim().toLowerCase();
  const providerRaw = (envProvider || String(saved.provider || "zarinpal").trim().toLowerCase()) as PaymentProviderType;
  const provider: PaymentProviderType = ["zarinpal", "zibal", "idpay", "sandbox"].includes(providerRaw)
    ? providerRaw
    : "zarinpal";

  const genericEnvMerchant = String(process.env.PAYMENT_MERCHANT_ID || "").trim();
  let providerSpecificEnvMerchant = "";
  if (provider === "zarinpal") {
    providerSpecificEnvMerchant = String(process.env.ZARINPAL_MERCHANT_ID || "").trim();
  } else if (provider === "zibal") {
    providerSpecificEnvMerchant = String(process.env.ZIBAL_MERCHANT_ID || "").trim();
  } else if (provider === "idpay") {
    providerSpecificEnvMerchant = String(process.env.IDPAY_API_KEY || "").trim();
  }

  const envMerchantId = provider === "sandbox" ? "" : providerSpecificEnvMerchant || genericEnvMerchant;
  const savedProvider = String(saved.provider || "").trim().toLowerCase();
  const dbMerchantId =
    provider !== "sandbox" && (!savedProvider || savedProvider === provider)
      ? String(saved.merchantId || "").trim()
      : "";
  const merchantId = envMerchantId || dbMerchantId;

  const rawEnvSandbox =
    process.env.PAYMENT_SANDBOX !== undefined
      ? process.env.PAYMENT_SANDBOX
      : process.env.ZARINPAL_SANDBOX;
  const sandbox =
    typeof rawEnvSandbox === "string" && rawEnvSandbox.trim() !== ""
      ? rawEnvSandbox.trim() === "true" || rawEnvSandbox.trim() === "1"
      : typeof saved.sandbox === "boolean"
      ? saved.sandbox
      : true;

  const envCallback = String(process.env.PAYMENT_CALLBACK_URL || "").trim();
  const callbackUrl = envCallback || String(saved.callbackUrl || "").trim();
  const enabled = typeof saved.enabled === "boolean" ? saved.enabled : Boolean(merchantId);

  return {
    provider,
    merchantId,
    sandbox,
    callbackUrl,
    enabled,
    source: envMerchantId ? "env" : dbMerchantId ? "database" : "unconfigured",
  };
}

export function getPaymentGatewayPublicStatus(): PaymentGatewayPublicStatus {
  const cfg = resolvePaymentGatewayConfig();
  const validLiveProvider = cfg.provider === "zarinpal" || cfg.provider === "zibal" || cfg.provider === "idpay";
  const hasValidMerchant = Boolean(cfg.merchantId && cfg.merchantId.trim().length >= 8);
  const cbCheck = validateCallbackUrlForGateway(cfg.callbackUrl);
  const expectedCredentialEnvVar = getExpectedEnvVarForProvider(cfg.provider);

  const liveReadinessIssues: string[] = [];
  if (!cfg.enabled) liveReadinessIssues.push("GATEWAY_DISABLED");
  if (!validLiveProvider) liveReadinessIssues.push("INVALID_LIVE_PROVIDER");
  if (cfg.sandbox) liveReadinessIssues.push("SANDBOX_MODE_ENABLED");
  if (!hasValidMerchant) {
    liveReadinessIssues.push("MERCHANT_CREDENTIALS_MISSING");
    if (expectedCredentialEnvVar !== "NONE") {
      liveReadinessIssues.push(`MISSING_${expectedCredentialEnvVar}`);
    }
  }
  if (!cbCheck.valid && cbCheck.reason) liveReadinessIssues.push(cbCheck.reason);

  const liveGatewayReady =
    cfg.enabled === true &&
    cfg.sandbox === false &&
    validLiveProvider &&
    hasValidMerchant &&
    cbCheck.valid;

  const configured = cfg.enabled && (cfg.provider === "sandbox" || hasValidMerchant);

  return {
    provider: cfg.provider,
    sandbox: cfg.sandbox,
    enabled: cfg.enabled,
    configured,
    liveGatewayReady,
    callbackUrlValid: cbCheck.valid,
    liveReadinessIssues,
    expectedCredentialEnvVar,
    supportsRefund: supportsGatewayRefund(cfg.provider),
    hasMerchantId: Boolean(cfg.merchantId),
    maskedMerchantId: maskMerchantId(cfg.merchantId),
    callbackUrl: cfg.callbackUrl,
    source: cfg.source,
  };
}

/**
 * Initiates a gateway authority URL with Zarinpal / Zibal / IDPay when configured.
 * Strictly blocks Sandbox execution when NODE_ENV=production so production never silently
 * falls back to sandbox/simulated payment redirects.
 */
export async function requestLiveGatewayRedirect(params: {
  amountToman: number;
  orderNumber: string;
  description: string;
  phone?: string;
  email?: string;
  fallbackCallbackUrl: string;
}): Promise<{ ok: boolean; provider: PaymentProviderType; gatewayUrl?: string; authority?: string; error?: string }> {
  const cfg = resolvePaymentGatewayConfig();
  const isProd = process.env.NODE_ENV === "production";

  if (!cfg.enabled || !cfg.merchantId || cfg.provider === "sandbox") {
    return { ok: false, provider: cfg.provider, error: "GATEWAY_SANDBOX_OR_UNCONFIGURED" };
  }

  if (isProd && cfg.sandbox) {
    return { ok: false, provider: cfg.provider, error: "GATEWAY_SANDBOX_DISABLED_IN_PRODUCTION" };
  }

  if (cfg.callbackUrl) {
    const explicitCb = validateCallbackUrlForGateway(cfg.callbackUrl);
    if (!explicitCb.valid) {
      return { ok: false, provider: cfg.provider, error: explicitCb.reason || "INVALID_CALLBACK_URL" };
    }
  } else if (isProd) {
    const envCb = validateCallbackUrlForGateway("");
    if (!envCb.valid) {
      return { ok: false, provider: cfg.provider, error: envCb.reason || "CALLBACK_URL_MISSING" };
    }
  }

  const callbackUrl = cfg.callbackUrl || params.fallbackCallbackUrl;
  const amountRials = Math.max(10000, Math.round(params.amountToman * 10));

  try {
    if (cfg.provider === "zarinpal") {
      const endpoint = cfg.sandbox
        ? "https://sandbox.zarinpal.com/pg/v4/payment/request.json"
        : "https://api.zarinpal.com/pg/v4/payment/request.json";
      const startPayBase = cfg.sandbox
        ? "https://sandbox.zarinpal.com/pg/StartPay/"
        : "https://www.zarinpal.com/pg/StartPay/";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          merchant_id: cfg.merchantId,
          amount: amountRials,
          callback_url: callbackUrl,
          description: params.description.slice(0, 200),
          metadata: {
            mobile: params.phone || undefined,
            email: params.email || undefined,
            order_id: params.orderNumber,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      const authority = json?.data?.authority;
      if (res.ok && json?.data?.code === 100 && authority) {
        return {
          ok: true,
          provider: "zarinpal",
          authority,
          gatewayUrl: `${startPayBase}${authority}`,
        };
      }
      return {
        ok: false,
        provider: "zarinpal",
        error: json?.errors?.message || "خطا در اتصال به درگاه زرین‌پال",
      };
    }

    if (cfg.provider === "zibal") {
      const res = await fetch("https://gateway.zibal.ir/v1/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: cfg.sandbox ? "zibal" : cfg.merchantId,
          amount: amountRials,
          callbackUrl,
          orderId: params.orderNumber,
          mobile: params.phone || undefined,
          description: params.description.slice(0, 200),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      if (res.ok && json?.result === 100 && json?.trackId) {
        return {
          ok: true,
          provider: "zibal",
          authority: String(json.trackId),
          gatewayUrl: `https://gateway.zibal.ir/start/${json.trackId}`,
        };
      }
      return {
        ok: false,
        provider: "zibal",
        error: json?.message || "خطا در اتصال به درگاه زیبال",
      };
    }

    if (cfg.provider === "idpay") {
      const res = await fetch("https://api.idpay.ir/v1.1/payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": cfg.merchantId,
          ...(cfg.sandbox ? { "X-SANDBOX": "1" } : {}),
        },
        body: JSON.stringify({
          order_id: params.orderNumber,
          amount: amountRials,
          phone: params.phone || undefined,
          mail: params.email || undefined,
          desc: params.description.slice(0, 200),
          callback: callbackUrl,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      if (res.ok && json?.link) {
        return {
          ok: true,
          provider: "idpay",
          authority: String(json.id || ""),
          gatewayUrl: json.link,
        };
      }
      return {
        ok: false,
        provider: "idpay",
        error: json?.error_message || "خطا در اتصال به درگاه آیدی‌پی",
      };
    }

    return { ok: false, provider: cfg.provider, error: "GATEWAY_UNSUPPORTED" };
  } catch (err: any) {
    return {
      ok: false,
      provider: cfg.provider,
      error: err?.message || "خطای شبکه هنگام اتصال به درگاه پرداخت",
    };
  }
}

/**
 * Verifies a completed gateway redirect server-to-server using the authoritative server order amount.
 */
export async function verifyLiveGatewayPayment(params: {
  provider?: PaymentProviderType | string;
  authority: string;
  amountToman: number;
  orderNumber: string;
}): Promise<{
  verified: boolean;
  terminalFailure?: boolean;
  provider: PaymentProviderType;
  refId?: string;
  cardPan?: string;
  verifiedAmountToman?: number;
  code?: number;
  error?: string;
}> {
  const cfg = resolvePaymentGatewayConfig();
  const providerRaw = String(params.provider || cfg.provider).toLowerCase();
  const provider: PaymentProviderType = ["zarinpal", "zibal", "idpay", "sandbox"].includes(providerRaw)
    ? (providerRaw as PaymentProviderType)
    : cfg.provider;

  if (!cfg.enabled || !cfg.merchantId || provider === "sandbox") {
    return { verified: false, terminalFailure: false, provider, error: "GATEWAY_SANDBOX_OR_UNCONFIGURED" };
  }
  if (process.env.NODE_ENV === "production" && cfg.sandbox) {
    return { verified: false, terminalFailure: false, provider, error: "GATEWAY_SANDBOX_DISABLED_IN_PRODUCTION" };
  }

  const authority = String(params.authority || "").trim();
  if (!authority) {
    return { verified: false, terminalFailure: true, provider, error: "کد مرجع تراکنش (Authority) از درگاه ارسال نشده است." };
  }

  const amountRials = Math.max(10000, Math.round(params.amountToman * 10));

  try {
    if (provider === "zarinpal") {
      const endpoint = cfg.sandbox
        ? "https://sandbox.zarinpal.com/pg/v4/payment/verify.json"
        : "https://api.zarinpal.com/pg/v4/payment/verify.json";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          merchant_id: cfg.merchantId,
          amount: amountRials,
          authority,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      const code = Number(json?.data?.code || 0);
      if (res.ok && (code === 100 || code === 101)) {
        return {
          verified: true,
          terminalFailure: false,
          provider: "zarinpal",
          refId: String(json?.data?.ref_id || authority),
          cardPan: json?.data?.card_pan,
          verifiedAmountToman: params.amountToman,
          code,
        };
      }
      const isTransientHttp = res.status >= 500 || res.status === 429;
      return {
        verified: false,
        terminalFailure: !isTransientHttp && (Boolean(json?.errors) || code !== 0),
        provider: "zarinpal",
        code,
        error: json?.errors?.message || "تراکنش توسط زرین‌پال تایید نشد.",
      };
    }

    if (provider === "zibal") {
      const trackIdNum = Number(authority);
      const res = await fetch("https://gateway.zibal.ir/v1/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: cfg.sandbox ? "zibal" : cfg.merchantId,
          trackId: Number.isFinite(trackIdNum) ? trackIdNum : authority,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      const result = Number(json?.result || 0);
      const returnedAmount = Number(json?.amount || 0);
      if (returnedAmount > 0 && returnedAmount !== amountRials) {
        return {
          verified: false,
          terminalFailure: true,
          provider: "zibal",
          code: result,
          error: `عدم تطابق مبلغ تراکنش درگاه زیبال (${returnedAmount} با ${amountRials} ریال)`,
        };
      }
      if (res.ok && (result === 100 || result === 201)) {
        return {
          verified: true,
          terminalFailure: false,
          provider: "zibal",
          refId: String(json?.refNumber || authority),
          cardPan: json?.cardNumber,
          verifiedAmountToman: returnedAmount > 0 ? Math.round(returnedAmount / 10) : params.amountToman,
          code: result,
        };
      }
      const isTransientHttp = res.status >= 500 || res.status === 429;
      return {
        verified: false,
        terminalFailure: !isTransientHttp && result !== 0,
        provider: "zibal",
        code: result,
        error: json?.message || "تراکنش توسط زیبال تایید نشد.",
      };
    }

    if (provider === "idpay") {
      const res = await fetch("https://api.idpay.ir/v1.1/payment/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": cfg.merchantId,
          ...(cfg.sandbox ? { "X-SANDBOX": "1" } : {}),
        },
        body: JSON.stringify({
          id: authority,
          order_id: params.orderNumber,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      const status = Number(json?.status || 0);
      const returnedAmount = Number(json?.amount || json?.payment?.amount || 0);
      if (returnedAmount > 0 && returnedAmount !== amountRials) {
        return {
          verified: false,
          terminalFailure: true,
          provider: "idpay",
          code: status,
          error: `عدم تطابق مبلغ تراکنش درگاه آیدی‌پی (${returnedAmount} با ${amountRials} ریال)`,
        };
      }
      if (res.ok && (status === 100 || status === 101 || status === 200)) {
        return {
          verified: true,
          terminalFailure: false,
          provider: "idpay",
          refId: String(json?.track_id || json?.payment?.track_id || authority),
          cardPan: json?.payment?.card_no,
          verifiedAmountToman: returnedAmount > 0 ? Math.round(returnedAmount / 10) : params.amountToman,
          code: status,
        };
      }
      const isTransientHttp = res.status >= 500 || res.status === 429;
      return {
        verified: false,
        terminalFailure: !isTransientHttp && (status !== 0 || Boolean(json?.error_code)),
        provider: "idpay",
        code: status,
        error: json?.error_message || "تراکنش توسط آیدی‌پی تایید نشد.",
      };
    }

    return { verified: false, terminalFailure: false, provider, error: "GATEWAY_UNSUPPORTED" };
  } catch (err: any) {
    console.error("[PaymentGateway] Verify request failed:", err?.message || err);
    return {
      verified: false,
      terminalFailure: false,
      provider,
      error: "خطای موقت در برقراری ارتباط با درگاه بانکی؛ سفارش در حالت انتظار باقی ماند.",
    };
  }
}
