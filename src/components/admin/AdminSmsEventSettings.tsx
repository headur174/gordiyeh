import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, RefreshCw, Save, Search, Send, ShieldCheck, Smartphone } from "lucide-react";
import { NOTIFICATION_EVENT_CATALOG } from "../../../server/services/notificationEventCatalog";
import { getSmsTemplatePreset } from "../../../server/services/smsTemplatePresets";
import { ConfirmActionDialog } from "./ConfirmActionDialog";

type ProviderKey = "SMS_IR" | "KAVENEGAR" | "MELIPAYAMAK" | "IPPANEL" | "CUSTOM";
type RecipientType = "CUSTOMER" | "ADMIN";
type TemplateType = "VERIFY" | "LOOKUP" | "BODY_ID" | "PATTERN" | "WEBHOOK";
type AdminRole = string;

interface Binding {
  eventKey: string;
  provider: ProviderKey;
  templateId: string;
  templateType: TemplateType;
  parameterNames: string[];
  recipientType: RecipientType;
  priority: number;
  enabled: boolean;
  updatedBy?: string;
  updatedAt?: string;
}
interface ProviderStatus {
  provider: ProviderKey;
  configured: boolean;
  apiKeyMasked?: string;
  usernameMasked?: string;
  sender?: string;
  webhookHost?: string;
  hasWebhookSecret?: boolean;
  updatedAt?: string | null;
}
interface AdminRecipient {
  id: string;
  label: string;
  phoneMasked: string;
  roles: AdminRole[];
  enabled: boolean;
  createdBy?: string;
  createdAt?: string;
}
interface DeliveryEvent {
  id: string;
  eventKey: string;
  provider: string;
  recipientMasked: string;
  recipientType: RecipientType;
  status: string;
  providerMessageId: string;
  errorMessage?: string | null;
  createdAt: string;
}

const PROVIDERS: Array<{ key: ProviderKey; label: string; type: TemplateType; note: string }> = [
  { key: "SMS_IR", label: "SMS.ir", type: "VERIFY", note: "الگوی Verify با شناسه اختصاصی هر رویداد" },
  { key: "KAVENEGAR", label: "کاوه‌نگار", type: "LOOKUP", note: "Lookup و حداکثر سه توکن" },
  { key: "MELIPAYAMAK", label: "ملی‌پیامک", type: "BODY_ID", note: "ارسال سرویس پایه با Body ID" },
  { key: "IPPANEL", label: "IPPanel", type: "PATTERN", note: "Pattern با پارامترهای نام‌گذاری‌شده" },
  { key: "CUSTOM", label: "وب‌هوک سفارشی", type: "WEBHOOK", note: "HTTPS، دامنه مجاز و امضای HMAC" },
];
const DEFAULT_ROLES: Array<{ key: AdminRole; label: string }> = [
  { key: "SUPER_ADMIN", label: "مدیر کل و مالک" },
  { key: "PUBLISHER", label: "ناشر / سردبیر" },
  { key: "EDITOR", label: "ویراستار" },
  { key: "AUTHOR", label: "نویسنده" },
  { key: "SUPPORT_AGENT", label: "پشتیبان مشتریان" },
];
const EVENT_OPTIONS = NOTIFICATION_EVENT_CATALOG.map((event) => ({ key: event.key, label: event.labelFa }));

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.success === false) {
    throw new Error(data?.error || data?.message || `درخواست ناموفق بود (HTTP ${response.status})`);
  }
  return data as T;
}

const fieldClass = "w-full min-h-10 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]";
const labelClass = "mb-1.5 block text-xs font-bold text-[var(--text-main)]";

