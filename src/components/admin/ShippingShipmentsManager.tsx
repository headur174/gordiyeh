import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, RefreshCw, Search, Truck } from "lucide-react";

type ShipmentStatus =
  | "DRAFT" | "QUOTED" | "BOOKING_PENDING" | "BOOKED" | "LABEL_READY"
  | "PICKUP_PENDING" | "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY"
  | "DELIVERED" | "DELIVERY_FAILED" | "RETURN_INITIATED" | "RETURN_IN_TRANSIT"
  | "RETURNED" | "CANCEL_PENDING" | "CANCELLED" | "FAILED"
  | "MANUAL_REQUIRED" | "UNKNOWN";

type ShipmentRow = {
  id: string;
  orderId: string;
  orderNumber: string;
  originId: string;
  quoteId?: string | null;
  provider: "TAPIN" | "MANUAL";
  carrierCode: string;
  carrierName: string;
  serviceName: string;
  status: ShipmentStatus;
  trackingCode?: string | null;
  barcode?: string | null;
  createdAt: string;
  updatedAt: string;
};
type ShipmentEvent = {
  id: string;
  source: "TAPIN" | "MANUAL" | "SYSTEM";
  rawStatus: string;
  canonicalStatus: ShipmentStatus;
  occurredAt: string;
  receivedAt: string;
  actor: string;
  payload: Record<string, unknown>;
};
type ShipmentDetails = ShipmentRow & {
  recipient: Record<string, unknown>;
  origin: Record<string, unknown>;
  parcel: Record<string, unknown>;
  items: Array<{ id: string; orderItemKey: string; productId: string; quantity: number; snapshot: Record<string, unknown> }>;
  events: ShipmentEvent[];
  financialEntries: Array<{ id: string; entryType: string; direction: string; amount: number; currency: string; createdAt: string }>;
  quote?: {
    id: string;
    provider: "TAPIN" | "MANUAL";
    carrierName: string;
    serviceName: string;
    amount: number;
    currency: string;
    expiresAt: string;
    createdAt: string;
  } | null;
};
type OriginOption = { id: string; label: string; active: boolean; supplierId?: string; supplierName?: string };
type TapinProvince = { code: number; title: string; cities: Array<{ code: number; title: string }> };
type TapinQuotePreview = {
  quote: { send_price: number; just_send_price?: number; tax?: number; total: number };
  source: { province: string; city: string };
  destination: { province: string; city: string };
  packageWeightGrams: number;
  declaredGoodsValue: number;
  currency: "TAPIN_UNSPECIFIED";
  appliedToOrder: false;
  warning: string;
};

type DispatchPreview = {
  orderId: string;
  orderNumber: string;
  status: string;
  items: Array<{
    id: string;
    title: string;
    sku: string;
    supplierId: string;
    supplierName: string;
    shippingOriginId: string;
    shippingOriginLabel: string;
    quantity: number;
    allocatedQuantity: number;
    availableQuantity: number;
    unitPrice: number;
  }>;
};

const STATUS_LABELS: Record<ShipmentStatus, string> = {
  DRAFT: "پیش‌نویس",
  QUOTED: "دارای استعلام",
  BOOKING_PENDING: "در انتظار ثبت در سرویس‌دهنده",
  BOOKED: "ثبت‌شده",
  LABEL_READY: "لیبل آماده",
  PICKUP_PENDING: "در انتظار جمع‌آوری",
  PICKED_UP: "جمع‌آوری‌شده",
  IN_TRANSIT: "در حال انتقال",
  OUT_FOR_DELIVERY: "در مسیر تحویل",
  DELIVERED: "تحویل‌شده",
  DELIVERY_FAILED: "تحویل ناموفق",
  RETURN_INITIATED: "مرجوعی آغازشده",
  RETURN_IN_TRANSIT: "در مسیر برگشت",
  RETURNED: "به مبدأ برگشته",
  CANCEL_PENDING: "در انتظار لغو",
  CANCELLED: "لغوشده",
  FAILED: "ناموفق",
  MANUAL_REQUIRED: "نیازمند عملیات دستی",
  UNKNOWN: "وضعیت نامشخص",
};

const MANUAL_TRANSITIONS: Partial<Record<ShipmentStatus, ShipmentStatus[]>> = {
  MANUAL_REQUIRED: ["BOOKED", "FAILED", "CANCELLED"],
  BOOKED: ["LABEL_READY", "PICKUP_PENDING", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "CANCEL_PENDING", "RETURN_INITIATED"],
  LABEL_READY: ["PICKUP_PENDING", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "CANCEL_PENDING", "RETURN_INITIATED"],
  PICKUP_PENDING: ["PICKED_UP", "IN_TRANSIT", "DELIVERY_FAILED", "CANCEL_PENDING"],
  PICKED_UP: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED", "RETURN_IN_TRANSIT"],
  OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED", "RETURN_INITIATED"],
  DELIVERY_FAILED: ["OUT_FOR_DELIVERY", "RETURN_INITIATED", "RETURN_IN_TRANSIT"],
  RETURN_INITIATED: ["RETURN_IN_TRANSIT", "RETURNED"],
  RETURN_IN_TRANSIT: ["RETURNED"],
  CANCEL_PENDING: ["CANCELLED", "BOOKED", "PICKED_UP", "IN_TRANSIT", "DELIVERY_FAILED"],
  UNKNOWN: ["BOOKED", "FAILED", "MANUAL_REQUIRED", "PICKED_UP", "IN_TRANSIT"],
};

