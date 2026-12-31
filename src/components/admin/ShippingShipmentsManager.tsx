import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmActionDialog } from "./ConfirmActionDialog";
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
  providerShipmentId?: string | null;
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
type TapinBox = { pk: number; length: number; width: number; height: number; title: string };
type TapinQuotePreview = {
  quoteId: string;
  quote: { send_price: number; send_price_tax?: number; total_price: number; total_weight: number; [key: string]: unknown };
  amount: number;
  currency: "IRT";
  tapinMoneyUnit: "TOMAN" | "RIAL";
  expiresAt: string;
  totalWeightGrams: number;
  source: { province: string; city: string };
  destination: { province: string; city: string };
  appliedToOrder: false;
  warning: string;
};

type TipaxV4QuotePreview = {
  quoteId: string;
  quote: { send_price?: number; send_tax?: number; total_send_price?: number; total_receive_price: number; total_product_price?: number; total_weight?: number; [key: string]: unknown };
  amount: number;
  currency: "IRT";
  tapinMoneyUnit: "RIAL";
  expiresAt: string;
  totalProductWeightGrams: number;
  packageWeightGrams: number;
  grossWeightGrams: number;
  packageDimensionsCm: { length: number; width: number; height: number };
  destination: { provinceId: number; cityId: number; provinceTitle?: string; cityTitle?: string };
  appliedToOrder: false;
  warning: string;
};

function rowsFromTipaxPayload(value: any, keys: string[] = []): Array<Record<string, any>> {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === "object");
  if (!value || typeof value !== "object") return [];
  for (const key of keys) {
    const candidate = value[key];
    if (Array.isArray(candidate)) return candidate.filter((row) => row && typeof row === "object");
    if (candidate && typeof candidate === "object") {
      const nested = rowsFromTipaxPayload(candidate, ["entries", "list", "results", "data"]);
      if (nested.length) return nested;
    }
  }
  for (const key of ["entries", "list", "results", "data"]) {
    if (Array.isArray(value[key])) return value[key].filter((row: any) => row && typeof row === "object");
  }
  return [];
}

function tipaxChoiceId(choice: Record<string, any>): string {
  const value = choice.pk ?? choice.id ?? choice.code ?? choice.value;
  return value == null ? "" : String(value);
}

