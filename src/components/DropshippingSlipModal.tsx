import React, { useState, useEffect, useCallback } from 'react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import {
  X,
  Printer,
  Copy,
  Check,
  FileText,
  ShieldCheck,
  AlertCircle,
  Loader2,
} from 'lucide-react';

interface DropshippingSlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialOrderId?: string;
  onDispatched?: (order: any) => void;
}

export const DropshippingSlipModal: React.FC<DropshippingSlipModalProps> = ({
  isOpen,
  onClose,
  initialOrderId,
  onDispatched,
}) => {
  const [ordersList, setOrdersList] = useState<any[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId || '');
  const [slipData, setSlipData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ordersLoadError, setOrdersLoadError] = useState<string | null>(null);

  const [carrierInput, setCarrierInput] = useState('پست پیشتاز');
  const [trackingInput, setTrackingInput] = useState('');
  const [supplierRefInput, setSupplierRefInput] = useState('');
  const [dispatchNote, setDispatchNote] = useState('');
  const [allowCodOverride, setAllowCodOverride] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSaveMessage(null);
    setOrdersLoadError(null);
    fetch('/api/v1/orders', { credentials: 'include' })
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload?.error || `خطای سرور (${res.status}) در دریافت فهرست سفارش‌ها`);
        }
        return payload;
      })
      .then((data) => {
        if (data?.success && Array.isArray(data.orders)) {
          setOrdersList(data.orders);
          if (initialOrderId) {
            setSelectedOrderId(initialOrderId);
          } else if (data.orders.length > 0 && !selectedOrderId) {
            setSelectedOrderId(data.orders[0].orderNumber || data.orders[0].id);
          }
        } else {
          setOrdersList([]);
          setOrdersLoadError('ساختار پاسخ فهرست سفارش‌ها نامعتبر است.');
        }
      })
      .catch((err: any) => {
        setOrdersList([]);
        setOrdersLoadError(err?.message || 'خطا در برقراری ارتباط با سرور برای دریافت فهرست سفارش‌ها.');
      });
  }, [isOpen, initialOrderId]);

  const loadSlip = useCallback(async (orderKey: string) => {
    if (!orderKey) {
      setSlipData(null);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setSaveMessage(null);
    try {
      const res = await fetch(`/api/dropshipping/dispatch-slip/${encodeURIComponent(orderKey)}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.slip) {
        setSlipData(null);
        setLoadError(data?.error || 'حواله ارسال برای این سفارش یافت نشد یا دسترسی تایید نشده است.');
        return;
      }
      setSlipData(data.slip);
      if (data.slip.shippingProvider && !data.slip.shippingProvider.includes('در انتظار')) {
        setCarrierInput(data.slip.shippingProvider);
      }
      setTrackingInput(data.slip.trackingNumber || '');
      setSupplierRefInput(data.slip.supplierReference || '');
    } catch {
      setSlipData(null);
      setLoadError('خطا در دریافت اطلاعات واقعی سفارش از سرور.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && selectedOrderId) {
      void loadSlip(selectedOrderId);
    }
  }, [isOpen, selectedOrderId, loadSlip]);

  const dropshippingDialogRef = useModalAccessibility<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  const handleCopyText = () => {
    if (!slipData) return;
    const text = `حواله ارسال مستقیم به تأمین‌کننده:
شماره حواله: ${slipData.slipNumber}
کد سفارش سایت: ${slipData.orderNumber}
فرستنده: ${slipData.storeBrand} (بدون نام تأمین‌کننده)
---------------------------------
تحویل‌گیرنده: ${slipData.customer.fullName}
شماره تماس: ${slipData.customer.phone}
استان و شهر: ${slipData.customer.province} - ${slipData.customer.city}
آدرس کامل: ${slipData.customer.address}
کد پستی: ${slipData.customer.postalCode}
---------------------------------
اقلام بسته:
${(slipData.items || []).map((i: any) => `• ${i.title} (${i.quantity} عدد) [کد: ${i.sku}]`).join('\n')}
---------------------------------
شرکت حمل‌ونقل پیشنهادی: ${carrierInput || slipData.shippingProvider}
نکته مهم: لطفاً هیچ برگه قیمت یا نام تأمین‌کننده داخل بسته قرار ندید.`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSaveTracking = async () => {
    if (!slipData?.orderId && !selectedOrderId) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      const targetId = slipData?.orderId || selectedOrderId;
      const res = await fetch(`/api/dropshipping/dispatch-slip/${encodeURIComponent(targetId)}/tracking`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          carrierName: carrierInput,
          trackingCode: trackingInput,
          supplierReference: supplierRefInput || undefined,
          note: dispatchNote || undefined,
          allowCodOverride,
          mode: 'MANUAL',
        }),
      });
      const data = await res.json().catch(() => ({}));
      const persistedTracking = data?.order?.carrierTrackingCode || data?.order?.trackingCode;
      if (!res.ok || !data?.success || !persistedTracking || data?.order?.status !== 'SHIPPED') {
        setSaveMessage({
          ok: false,
          text: data?.error || 'ثبت کد رهگیری و وضعیت ارسال توسط سرور تایید نشد.',
        });
        return;
      }

      const notifStatus = data?.notification?.status;
      const notifMsg =
        notifStatus === 'SENT'
          ? 'پیامک رهگیری به صورت خودکار برای خریدار ارسال شد.'
          : 'کد رهگیری ذخیره شد؛ پیامک خودکار تنظیم نیست و پیام آماده در صف پیام‌رسانی دستی قرار گرفت.';

      setSaveMessage({
        ok: true,
        text: `ارسال و کد رهگیری «${persistedTracking}» با وضعیت SHIPPED در دیتابیس ثبت و تایید شد. ${notifMsg}`,
      });
      await loadSlip(selectedOrderId);
      if (onDispatched && data.order) {
        onDispatched(data.order);
      }
    } catch {
      setSaveMessage({ ok: false, text: 'خطای ارتباط با سرور هنگام ذخیره اطلاعات ارسال.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div ref={dropshippingDialogRef} role="dialog" aria-modal="true" aria-labelledby="dropshipping-slip-modal-title" className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl w-full max-w-2xl shadow-2xl p-4 sm:p-6 text-[var(--text-main)] max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="dropshipping-slip-modal-title" className="text-sm sm:text-base font-black text-[var(--text-main)] truncate">
                حواله ارسال مستقیم تأمین‌کننده و ثبت کد رهگیری
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                متصل به دیتابیس سفارش‌ها • ثبت واقعی شرکت حمل‌ونقل، مرجع تأمین‌کننده و کد رهگیری مرسوله
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Real Order Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <span className="text-[var(--text-muted)]">انتخاب سفارش واقعی:</span>
            {ordersLoadError ? (
              <span className="text-rose-600 dark:text-rose-400 font-bold">{ordersLoadError}</span>
            ) : ordersList.length > 0 ? (
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-1.5 text-xs text-[var(--text-main)] font-mono flex-1 sm:flex-initial"
              >
                {ordersList.map((ord) => (
                  <option key={ord.id} value={ord.orderNumber || ord.id}>
                    {ord.orderNumber} ({ord.status} - {ord.city || 'تهران'})
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-amber-600 dark:text-amber-400 font-bold">هنوز سفارشی در سیستم ثبت نشده است.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!slipData}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>چاپ حواله</span>
            </button>
            <button
              type="button"
              onClick={handleCopyText}
              disabled={!slipData}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 transition-colors shadow-md cursor-pointer disabled:opacity-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-200" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'کپی شد!' : 'کپی متن برای تأمین‌کننده'}</span>
            </button>
          </div>
        </div>

        {loading && (
          <div className="p-8 text-center text-xs text-[var(--text-muted)] flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>در حال بارگذاری اطلاعات سفارش از سرور...</span>
          </div>
        )}

        {loadError && !loading && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {slipData && !loading && (
          <div className="p-4 sm:p-5 rounded-2xl bg-white text-[#182B22] border-2 border-[#182B22]/25 space-y-4 font-sans text-xs shadow-inner">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-[#182B22] pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#4C5A52] block uppercase">Fulfillment Voucher</span>
                <h3 className="text-base font-black text-[#182B22]">حواله رسمی ارسال مستقیم به خریدار</h3>
                <span className="text-[11px] text-[#4C5A52] font-medium">فرستنده: {slipData.storeBrand}</span>
              </div>

              <div className="text-left font-mono">
                <div className="text-xs font-bold text-[#1E4635]">{slipData.slipNumber}</div>
                <div className="text-[10px] text-[#4C5A52]">تاریخ صدور: {slipData.generatedAt}</div>
                <div className="text-[10px] text-[#4C5A52]">شماره سفارش: {slipData.orderNumber}</div>
                <div className="text-[10px] font-bold text-[#1E4635]">وضعیت: {slipData.orderStatus}</div>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{slipData.fulfillmentNotice}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-neutral-50 border border-neutral-200">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-[#4C5A52] block">مشخصات تحویل‌گیرنده:</span>
                <div className="font-black text-sm text-[#182B22]">{slipData.customer.fullName}</div>
                <div className="text-[#182B22]">تلفن تماس: <span className="font-mono font-bold">{slipData.customer.phone}</span></div>
              </div>

              <div className="space-y-1 text-[11px]">
                <span className="text-[10px] font-bold text-[#4C5A52] block">نشانی دقیق پستی:</span>
                <div className="text-[#182B22] font-medium">{slipData.customer.province} - {slipData.customer.city}</div>
                <div className="text-[#182B22] leading-relaxed">{slipData.customer.address}</div>
                <div className="text-[#4C5A52]">کد پستی ۱۰ رقمی: <span className="font-mono font-bold text-[#182B22]">{slipData.customer.postalCode}</span></div>
              </div>
            </div>

            <div className="space-y-1.5 overflow-x-auto">
              <span className="text-[10px] font-bold text-[#4C5A52] block">اقلام سفارش جهت بسته‌بندی:</span>
              <table className="w-full min-w-[420px] text-right border border-neutral-200 rounded-lg overflow-hidden">
                <thead className="bg-neutral-100 text-[#182B22] text-[11px]">
                  <tr>
                    <th className="p-2 border-b">ردیف</th>
                    <th className="p-2 border-b">عنوان کالا</th>
                    <th className="p-2 border-b">شناسه انبار (SKU)</th>
                    <th className="p-2 border-b text-center">تعداد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-[#182B22]">
                  {(slipData.items || []).map((item: any, idx: number) => (
                    <tr key={idx}>
                      <td className="p-2 font-mono">{idx + 1}</td>
                      <td className="p-2 font-bold">{item.title}</td>
                      <td className="p-2 font-mono text-[#4C5A52]">{item.sku}</td>
                      <td className="p-2 text-center font-bold text-[#1E4635]">{item.quantity} عدد</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(() => {
              const approval = slipData.fulfillmentApproval || slipData.supplierVerification;
              if (!approval || (!approval.verifiedBy && approval.status !== 'MANAGER_APPROVED' && approval.status !== 'MANUAL_CONFIRMED')) {
                return (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-900 font-bold">
                    هشدار: هنوز تأییدیه معتبر مدیر یا استعلام تأمین‌کننده پیش از ارسال برای این سفارش ثبت نشده است.
                  </div>
                );
              }
              const isMgr = approval.approvedByType === 'MANAGER' || approval.status === 'MANAGER_APPROVED' || approval.source === 'MANAGER';
              return (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold">
                    {isMgr
                      ? 'مجوز پیش از ارسال با تأیید مستقیم مدیر صادر شده است'
                      : 'موجودی پیش از ارسال توسط استعلام تأمین‌کننده تأیید شده است'}
                  </div>
                  <div className="font-mono text-[10px]">
                    تاییدکننده: <span className="font-bold">{approval.verifiedBy || 'نامشخص'}</span>
                    {approval.verifiedByRole ? ` (${approval.verifiedByRole})` : ''}
                    {approval.verifiedAt ? ` • ${new Date(approval.verifiedAt).toLocaleString('fa-IR')}` : ''}
                  </div>
                </div>
              );
            })()}

            <div className="border-t border-neutral-200 pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-[#4C5A52]">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  شرکت حمل‌ونقل: <span className="font-bold text-[#182B22]">{slipData.shippingProvider}</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                    slipData.isDispatched
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-amber-100 text-amber-800 border border-amber-300'
                  }`}
                >
                  {slipData.isDispatched
                    ? `ارسال تاییدشده (${slipData.dispatchedAt ? new Date(slipData.dispatchedAt).toLocaleString('fa-IR') : 'ثبت‌شده'})`
                    : 'ارسال هنوز در سیستم ثبت نشده است'}
                </span>
              </div>
              <div>
                کد رهگیری مرسوله:{' '}
                <span className="font-mono font-bold text-[#182B22]">
                  {slipData.isDispatched && slipData.trackingNumber ? slipData.trackingNumber : 'ثبت نشده'}
                </span>
              </div>
            </div>
          </div>
        )}

        {slipData && (
          <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-3 text-xs">
            <div className="font-bold text-[var(--text-main)]">
              ثبت ارسال واقعی و کد رهگیری دریافتی از شرکت حمل‌ونقل / تأمین‌کننده:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-[var(--text-muted)] block mb-1">شرکت حمل‌ونقل</label>
                <input
                  type="text"
                  value={carrierInput}
                  onChange={(e) => setCarrierInput(e.target.value)}
                  placeholder="مثلاً پست پیشتاز، تیپاکس، ماهکس"
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-muted)] block mb-1">کد رهگیری واقعی مرسوله</label>
                <input
                  type="text"
                  value={trackingInput}
                  onChange={(e) => setTrackingInput(e.target.value)}
                  placeholder="مثال: 99887766554433221100"
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-muted)] block mb-1">شماره حواله/مرجع تأمین‌کننده (اختیاری)</label>
                <input
                  type="text"
                  value={supplierRefInput}
                  onChange={(e) => setSupplierRefInput(e.target.value)}
                  placeholder="مثال: SUP-REF-441"
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-muted)] block mb-1">توضیح ارسال (اختیاری)</label>
                <input
                  type="text"
                  value={dispatchNote}
                  onChange={(e) => setDispatchNote(e.target.value)}
                  placeholder="تحویل به شعبه تیپاکس ونک"
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)]"
                />
              </div>
            </div>

            {slipData.orderStatus === 'PENDING_PAYMENT' && (
              <label className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCodOverride}
                  onChange={(e) => setAllowCodOverride(e.target.checked)}
                />
                <span>سفارش پرداخت در محل (COD) است و با مسئولیت مدیر ارسال می‌شود</span>
              </label>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveTracking()}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'در حال ثبت در دیتابیس...' : 'ثبت ارسال واقعی، تغییر وضعیت به SHIPPED و اطلاع‌رسانی به خریدار'}
            </button>

            {saveMessage && (
              <p
                className={`text-[11px] font-bold ${
                  saveMessage.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {saveMessage.text}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
