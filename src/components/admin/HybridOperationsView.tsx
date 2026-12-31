import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  History,
  Loader2,
  MessageSquare,
  Package,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Truck,
  XCircle,
  Wallet,
  Tag,
} from 'lucide-react';
import {
  AdminOperationLogRecord,
  HybridCapabilityRow,
  OrderNotificationRecord,
  RefundRequestRecord,
} from '../../types';
import { ShippingOriginsManager } from './ShippingOriginsManager';
import { ShippingShipmentsManager } from './ShippingShipmentsManager';
import { useAccessibleTabs } from '../../hooks/useAccessibleTabs';

type SubTab = 'orders' | 'shipping' | 'notifications' | 'refunds' | 'customer_commerce' | 'audit';

export const HybridOperationsView: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('orders');
  const [loading, setLoading] = useState(true);
  const [accessLoadState, setAccessLoadState] = useState<'loading' | 'ready' | 'unauthorized' | 'error'>('loading');
  const [accessLoadError, setAccessLoadError] = useState<string | null>(null);
  const [dataLoadWarning, setDataLoadWarning] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<HybridCapabilityRow[]>([]);
  const [gatewayReadiness, setGatewayReadiness] = useState<{
    liveGatewayReady?: boolean;
    liveReadinessIssues?: string[];
    sandbox?: boolean;
    provider?: string;
    callbackUrlValid?: boolean;
  } | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [recentOps, setRecentOps] = useState<AdminOperationLogRecord[]>([]);
  const [currentActor, setCurrentActor] = useState<{
    username: string;
    displayName?: string;
    role: string;
    permissions?: string[];
    permissionDetails?: Record<string, { level: string; actions: string[] }>;
  } | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<OrderNotificationRecord[]>([]);
  const [adminInbox, setAdminInbox] = useState<any[]>([]);
  const [adminInboxUnread, setAdminInboxUnread] = useState(0);
  const [adminInboxLoading, setAdminInboxLoading] = useState(false);
  const [refunds, setRefunds] = useState<RefundRequestRecord[]>([]);
  const [customerCoupons, setCustomerCoupons] = useState<any[]>([]);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [couponForm, setCouponForm] = useState({
    code: "",
    title: "",
    discountType: "PERCENTAGE" as "PERCENTAGE" | "FIXED" | "FREE_SHIPPING",
    discountValue: "10",
    minimumSubtotal: "0",
    maxDiscountAmount: "",
    totalUsageLimit: "",
    perCustomerLimit: "",
    startsAt: "",
    endsAt: "",
    includedProductsCsv: "",
    excludedProductsCsv: "",
    includedCategoriesCsv: "",
    excludedCategoriesCsv: "",
    firstOrderOnly: false,
  });
  const [walletLookupPhone, setWalletLookupPhone] = useState("");
  const [adminWallet, setAdminWallet] = useState<any | null>(null);
  const [walletAdjustment, setWalletAdjustment] = useState({
    direction: "CREDIT" as "CREDIT" | "DEBIT",
    amount: "",
    reason: "",
  });
  const [walletIdempotencyKey, setWalletIdempotencyKey] = useState(
    () => `admin-wallet-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const [selectedOrderKey, setSelectedOrderKey] = useState<string>('');
  const [orderDetails, setOrderDetails] = useState<{
    order: any;
    transactions: any[];
    notifications: OrderNotificationRecord[];
    refundRequests: RefundRequestRecord[];
    supplierConfirmations: any[];
    operations: AdminOperationLogRecord[];
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [orderSearch, setOrderSearch] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Payment reconcile form
  const [payRef, setPayRef] = useState('');
  const [payEvidence, setPayEvidence] = useState('');
  const [payReason, setPayReason] = useState('');

  // Order override state form
  const [overrideReason, setOverrideReason] = useState('');

  // Supplier verification form
  const [supStatus, setSupStatus] = useState<'MANUAL_CONFIRMED' | 'UNAVAILABLE'>('MANUAL_CONFIRMED');
  const [supStock, setSupStock] = useState('1');
  const [supCost, setSupCost] = useState('');
  const [supContact, setSupContact] = useState('تماس تلفنی / واتساپ');
  const [supNote, setSupNote] = useState('');

  // Manager direct pre-fulfillment / pre-dispatch approval (replaces supplier check for SUPER_ADMIN)
  const [mgrApproveNote, setMgrApproveNote] = useState('');
  const [mgrApproveCost, setMgrApproveCost] = useState('');

  // Dispatch tracking form
  const [carrierName, setCarrierName] = useState('پست پیشتاز');
  const [trackingCode, setTrackingCode] = useState('');
  const [supplierRef, setSupplierRef] = useState('');
  const [dispatchNote, setDispatchNote] = useState('');
  const [allowCodOverride, setAllowCodOverride] = useState(false);

  // Notification manual send / confirm
  const [manualChannels, setManualChannels] = useState<Record<string, string>>({});
  const [manualNotes, setManualNotes] = useState<Record<string, string>>({});
  const [customMsgOrder, setCustomMsgOrder] = useState('');
  const [customMsgText, setCustomMsgText] = useState('');
  const [customMsgMode, setCustomMsgMode] = useState<'AUTOMATIC' | 'MANUAL'>('MANUAL');
  const [customMsgChannel, setCustomMsgChannel] = useState('WHATSAPP');

  // Refund management forms (full refunds only for first-sale safety)
  const [newRefundOrder, setNewRefundOrder] = useState('');
  const [newRefundReason, setNewRefundReason] = useState('');
  const [refundActionInputs, setRefundActionInputs] = useState<
    Record<string, { note?: string; paymentRef?: string; evidence?: string }>
  >({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setAccessLoadState('loading');
    setAccessLoadError(null);
    setDataLoadWarning(null);
    try {
      const statusRes = await fetch('/api/v1/admin/hybrid-operations/status', {
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (statusRes.status === 401 || statusRes.status === 403) {
        setCurrentActor(null);
        setOrders([]);
        setNotifications([]);
        setRefunds([]);
        setCustomerCoupons([]);
        setAdminWallet(null);
        setOrderDetails(null);
        setAccessLoadState('unauthorized');
        setAccessLoadError('نشست مدیریت معتبر نیست یا مجوز مشاهده عملیات سفارش تأیید نشد.');
        return;
      }
      if (!statusRes.ok) {
        throw new Error(`دریافت وضعیت دسترسی ناموفق بود (HTTP ${statusRes.status}).`);
      }

      const statusJson = await statusRes.json().catch(() => null);
      const actor = statusJson?.currentActor;
      if (!statusJson?.success || !actor?.role || !actor?.username) {
        throw new Error('پاسخ سرور فاقد اطلاعات معتبر اپراتور و دسترسی است.');
      }

      setCurrentActor(actor);
      setCapabilities(Array.isArray(statusJson.capabilities) ? statusJson.capabilities : []);
      setGatewayReadiness(statusJson.gatewayReadiness || null);
      setCounts(statusJson.counts || {});
      setRecentOps(Array.isArray(statusJson.recentOperations) ? statusJson.recentOperations : []);
      const isSuperAdmin = actor.role === 'SUPER_ADMIN';
      const hasView = (keys: string[]) => {
        if (isSuperAdmin) return true;
        const details = actor.permissionDetails;
        if (details && typeof details === 'object') {
          return keys.some((key) => {
            const grant = details[key];
            return Boolean(grant && grant.level !== 'NONE' && Array.isArray(grant.actions) && grant.actions.includes('VIEW'));
          });
        }
        const legacy = Array.isArray(actor.permissions) ? actor.permissions : [];
        return keys.some((key) => legacy.includes(key));
      };

      const shouldLoadOrders = hasView(['orders.operations', 'orders.state_manage', 'orders.payments_refunds', 'orders.manager_approve']);
      const shouldLoadNotifications = hasView(['orders.notifications']);
      const shouldLoadRefunds = hasView(['orders.payments_refunds']);

      const [ordersRes, notifRes, refundRes] = await Promise.all([
        shouldLoadOrders
          ? fetch('/api/v1/orders', { credentials: 'include', cache: 'no-store' })
          : Promise.resolve(null),
        shouldLoadNotifications
          ? fetch('/api/v1/admin/notifications', { credentials: 'include', cache: 'no-store' })
          : Promise.resolve(null),
        shouldLoadRefunds
          ? fetch('/api/v1/admin/refund-requests', { credentials: 'include', cache: 'no-store' })
          : Promise.resolve(null),
      ]);

      const warnings: string[] = [];
      const readCollection = async <T,>(
        response: Response | null,
        key: string,
        field: string
      ): Promise<T[]> => {
        if (!response) return [];
        if (response.status === 401 || response.status === 403) {
          warnings.push(`مجوز دریافت ${key} از سرور رد شد.`);
          return [];
        }
        if (!response.ok) {
          warnings.push(`دریافت ${key} ناموفق بود (HTTP ${response.status}).`);
          return [];
        }
        const json = await response.json().catch(() => null);
        const collection = json?.[field];
        if (!json?.success || !Array.isArray(collection)) {
          warnings.push(`ساختار دادهٔ ${key} از سرور معتبر نیست.`);
          return [];
        }
        return collection as T[];
      };

      const [nextOrders, nextNotifications, nextRefunds] = await Promise.all([
        readCollection<any>(ordersRes, 'سفارش‌ها', 'orders'),
        readCollection<OrderNotificationRecord>(notifRes, 'اعلان‌ها', 'notifications'),
        readCollection<RefundRequestRecord>(refundRes, 'درخواست‌های بازپرداخت', 'refundRequests'),
      ]);
      setOrders(nextOrders);
      setNotifications(nextNotifications);
      setRefunds(nextRefunds);
      if (hasView(['catalog.manage'])) {
        try {
          const couponsRes = await fetch('/api/v1/admin/customer-commerce/coupons', {
            credentials: 'include',
            cache: 'no-store',
          });
          const couponsJson = await couponsRes.json().catch(() => ({}));
          if (couponsRes.ok && couponsJson?.success && Array.isArray(couponsJson.coupons)) {
            setCustomerCoupons(couponsJson.coupons);
          } else {
            setCustomerCoupons([]);
          }
        } catch {
          setCustomerCoupons([]);
        }
      } else {
        setCustomerCoupons([]);
      }
      if (shouldLoadOrders && !selectedOrderKey && nextOrders.length > 0) {
        setSelectedOrderKey(nextOrders[0].orderNumber || nextOrders[0].id);
      }
      setDataLoadWarning(warnings.length > 0 ? warnings.join(' ') : null);
      setAccessLoadState('ready');
    } catch (error) {
      setCurrentActor(null);
      setOrders([]);
      setNotifications([]);
      setRefunds([]);
      setOrderDetails(null);
      setAccessLoadState('error');
      setAccessLoadError(
        error instanceof Error ? error.message : 'بارگذاری اطلاعات و دسترسی‌ها ناموفق بود.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedOrderKey]);

  const loadAdminInbox = useCallback(async () => {
    setAdminInboxLoading(true);
    try {
      const response = await fetch('/api/v1/admin/inbox?limit=50', { credentials: 'include' });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data?.success) {
        setAdminInbox(Array.isArray(data.items) ? data.items : []);
        setAdminInboxUnread(Math.max(0, Number(data.unreadCount || 0)));
      }
    } catch {
      // Preserve the last successfully loaded inbox when the network is unavailable.
    } finally {
      setAdminInboxLoading(false);
    }
  }, []);

  const markAdminInboxRead = async (id: string) => {
    setBusyKey(`inbox-read-${id}`);
    try {
      const response = await fetch(`/api/v1/admin/inbox/${encodeURIComponent(id)}/read`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'ثبت وضعیت خوانده‌شدن اعلان ناموفق بود.' });
        return;
      }
      setAdminInbox((items) => items.map((item) => item.id === id ? { ...item, isRead: true, readAt: new Date().toISOString() } : item));
      setAdminInboxUnread((count) => Math.max(0, count - 1));
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با صندوق اعلان‌ها برقرار نشد.' });
    } finally {
      setBusyKey(null);
    }
  };

  const markAllAdminInboxRead = async () => {
    setBusyKey('inbox-read-all');
    try {
      const response = await fetch('/api/v1/admin/inbox/read-all', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'خوانده‌شدن همه اعلان‌ها ثبت نشد.' });
        return;
      }
      setAdminInbox((items) => items.map((item) => ({ ...item, isRead: true, readAt: new Date().toISOString() })));
      setAdminInboxUnread(0);
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با صندوق اعلان‌ها برقرار نشد.' });
    } finally {
      setBusyKey(null);
    }
  };

  const loadOrderDetails = useCallback(async (orderKey: string) => {
    if (!orderKey) {
      setOrderDetails(null);
      return;
    }
    setDetailsLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/orders/${encodeURIComponent(orderKey)}/details`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success && json?.order) {
        setOrderDetails({
          order: json.order,
          transactions: json.transactions || [],
          notifications: json.notifications || [],
          refundRequests: json.refundRequests || [],
          supplierConfirmations: json.supplierConfirmations || [],
          operations: json.operations || [],
        });
        setSupCost(String(json.order.supplierCost || ''));
        setMgrApproveCost(String(json.order.supplierCost || ''));
        setTrackingCode(json.order.carrierTrackingCode || json.order.trackingCode || '');
        if (json.order.carrierName) setCarrierName(json.order.carrierName);
        setSupplierRef(json.order.supplierReference || '');
      }
    } catch {
      setOrderDetails(null);
      setFeedback({ ok: false, text: 'جزئیات سفارش دریافت نشد؛ اطلاعات قبلی برای جلوگیری از نمایش دادهٔ کهنه پاک شد.' });
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedOrderKey) {
      void loadOrderDetails(selectedOrderKey);
    }
  }, [selectedOrderKey, loadOrderDetails]);

  useEffect(() => {
    if (subTab !== 'notifications') return;
    void loadAdminInbox();
    const timer = window.setInterval(() => void loadAdminInbox(), 30_000);
    return () => window.clearInterval(timer);
  }, [subTab, loadAdminInbox]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        String(o.orderNumber || '').toLowerCase().includes(q) ||
        String(o.customerName || '').toLowerCase().includes(q) ||
        String(o.phone || '').toLowerCase().includes(q) ||
        String(o.status || '').toLowerCase().includes(q)
    );
  }, [orders, orderSearch]);

  const canDo = useCallback(
    (keys: string | string[], action: 'VIEW' | 'EDIT' | 'APPROVE' | 'DELETE' = 'VIEW'): boolean => {
      if (accessLoadState !== 'ready' || !currentActor) return false;
      if (currentActor.role === 'SUPER_ADMIN') return true;
      const list = Array.isArray(keys) ? keys : [keys];
      const details = currentActor.permissionDetails;
      if (details && typeof details === 'object') {
        return list.some((key) => {
          const grant = details[key];
          return Boolean(
            grant &&
            grant.level !== 'NONE' &&
            Array.isArray(grant.actions) &&
            grant.actions.includes(action)
          );
        });
      }
      // Legacy permission lists can confirm visibility only, never mutations.
      return action === 'VIEW' && list.some((key) => (currentActor.permissions || []).includes(key));
    },
    [accessLoadState, currentActor]
  );

  const visibleSubTabs = useMemo(() => {
    const allTabs: Array<{ id: SubTab; label: string; icon: any }> = [
      { id: 'orders', label: 'سفارش‌ها، پرداخت و تأمین', icon: Package },
      { id: 'shipping', label: 'مبدأها و اتصالات ارسال', icon: Truck },
      { id: 'notifications', label: `اعلان‌ها و پیامک (${adminInboxUnread > 0 ? adminInboxUnread + ' خوانده‌نشده' : notifications.length})`, icon: Bell },
      { id: 'refunds', label: `گردش کار بازپرداخت (${refunds.length})`, icon: RotateCcw },
      { id: 'customer_commerce', label: 'کیف پول و کدهای تخفیف', icon: Wallet },
      { id: 'audit', label: `گزارش ممیزی عملیات (${recentOps.length})`, icon: History },
    ];
    if (accessLoadState !== 'ready' || !currentActor) return [];
    if (currentActor.role === 'SUPER_ADMIN') return allTabs;
    return allTabs.filter((t) => {
      if (t.id === 'orders') {
        return canDo(['orders.operations', 'orders.state_manage', 'orders.payments_refunds', 'orders.manager_approve'], 'VIEW');
      }
      if (t.id === 'shipping') return canDo('orders.operations', 'VIEW');
      if (t.id === 'notifications') return canDo('orders.notifications', 'VIEW');
      if (t.id === 'refunds') return canDo('orders.payments_refunds', 'VIEW');
      if (t.id === 'customer_commerce') return canDo(['catalog.manage', 'orders.payments_refunds'], 'VIEW');
      if (t.id === 'audit') return canDo(['orders.operations', 'orders.state_manage', 'orders.notifications', 'orders.payments_refunds'], 'VIEW');
      return false;
    });
  }, [accessLoadState, currentActor, canDo, notifications.length, adminInboxUnread, refunds.length, recentOps.length, customerCoupons.length]);

  useEffect(() => {
    if (visibleSubTabs.length > 0 && !visibleSubTabs.some((t) => t.id === subTab)) {
      setSubTab(visibleSubTabs[0].id);
    }
  }, [visibleSubTabs, subTab]);

  const accessibleTabs = useAccessibleTabs<SubTab>(visibleSubTabs.map((tab) => tab.id), subTab, setSubTab, 'hybrid-operations-tabs');

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const loadAdminWallet = async () => {
    const phone = walletLookupPhone.trim();
    if (!phone) {
      setFeedback({ ok: false, text: "شماره موبایل مشتری را وارد کنید." });
      return;
    }
    setBusyKey("wallet-lookup");
    setFeedback(null);
    try {
      const response = await fetch("/api/v1/admin/customer-commerce/wallet/lookup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || "دریافت کیف پول مشتری ناموفق بود." });
        setAdminWallet(null);
        return;
      }
      setAdminWallet(data.wallet);
      setFeedback({ ok: true, text: "اطلاعات کیف پول دریافت شد." });
    } catch {
      setFeedback({ ok: false, text: "ارتباط با سرویس کیف پول برقرار نشد." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCouponStatus = async (coupon: any) => {
    setBusyKey(`coupon-${coupon.id}`);
    setFeedback(null);
    try {
      const response = await fetch(`/api/v1/admin/customer-commerce/coupons/${encodeURIComponent(coupon.id)}/status`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !coupon.enabled }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || "تغییر وضعیت کد تخفیف ناموفق بود." });
        return;
      }
      setCustomerCoupons((current) => current.map((item) => item.id === coupon.id ? data.coupon : item));
      setFeedback({ ok: true, text: coupon.enabled ? "کد تخفیف غیرفعال شد." : "کد تخفیف فعال شد." });
    } catch {
      setFeedback({ ok: false, text: "ارتباط با سرویس کد تخفیف برقرار نشد." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCustomerWalletAdjustment = async () => {
    if (!walletLookupPhone.trim() || !walletAdjustment.amount || !walletAdjustment.reason.trim()) {
      setFeedback({ ok: false, text: "شماره مشتری، مبلغ و دلیل اصلاح کیف پول الزامی است." });
      return;
    }
    const ok = await runAction(
      "wallet-adjustment",
      "/api/v1/admin/customer-commerce/wallet/adjust",
      {
        phone: walletLookupPhone.trim(),
        direction: walletAdjustment.direction,
        amount: Number(walletAdjustment.amount),
        reason: walletAdjustment.reason.trim(),
        idempotencyKey: walletIdempotencyKey,
      },
      "تراکنش اصلاحی کیف پول ثبت شد."
    );
    if (ok) {
      setWalletIdempotencyKey(`admin-wallet-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      await loadAdminWallet();
    }
  };

  const runAction = async (
    key: string,
    url: string,
    body: Record<string, any>,
    successMsg: string,
    method: "POST" | "PATCH" = "POST"
  ) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        setFeedback({ ok: false, text: data?.error || 'عملیات ناموفق بود.' });
        return false;
      }
      setFeedback({ ok: true, text: successMsg });
      await loadAll();
      if (selectedOrderKey) {
        await loadOrderDetails(selectedOrderKey);
      }
      return true;
    } catch {
      setFeedback({ ok: false, text: 'خطا در ارتباط با سرور.' });
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  if (accessLoadState !== 'ready' || !currentActor) {
    return (
      <div className="min-h-[55vh] flex items-center justify-center p-4 text-right" dir="rtl">
        <section className="w-full max-w-xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center gap-3">
            {accessLoadState === 'loading' ? <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-text)]" /> : <AlertTriangle className="w-5 h-5 text-amber-600" />}
            <h2 className="text-sm font-black text-[var(--text-main)]">
              {accessLoadState === 'loading' ? 'در حال تأیید دسترسی عملیات فروش…' : accessLoadState === 'unauthorized' ? 'دسترسی تأیید نشد' : 'بارگذاری مرکز عملیات ناموفق بود'}
            </h2>
          </div>
          <p role={accessLoadState === 'loading' ? 'status' : 'alert'} className="text-xs leading-6 text-[var(--text-muted)]">
            {accessLoadState === 'loading'
              ? 'تا زمان دریافت هویت و مجوز معتبر از سرور، سفارش‌ها و دکمه‌های عملیاتی نمایش داده نمی‌شوند.'
              : accessLoadError || 'اطلاعات هویت اپراتور قابل تأیید نیست.'}
          </p>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="min-h-10 rounded-xl px-4 py-2 bg-[var(--accent-primary)] text-white font-bold text-xs inline-flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تلاش مجدد برای دریافت دسترسی
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-[var(--text-main)] font-sans text-right">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 sm:p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)]" />
            <h1 className="text-base sm:text-lg font-black">
              مرکز عملیات فروش هیبریدی (Hybrid Operations Console)
            </h1>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            مدیریت یکپارچه مسیر خودکار و دستی برای پرداخت، سفارش تکراری، تایید تامین‌کننده، کد رهگیری ارسال، پیام‌رسانی و عودت وجه
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentActor && (
            <div className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[11px] flex items-center gap-1.5">
              <span className="text-[var(--text-muted)]">اپراتور فعلی:</span>
              <span className="font-mono font-bold text-[var(--text-main)]">{currentActor.displayName || currentActor.username}</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-primary)] font-bold">
                {currentActor.role}
              </span>
            </div>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="px-4 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>بروزرسانی زنده</span>
          </button>
        </div>
      </div>

      {dataLoadWarning && (
        <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">
          بخشی از داده‌ها در دسترس نیست: {dataLoadWarning}
        </div>
      )}

      {/* Phase 8 Operational Capability Matrix */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black">
            <Activity className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>ماتریس آمادگی عملیاتی (خودکار + پشتیبان دستی)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>کل سفارش‌ها: {counts.totalOrders ?? 0}</span>
            <span>•</span>
            <span>در انتظار پرداخت: {counts.pendingPayments ?? 0}</span>
            <span>•</span>
            <span>آماده ارسال: {counts.awaitingDispatch ?? 0}</span>
            <span>•</span>
            <span>پیام نیازمند بررسی: {counts.pendingNotifications ?? 0}</span>
            <span>•</span>
            <span>بازپرداخت باز: {counts.openRefunds ?? 0}</span>
          </div>
        </div>

        {gatewayReadiness && !gatewayReadiness.liveGatewayReady && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-800 dark:text-amber-300 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              درگاه پرداخت زنده آماده فروش واقعی نیست ({gatewayReadiness.provider || 'unconfigured'} / {gatewayReadiness.sandbox ? 'Sandbox' : 'Live'})
            </span>
            <span className="font-mono text-[11px]">
              {(gatewayReadiness.liveReadinessIssues || []).join(' • ')}
            </span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-xs text-right border border-[var(--border-color)] rounded-xl overflow-hidden">
            <thead className="bg-[var(--bg-card)] text-[var(--text-muted)]">
              <tr>
                <th className="p-2.5 border-b border-[var(--border-color)]">بخش عملیاتی</th>
                <th className="p-2.5 border-b border-[var(--border-color)]">حالت خودکار</th>
                <th className="p-2.5 border-b border-[var(--border-color)]">پشتیبان دستی</th>
                <th className="p-2.5 border-b border-[var(--border-color)]">وضعیت فعلی</th>
                <th className="p-2.5 border-b border-[var(--border-color)]">آخرین عامل / خطا</th>
                <th className="p-2.5 border-b border-[var(--border-color)]">اقدام بعدی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {capabilities.map((cap) => (
                <tr key={cap.domain} className="hover:bg-[var(--bg-card)]/40">
                  <td className="p-2.5 font-bold">{cap.labelFa}</td>
                  <td className="p-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        cap.automaticAvailable
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {cap.automaticAvailable ? 'فعال' : 'غیرفعال / قطع'}
                    </span>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{cap.automaticProvider}</div>
                  </td>
                  <td className="p-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                      آماده اجرا
                    </span>
                  </td>
                  <td className="p-2.5 font-mono text-[11px] font-bold">
                    {cap.status === 'AUTO_READY' && <span className="text-emerald-600 dark:text-emerald-400">AUTO_READY</span>}
                    {cap.status === 'MANUAL_READY' && <span className="text-sky-600 dark:text-sky-400">MANUAL_READY</span>}
                    {cap.status === 'ATTENTION_NEEDED' && <span className="text-amber-600 dark:text-amber-400">ATTENTION_NEEDED</span>}
                  </td>
                  <td className="p-2.5 text-[11px] text-[var(--text-muted)]">
                    {cap.lastActor && <div>اپراتور: <span className="font-mono">{cap.lastActor}</span></div>}
                    {cap.lastError && <div className="text-amber-700 dark:text-amber-300">{cap.lastError}</div>}
                    {!cap.lastActor && !cap.lastError && '—'}
                  </td>
                  <td className="p-2.5 text-[11px]">{cap.nextActionFa}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div role="tablist" aria-label="بخش‌های عملیات ترکیبی" aria-orientation="horizontal" dir="rtl" className="flex flex-wrap items-center gap-2">
        {visibleSubTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              {...accessibleTabs.getTabProps(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] ${
                active
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] border-[var(--accent-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-main)] border-[var(--border-color)] hover:bg-[var(--bg-card)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div {...accessibleTabs.getPanelProps(subTab)}>
      {/* TAB 1: ORDERS WORKBENCH */}
      {subTab === 'orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left column: orders list */}
          <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
            <input
              type="text"
              aria-label="جستجو در سفارش‌ها"
                       value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="جستجو با شماره سفارش، نام، موبایل یا وضعیت..."
              className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)]"
            />
            <div className="space-y-2 max-h-[640px] overflow-y-auto">
              {filteredOrders.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] text-center py-8">سفارشی یافت نشد.</div>
              ) : (
                filteredOrders.map((ord) => {
                  const key = ord.orderNumber || ord.id;
                  const active = key === selectedOrderKey;
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => setSelectedOrderKey(key)}
                      className={`w-full text-right p-3 rounded-xl border text-xs space-y-1 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:bg-[var(--bg-card)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-black">{ord.orderNumber}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)]">
                          {ord.status}
                        </span>
                      </div>
                      <div className="text-[var(--text-muted)] flex items-center justify-between">
                        <span>{ord.customerName}</span>
                        <span className="tabular-nums font-bold text-[var(--text-main)]">
                          {Number(ord.totalAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right column: selected order full hybrid controls */}
          <div className="lg:col-span-8 space-y-4">
            {detailsLoading ? (
              <div className="p-10 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl flex items-center justify-center gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>در حال بارگذاری پرونده عملیاتی سفارش...</span>
              </div>
            ) : !orderDetails?.order ? (
              <div className="p-10 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl text-center text-xs text-[var(--text-muted)]">
                یک سفارش را از فهرست سمت راست انتخاب کنید تا ابزارهای پرداخت، تامین، ارسال و پیگیری باز شوند.
              </div>
            ) : (
              <>
                {/* Identity Summary Card */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                    <div>
                      <span className="font-mono font-black text-sm">{orderDetails.order.orderNumber}</span>
                      <span className="mx-2 opacity-40">•</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">ID: {orderDetails.order.id}</span>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[var(--badge-bg)] text-[var(--accent-primary)] font-mono font-bold">
                      {orderDetails.order.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div>
                      <span className="text-[var(--text-muted)] block">خریدار و تماس</span>
                      <span className="font-bold">{orderDetails.order.customerName}</span>
                      <div className="font-mono">{orderDetails.order.phone}</div>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">کد رهگیری مرسوله (جدا از شماره سفارش)</span>
                      <span className="font-mono font-bold">
                        {orderDetails.order.carrierTrackingCode || orderDetails.order.trackingCode || 'هنوز صادر نشده'}
                      </span>
                      {orderDetails.order.carrierName && (
                        <div className="text-[11px] text-[var(--text-muted)]">{orderDetails.order.carrierName}</div>
                      )}
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">تاییدیه آماده‌سازی و مرجع مالی</span>
                      {(() => {
                        const approval = orderDetails.order.fulfillmentApproval || orderDetails.order.fulfillment?.approvedBy;
                        const supVer = orderDetails.order.supplierVerification;
                        const status = supVer?.status || 'UNVERIFIED';
                        const isMgr = status === 'MANAGER_APPROVED' || approval?.approvedByType === 'MANAGER' || supVer?.approvedByType === 'MANAGER';
                        const who = approval?.verifiedBy || supVer?.verifiedBy;
                        const role = approval?.verifiedByRole || supVer?.verifiedByRole;
                        const when = approval?.verifiedAt || supVer?.verifiedAt;
                        return (
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-mono font-bold px-1.5 py-0.5 rounded text-[10px] ${
                                  isMgr
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : status === 'MANUAL_CONFIRMED' || status === 'API_CONFIRMED'
                                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {isMgr ? 'تایید مدیر (MANAGER_APPROVED)' : status}
                              </span>
                            </div>
                            {who && (
                              <div className="text-[11px] text-[var(--text-main)] font-bold">
                                {isMgr ? 'تاییدشده توسط مدیر: ' : 'ثبت‌شده توسط: '}
                                <span className="font-mono">{who}</span>
                                {role && <span className="font-mono text-[var(--text-muted)]"> ({role})</span>}
                              </div>
                            )}
                            {when && (
                              <div className="text-[10px] text-[var(--text-muted)]">
                                زمان تایید: {new Date(when).toLocaleString('fa-IR')}
                              </div>
                            )}
                            {orderDetails.order.paymentReference && (
                              <div className="font-mono text-[11px] text-[var(--text-muted)]">
                                Ref: {orderDetails.order.paymentReference}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* Phase 1 & 2: Payment Reconcile + State Override */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-black">
                    <CreditCard className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>تطبیق دستی پرداخت و کنترل وضعیت سفارش</span>
                  </div>

                  {(orderDetails.order.status === 'PENDING_PAYMENT' || orderDetails.order.status === 'HIGH_RISK_HOLD') && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      <input
                        type="text"
                        aria-label="شماره پیگیری بانکی پرداخت"
                       value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="شماره پیگیری بانکی / کارت‌به‌کارت (الزامی)"
                        className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
                      />
                      <input
                        type="text"
                        aria-label="مدرک و شواهد پرداخت"
                       value={payEvidence}
                        onChange={(e) => setPayEvidence(e.target.value)}
                        placeholder="مدرک / ساعت و شماره کارت واریزی"
                        className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        aria-label="دلیل تأیید دستی پرداخت"
                       value={payReason}
                        onChange={(e) => setPayReason(e.target.value)}
                        placeholder="دلیل تایید دستی پرداخت (الزامی)"
                        className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyKey === 'reconcile' || !canDo('orders.payments_refunds', 'EDIT')}
                        onClick={async () => {
                          const ok = await runAction(
                            'reconcile',
                            `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/payment/reconcile`,
                            {
                              providerRef: payRef,
                              evidence: payEvidence,
                              reason: payReason || 'تطبیق و تایید واریز بانکی توسط مدیر',
                              releaseHighRiskHold: true,
                            },
                            'پرداخت سفارش با ثبت مرجع بانکی تایید و وضعیت به PAID به‌روزرسانی شد.'
                          );
                          if (ok) {
                            setPayRef('');
                            setPayEvidence('');
                            setPayReason('');
                          }
                        }}
                        className="sm:col-span-3 px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
                      >
                        تطبیق و تایید دستی پرداخت (ثبت مرجع بانکی + PAID)
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-color)]">
                    <input
                      type="text"
                      aria-label="دلیل تغییر دستی وضعیت سفارش"
                       value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="دلیل تغییر وضعیت دستی (برای لغو، آزادسازی Hold یا تحویل)"
                      className="flex-1 min-w-[220px] bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                    />
                    {orderDetails.order.status === 'HIGH_RISK_HOLD' && (
                      <button
                        type="button"
                        disabled={busyKey === 'release' || !canDo('orders.state_manage', 'EDIT')}
                        onClick={() =>
                          void runAction(
                            'release',
                            `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/state`,
                            { action: 'RELEASE_HOLD', reason: overrideReason },
                            'توقف امنیتی سفارش با موفقیت آزاد شد.'
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-sky-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        آزادسازی Hold امنیتی
                      </button>
                    )}
                    {orderDetails.order.status === 'SHIPPED' && (
                      <button
                        type="button"
                        disabled={busyKey === 'deliver' || !canDo('orders.state_manage', 'EDIT')}
                        onClick={() =>
                          void runAction(
                            'deliver',
                            `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/state`,
                            { action: 'MARK_DELIVERED', reason: overrideReason || 'تحویل به مشتری تایید شد' },
                            'وضعیت سفارش به DELIVERED تغییر یافت.'
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        ثبت تحویل نهایی
                      </button>
                    )}
                    {(orderDetails.order.status === 'PENDING_PAYMENT' || orderDetails.order.status === 'HIGH_RISK_HOLD') && (
                      <button
                        type="button"
                        disabled={busyKey === 'cancel' || !canDo('orders.state_manage', 'EDIT')}
                        onClick={() =>
                          void runAction(
                            'cancel',
                            `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/state`,
                            { action: 'CANCEL', reason: overrideReason },
                            'سفارش لغو و موجودی انبار آزاد شد.'
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        لغو دستی و آزادسازی موجودی
                      </button>
                    )}
                  </div>
                </div>

                {/* Phase 3: Manager Direct Approval OR Supplier Availability Verification */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black">
                      <ClipboardCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                      <span>تایید الزام پیش از آماده‌سازی و ارسال (تایید مستقیم مدیر یا استعلام تأمین‌کننده)</span>
                    </div>
                    {orderDetails.order.supplierVerification?.verifiedBy && (
                      <span className="text-[11px] px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] font-bold">
                        آخرین تاییدکننده:{' '}
                        <span className="font-mono">
                          {orderDetails.order.supplierVerification.verifiedBy}
                          {orderDetails.order.supplierVerification.verifiedByRole
                            ? ` (${orderDetails.order.supplierVerification.verifiedByRole})`
                            : ''}
                        </span>
                      </span>
                    )}
                  </div>

                  {/* Direct Manager Approval Panel (requires orders.manager_approve + APPROVE) */}
                  <div className="p-3.5 rounded-xl bg-emerald-500/8 border border-emerald-500/30 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-emerald-800 dark:text-emerald-300">
                        تایید مستقیم پیش از آماده‌سازی و ارسال (به جای استعلام تأمین‌کننده)
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                        MANAGER_APPROVED • با ثبت نام و نقش تاییدکننده
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      در صورت در دسترس نبودن پاسخ تأمین‌کننده، مدیر کل یا نقش دارای مجوز تایید مستقیم می‌تواند پیش‌شرط آماده‌سازی (MARK_FULFILLING) و ارسال (SHIPPED) را مستقیماً تایید کند؛ هویت تاییدکننده در سفارش و گزارش ممیزی ثبت می‌شود.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        aria-label="دلیل تأیید مستقیم مدیر"
                       value={mgrApproveNote}
                        onChange={(e) => setMgrApproveNote(e.target.value)}
                        placeholder="دلیل و توضیح تایید مستقیم مدیر (الزامی - حداقل ۴ کاراکتر)"
                        className="sm:col-span-3 bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                      />
                      <input
                        type="number"
                        min="0"
                        aria-label="قیمت تمام‌شده برای تأیید مدیر"
                       value={mgrApproveCost}
                        onChange={(e) => setMgrApproveCost(e.target.value)}
                        placeholder="قیمت تمام‌شده (تومان - اختیاری)"
                        className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    {!canDo('orders.manager_approve', 'APPROVE') ? (
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        حساب شما دارای مجوز «تایید مستقیم پیش از ارسال (orders.manager_approve / APPROVE)» نیست (نقش فعلی: {currentActor?.role}).
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey === 'manager-approve'}
                        onClick={async () => {
                          const ok = await runAction(
                            'manager-approve',
                            `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/manager-approve`,
                            {
                              reason: mgrApproveNote,
                              note: mgrApproveNote,
                              ...(Number(mgrApproveCost) > 0 ? { confirmedPurchasePrice: Number(mgrApproveCost) } : {}),
                            },
                            'تایید مستقیم مدیر ثبت شد؛ هویت مدیر تاییدکننده در سفارش و لاگ ممیزی ذخیره گردید.'
                          );
                          if (ok) setMgrApproveNote('');
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-60"
                      >
                        تایید مستقیم مدیر برای آماده‌سازی و ارسال
                      </button>
                    )}
                  </div>

                  {/* Standard Supplier Inquiry Verification Form */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--border-color)]">
                    <select
                      aria-label="وضعیت موجودی اعلام‌شده توسط تأمین‌کننده"
                       value={supStatus}
                      onChange={(e) => setSupStatus(e.target.value as any)}
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="MANUAL_CONFIRMED">موجود و تاییدشده توسط تأمین‌کننده</option>
                      <option value="UNAVAILABLE">ناموجود نزد تامین‌کننده</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      aria-label="موجودی تأییدشده نزد تأمین‌کننده"
                       value={supStock}
                      onChange={(e) => setSupStock(e.target.value)}
                      placeholder="موجودی تاییدشده"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="number"
                      min="0"
                      aria-label="قیمت خرید واقعی از تأمین‌کننده"
                       value={supCost}
                      onChange={(e) => setSupCost(e.target.value)}
                      placeholder="قیمت خرید واقعی (تومان)"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      aria-label="روش تماس و استعلام از تأمین‌کننده"
                       value={supContact}
                      onChange={(e) => setSupContact(e.target.value)}
                      placeholder="روش استعلام (تلفن/واتساپ)"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      aria-label="یادداشت استعلام تأمین‌کننده"
                       value={supNote}
                      onChange={(e) => setSupNote(e.target.value)}
                      placeholder="یادداشت استعلام تامین‌کننده (مثلاً نام پاسخگو و زمان ارسال)"
                      className="sm:col-span-4 bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyKey === 'supplier' || !canDo('orders.operations', 'EDIT')}
                      onClick={() =>
                        void runAction(
                          'supplier',
                          `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/supplier-verify`,
                          {
                            status: supStatus,
                            confirmedStock: Number(supStock || 0),
                            confirmedPurchasePrice: Number(supCost || 0),
                            contactMethod: supContact,
                            note: supNote || 'استعلام دستی تامین‌کننده ثبت شد',
                          },
                          'استعلام تامین‌کننده و بررسی حاشیه سود با موفقیت ثبت شد.'
                        )
                      }
                      className="sm:col-span-4 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
                    >
                      ثبت نتیجه استعلام تامین‌کننده
                    </button>
                  </div>

                  {orderDetails.supplierConfirmations && orderDetails.supplierConfirmations.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-color)] space-y-1.5">
                      <div className="text-[11px] font-bold text-[var(--text-muted)]">سوابق ثبت‌شده تایید مدیر و تأمین‌کننده:</div>
                      {orderDetails.supplierConfirmations.map((sc: any) => {
                        const isManagerApproved = sc.approvedByType === 'MANAGER' || sc.status === 'MANAGER_APPROVED' || sc.source === 'MANAGER';
                        return (
                          <div
                            key={sc.id}
                            className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                  isManagerApproved
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                }`}
                              >
                                {isManagerApproved ? 'تایید مدیر' : 'استعلام تأمین‌کننده'}
                              </span>
                              <span className="font-bold">{sc.supplierName || sc.productId}</span>
                              <span className="font-mono px-1.5 py-0.5 rounded bg-[var(--bg-card)]">{sc.status}</span>
                              {sc.isStale && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                                  منقضی / نیازمند تایید مجدد
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[var(--text-muted)] tabular-nums">
                              تاییدکننده: <span className="text-[var(--text-main)] font-bold">{sc.verifiedBy}</span>
                              {sc.verifiedByRole ? ` (${sc.verifiedByRole})` : ''} • موجودی: {sc.availableQuantity} • قیمت: {Number(sc.confirmedPrice || 0).toLocaleString('fa-IR')} تومان
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Phase 4 & 6: Unified Dispatch & Tracking Code */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black">
                      <Truck className="w-4 h-4 text-[var(--accent-primary)]" />
                      <span>ثبت ارسال کالا و کد رهگیری واقعی مرسوله (تغییر وضعیت به SHIPPED + اطلاع‌رسانی)</span>
                    </div>
                    {(() => {
                      const approval = orderDetails.order.fulfillmentApproval || orderDetails.order.fulfillment?.approvedBy || orderDetails.order.supplierVerification;
                      if (!approval?.verifiedBy) {
                        return (
                          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            در انتظار تایید مدیر یا استعلام تأمین‌کننده پیش از ارسال
                          </span>
                        );
                      }
                      const isMgr = approval.approvedByType === 'MANAGER' || approval.status === 'MANAGER_APPROVED' || approval.source === 'MANAGER';
                      return (
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {isMgr ? 'مجوز ارسال با تایید مدیر: ' : 'تایید تامین‌کننده توسط: '}
                          <span className="font-mono">{approval.verifiedBy}</span>
                          {approval.verifiedByRole ? ` (${approval.verifiedByRole})` : ''}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      aria-label="نام شرکت حمل‌ونقل"
                       value={carrierName}
                      onChange={(e) => setCarrierName(e.target.value)}
                      placeholder="نام شرکت حمل‌ونقل (مثلاً پست پیشتاز / تیپاکس)"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      aria-label="کد رهگیری مرسوله"
                       value={trackingCode}
                      onChange={(e) => setTrackingCode(e.target.value)}
                      placeholder="کد رهگیری واقعی مرسوله (جدا از شماره سفارش)"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      aria-label="مرجع حواله تأمین‌کننده"
                       value={supplierRef}
                      onChange={(e) => setSupplierRef(e.target.value)}
                      placeholder="مرجع حواله تامین‌کننده (اختیاری)"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      aria-label="یادداشت تحویل مرسوله"
                       value={dispatchNote}
                      onChange={(e) => setDispatchNote(e.target.value)}
                      placeholder="یادداشت تحویل مرسوله (اختیاری)"
                      className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  {orderDetails.order.status === 'PENDING_PAYMENT' && (
                    <label className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowCodOverride}
                        onChange={(e) => setAllowCodOverride(e.target.checked)}
                      />
                      <span>سفارش پرداخت در محل (COD) است</span>
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={busyKey === 'dispatch' || !canDo('orders.operations', 'EDIT')}
                    onClick={() =>
                      void runAction(
                        'dispatch',
                        `/api/v1/admin/orders/${encodeURIComponent(orderDetails.order.id)}/dispatch`,
                        {
                          carrierName,
                          trackingCode,
                          supplierReference: supplierRef || undefined,
                          note: dispatchNote || undefined,
                          allowCodOverride,
                          mode: 'MANUAL',
                        },
                        'اطلاعات ارسال و کد رهگیری با موفقیت ذخیره و پیام اطلاع‌رسانی ایجاد شد.'
                      )
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
                  >
                    ثبت ارسال، ذخیره کد رهگیری واقعی و اطلاع‌رسانی به مشتری
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: HYBRID NOTIFICATIONS */}
      {subTab === 'notifications' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3 className="text-sm font-black">صندوق دائمی اعلان‌های مدیریتی</h3>
                <span className="rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] px-2 py-0.5 text-[10px] font-bold">
                  {adminInboxUnread.toLocaleString('fa-IR')} خوانده‌نشده
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAdminInbox()}
                  disabled={adminInboxLoading}
                  className="min-h-9 rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-bold disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1"><RefreshCw className={`w-3 h-3 ${adminInboxLoading ? 'animate-spin' : ''}`} /> تازه‌سازی</span>
                </button>
                <button
                  type="button"
                  onClick={() => void markAllAdminInboxRead()}
                  disabled={adminInboxUnread === 0 || busyKey === 'inbox-read-all' || !canDo('orders.notifications', 'EDIT')}
                  className="min-h-9 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1"><CheckCheck className="w-3 h-3" /> خواندن همه</span>
                </button>
              </div>
            </div>
            {adminInbox.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] p-7 text-center text-xs text-[var(--text-muted)]">
                {adminInboxLoading ? 'در حال دریافت اعلان‌ها...' : 'اعلان مدیریتی ثبت‌شده‌ای برای نقش شما وجود ندارد.'}
              </div>
            ) : (
              <div className="space-y-2">
                {adminInbox.map((item) => (
                  <article
                    key={item.id}
                    className={`rounded-xl border p-3 space-y-2 ${item.isRead ? 'border-[var(--border-color)] bg-[var(--bg-main)]' : 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/5'}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-xs">{item.title}</span>
                          <span className="rounded-md border border-[var(--border-color)] px-1.5 py-0.5 text-[9px]">{item.eventKey}</span>
                          <span className="rounded-md bg-[var(--bg-card)] px-1.5 py-0.5 text-[9px]">{item.severity}</span>
                          {!item.isRead && <span className="text-[9px] font-black text-[var(--accent-primary)]">جدید</span>}
                        </div>
                        <p className="text-xs leading-6 text-[var(--text-secondary)]">{item.message}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-muted)]">
                          <span>{new Date(item.createdAt).toLocaleString('fa-IR')}</span>
                          {item.entityId && <span className="font-mono" dir="ltr">{item.entityId}</span>}
                          <span>ایجادکننده: {item.createdBy}</span>
                        </div>
                      </div>
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void markAdminInboxRead(item.id)}
                          disabled={busyKey === `inbox-read-${item.id}` || !canDo('orders.notifications', 'EDIT')}
                          className="min-h-9 rounded-lg border border-[var(--border-color)] px-2.5 py-1.5 text-[10px] font-bold disabled:opacity-50"
                        >
                          <span className="inline-flex items-center gap-1"><Check className="w-3 h-3" /> خواندم</span>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Manual / Custom Send Composer */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-black">
              <Send className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>ارسال پیام جدید به مشتری (خودکار پیامکی یا ثبت ارسال دستی)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select
                aria-label="سفارش مقصد پیام اختصاصی"
                       value={customMsgOrder}
                onChange={(e) => setCustomMsgOrder(e.target.value)}
                className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
              >
                <option value="">انتخاب سفارش...</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.orderNumber}>
                    {o.orderNumber} ({o.customerName})
                  </option>
                ))}
              </select>
              <select
                aria-label="روش ثبت یا ارسال پیام اختصاصی"
                       value={customMsgMode}
                onChange={(e) => setCustomMsgMode(e.target.value as any)}
                className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
              >
                <option value="MANUAL">ثبت ارسال دستی</option>
                <option value="AUTOMATIC">تلاش ارسال خودکار پیامک</option>
              </select>
              <select
                aria-label="کانال ارسال پیام اختصاصی"
                       value={customMsgChannel}
                onChange={(e) => setCustomMsgChannel(e.target.value)}
                className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
              >
                <option value="WHATSAPP">واتساپ</option>
                <option value="EITAA">ایتا</option>
                <option value="BALE">بله</option>
                <option value="SMS">پیامک موبایل</option>
                <option value="PHONE">تماس تلفنی</option>
              </select>
              <button
                type="button"
                disabled={busyKey === 'custom-msg' || !canDo('orders.notifications', 'EDIT')}
                onClick={async () => {
                  const ok = await runAction(
                    'custom-msg',
                    '/api/v1/admin/notifications/send',
                    {
                      orderId: customMsgOrder,
                      mode: customMsgMode,
                      channel: customMsgChannel,
                      messageText: customMsgText,
                      markSent: customMsgMode === 'MANUAL',
                    },
                    'پیام مشتری در سیستم ثبت و پردازش شد.'
                  );
                  if (ok) setCustomMsgText('');
                }}
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
              >
                ثبت / ارسال پیام
              </button>
              <textarea
                rows={2}
                aria-label="متن پیام اختصاصی مشتری"
                       value={customMsgText}
                onChange={(e) => setCustomMsgText(e.target.value)}
                placeholder="متن پیام ارسالی به مشتری..."
                className="sm:col-span-4 bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Notifications List */}
          <div className="space-y-3">
            {notifications.length === 0 ? (
              <div className="p-8 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl text-center text-xs text-[var(--text-muted)]">
                هنوز هیچ پیام سفارش ثبت نشده است.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black">{n.orderNumber}</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] font-mono text-[10px]">
                        {n.eventType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          n.status === 'SENT' || n.status === 'MANUALLY_SENT' || n.status === 'READ'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {n.channel === 'ADMIN_PANEL' ? (n.status === 'READ' ? 'خوانده‌شده' : 'اعلان جدید') : n.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      {n.channel === 'ADMIN_PANEL' ? <span className="font-sans text-[var(--text-muted)]">اعلان داخلی پنل</span> : <span>{n.recipientPhone || n.recipientMasked}</span>}
                      {n.channel !== 'ADMIN_PANEL' && n.recipientPhone && (
                        <button
                          type="button"
                          onClick={() => handleCopy(`ph_${n.id}`, n.recipientPhone!)}
                          className="p-1 rounded bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
                          title="کپی شماره"
                        >
                          {copiedId === `ph_${n.id}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-start justify-between gap-2 leading-relaxed">
                    <span>{n.messageText}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(`msg_${n.id}`, n.messageText)}
                      className="p-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] shrink-0 cursor-pointer"
                      title="کپی متن آماده"
                    >
                      {copiedId === `msg_${n.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {n.errorMessage && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300">{n.errorMessage}</div>
                  )}

                  {n.channel === 'ADMIN_PANEL' && n.status === 'UNREAD' && (
                    <div className="flex justify-end">
                      <button type="button" disabled={!canDo('orders.notifications', 'EDIT') || busyKey === ('read_' + n.id)} onClick={() => void runAction('read_' + n.id, '/api/v1/admin/notifications/' + encodeURIComponent(n.id) + '/read', {}, 'اعلان به‌عنوان خوانده‌شده ثبت شد.')} className="min-h-10 px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] font-semibold cursor-pointer disabled:opacity-50">علامت‌گذاری به‌عنوان خوانده‌شده</button>
                    </div>
                  )}
                  {n.channel !== 'ADMIN_PANEL' && (n.status === 'FAILED' || n.status === 'MANUAL_REQUIRED') && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyKey === `retry_${n.id}` || !canDo('orders.notifications', 'EDIT')}
                        onClick={() =>
                          void runAction(
                            `retry_${n.id}`,
                            `/api/v1/admin/notifications/retry/${encodeURIComponent(n.id)}`,
                            {},
                            'تلاش مجدد ارسال پیامک انجام شد.'
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:bg-[var(--bg-card-hover)] font-bold cursor-pointer disabled:opacity-50"
                      >
                        تلاش مجدد پیامک خودکار
                      </button>

                      <select
                        aria-label={`کانال ارسال دستی اعلان ${n.id}`}
                       value={manualChannels[n.id] || 'WHATSAPP'}
                        onChange={(e) => setManualChannels((p) => ({ ...p, [n.id]: e.target.value }))}
                        className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-2.5 py-1.5 text-xs"
                      >
                        <option value="WHATSAPP">واتساپ</option>
                        <option value="EITAA">ایتا</option>
                        <option value="BALE">بله</option>
                        <option value="SMS">پیامک دستی</option>
                        <option value="PHONE">تماس</option>
                      </select>
                      <input
                        type="text"
                        aria-label={`یادداشت ارسال دستی اعلان ${n.id}`}
                       value={manualNotes[n.id] || ''}
                        onChange={(e) => setManualNotes((p) => ({ ...p, [n.id]: e.target.value }))}
                        placeholder="یادداشت ارسال دستی"
                        className="flex-1 min-w-[160px] bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyKey === `man_${n.id}` || !canDo('orders.notifications', 'EDIT')}
                        onClick={() =>
                          void runAction(
                            `man_${n.id}`,
                            `/api/v1/admin/notifications/${encodeURIComponent(n.id)}/manual-confirm`,
                            {
                              channel: manualChannels[n.id] || 'WHATSAPP',
                              note: manualNotes[n.id] || 'ارسال دستی انجام شد',
                            },
                            'ارسال دستی پیام با موفقیت تایید و ثبت شد.'
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
                      >
                        تایید ارسال دستی
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REFUNDS WORKFLOW */}
      {subTab === 'refunds' && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black">ثبت پرونده جدید عودت وجه کامل (توسط مدیر)</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                در فاز فروش اول، بازپرداخت فقط به صورت کامل (کل مبلغ سفارش) مجاز است.
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select
                aria-label="سفارش مربوط به عودت وجه"
                       value={newRefundOrder}
                onChange={(e) => setNewRefundOrder(e.target.value)}
                className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono"
              >
                <option value="">انتخاب سفارش پرداخت‌شده...</option>
                {orders
                  .filter((o) => ['PAID', 'FULFILLING', 'SHIPPED', 'DELIVERED'].includes(o.status))
                  .map((o) => (
                    <option key={o.id} value={o.orderNumber}>
                      {o.orderNumber} ({Number(o.totalAmount).toLocaleString('fa-IR')} تومان)
                    </option>
                  ))}
              </select>
              <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs font-mono flex items-center text-[var(--text-muted)]">
                {(() => {
                  const sel = orders.find((o) => o.orderNumber === newRefundOrder);
                  return sel
                    ? `مبلغ کامل: ${Number(sel.totalAmount).toLocaleString('fa-IR')} تومان`
                    : 'مبلغ: کل سفارش';
                })()}
              </div>
              <input
                type="text"
                aria-label="دلیل درخواست عودت وجه"
                       value={newRefundReason}
                onChange={(e) => setNewRefundReason(e.target.value)}
                placeholder="دلیل عودت وجه"
                className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={busyKey === 'new-refund' || !newRefundOrder || !canDo('orders.payments_refunds', 'EDIT')}
                onClick={async () => {
                  const sel = orders.find((o) => o.orderNumber === newRefundOrder);
                  const ok = await runAction(
                    'new-refund',
                    '/api/v1/admin/refund-requests',
                    {
                      orderId: newRefundOrder,
                      ...(sel ? { amount: Number(sel.totalAmount) } : {}),
                      reason: newRefundReason,
                    },
                    'درخواست بازپرداخت کامل در سیستم ثبت شد.'
                  );
                  if (ok) {
                    setNewRefundReason('');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
              >
                ایجاد پرونده بازپرداخت کامل
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {refunds.length === 0 ? (
              <div className="p-8 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl text-center text-xs text-[var(--text-muted)]">
                پرونده بازپرداختی ثبت نشده است.
              </div>
            ) : (
              refunds.map((rf) => {
                const inp = refundActionInputs[rf.id] || {};
                const patchInp = (patch: Partial<typeof inp>) =>
                  setRefundActionInputs((p) => ({ ...p, [rf.id]: { ...p[rf.id], ...patch } }));
                return (
                  <div
                    key={rf.id}
                    className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black">{rf.orderNumber}</span>
                        <span className="px-2 py-0.5 rounded bg-[var(--badge-bg)] text-[var(--accent-primary)] font-mono font-bold">
                          {rf.status}
                        </span>
                      </div>
                      <span className="font-bold tabular-nums">
                        {rf.requestedAmount.toLocaleString('fa-IR')} تومان
                      </span>
                    </div>

                    <div className="text-[var(--text-muted)]">
                      دلیل: {rf.reason} {rf.cardOrIbanMasked ? `| کارت/شبا: ${rf.cardOrIbanMasked}` : ''}
                    </div>
                    {rf.paymentReference && (
                      <div className="font-mono text-[11px]">
                        مرجع بانکی عودت: {rf.paymentReference} | مدرک: {rf.evidence || '—'}
                      </div>
                    )}

                    {rf.status === 'REQUESTED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label={`توضیح بررسی مدیر برای درخواست بازپرداخت ${rf.id}`}
                          value={inp.note || ''}
                          onChange={(e) => patchInp({ note: e.target.value })}
                          placeholder="توضیح بررسی مدیر (الزامی)"
                          className="flex-1 min-w-[200px] bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!canDo('orders.payments_refunds', 'APPROVE')}
                          onClick={() =>
                            void runAction(
                              `rf_app_${rf.id}`,
                              `/api/v1/admin/refund-requests/${encodeURIComponent(rf.id)}/review`,
                              { decision: 'APPROVE', note: inp.note },
                              'درخواست بازپرداخت تایید شد و آماده اجراست.'
                            )
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          تایید (APPROVE)
                        </button>
                        <button
                          type="button"
                          disabled={!canDo('orders.payments_refunds', 'APPROVE')}
                          onClick={() =>
                            void runAction(
                              `rf_rej_${rf.id}`,
                              `/api/v1/admin/refund-requests/${encodeURIComponent(rf.id)}/review`,
                              { decision: 'REJECT', note: inp.note },
                              'درخواست بازپرداخت رد شد.'
                            )
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>رد (REJECT)</span>
                        </button>
                      </div>
                    )}

                    {rf.status === 'APPROVED' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          aria-label="شماره مرجع واریز عودت بانکی"
                       value={inp.paymentRef || ''}
                          onChange={(e) => patchInp({ paymentRef: e.target.value })}
                          placeholder="شماره مرجع واریز عودت بانکی (الزامی)"
                          className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-1.5 text-xs font-mono"
                        />
                        <input
                          type="text"
                          aria-label="مدرک انتقال وجه عودی"
                       value={inp.evidence || ''}
                          onChange={(e) => patchInp({ evidence: e.target.value })}
                          placeholder="مدرک / توضیح انتقال پایا یا کارت‌به‌کارت"
                          className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!canDo('orders.payments_refunds', 'APPROVE')}
                          onClick={() =>
                            void runAction(
                              `rf_exec_${rf.id}`,
                              `/api/v1/admin/refund-requests/${encodeURIComponent(rf.id)}/execute`,
                              {
                                paymentReference: inp.paymentRef,
                                evidence: inp.evidence,
                                manualRefundConfirmed: true,
                              },
                              'بازپرداخت اجرا و دفتر کل مالی و موجودی به‌روزرسانی شد.'
                            )
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer disabled:opacity-50"
                        >
                          اجرای عودت وجه (EXECUTE)
                        </button>
                      </div>
                    )}

                    {rf.status === 'EXECUTED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label={`توضیح تسویه نهایی برای درخواست بازپرداخت ${rf.id}`}
                          value={inp.note || ''}
                          onChange={(e) => patchInp({ note: e.target.value })}
                          placeholder="تاییدیه نهایی تسویه از صورت‌حساب بانکی (الزامی)"
                          className="flex-1 min-w-[220px] bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!canDo('orders.payments_refunds', 'APPROVE')}
                          onClick={() =>
                            void runAction(
                              `rf_ver_${rf.id}`,
                              `/api/v1/admin/refund-requests/${encodeURIComponent(rf.id)}/verify`,
                              { note: inp.note },
                              'پرونده عودت وجه به عنوان VERIFIED نهایی شد.'
                            )
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          تایید نهایی بانکی (VERIFY)
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SHIPPING ORIGINS AND SHIPMENT MANAGEMENT */}
      {subTab === 'shipping' && (
        <div className="space-y-5">
          {canDo('orders.operations', 'VIEW') && <ShippingOriginsManager />}
          {canDo('orders.operations', 'VIEW') && <ShippingShipmentsManager />}
        </div>
      )}

      {/* CUSTOMER WALLET & COUPON MANAGEMENT */}
      {subTab === 'customer_commerce' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-[var(--text-secondary)]">
            شارژ عمومی کیف پول فعال نیست. این بخش فقط برای مشاهده سوابق و ثبت اعتبار جبرانی/اصلاحیِ مجاز با ثبت نام اپراتور و دلیل است؛ از کیف پول برای دریافت پول یا فروش اعتبار استفاده نکنید.
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2 font-black text-sm">
                <Wallet className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3>جست‌وجو و اصلاح کیف پول مشتری</h3>
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void loadAdminWallet();
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  value={walletLookupPhone}
                  onChange={(event) => setWalletLookupPhone(event.target.value)}
                  inputMode="tel"
                  dir="ltr"
                  placeholder="09xxxxxxxxx"
                  aria-label="شماره موبایل مشتری"
                  className="flex-1 min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busyKey === "wallet-lookup"}
                  className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] px-4 py-2 text-xs font-bold disabled:opacity-50"
                >
                  {busyKey === "wallet-lookup" ? "در حال جست‌وجو..." : "مشاهده کیف پول"}
                </button>
              </form>

              {adminWallet && (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">موجودی قابل استفاده</div>
                      <div className="text-lg font-black tabular-nums">{Number(adminWallet.availableBalance || 0).toLocaleString("fa-IR")} تومان</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">اعتبار رزروشده</div>
                      <div className="text-lg font-black tabular-nums">{Number(adminWallet.reservedBalance || 0).toLocaleString("fa-IR")} تومان</div>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-auto">
                    {adminWallet.history?.length ? adminWallet.history.map((entry: any) => (
                      <div key={entry.id} className="flex justify-between gap-3 border-t border-[var(--border-color)] pt-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-bold">{entry.description}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{entry.actor} · {new Date(entry.createdAt).toLocaleString("fa-IR")}</div>
                        </div>
                        <div className="font-bold whitespace-nowrap tabular-nums">
                          {entry.type === "CREDIT" || entry.type === "RELEASE" ? "+" : entry.type === "DEBIT" || entry.type === "RESERVE" ? "−" : ""}
                          {Number(entry.amount).toLocaleString("fa-IR")} تومان
                        </div>
                      </div>
                    )) : <div className="text-xs text-[var(--text-muted)]">تراکنشی ثبت نشده است.</div>}
                  </div>
                </div>
              )}

              <div className="border-t border-[var(--border-color)] pt-3 space-y-2">
                <div className="text-xs font-black">ثبت اصلاح/اعتبار مجاز</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="جهت تغییر اعتبار کیف پول"
                       value={walletAdjustment.direction}
                    onChange={(event) => setWalletAdjustment((prev) => ({ ...prev, direction: event.target.value as "CREDIT" | "DEBIT" }))}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  >
                    <option value="CREDIT">افزایش اعتبار (با دلیل)</option>
                    <option value="DEBIT">کاهش اعتبار (با دلیل)</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    aria-label="مبلغ تغییر اعتبار کیف پول به تومان"
                       value={walletAdjustment.amount}
                    onChange={(event) => setWalletAdjustment((prev) => ({ ...prev, amount: event.target.value }))}
                    placeholder="مبلغ به تومان"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                </div>
                <textarea
                  aria-label="دلیل قابل حسابرسی تغییر اعتبار کیف پول"
                       value={walletAdjustment.reason}
                  onChange={(event) => setWalletAdjustment((prev) => ({ ...prev, reason: event.target.value }))}
                  placeholder="دلیل قابل حسابرسی (مثلاً جبران خطای سفارش)"
                  rows={2}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={busyKey === "wallet-adjustment" || !canDo("orders.payments_refunds", "APPROVE")}
                  onClick={() => void handleCustomerWalletAdjustment()}
                  className="rounded-xl bg-[var(--accent-primary)] text-white px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  ثبت تراکنش اصلاحی
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2 font-black text-sm">
                <Tag className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3>ساخت کد تخفیف</h3>
              </div>
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!couponForm.code.trim() || !couponForm.title.trim()) {
                    setFeedback({ ok: false, text: "کد و عنوان تخفیف الزامی است." });
                    return;
                  }
                  const ok = await runAction(
                    editingCouponId ? "update-coupon" : "create-coupon",
                    editingCouponId
                      ? `/api/v1/admin/customer-commerce/coupons/${encodeURIComponent(editingCouponId)}`
                      : "/api/v1/admin/customer-commerce/coupons",
                    {
                      ...couponForm,
                      discountValue: Number(couponForm.discountValue || 0),
                      minimumSubtotal: Number(couponForm.minimumSubtotal || 0),
                      maxDiscountAmount: couponForm.maxDiscountAmount ? Number(couponForm.maxDiscountAmount) : null,
                      totalUsageLimit: couponForm.totalUsageLimit ? Number(couponForm.totalUsageLimit) : null,
                      perCustomerLimit: couponForm.perCustomerLimit ? Number(couponForm.perCustomerLimit) : null,
                      startsAt: couponForm.startsAt || null,
                      endsAt: couponForm.endsAt || null,
                      includedProducts: couponForm.includedProductsCsv.split(",").map((value) => value.trim()).filter(Boolean),
                      excludedProducts: couponForm.excludedProductsCsv.split(",").map((value) => value.trim()).filter(Boolean),
                      includedCategories: couponForm.includedCategoriesCsv.split(",").map((value) => value.trim()).filter(Boolean),
                      excludedCategories: couponForm.excludedCategoriesCsv.split(",").map((value) => value.trim()).filter(Boolean),
                    },
                    editingCouponId ? "کد تخفیف ویرایش شد." : "کد تخفیف ساخته شد.",
                    editingCouponId ? "PATCH" : "POST"
                  );
                  if (ok) {
                    setEditingCouponId(null);
                    setCouponForm({
                      code: "", title: "", discountType: "PERCENTAGE", discountValue: "10",
                      minimumSubtotal: "0", maxDiscountAmount: "", totalUsageLimit: "",
                      perCustomerLimit: "", startsAt: "", endsAt: "",
                      includedProductsCsv: "", excludedProductsCsv: "",
                      includedCategoriesCsv: "", excludedCategoriesCsv: "",
                      firstOrderOnly: false,
                    });
                  }
                }}
                className="space-y-2"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    aria-label="کد تخفیف"
                       value={couponForm.code}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, code: event.target.value.toUpperCase() }))}
                    placeholder="CODE"
                    dir="ltr"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                  <input
                    aria-label="عنوان کمپین تخفیف"
                       value={couponForm.title}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, title: event.target.value }))}
                    placeholder="عنوان کمپین"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="نوع تخفیف کمپین"
                       value={couponForm.discountType}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, discountType: event.target.value as any }))}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  >
                    <option value="PERCENTAGE">درصدی</option>
                    <option value="FIXED">مبلغ ثابت</option>
                    <option value="FREE_SHIPPING">ارسال رایگان</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    aria-label="مقدار تخفیف"
                       value={couponForm.discountValue}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, discountValue: event.target.value }))}
                    disabled={couponForm.discountType === "FREE_SHIPPING"}
                    placeholder="مقدار تخفیف"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="0"
                    aria-label="حداقل مبلغ سبد برای کد تخفیف"
                       value={couponForm.minimumSubtotal}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, minimumSubtotal: event.target.value }))}
                    placeholder="حداقل سبد (تومان)"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min="0"
                    aria-label="سقف مبلغ تخفیف"
                       value={couponForm.maxDiscountAmount}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, maxDiscountAmount: event.target.value }))}
                    placeholder="سقف تخفیف (اختیاری)"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    aria-label="سقف کل استفاده از کد تخفیف"
                       value={couponForm.totalUsageLimit}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, totalUsageLimit: event.target.value }))}
                    placeholder="سقف کل استفاده (اختیاری)"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min="1"
                    aria-label="سقف استفاده هر مشتری از کد تخفیف"
                       value={couponForm.perCustomerLimit}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, perCustomerLimit: event.target.value }))}
                    placeholder="سقف استفاده هر مشتری"
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-2 rounded-xl border border-[var(--border-color)] p-3">
                  <div className="text-[11px] font-bold text-[var(--text-secondary)]">زمان‌بندی کمپین (اختیاری)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="space-y-1 text-[10px] text-[var(--text-muted)]">
                      <span>شروع</span>
                      <input
                        type="datetime-local"
                        aria-label="زمان شروع اعتبار کد تخفیف"
                       value={couponForm.startsAt}
                        onChange={(event) => setCouponForm((prev) => ({ ...prev, startsAt: event.target.value }))}
                        className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-[var(--text-muted)]">
                      <span>پایان</span>
                      <input
                        type="datetime-local"
                        aria-label="زمان پایان اعتبار کد تخفیف"
                       value={couponForm.endsAt}
                        onChange={(event) => setCouponForm((prev) => ({ ...prev, endsAt: event.target.value }))}
                        className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                      />
                    </label>
                  </div>
                  <div className="text-[11px] font-bold text-[var(--text-secondary)] pt-1">محدوده کالا و دسته (اختیاری؛ شناسه‌ها با ویرگول جدا شوند)</div>
                  <input
                    aria-label="شناسه کالاهای مجاز در کد تخفیف"
                       value={couponForm.includedProductsCsv}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, includedProductsCsv: event.target.value }))}
                    placeholder="فقط این شناسه کالاها: product-id-1, product-id-2"
                    dir="ltr"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                  <input
                    aria-label="شناسه کالاهای مستثنا از کد تخفیف"
                       value={couponForm.excludedProductsCsv}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, excludedProductsCsv: event.target.value }))}
                    placeholder="استثنای کالاها: product-id-3, product-id-4"
                    dir="ltr"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                  <input
                    aria-label="دسته‌های مجاز برای کد تخفیف"
                       value={couponForm.includedCategoriesCsv}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, includedCategoriesCsv: event.target.value }))}
                    placeholder="فقط دسته‌های مجاز: category-id-1, category-id-2"
                    dir="ltr"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                  <input
                    aria-label="دسته‌های مستثنا از کد تخفیف"
                       value={couponForm.excludedCategoriesCsv}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, excludedCategoriesCsv: event.target.value }))}
                    placeholder="استثنای دسته‌ها: category-id-3, category-id-4"
                    dir="ltr"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={couponForm.firstOrderOnly}
                    onChange={(event) => setCouponForm((prev) => ({ ...prev, firstOrderOnly: event.target.checked }))}
                  />
                  فقط سفارش اول مشتری
                </label>
                <button
                  type="submit"
                  disabled={busyKey === "create-coupon" || !canDo("catalog.manage", "EDIT")}
                  className="rounded-xl bg-[var(--accent-primary)] text-white px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {editingCouponId ? "ذخیره تغییرات کد تخفیف" : "ساخت کد تخفیف"}
                </button>
                {editingCouponId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCouponId(null);
                      setCouponForm({
                        code: "", title: "", discountType: "PERCENTAGE", discountValue: "10",
                        minimumSubtotal: "0", maxDiscountAmount: "", totalUsageLimit: "",
                        perCustomerLimit: "", startsAt: "", endsAt: "",
                        includedProductsCsv: "", excludedProductsCsv: "",
                        includedCategoriesCsv: "", excludedCategoriesCsv: "",
                        firstOrderOnly: false,
                      });
                    }}
                    className="mr-2 rounded-xl border border-[var(--border-color)] px-4 py-2.5 text-xs font-bold"
                  >
                    لغو ویرایش
                  </button>
                )}
              </form>

              <div className="border-t border-[var(--border-color)] pt-3 space-y-2">
                <div className="text-xs font-black">کدهای ثبت‌شده ({customerCoupons.length})</div>
                {customerCoupons.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)]">هنوز کدی ثبت نشده است.</div>
                ) : customerCoupons.map((coupon) => (
                  <div key={coupon.id} className="rounded-xl border border-[var(--border-color)] p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-black text-xs">{coupon.code} — {coupon.title}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {coupon.discountType === "PERCENTAGE" ? `${coupon.discountValue}٪` : coupon.discountType === "FIXED" ? `${Number(coupon.discountValue).toLocaleString("fa-IR")} تومان` : "ارسال رایگان"}
                        {" · "}
                        استفاده: {coupon.usageCount}{coupon.totalUsageLimit ? ` / ${coupon.totalUsageLimit}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canDo("catalog.manage", "EDIT")}
                      onClick={() => {
                        const toLocalInput = (value: string | null) => {
                          if (!value) return "";
                          const date = new Date(value);
                          if (Number.isNaN(date.getTime())) return "";
                          return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                        };
                        setEditingCouponId(coupon.id);
                        setCouponForm({
                          code: coupon.code || "",
                          title: coupon.title || "",
                          discountType: coupon.discountType,
                          discountValue: String(coupon.discountValue ?? 0),
                          minimumSubtotal: String(coupon.minimumSubtotal ?? 0),
                          maxDiscountAmount: coupon.maxDiscountAmount == null ? "" : String(coupon.maxDiscountAmount),
                          totalUsageLimit: coupon.totalUsageLimit == null ? "" : String(coupon.totalUsageLimit),
                          perCustomerLimit: coupon.perCustomerLimit == null ? "" : String(coupon.perCustomerLimit),
                          startsAt: toLocalInput(coupon.startsAt),
                          endsAt: toLocalInput(coupon.endsAt),
                          includedProductsCsv: (coupon.includedProducts || []).join(", "),
                          excludedProductsCsv: (coupon.excludedProducts || []).join(", "),
                          includedCategoriesCsv: (coupon.includedCategories || []).join(", "),
                          excludedCategoriesCsv: (coupon.excludedCategories || []).join(", "),
                          firstOrderOnly: coupon.firstOrderOnly === true,
                        });
                        setFeedback({ ok: true, text: `ویرایش کد ${coupon.code} در فرم بالا آماده شد.` });
                      }}
                      className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-[11px] font-bold"
                    >
                      ویرایش
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `coupon-${coupon.id}` || !canDo("catalog.manage", "EDIT")}
                      onClick={() => void handleCouponStatus(coupon)}
                      className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-[11px] font-bold disabled:opacity-50"
                    >
                      {coupon.enabled ? "غیرفعال‌کردن" : "فعال‌کردن"}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {subTab === 'audit' && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs text-right">
            <thead className="text-[var(--text-muted)] border-b border-[var(--border-color)]">
              <tr>
                <th className="p-2.5">زمان</th>
                <th className="p-2.5">عملیات</th>
                <th className="p-2.5">حالت</th>
                <th className="p-2.5">هدف</th>
                <th className="p-2.5">عامل (نقش)</th>
                <th className="p-2.5">دلیل / شرح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {recentOps.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--text-muted)]">
                    هنوز رویدادی ثبت نشده است.
                  </td>
                </tr>
              ) : (
                recentOps.map((op) => (
                  <tr key={op.id}>
                    <td className="p-2.5 font-mono text-[11px]">{new Date(op.createdAt).toLocaleString('fa-IR')}</td>
                    <td className="p-2.5 font-mono font-bold">{op.operationType}</td>
                    <td className="p-2.5 font-mono">{op.mode}</td>
                    <td className="p-2.5 font-mono">{op.targetId}</td>
                    <td className="p-2.5">
                      <span className="font-mono">{op.actor}</span>{' '}
                      <span className="text-[10px] text-[var(--text-muted)]">({op.actorRole})</span>
                    </td>
                    <td className="p-2.5">{op.reason || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </div>
  );
};