function tipaxChoiceTitle(choice: Record<string, any>): string {
  return String(choice.title ?? choice.name ?? choice.label ?? tipaxChoiceId(choice));
}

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
    shippingProfileEnabled?: boolean;
    weightGrams?: number | null;
    lengthCm?: number | null;
    widthCm?: number | null;
    heightCm?: number | null;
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
  const [pendingTapinAction, setPendingTapinAction] = useState<"register" | "ready-to-send" | "cancel" | null>(null);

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
  const [dispatchItemWeights, setDispatchItemWeights] = useState<Record<string, string>>({});
  const [dispatchOriginId, setDispatchOriginId] = useState("");
  const [originResolutionReason, setOriginResolutionReason] = useState("");
  const [dispatchWeight, setDispatchWeight] = useState("");
  const [dispatchLength, setDispatchLength] = useState("");
  const [dispatchWidth, setDispatchWidth] = useState("");
  const [dispatchHeight, setDispatchHeight] = useState("");
  const [dispatchKey, setDispatchKey] = useState(() => crypto.randomUUID());
  const [tapinProvinces, setTapinProvinces] = useState<TapinProvince[]>([]);
  const [tapinTreeError, setTapinTreeError] = useState("");
  const [tapinBoxes, setTapinBoxes] = useState<TapinBox[]>([]);
  const [tapinBoxesError, setTapinBoxesError] = useState("");
  const [destinationProvinceCode, setDestinationProvinceCode] = useState("");
  const [destinationCityCode, setDestinationCityCode] = useState("");
  const [quoteBoxId, setQuoteBoxId] = useState("");
  const [quoteOrderType, setQuoteOrderType] = useState("");
  const [quotePacketType, setQuotePacketType] = useState("");
  const [quotePayType, setQuotePayType] = useState("");
  const [quoteContentType, setQuoteContentType] = useState("");
  const [quoteTapinInsurance, setQuoteTapinInsurance] = useState("");
  const [tapinQuote, setTapinQuote] = useState<TapinQuotePreview | null>(null);
  const [tipaxV4Options, setTipaxV4Options] = useState<Record<string, any> | null>(null);
  const [tipaxV4Provinces, setTipaxV4Provinces] = useState<any>(null);
  const [tipaxV4Cities, setTipaxV4Cities] = useState<any>(null);
  const [tipaxV4OptionsError, setTipaxV4OptionsError] = useState("");
  const [tipaxV4ProvinceId, setTipaxV4ProvinceId] = useState("");
  const [tipaxV4CityId, setTipaxV4CityId] = useState("");
  const [tipaxV4ProductTypeId, setTipaxV4ProductTypeId] = useState("");
  const [tipaxV4PackingTypeId, setTipaxV4PackingTypeId] = useState("");
  const [tipaxV4PaymentType, setTipaxV4PaymentType] = useState("");
  const [tipaxV4ServiceType, setTipaxV4ServiceType] = useState("");
  const [tipaxV4DeliveryType, setTipaxV4DeliveryType] = useState("");
  const [tipaxV4PickupType, setTipaxV4PickupType] = useState("");
  const [tipaxV4PackageWeight, setTipaxV4PackageWeight] = useState("");
  const [tipaxV4PackageLength, setTipaxV4PackageLength] = useState("");
  const [tipaxV4PackageWidth, setTipaxV4PackageWidth] = useState("");
  const [tipaxV4PackageHeight, setTipaxV4PackageHeight] = useState("");
  const [tipaxV4ReceiverLatitude, setTipaxV4ReceiverLatitude] = useState("");
  const [tipaxV4ReceiverLongitude, setTipaxV4ReceiverLongitude] = useState("");
  const [tipaxV4LabelPrivacy, setTipaxV4LabelPrivacy] = useState("");
  const [tipaxV4Quote, setTipaxV4Quote] = useState<TipaxV4QuotePreview | null>(null);
  const [tapinLabelResult, setTapinLabelResult] = useState("");
  const [tipaxLabelFile, setTipaxLabelFile] = useState<{ base64: string; contentType: string; bytes: number } | null>(null);
  const [tapinInvoiceHtml, setTapinInvoiceHtml] = useState("");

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
  const tipaxV4ProvinceRows = useMemo(
    () => rowsFromTipaxPayload(tipaxV4Provinces, ["provinces"]),
    [tipaxV4Provinces]
  );
  const tipaxV4CityRows = useMemo(
    () => rowsFromTipaxPayload(tipaxV4Cities, ["cities"]),
    [tipaxV4Cities]
  );
  const tipaxV4Choices = useMemo(() => ({
    productTypes: rowsFromTipaxPayload(tipaxV4Options, ["product_types", "productTypes", "product_type"]),
    packingTypes: rowsFromTipaxPayload(tipaxV4Options, ["pack_types", "pack_type", "packing_types", "packTypes"]),
    paymentTypes: rowsFromTipaxPayload(tipaxV4Options, ["payment_types", "paymentTypes"]),
    serviceTypes: rowsFromTipaxPayload(tipaxV4Options, ["service_types", "serviceTypes"]),
    deliveryTypes: rowsFromTipaxPayload(tipaxV4Options, ["deliver_types", "delivery_types", "deliveryTypes"]),
    pickupTypes: rowsFromTipaxPayload(tipaxV4Options, ["pickup_types", "pickupTypes"]),
  }), [tipaxV4Options]);
  const availableTipaxV4Cities = useMemo(
    () => tipaxV4CityRows.filter((city) =>
      Number(city.province_pk) === Number(tipaxV4ProvinceId) && city.tipax?.is_available === true
    ),
    [tipaxV4CityRows, tipaxV4ProvinceId]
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

  const loadTipaxV4Options = useCallback(async (originId: string) => {
    setTipaxV4Quote(null);
    setTipaxV4Options(null);
    setTipaxV4Provinces(null);
    setTipaxV4Cities(null);
    setTipaxV4OptionsError("");
    setTipaxV4ProvinceId("");
    setTipaxV4CityId("");
    setTipaxV4ProductTypeId("");
    setTipaxV4PackingTypeId("");
    setTipaxV4PaymentType("");
    setTipaxV4ServiceType("");
    setTipaxV4DeliveryType("");
    setTipaxV4PickupType("");
    if (!originId) return;
    try {
      const result = await api<{
        options: Record<string, any>;
        provinces: any;
        cities: any;
        apiVersion: "v4";
        service: "TIPAX";
      }>(`/api/v1/admin/shipping/origins/${encodeURIComponent(originId)}/tipax-options`);
      if (result.apiVersion !== "v4" || result.service !== "TIPAX") {
        throw new Error("پاسخ گزینه‌های تیپاکس نسخه ۴ معتبر نیست.");
      }
      setTipaxV4Options(result.options || {});
      setTipaxV4Provinces(result.provinces);
      setTipaxV4Cities(result.cities);
      if (!rowsFromTipaxPayload(result.options, ["product_types", "productTypes", "product_type"]).length ||
          !rowsFromTipaxPayload(result.options, ["pack_types", "pack_type", "packing_types", "packTypes"]).length ||
          !rowsFromTipaxPayload(result.options, ["payment_types", "paymentTypes"]).length ||
          !rowsFromTipaxPayload(result.options, ["service_types", "serviceTypes"]).length ||
          !rowsFromTipaxPayload(result.options, ["deliver_types", "delivery_types", "deliveryTypes"]).length ||
          !rowsFromTipaxPayload(result.options, ["pickup_types", "pickupTypes"]).length ||
          !rowsFromTipaxPayload(result.provinces, ["provinces"]).length ||
          !rowsFromTipaxPayload(result.cities, ["cities"]).length) {
        throw new Error("تاپین v4 همه فهرست‌های لازم برای تیپاکس را در پاسخ زنده برنگرداند؛ از گزینه‌های محلی جایگزین استفاده نمی‌شود.");
      }
    } catch (cause: any) {
      setTipaxV4OptionsError(cause?.message || "دریافت گزینه‌های زنده تیپاکس ناموفق بود.");
    }
  }, []);

  const loadTapinBoxes = useCallback(async (originId: string) => {
    if (!originId) {
      setTapinBoxes([]);
      setTapinBoxesError("");
      setQuoteBoxId("");
      return;
    }
    try {
      const result = await api<{ boxes: TapinBox[] }>(
        `/api/v1/admin/shipping/origins/${encodeURIComponent(originId)}/tapin-packing-boxes`
      );
      const boxes = Array.isArray(result.boxes) ? result.boxes : [];
      setTapinBoxes(boxes);
      setTapinBoxesError(boxes.length ? "" : "تاپین برای این فروشگاه بسته‌ای برنگرداند.");
      setQuoteBoxId("");
    } catch (cause: any) {
      setTapinBoxes([]);
      setTapinBoxesError(cause?.message || "فهرست بسته‌های تاپین دریافت نشد.");
      setQuoteBoxId("");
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
      setNextStatus("");
    } catch (cause: any) {
      setError(cause?.message || "دریافت timeline مرسوله ناموفق بود.");
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => { void load(); void loadTapinProvinceTree(); }, [load, loadTapinProvinceTree]);
  useEffect(() => { if (selectedId) void loadDetails(selectedId); }, [selectedId, loadDetails]);
  useEffect(() => {
    if (dispatchPreview && dispatchOriginId) {
      void loadTapinBoxes(dispatchOriginId);
      void loadTipaxV4Options(dispatchOriginId);
    } else if (!dispatchPreview) {
      setTapinBoxes([]);
      setTapinBoxesError("");
      setTipaxV4Options(null);
      setTipaxV4Provinces(null);
      setTipaxV4Cities(null);
      setTipaxV4OptionsError("");
      setTipaxV4Quote(null);
    }
  }, [dispatchPreview, dispatchOriginId, loadTapinBoxes, loadTipaxV4Options]);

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
      setDispatchItemWeights(Object.fromEntries(result.preview.items.map((item: any) => [item.id, String(item.weightGrams || item.weight || "")])));
      setTapinQuote(null);
      setDispatchOriginId("");
      setDispatchWeight("");
      setDispatchLength("");
      setDispatchWidth("");
      setDispatchHeight("");
      setDestinationProvinceCode("");
      setDestinationCityCode("");
      setQuoteBoxId("");
      setQuoteOrderType("");
      setQuotePacketType("");
      setQuotePayType("");
      setQuoteContentType("");
      setQuoteTapinInsurance("");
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
      .map((item) => ({
        orderItemKey: item.id,
        quantity: Number(dispatchQuantities[item.id] || 0),
        weightGrams: Number(dispatchItemWeights[item.id] || 0),
      }))
      .filter((item) => item.quantity > 0);
    if (!items.length) {
      setError("برای استعلام نرخ حداقل یک قلم قابل ارسال انتخاب کن.");
      return;
    }
    if (items.some((item) => !Number.isSafeInteger(item.weightGrams) || item.weightGrams <= 0)) {
      setError("وزن واحد هر کالای انتخاب‌شده را جداگانه و بر حسب گرم وارد کن.");
      return;
    }
    if (!dispatchWeight || !quoteBoxId || !destinationProvinceCode || !destinationCityCode || !quoteOrderType || !quotePacketType || !quotePayType || !quoteContentType || !quoteTapinInsurance) {
      setError("وزن بسته‌بندی، بسته پستی و شهر مقصد برای استعلام لازم است.");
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
            boxId: Number(quoteBoxId),
            packetType: Number(quotePacketType),
            contentType: Number(quoteContentType),
            hasInsurance: quoteTapinInsurance === "true",
            destinationProvinceCode: Number(destinationProvinceCode),
            destinationCityCode: Number(destinationCityCode),
            orderType: Number(quoteOrderType),
            payType: Number(quotePayType),
          }),
        }
      );
      setTapinQuote(result);
      setNotice("نرخ واقعی تاپین دریافت و برای ۱۵ دقیقه ذخیره شد؛ برای ساخت پیش‌نویس تاپین، دکمهٔ ساخت مرسوله را بزن. هنوز مبلغی به پرداخت مشتری اضافه نشده است.");
    } catch (cause: any) {
      setError(cause?.message || "دریافت نرخ تاپین ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const requestTipaxV4Quote = async () => {
    if (!dispatchPreview || !dispatchOriginId) return;
    const items = dispatchPreview.items
      .map((item) => ({
        orderItemKey: item.id,
        quantity: Number(dispatchQuantities[item.id] || 0),
      }))
      .filter((item) => item.quantity > 0);
    if (!items.length) {
      setError("برای استعلام تیپاکس حداقل یک قلم قابل ارسال انتخاب کن.");
      return;
    }
    const selectedItems = dispatchPreview.items.filter((item) => Number(dispatchQuantities[item.id] || 0) > 0);
    if (selectedItems.some((item) => !item.shippingProfileEnabled ||
      ![item.weightGrams, item.lengthCm, item.widthCm, item.heightCm].every((value) => Number.isSafeInteger(Number(value)) && Number(value) > 0))) {
      setError("همه کالاهای انتخاب‌شده باید پروفایل ارسال فعال و وزن و سه بُعد واقعی ثبت‌شده در کاتالوگ داشته باشند.");
      return;
    }
    const numericInputs = [
      tipaxV4ProvinceId, tipaxV4CityId, tipaxV4ProductTypeId, tipaxV4PackingTypeId,
      tipaxV4PaymentType, tipaxV4ServiceType, tipaxV4DeliveryType, tipaxV4PickupType,
      tipaxV4PackageWeight, tipaxV4PackageLength, tipaxV4PackageWidth, tipaxV4PackageHeight,
      tipaxV4ReceiverLatitude, tipaxV4ReceiverLongitude,
    ];
    if (numericInputs.some((value) => !value.trim() || !Number.isFinite(Number(value))) ||
        !tipaxV4LabelPrivacy || !tipaxV4Options) {
      setError("برای نرخ‌گیری تیپاکس، همه گزینه‌های زنده، وزن و ابعاد واقعی بسته، مختصات گیرنده و حریم خصوصی فاکتور را انتخاب/وارد کن.");
      return;
    }
    setBusy("tipax-v4-quote");
    setError("");
    setNotice("");
    setTipaxV4Quote(null);
    setTapinQuote(null);
    try {
      const result = await api<TipaxV4QuotePreview>(
        `/api/v1/admin/shipping/orders/${encodeURIComponent(dispatchPreview.orderId)}/tipax-quote`,
        {
          method: "POST",
          body: JSON.stringify({
            originId: dispatchOriginId,
            items,
            destinationProvinceId: Number(tipaxV4ProvinceId),
            destinationCityId: Number(tipaxV4CityId),
            productTypeId: Number(tipaxV4ProductTypeId),
            packingTypeId: Number(tipaxV4PackingTypeId),
            paymentType: Number(tipaxV4PaymentType),
            serviceType: Number(tipaxV4ServiceType),
            deliveryType: Number(tipaxV4DeliveryType),
            pickupType: Number(tipaxV4PickupType),
            packageWeightGrams: Number(tipaxV4PackageWeight),
            packageLengthCm: Number(tipaxV4PackageLength),
            packageWidthCm: Number(tipaxV4PackageWidth),
            packageHeightCm: Number(tipaxV4PackageHeight),
            receiverLatitude: Number(tipaxV4ReceiverLatitude),
            receiverLongitude: Number(tipaxV4ReceiverLongitude),
            enableLabelPrivacy: tipaxV4LabelPrivacy === "true",
          }),
        }
      );
      setTipaxV4Quote(result);
      setNotice("نرخ زنده تیپاکس v4 دریافت و به مدت ۱۵ دقیقه ذخیره شد؛ هنوز مبلغی از مشتری دریافت نشده و مرسوله هم در تیپاکس ثبت نشده است.");
    } catch (cause: any) {
      setError(cause?.message || "دریافت نرخ زنده تیپاکس ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const createManualShipmentFromOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dispatchPreview || !dispatchOriginId) return;
    const selectedShippingQuote = tapinQuote || tipaxV4Quote;
    const items = dispatchPreview.items
      .map((item) => ({
        orderItemKey: item.id,
        quantity: Number(dispatchQuantities[item.id] || 0),
        ...(tapinQuote ? { weightGrams: Number(dispatchItemWeights[item.id] || 0) } : tipaxV4Quote ? { weightGrams: Number(item.weightGrams || 0) } : {}),
      }))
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
          provider: selectedShippingQuote ? "TAPIN" : "MANUAL",
          ...(selectedShippingQuote ? { quoteId: selectedShippingQuote.quoteId } : {}),
          items,
          parcel: {
            weightGrams: tipaxV4Quote ? Number(tipaxV4PackageWeight) : Number(dispatchWeight),
            ...(tipaxV4Quote
              ? { lengthCm: Number(tipaxV4PackageLength), widthCm: Number(tipaxV4PackageWidth), heightCm: Number(tipaxV4PackageHeight) }
              : {
                  ...(dispatchLength ? { lengthCm: Number(dispatchLength) } : {}),
                  ...(dispatchWidth ? { widthCm: Number(dispatchWidth) } : {}),
                  ...(dispatchHeight ? { heightCm: Number(dispatchHeight) } : {}),
                }),
          },
        }),
      });
      setNotice(selectedShippingQuote
        ? (tipaxV4Quote
            ? "پیش‌نویس تیپاکس v4 ساخته شد؛ ثبت در وضعیت «تحت بررسی» و کسر هزینه از کیف پول با اقدام جداگانه انجام می‌شود."
            : "پیش‌نویس پست v2 تاپین ساخته شد؛ ثبت نهایی و کسر هزینه با اقدام جداگانه انجام می‌شود.")
        : "مرسوله دستی از سفارش ساخته شد؛ گیرنده و اقلام از اطلاعات معتبر همان سفارش گرفته شدند.");
      setSelectedId(result.shipment.id);
      setDispatchPreview(null);
      setDispatchLookup("");
      setDispatchQuantities({});
      setDispatchItemWeights({});
      setDispatchWeight("");
      setDispatchLength("");
      setDispatchWidth("");
      setDispatchHeight("");
      setTapinQuote(null);
      setTipaxV4Quote(null);
      setTapinBoxes([]);
      setQuoteBoxId("");
      setTipaxV4PackageWeight("");
      setTipaxV4PackageLength("");
      setTipaxV4PackageWidth("");
      setTipaxV4PackageHeight("");
      setDispatchKey(crypto.randomUUID());
      await load();
      await loadDetails(result.shipment.id);
    } catch (cause: any) {
      setError(cause?.message || "ساخت مرسوله از سفارش ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  const executeTapinAction = async (action: "register" | "ready-to-send" | "sync" | "label" | "invoice" | "cancel") => {
    if (!details || details.provider !== "TAPIN") return;

    setBusy(`tapin-${action}`);
    setError("");
    setNotice("");
    setTapinLabelResult("");
    setTipaxLabelFile(null);
    setTapinInvoiceHtml("");
    try {
      const result = await api<Record<string, any>>(
        `/api/v1/admin/shipping/shipments/${encodeURIComponent(details.id)}/tapin-${action}`,
        { method: "POST" }
      );
      if (action === "label") {
        const label = result.label && typeof result.label === "object" ? result.label as Record<string, any> : {};
        if (details.carrierCode === "TIPAX_V4" && typeof label.base64 === "string" && label.base64) {
          setTipaxLabelFile({
            base64: label.base64,
            contentType: String(label.contentType || "application/pdf"),
            bytes: Number(label.bytes || 0),
          });
          setTapinLabelResult("");
          setNotice("لیبل PDF تیپاکس v4 دریافت شد؛ برای ذخیره فایل از دکمهٔ دانلود استفاده کن.");
        } else {
          setTapinLabelResult(JSON.stringify(result.label ?? result, null, 2).slice(0, 12000));
          setNotice("پاسخ API لیبل پست v2 دریافت شد؛ payload خام برای بررسی در پنل نمایش داده می‌شود.");
        }
      } else if (action === "invoice") {
        setTapinInvoiceHtml(String(result.html || ""));
        setNotice("فاکتور HTML بسته‌بندی تاپین دریافت شد؛ در قاب ایزوله نمایش داده می‌شود.");
      } else {
        setNotice(result.message || (
          action === "register" ? "مرسوله در تاپین ثبت شد."
            : action === "ready-to-send" ? "مرسوله در تاپین آماده به ارسال شد؛ مهلت تحویل ۲۴ ساعته را رعایت کن."
            : action === "sync" ? "وضعیت مرسوله از تاپین همگام شد."
            : "درخواست لغو در تاپین ثبت شد."
        ));
      }
      await load();
      await loadDetails(details.id);
    } catch (cause: any) {
      setError(cause?.message || "عملیات تاپین ناموفق بود.");
    } finally {
      setBusy("");
    }
  };

  type ConfirmableTapinAction = "register" | "ready-to-send" | "cancel";

  const runTapinAction = (action: "register" | "ready-to-send" | "sync" | "label" | "invoice" | "cancel") => {
    if (!details || details.provider !== "TAPIN" || busy) return;
    if (action === "register" || action === "ready-to-send" || action === "cancel") {
      setPendingTapinAction(action);
      return;
    }
    void executeTapinAction(action);
  };

  const confirmTapinAction = async () => {
    if (!pendingTapinAction || !details || busy) return;
    const action = pendingTapinAction;
    await executeTapinAction(action);
    setPendingTapinAction(null);
  };

  const cancelTapinConfirmation = () => {
    if (!busy) setPendingTapinAction(null);
  };

  const tapinConfirmation = pendingTapinAction === "register"
    ? {
        title: "تأیید ثبت نهایی مرسوله در تاپین",
        description: "ثبت نهایی در تاپین سفارش را برای چاپ آماده می‌کند، بارکد می‌سازد و هزینه ارسال را از کیف پول Tapin کسر می‌کند. فقط در صورت تأیید اطلاعات بسته و گیرنده ادامه بده.",
        confirmLabel: "ثبت مرسوله و کسر هزینه",
      }
    : pendingTapinAction === "ready-to-send"
      ? {
          title: "تأیید آماده‌به‌ارسال در تاپین",
          description: "با این تغییر وضعیت، تاپین مرسوله را آماده به ارسال می‌کند. بسته باید حداکثر تا ۲۴ ساعت آینده به مأمور جمع‌آوری یا نمایندگی مجاز پست تحویل شود.",
          confirmLabel: "تأیید آماده‌به‌ارسال",
        }
      : {
          title: "تأیید لغو مرسوله در تاپین",
          description: "لغو فقط در وضعیت‌های مجاز تاپین انجام می‌شود. در برخی وضعیت‌ها هزینه کیف پول خودکار برنمی‌گردد و باید از پشتیبانی Tapin پیگیری شود.",
          confirmLabel: "لغو مرسوله",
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
      <ConfirmActionDialog
        open={pendingTapinAction !== null}
        title={tapinConfirmation.title}
        description={tapinConfirmation.description}
        confirmLabel={tapinConfirmation.confirmLabel}
        confirmTone="danger"
        busy={Boolean(busy && pendingTapinAction && busy === `tapin-${pendingTapinAction}`)}
        onConfirm={confirmTapinAction}
        onCancel={cancelTapinConfirmation}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-black text-[var(--text-main)]">عملیات و رهگیری مرسوله‌ها</h3>
          </div>
          <p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">استعلام، ثبت بارکد، دریافت لیبل و همگام‌سازی وضعیت تاپین از API نسخه ۲ انجام می‌شود؛ تاریخچه و دفتر مالی نیز در گوردیه نگهداری می‌شوند.</p>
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
          <h4 className="text-xs font-black text-[var(--text-main)]">ساخت مرسوله از سفارش موجود</h4>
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
                    <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                      پروفایل ارسال محصول: {item.shippingProfileEnabled ? "فعال" : "غیرفعال/ثبت‌نشده"}
                      {item.shippingProfileEnabled ? ` · ابعاد: ${item.lengthCm || "—"} × ${item.widthCm || "—"} × ${item.heightCm || "—"} سانتی‌متر` : ""}
                    </div>
                  </div>
                  <label><span className={labelClass}>تعداد این مرسوله</span><input className={fieldClass} type="number" min="0" max={item.availableQuantity} step="1" value={dispatchQuantities[item.id] || "0"} disabled={item.availableQuantity <= 0} onChange={(event) => { setTapinQuote(null); setDispatchQuantities((current) => ({ ...current, [item.id]: event.target.value })); }} /></label>
                  <label><span className={labelClass}>وزن هر واحد (گرم)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={dispatchItemWeights[item.id] || ""} disabled={item.availableQuantity <= 0} onChange={(event) => { setTapinQuote(null); setDispatchItemWeights((current) => ({ ...current, [item.id]: event.target.value })); }} /></label>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <label><span className={labelClass}>مبدأ فعال</span><select className={fieldClass} value={dispatchOriginId} onChange={(event) => { setDispatchOriginId(event.target.value); setTapinQuote(null); void loadTapinBoxes(event.target.value); }} required><option value="">انتخاب مبدأ</option>{origins.filter((origin) => origin.active).map((origin) => <option key={origin.id} value={origin.id}>{origin.label}</option>)}</select></label>
              <label><span className={labelClass}>وزن بسته‌بندی (گرم) *</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={dispatchWeight} onChange={(event) => { setTapinQuote(null); setDispatchWeight(event.target.value); }} required /></label>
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
              <h5 className="text-xs font-bold text-[var(--text-main)]">پست تاپین · API نسخه ۲</h5>
              <p className="text-[10px] leading-5 text-[var(--text-muted)]">این مسیر مخصوص قرارداد پست v2 است و با تیپاکس v4 ادغام نمی‌شود. فهرست استان‌ها و بسته‌ها از API گرفته می‌شود؛ نوع‌های ثابت زیر طبق قرارداد v2 هستند، چون این نسخه endpoint گزینه‌های پویای مشابه تیپاکس v4 ندارد.</p>
              {tapinTreeError ? <p role="alert" className="text-[10px] text-amber-700 dark:text-amber-300">{tapinTreeError}</p> : null}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <label><span className={labelClass}>استان مقصد تاپین</span><select className={fieldClass} value={destinationProvinceCode} onChange={(event) => {
                  const value = event.target.value;
                  setTapinQuote(null);
                  setDestinationProvinceCode(value);
                  const nextProvince = tapinProvinces.find((province) => String(province.code) === value);
                  setDestinationCityCode("");
                }}><option value="">انتخاب استان</option>{tapinProvinces.map((province) => <option key={province.code} value={province.code}>{province.title}</option>)}</select></label>
                <label><span className={labelClass}>شهر مقصد تاپین</span><select className={fieldClass} value={destinationCityCode} onChange={(event) => { setTapinQuote(null); setDestinationCityCode(event.target.value); }} disabled={!selectedTapinProvince}><option value="">انتخاب شهر</option>{(selectedTapinProvince?.cities || []).map((city) => <option key={city.code} value={city.code}>{city.title}</option>)}</select></label>
                <label><span className={labelClass}>بسته پستی تاپین</span><select className={fieldClass} value={quoteBoxId} onChange={(event) => { setTapinQuote(null); setQuoteBoxId(event.target.value); }} disabled={!tapinBoxes.length}><option value="">انتخاب بسته</option>{tapinBoxes.map((box) => <option key={box.pk} value={box.pk}>{box.title} (#{box.pk})</option>)}</select></label>
                <label><span className={labelClass}>نوع بسته‌بندی</span><select className={fieldClass} value={quotePacketType} onChange={(event) => { setTapinQuote(null); setQuotePacketType(event.target.value); }}><option value="">انتخاب الزامی (بدون پیش‌فرض)</option><option value="1">پاکت (۵۰ تا ۵۰۰ گرم)</option><option value="2">بسته (۵۰ گرم تا ۳۰ کیلو)</option><option value="3">پاکت جوف (۵۰ گرم تا ۲ کیلو)</option></select></label>
                <label><span className={labelClass}>سرویس پستی</span><select className={fieldClass} value={quoteOrderType} onChange={(event) => { setTapinQuote(null); setQuoteOrderType(event.target.value); }}><option value="">انتخاب از گزینه‌های تاپین</option><option value="1">پیشتاز</option><option value="3">ویژه</option><option value="5">اکسپرس</option></select></label>
                <label><span className={labelClass}>نوع پرداخت تاپین</span><select className={fieldClass} value={quotePayType} onChange={(event) => { setTapinQuote(null); setQuotePayType(event.target.value); }}><option value="">انتخاب از گزینه‌های تاپین</option><option value="1">پرداخت آنلاین</option><option value="2">پس‌کرایهٔ هزینه ارسال</option><option value="3">ارسال رایگان</option></select></label>
                <label><span className={labelClass}>محتوای مرسوله</span><select className={fieldClass} value={quoteContentType} onChange={(event) => { setTapinQuote(null); setQuoteContentType(event.target.value); }}><option value="">انتخاب از گزینه‌های تاپین</option><option value="1">عادی</option><option value="2">شکستنی</option><option value="3">مایعات</option></select></label>
                <label><span className={labelClass}>بیمه مرسوله</span><select className={fieldClass} value={quoteTapinInsurance} onChange={(event) => { setTapinQuote(null); setQuoteTapinInsurance(event.target.value); }}><option value="">انتخاب از گزینه‌های تاپین</option><option value="true">بیمه تاپین</option><option value="false">بیمه پست</option></select></label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void requestTapinQuote()} disabled={busy !== "" || !dispatchOriginId || !dispatchWeight || !quoteBoxId || !destinationProvinceCode || !destinationCityCode || !quoteOrderType || !quotePacketType || !quotePayType || !quoteContentType || !quoteTapinInsurance || !dispatchPreview.items.some((item) => Number(dispatchQuantities[item.id] || 0) > 0)} className="min-h-9 rounded-lg border border-sky-500/40 px-3 text-xs font-bold disabled:opacity-50">{busy === "tapin-quote" ? "در حال استعلام..." : "دریافت نرخ از تاپین"}</button>
                {tapinBoxesError ? <span role="alert" className="text-[10px] text-amber-700 dark:text-amber-300">{tapinBoxesError}</span> : null}
              </div>
              {tapinQuote ? (
                <div role="status" className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>نرخ تاپین (تومان)</strong><strong dir="ltr">{tapinQuote.amount.toLocaleString("fa-IR")} تومان</strong></div>
                  <div className="mt-1 text-[10px] text-[var(--text-muted)]">هزینه ارسال: {Math.ceil(Number(tapinQuote.quote.send_price || 0) / (tapinQuote.tapinMoneyUnit === "RIAL" ? 10 : 1)).toLocaleString("fa-IR")} · مالیات ارسال: {Math.ceil(Number(tapinQuote.quote.send_price_tax || 0) / (tapinQuote.tapinMoneyUnit === "RIAL" ? 10 : 1)).toLocaleString("fa-IR")} · وزن کل: {tapinQuote.totalWeightGrams.toLocaleString("fa-IR")} گرم</div>
                  <p className="mt-2 text-[10px] leading-5 text-[var(--text-muted)]">اعتبار استعلام تا {formatTime(tapinQuote.expiresAt)} · این نرخ فقط برای مرسوله انتخاب‌شده ذخیره شده و هنوز از مشتری دریافت نمی‌شود.</p>
                  <p className="mt-1 text-[10px] leading-5 text-amber-700 dark:text-amber-300">{tapinQuote.warning}</p>
                </div>
              ) : null}
            </div>
            <div className="space-y-3 rounded-xl border border-violet-500/25 bg-violet-500/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs font-bold text-[var(--text-main)]">تیپاکس · API نسخه ۴</h5>
                <span className="text-[10px] text-[var(--text-muted)]">گزینه‌ها و پوشش شهر: پاسخ زندهٔ تاپین</span>
              </div>
              <p className="text-[10px] leading-5 text-[var(--text-muted)]">
                استان، شهر، نوع کالا، بسته‌بندی، پرداخت، سرویس، جمع‌آوری و توزیع فقط از پاسخ زندهٔ v4 نمایش داده می‌شوند. وزن و ابعاد محصول از پروفایل کاتالوگ است؛ وزن و ابعاد بستهٔ نهایی باید جداگانه و واقعی وارد شود.
              </p>
              {tipaxV4OptionsError ? <p role="alert" className="rounded-lg bg-rose-500/10 p-2 text-[10px] text-rose-700 dark:text-rose-300">{tipaxV4OptionsError}</p> : null}
              {!tipaxV4Options && !tipaxV4OptionsError ? <p className="text-[10px] text-[var(--text-muted)]">در حال دریافت فهرست زندهٔ گزینه‌ها و شهرهای تیپاکس…</p> : null}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <label>
                  <span className={labelClass}>استان مقصد تیپاکس</span>
                  <select className={fieldClass} value={tipaxV4ProvinceId} onChange={(event) => {
                    setTipaxV4ProvinceId(event.target.value);
                    setTipaxV4CityId("");
                    setTipaxV4Quote(null);
                  }} disabled={!tipaxV4ProvinceRows.length}>
                    <option value="">انتخاب استان از تاپین</option>
                    {tipaxV4ProvinceRows.map((province) => <option key={tipaxChoiceId(province)} value={tipaxChoiceId(province)}>{tipaxChoiceTitle(province)}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>شهر دارای پوشش تیپاکس</span>
                  <select className={fieldClass} value={tipaxV4CityId} onChange={(event) => { setTipaxV4CityId(event.target.value); setTipaxV4Quote(null); }} disabled={!tipaxV4ProvinceId || !availableTipaxV4Cities.length}>
                    <option value="">انتخاب شهرِ تحت پوشش</option>
                    {availableTipaxV4Cities.map((city) => <option key={tipaxChoiceId(city)} value={tipaxChoiceId(city)}>{tipaxChoiceTitle(city)}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>نوع کالا (v4)</span>
                  <select className={fieldClass} value={tipaxV4ProductTypeId} onChange={(event) => { setTipaxV4ProductTypeId(event.target.value); setTipaxV4Quote(null); }}>
                    <option value="">انتخاب از تاپین</option>
                    {tipaxV4Choices.productTypes.map((choice) => <option key={tipaxChoiceId(choice)} value={tipaxChoiceId(choice)}>{tipaxChoiceTitle(choice)}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>نوع بسته‌بندی (v4)</span>
                  <select className={fieldClass} value={tipaxV4PackingTypeId} onChange={(event) => { setTipaxV4PackingTypeId(event.target.value); setTipaxV4Quote(null); }}>
                    <option value="">انتخاب بسته‌بندی زنده</option>
                    {tipaxV4Choices.packingTypes.map((choice) => <option key={tipaxChoiceId(choice)} value={tipaxChoiceId(choice)}>{tipaxChoiceTitle(choice)}{choice.max_weight ? ` · سقف ${Number(choice.max_weight).toLocaleString("fa-IR")} گرم` : ""}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>روش پرداخت</span>
                  <select className={fieldClass} value={tipaxV4PaymentType} onChange={(event) => { setTipaxV4PaymentType(event.target.value); setTipaxV4Quote(null); }}>
                    <option value="">انتخاب از پاسخ زنده</option>
                    {tipaxV4Choices.paymentTypes.map((choice) => <option key={tipaxChoiceId(choice)} value={tipaxChoiceId(choice)}>{tipaxChoiceTitle(choice)}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>نوع سرویس</span>
                  <select className={fieldClass} value={tipaxV4ServiceType} onChange={(event) => { setTipaxV4ServiceType(event.target.value); setTipaxV4Quote(null); }}>
                    <option value="">انتخاب از پاسخ زنده</option>
                    {tipaxV4Choices.serviceTypes.map((choice) => <option key={tipaxChoiceId(choice)} value={tipaxChoiceId(choice)}>{tipaxChoiceTitle(choice)}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>نوع جمع‌آوری</span>
                  <select className={fieldClass} value={tipaxV4PickupType} onChange={(event) => { setTipaxV4PickupType(event.target.value); setTipaxV4Quote(null); }}>
                    <option value="">انتخاب از پاسخ زنده</option>
                    {tipaxV4Choices.pickupTypes.map((choice) => <option key={tipaxChoiceId(choice)} value={tipaxChoiceId(choice)}>{tipaxChoiceTitle(choice)}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>نوع توزیع</span>
                  <select className={fieldClass} value={tipaxV4DeliveryType} onChange={(event) => { setTipaxV4DeliveryType(event.target.value); setTipaxV4Quote(null); }}>
                    <option value="">انتخاب از پاسخ زنده</option>
                    {tipaxV4Choices.deliveryTypes.map((choice) => <option key={tipaxChoiceId(choice)} value={tipaxChoiceId(choice)}>{tipaxChoiceTitle(choice)}</option>)}
                  </select>
                </label>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-main)]">مشخصات واقعی بستهٔ نهایی</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label><span className={labelClass}>وزن بسته‌بندی (گرم)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={tipaxV4PackageWeight} onChange={(event) => { setTipaxV4PackageWeight(event.target.value); setTipaxV4Quote(null); }} /></label>
                  <label><span className={labelClass}>طول بسته (cm)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={tipaxV4PackageLength} onChange={(event) => { setTipaxV4PackageLength(event.target.value); setTipaxV4Quote(null); }} /></label>
                  <label><span className={labelClass}>عرض بسته (cm)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={tipaxV4PackageWidth} onChange={(event) => { setTipaxV4PackageWidth(event.target.value); setTipaxV4Quote(null); }} /></label>
                  <label><span className={labelClass}>ارتفاع بسته (cm)</span><input className={fieldClass} dir="ltr" type="number" min="1" step="1" value={tipaxV4PackageHeight} onChange={(event) => { setTipaxV4PackageHeight(event.target.value); setTipaxV4Quote(null); }} /></label>
                </div>
                <p className="text-[10px] leading-5 text-[var(--text-muted)]">در مستند تیپاکس عدد ۵ برای هر بُعد فقط در صورت توافق قراردادی ذکر شده است؛ گوردیه به‌صورت خودکار ۵ یا ابعاد بسته‌بندی انتخاب‌شده را جایگزین نمی‌کند.</p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-main)]">اطلاعات لازم برای ثبت نهایی</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label><span className={labelClass}>عرض جغرافیایی گیرنده (Latitude)</span><input className={fieldClass} dir="ltr" type="number" step="any" value={tipaxV4ReceiverLatitude} onChange={(event) => { setTipaxV4ReceiverLatitude(event.target.value); setTipaxV4Quote(null); }} placeholder="مختصات واقعی نقشه" /></label>
                  <label><span className={labelClass}>طول جغرافیایی گیرنده (Longitude)</span><input className={fieldClass} dir="ltr" type="number" step="any" value={tipaxV4ReceiverLongitude} onChange={(event) => { setTipaxV4ReceiverLongitude(event.target.value); setTipaxV4Quote(null); }} placeholder="مختصات واقعی نقشه" /></label>
                  <label><span className={labelClass}>حریم خصوصی فاکتور</span><select className={fieldClass} value={tipaxV4LabelPrivacy} onChange={(event) => { setTipaxV4LabelPrivacy(event.target.value); setTipaxV4Quote(null); }}><option value="">انتخاب الزامی</option><option value="true">فاکتور خصوصی</option><option value="false">فاکتور عادی</option></select></label>
                </div>
                <p className="text-[10px] leading-5 text-[var(--text-muted)]">مختصات و حریم خصوصی در API ثبت سفارش لازم‌اند. مختصات باید از مشتری یا نقطهٔ واقعی روی نقشه گرفته شوند؛ مقدار مکانی پیش‌فرضی ثبت نمی‌شود.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void loadTipaxV4Options(dispatchOriginId)} disabled={busy !== "" || !dispatchOriginId} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">تازه‌سازی گزینه‌های v4</button>
                <button type="button" onClick={() => void requestTipaxV4Quote()} disabled={
                  busy !== "" || !dispatchOriginId || !tipaxV4Options ||
                  !tipaxV4ProvinceId || !tipaxV4CityId || !tipaxV4ProductTypeId || !tipaxV4PackingTypeId ||
                  !tipaxV4PaymentType || !tipaxV4ServiceType || !tipaxV4DeliveryType || !tipaxV4PickupType ||
                  !tipaxV4PackageWeight || !tipaxV4PackageLength || !tipaxV4PackageWidth || !tipaxV4PackageHeight ||
                  !tipaxV4ReceiverLatitude || !tipaxV4ReceiverLongitude || !tipaxV4LabelPrivacy ||
                  !dispatchPreview.items.some((item) => Number(dispatchQuantities[item.id] || 0) > 0)
                } className="min-h-9 rounded-lg border border-violet-500/40 px-3 text-xs font-bold disabled:opacity-50">
                  {busy === "tipax-v4-quote" ? "در حال استعلام..." : "دریافت نرخ زنده تیپاکس v4"}
                </button>
              </div>
              {tipaxV4Quote ? (
                <div role="status" className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>نرخ نهایی تیپاکس (تومان)</strong><strong dir="ltr">{tipaxV4Quote.amount.toLocaleString("fa-IR")} تومان</strong></div>
                  <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                    هزینه ارسال: {Math.ceil(Number(tipaxV4Quote.quote.total_send_price || tipaxV4Quote.quote.send_price || 0) / 10).toLocaleString("fa-IR")} تومان · ارزش کالا: {Math.ceil(Number(tipaxV4Quote.quote.total_product_price || 0) / 10).toLocaleString("fa-IR")} تومان · وزن کل: {tipaxV4Quote.grossWeightGrams.toLocaleString("fa-IR")} گرم
                  </div>
                  <p className="mt-2 text-[10px] leading-5 text-[var(--text-muted)]">اعتبار استعلام تا {formatTime(tipaxV4Quote.expiresAt)} · نرخ هنوز به سفارش مشتری اضافه نشده و ثبت نهایی/کسر کیف پول انجام نشده است.</p>
                  <p className="mt-1 text-[10px] leading-5 text-amber-700 dark:text-amber-300">{tipaxV4Quote.warning}</p>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={busy !== "" || !dispatchOriginId || !(tipaxV4Quote ? tipaxV4PackageWeight : dispatchWeight) || !dispatchPreview.items.some((item) => Number(dispatchQuantities[item.id] || 0) > 0)} className="min-h-10 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-white disabled:opacity-50">{busy === "dispatch-create" ? "در حال ساخت..." : tipaxV4Quote ? "ساخت پیش‌نویس تیپاکس v4" : tapinQuote ? "ساخت پیش‌نویس پست v2 تاپین" : "ساخت مرسوله دستی"}</button>
              <button type="button" onClick={() => setDispatchPreview(null)} disabled={busy !== ""} className="min-h-10 rounded-xl border border-[var(--border-color)] px-3 text-xs font-bold">بستن پیش‌نمایش</button>
            </div>
            <p className="text-[10px] leading-5 text-[var(--text-muted)]">هر مرسوله فقط اقلام یک تأمین‌کننده و مبدأ متناظر دارد. بدون استعلام، مسیر دستی ساخته می‌شود؛ با استعلام معتبر، پیش‌نویس تاپین ساخته می‌شود و ثبت نهایی/کسر اعتبار در جزئیات مرسوله، جداگانه تأیید خواهد شد.</p>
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
              ) : details.provider === "TAPIN" && canEdit ? (
                <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-[var(--text-main)]">عملیات متصل به Tapin v2</h4>
                    <span className="text-[10px] text-[var(--text-muted)]">شناسه خارجی: <bdi dir="ltr">{details.providerShipmentId || "هنوز ثبت نشده"}</bdi></span>
                  </div>
                  {details.barcode || details.trackingCode ? (
                    <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2 text-xs">
                      <span className="text-[var(--text-muted)]">بارکد / کد رهگیری: </span>
                      <bdi dir="ltr" className="font-bold">{details.barcode || details.trackingCode}</bdi>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {!details.providerShipmentId && details.quoteId && ["BOOKING_PENDING", "UNKNOWN"].includes(details.status) ? (
                      <button type="button" onClick={() => void runTapinAction("register")} disabled={busy !== ""} className="min-h-9 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-bold text-white disabled:opacity-50">
                        {busy === "tapin-register" ? "در حال ثبت و صدور بارکد..." : "ثبت نهایی در تاپین و صدور بارکد"}
                      </button>
                    ) : null}
                    {details.providerShipmentId ? (
                      <>
                        {["BOOKED", "LABEL_READY"].includes(details.status) ? (
                          <button type="button" onClick={() => void runTapinAction("ready-to-send")} disabled={busy !== ""} className="min-h-9 rounded-lg border border-emerald-500/40 px-3 text-xs font-bold text-emerald-700 disabled:opacity-50 dark:text-emerald-300">
                            {busy === "tapin-ready-to-send" ? "در حال آماده‌سازی..." : "تأیید آماده به ارسال"}
                          </button>
                        ) : null}
                        <button type="button" onClick={() => void runTapinAction("sync")} disabled={busy !== ""} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
                          {busy === "tapin-sync" ? "در حال همگام‌سازی..." : "همگام‌سازی آخرین وضعیت"}
                        </button>
                        <button type="button" onClick={() => void runTapinAction("label")} disabled={busy !== ""} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
                          {busy === "tapin-label" ? "در حال دریافت..." : "دریافت لیبل تاپین"}
                        </button>
                        {details.carrierCode !== "TIPAX_V4" ? (
                          <button type="button" onClick={() => void runTapinAction("invoice")} disabled={busy !== ""} className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 text-xs font-bold disabled:opacity-50">
                            {busy === "tapin-invoice" ? "در حال دریافت فاکتور..." : "فاکتور چاپ بسته‌بندی (پست v2)"}
                          </button>
                        ) : null}
                        {(details.carrierCode === "TIPAX_V4"
                          ? details.status === "LABEL_READY"
                          : ["BOOKED", "LABEL_READY", "BOOKING_PENDING", "PICKUP_PENDING"].includes(details.status)) ? (
                          <button type="button" onClick={() => void runTapinAction("cancel")} disabled={busy !== ""} className="min-h-9 rounded-lg border border-rose-500/40 px-3 text-xs font-bold text-rose-700 disabled:opacity-50 dark:text-rose-300">
                            {busy === "tapin-cancel" ? "در حال لغو..." : "لغو مرسوله در تاپین"}
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                  {!details.providerShipmentId && !details.quoteId ? (
                    <p className="text-[10px] leading-5 text-amber-700 dark:text-amber-300">برای این پیش‌نویس Quote تاپین ثبت نشده است؛ از فرم ساخت مرسوله دوباره استعلام بگیر.</p>
                  ) : null}
                  {tipaxLabelFile ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3">
                      <span className="text-[10px] text-[var(--text-muted)]">لیبل تیپاکس آماده است · {(tipaxLabelFile.bytes / 1024).toFixed(1)} KB</span>
                      <button
                        type="button"
                        onClick={() => {
                          const binary = window.atob(tipaxLabelFile.base64);
                          const bytes = new Uint8Array(binary.length);
                          for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
                          const blob = new Blob([bytes], { type: tipaxLabelFile.contentType });
                          const url = window.URL.createObjectURL(blob);
                          const anchor = document.createElement("a");
                          anchor.href = url;
                          anchor.download = `gordiyeh-tipax-${details.orderNumber}.${tipaxLabelFile.contentType.includes("pdf") ? "pdf" : "bin"}`;
                          document.body.appendChild(anchor);
                          anchor.click();
                          anchor.remove();
                          window.setTimeout(() => window.URL.revokeObjectURL(url), 30000);
                        }}
                        className="min-h-8 rounded-lg border border-[var(--accent-primary)] px-3 text-xs font-bold"
                      >دانلود لیبل تیپاکس</button>
                    </div>
                  ) : null}
                  {tapinLabelResult ? (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-[var(--text-muted)]">پاسخ لیبل (متن خام)</div>
                      <pre dir="ltr" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2 text-[10px] leading-5">{tapinLabelResult}</pre>
                    </div>
                  ) : null}
                  {tapinInvoiceHtml ? (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-[var(--text-muted)]">فاکتور رسمی بسته‌بندی تاپین</div>
                      <iframe
                        title="فاکتور بسته‌بندی تاپین"
                        sandbox=""
                        srcDoc={tapinInvoiceHtml}
                        referrerPolicy="no-referrer"
                        className="h-[520px] w-full rounded-lg border border-[var(--border-color)] bg-white"
                      />
                      <p className="text-[10px] text-[var(--text-muted)]">محتوای HTML داخل قاب بدون اجازه اجرای اسکریپت یا دسترسی به پنل نمایش داده می‌شود.</p>
                    </div>
                  ) : null}
                  <p className="text-[10px] leading-5 text-[var(--text-muted)]">ثبت نهایی می‌تواند از اعتبار کیف پول Tapin هزینه کند. زمان‌بندی خودکار برای Sync فعال نیست؛ پس از تحویل بسته به پست، آخرین وضعیت را از اینجا دریافت کن.</p>
                </div>
              ) : details.provider === "TAPIN" ? (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3 text-[11px] leading-6 text-[var(--text-muted)]">
                  دسترسی این حساب فقط مشاهده است؛ برای ثبت، دریافت لیبل یا همگام‌سازی تاپین به مجوز ویرایش عملیات سفارش نیاز است.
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
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-[var(--text-main)]">{event.source === "TAPIN" && event.canonicalStatus === "UNKNOWN" && event.rawStatus ? `کد وضعیت تاپین: ${event.rawStatus}` : STATUS_LABELS[event.canonicalStatus] || event.rawStatus}</span><span className="text-[10px] text-[var(--text-muted)]">{event.source === "TAPIN" ? "تاپین" : event.source === "MANUAL" ? "دستی" : "سیستم"}</span></div>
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
