import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Edit3, MapPin, Plus, RefreshCw, Save, Truck, X } from "lucide-react";

type ProviderAccount = {
  id: string;
  provider: "TAPIN" | "MANUAL";
  externalShopId: string;
  enabled: boolean;
  verificationStatus: "UNVERIFIED" | "VERIFIED" | "REJECTED" | "NOT_REQUIRED";
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  settings?: { provinceCode?: number | null; cityCode?: number | null; defaultBoxId?: number | null; packageWeightGrams?: number | null };
};

type ShippingOrigin = {
  id: string;
  label: string;
  supplierId: string;
  supplierName: string;
  active: boolean;
  isDefaultForSupplier: boolean;
  isDefaultWarehouse: boolean;
  address: {
    province: string;
    city: string;
    street: string;
    postalCode?: string;
  };
  contact: {
    name?: string;
    phone?: string;
    [key: string]: unknown;
  };
  providerAccounts: ProviderAccount[];
  createdAt: string;
  updatedAt: string;
};

type OriginForm = {
  label: string;
  supplierId: string;
  supplierName: string;
  province: string;
  city: string;
  street: string;
  postalCode: string;
  contactName: string;
  contactPhone: string;
};

const emptyForm: OriginForm = {
  label: "",
  supplierId: "",
  supplierName: "",
  province: "",
  city: "",
  street: "",
  postalCode: "",
  contactName: "",
  contactPhone: "",
};

const fieldClass = "w-full min-h-10 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]";
const labelClass = "mb-1.5 block text-xs font-bold text-[var(--text-main)]";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.success === false) {
    throw new Error(result?.error || result?.message || `درخواست ناموفق بود (HTTP ${response.status})`);
  }
  return result as T;
}

function accountStatus(account: ProviderAccount) {
  if (account.provider === "MANUAL") {
    return account.enabled
      ? { title: "مسیر دستی فعال", detail: "نیازمند ثبت حامل و کد رهگیری توسط مدیر", tone: "success" }
      : { title: "مسیر دستی غیرفعال", detail: "در صورت نیاز می‌توان آن را فعال کرد.", tone: "muted" };
  }
  if (account.verificationStatus === "VERIFIED" && account.enabled) {
    return { title: "تاپین تأییدشده", detail: "Shop ID توسط سرویس اعتبارسنجی شده است.", tone: "success" };
  }
  return {
    title: "در انتظار اعتبارسنجی تاپین",
    detail: "Shop ID ذخیره شده اما اتصال غیرفعال است؛ Booking انجام نمی‌شود.",
    tone: "warning",
  };
}

