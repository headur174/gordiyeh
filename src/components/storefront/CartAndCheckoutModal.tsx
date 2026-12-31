import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  ShoppingCart,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Truck,
  CreditCard,
  ShieldCheck,
  MapPin,
} from 'lucide-react';
import { CanonicalProduct, Currency, Order } from '../../types';
import { formatCurrency } from '../../utils';
import {
  CustomerAddress,
  DEFAULT_STORE_FEATURE_SETTINGS,
  StoreFeatureSettings,
  containsProfanityOrAbuse,
  isValidEmail,
  isValidIranianNationalId,
  isValidIranianPhoneStrict,
  isValidIranianPostalCode,
  normalizeDigits,
  normalizeIranianPhoneStrict,
} from '../../utils/iranianValidators';
import {
  fetchStoreFeatureSettings,
  getCustomerAuthHeaders,
  getCachedCustomerAccount,
  getSavedSupportPhone,
  identifyCustomerAccount,
  setGuestPhoneToken,
  setSavedSupportPhone,
  toPersianDigits,
  updateCustomerProfile,
} from '../../utils/supportChatStore';
import { SiteConfig, INITIAL_SITE_CONFIG, pickSiteText } from '../../utils/cmsStore';
import { SiteTextBlocksRenderer } from './SiteTextBlocksRenderer';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

export interface CartItem {
  product: CanonicalProduct;
  quantity: number;
  selectedColor?: string;
  unitPrice: number;
}

interface CartAndCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  currency: Currency;
  onUpdateQuantity: (productId: string, delta: number, selectedColor?: string) => void;
  onRemoveItem: (productId: string, selectedColor?: string) => void;
  onClearCart: () => void;
  selectedProvince?: string;
  selectedCity?: string;
  onOrderCompleted: (order: Order) => void;
  siteConfig?: SiteConfig;
}

export type CheckoutStep = 'cart' | 'address' | 'payment' | 'receipt';
type CheckoutAddressErrorField =
  | 'customerName' | 'customerPhone' | 'email' | 'nationalId'
  | 'address' | 'postalCode' | 'destinationProvince' | 'destinationCity'
  | 'shippingOptions' | 'shippingQuote' | null;

type CheckoutTapinOptions = {
  provinces: Array<{ code: number; title: string; cities: Array<{ code: number; title: string }> }>;
  groups: Array<{
    originId: string;
    originLabel: string;
    supplierName: string;
    packageWeightGrams: number | null;
    packageWeightConfigured: boolean;
    items: Array<{
      productId: string;
      title: string;
      quantity: number;
      weightGrams: number;
      dimensionsCm: { length: number; width: number; height: number };
    }>;
    boxes: Array<{ pk: number; title: string; length: number; width: number; height: number }>;
  }>;
};

type CheckoutShippingChoice = {
  boxId: string;
  packetType: string;
  orderType: string;
  contentType: string;
  hasInsurance: string;
};

type CheckoutTapinQuote = {
  shippingQuoteIds: string[];
  quotes: Array<{
    quoteId: string;
    originId: string;
    originLabel: string;
    serviceName: string;
    amount: number;
    currency: "IRT";
    expiresAt: string;
    totalWeightGrams: number;
  }>;
  totalShippingCost: number;
  currency: "IRT";
  expiresAt: string;
  appliedToOrder: false;
};