export const AdminSmsEventSettings: React.FC = () => {
  const [bindings, setBindings] = useState<Binding[]>([]);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [recipients, setRecipients] = useState<AdminRecipient[]>([]);
  const [roleOptions, setRoleOptions] = useState<Array<{ key: AdminRole; label: string }>>(DEFAULT_ROLES);
  const [deliveries, setDeliveries] = useState<DeliveryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const [provider, setProvider] = useState<ProviderKey>("SMS_IR");
  const [eventKey, setEventKey] = useState("ORDER_CREATED");
  const [eventSearch, setEventSearch] = useState("");
  const [templateCopyStatus, setTemplateCopyStatus] = useState("");
  const [recipientType, setRecipientType] = useState<RecipientType>("CUSTOMER");
  const [templateId, setTemplateId] = useState("");
  const [parameterNames, setParameterNames] = useState("OrderNumber, CustomerName, Amount");
  const [priority, setPriority] = useState("10");
  const [enabled, setEnabled] = useState(true);

  const [credentialProvider, setCredentialProvider] = useState<ProviderKey>("SMS_IR");
  const [apiKey, setApiKey] = useState("");
  const [sender, setSender] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [allowedHosts, setAllowedHosts] = useState("");

  const [recipientLabel, setRecipientLabel] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [recipientRoles, setRecipientRoles] = useState<AdminRole[]>([]);

  const [testPhone, setTestPhone] = useState("");
  const [testParameters, setTestParameters] = useState('{"OrderNumber":"TEST-001","CustomerName":"آزمایش","Amount":"100000","EventLabel":"آزمایش قالب"}');
  const [showTestSmsConfirm, setShowTestSmsConfirm] = useState(false);

  const providerDefinition = useMemo(() => PROVIDERS.find((item) => item.key === provider)!, [provider]);
  const credentialStatus = providers.find((item) => item.provider === credentialProvider);
  const selectedEventDefinition = NOTIFICATION_EVENT_CATALOG.find((event) => event.key === eventKey);
  const activePreset = getSmsTemplatePreset(eventKey, recipientType);
  const filteredEventOptions = EVENT_OPTIONS.filter((event) =>
    event.key === eventKey || !eventSearch.trim() ||
    `${event.label} ${event.key}`.toLocaleLowerCase("fa-IR").includes(eventSearch.trim().toLocaleLowerCase("fa-IR"))
  );

  const load = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const [config, deliveryData, roleData] = await Promise.all([
        api<{ bindings: Binding[]; providers: ProviderStatus[]; adminRecipients: AdminRecipient[] }>("/api/v1/admin/sms/config"),
        api<{ events: DeliveryEvent[] }>("/api/v1/admin/sms/deliveries?limit=80"),
        api<{ roles: Array<{ key: AdminRole; label: string }> }>("/api/v1/admin/sms/roles"),
      ]);
      setBindings(Array.isArray(config.bindings) ? config.bindings : []);
      setProviders(Array.isArray(config.providers) ? config.providers : []);
      setRecipients(Array.isArray(config.adminRecipients) ? config.adminRecipients : []);
      const availableRoles = Array.isArray(roleData.roles) && roleData.roles.length ? roleData.roles : DEFAULT_ROLES;
      setRoleOptions(availableRoles);
      setRecipientRoles((current) => current.filter((role) => availableRoles.some((item) => item.key === role)));
      setDeliveries(Array.isArray(deliveryData.events) ? deliveryData.events : []);
    } catch (error: any) {
      setNotice({ ok: false, message: error?.message || "دریافت تنظیمات پیامک ناموفق بود." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const editBinding = (binding: Binding) => {
    setProvider(binding.provider);
    setEventKey(binding.eventKey);
    setEventSearch("");
    setRecipientType(binding.recipientType);
    setTemplateId(binding.templateId);
    setParameterNames(binding.parameterNames.join(", "));
    setPriority(String(binding.priority));
    setEnabled(binding.enabled);
    const preset = getSmsTemplatePreset(binding.eventKey, binding.recipientType);
    if (preset) setTestParameters(JSON.stringify(preset.exampleParameters, null, 2));
    setNotice(null);
  };

  const handleEventSelection = (nextEventKey: string) => {
    const definition = NOTIFICATION_EVENT_CATALOG.find((event) => event.key === nextEventKey);
    const nextRecipient: RecipientType = definition?.audience === "ADMIN" ? "ADMIN" : "CUSTOMER";
    const preset = getSmsTemplatePreset(nextEventKey, nextRecipient);
    setEventKey(nextEventKey);
    setRecipientType(nextRecipient);
    setTemplateCopyStatus("");
    if (preset) {
      setParameterNames(preset.parameterNames.join(", "));
      setTestParameters(JSON.stringify(preset.exampleParameters, null, 2));
    }
  };

  const copyTemplateText = async () => {
    if (!activePreset) return;
    try {
      await navigator.clipboard.writeText(activePreset.templateTextFa);
      setTemplateCopyStatus("متن آماده کپی شد.");
    } catch {
      setTemplateCopyStatus("کپی خودکار در این مرورگر در دسترس نیست؛ متن را دستی انتخاب و کپی کن.");
    }
  };

  const saveBinding = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("binding");
    setNotice(null);
    try {
      const selectedProvider = PROVIDERS.find((item) => item.key === provider)!;
      const names = parameterNames.split(",").map((item) => item.trim()).filter(Boolean);
      await api("/api/v1/admin/sms/templates", {
        method: "PUT",
        body: JSON.stringify({
          eventKey,
          provider,
          templateId: templateId.trim(),
          templateType: selectedProvider.type,
          parameterNames: names,
          recipientType,
          priority: Number(priority) || 100,
          enabled,
        }),
      });
      setNotice({ ok: true, message: "قالب این رویداد برای همین Provider و گیرنده ذخیره شد." });
      await load();
    } catch (error: any) {
      setNotice({ ok: false, message: error?.message || "ذخیره قالب ناموفق بود." });
    } finally {
      setBusy("");
    }
  };

  const saveCredentials = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("credentials");
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {};
      if (apiKey.trim()) payload.apiKey = apiKey.trim();
      if (sender.trim()) payload.sender = sender.trim();
      if (username.trim()) payload.username = username.trim();
      if (password.trim()) payload.password = password.trim();
      if (webhookUrl.trim()) payload.webhookUrl = webhookUrl.trim();
      if (webhookSecret.trim()) payload.webhookSecret = webhookSecret.trim();
      if (allowedHosts.trim()) payload.allowedHosts = allowedHosts.split(",").map((host) => host.trim()).filter(Boolean);
      await api(`/api/v1/admin/sms/providers/${credentialProvider}/credentials`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setApiKey("");
      setPassword("");
      setWebhookSecret("");
      setNotice({ ok: true, message: "تنظیمات Provider ذخیره شد. مقدار Secret دوباره نمایش داده نمی‌شود." });
      await load();
    } catch (error: any) {
      setNotice({ ok: false, message: error?.message || "ذخیره مشخصات Provider ناموفق بود." });
    } finally {
      setBusy("");
    }
  };

  const addRecipient = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("recipient");
    setNotice(null);
    try {
      await api("/api/v1/admin/sms/recipients", {
        method: "POST",
        body: JSON.stringify({ label: recipientLabel, phone: recipientPhone, roles: recipientRoles }),
      });
      setRecipientLabel("");
      setRecipientPhone("");
      setRecipientRoles([]);
      setNotice({ ok: true, message: "گیرنده پیامک مدیریتی ثبت شد." });
      await load();
    } catch (error: any) {
      setNotice({ ok: false, message: error?.message || "ثبت گیرنده ناموفق بود." });
    } finally {
      setBusy("");
    }
  };

  const toggleRecipient = async (recipient: AdminRecipient) => {
    setBusy(`recipient-${recipient.id}`);
    setNotice(null);
    try {
      await api(`/api/v1/admin/sms/recipients/${encodeURIComponent(recipient.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !recipient.enabled }),
      });
      setNotice({ ok: true, message: recipient.enabled ? "گیرنده غیرفعال شد." : "گیرنده فعال شد." });
      await load();
    } catch (error: any) {
      setNotice({ ok: false, message: error?.message || "تغییر وضعیت گیرنده ناموفق بود." });
    } finally {
      setBusy("");
    }
  };

  const sendTest = (event: React.FormEvent) => {
    event.preventDefault();
    if (!testPhone.trim() || busy) return;
    setShowTestSmsConfirm(true);
  };

  const confirmSendTest = async () => {
    if (busy) return;
    setBusy("test");
    setNotice(null);
    try {
      let parameters: Record<string, unknown>;
      try {
        parameters = JSON.parse(testParameters);
      } catch {
        throw new Error("پارامترها باید JSON معتبر باشند.");
      }
      const result = await api<{ result: { status: string; provider?: string; error?: string } }>("/api/v1/admin/sms/test", {
        method: "POST",
        body: JSON.stringify({ confirm: true, eventKey, recipientType, phone: testPhone, parameters }),
      });
      setNotice({
        ok: true,
        message: `درخواست تست اجرا شد؛ وضعیت ${result.result?.status || "نامشخص"}، سرویس ${result.result?.provider || "نامشخص"}`,
      });
      await load();
    } catch (error: any) {
      setNotice({ ok: false, message: error?.message || "ارسال تست ناموفق بود." });
    } finally {
      setBusy("");
      setShowTestSmsConfirm(false);
    }
  };

  const toggleRole = (role: AdminRole) => {
    setRecipientRoles((current) => current.includes(role) ? current.filter((item) => item !== role) : [...current, role]);
  };

  return (
    <section className="space-y-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-black text-[var(--text-main)]">قالب‌های پیامکی، متن‌های آماده و گیرندگان مدیریتی</h3>
          </div>
          <p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">
            برای هر رویداد، متن فارسی پیشنهادی و پارامترهای نمونه آماده شده است. شناسه الگو پس از ساخت آن در پنل سرویس‌دهنده وارد می‌شود.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || Boolean(busy)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> تازه‌سازی
        </button>
      </div>

      {notice && (
        <div className={`flex items-start gap-2 rounded-xl border p-3 text-xs leading-6 ${notice.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-rose-500/30 bg-rose-500/10 text-rose-600"}`}>
          {notice.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{notice.message}</span>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-sm text-[var(--text-muted)]">در حال دریافت تنظیمات...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {PROVIDERS.map((item) => {
              const status = providers.find((row) => row.provider === item.key);
              return (
                <button key={item.key} type="button" onClick={() => { setProvider(item.key); setCredentialProvider(item.key); }} className={`rounded-xl border p-3 text-right transition-colors ${provider === item.key ? "border-[var(--accent-primary)] bg-[var(--badge-bg)]" : "border-[var(--border-color)] bg-[var(--bg-main)]"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[var(--text-main)]">{item.label}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${status?.configured ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}>
                      {status?.configured ? "تنظیم‌شده" : "نیازمند اتصال"}
                    </span>
                  </div>
                  <p className="mt-2 text-[10px] leading-5 text-[var(--text-muted)]">{item.note}</p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <form onSubmit={saveBinding} className="space-y-3 rounded-xl border border-[var(--border-color)] p-4">
              <h4 className="text-xs font-black text-[var(--text-main)]">۱. تنظیم قالب رویداد</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <span className={labelClass}>جست‌وجوی رویداد</span>
                  <span className="relative block">
                    <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                    <input className={fieldClass + " pr-9"} type="search" value={eventSearch} onChange={(e) => setEventSearch(e.target.value)} placeholder="مثلاً پرداخت، مرجوعی، ورود، ارسال..." aria-label="جست‌وجو در رویدادهای پیامکی" />
                  </span>
                </label>
                <label><span className={labelClass}>رویداد ({filteredEventOptions.length} مورد)</span><select className={fieldClass} value={eventKey} onChange={(e) => handleEventSelection(e.target.value)}>{filteredEventOptions.map((event) => <option key={event.key} value={event.key}>{event.label}</option>)}</select></label>
                <label><span className={labelClass}>ارائه‌دهنده</span><select className={fieldClass} value={provider} onChange={(e) => setProvider(e.target.value as ProviderKey)}>{PROVIDERS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
                <label><span className={labelClass}>گیرنده</span><select className={fieldClass} value={recipientType} onChange={(e) => setRecipientType(e.target.value as RecipientType)}>
                  {selectedEventDefinition?.audience !== "ADMIN" && <option value="CUSTOMER">مشتری</option>}
                  {selectedEventDefinition?.audience !== "CUSTOMER" && <option value="ADMIN">مدیر / اپراتور</option>}
                </select></label>
                <label><span className={labelClass}>شناسه الگو / Pattern ID</span><input className={fieldClass} value={templateId} onChange={(e) => setTemplateId(e.target.value)} placeholder="شناسه دقیق الگو در پنل سرویس" /></label>
                <label className="sm:col-span-2"><span className={labelClass}>نام پارامترها با همان ترتیب و بزرگی حروف</span><input className={fieldClass} dir="ltr" value={parameterNames} onChange={(e) => setParameterNames(e.target.value)} placeholder="OrderNumber, CustomerName, Amount" /><span className="mt-1 block text-xs text-[var(--text-muted)]">پیشنهاد رویداد به‌طور خودکار پر شده؛ ترتیب نام‌ها باید با ترتیب توکن‌های سرویس‌دهنده یکسان باشد. نوع قالب این Provider: {providerDefinition.type}.</span></label>
                <label><span className={labelClass}>اولویت (عدد کمتر = اولویت بالاتر)</span><input className={fieldClass} type="number" min="1" max="1000" value={priority} onChange={(e) => setPriority(e.target.value)} /></label>
                <label className="flex items-center gap-2 pt-6 text-sm font-bold"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-[var(--accent-primary)]" /> قالب فعال باشد</label>
              </div>
              {activePreset && (
                <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-bold text-[var(--text-main)]">متن فارسی آماده این رویداد</h5>
                      <p className="text-xs text-[var(--text-muted)] mt-1">نسخه {recipientType === "ADMIN" ? "مدیریتی" : "مشتری"} · قابل ویرایش در پنل سرویس پیامکی</p>
                    </div>
                    <button type="button" onClick={() => void copyTemplateText()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold">
                      <Copy className="h-4 w-4" /> کپی متن آماده
                    </button>
                  </div>
                  <textarea className={fieldClass + " min-h-24 leading-7"} readOnly value={activePreset.templateTextFa} aria-label="متن فارسی آماده پیامک" />
                  <div className="text-xs leading-6 text-[var(--text-secondary)]">
                    <strong>پارامترهای پیشنهادی:</strong> <span dir="ltr" className="font-mono">{activePreset.parameterNames.join(", ")}</span>
                  </div>
                  {templateCopyStatus && <p role="status" aria-live="polite" className="text-xs text-[var(--text-muted)]">{templateCopyStatus}</p>}
                  <p className="text-xs leading-6 text-[var(--text-muted)]">
                    متن بالا باید ابتدا در پنل سرویس‌دهنده به‌عنوان الگو ثبت شود؛ سپس شناسه الگو را در این فرم وارد کن. شیوه نوشتن متغیرها در پنل هر سرویس‌دهنده ممکن است متفاوت باشد.
                  </p>
                  {selectedEventDefinition?.marketingConsentRequired && <p role="alert" className="text-xs leading-6 font-bold text-amber-700 dark:text-amber-300">این رویداد بازاریابی است و ارسال واقعی آن باید به رضایت صریح و فعال پیامکی مشتری محدود بماند.</p>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={Boolean(busy) || !templateId.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" /> {busy === "binding" ? "در حال ذخیره..." : "ذخیره قالب"}</button>
                <button type="button" onClick={() => { setTemplateId(""); setParameterNames("OrderNumber, CustomerName, Amount"); setPriority("10"); setEnabled(true); }} className="min-h-10 rounded-xl border border-[var(--border-color)] px-4 text-xs font-bold">پاک‌کردن فرم</button>
              </div>
              <div className="max-h-64 space-y-2 overflow-auto border-t border-[var(--border-color)] pt-3">
                {bindings.length === 0 ? <p className="text-xs text-[var(--text-muted)]">هنوز قالبی ثبت نشده است.</p> : bindings.map((binding) => (
                  <button type="button" key={`${binding.eventKey}:${binding.provider}:${binding.recipientType}`} onClick={() => editBinding(binding)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] p-2.5 text-right">
                    <span className="min-w-0"><span className="block truncate text-xs font-bold text-[var(--text-main)]">{EVENT_OPTIONS.find((e) => e.key === binding.eventKey)?.label || binding.eventKey}</span><span className="mt-1 block text-[10px] text-[var(--text-muted)]" dir="ltr">{binding.provider} · {binding.templateType} · {binding.recipientType} · {binding.templateId}</span></span>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${binding.enabled ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-[var(--bg-card)] text-[var(--text-muted)]"}`}>{binding.enabled ? "فعال" : "خاموش"}</span>
                  </button>
                ))}
              </div>
            </form>

            <form onSubmit={saveCredentials} className="space-y-3 rounded-xl border border-[var(--border-color)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black text-[var(--text-main)]">۲. اطلاعات اتصال {PROVIDERS.find((item) => item.key === credentialProvider)?.label}</h4>
                <select className="min-h-9 rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] px-2 text-xs" value={credentialProvider} onChange={(e) => setCredentialProvider(e.target.value as ProviderKey)}>{PROVIDERS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] p-3 text-[10px] leading-5 text-[var(--text-muted)]">
                {credentialStatus?.configured ? "این Provider قبلاً تنظیم شده است. فیلدهای Secret خالی بمانند تا مقدار فعلی حفظ شود." : "اطلاعات اتصال هنوز ثبت نشده است. مقادیر Secret فقط رمزنگاری‌شده در بک‌اند ذخیره می‌شوند."}
                {credentialStatus?.apiKeyMasked && <span className="mt-1 block" dir="ltr">API Key: {credentialStatus.apiKeyMasked}</span>}
                {credentialStatus?.usernameMasked && <span className="mt-1 block" dir="ltr">Username: {credentialStatus.usernameMasked}</span>}
                {credentialStatus?.sender && <span className="mt-1 block" dir="ltr">Sender: {credentialStatus.sender}</span>}
                {credentialStatus?.webhookHost && <span className="mt-1 block" dir="ltr">Webhook host: {credentialStatus.webhookHost}</span>}
              </div>
              {credentialProvider !== "MELIPAYAMAK" && credentialProvider !== "CUSTOM" && <label><span className={labelClass}>API Key</span><input className={fieldClass} type="password" autoComplete="new-password" dir="ltr" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="خالی = حفظ کلید قبلی" /></label>}
              {credentialProvider === "IPPANEL" && <label><span className={labelClass}>خط ارسال / Sender</span><input className={fieldClass} dir="ltr" value={sender} onChange={(e) => setSender(e.target.value)} placeholder="شماره یا خط اختصاصی" /></label>}
              {credentialProvider === "MELIPAYAMAK" && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label><span className={labelClass}>نام کاربری API</span><input className={fieldClass} dir="ltr" value={username} onChange={(e) => setUsername(e.target.value)} /></label><label><span className={labelClass}>رمز API</span><input className={fieldClass} type="password" autoComplete="new-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="خالی = حفظ رمز قبلی" /></label></div>}
              {credentialProvider === "CUSTOM" && <div className="space-y-3"><label><span className={labelClass}>آدرس HTTPS وب‌هوک</span><input className={fieldClass} type="url" dir="ltr" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://sms.example.ir/send" /></label><label><span className={labelClass}>Webhook Secret (حداقل ۲۴ نویسه)</span><input className={fieldClass} type="password" autoComplete="new-password" dir="ltr" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} /></label><label><span className={labelClass}>دامنه‌های مجاز با کاما</span><input className={fieldClass} dir="ltr" value={allowedHosts} onChange={(e) => setAllowedHosts(e.target.value)} placeholder="sms.example.ir" /></label></div>}
              <button type="submit" disabled={Boolean(busy)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" /> {busy === "credentials" ? "در حال ذخیره..." : "ذخیره امن اتصال"}</button>
            </form>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[var(--border-color)] p-4">
              <h4 className="text-xs font-black text-[var(--text-main)]">۳. گیرندگان پیامک مدیران و اپراتورها</h4>
              <form onSubmit={addRecipient} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label><span className={labelClass}>عنوان گیرنده</span><input className={fieldClass} value={recipientLabel} onChange={(e) => setRecipientLabel(e.target.value)} placeholder="مثلاً مدیر فروش" /></label><label><span className={labelClass}>شماره موبایل</span><input className={fieldClass} dir="ltr" inputMode="tel" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} placeholder="09xxxxxxxxx" /></label></div>
                <div className="flex flex-wrap gap-x-4 gap-y-2">{roleOptions.map((role) => <label key={role.key} className="flex items-center gap-2 text-[11px] text-[var(--text-main)]"><input type="checkbox" checked={recipientRoles.includes(role.key)} onChange={() => toggleRole(role.key)} className="h-4 w-4 accent-[var(--accent-primary)]" />{role.label}</label>)}</div>
                <button type="submit" disabled={Boolean(busy) || !recipientPhone.trim() || recipientRoles.length === 0} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" /> ثبت گیرنده</button>
              </form>
              <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
                {recipients.length === 0 ? <p className="text-xs text-[var(--text-muted)]">گیرنده مدیریتی ثبت نشده است.</p> : recipients.map((recipient) => <div key={recipient.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] p-2.5"><div><div className="text-xs font-bold text-[var(--text-main)]">{recipient.label} · <span dir="ltr">{recipient.phoneMasked}</span></div><div className="mt-1 text-[10px] text-[var(--text-muted)]">{recipient.roles.map((role) => roleOptions.find((item) => item.key === role)?.label || role).join("، ")}</div></div><button type="button" onClick={() => void toggleRecipient(recipient)} disabled={Boolean(busy)} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-[10px] font-bold disabled:opacity-50">{recipient.enabled ? "غیرفعال‌کردن" : "فعال‌کردن"}</button></div>)}
              </div>
            </div>

            <form onSubmit={sendTest} className="space-y-3 rounded-xl border border-[var(--border-color)] p-4">
              <div className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-[var(--accent-primary)]" /><h4 className="text-xs font-black text-[var(--text-main)]">۴. تست کنترل‌شده قالب</h4></div>
              <p className="text-[10px] leading-5 text-[var(--text-muted)]">ارسال فقط با فشردن دکمه و تأیید جداگانه انجام می‌شود و ممکن است هزینه واقعی پیامک داشته باشد. تست خودکار یا ارسال به شماره‌های مدیران انجام نمی‌شود.</p>
              <label><span className={labelClass}>شماره موبایل مقصد تست</span><input className={fieldClass} dir="ltr" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="09xxxxxxxxx" /></label>
              <label><span className={labelClass}>پارامترها به‌صورت JSON</span><textarea className={fieldClass + " min-h-28 font-mono text-xs"} dir="ltr" value={testParameters} onChange={(e) => setTestParameters(e.target.value)} /></label>
              <button type="submit" disabled={Boolean(busy) || !testPhone.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-bold text-amber-700 dark:text-amber-300 disabled:opacity-50"><Send className="h-4 w-4" /> {busy === "test" ? "در حال ارسال..." : "ارسال پیامک واقعی آزمایشی"}</button>
            </form>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--border-color)] p-4">
            <h4 className="text-xs font-black text-[var(--text-main)]">۵. تاریخچه واقعی تلاش‌های پیامک</h4>
            {deliveries.length === 0 ? <p className="text-xs text-[var(--text-muted)]">هنوز تلاش پیامکی ثبت نشده است.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-right text-[11px]"><thead><tr className="border-b border-[var(--border-color)] text-[var(--text-muted)]"><th className="p-2">رویداد</th><th className="p-2">گیرنده</th><th className="p-2">سرویس</th><th className="p-2">نتیجه</th><th className="p-2">شناسه پیام</th><th className="p-2">زمان</th></tr></thead><tbody>{deliveries.map((item) => <tr key={item.id} className="border-b border-[var(--border-color)] last:border-0"><td className="p-2 font-semibold">{item.eventKey}</td><td className="p-2" dir="ltr">{item.recipientMasked}</td><td className="p-2">{item.provider}</td><td className={`p-2 font-bold ${item.status === "SENT" ? "text-emerald-600" : "text-rose-600"}`}>{item.status}{item.errorMessage ? <span className="block max-w-48 truncate font-normal text-[var(--text-muted)]">{item.errorMessage}</span> : null}</td><td className="p-2 font-mono" dir="ltr">{item.providerMessageId || "—"}</td><td className="p-2" dir="ltr">{new Date(item.createdAt).toLocaleString("fa-IR")}</td></tr>)}</tbody></table></div>}
          </div>
        </>
      )}
      <ConfirmActionDialog
        open={showTestSmsConfirm}
        title="تأیید ارسال پیامک واقعی"
        description={`این اقدام یک پیامک واقعی به شماره ${testPhone} ارسال می‌کند و ممکن است هزینه داشته باشد. شماره و رویداد انتخاب‌شده را بررسی کن؛ فقط با تأیید صریح تو ارسال انجام می‌شود.`}
        confirmLabel="ارسال پیامک واقعی"
        confirmTone="danger"
        busy={busy === "test"}
        onConfirm={confirmSendTest}
        onCancel={() => { if (busy !== "test") setShowTestSmsConfirm(false); }}
      />
    </section>
  );
};