const ProviderAccountForm: React.FC<{
  origin: ShippingOrigin;
  onSaved: () => void;
  onError: (message: string) => void;
}> = ({ origin, onSaved, onError }) => {
  const currentTapin = origin.providerAccounts.find((item) => item.provider === "TAPIN");
  const currentManual = origin.providerAccounts.find((item) => item.provider === "MANUAL");
  const [provider, setProvider] = useState<"TAPIN" | "MANUAL">(currentTapin ? "TAPIN" : "MANUAL");
  const [shopId, setShopId] = useState(currentTapin?.externalShopId || "");
  const [manualEnabled, setManualEnabled] = useState(currentManual?.enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [checkingCredit, setCheckingCredit] = useState(false);
  const [tapinCredit, setTapinCredit] = useState<{ creditRawAmount: number; tapinMoneyUnit: "TOMAN" | "RIAL" | null; currencyConfirmed: boolean } | null>(null);
  const [tapinBoxes, setTapinBoxes] = useState<Array<{ pk: number; title: string; length: number; width: number; height: number }>>([]);
  const [defaultBoxId, setDefaultBoxId] = useState(String(currentTapin?.settings?.defaultBoxId || ""));
  const [packageWeightGrams, setPackageWeightGrams] = useState(String(currentTapin?.settings?.packageWeightGrams ?? ""));
  const [savingShippingDefaults, setSavingShippingDefaults] = useState(false);

  useEffect(() => {
    setShopId(currentTapin?.externalShopId || "");
    setManualEnabled(currentManual?.enabled ?? true);
    setDefaultBoxId(String(currentTapin?.settings?.defaultBoxId || ""));
    setPackageWeightGrams(String(currentTapin?.settings?.packageWeightGrams ?? ""));
    if (currentTapin) setProvider("TAPIN");
  }, [currentTapin?.externalShopId, currentManual?.enabled, currentTapin?.settings?.defaultBoxId, currentTapin?.settings?.packageWeightGrams]);

  useEffect(() => {
    if (!currentTapin?.enabled || currentTapin.verificationStatus !== "VERIFIED") {
      setTapinBoxes([]);
      return;
    }
    let cancelled = false;
    requestJson<{ boxes: Array<{ pk: number; title: string; length: number; width: number; height: number }> }>(
      `/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}/tapin-packing-boxes`
    ).then((result) => {
      if (!cancelled) setTapinBoxes(Array.isArray(result.boxes) ? result.boxes : []);
    }).catch(() => {
      if (!cancelled) setTapinBoxes([]);
    });
    return () => { cancelled = true; };
  }, [origin.id, currentTapin?.enabled, currentTapin?.verificationStatus]);

  const saveTapinDefaults = async () => {
    if (!currentTapin?.enabled || currentTapin.verificationStatus !== "VERIFIED") return;
    setSavingShippingDefaults(true);
    try {
      await requestJson(`/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}/provider-settings`, {
        method: "PUT",
        body: JSON.stringify({ provider: "TAPIN", defaultBoxId: Number(defaultBoxId), packageWeightGrams: Number(packageWeightGrams) }),
      });
      onSaved();
    } catch (error: any) {
      onError(error?.message || "ذخیره تنظیمات بسته‌بندی تاپین ناموفق بود.");
    } finally {
      setSavingShippingDefaults(false);
    }
  };

  const verifyTapin = async () => {
    if (!currentTapin || shopId.trim() !== currentTapin.externalShopId) return;
    setVerifying(true);
    try {
      await requestJson(
        `/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}/verify-tapin`,
        { method: "POST", body: JSON.stringify({}) }
      );
      onSaved();
    } catch (error: any) {
      onError(error?.message || "اعتبارسنجی Shop ID از تاپین ناموفق بود.");
    } finally {
      setVerifying(false);
    }
  };

  const checkTapinCredit = async () => {
    if (!currentTapin?.enabled || currentTapin.verificationStatus !== "VERIFIED") return;
    setCheckingCredit(true);
    try {
      const result = await requestJson<{
        creditRawAmount: number;
        tapinMoneyUnit: "TOMAN" | "RIAL" | null;
        currencyConfirmed: boolean;
      }>(`/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}/tapin-credit`);
      setTapinCredit(result);
    } catch (error: any) {
      onError(error?.message || "دریافت اعتبار کیف پول تاپین ناموفق بود.");
    } finally {
      setCheckingCredit(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await requestJson(`/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}/provider-account`, {
        method: "PUT",
        body: JSON.stringify({
          provider,
          externalShopId: provider === "TAPIN" ? shopId.trim() : "",
          enabled: provider === "MANUAL" ? manualEnabled : false,
        }),
      });
      onSaved();
    } catch (error: any) {
      onError(error?.message || "ذخیره اتصال مبدأ ناموفق بود.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="mt-4 space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3">
      <div className="text-xs font-black text-[var(--text-main)]">اتصال مبدأ به سرویس ارسال</div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label>
          <span className={labelClass}>نوع مسیر</span>
          <select className={fieldClass} value={provider} onChange={(event) => setProvider(event.target.value as "TAPIN" | "MANUAL")}>
            <option value="TAPIN">تاپین</option>
            <option value="MANUAL">ثبت دستی حامل</option>
          </select>
        </label>
        {provider === "TAPIN" ? (
          <label>
            <span className={labelClass}>Shop ID تأییدشده فروشگاه</span>
            <input className={fieldClass} dir="ltr" value={shopId} onChange={(event) => setShopId(event.target.value)} placeholder="فقط شناسه واقعی دریافتی از تاپین" />
          </label>
        ) : (
          <label className="flex items-center gap-2 pt-7 text-xs font-bold text-[var(--text-main)]">
            <input type="checkbox" checked={manualEnabled} onChange={(event) => setManualEnabled(event.target.checked)} className="h-4 w-4 accent-[var(--accent-primary)]" />
            مسیر ثبت دستی فعال باشد
          </label>
        )}
      </div>
      <div className="text-[11px] leading-6 text-[var(--text-muted)]">
        {provider === "TAPIN"
          ? "ثبت این شناسه فقط نگاشت محلی را ذخیره می‌کند. تا وقتی API سمت سرور آن را تأیید نکرده، حساب غیرفعال می‌ماند. Token تاپین در این فرم دریافت یا ذخیره نمی‌شود."
          : "این گزینه فقط ثبت دستی شرکت حمل، بارکد و کد رهگیری را برای مدیر مجاز می‌کند؛ نرخ یا وضعیت خودکار تولید نمی‌شود."}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving || verifying || (provider === "TAPIN" && !shopId.trim())} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-bold text-white disabled:opacity-50">
          <Save className="h-3.5 w-3.5" /> {saving ? "در حال ذخیره..." : "ذخیره نگاشت"}
        </button>
        {provider === "TAPIN" && currentTapin && currentTapin.verificationStatus !== "VERIFIED" && shopId.trim() === currentTapin.externalShopId ? (
          <button type="button" onClick={() => void verifyTapin()} disabled={saving || verifying} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
            <CheckCircle2 className="h-3.5 w-3.5" /> {verifying ? "در حال اعتبارسنجی از تاپین..." : "اعتبارسنجی واقعی Shop ID"}
          </button>
        ) : null}
        {provider === "TAPIN" && currentTapin?.enabled && currentTapin.verificationStatus === "VERIFIED" ? (
          <button type="button" onClick={() => void checkTapinCredit()} disabled={checkingCredit} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
            <RefreshCw className="h-3.5 w-3.5" /> {checkingCredit ? "در حال دریافت..." : "استعلام اعتبار کیف پول"}
          </button>
        ) : null}
      </div>
      {provider === "TAPIN" && !currentTapin ? (
        <p className="text-[10px] leading-5 text-[var(--text-muted)]">پس از ذخیره Shop ID، دکمه اعتبارسنجی فعال می‌شود.</p>
      ) : null}
      {provider === "TAPIN" && currentTapin?.enabled && currentTapin.verificationStatus === "VERIFIED" ? (
        <div className="space-y-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3">
          <div className="text-[11px] font-bold text-[var(--text-main)]">پیش‌فرض بسته‌بندی این مبدأ</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label>
              <span className={labelClass}>بسته تاپین</span>
              <select className={fieldClass} value={defaultBoxId} onChange={(event) => setDefaultBoxId(event.target.value)}>
                <option value="">انتخاب بسته از فهرست رسمی تاپین</option>
                {tapinBoxes.map((box) => <option key={box.pk} value={box.pk}>{box.title} · {box.length}×{box.width}×{box.height} · #{box.pk}</option>)}
              </select>
            </label>
            <label>
              <span className={labelClass}>وزن بسته‌بندی (گرم)</span>
              <input className={fieldClass} type="number" min="0" max="30000" step="1" value={packageWeightGrams} onChange={(event) => setPackageWeightGrams(event.target.value)} placeholder="مثلاً ۱۵۰" />
            </label>
          </div>
          <p className="text-[10px] leading-5 text-[var(--text-muted)]">این وزن فقط وزن بسته خالی است؛ وزن واقعی هر محصول جداگانه در کاتالوگ ثبت می‌شود. بدون هر دو مقدار، نرخ Checkout تاپین محاسبه نمی‌شود.</p>
          <button type="button" onClick={() => void saveTapinDefaults()} disabled={savingShippingDefaults || !defaultBoxId || packageWeightGrams === "" || !tapinBoxes.some((box) => String(box.pk) === defaultBoxId)} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
            {savingShippingDefaults ? "در حال ذخیره..." : "ذخیره پیش‌فرض بسته‌بندی"}
          </button>
        </div>
      ) : null}
      {tapinCredit ? (
        <div role="status" className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-xs">
          <div className="font-bold text-[var(--text-main)]">اعتبار کیف پول از پاسخ زنده تاپین</div>
          <div className="mt-1 text-sm font-black tabular-nums" dir="ltr">
            {tapinCredit.creditRawAmount.toLocaleString("fa-IR")} {tapinCredit.currencyConfirmed ? (tapinCredit.tapinMoneyUnit === "TOMAN" ? "تومان" : "ریال") : "واحد تأییدنشده"}
          </div>
          {!tapinCredit.currencyConfirmed ? <p className="mt-1 text-[10px] leading-5 text-amber-700 dark:text-amber-300">مستند API تاپین واحد مبلغ اعتبار را مشخص نکرده است؛ این عدد خام است و معادل تومان/ریال فرض نشده.</p> : null}
        </div>
      ) : null}
    </form>
  );
};

export const ShippingOriginsManager: React.FC<{ canEdit?: boolean }> = ({ canEdit = false }) => {
  const [origins, setOrigins] = useState<ShippingOrigin[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const [form, setForm] = useState<OriginForm>(emptyForm);
  const [tapinNetwork, setTapinNetwork] = useState<{ policy: { enforce: boolean; expectedEgressIp: string }; currentEgressIp?: string; matchesExpectedIp?: boolean } | null>(null);
  const [tapinNetworkSaving, setTapinNetworkSaving] = useState(false);
  const [tapinNetworkError, setTapinNetworkError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [result, network] = await Promise.all([
        requestJson<{ origins: ShippingOrigin[] }>("/api/v1/admin/shipping/origins"),
        requestJson<{ policy: { enforce: boolean; expectedEgressIp: string }; currentEgressIp?: string; matchesExpectedIp?: boolean }>("/api/v1/admin/shipping/tapin/network").catch((error: any) => {
          setTapinNetworkError(error?.message || "IP خروجی سرور دریافت نشد.");
          return null;
        }),
      ]);
      setOrigins(Array.isArray(result.origins) ? result.origins : []);
      if (network) { setTapinNetwork(network); setTapinNetworkError(""); }
    } catch (cause: any) {
      setError(cause?.message || "دریافت مبدأهای ارسال ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const updateTapinNetworkPolicy = async (enforce: boolean) => {
    if (tapinNetworkSaving) return;
    setTapinNetworkSaving(true);
    setTapinNetworkError("");
    setError("");
    setNotice("");
    try {
      const result = await requestJson("/api/v1/admin/shipping/tapin/network", {
        method: "PUT",
        body: JSON.stringify({ enforce, expectedEgressIp: tapinNetwork?.currentEgressIp || tapinNetwork?.policy.expectedEgressIp || "" }),
      });
      setTapinNetwork(result as any);
      setNotice((result as any).message || (enforce ? "کنترل IP داخلی گوردیه فعال شد." : "کنترل IP داخلی گوردیه خاموش شد."));
    } catch (cause: any) {
      setTapinNetworkError(cause?.message || "تغییر کنترل IP گوردیه ناموفق بود.");
      await load();
    } finally {
      setTapinNetworkSaving(false);
    }
  };

  const updateField = (key: keyof OriginForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const beginEdit = (origin: ShippingOrigin) => {
    setEditingId(origin.id);
    setForm({
      label: origin.label || "",
      supplierId: origin.supplierId || "",
      supplierName: origin.supplierName || "",
      province: origin.address?.province || "",
      city: origin.address?.city || "",
      street: origin.address?.street || "",
      postalCode: origin.address?.postalCode || "",
      contactName: origin.contact?.name || "",
      contactPhone: origin.contact?.phone || "",
    });
    setNotice("");
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const saveOrigin = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      label: form.label.trim(),
      supplierId: form.supplierId.trim(),
      supplierName: form.supplierName.trim(),
      address: {
        province: form.province.trim(),
        city: form.city.trim(),
        street: form.street.trim(),
        postalCode: form.postalCode.trim(),
      },
      contact: {
        name: form.contactName.trim(),
        phone: form.contactPhone.trim(),
      },
    };
    try {
      await requestJson(
        editingId ? `/api/v1/admin/shipping/origins/${encodeURIComponent(editingId)}` : "/api/v1/admin/shipping/origins",
        { method: editingId ? "PATCH" : "POST", body: JSON.stringify(payload) }
      );
      setNotice(editingId ? "اطلاعات مبدأ به‌روزرسانی شد." : "مبدأ جدید ثبت شد.");
      resetForm();
      await load();
    } catch (cause: any) {
      setError(cause?.message || "ذخیره مبدأ ناموفق بود.");
    } finally {
      setSaving(false);
    }
  };

  const toggleOrigin = async (origin: ShippingOrigin) => {
    setError("");
    setNotice("");
    try {
      await requestJson(`/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !origin.active }),
      });
      setNotice(origin.active ? "مبدأ غیرفعال شد؛ سوابق قبلی حفظ شدند." : "مبدأ فعال شد.");
      await load();
    } catch (cause: any) {
      setError(cause?.message || "تغییر وضعیت مبدأ ناموفق بود.");
    }
  };

  const setDefaultOrigin = async (origin: ShippingOrigin) => {
    setDefaultingId(origin.id);
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ message?: string }>(
        `/api/v1/admin/shipping/origins/${encodeURIComponent(origin.id)}/default`,
        { method: "PUT", body: JSON.stringify({}) }
      );
      setNotice(result.message || "مبدأ پیش‌فرض ثبت شد.");
      await load();
    } catch (cause: any) {
      setError(cause?.message || "تعیین مبدأ پیش‌فرض ناموفق بود.");
    } finally {
      setDefaultingId(null);
    }
  };

  const field = (key: keyof OriginForm, title: string, required = false, direction: "rtl" | "ltr" = "rtl", placeholder = "") => (
    <label key={key}>
      <span className={labelClass}>{title}{required ? " *" : ""}</span>
      <input className={fieldClass} dir={direction} value={form[key]} onChange={(event) => updateField(key, event.target.value)} placeholder={placeholder} required={required} />
    </label>
  );

  return (
    <section className="space-y-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-black text-[var(--text-main)]">مبدأهای انبار و تأمین‌کنندگان</h3>
          </div>
          <p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">
            نشانی و اطلاعات تماس هر مبدأ به‌صورت رمزنگاری‌شده نگهداری می‌شود. برای هر تأمین‌کننده و برای انبار مرکزی، مبدأ پیش‌فرض را صریحاً تعیین کن؛ این انتخاب فقط روی سفارش‌های جدید اثر می‌گذارد.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> تازه‌سازی
        </button>
      </div>

      {canEdit ? (
        <div className="space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-[var(--text-main)]">کنترل IP اتصال تاپین در گوردیه</h4>
              <p className="mt-1 text-[10px] leading-5 text-[var(--text-muted)]">این کلید فقط درخواست‌های خروجی گوردیه را با IP مورداعتماد تطبیق می‌دهد؛ تنظیم whitelist واقعی تاپین در پنل مدیریت توکن انجام می‌شود.</p>
            </div>
            <span className={tapinNetwork?.policy.enforce ? "rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300" : "rounded-full bg-[var(--bg-card)] px-2 py-1 text-[10px] font-bold text-[var(--text-muted)]"}>
              {tapinNetwork?.policy.enforce ? "کنترل داخلی روشن" : "کنترل داخلی خاموش"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">IP خروجی فعلی لیارا:</span>
            <bdi dir="ltr" className="font-mono font-bold text-[var(--text-main)]">{tapinNetwork?.currentEgressIp || "دریافت‌نشده"}</bdi>
            {tapinNetwork?.currentEgressIp ? <button type="button" onClick={() => void navigator.clipboard?.writeText(tapinNetwork.currentEgressIp || "")} className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[10px] font-bold">کپی IP</button> : null}
            <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[10px] font-bold">تازه‌سازی IP</button>
          </div>
          {tapinNetworkError ? <p role="alert" className="text-[10px] leading-5 text-rose-600">{tapinNetworkError}</p> : null}
          {tapinNetwork?.policy.enforce && !tapinNetwork.matchesExpectedIp ? <p className="text-[10px] leading-5 text-amber-700 dark:text-amber-300">IP فعلی با IP مورداعتماد فرق دارد؛ درخواست‌های API تاپین در گوردیه متوقف می‌شوند.</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void updateTapinNetworkPolicy(true)} disabled={tapinNetworkSaving || !tapinNetwork?.currentEgressIp || tapinNetwork.policy.enforce} className="min-h-9 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-bold text-white disabled:opacity-50">{tapinNetworkSaving ? "در حال ذخیره..." : "روشن‌کردن کنترل IP داخلی"}</button>
            <button type="button" onClick={() => void updateTapinNetworkPolicy(false)} disabled={tapinNetworkSaving || !tapinNetwork?.policy.enforce} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">خاموش‌کردن کنترل IP داخلی</button>
            <a href="https://panel.tapin.ir/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold">پنل مدیریت توکن تاپین</a>
          </div>
          <p className="text-[10px] leading-5 text-[var(--text-muted)]">برای فعال‌سازی محدودیت واقعی: IP بالا را در صفحه مدیریت توکن تاپین ثبت کن و گزینه «امکان استفاده فقط یک IP مشخص‌شده» را همان‌جا روشن کن. خاموش‌کردن کنترل این بخش، whitelist تاپین را خاموش نمی‌کند.</p>
        </div>
      ) : null}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-6 text-rose-700 dark:text-rose-300"><AlertCircle className="mt-1 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-6 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0" />{notice}</div>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)]">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black text-[var(--text-main)]">فهرست مبدأها</h4>
            <span className="text-[10px] text-[var(--text-muted)]">{origins.length} مبدأ ثبت‌شده</span>
          </div>
          {loading ? <div className="py-8 text-center text-xs text-[var(--text-muted)]">در حال بارگذاری...</div> : null}
          {!loading && origins.length === 0 ? <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-xs leading-6 text-[var(--text-muted)]">هنوز مبدأیی ثبت نشده است. ابتدا یک انبار واقعی یا مبدأ تأمین‌کننده ثبت کن.</div> : null}
          {origins.map((origin) => (
            <article key={origin.id} className="rounded-xl border border-[var(--border-color)] p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-[var(--text-main)]">{origin.label}</span>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${origin.active ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-[var(--bg-main)] text-[var(--text-muted)]"}`}>{origin.active ? "فعال" : "غیرفعال"}</span>
                    {origin.isDefaultForSupplier ? <span className="rounded-full bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-700 dark:text-sky-300">مبدأ پیش‌فرض تأمین‌کننده</span> : null}
                    {origin.isDefaultWarehouse ? <span className="rounded-full bg-violet-500/10 px-2 py-1 text-[10px] font-bold text-violet-700 dark:text-violet-300">انبار اصلی گُردیه</span> : null}
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">{origin.supplierName || "انبار/مبدأ مستقل"} {origin.supplierId ? `· ${origin.supplierId}` : ""}</p>
                  <p className="mt-2 text-[11px] leading-6 text-[var(--text-main)]">{origin.address.province}، {origin.address.city}، {origin.address.street}</p>
                  {origin.address.postalCode ? <p className="text-[10px] text-[var(--text-muted)]">کدپستی: <span dir="ltr">{origin.address.postalCode}</span></p> : null}
                  {origin.contact?.phone ? <p className="text-[10px] text-[var(--text-muted)]">تماس: <span dir="ltr">{origin.contact.phone}</span></p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {canEdit ? <>
                    <button type="button" onClick={() => beginEdit(origin)} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border-color)] px-2.5 text-[10px] font-bold"><Edit3 className="h-3 w-3" /> ویرایش</button>
                    <button type="button" onClick={() => void toggleOrigin(origin)} className="min-h-8 rounded-lg border border-[var(--border-color)] px-2.5 text-[10px] font-bold">{origin.active ? "غیرفعال‌کردن" : "فعال‌کردن"}</button>
                    {origin.active && !origin.isDefaultForSupplier && !origin.isDefaultWarehouse ? (
                      <button type="button" onClick={() => void setDefaultOrigin(origin)} disabled={defaultingId !== null} className="min-h-8 rounded-lg border border-[var(--border-color)] px-2.5 text-[10px] font-bold disabled:opacity-50">
                        {defaultingId === origin.id ? "در حال ثبت..." : origin.supplierId ? "تعیین مبدأ پیش‌فرض تأمین‌کننده" : "تعیین انبار اصلی گُردیه"}
                      </button>
                    ) : null}
                  </> : null}
                </div>
              </div>

              <div className="mt-3 space-y-2 border-t border-[var(--border-color)] pt-3">
                {origin.providerAccounts.length === 0 ? <p className="text-[10px] text-[var(--text-muted)]">هنوز سرویس‌دهنده‌ای به این مبدأ متصل نشده است.</p> : origin.providerAccounts.map((account) => {
                  const status = accountStatus(account);
                  return (
                    <div key={account.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-[var(--bg-main)] p-2.5">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-bold text-[var(--text-main)]"><Truck className="h-3.5 w-3.5" />{account.provider === "TAPIN" ? "تاپین" : "حمل دستی"} · {status.title}</div>
                        <p className={`mt-1 text-[10px] leading-5 ${status.tone === "success" ? "text-emerald-700 dark:text-emerald-300" : status.tone === "warning" ? "text-amber-700 dark:text-amber-300" : "text-[var(--text-muted)]"}`}>{status.detail}</p>
                        {account.externalShopId ? <p className="mt-1 text-[10px] text-[var(--text-muted)]" dir="ltr">Shop ID: {account.externalShopId}</p> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              {canEdit ? <ProviderAccountForm origin={origin} onSaved={() => { setNotice("نگاشت سرویس‌دهنده ذخیره شد."); void load(); }} onError={setError} /> : null}
            </article>
          ))}
        </div>

        {canEdit ? (
        <form onSubmit={saveOrigin} className="h-fit space-y-3 rounded-xl border border-[var(--border-color)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-black text-[var(--text-main)]">{editingId ? "ویرایش مبدأ" : "ثبت مبدأ جدید"}</h4>
            {editingId ? <button type="button" onClick={resetForm} aria-label="لغو ویرایش" className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-main)]"><X className="h-4 w-4" /></button> : null}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field("label", "عنوان مبدأ", true, "rtl", "انبار مرکزی تهران")}
            {field("supplierName", "نام تأمین‌کننده", false, "rtl", "نام واقعی تأمین‌کننده")}
            {field("supplierId", "شناسه تأمین‌کننده", false, "ltr", "شناسه داخلی")}
            {field("province", "استان", true)}
            {field("city", "شهر", true)}
            {field("postalCode", "کدپستی ده‌رقمی", true, "ltr", "کدپستی واقعی")}
            {field("contactName", "نام مسئول ارسال", true)}
            {field("contactPhone", "شماره تماس مسئول", true, "ltr", "شماره تماس واقعی")}
            <label className="sm:col-span-2">
              <span className={labelClass}>نشانی کامل مبدأ *</span>
              <textarea className={fieldClass + " min-h-24"} value={form.street} onChange={(event) => updateField("street", event.target.value)} required placeholder="نشانی کامل، پلاک، واحد و اطلاعات لازم برای جمع‌آوری" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" />{saving ? "در حال ذخیره..." : editingId ? "ذخیره تغییرات" : "ثبت مبدأ"}</button>
            {!editingId ? <button type="button" onClick={() => setForm(emptyForm)} className="min-h-10 rounded-xl border border-[var(--border-color)] px-3 text-xs font-bold">پاک‌کردن فرم</button> : null}
          </div>
          <p className="text-[10px] leading-5 text-[var(--text-muted)]">اطلاعات این فرم برای مشتریان عمومی قابل مشاهده نیست؛ فقط کاربران مجاز عملیات/تأمین‌کنندگان از API مدیریتی به آن دسترسی دارند.</p>
        </form>
        ) : (
          <div className="h-fit rounded-xl border border-[var(--border-color)] p-4 text-xs leading-6 text-[var(--text-muted)]">
            این حساب فقط مجوز مشاهده مبدأها را دارد؛ برای ایجاد، ویرایش و اتصال Provider به مجوز ویرایش عملیات سفارش یا تأمین‌کننده نیاز است.
          </div>
        )}
      </div>
    </section>
  );
};