const fieldClass = "w-full min-h-10 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]";
const labelClass = "mb-1.5 block text-xs font-bold text-[var(--text-main)]";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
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

function formatTime(value: string) {
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? time.toLocaleString("fa-IR") : "—";
}

export const ShippingShipmentsManager: React.FC<{ canEdit?: boolean }> = ({ canEdit = false }) => {
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [origins, setOrigins] = useState<OriginOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [details, setDetails] = useState<ShipmentDetails | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [originFilter, setOriginFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [carrierName, setCarrierName] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [barcode, setBarcode] = useState("");
  const [trackingNote, setTrackingNote] = useState("");
  const [nextStatus, setNextStatus] = useState<ShipmentStatus | "">("");
  const [statusNote, setStatusNote] = useState("");

  const [dispatchLookup, setDispatchLookup] = useState("");
  const [dispatchPreview, setDispatchPreview] = useState<DispatchPreview | null>(null);
  const [dispatchQuantities, setDispatchQuantities] = useState<Record<string, string>>({});
  const [dispatchOriginId, setDispatchOriginId] = useState("");
  const [originResolutionReason, setOriginResolutionReason] = useState("");
  const [dispatchWeight, setDispatchWeight] = useState("");
  const [dispatchLength, setDispatchLength] = useState("");
  const [dispatchWidth, setDispatchWidth] = useState("");
  const [dispatchHeight, setDispatchHeight] = useState("");
  const [dispatchKey, setDispatchKey] = useState(() => crypto.randomUUID());
  const [tapinProvinces, setTapinProvinces] = useState<TapinProvince[]>([]);
  const [tapinTreeError, setTapinTreeError] = useState("");
  const [destinationProvinceCode, setDestinationProvinceCode] = useState("");
  const [destinationCityCode, setDestinationCityCode] = useState("");
  const [declaredGoodsValue, setDeclaredGoodsValue] = useState("");
  const [quoteBoxId, setQuoteBoxId] = useState("");
  const [quoteOrderType, setQuoteOrderType] = useState("0");
  const [quotePayType, setQuotePayType] = useState("1");
  const [tapinQuote, setTapinQuote] = useState<TapinQuotePreview | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams({ limit: "250" });
    if (statusFilter) params.set("status", statusFilter);
    if (providerFilter) params.set("provider", providerFilter);
    if (originFilter) params.set("originId", originFilter);
    if (supplierFilter) params.set("supplierId", supplierFilter);
    if (createdFrom) params.set("createdFrom", new Date(createdFrom + "T00:00:00.000Z").toISOString());
    if (createdTo) params.set("createdTo", new Date(createdTo + "T23:59:59.999Z").toISOString());
    return params.toString();
  }, [statusFilter, providerFilter, originFilter, supplierFilter, createdFrom, createdTo]);

  const selectedTapinProvince = useMemo(
    () => tapinProvinces.find((province) => String(province.code) === destinationProvinceCode) || null,
    [tapinProvinces, destinationProvinceCode]
  );

  const loadTapinProvinceTree = useCallback(async () => {
    try {
      const result = await api<{ provinces: TapinProvince[] }>("/api/v1/shipping/tapin/province-tree");
      setTapinProvinces(Array.isArray(result.provinces) ? result.provinces : []);
      setTapinTreeError("");
    } catch (cause: any) {
      setTapinTreeError(cause?.message || "فهرست شهرهای تاپین در دسترس نیست.");
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [shipmentData, originData] = await Promise.all([
        api<{ shipments: ShipmentRow[] }>(`/api/v1/admin/shipping/shipments?${query}`),
        api<{ origins: OriginOption[] }>("/api/v1/admin/shipping/origins"),
      ]);
      setShipments(Array.isArray(shipmentData.shipments) ? shipmentData.shipments : []);
      setOrigins(Array.isArray(originData.origins) ? originData.origins : []);
    } catch (cause: any) {
      setError(cause?.message || "دریافت مرسوله‌ها ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  const loadDetails = useCallback(async (id: string) => {
    if (!id) {
      setDetails(null);
      return;
    }
    setDetailsLoading(true);
    try {
      const result = await api<{ shipment: ShipmentDetails }>(`/api/v1/admin/shipping/shipments/${encodeURIComponent(id)}`);
      setDetails(result.shipment);
      setCarrierName(result.shipment.carrierName || "");
      setServiceName(result.shipment.serviceName || "");
      setTrackingCode(result.shipment.trackingCode || "");
      setBarcode(result.shipment.barcode || "");
      const options = result.shipment.provider === "MANUAL" ? (MANUAL_TRANSITIONS[result.shipment.status] || []) : [];
      setNextStatus(options[0] || "");
    } catch (cause: any) {
      setError(cause?.message || "دریافت timeline مرسوله ناموفق بود.");
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => { void load(); void loadTapinProvinceTree(); }, [load, loadTapinProvinceTree]);
  useEffect(() => { if (selectedId) void loadDetails(selectedId); }, [selectedId, loadDetails]);

  const filtered = useMemo(() => {
    const value = orderSearch.trim().toLocaleLowerCase();
    if (!value) return shipments;
    return shipments.filter((shipment) =>
      shipment.orderNumber.toLocaleLowerCase().includes(value) ||
      shipment.id.toLocaleLowerCase().includes(value) ||
      String(shipment.trackingCode || "").toLocaleLowerCase().includes(value)
    );
  }, [shipments, orderSearch]);

  const loadDispatchPreview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dispatchLookup.trim()) return;
    setBusy("dispatch-preview");
    setError("");
    setNotice("");
    try {
      const result = await api<{ preview: DispatchPreview }>(
        `/api/v1/admin/shipping/orders/${encodeURIComponent(dispatchLookup.trim())}/dispatch-preview`
      );
      setDispatchPreview(result.preview);
      setDispatchKey(crypto.randomUUID());
      setDispatchQuantities(Object.fromEntries(result.preview.items.map((item) => [item.id, "0"])));
      const activeOrigins = origins.filter((origin) => origin.active);
      if (!activeOrigins.some((origin) => origin.id === dispatchOriginId)) {
        setDispatchOriginId(activeOrigins[0]?.id || "");
      }
    } catch (cause: any) {
      setDispatchPreview(null);
      setError(cause?.message || "دریافت سفارش برای ساخت مرسوله ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const resolveMissingOrderOrigins = async () => {
    if (!dispatchPreview || !dispatchOriginId) return;
    const selectedItems = dispatchPreview.items.filter((item) => Number(dispatchQuantities[item.id] || 0) > 0);
    const missingItems = selectedItems.filter((item) => !item.shippingOriginId);
    if (!missingItems.length) {
      setError("از بین اقلام انتخاب‌شده، قلمی بدون مبدأ ثبت‌شده وجود ندارد.");
      return;
    }
    const selectedOrigin = origins.find((origin) => origin.id === dispatchOriginId && origin.active);
    if (!selectedOrigin) {
      setError("مبدأ فعال برای تخصیص پیدا نشد.");
      return;
    }
    if (missingItems.some((item) => String(item.supplierId || "") !== String(selectedOrigin.supplierId || ""))) {
      setError("مبدأ انتخاب‌شده متعلق به تأمین‌کننده همه اقلام بدون مبدأ نیست؛ اقلام تأمین‌کنندگان را جداگانه تخصیص بده.");
      return;
    }
    if (originResolutionReason.trim().length < 8) {
      setError("برای تخصیص مبدأ پس از خرید، دلیل روشن و قابل حسابرسی وارد کن.");
      return;
    }
    setBusy("origin-resolve");
    setError("");
    setNotice("");
    try {
      const result = await api<{ preview: DispatchPreview; assignment: { originLabel: string; orderItemKeys: string[] } }>(
        `/api/v1/admin/shipping/orders/${encodeURIComponent(dispatchPreview.orderId)}/origin-snapshots/resolve`,
        {
          method: "POST",
          body: JSON.stringify({
            originId: dispatchOriginId,
            orderItemKeys: missingItems.map((item) => item.id),
            reason: originResolutionReason.trim(),
          }),
        }
      );
      setDispatchPreview(result.preview);
      setOriginResolutionReason("");
      setNotice(`مبدأ «${result.assignment.originLabel}» با ثبت دلیل، برای ${result.assignment.orderItemKeys.length} قلم تخصیص یافت. سفارش بعد از خرید اصلاح شده و این تغییر در سوابق مدیر ثبت شد.`);
    } catch (cause: any) {
      setError(cause?.message || "تخصیص مبدأ پس از خرید ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const requestTapinQuote = async () => {
    if (!dispatchPreview || !dispatchOriginId) return;
    const items = dispatchPreview.items
      .map((item) => ({ orderItemKey: item.id, quantity: Number(dispatchQuantities[item.id] || 0) }))
      .filter((item) => item.quantity > 0);
    if (!items.length) {
      setError("برای استعلام نرخ حداقل یک قلم قابل ارسال انتخاب کن.");
      return;
    }
    if (!dispatchWeight || !declaredGoodsValue || !quoteBoxId || !destinationProvinceCode || !destinationCityCode) {
      setError("وزن، ارزش اظهارشده، شناسه بسته و شهر مقصد برای استعلام لازم است.");
      return;
    }
    setBusy("tapin-quote");
    setError("");
    setNotice("");
    setTapinQuote(null);
    try {
      const result = await api<TapinQuotePreview>(
        `/api/v1/admin/shipping/orders/${encodeURIComponent(dispatchPreview.orderId)}/tapin-quote`,
        {
          method: "POST",
          body: JSON.stringify({
            originId: dispatchOriginId,
            items,
            packageWeightGrams: Number(dispatchWeight),
            declaredGoodsValue: Number(declaredGoodsValue),
            boxId: Number(quoteBoxId),
            destinationProvinceCode: Number(destinationProvinceCode),
            destinationCityCode: Number(destinationCityCode),
            orderType: Number(quoteOrderType),
            payType: Number(quotePayType),
          }),
        }
      );
      setTapinQuote(result);
      setNotice("پیش‌نمایش نرخ تاپین دریافت شد؛ به دلیل نامشخص‌بودن واحد پول، این عدد در مبلغ سفارش یا پرداخت اعمال نشده است.");
    } catch (cause: any) {
      setError(cause?.message || "دریافت پیش‌نمایش نرخ تاپین ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const createManualShipmentFromOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dispatchPreview || !dispatchOriginId) return;
    const items = dispatchPreview.items
      .map((item) => ({ orderItemKey: item.id, quantity: Number(dispatchQuantities[item.id] || 0) }))
      .filter((item) => item.quantity > 0);
    if (!items.length) {
      setError("حداقل یک قلم با تعداد قابل ارسال انتخاب کن.");
      return;
    }
    setBusy("dispatch-create");
    setError("");
    setNotice("");
    try {
      const result = await api<{ shipment: ShipmentRow }>("/api/v1/admin/shipping/shipments/from-order", {
        method: "POST",
        body: JSON.stringify({
          orderIdOrNumber: dispatchPreview.orderId,
          originId: dispatchOriginId,
          idempotencyKey: dispatchKey,
          items,
          parcel: {
            weightGrams: Number(dispatchWeight),
            ...(dispatchLength ? { lengthCm: Number(dispatchLength) } : {}),
            ...(dispatchWidth ? { widthCm: Number(dispatchWidth) } : {}),
            ...(dispatchHeight ? { heightCm: Number(dispatchHeight) } : {}),
          },
        }),
      });
      setNotice("مرسوله دستی از سفارش ساخته شد؛ گیرنده و اقلام از اطلاعات معتبر همان سفارش گرفته شدند.");
      setSelectedId(result.shipment.id);
      setDispatchPreview(null);
      setDispatchLookup("");
      setDispatchQuantities({});
      setDispatchWeight("");
      setDispatchLength("");
      setDispatchWidth("");
      setDispatchHeight("");
      setTapinQuote(null);
      setDispatchKey(crypto.randomUUID());
      await load();
      await loadDetails(result.shipment.id);
    } catch (cause: any) {
      setError(cause?.message || "ساخت مرسوله از سفارش ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const submitTracking = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!details || details.provider !== "MANUAL") return;
    setBusy("tracking");
    setError("");
    setNotice("");
    try {
      const result = await api<{ shipment: ShipmentRow }>("/api/v1/admin/shipping/shipments/" + encodeURIComponent(details.id) + "/manual-tracking", {
        method: "PATCH",
        body: JSON.stringify({ carrierName, serviceName, trackingCode, barcode, note: trackingNote }),
      });
      setNotice("اطلاعات رهگیری دستی ثبت شد؛ تاریخچه محلی به‌روزرسانی شد.");
      setTrackingNote("");
      await load();
      await loadDetails(result.shipment.id);
    } catch (cause: any) {
      setError(cause?.message || "ثبت رهگیری دستی ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const submitStatus = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!details || details.provider !== "MANUAL" || !nextStatus) return;
    setBusy("status");
    setError("");
    setNotice("");
    try {
      await api("/api/v1/admin/shipping/shipments/" + encodeURIComponent(details.id) + "/events", {
        method: "POST",
        body: JSON.stringify({
          status: nextStatus,
          dedupeKey: `manual:${details.id}:${nextStatus}:${Date.now()}`,
          note: statusNote,
        }),
      });
      setNotice("رخداد وضعیت به تاریخچه محلی اضافه شد.");
      setStatusNote("");
      await load();
      await loadDetails(details.id);
    } catch (cause: any) {
      setError(cause?.message || "ثبت وضعیت مرسوله ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const originLabel = (id: string) => origins.find((origin) => origin.id === id)?.label || id;

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-black text-[var(--text-main)]">عملیات و رهگیری مرسوله‌ها</h3>
          </div>
          <p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">سوابق و timeline از دیتابیس محلی گوردیه خوانده می‌شوند؛ این نما ادعای همگام‌سازی زنده با تاپین ندارد.</p>
        </div>
        <button type="button" onClick={() => { void load(); if (selectedId) void loadDetails(selectedId); }} disabled={loading} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
          <RefreshCw className="h-3.5 w-3.5" /> تازه‌سازی
        </button>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-6 text-rose-700 dark:text-rose-300"><AlertCircle className="mt-1 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-6 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0" />{notice}</div>}

      {canEdit ? (
      <div className="space-y-3 rounded-xl border border-[var(--border-color)] p-3">
        <div>
          <h4 className="text-xs font-black text-[var(--text-main)]">ساخت مرسوله دستی از سفارش موجود</h4>
          <p className="mt-1 text-[10px] leading-5 text-[var(--text-muted)]">فقط سفارش پرداخت‌شده/در حال آماده‌سازی/ارسال پذیرفته می‌شود. نام، تلفن، نشانی و مشخصات کالا از خود سفارش خوانده می‌شوند؛ مقدار تخصیص‌یافته به مرسوله‌های قبلی دوباره قابل انتخاب نیست.</p>
        </div>
        <form onSubmit={loadDispatchPreview} className="flex flex-wrap items-end gap-2">
          <label className="min-w-[220px] flex-1"><span className={labelClass}>شماره یا شناسه سفارش</span><input className={fieldClass} value={dispatchLookup} onChange={(event) => setDispatchLookup(event.target.value)} placeholder="شماره سفارش" required /></label>
          <button type="submit" disabled={busy !== "" || !dispatchLookup.trim()} className="min-h-10 rounded-xl border border-[var(--border-color)] px-4 text-xs font-bold disabled:opacity-50">{busy === "dispatch-preview" ? "در حال بررسی..." : "بررسی سفارش"}</button>
        </form>
        {dispatchPreview ? (
          <form onSubmit={createManualShipmentFromOrder} className="space-y-3 rounded-xl bg-[var(--bg-main)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black text-[var(--text-main)]">{dispatchPreview.orderNumber} · {dispatchPreview.status}</div>
              <span className="text-[10px] text-[var(--text-muted)]">{dispatchPreview.items.length} قلم در سفارش</span>
            </div>
            <div className="space-y-2">
              {dispatchPreview.items.map((item) => (
                <div key={item.id} className="grid grid-cols-1 items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2 sm:grid-cols-[minmax(0,1fr)_100px]">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[var(--text-main)]">{item.title}</div>
                    <div className="mt-1 text-[10px] text-[var(--text-muted)]">تأمین‌کننده: {item.supplierName || item.supplierId || "منشأ قدیمی/نامشخص"} · SKU: {item.sku || "—"}</div>
                    <div className="mt-1 text-[10px] text-[var(--text-muted)]">مبدأ ثبت‌شده هنگام خرید: {item.shippingOriginLabel || (item.shippingOriginId ? item.shippingOriginId : "در سفارش قدیمی/بدون نگاشت ثبت نشده")}</div>
                    <div className="mt-1 text-[10px] text-[var(--text-muted)]">سفارش: {item.quantity} · تخصیص قبلی: {item.allocatedQuantity} · قابل ارسال: {item.availableQuantity}</div>
                  </div>
                  <label><span className={labelClass}>تعداد این مرسوله</span><input className={fieldClass} type="number" min="0" max={item.availableQuantity} step="1" value={dispatchQuantities[item.id] || "0"} disabled={item.availableQuantity <= 0} onChange={(event) => setDispatchQuantities((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <label><span className={labelClass}>مبدأ فعال</span><select className={fieldClass} value={dispatchOriginId} onChange={(event) => setDispatchOriginId(event.target.value)} required><option value="">انتخاب مبدأ</option>{origins.filter((origin) => origin.active).map((origin) => <option key={origin.id} value={origin.id}>{origin.label}</option>)}</select></label>
              <label><span className={labelClass}>وزن بسته (گرم) *</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={dispatchWeight} onChange={(event) => setDispatchWeight(event.target.value)} required /></label>
              <label><span className={labelClass}>طول (سانتی‌متر)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={dispatchLength} onChange={(event) => setDispatchLength(event.target.value)} /></label>
              <label><span className={labelClass}>عرض (سانتی‌متر)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={dispatchWidth} onChange={(event) => setDispatchWidth(event.target.value)} /></label>
              <label><span className={labelClass}>ارتفاع (سانتی‌متر)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={dispatchHeight} onChange={(event) => setDispatchHeight(event.target.value)} /></label>
            </div>
            {dispatchPreview.items.some((item) => !item.shippingOriginId && Number(dispatchQuantities[item.id] || 0) > 0) ? (
              <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="text-xs font-bold text-[var(--text-main)]">تخصیص صریح مبدأ برای سفارش بدون Snapshot</div>
                <p className="text-[10px] leading-5 text-[var(--text-muted)]">این کار مبدأ سفارش را به‌صورت پس از خرید ثبت می‌کند. فقط اقلام انتخاب‌شدهٔ بدون مبدأ و متعلق به همان تأمین‌کننده را می‌پذیرد؛ دلیل، نام مدیر و زمان تغییر در Snapshot رمزنگاری‌شده و سابقه عملیات ثبت می‌شود. هیچ مبدأیی خودکار انتخاب نمی‌شود.</p>
                <label className="block"><span className={labelClass}>دلیل تخصیص مبدأ پس از خرید *</span><input className={fieldClass} value={originResolutionReason} onChange={(event) => setOriginResolutionReason(event.target.value)} minLength={8} maxLength={500} placeholder="مثلاً تأیید کتبی مبدأ از تأمین‌کننده در سفارش..." /></label>
                <button type="button" onClick={() => void resolveMissingOrderOrigins()} disabled={busy !== "" || !dispatchOriginId || originResolutionReason.trim().length < 8} className="min-h-10 rounded-xl border border-amber-500/40 px-4 text-xs font-bold disabled:opacity-50">{busy === "origin-resolve" ? "در حال ثبت و حسابرسی..." : "ثبت مبدأ و دلیل برای اقلام انتخاب‌شده"}</button>
              </div>
            ) : null}
            <div className="space-y-3 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3">
              <h5 className="text-xs font-bold text-[var(--text-main)]">پیش‌نمایش نرخ عمومی تاپین</h5>
              <p className="text-[10px] leading-5 text-[var(--text-muted)]">کد مبدأ از Shop ID تأییدشده گرفته می‌شود. وزن و ارزش اظهارشده را طبق اطلاعات واقعی بسته و قرارداد واحد پول تاپین وارد کن؛ این پیش‌نمایش هنوز به پرداخت یا هزینه سفارش وصل نیست.</p>
              {tapinTreeError ? <p role="alert" className="text-[10px] text-amber-700 dark:text-amber-300">{tapinTreeError}</p> : null}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <label><span className={labelClass}>استان مقصد تاپین</span><select className={fieldClass} value={destinationProvinceCode} onChange={(event) => {
                  const value = event.target.value;
                  setDestinationProvinceCode(value);
                  const nextProvince = tapinProvinces.find((province) => String(province.code) === value);
                  setDestinationCityCode(nextProvince?.cities[0] ? String(nextProvince.cities[0].code) : "");
                }}><option value="">انتخاب استان</option>{tapinProvinces.map((province) => <option key={province.code} value={province.code}>{province.title}</option>)}</select></label>
                <label><span className={labelClass}>شهر مقصد تاپین</span><select className={fieldClass} value={destinationCityCode} onChange={(event) => setDestinationCityCode(event.target.value)} disabled={!selectedTapinProvince}><option value="">انتخاب شهر</option>{(selectedTapinProvince?.cities || []).map((city) => <option key={city.code} value={city.code}>{city.title}</option>)}</select></label>
                <label><span className={labelClass}>ارزش اظهارشده طبق واحد تاپین</span><input className={fieldClass} dir="ltr" type="number" min="0" step="1" value={declaredGoodsValue} onChange={(event) => setDeclaredGoodsValue(event.target.value)} placeholder="عدد صحیح" /></label>
                <label><span className={labelClass}>شناسه بسته (Box ID)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={quoteBoxId} onChange={(event) => setQuoteBoxId(event.target.value)} placeholder="شناسه دریافتی از تاپین" /></label>
                <label><span className={labelClass}>نوع سفارش تاپین</span><select className={fieldClass} value={quoteOrderType} onChange={(event) => setQuoteOrderType(event.target.value)}><option value="0">کد ۰</option><option value="1">کد ۱</option></select></label>
                <label><span className={labelClass}>نوع پرداخت تاپین</span><select className={fieldClass} value={quotePayType} onChange={(event) => setQuotePayType(event.target.value)}><option value="0">کد ۰</option><option value="1">کد ۱</option><option value="2">کد ۲</option><option value="3">کد ۳</option></select></label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void requestTapinQuote()} disabled={busy !== "" || !dispatchOriginId || !dispatchWeight || !declaredGoodsValue || !quoteBoxId || !destinationProvinceCode || !destinationCityCode} className="min-h-9 rounded-lg border border-sky-500/40 px-3 text-xs font-bold disabled:opacity-50">{busy === "tapin-quote" ? "در حال استعلام..." : "دریافت نرخ از تاپین"}</button>
              </div>
              {tapinQuote ? (
                <div role="status" className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>نرخ برگشتی تاپین (واحد نامشخص)</strong><strong dir="ltr">{tapinQuote.quote.total.toLocaleString("fa-IR")}</strong></div>
                  <div className="mt-1 text-[10px] text-[var(--text-muted)]">هزینه ارسال: {tapinQuote.quote.send_price.toLocaleString("fa-IR")} · مالیات: {Number(tapinQuote.quote.tax || 0).toLocaleString("fa-IR")}</div>
                  <p className="mt-2 text-[10px] leading-5 text-amber-700 dark:text-amber-300">{tapinQuote.warning}</p>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={busy !== "" || !dispatchOriginId || !dispatchWeight || !dispatchPreview.items.some((item) => Number(dispatchQuantities[item.id] || 0) > 0)} className="min-h-10 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-white disabled:opacity-50">{busy === "dispatch-create" ? "در حال ساخت..." : "ساخت مرسوله دستی"}</button>
              <button type="button" onClick={() => setDispatchPreview(null)} disabled={busy !== ""} className="min-h-10 rounded-xl border border-[var(--border-color)] px-3 text-xs font-bold">بستن پیش‌نمایش</button>
            </div>
            <p className="text-[10px] leading-5 text-[var(--text-muted)]">هر مرسوله فقط می‌تواند اقلام یک تأمین‌کننده را از مبدأ متناظر همان تأمین‌کننده داشته باشد؛ سرور این تطبیق را کنترل می‌کند. اقلام چندتأمین‌کننده را در مرسوله‌های جدا ثبت کن. این کار فقط مرسوله محلی می‌سازد و هیچ نرخ یا Booking تاپین جعل یا فراخوانی نمی‌شود.</p>
          </form>
        ) : null}
      </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <label><span className={labelClass}>جست‌وجوی سفارش / رهگیری</span><div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-[var(--text-muted)]" /><input className={fieldClass + " pr-9"} value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="شماره سفارش یا کد رهگیری" /></div></label>
        <label><span className={labelClass}>وضعیت</span><select className={fieldClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">همه وضعیت‌ها</option>{Object.entries(STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label><span className={labelClass}>سرویس‌دهنده</span><select className={fieldClass} value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)}><option value="">همه سرویس‌دهنده‌ها</option><option value="TAPIN">تاپین</option><option value="MANUAL">دستی</option></select></label>
        <label><span className={labelClass}>مبدأ</span><select className={fieldClass} value={originFilter} onChange={(event) => setOriginFilter(event.target.value)}><option value="">همه مبدأها</option>{origins.map((origin) => <option key={origin.id} value={origin.id}>{origin.label}</option>)}</select></label>
        <label><span className={labelClass}>تأمین‌کننده</span><select className={fieldClass} value={supplierFilter} onChange={(event) => setSupplierFilter(event.target.value)}><option value="">همه تأمین‌کنندگان</option>{Array.from(new Map(origins.filter((origin) => origin.supplierId).map((origin) => [origin.supplierId!, origin.supplierName || origin.supplierId!])).entries()).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span className={labelClass}>از تاریخ</span><input type="date" className={fieldClass} value={createdFrom} onChange={(event) => setCreatedFrom(event.target.value)} /></label>
        <label><span className={labelClass}>تا تاریخ</span><input type="date" className={fieldClass} value={createdTo} onChange={(event) => setCreatedTo(event.target.value)} /></label>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(300px,.8fr)_minmax(0,1.2fr)]">
        <div className="space-y-2">
          <div className="flex items-center justify-between"><h4 className="text-xs font-black text-[var(--text-main)]">فهرست مرسوله‌ها</h4><span className="text-[10px] text-[var(--text-muted)]">{filtered.length} نتیجه</span></div>
          {loading ? <p className="py-8 text-center text-xs text-[var(--text-muted)]">در حال بارگذاری...</p> : null}
          {!loading && filtered.length === 0 ? <div className="rounded-xl border border-dashed border-[var(--border-color)] p-5 text-center text-xs leading-6 text-[var(--text-muted)]">مرسوله‌ای با این فیلتر پیدا نشد.</div> : null}
          <div className="max-h-[620px] space-y-2 overflow-auto">
            {filtered.map((shipment) => (
              <button key={shipment.id} type="button" onClick={() => setSelectedId(shipment.id)} className={`w-full rounded-xl border p-3 text-right transition-colors ${selectedId === shipment.id ? "border-[var(--accent-primary)] bg-[var(--badge-bg)]" : "border-[var(--border-color)] bg-[var(--bg-main)]"}`}>
                <div className="flex items-center justify-between gap-2"><span className="text-xs font-black text-[var(--text-main)]">{shipment.orderNumber}</span><span className="text-[10px] text-[var(--text-muted)]">{shipment.provider === "TAPIN" ? "تاپین" : "دستی"}</span></div>
                <div className="mt-1 text-[10px] text-[var(--text-muted)]">{originLabel(shipment.originId)} · {shipment.carrierName || "حامل ثبت نشده"}</div>
                <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[11px] font-bold text-[var(--text-main)]">{STATUS_LABELS[shipment.status] || shipment.status}</span><span className="text-[10px] font-mono text-[var(--text-muted)]" dir="ltr">{shipment.trackingCode || shipment.id.slice(0, 20)}</span></div>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          {!selectedId ? <div className="rounded-xl border border-dashed border-[var(--border-color)] p-8 text-center text-xs text-[var(--text-muted)]">برای مشاهده جزئیات، یک مرسوله را انتخاب کن.</div> : null}
          {detailsLoading ? <div className="py-8 text-center text-xs text-[var(--text-muted)]">در حال دریافت جزئیات...</div> : null}
          {details && !detailsLoading ? (
            <>
              <div className="rounded-xl border border-[var(--border-color)] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><h4 className="text-xs font-black text-[var(--text-main)]">{details.orderNumber} · {STATUS_LABELS[details.status]}</h4><p className="mt-1 text-[10px] text-[var(--text-muted)]" dir="ltr">{details.id}</p></div>
                  <span className="rounded-full bg-[var(--bg-main)] px-2.5 py-1 text-[10px] font-bold">{details.provider === "TAPIN" ? "تاپین" : "مسیر دستی"}</span>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div><span className="text-[var(--text-muted)]">مبدأ:</span> {originLabel(details.originId)}</div>
                  <div><span className="text-[var(--text-muted)]">حامل:</span> {details.carrierName || "—"} {details.serviceName || ""}</div>
                  <div><span className="text-[var(--text-muted)]">کد رهگیری:</span> <span dir="ltr">{details.trackingCode || "—"}</span></div>
                  <div><span className="text-[var(--text-muted)]">بارکد:</span> <span dir="ltr">{details.barcode || "—"}</span></div>
                  <div><span className="text-[var(--text-muted)]">زمان ایجاد:</span> {formatTime(details.createdAt)}</div>
                  <div><span className="text-[var(--text-muted)]">آخرین تغییر:</span> {formatTime(details.updatedAt)}</div>
                  <div><span className="text-[var(--text-muted)]">Quote:</span> {details.quote ? `${details.quote.amount.toLocaleString("fa-IR")} ${details.quote.currency} · ${details.quote.carrierName} · اعتبار تا ${formatTime(details.quote.expiresAt)}` : "Quote ثبت نشده"}</div>
                </div>
                <div className="mt-3 rounded-lg bg-[var(--bg-main)] p-3 text-[11px] leading-6">
                  **گیرنده:** {String(details.recipient?.name || "—")} · {String(details.recipient?.phone || "—")}
                  <div>{String(details.recipient?.address || "نشانی در snapshot موجود نیست.")}</div>
                </div>
                <div className="mt-2 text-[10px] text-[var(--text-muted)]">اقلام مرسوله: {details.items.map(item => `${String(item.snapshot.title || item.productId || item.orderItemKey)} × ${item.quantity}`).join("، ") || "ثبت نشده"}</div>
              </div>

              {details.provider === "MANUAL" && canEdit ? (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <form onSubmit={submitTracking} className="space-y-2 rounded-xl border border-[var(--border-color)] p-3">
                    <h4 className="text-xs font-black text-[var(--text-main)]">ثبت حامل و کد رهگیری دستی</h4>
                    <label><span className={labelClass}>شرکت حمل</span><input className={fieldClass} value={carrierName} onChange={(event) => setCarrierName(event.target.value)} required /></label>
                    <label><span className={labelClass}>نوع سرویس</span><input className={fieldClass} value={serviceName} onChange={(event) => setServiceName(event.target.value)} /></label>
                    <label><span className={labelClass}>کد رهگیری</span><input className={fieldClass} dir="ltr" value={trackingCode} onChange={(event) => setTrackingCode(event.target.value)} required /></label>
                    <label><span className={labelClass}>بارکد (اختیاری)</span><input className={fieldClass} dir="ltr" value={barcode} onChange={(event) => setBarcode(event.target.value)} /></label>
                    <label><span className={labelClass}>دلیل / توضیح</span><textarea className={fieldClass + " min-h-16"} value={trackingNote} onChange={(event) => setTrackingNote(event.target.value)} required /></label>
                    <button type="submit" disabled={busy !== ""} className="min-h-9 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-bold text-white disabled:opacity-50">{busy === "tracking" ? "در حال ثبت..." : "ثبت رهگیری"}</button>
                  </form>
                  <form onSubmit={submitStatus} className="space-y-2 rounded-xl border border-[var(--border-color)] p-3">
                    <h4 className="text-xs font-black text-[var(--text-main)]">ثبت رخداد وضعیت دستی</h4>
                    <label><span className={labelClass}>وضعیت بعدی</span><select className={fieldClass} value={nextStatus} onChange={(event) => setNextStatus(event.target.value as ShipmentStatus)} required><option value="">انتخاب وضعیت</option>{(MANUAL_TRANSITIONS[details.status] || []).map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}</select></label>
                    <label><span className={labelClass}>دلیل / توضیح</span><textarea className={fieldClass + " min-h-16"} value={statusNote} onChange={(event) => setStatusNote(event.target.value)} required /></label>
                    <button type="submit" disabled={busy !== "" || !nextStatus} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">{busy === "status" ? "در حال ثبت..." : "ثبت رخداد"}</button>
                  </form>
                </div>
              ) : details.provider === "TAPIN" ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] leading-6 text-amber-700 dark:text-amber-300">
                  عملیات رهگیری خودکار تاپین در این مرحله فعال نیست. اطلاعات ذخیره‌شده و timeline محلی قابل مشاهده‌اند؛ برای تغییر وضعیت، تأیید API/وب‌هوک واقعی لازم است.
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3 text-[11px] leading-6 text-[var(--text-muted)]">
                  دسترسی این حساب فقط مشاهده است؛ برای ثبت یا تغییر مرسوله به مجوز ویرایش عملیات سفارش نیاز است.
                </div>
              )}

              <div className="rounded-xl border border-[var(--border-color)] p-3">
                <div className="mb-3 flex items-center gap-2"><Clock3 className="h-4 w-4 text-[var(--accent-primary)]" /><h4 className="text-xs font-black text-[var(--text-main)]">تاریخچه رخدادهای مرسوله</h4></div>
                {details.events.length === 0 ? <p className="py-4 text-center text-xs text-[var(--text-muted)]">هنوز رخدادی ثبت نشده است.</p> : <div className="space-y-3">{details.events.map((event) => (
                  <div key={event.id} className="relative border-r-2 border-[var(--border-color)] pr-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-[var(--text-main)]">{STATUS_LABELS[event.canonicalStatus] || event.rawStatus}</span><span className="text-[10px] text-[var(--text-muted)]">{event.source === "TAPIN" ? "تاپین" : event.source === "MANUAL" ? "دستی" : "سیستم"}</span></div>
                    <p className="mt-1 text-[10px] text-[var(--text-muted)]">{formatTime(event.occurredAt)} · دریافت: {formatTime(event.receivedAt)} · {event.actor || "system"}</p>
                    {event.payload?.note ? <p className="mt-1 text-[11px] leading-5 text-[var(--text-muted)]">{String(event.payload.note)}</p> : null}
                  </div>
                ))}</div>}
              </div>

              <div className="rounded-xl border border-[var(--border-color)] p-3">
                <h4 className="mb-2 text-xs font-black text-[var(--text-main)]">دفتر مالی ارسال</h4>
                {details.financialEntries.length === 0 ? <p className="text-[10px] text-[var(--text-muted)]">هنوز سند مالی برای این مرسوله ثبت نشده است.</p> : details.financialEntries.map((entry) => <div key={entry.id} className="flex justify-between gap-2 border-b border-[var(--border-color)] py-2 text-[11px] last:border-0"><span>{entry.entryType} · {entry.direction}</span><span className="font-bold tabular-nums">{entry.amount.toLocaleString("fa-IR")} {entry.currency}</span></div>)}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
};