export const CartAndCheckoutModal: React.FC<CartAndCheckoutModalProps> = ({
  isOpen,
  onClose,
  cart,
  currency,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  selectedProvince = 'تهران',
  selectedCity = 'تهران',
  onOrderCompleted,
  siteConfig,
}) => {
  const ck = siteConfig?.checkoutTexts;
  const defCk = INITIAL_SITE_CONFIG.checkoutTexts!;
  const cartStepTitle = pickSiteText(ck?.cartStepTitle, defCk.cartStepTitle) || 'سبد خرید';
  const addressStepTitle = pickSiteText(ck?.addressStepTitle, defCk.addressStepTitle) || 'اطلاعات ارسال';
  const paymentStepTitle = pickSiteText(ck?.paymentStepTitle, defCk.paymentStepTitle) || 'پرداخت شاپرک';
  const receiptStepTitle = pickSiteText(ck?.receiptStepTitle, defCk.receiptStepTitle) || 'رسید سفارش و کد پیگیری';
  const emptyCartTitle = pickSiteText(ck?.emptyCartTitle, defCk.emptyCartTitle);
  const emptyCartSubtitle = pickSiteText(ck?.emptyCartSubtitle, defCk.emptyCartSubtitle);
  const emptyCartCta = pickSiteText(ck?.emptyCartCta, defCk.emptyCartCta) || 'دیدن همه‌ی محصول‌ها';
  const clearCartLabel = pickSiteText(ck?.clearCartLabel, defCk.clearCartLabel) || 'خالی کردن سبد';

  const [step, setStep] = useState<CheckoutStep>('cart');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState("");
  const [couponError, setCouponError] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletAmount, setWalletAmount] = useState(0);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [featureSettings, setFeatureSettings] = useState<StoreFeatureSettings>(
    DEFAULT_STORE_FEATURE_SETTINGS
  );
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');

  // Customer & Address Info
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [email, setEmail] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [province, setProvince] = useState(selectedProvince);
  const [city, setCity] = useState(selectedCity);
  const [address, setAddress] = useState('');
  const [plaque, setPlaque] = useState('');
  const [unit, setUnit] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [needInvoice, setNeedInvoice] = useState(false);
  const [checkoutTapinOptions, setCheckoutTapinOptions] = useState<CheckoutTapinOptions | null>(null);
  const [checkoutTapinOptionsLoading, setCheckoutTapinOptionsLoading] = useState(false);
  const [checkoutTapinOptionsError, setCheckoutTapinOptionsError] = useState("");
  const [checkoutDestinationProvinceCode, setCheckoutDestinationProvinceCode] = useState("");
  const [checkoutDestinationCityCode, setCheckoutDestinationCityCode] = useState("");
  const [checkoutShippingChoices, setCheckoutShippingChoices] = useState<Record<string, CheckoutShippingChoice>>({});
  const [checkoutShippingQuote, setCheckoutShippingQuote] = useState<CheckoutTapinQuote | null>(null);
  const [checkoutShippingQuoteSignature, setCheckoutShippingQuoteSignature] = useState("");
  const [checkoutShippingQuoteLoading, setCheckoutShippingQuoteLoading] = useState(false);

  // Payment choice: Standard Online Gateway only
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressErrorField, setAddressErrorField] = useState<CheckoutAddressErrorField>(null);
  const clearAddressFieldError = (field: CheckoutAddressErrorField) => {
    if (addressErrorField === field) {
      setAddressError(null);
      setAddressErrorField(null);
    }
  };
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [isSandboxReceipt, setIsSandboxReceipt] = useState(false);
  const [gatewayRedirectUrl, setGatewayRedirectUrl] = useState<string | null>(null);
  const [gatewayNoticeMsg, setGatewayNoticeMsg] = useState<string | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);

  const checkoutPayloadSignature = React.useMemo(() => {
    const itemSig = cart
      .map((i) => `${i.product.id}:${i.quantity}:${i.unitPrice}`)
      .sort()
      .join('|');
    const cleanPhoneSig = normalizeIranianPhoneStrict(customerPhone) || customerPhone.trim();
    return JSON.stringify({ itemSig, discountAmount, appliedCouponCode, walletAmount, phone: cleanPhoneSig, name: customerName.trim(), province, city, provinceCode: checkoutDestinationProvinceCode, cityCode: checkoutDestinationCityCode, address: address.trim(), postalCode: normalizeDigits(postalCode).replace(/[\s\-]/g, ''), plaque: plaque.trim(), unit: unit.trim(), shippingChoices: checkoutShippingChoices, shippingQuoteIds: checkoutShippingQuote?.shippingQuoteIds || [] });
  }, [cart, discountAmount, appliedCouponCode, walletAmount, customerPhone, customerName, province, city, checkoutDestinationProvinceCode, checkoutDestinationCityCode, address, postalCode, plaque, unit, checkoutShippingChoices, checkoutShippingQuote?.shippingQuoteIds]);

  const [checkoutIdemKey, setCheckoutIdemKey] = useState<string>(() => {
    const freshKey = () => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    try {
      const raw = sessionStorage.getItem('gordiyeh_checkout_idem_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.key === 'string' && parsed.key.length >= 8) {
          return parsed.key;
        }
      }
    } catch {}
    return freshKey();
  });

  const rotateCheckoutIdemKey = (sigOverride?: string) => {
    const next = `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    setCheckoutIdemKey(next);
    try {
      sessionStorage.setItem(
        'gordiyeh_checkout_idem_v2',
        JSON.stringify({ key: next, sig: sigOverride ?? checkoutPayloadSignature })
      );
    } catch {}
    return next;
  };

  useEffect(() => {
    if (!isOpen || step !== "payment" || !customerPhone) return;
    let cancelled = false;
    const loadWallet = async () => {
      setWalletLoading(true);
      setWalletError(null);
      try {
        const response = await fetch("/api/v1/customer/commerce/wallet", {
          headers: getCustomerAuthHeaders({}, customerPhone),
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (response.ok && data?.wallet) {
          const balance = Math.max(0, Number(data.wallet.availableBalance || 0));
          setWalletBalance(balance);
          setWalletError(null);
        } else if (response.status === 401) {
          setWalletBalance(0);
          setWalletAmount(0);
          setWalletError("برای استفاده از کیف پول، ابتدا با کد یک‌بارمصرف وارد حساب شوید.");
        } else {
          setWalletError(data?.error || "دریافت موجودی کیف پول با خطا مواجه شد.");
        }
      } catch {
        if (!cancelled) setWalletError("ارتباط با کیف پول برقرار نشد.");
      } finally {
        if (!cancelled) setWalletLoading(false);
      }
    };
    void loadWallet();
    return () => { cancelled = true; };
  }, [isOpen, step, customerPhone]);

  const handleApplyCoupon = async () => {
    const code = couponCode.trim();
    if (!code) {
      setCouponError("کد تخفیف را وارد کنید.");
      return;
    }
    const cleanPhone = normalizeIranianPhoneStrict(customerPhone) || customerPhone;
    try {
      setCouponError(null);
      const response = await fetch("/api/v1/customer/commerce/coupon/quote", {
        method: "POST",
        headers: getCustomerAuthHeaders({ "Content-Type": "application/json" }, cleanPhone),
        body: JSON.stringify({
          code,
          items: cart.map((item) => ({ id: item.product.id, quantity: item.quantity })),
          shippingQuoteIds: checkoutShippingQuote?.shippingQuoteIds || [],
          customer: {
            fullName: customerName.trim(),
            phone: cleanPhone,
            address: address.trim(),
            postalCode: normalizeDigits(postalCode).replace(/[\s\-]/g, ''),
            provinceCode: Number(checkoutDestinationProvinceCode),
            cityCode: Number(checkoutDestinationCityCode),
            plaque: plaque.trim() || undefined,
            unit: unit.trim() || undefined,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.quote?.valid) {
        setAppliedCouponCode("");
        setDiscountAmount(0);
        setCouponError(data?.error || data?.quote?.message || "این کد تخفیف قابل استفاده نیست.");
        return;
      }
      setAppliedCouponCode(String(data.quote.code || code).toUpperCase());
      setDiscountAmount(Math.max(0, Number(data.quote.discountAmount || 0)));
      setCouponError(null);
    } catch {
      setAppliedCouponCode("");
      setDiscountAmount(0);
      setCouponError("بررسی کد تخفیف با خطا مواجه شد.");
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    try {
      const raw = sessionStorage.getItem('gordiyeh_checkout_idem_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.key === 'string' && parsed.key.length >= 8) {
          if (parsed.sig && parsed.sig !== checkoutPayloadSignature) {
            rotateCheckoutIdemKey(checkoutPayloadSignature);
            return;
          }
          if (!parsed.sig) {
            sessionStorage.setItem(
              'gordiyeh_checkout_idem_v2',
              JSON.stringify({ key: parsed.key, sig: checkoutPayloadSignature })
            );
          }
          return;
        }
      }
      sessionStorage.setItem(
        'gordiyeh_checkout_idem_v2',
        JSON.stringify({ key: checkoutIdemKey, sig: checkoutPayloadSignature })
      );
    } catch {}
  }, [isOpen, checkoutPayloadSignature, checkoutIdemKey]);

  const applySavedAddress = (addr: CustomerAddress) => {
    setSelectedAddressId(addr.id);
    if (addr.recipientName) setCustomerName(addr.recipientName);
    if (addr.recipientPhone) setCustomerPhone(addr.recipientPhone);
    if (addr.province) setProvince(addr.province);
    if (addr.city) setCity(addr.city);
    if (addr.addressLine) setAddress(addr.addressLine);
    setPlaque(addr.plaque || '');
    setUnit(addr.unit || '');
    setPostalCode(addr.postalCode || '');
    setCheckoutDestinationProvinceCode('');
    setCheckoutDestinationCityCode('');
    setCheckoutShippingQuote(null);
    setCheckoutShippingQuoteSignature('');
    setAddressError(null);
    setAddressErrorField(null);
  };

  const checkoutCartSelectionKey = cart
    .map((item) => `${item.product.id}:${item.quantity}`)
    .sort()
    .join('|');

  useEffect(() => {
    if (!isOpen || step !== 'address') return;
    let active = true;
    setCheckoutTapinOptionsLoading(true);
    setCheckoutTapinOptionsError('');
    setCheckoutShippingQuote(null);
    setCheckoutShippingQuoteSignature('');
    fetch('/api/v1/shipping/tapin/checkout-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
      }),
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.error || 'دریافت گزینه‌های ارسال تاپین ناموفق بود.');
        }
        return payload as CheckoutTapinOptions;
      })
      .then((payload) => {
        if (!active) return;
        setCheckoutTapinOptions(payload);
        setCheckoutShippingChoices((current) => Object.fromEntries(
          payload.groups.map((group) => [
            group.originId,
            current[group.originId] || { boxId: '', packetType: '', orderType: '', contentType: '', hasInsurance: '' },
          ])
        ));
      })
      .catch((error: any) => {
        if (!active) return;
        setCheckoutTapinOptions(null);
        setCheckoutTapinOptionsError(error?.message || 'اتصال به سرویس گزینه‌های ارسال برقرار نشد.');
      })
      .finally(() => {
        if (active) setCheckoutTapinOptionsLoading(false);
      });
    return () => { active = false; };
  }, [isOpen, step, checkoutCartSelectionKey]);

  useEffect(() => {
    if (!isOpen) {
      setStep('cart');
      setCreatedOrder(null);
      setAddressError(null);
      setAddressErrorField(null);
      setCheckoutError(null);
      setIsSubmittingOrder(false);
      setIsSandboxReceipt(false);
      setGatewayRedirectUrl(null);
      setCheckoutTapinOptions(null);
      setCheckoutTapinOptionsError('');
      setCheckoutDestinationProvinceCode('');
      setCheckoutDestinationCityCode('');
      setCheckoutShippingChoices({});
      setCheckoutShippingQuote(null);
      setCheckoutShippingQuoteSignature('');
      setCheckoutShippingQuoteLoading(false);
      return;
    }

    void fetchStoreFeatureSettings().then(setFeatureSettings);

    const savedPhone = getSavedSupportPhone();
    if (savedPhone) {
      const cached = getCachedCustomerAccount(savedPhone);
      if (cached) {
        if (!customerPhone) setCustomerPhone(cached.phone);
        if (!customerName && (cached.fullName || cached.preferredName)) {
          setCustomerName(cached.fullName || cached.preferredName || '');
        }
        if (!email && cached.email) setEmail(cached.email);
        if (!nationalId && cached.nationalId) setNationalId(cached.nationalId);
        if (Array.isArray(cached.addresses) && cached.addresses.length > 0) {
          setSavedAddresses(cached.addresses);
          const def = cached.addresses.find((a) => a.isDefault) || cached.addresses[0];
          if (def && !address) applySavedAddress(def);
        }
      }
      void identifyCustomerAccount(savedPhone).then(({ account }) => {
        if (!account) return;
        if (!customerPhone) setCustomerPhone(account.phone);
        if (!customerName && (account.fullName || account.preferredName)) {
          setCustomerName(account.fullName || account.preferredName || '');
        }
        if (!email && account.email) setEmail(account.email);
        if (!nationalId && account.nationalId) setNationalId(account.nationalId);
        if (Array.isArray(account.addresses) && account.addresses.length > 0) {
          setSavedAddresses(account.addresses);
          const def = account.addresses.find((a) => a.isDefault) || account.addresses[0];
          if (def && !address) applySavedAddress(def);
        }
      });
    }
  }, [isOpen]);

  const checkoutDialogRef = useModalAccessibility<HTMLDivElement>(isOpen, onClose);

  useEffect(() => {
    if (!isOpen || step !== 'address' || !addressErrorField || addressErrorField === 'shippingQuote') return;
    const fieldIds: Partial<Record<Exclude<CheckoutAddressErrorField, null>, string>> = {
      customerName: 'checkout-customer-name',
      customerPhone: 'checkout-customer-phone',
      email: 'checkout-customer-email',
      nationalId: 'checkout-customer-national-id',
      address: 'checkout-delivery-address',
      postalCode: 'checkout-postal-code',
      destinationProvince: 'checkout-destination-province',
      destinationCity: 'checkout-destination-city',
    };
    const target = addressErrorField === 'shippingOptions'
      ? checkoutDialogRef.current?.querySelector<HTMLElement>('select[aria-invalid="true"]')
      : document.getElementById(fieldIds[addressErrorField] || '');
    if (!target) return;
    target.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [isOpen, step, addressErrorField]);

  if (!isOpen) return null;

  // Calculations
  const rawSubtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const totalDiscount =
    discountAmount +
    cart.reduce((sum, item) => {
      const orig = item.product.originalPrice || item.unitPrice;
      return sum + Math.max(0, orig - item.unitPrice) * item.quantity;
    }, 0);

  const checkoutShippingSignature = JSON.stringify({
    cart: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity, unitPrice: item.unitPrice })).sort((a, b) => a.productId.localeCompare(b.productId)),
    customer: {
      fullName: customerName.trim(),
      phone: normalizeIranianPhoneStrict(customerPhone) || customerPhone.trim(),
      email: email.trim().toLowerCase(),
      provinceCode: checkoutDestinationProvinceCode,
      cityCode: checkoutDestinationCityCode,
      address: address.trim(),
      postalCode: normalizeDigits(postalCode).replace(/[\s\-]/g, ''),
      plaque: plaque.trim(),
      unit: unit.trim(),
    },
    choices: checkoutShippingChoices,
  });
  const shippingQuotePending = !checkoutShippingQuote ||
    checkoutShippingQuoteSignature !== checkoutShippingSignature ||
    new Date(checkoutShippingQuote.expiresAt).getTime() <= Date.now();
  const shippingCost = shippingQuotePending ? 0 : Number(checkoutShippingQuote.totalShippingCost);
  const finalPayable = Math.max(0, rawSubtotal - discountAmount + shippingCost);
  const amountDueAfterWallet = Math.max(0, finalPayable - walletAmount);

  const updateCheckoutShippingChoice = (originId: string, key: keyof CheckoutShippingChoice, value: string) => {
    clearAddressFieldError('shippingOptions');
    setCheckoutShippingChoices((current) => ({
      ...current,
      [originId]: {
        ...(current[originId] || { boxId: '', packetType: '', orderType: '', contentType: '', hasInsurance: '' }),
        [key]: value,
      },
    }));
    setCheckoutShippingQuote(null);
    setCheckoutShippingQuoteSignature('');
  };

  const requestCheckoutShippingQuote = async () => {
    if (!checkoutTapinOptions || !checkoutDestinationProvinceCode || !checkoutDestinationCityCode) {
      setAddressErrorField(!checkoutDestinationProvinceCode ? 'destinationProvince' : 'destinationCity');
      setAddressError('گزینه‌های زندهٔ تاپین را دریافت کن و استان/شهر مقصد را انتخاب کن.');
      return;
    }
    const choices = checkoutTapinOptions.groups.map((group) => {
      const current = checkoutShippingChoices[group.originId];
      return {
        originId: group.originId,
        boxId: Number(current?.boxId),
        packetType: Number(current?.packetType),
        orderType: Number(current?.orderType),
        contentType: Number(current?.contentType),
        hasInsurance: current?.hasInsurance === 'true' ? true : current?.hasInsurance === 'false' ? false : null,
      };
    });
    if (choices.some((choice) =>
      !Number.isSafeInteger(choice.boxId) || choice.boxId <= 0 ||
      ![1, 2, 3].includes(choice.packetType) ||
      ![1, 3, 5].includes(choice.orderType) ||
      ![1, 2, 3].includes(choice.contentType) ||
      typeof choice.hasInsurance !== 'boolean'
    )) {
      setAddressErrorField('shippingOptions');
      setAddressError('برای هر مبدأ، بسته، نوع بسته‌بندی، سرویس، محتوای مرسوله و بیمه را صریح انتخاب کن.');
      return;
    }
    if (!isValidIranianPostalCode(normalizeDigits(postalCode).replace(/[\s\-]/g, ''))) {
      setAddressErrorField('postalCode');
      setAddressError('برای استعلام پست تاپین، کدپستی معتبر ۱۰ رقمی الزامی است.');
      return;
    }
    setCheckoutShippingQuoteLoading(true);
    setAddressError(null);
    setAddressErrorField(null);
    setCheckoutError(null);
    setCheckoutShippingQuote(null);
    setCheckoutShippingQuoteSignature('');
    try {
      const response = await fetch('/api/v1/shipping/tapin/checkout-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
          customer: {
            fullName: customerName.trim(),
            phone: normalizeIranianPhoneStrict(customerPhone) || customerPhone.trim(),
            email: email.trim().toLowerCase() || undefined,
            address: address.trim(),
            postalCode: normalizeDigits(postalCode).replace(/[\s\-]/g, ''),
            plaque: plaque.trim() || undefined,
            unit: unit.trim() || undefined,
          },
          destinationProvinceCode: Number(checkoutDestinationProvinceCode),
          destinationCityCode: Number(checkoutDestinationCityCode),
          shippingChoices: choices,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result?.success || !Array.isArray(result.shippingQuoteIds) || !result.shippingQuoteIds.length) {
        throw new Error(result?.error || 'استعلام زنده هزینه ارسال از تاپین ناموفق بود.');
      }
      setCheckoutShippingQuote(result as CheckoutTapinQuote);
      setCheckoutShippingQuoteSignature(checkoutShippingSignature);
      setStep('payment');
    } catch (error: any) {
      setAddressErrorField('shippingQuote');
      setAddressError(error?.message || 'استعلام زنده هزینه ارسال از تاپین ناموفق بود.');
    } finally {
      setCheckoutShippingQuoteLoading(false);
    }
  };

  const handleProceedToPayment = async () => {
    setAddressError(null);
    setAddressErrorField(null);
    if (!customerName.trim() || customerName.trim().length < 2) {
      setAddressErrorField('customerName');
      setAddressError('لطفاً نام و نام خانوادگی تحویل‌گیرنده را بنویسید.');
      return;
    }
    if (containsProfanityOrAbuse(customerName)) {
      setAddressErrorField('customerName');
      setAddressError('نام تحویل‌گیرنده حاوی عبارات نامناسب یا غیرمجاز است.');
      return;
    }
    const cleanPhone = normalizeIranianPhoneStrict(customerPhone);
    if (!isValidIranianPhoneStrict(cleanPhone)) {
      setAddressErrorField('customerPhone');
      setAddressError('لطفاً شماره موبایل معتبر ۱۱ رقمی (مانند ۰۹۱۲۳۴۵۶۷۸۹) وارد کنید.');
      return;
    }
    const cleanEmail = email.trim();
    if (featureSettings.enableEmail && cleanEmail.length > 0 && !isValidEmail(cleanEmail)) {
      setAddressErrorField('email');
      setAddressError('فرمت ایمیل واردشده معتبر نیست (مثال: name@example.com).');
      return;
    }
    const cleanNationalId = normalizeDigits(nationalId).replace(/[\s\-]/g, '');
    if (featureSettings.enableNationalId) {
      if (featureSettings.requireNationalId && !cleanNationalId) {
        setAddressErrorField('nationalId');
        setAddressError('وارد کردن کد ملی ۱۰ رقمی معتبر الزامی است.');
        return;
      }
      if (cleanNationalId.length > 0 && !isValidIranianNationalId(cleanNationalId)) {
        setAddressErrorField('nationalId');
        setAddressError('کد ملی باید ۱۰ رقم و منطبق بر الگوریتم صحت‌سنجی رسمی باشد.');
        return;
      }
    }
    if (!address.trim() || address.trim().length < 5) {
      setAddressErrorField('address');
      setAddressError('لطفاً نشانی کامل تحویل سفارش را بنویسید.');
      return;
    }
    const cleanPostal = normalizeDigits(postalCode).replace(/[\s\-]/g, '');
    if (
      (featureSettings.requirePostalCode || cleanPostal.length > 0) &&
      !isValidIranianPostalCode(cleanPostal)
    ) {
      setAddressErrorField('postalCode');
      setAddressError('کد پستی باید ۱۰ رقم معتبر بدون خط تیره (غیرتکراری و بدون صفر یا ۲ در ابتدا) باشد.');
      return;
    }

    if (!checkoutDestinationProvinceCode || !checkoutDestinationCityCode) {
      setAddressErrorField(!checkoutDestinationProvinceCode ? 'destinationProvince' : 'destinationCity');
      setAddressError('استان و شهر مقصد را از فهرست زندهٔ تاپین انتخاب کن.');
      return;
    }
    await requestCheckoutShippingQuote();
  };

  const handleCompleteOrder = async () => {
    if (isSubmittingOrder) return;
    if (shippingQuotePending) {
      setCheckoutError('نرخ ارسال معتبر نیست یا منقضی شده است؛ لطفاً دوباره استعلام بگیر.');
      setCheckoutShippingQuote(null);
      setCheckoutShippingQuoteSignature('');
      setStep('address');
      return;
    }
    setCheckoutError(null);
    setGatewayNoticeMsg(null);
    setIsSubmittingOrder(true);

    const cleanPhone = normalizeIranianPhoneStrict(customerPhone) || customerPhone || '09120000000';
    const cleanEmail = email.trim().toLowerCase();
    const cleanNationalId = normalizeDigits(nationalId).replace(/[\s\-]/g, '');
    const cleanPostal = normalizeDigits(postalCode).replace(/[\s\-]/g, '');

    const requestItems = cart.map((i) => ({
      id: i.product.id,
      title: i.product.title,
      sku: i.product.sku,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      unitCost: 0,
    }));

    try {
      const orderRes = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: getCustomerAuthHeaders({
          'Content-Type': 'application/json',
          'x-idempotency-key': checkoutIdemKey,
        }, cleanPhone),
        body: JSON.stringify({
          idempotencyKey: checkoutIdemKey,
          items: requestItems,
          customer: {
            fullName: customerName,
            phone: cleanPhone,
            email: cleanEmail || undefined,
            nationalId: cleanNationalId || undefined,
            province,
            city,
            provinceCode: Number(checkoutDestinationProvinceCode),
            cityCode: Number(checkoutDestinationCityCode),
            address,
            plaque: plaque || undefined,
            unit: unit || undefined,
            postalCode: cleanPostal || undefined,
          },
          discountAmount: 0,
          couponCode: appliedCouponCode || undefined,
          walletAmount,
          shippingQuoteIds: checkoutShippingQuote?.shippingQuoteIds || [],
        }),
      });

      const orderResp = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok || !orderResp?.order) {
        if (orderRes.status === 409 && orderResp?.code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH') {
          rotateCheckoutIdemKey(checkoutPayloadSignature);
        }
        if (["SHIPPING_QUOTE_CHANGED", "SHIPPING_QUOTE_EXPIRED", "SHIPPING_QUOTE_ALREADY_USED", "TAPIN_PACKAGING_WEIGHT_CHANGED"].includes(String(orderResp?.code || ""))) {
          setCheckoutShippingQuote(null);
          setCheckoutShippingQuoteSignature('');
          setStep('address');
          setAddressErrorField('shippingQuote');
          setAddressError(orderResp?.error || 'نرخ ارسال نیازمند استعلام دوباره است.');
        }
        setCheckoutError(orderResp?.error || 'ثبت سفارش در سرور با خطا مواجه شد. لطفاً دوباره تلاش کنید.');
        return;
      }

      const persistedOrder = orderResp.order;
      const persistedId = persistedOrder.id || persistedOrder.orderNumber;
      const orderNumKey = persistedOrder.orderNumber || persistedId;

      if (typeof orderResp.guestToken === 'string' && isValidIranianPhoneStrict(cleanPhone)) {
        setGuestPhoneToken(cleanPhone, orderResp.guestToken);
      }
      if (typeof orderResp.paymentVerifyToken === 'string' && orderNumKey) {
        try {
          sessionStorage.setItem(`gordiyeh_pay_verify_${orderNumKey}`, orderResp.paymentVerifyToken);
        } catch {}
      }

      const walletSettled = orderResp.walletSettled === true;
      let payData: any = { session: { liveGateway: false, gatewayUrl: null } };
      if (!walletSettled) {
        const payRes = await fetch('/api/v1/payment/initiate', {
          method: 'POST',
          headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, cleanPhone),
          body: JSON.stringify({
            orderId: persistedId,
            phone: cleanPhone,
            email: cleanEmail || undefined,
          }),
        });
        payData = await payRes.json().catch(() => ({}));
        if (!payRes.ok || !payData?.session) {
          setCheckoutError(payData?.error || 'ایجاد نشست پرداخت ناموفق بود. لطفاً مجدداً اقدام کنید.');
          return;
        }
        if (typeof payData.guestToken === 'string' && isValidIranianPhoneStrict(cleanPhone)) {
          setGuestPhoneToken(cleanPhone, payData.guestToken);
        }
        const verifyTok = payData.paymentVerifyToken || payData.session?.paymentVerifyToken;
        if (typeof verifyTok === 'string' && orderNumKey) {
          try { sessionStorage.setItem(`gordiyeh_pay_verify_${orderNumKey}`, verifyTok); } catch {}
        }
      }
      const isLiveGateway = Boolean(payData.session.liveGateway && payData.session.gatewayUrl);
      const nextStatus: Order['status'] = walletSettled
        ? (persistedOrder.status || 'PAID')
        : persistedOrder.status === 'HIGH_RISK_HOLD' ? 'HIGH_RISK_HOLD' : 'PENDING_PAYMENT';

      const newOrder: Order = {
        id: persistedOrder.id,
        orderNumber: persistedOrder.orderNumber || persistedOrder.id,
        customerName: persistedOrder.customerName || customerName || 'مشتری گُردیه',
        city,
        province,
        items: requestItems,
        totalAmount: Number(persistedOrder.totalAmount ?? finalPayable),
        shippingCost: Number(persistedOrder.shippingCost ?? 0),
        paymentFee: 0,
        discountAmount: Number(persistedOrder.discountAmount ?? discountAmount),
        supplierCost: 0,
        marketingAllocation: 0,
        contributionProfit: 0,
        marginPercent: 0,
        status: nextStatus,
        riskScore: Number(persistedOrder.riskScore ?? 10),
        routingSupplier: 'انبار مرکزی',
        shippingMethod: 'post',
        deliveryTimeSlot: 'morning',
        paymentMethod: walletSettled ? 'wallet' : 'gateway',
        trackingCode: persistedOrder.carrierTrackingCode || persistedOrder.trackingCode || null,
        trackingNumber: persistedOrder.carrierTrackingCode || persistedOrder.trackingCode || undefined,
        createdAt: persistedOrder.createdAt || new Date().toISOString(),
      };

      if (isValidIranianPhoneStrict(cleanPhone)) {
        setSavedSupportPhone(cleanPhone);
        const nextAddr: CustomerAddress = {
          id: selectedAddressId || `addr_${Date.now()}`,
          label: savedAddresses.find((a) => a.id === selectedAddressId)?.label || 'آخرین نشانی ارسال',
          recipientName: customerName.trim(),
          recipientPhone: cleanPhone,
          province,
          city,
          addressLine: address.trim(),
          postalCode: cleanPostal,
          plaque: plaque.trim() || undefined,
          unit: unit.trim() || undefined,
          isDefault: true,
        };
        const mergedAddresses = [
          nextAddr,
          ...savedAddresses
            .filter((a) => a.id !== nextAddr.id && a.postalCode !== cleanPostal)
            .map((a) => ({ ...a, isDefault: false })),
        ];
        void updateCustomerProfile(cleanPhone, {
          fullName: customerName.trim(),
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(cleanNationalId ? { nationalId: cleanNationalId } : {}),
          ...(isValidIranianPostalCode(cleanPostal) ? { addresses: mergedAddresses } : {}),
        });
      }

      try {
        // Persist ONLY minimal non-PII tracking summaries locally (never address, phone, postalCode, nationalId, or email)
        const minimalSummary = {
          id: newOrder.id,
          orderNumber: newOrder.orderNumber,
          trackingNumber: newOrder.trackingNumber || null,
          status: newOrder.status,
          totalAmount: newOrder.totalAmount,
          createdAt: new Date().toISOString(),
          items: requestItems.map((it) => ({
            id: it.id,
            title: it.title,
            sku: it.sku,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
          })),
        };
        const existingOrders = JSON.parse(localStorage.getItem('commerce_os_orders') || '[]');
        const dedupedOrders = (Array.isArray(existingOrders) ? existingOrders : []).filter(
          (o: any) => o.orderNumber !== minimalSummary.orderNumber
        );
        localStorage.setItem('commerce_os_orders', JSON.stringify([minimalSummary, ...dedupedOrders].slice(0, 30)));
        localStorage.removeItem('commerce_os_last_customer');
      } catch (e) {
        console.warn('Error saving order summary to localStorage:', e);
      }

      setCreatedOrder(newOrder);
      setIsSandboxReceipt(!isLiveGateway);
      setGatewayRedirectUrl(payData.session.gatewayUrl || null);
      setGatewayNoticeMsg(payData.session.gatewayNotice || null);
      setStep('receipt');
      onOrderCompleted(newOrder);
      rotateCheckoutIdemKey();

      if (!isLiveGateway) {
        onClearCart();
      } else if (payData.session.gatewayUrl) {
        window.location.assign(payData.session.gatewayUrl);
      }
    } catch (e) {
      console.error('Error completing checkout:', e);
      setCheckoutError('خطا در برقراری ارتباط با سرور برای ثبت سفارش و انتقال به درگاه.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleRetryReceiptPayment = async () => {
    if (!createdOrder || isRetryingPayment) return;
    setIsRetryingPayment(true);
    setGatewayNoticeMsg(null);
    try {
      const cleanPhone = normalizeIranianPhoneStrict(customerPhone) || customerPhone || '';
      let storedVerify = '';
      try {
        storedVerify = sessionStorage.getItem(`gordiyeh_pay_verify_${createdOrder.orderNumber}`) || '';
      } catch {}
      const res = await fetch(`/api/v1/orders/${encodeURIComponent(createdOrder.orderNumber)}/retry-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone || undefined,
          paymentVerifyToken: storedVerify || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.session?.liveGateway && data?.session?.gatewayUrl) {
        window.location.assign(data.session.gatewayUrl);
        return;
      }
      setGatewayRedirectUrl(data?.session?.gatewayUrl || null);
      setGatewayNoticeMsg(
        data?.session?.gatewayNotice || data?.error || 'درگاه بانکی آنلاین هنوز در دسترس نیست؛ سفارش شما محفوظ است.'
      );
    } catch {
      setGatewayNoticeMsg('خطا در تلاش مجدد برای اتصال به درگاه پرداخت.');
    } finally {
      setIsRetryingPayment(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div ref={checkoutDialogRef} role="dialog" aria-modal="true" aria-labelledby="checkout-modal-title" className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-3xl w-full max-w-4xl shadow-2xl p-5 sm:p-7 text-[var(--text-main)] max-h-[92vh] overflow-y-auto space-y-6">
        
        {/* Header with step breadcrumbs */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-3">
            <ShoppingCart className="w-5 h-5 text-[var(--accent-primary)]" />
            <div id="checkout-modal-title" className="text-sm font-bold text-[var(--text-main)]">
              {step === 'cart' && cartStepTitle}
              {step === 'address' && addressStepTitle}
              {step === 'payment' && paymentStepTitle}
              {step === 'receipt' && receiptStepTitle}
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card-hover)] transition-colors"
            aria-label="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Step Progress Indicator */}
        {step !== 'receipt' && (
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className={`p-2 rounded-xl border truncate transition-all ${step === 'cart' ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--accent-primary)] font-bold' : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)]'}`}>
              ۱. {cartStepTitle} ({cart.length})
            </div>
            <div className={`p-2 rounded-xl border truncate transition-all ${step === 'address' ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--accent-primary)] font-bold' : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)]'}`}>
              ۲. {addressStepTitle}
            </div>
            <div className={`p-2 rounded-xl border truncate transition-all ${step === 'payment' ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--accent-primary)] font-bold' : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)]'}`}>
              ۳. {paymentStepTitle}
            </div>
          </div>
        )}

        <SiteTextBlocksRenderer config={siteConfig} slot="CHECKOUT" />

        {/* STEP 1: CART ITEMS */}
        {step === 'cart' && (
          <div className="space-y-6">
            {cart.length === 0 ? (
              <div className="text-center py-16 space-y-4">
                <ShoppingCart className="w-16 h-16 text-[var(--text-muted)] mx-auto opacity-50" />
                {emptyCartTitle && (
                  <p className="text-sm text-[var(--text-main)] font-semibold">{emptyCartTitle}</p>
                )}
                {emptyCartSubtitle && (
                  <p className="text-xs text-[var(--text-muted)]">{emptyCartSubtitle}</p>
                )}
                <button
                  onClick={onClose}
                  className="px-6 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-xs font-bold text-[#F7F3EA] shadow-sm cursor-pointer transition-colors"
                >
                  {emptyCartCta}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Items List (8 cols) */}
                <div className="lg:col-span-8 space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] pb-1">
                    <span>محتوای سبد شما ({cart.length} محصول)</span>
                    <button
                      onClick={onClearCart}
                      className="text-[var(--text-muted)] hover:text-rose-500 font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{clearCartLabel}</span>
                    </button>
                  </div>

                  <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
                    {cart.map((item, idx) => (
                      <div
                        key={`${item.product.id}-${item.selectedColor || 'default'}-${idx}`}
                        className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-2xl p-3 sm:p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 text-xs"
                      >
                        <div className="flex items-center gap-3 w-full sm:w-auto flex-1 min-w-0">
                          <img
                            src={item.product.image}
                            alt={item.product.title}
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <h4 className="font-bold text-[var(--text-main)] line-clamp-1">{item.product.title}</h4>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                              <span>دسته: {item.product.brandFa || item.product.brand || item.product.category}</span>
                              {item.selectedColor && (
                                <span>• رنگ: {item.selectedColor}</span>
                              )}
                            </div>
                            <div className="text-[var(--accent-primary)] tabular-nums font-bold pt-0.5 text-[13px]">
                              {formatCurrency(item.unitPrice, currency)}
                            </div>
                          </div>
                        </div>

                        {/* Stepper and Remove Action */}
                        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border-color)]">
                          <div className="flex items-center gap-2 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-1">
                            <button
                              onClick={() => onUpdateQuantity(item.product.id, -1, item.selectedColor)}
                              className="w-7 h-7 rounded bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] font-bold flex items-center justify-center text-xs border border-[var(--border-color)]"
                            >
                              -
                            </button>
                            <span className="w-6 text-center tabular-nums font-bold text-xs text-[var(--text-main)]">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() => onUpdateQuantity(item.product.id, 1, item.selectedColor)}
                              className="w-7 h-7 rounded bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] font-bold flex items-center justify-center text-xs border border-[var(--border-color)]"
                            >
                              +
                            </button>
                          </div>

                          <button
                            onClick={() => onRemoveItem(item.product.id, item.selectedColor)}
                            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-500 transition-colors"
                            title="حذف از سبد"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Summary Box (4 cols) */}
                <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 h-fit shadow-sm">
                  <h4 className="text-xs font-bold text-[var(--text-main)] pb-2 border-b border-[var(--border-color)]">
                    خلاصه سفارش
                  </h4>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>جمع قیمت کالاها:</span>
                      <span className="tabular-nums text-[var(--text-main)]">{formatCurrency(rawSubtotal, currency)}</span>
                    </div>

                    {totalDiscount > 0 && (
                      <div className="flex justify-between text-[var(--accent-secondary)] font-semibold">
                        <span>سود شما از تخفیف:</span>
                        <span className="tabular-nums">-{formatCurrency(totalDiscount, currency)}</span>
                      </div>
                    )}

                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>هزینه ارسال تاپین:</span>
                      <span className="tabular-nums text-[var(--text-main)]">
                        {checkoutShippingQuote && !shippingQuotePending ? formatCurrency(shippingCost, currency) : 'پس از استعلام آدرس مشخص می‌شود'}
                      </span>
                    </div>

                    <div className="pt-3 border-t border-[var(--border-color)] flex justify-between items-baseline">
                      <span className="text-xs font-bold text-[var(--text-main)]">جمع کالاها و ارسال:</span>
                      <span className="text-base font-bold text-[var(--accent-primary)] tabular-nums">
                        {formatCurrency(amountDueAfterWallet, currency)}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => setStep('address')}
                    className="w-full py-3 px-4 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-xs font-bold text-[#F7F3EA] shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>ادامه و ثبت آدرس</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: ADDRESS & DELIVERY DETAILS */}
        {step === 'address' && (
          <div className="space-y-4">
            {/* Quick-select saved addresses if user has any */}
            {savedAddresses.length > 0 && (
              <div className="space-y-2 p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-main)]">
                  <MapPin className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>انتخاب سریع از آدرس‌های ذخیره‌شده حساب شما:</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {savedAddresses.map((addr) => (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => applySavedAddress(addr)}
                      className={`text-right p-2.5 rounded-xl border text-[11px] transition-colors cursor-pointer ${
                        selectedAddressId === addr.id
                          ? 'bg-[var(--badge-bg)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent-primary)]'
                      }`}
                    >
                      <div className="font-bold text-[var(--text-main)] flex items-center justify-between gap-2">
                        <span>{addr.label}</span>
                        <span className="font-mono text-[10px] text-[var(--accent-primary)] tabular-nums">
                          {toPersianDigits(addr.postalCode)}
                        </span>
                      </div>
                      <div className="text-[var(--text-muted)] truncate mt-0.5">
                        {addr.province}، {addr.city} — {addr.addressLine}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">نام و نام خانوادگی تحویل‌گیرنده:</label>
                <input
                  type="text"
                  placeholder="نام و نام خانوادگی تحویل‌گیرنده"
                  id="checkout-customer-name"
                  aria-label="نام و نام خانوادگی تحویل‌گیرنده"
                  aria-invalid={addressErrorField === 'customerName'}
                  aria-describedby={addressErrorField === 'customerName' ? 'checkout-address-error' : undefined}
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    clearAddressFieldError('customerName');
                  }}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none placeholder-[var(--text-muted)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">
                  شماره موبایل (جهت ارسال کد پیگیری):
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  placeholder="09123456789"
                  id="checkout-customer-phone"
                  aria-label="شماره موبایل تحویل‌گیرنده"
                  aria-invalid={addressErrorField === 'customerPhone'}
                  aria-describedby={addressErrorField === 'customerPhone' ? 'checkout-address-error' : undefined}
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    clearAddressFieldError('customerPhone');
                  }}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none tabular-nums placeholder-[var(--text-muted)]"
                />
              </div>
            </div>

            {(featureSettings.enableEmail || featureSettings.enableNationalId) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {featureSettings.enableEmail && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[var(--text-main)]">ایمیل (جهت ارسال رسید):</label>
                      {email.trim().length > 0 && (
                        <span id="checkout-email-status"
                          className={`text-[10px] font-bold ${
                            isValidEmail(email) ? 'text-emerald-600' : 'text-rose-500'
                          }`}
                        >
                          {isValidEmail(email) ? 'معتبر' : 'فرمت نامعتبر'}
                        </span>
                      )}
                    </div>
                    <input
                      type="email"
                      dir="ltr"
                      placeholder="name@example.com"
                      id="checkout-customer-email"
                      aria-label="ایمیل برای ارسال رسید"
                      aria-invalid={addressErrorField === 'email' || (email.trim().length > 0 && !isValidEmail(email))}
                      aria-describedby={[
                    email.trim().length > 0 ? 'checkout-email-status' : '',
                    addressErrorField === 'email' ? 'checkout-address-error' : '',
                  ].filter(Boolean).join(' ') || undefined}
                      value={email}
                      onChange={(e) => {
                      setEmail(e.target.value);
                      clearAddressFieldError('email');
                    }}
                      className={`w-full bg-[var(--bg-main)] border rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:outline-none placeholder-[var(--text-muted)] ${
                        email.trim().length > 0 && !isValidEmail(email)
                          ? 'border-rose-500'
                          : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                      }`}
                    />
                  </div>
                )}

                {featureSettings.enableNationalId && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[var(--text-main)]">
                        کد ملی {featureSettings.requireNationalId ? '(الزامی)' : '(اختیاری)'}:
                      </label>
                      {nationalId.trim().length > 0 && (
                        <span id="checkout-national-id-status"
                          className={`text-[10px] font-bold ${
                            isValidIranianNationalId(nationalId) ? 'text-emerald-600' : 'text-rose-500'
                          }`}
                        >
                          {isValidIranianNationalId(nationalId) ? 'کد ملی معتبر' : 'کد ملی نامعتبر'}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={10}
                      placeholder="کد ملی ۱۰ رقمی (بدون خط تیره)"
                      id="checkout-customer-national-id"
                      aria-label="کد ملی تحویل‌گیرنده"
                      aria-invalid={addressErrorField === 'nationalId' || (nationalId.trim().length > 0 && !isValidIranianNationalId(nationalId))}
                      aria-describedby={[
                    nationalId.trim().length > 0 ? 'checkout-national-id-status' : '',
                    addressErrorField === 'nationalId' ? 'checkout-address-error' : '',
                  ].filter(Boolean).join(' ') || undefined}
                      value={nationalId}
                      onChange={(e) => {
                      setNationalId(e.target.value);
                      clearAddressFieldError('nationalId');
                    }}
                      className={`w-full bg-[var(--bg-main)] border rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:outline-none tabular-nums placeholder-[var(--text-muted)] ${
                        nationalId.trim().length > 0 && !isValidIranianNationalId(nationalId)
                          ? 'border-rose-500'
                          : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                      }`}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">استان مقصد (فهرست تاپین):</label>
                <select
                  id="checkout-destination-province"
                  aria-label="استان مقصد از فهرست تاپین"
                  aria-invalid={addressErrorField === 'destinationProvince'}
                  aria-describedby={addressErrorField === 'destinationProvince' ? 'checkout-address-error' : undefined}
                  value={checkoutDestinationProvinceCode}
                  disabled={checkoutTapinOptionsLoading || !checkoutTapinOptions?.provinces?.length}
                  onChange={(event) => {
                    const value = event.target.value;
                    clearAddressFieldError('destinationProvince');
                    clearAddressFieldError('destinationCity');
                    const selected = checkoutTapinOptions?.provinces.find((item) => String(item.code) === value);
                    setCheckoutDestinationProvinceCode(value);
                    setCheckoutDestinationCityCode('');
                    setProvince(selected?.title || '');
                    setCity('');
                    setCheckoutShippingQuote(null);
                    setCheckoutShippingQuoteSignature('');
                  }}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-50"
                >
                  <option value="">انتخاب استان از تاپین</option>
                  {(checkoutTapinOptions?.provinces || []).map((prov) => (
                    <option key={prov.code} value={prov.code}>{prov.title}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">شهر مقصد (فهرست تاپین):</label>
                <select
                  id="checkout-destination-city"
                  aria-label="شهر مقصد از فهرست تاپین"
                  aria-invalid={addressErrorField === 'destinationCity'}
                  aria-describedby={addressErrorField === 'destinationCity' ? 'checkout-address-error' : undefined}
                  value={checkoutDestinationCityCode}
                  disabled={!checkoutDestinationProvinceCode}
                  onChange={(event) => {
                    const value = event.target.value;
                    clearAddressFieldError('destinationCity');
                    const selectedProvince = checkoutTapinOptions?.provinces.find((item) => String(item.code) === checkoutDestinationProvinceCode);
                    const selectedCity = selectedProvince?.cities.find((item) => String(item.code) === value);
                    setCheckoutDestinationCityCode(value);
                    setCity(selectedCity?.title || '');
                    setCheckoutShippingQuote(null);
                    setCheckoutShippingQuoteSignature('');
                  }}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-50"
                >
                  <option value="">انتخاب شهر از تاپین</option>
                  {(checkoutTapinOptions?.provinces.find((item) => String(item.code) === checkoutDestinationProvinceCode)?.cities || []).map((item) => (
                    <option key={item.code} value={item.code}>{item.title}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">پلاک:</label>
                <input
                  type="text"
                  placeholder="مثلاً ۱۲"
                  aria-label="پلاک نشانی تحویل"
                  value={plaque}
                  onChange={(e) => setPlaque(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">واحد:</label>
                <input
                  type="text"
                  placeholder="مثلاً ۴"
                  aria-label="واحد نشانی تحویل"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--text-main)]">نشانی دقیق تحویل بسته:</label>
              <textarea
                rows={2}
                placeholder="خیابان، کوچه، جزئیات تکمیلی مسیر..."
                id="checkout-delivery-address"
                aria-label="نشانی دقیق تحویل بسته"
                aria-invalid={addressErrorField === 'address'}
                aria-describedby={addressErrorField === 'address' ? 'checkout-address-error' : undefined}
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  clearAddressFieldError('address');
                }}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl p-3 text-xs text-[var(--text-main)] focus:border-[var(--accent-primary)] focus:outline-none leading-relaxed placeholder-[var(--text-muted)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[var(--text-main)]">
                    کد پستی ۱۰ رقمی {featureSettings.requirePostalCode ? '(الزامی)' : ''}:
                  </label>
                  {postalCode.trim().length > 0 && (
                    <span id="checkout-postal-status"
                      className={`text-[10px] font-bold ${
                        isValidIranianPostalCode(postalCode) ? 'text-emerald-600' : 'text-rose-500'
                      }`}
                    >
                      {isValidIranianPostalCode(postalCode) ? 'معتبر' : '۱۰ رقم نامعتبر'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={10}
                  placeholder="1983963113"
                  id="checkout-postal-code"
                  aria-label="کد پستی ۱۰ رقمی"
                  aria-invalid={addressErrorField === 'postalCode' || (postalCode.trim().length > 0 && !isValidIranianPostalCode(postalCode))}
                  aria-describedby={[
                    postalCode.trim().length > 0 ? 'checkout-postal-status' : '',
                    addressErrorField === 'postalCode' ? 'checkout-address-error' : '',
                  ].filter(Boolean).join(' ') || undefined}
                  value={postalCode}
                  onChange={(e) => {
                    setPostalCode(e.target.value);
                    clearAddressFieldError('postalCode');
                  }}
                  className={`w-full bg-[var(--bg-main)] border rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-main)] focus:outline-none tabular-nums placeholder-[var(--text-muted)] ${
                    postalCode.trim().length > 0 && !isValidIranianPostalCode(postalCode)
                      ? 'border-rose-500'
                      : 'border-[var(--border-color)] focus:border-[var(--accent-primary)]'
                  }`}
                />
              </div>

              <div className="flex items-center gap-2 pt-6">
                <input
                  type="checkbox"
                  id="invoiceCheck"
                  checked={needInvoice}
                  onChange={(e) => setNeedInvoice(e.target.checked)}
                  className="w-4 h-4 rounded text-[var(--accent-primary)] accent-[var(--accent-primary)] bg-[var(--bg-main)] border-[var(--border-color)]"
                />
                <label htmlFor="invoiceCheck" className="text-xs text-[var(--text-main)] cursor-pointer">
                  نیاز به فاکتور همراه بسته دارم
                </label>
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-main)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Truck className="w-5 h-5 text-[var(--accent-primary)]" />
                  <span className="text-xs font-bold text-[var(--text-main)]">پست تاپین · گزینه‌های واقعی هر مبدأ</span>
                </div>
                <span className="text-[10px] text-[var(--text-muted)]">API v2</span>
              </div>
              {checkoutTapinOptionsLoading ? (
                <p className="text-xs text-[var(--text-muted)]">در حال دریافت فهرست استان‌ها و بسته‌های قابل‌ارسال از تاپین…</p>
              ) : null}
              {checkoutTapinOptionsError ? (
                <p role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-2 text-xs text-rose-700 dark:text-rose-300">{checkoutTapinOptionsError}</p>
              ) : null}
              {checkoutTapinOptions?.groups.map((group) => {
                const choice = checkoutShippingChoices[group.originId] || { boxId: '', packetType: '', orderType: '', contentType: '', hasInsurance: '' };
                return (
                  <div key={group.originId} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-main)]">{group.originLabel}</div>
                        <div className="text-[10px] text-[var(--text-muted)] mt-1">
                          {group.supplierName || 'مبدأ ارسال'} · {group.items.length} قلم کالا · وزن کالاها: {group.items.reduce((sum, item) => sum + item.weightGrams * item.quantity, 0).toLocaleString('fa-IR')} گرم
                        </div>
                      </div>
                      <span className={group.packageWeightConfigured ? "text-[10px] text-emerald-700 dark:text-emerald-300" : "text-[10px] text-rose-700 dark:text-rose-300"}>
                        {group.packageWeightConfigured ? `وزن بسته‌بندی: ${group.packageWeightGrams} گرم` : 'وزن بسته‌بندی مبدأ ثبت نشده'}
                      </span>
                    </div>
                    {!group.packageWeightConfigured ? (
                      <p className="text-[10px] leading-5 text-rose-700 dark:text-rose-300">
                        مدیر باید وزن خالی کارتن/پاکت این مبدأ را در تنظیمات مبدأ ارسال ثبت کند؛ نرخ‌گیری با وزن حدسی انجام نمی‌شود.
                      </p>
                    ) : null}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold text-[var(--text-muted)]">بسته موجود در حساب تاپین</span>
                        <select aria-invalid={addressErrorField === 'shippingOptions' && !choice.boxId} aria-describedby={addressErrorField === 'shippingOptions' && !choice.boxId ? 'checkout-address-error' : undefined} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg px-2.5 py-2 text-xs" value={choice.boxId} onChange={(event) => updateCheckoutShippingChoice(group.originId, 'boxId', event.target.value)}>
                          <option value="">انتخاب بسته (بدون پیش‌فرض)</option>
                          {group.boxes.map((box) => <option key={box.pk} value={box.pk}>{box.title} · {box.length}×{box.width}×{box.height} cm</option>)}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold text-[var(--text-muted)]">نوع بسته‌بندی</span>
                        <select aria-invalid={addressErrorField === 'shippingOptions' && !choice.packetType} aria-describedby={addressErrorField === 'shippingOptions' && !choice.packetType ? 'checkout-address-error' : undefined} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg px-2.5 py-2 text-xs" value={choice.packetType} onChange={(event) => updateCheckoutShippingChoice(group.originId, 'packetType', event.target.value)}>
                          <option value="">انتخاب نوع بسته</option>
                          <option value="1">پاکت</option>
                          <option value="2">بسته</option>
                          <option value="3">پاکت جوف</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold text-[var(--text-muted)]">سرویس پستی</span>
                        <select aria-invalid={addressErrorField === 'shippingOptions' && !choice.orderType} aria-describedby={addressErrorField === 'shippingOptions' && !choice.orderType ? 'checkout-address-error' : undefined} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg px-2.5 py-2 text-xs" value={choice.orderType} onChange={(event) => updateCheckoutShippingChoice(group.originId, 'orderType', event.target.value)}>
                          <option value="">انتخاب سرویس</option>
                          <option value="1">پیشتاز</option>
                          <option value="3">ویژه</option>
                          <option value="5">اکسپرس</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold text-[var(--text-muted)]">محتوای مرسوله</span>
                        <select aria-invalid={addressErrorField === 'shippingOptions' && !choice.contentType} aria-describedby={addressErrorField === 'shippingOptions' && !choice.contentType ? 'checkout-address-error' : undefined} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg px-2.5 py-2 text-xs" value={choice.contentType} onChange={(event) => updateCheckoutShippingChoice(group.originId, 'contentType', event.target.value)}>
                          <option value="">انتخاب محتوای مرسوله</option>
                          <option value="1">عادی</option>
                          <option value="2">شکستنی</option>
                          <option value="3">مایعات</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] font-bold text-[var(--text-muted)]">بیمه مرسوله</span>
                        <select aria-invalid={addressErrorField === 'shippingOptions' && choice.hasInsurance === ''} aria-describedby={addressErrorField === 'shippingOptions' && choice.hasInsurance === '' ? 'checkout-address-error' : undefined} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg px-2.5 py-2 text-xs" value={choice.hasInsurance} onChange={(event) => updateCheckoutShippingChoice(group.originId, 'hasInsurance', event.target.value)}>
                          <option value="">انتخاب وضعیت بیمه</option>
                          <option value="true">بیمه تاپین</option>
                          <option value="false">بیمه پست</option>
                        </select>
                      </label>
                    </div>
                    <div className="text-[10px] leading-5 text-[var(--text-muted)]">
                      گزینه‌های نوع سرویس، بسته و محتوا از کدهای قرارداد پست v2 هستند؛ این نسخه API جداگانهٔ order/options ندارد. هزینه کرایه نیز در این Checkout به‌صورت آنلاین و با درگاه مشتری پرداخت می‌شود.
                    </div>
                  </div>
                );
              })}
              {checkoutTapinOptions && checkoutTapinOptions.groups.length === 0 ? (
                <p className="text-xs text-rose-700 dark:text-rose-300">برای این سبد خرید مبدأ تأییدشدهٔ تاپین پیدا نشد.</p>
              ) : null}
            </div>

            {/* Inline validation error */}
            {addressError && (
              <div id="checkout-address-error" role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold flex items-center gap-2">
                <span>{addressError}</span>
              </div>
            )}

            <div className="flex justify-between pt-4 border-t border-[var(--border-color)]">
              <button
                onClick={() => setStep('cart')}
                className="px-5 py-2.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] text-xs font-bold text-[var(--text-main)] border border-[var(--border-color)] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>برگشت به سبد خرید</span>
              </button>

              <button
                onClick={() => void handleProceedToPayment()}
                disabled={checkoutShippingQuoteLoading || checkoutTapinOptionsLoading}
                className="px-6 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-xs font-bold text-[#F7F3EA] flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <span>{checkoutShippingQuoteLoading ? 'در حال استعلام نرخ...' : 'استعلام ارسال و ادامه پرداخت'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: PAYMENT & REVIEW */}
        {step === 'payment' && (
          <div className="space-y-5">
            <div className="p-4 rounded-2xl border border-[var(--accent-primary)] bg-[var(--badge-bg)] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CreditCard className="w-5 h-5 text-[var(--accent-primary)]" />
                <div>
                  <div className="text-xs font-bold text-[var(--text-main)]">
                    {featureSettings.paymentConfigured && featureSettings.paymentProvider !== 'sandbox'
                      ? `درگاه پرداخت شاپرک (${
                          featureSettings.paymentProvider === 'zarinpal'
                            ? 'زرین‌پال'
                            : featureSettings.paymentProvider === 'zibal'
                            ? 'زیبال'
                            : 'آیدی‌پی'
                        })`
                      : 'درگاه شاپرک (حالت آزمایشی / ثبت سفارش فوری)'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {featureSettings.paymentConfigured && featureSettings.paymentProvider !== 'sandbox'
                      ? 'بلافاصله پس از ثبت نهایی، تراکنش با شناسه مرجع امن به درگاه بانکی متصل می‌شود'
                      : 'بلافاصله بعد از ثبت، رسید و شماره سفارش با تایید تراکنش شبیه‌سازی‌شده برایتون ثبت می‌شه'}
                  </div>
                </div>
              </div>
              <CheckCircle2 className="w-5 h-5 text-[var(--accent-primary)]" />
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] p-4 space-y-3">
              <div className="text-sm font-bold text-[var(--text-main)]">کد تخفیف</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={couponCode}
                  onChange={(event) => {
                    setCouponCode(event.target.value);
                    setAppliedCouponCode("");
                    setDiscountAmount(0);
                    setCouponError(null);
                  }}
                  placeholder="کد تخفیف را وارد کنید"
                  aria-label="کد تخفیف"
                   aria-invalid={Boolean(couponError)}
                   aria-describedby={couponError ? 'checkout-coupon-error' : undefined}
                  className="flex-1 min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => void handleApplyCoupon()}
                  disabled={!couponCode.trim() || shippingQuotePending}
                  className="rounded-xl px-4 py-2.5 text-xs font-bold bg-[var(--accent-primary)] text-white disabled:opacity-50"
                >
                  بررسی و اعمال
                </button>
              </div>
              {appliedCouponCode && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400">
                  کد {appliedCouponCode} اعمال شد؛ {formatCurrency(discountAmount, currency)} تخفیف.
                </div>
              )}
              {couponError && <div id="checkout-coupon-error" role="alert" className="text-xs text-rose-600">{couponError}</div>}
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[var(--text-main)]">کیف پول گُردیه</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {walletLoading ? "در حال دریافت موجودی..." : "موجودی قابل استفاده: " + formatCurrency(walletBalance, currency)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={walletLoading || walletBalance <= 0}
                  onClick={() => setWalletAmount((current) => current > 0 ? 0 : Math.min(walletBalance, finalPayable))}
                  className="rounded-xl px-3 py-2 text-xs font-bold border border-[var(--border-color)] disabled:opacity-50"
                >
                  {walletAmount > 0 ? "عدم استفاده" : "استفاده از کیف پول"}
                </button>
              </div>
              {walletAmount > 0 && (
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--text-secondary)]">مبلغ مصرفی از کیف پول (تومان)</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.min(walletBalance, finalPayable)}
                    step={1000}
                    value={walletAmount}
                    onChange={(event) => setWalletAmount(Math.max(0, Math.min(Math.trunc(Number(event.target.value) || 0), walletBalance, finalPayable)))}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm"
                  />
                </label>
              )}
              {walletError && <div role="status" className="text-xs text-[var(--text-muted)]">{walletError}</div>}
              {walletAmount > 0 && (
                <div className="text-xs text-[var(--text-secondary)]">
                  مانده قابل پرداخت پس از اعتبار کیف پول: {formatCurrency(amountDueAfterWallet, currency)}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-main)] p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-3 text-[var(--text-muted)]"><span>جمع کالاها پس از تخفیف:</span><span>{formatCurrency(rawSubtotal - discountAmount, currency)}</span></div>
              <div className="flex justify-between gap-3 text-[var(--text-muted)]"><span>ارسال پست تاپین:</span><span>{formatCurrency(shippingCost, currency)}</span></div>
              {checkoutShippingQuote?.quotes.map((quote) => <div key={quote.quoteId} className="flex justify-between gap-3 text-[10px] text-[var(--text-muted)]"><span>{quote.originLabel} · {quote.serviceName}</span><span>{formatCurrency(quote.amount, currency)}</span></div>)}
              {shippingQuotePending ? <div className="text-[10px] text-rose-700 dark:text-rose-300">نرخ ارسال معتبر نیست یا منقضی شده؛ برای استعلام دوباره به مرحله آدرس برگرد.</div> : <div className="text-[10px] text-[var(--text-muted)]">اعتبار نرخ ارسال تا {new Date(checkoutShippingQuote!.expiresAt).toLocaleTimeString('fa-IR')}</div>}
            </div>
            {/* Total payable banner */}
            <div className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-2xl p-4 flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)] font-medium">مبلغ قابل پرداخت:</span>
              <span className="text-base font-bold text-[var(--accent-primary)] tabular-nums">
                {formatCurrency(finalPayable, currency)}
              </span>
            </div>

            {checkoutError && (
              <div id="checkout-payment-error" role="alert" className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-medium">
                {checkoutError}
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] leading-[1.8]">
              ثبت نهایی و پرداخت سفارش به معنای تایید{' '}
              <a
                href="/page/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--accent-primary)] font-bold underline"
              >
                شرایط استفاده و قوانین خرید
              </a>{' '}
              و اطلاع از{' '}
              <a
                href="/page/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--accent-primary)] font-bold underline"
              >
                سیاست حریم خصوصی گُردیه
              </a>{' '}
              است.
            </div>

            <div className="flex justify-between pt-4 border-t border-[var(--border-color)]">
              <button
                onClick={() => setStep('address')}
                disabled={isSubmittingOrder}
                className="px-5 py-2.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] text-xs font-bold text-[var(--text-main)] border border-[var(--border-color)] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <ArrowRight className="w-4 h-4" />
                <span>ویرایش آدرس</span>
              </button>

              <button
                onClick={() => void handleCompleteOrder()}
                disabled={isSubmittingOrder || shippingQuotePending}
                className="px-7 py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-xs font-bold text-[#F7F3EA] shadow-sm flex items-center gap-2 transition-colors cursor-pointer tabular-nums disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isSubmittingOrder
                    ? 'در حال ثبت سفارش و اتصال به درگاه...'
                    : shippingQuotePending ? 'استعلام ارسال لازم است' : `پرداخت و ثبت نهایی (${formatCurrency(amountDueAfterWallet, currency)})`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: RECEIPT */}
        {step === 'receipt' && createdOrder && (
          <div className="text-center py-8 space-y-5 max-w-md mx-auto">
            <div className="w-16 h-16 rounded-full bg-[var(--badge-bg)] border border-[var(--accent-primary)] text-[var(--accent-primary)] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-[var(--text-main)]">
                {gatewayRedirectUrl
                  ? 'سفارش ثبت شد؛ در حال انتقال به درگاه بانکی'
                  : isSandboxReceipt
                  ? 'سفارش ثبت شد (در انتظار تایید پرداخت آزمایشی)'
                  : 'سفارش ثبت شد (در انتظار تایید پرداخت)'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                {createdOrder.status === 'HIGH_RISK_HOLD'
                  ? 'سفارش جهت بررسی امنیتی ناظر ثبت شد و پس از تایید، لینک پرداخت فعال می‌شود.'
                  : 'سفارش شما ثبت شده و پس از تایید تراکنش توسط درگاه بانکی به مرحله ارسال وارد می‌شود.'}
              </p>
            </div>

            <div className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-2xl p-4 text-xs space-y-2.5 text-right tabular-nums">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>شماره سفارش:</span>
                <span className="text-[var(--text-main)] font-bold font-mono">{createdOrder.orderNumber}</span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>کد رهگیری مرسوله پستی:</span>
                <span className="text-[var(--text-muted)] font-mono">
                  {createdOrder.trackingCode || createdOrder.trackingNumber || 'پس از ارسال بسته صادر می‌شود'}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{gatewayRedirectUrl ? 'مبلغ قابل پرداخت:' : 'مبلغ سفارش:'}</span>
                <span className="text-[var(--accent-primary)] font-bold">{formatCurrency(createdOrder.totalAmount, currency)}</span>
              </div>
            </div>

            {gatewayNoticeMsg && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs text-right leading-relaxed">
                {gatewayNoticeMsg}
              </div>
            )}

            {gatewayRedirectUrl ? (
              <a
                href={gatewayRedirectUrl}
                className="w-full py-3 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <CreditCard className="w-4 h-4" />
                <span>انتقال به صفحه پرداخت بانکی</span>
              </a>
            ) : (
              createdOrder.status === 'PENDING_PAYMENT' && (
                <button
                  type="button"
                  disabled={isRetryingPayment}
                  onClick={() => void handleRetryReceiptPayment()}
                  className="w-full py-3 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{isRetryingPayment ? 'در حال بررسی درگاه...' : 'تلاش مجدد پرداخت همین سفارش'}</span>
                </button>
              )
            )}

            <button
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-[var(--bg-main)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] transition-colors"
            >
              برگشت به فروشگاه
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
