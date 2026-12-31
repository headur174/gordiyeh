import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ArrowUp,
  ArrowDown,
  FileText,
  Eraser,
} from 'lucide-react';
import {
  SiteConfig,
  INITIAL_SITE_CONFIG,
  SITE_CONFIG_UPDATED_EVENT,
  SiteTextSlot,
  SiteTextBlock,
  HeroSlideConfig,
  SpotlightCardConfig,
  CategoryTileConfig,
  SituationalTileConfig,
  HomeFaqItem,
  HelpFaqItem,
  SiteNavLink,
  FooterLinkItem,
  FooterTrustTileItem,
  PromoBannerConfig,
  loadSiteConfig,
  fetchRemoteSiteConfig,
  syncSiteConfigToServer,
  resetSiteConfigSectionOnServer,
  mergeSiteConfig,
} from '../../utils/cmsStore';

type TextManagerSectionId =
  | 'header'
  | 'hero'
  | 'home'
  | 'faqs'
  | 'catalog'
  | 'pages'
  | 'footer'
  | 'blocks';

interface SiteTextsManagerViewProps {
  onOpenStorefront?: () => void;
  onSiteConfigSynced?: (cfg: SiteConfig) => void;
}

const SECTION_TABS: Array<{ id: TextManagerSectionId; label: string; resetKey: string }> = [
  { id: 'header', label: 'هدر، منو و جستجو', resetKey: 'headerTexts' },
  { id: 'hero', label: 'هیرو، اسلایدها و بنرها', resetKey: 'hero' },
  { id: 'home', label: 'صفحه اصلی، دسته‌ها و اعتماد', resetKey: 'homeSections' },
  { id: 'faqs', label: 'سوالات متداول', resetKey: 'homeFaqs' },
  { id: 'catalog', label: 'کاتالوگ و جزئیات محصول', resetKey: 'catalogTexts' },
  { id: 'pages', label: 'بلاگ، راهنما، سبد و پنل', resetKey: 'blogTexts' },
  { id: 'footer', label: 'فوتر، تماس و لینک‌ها', resetKey: 'footerTexts' },
  { id: 'blocks', label: 'افزودن متن به هر بخش', resetKey: 'sectionTextBlocks' },
];

const SLOT_OPTIONS: Array<{ value: SiteTextSlot; label: string }> = [
  { value: 'TOP_BAR', label: 'بالای سایت (نوار اعلان / بالای هدر)' },
  { value: 'HERO_BELOW', label: 'زیر بخش اصلی صفحه نخست (هیرو)' },
  { value: 'HOME_SECTIONS', label: 'میانه بخش‌های صفحه اصلی' },
  { value: 'FAQ_AFTER', label: 'بعد از سوالات متداول صفحه اصلی' },
  { value: 'CATALOG_TOP', label: 'بالای صفحه کاتالوگ و دسته‌بندی‌ها' },
  { value: 'PRODUCT_DETAIL', label: 'صفحه جزئیات هر محصول' },
  { value: 'BLOG_TOP', label: 'بالای صفحه مجله و بلاگ' },
  { value: 'HELP_CENTER', label: 'مرکز راهنما و پیگیری سفارش' },
  { value: 'CHECKOUT', label: 'سبد خرید و تسویه‌حساب' },
  { value: 'DASHBOARD', label: 'پنل حساب کاربری مشتری' },
  { value: 'FOOTER_TOP', label: 'بالای فوتر در کل سایت' },
];

interface FieldSpec {
  key: string;
  label: string;
  multiline?: boolean;
  dir?: 'rtl' | 'ltr';
}

const HOME_SECTION_FIELDS: FieldSpec[] = [
  { key: 'heroSecondaryCtaLabel', label: 'دکمه دوم هیرو (راهنمای انتخاب)' },
  { key: 'discountsTitle', label: 'عنوان اسلایدر تخفیف‌ها' },
  { key: 'discountsSubtitle', label: 'زیرعنوان اسلایدر تخفیف‌ها' },
  { key: 'discountsCtaLabel', label: 'متن لینک دیدن همه تخفیف‌ها' },
  { key: 'categoriesSectionTitle', label: 'عنوان بخش دسته‌ها' },
  { key: 'categoryViewCtaLabel', label: 'متن دکمه مشاهده دسته' },
  { key: 'newestTitle', label: 'عنوان اسلایدر تازه‌ترین‌ها' },
  { key: 'newestSubtitleAuto', label: 'زیرعنوان تازه‌ترین‌ها (حالت خودکار)' },
  { key: 'newestSubtitleManual', label: 'زیرعنوان تازه‌ترین‌ها (حالت دستی)' },
  { key: 'newestCtaLabel', label: 'متن لینک دیدن همه محصولات' },
  { key: 'situationsSectionTitle', label: 'عنوان بخش کاربردها (امروز دنبال چه کاری هستید؟)' },
  { key: 'bestsellersTitle', label: 'عنوان اسلایدر پرفروش‌ها' },
  { key: 'bestsellersSubtitle', label: 'زیرعنوان پرفروش‌ها' },
  { key: 'bestsellersCtaLabel', label: 'متن لینک دیدن همه پرفروش‌ها' },
  { key: 'blogSectionTitle', label: 'عنوان بخش مجله (قبل از خرید بخونید)' },
  { key: 'blogSectionCtaLabel', label: 'متن لینک دیدن همه راهنماها' },
  { key: 'blogCardReadLabel', label: 'متن دکمه خواندن راهنما روی کارت بلاگ' },
  { key: 'faqEyebrow', label: 'برچسب بالای سوالات متداول' },
  { key: 'faqTitle', label: 'عنوان بخش سوالات متداول' },
  { key: 'faqSubtitle', label: 'توضیح زیر عنوان سوالات متداول', multiline: true },
  { key: 'faqCtaLabel', label: 'دکمه انتقال به مرکز راهنما' },
  { key: 'consultationTitle', label: 'عنوان باکس مشاوره پیش از خرید' },
  { key: 'consultationSubtitle', label: 'متن توضیح باکس مشاوره', multiline: true },
  { key: 'consultationCtaLabel', label: 'متن دکمه باکس مشاوره' },
];

const CATALOG_FIELDS: FieldSpec[] = [
  { key: 'breadcrumbHome', label: 'مسیر راهنما: نام فروشگاه' },
  { key: 'allProductsBreadcrumb', label: 'مسیر راهنما: همه کالاها' },
  { key: 'allProductsTitle', label: 'عنوان صفحه همه محصولات' },
  { key: 'countSuffix', label: 'پسوند شمارنده کالا (مثال: کالای آماده بررسی)' },
  { key: 'allSubcategoriesLabel', label: 'برچسب فیلتر همه زیرشاخه‌ها' },
  { key: 'emptyTitle', label: 'تیتر حالت خالی (بدون نتیجه)' },
  { key: 'emptySubtitle', label: 'توضیح حالت خالی', multiline: true },
  { key: 'emptyResetLabel', label: 'دکمه پاک کردن فیلترها' },
  { key: 'guideHeadingPrefix', label: 'پیشوند عنوان راهنمای دسته' },
  { key: 'criteriaHeading', label: 'عنوان بخش سه معیار انتخاب' },
];

const PRODUCT_DETAIL_FIELDS: FieldSpec[] = [
  { key: 'backLabel', label: 'دکمه بازگشت' },
  { key: 'breadcrumbHome', label: 'مسیر راهنما: نام فروشگاه' },
  { key: 'testBoxTitle', label: 'عنوان جعبه تست و تعویض' },
  { key: 'testWindowLabel', label: 'برچسب مهلت تست' },
  { key: 'coveredLabel', label: 'برچسب موارد تحت پوشش' },
  { key: 'notCoveredLabel', label: 'برچسب موارد خارج از پوشش' },
  { key: 'defaultWarrantyLabel', label: 'متن پیش‌فرض گارانتی/تست' },
  { key: 'defaultTestNote', label: 'متن توضیح پیش‌فرض تست کالا', multiline: true },
  { key: 'keyFeaturesTitle', label: 'تیتر ویژگی‌های کلیدی' },
  { key: 'allSpecsButton', label: 'دکمه مشاهده همه مشخصات' },
  { key: 'suitableForTitle', label: 'تیتر: برای چه کسی مناسبه؟' },
  { key: 'notSuitableForTitle', label: 'تیتر: برای چه کسی مناسب نیست؟' },
  { key: 'usageContextsTitle', label: 'تیتر: کجا به کارتون می‌آد' },
  { key: 'sellerLabel', label: 'برچسب فروشنده' },
  { key: 'inStockLabel', label: 'وضعیت موجود در انبار' },
  { key: 'outOfStockLabel', label: 'وضعیت ناموجود' },
  { key: 'addToCartLabel', label: 'متن دکمه افزودن به سبد خرید' },
  { key: 'specsTabLabel', label: 'عنوان تب مشخصات فنی' },
  { key: 'reviewTabLabel', label: 'عنوان تب نقد و بررسی' },
  { key: 'reviewsTabLabel', label: 'عنوان تب دیدگاه خریداران' },
  { key: 'relatedProductsTitle', label: 'تیتر محصولات مشابه' },
];

const BLOG_FIELDS: FieldSpec[] = [
  { key: 'breadcrumbHome', label: 'مسیر راهنما: فروشگاه' },
  { key: 'breadcrumbBlog', label: 'مسیر راهنما: مجله' },
  { key: 'backToStoreLabel', label: 'دکمه برگشت به فروشگاه' },
  { key: 'backToBlogLabel', label: 'دکمه برگشت به همه مقاله‌ها' },
  { key: 'eyebrow', label: 'برچسب بالای عنوان مجله' },
  { key: 'heroTitle', label: 'عنوان اصلی صفحه مجله' },
  { key: 'heroSubtitle', label: 'زیرعنوان صفحه مجله', multiline: true },
  { key: 'searchPlaceholder', label: 'متن راهنمای جستجوی مقاله' },
  { key: 'allFilterLabel', label: 'برچسب فیلتر همه مقاله‌ها' },
  { key: 'readArticleLabel', label: 'متن دکمه خواندن مقاله' },
  { key: 'authorBoxPrefix', label: 'پیشوند باکس نویسنده' },
  { key: 'authorBioText', label: 'متن معرفی نویسنده/تحریریه', multiline: true },
  { key: 'newsletterTitle', label: 'عنوان باکس خبرنامه مجله' },
  { key: 'newsletterSubtitle', label: 'زیرعنوان باکس خبرنامه مجله' },
  { key: 'newsletterButton', label: 'متن دکمه عضویت خبرنامه مجله' },
  { key: 'recentTitle', label: 'تیتر تازه‌های مجله' },
  { key: 'spotlightLabel', label: 'برچسب پیشنهاد بررسی' },
];

const HELP_CENTER_FIELDS: FieldSpec[] = [
  { key: 'breadcrumbHome', label: 'مسیر راهنما: صفحه اصلی' },
  { key: 'breadcrumbCurrent', label: 'مسیر راهنما: عنوان صفحه' },
  { key: 'backToStoreLabel', label: 'دکمه برگشت به فروشگاه' },
  { key: 'eyebrow', label: 'برچسب بالای صفحه راهنما' },
  { key: 'heroTitle', label: 'عنوان اصلی مرکز راهنما' },
  { key: 'heroSubtitle', label: 'توضیح زیر عنوان مرکز راهنما', multiline: true },
  { key: 'trackingPlaceholder', label: 'متن راهنمای کادر پیگیری سفارش' },
  { key: 'trackingButton', label: 'متن دکمه پیگیری سفارش' },
  { key: 'faqSectionTitle', label: 'تیتر بخش سوالات متداول راهنما' },
  { key: 'contactTitle', label: 'تیتر باکس تماس با پشتیبانی' },
  { key: 'contactDescription', label: 'توضیح ساعات پاسخگویی و تماس', multiline: true },
  { key: 'ticketSectionTitle', label: 'تیتر فرم ارسال پیام به پشتیبانی' },
  { key: 'ticketSubmitLabel', label: 'متن دکمه ارسال پیام پشتیبانی' },
];

const CHECKOUT_FIELDS: FieldSpec[] = [
  { key: 'cartStepTitle', label: 'عنوان مرحله اول (سبد خرید)' },
  { key: 'addressStepTitle', label: 'عنوان مرحله دوم (اطلاعات ارسال)' },
  { key: 'paymentStepTitle', label: 'عنوان مرحله سوم (پرداخت)' },
  { key: 'receiptStepTitle', label: 'عنوان مرحله چهارم (رسید سفارش)' },
  { key: 'emptyCartTitle', label: 'عنوان سبد خرید خالی' },
  { key: 'emptyCartSubtitle', label: 'توضیح سبد خرید خالی', multiline: true },
  { key: 'emptyCartCta', label: 'دکمه سبد خرید خالی' },
  { key: 'clearCartLabel', label: 'متن دکمه خالی کردن سبد' },
];

const DASHBOARD_FIELDS: FieldSpec[] = [
  { key: 'pageTitle', label: 'عنوان اصلی پنل کاربری مشتری' },
  { key: 'pageSubtitle', label: 'زیرعنوان پنل کاربری مشتری', multiline: true },
  { key: 'backToHomeLabel', label: 'دکمه بازگشت به فروشگاه' },
];

const HEADER_TEXT_FIELDS: FieldSpec[] = [
  { key: 'brandEnLabel', label: 'نام انگلیسی برند در هدر', dir: 'ltr' },
  { key: 'homeNavLabel', label: 'عنوان لینک خانه در منوی بالا' },
  { key: 'blogNavLabel', label: 'عنوان لینک مجله در منوی بالا' },
  { key: 'searchPlaceholder', label: 'متن پیش‌فرض کادر جستجو' },
  { key: 'trendingTitle', label: 'عنوان بخش جستجوهای پرکاربرد' },
  { key: 'mobileMenuTitle', label: 'عنوان منوی موبایل: صفحه اصلی' },
  { key: 'allProductsMenuLabel', label: 'منوی موبایل: همه محصولات' },
  { key: 'blogMenuLabel', label: 'منوی موبایل: مجله' },
  { key: 'helpMenuLabel', label: 'منوی موبایل: پشتیبانی و راهنما' },
  { key: 'ordersMenuLabel', label: 'منوی موبایل: سفارش‌های من' },
];

const FOOTER_TEXT_FIELDS: FieldSpec[] = [
  { key: 'newsletterHeading', label: 'عنوان بخش خبرنامه فوتر' },
  { key: 'newsletterSubtitle', label: 'توضیح خبرنامه فوتر' },
  { key: 'newsletterPlaceholder', label: 'متن راهنمای ایمیل در خبرنامه' },
  { key: 'newsletterButton', label: 'دکمه ثبت‌نام خبرنامه' },
  { key: 'quickLinksTitle', label: 'تیتر ستون دسترسی سریع' },
  { key: 'guideLinksTitle', label: 'تیتر ستون راهنمای خرید' },
  { key: 'socialTitle', label: 'تیتر ستون شبکه‌های اجتماعی و تماس' },
  { key: 'socialBadgePrefix', label: 'پیشوند باکس شبکه‌های اجتماعی' },
  { key: 'safePurchaseTitle', label: 'عنوان باکس خرید امن' },
  { key: 'safePurchaseSubtitle', label: 'توضیح باکس خرید امن' },
  { key: 'copyrightText', label: 'متن کپی‌رایت انتهای فوتر' },
];

export const SiteTextsManagerView: React.FC<SiteTextsManagerViewProps> = ({
  onOpenStorefront,
  onSiteConfigSynced,
}) => {
  const [draft, setDraft] = useState<SiteConfig>(() => loadSiteConfig());
  const [activeSection, setActiveSection] = useState<TextManagerSectionId>('header');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [confirmResetMode, setConfirmResetMode] = useState<'none' | 'section' | 'all'>('none');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchRemoteSiteConfig().then((remote) => {
      if (mounted && remote) setDraft(remote);
    });
    const onUpdated = (e: Event) => {
      const custom = e as CustomEvent<SiteConfig>;
      if (mounted && custom.detail) {
        setDraft(mergeSiteConfig(custom.detail));
      }
    };
    window.addEventListener(SITE_CONFIG_UPDATED_EVENT, onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener(SITE_CONFIG_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const showNotice = (type: 'success' | 'error' | 'info', text: string) => {
    setFeedback({ type, text });
  };

  const handlePublish = async () => {
    setIsSaving(true);
    setFeedback(null);
    const res = await syncSiteConfigToServer(draft);
    setIsSaving(false);
    if (res.ok && res.syncedToServer) {
      setDraft(res.config);
      onSiteConfigSynced?.(res.config);
      showNotice('success', 'تمام تغییرات متنی و بخش‌ها با موفقیت در پایگاه‌داده سرور ذخیره و روی سایت منتشر شد.');
    } else {
      showNotice(
        'error',
        res.error || 'تغییرات فقط در مرورگر ذخیره شد؛ همگام‌سازی با سرور انجام نشد. دسترسی مدیریتی خود را بررسی کنید.'
      );
    }
  };

  const handleResetConfirm = async (scope: 'section' | 'all') => {
    setIsResetting(true);
    setFeedback(null);
    const activeTabMeta = SECTION_TABS.find((t) => t.id === activeSection);
    const resetTarget = scope === 'all' ? 'ALL' : activeTabMeta?.resetKey || 'ALL';
    const res = await resetSiteConfigSectionOnServer(resetTarget);
    setIsResetting(false);
    setConfirmResetMode('none');
    if (res.ok && res.config) {
      setDraft(res.config);
      onSiteConfigSynced?.(res.config);
      showNotice(
        'success',
        scope === 'all' ? 'تمام متون سایت به حالت پیش‌فرض بازگردانی شد.' : 'متون این بخش به حالت پیش‌فرض بازگردانی شد.'
      );
    } else {
      showNotice('error', res.error || 'خطا در بازگردانی پیش‌فرض روی سرور.');
    }
  };

  // Helper to update nested object field
  const updateNestedText = <K extends keyof SiteConfig>(sectionKey: K, fieldKey: string, value: string) => {
    setDraft((prev) => ({
      ...prev,
      [sectionKey]: {
        ...((prev[sectionKey] as Record<string, unknown>) || {}),
        [fieldKey]: value,
      },
    }));
  };

  // Keep heroSlides[0] synced with top-level hero props
  const updateHeroSlideAt = (index: number, patch: Partial<HeroSlideConfig>) => {
    setDraft((prev) => {
      const nextSlides = [...(prev.heroSlides || INITIAL_SITE_CONFIG.heroSlides || [])];
      nextSlides[index] = { ...nextSlides[index], ...patch };
      const first = nextSlides[0];
      return {
        ...prev,
        heroSlides: nextSlides,
        ...(index === 0 && first
          ? {
              heroBadge: first.badge,
              heroHeadline: first.title,
              heroSubheadline: first.subtitle,
              heroBannerUrl: first.imageUrl,
            }
          : {}),
      };
    });
  };

  // Search matching index across all sections
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ sectionId: TextManagerSectionId; sectionLabel: string; fieldLabel: string; preview: string }> = [];

    const checkObj = (sectionId: TextManagerSectionId, sectionLabel: string, obj: any, specs: FieldSpec[]) => {
      if (!obj) return;
      for (const s of specs) {
        const val = String(obj[s.key] ?? '');
        if (s.label.toLowerCase().includes(q) || val.toLowerCase().includes(q)) {
          results.push({ sectionId, sectionLabel, fieldLabel: s.label, preview: val.slice(0, 80) });
        }
      }
    };

    checkObj('header', 'هدر و منو', draft.headerTexts, HEADER_TEXT_FIELDS);
    if (String(draft.announcementText || '').toLowerCase().includes(q) || 'نوار اعلان بالا'.includes(q)) {
      results.push({ sectionId: 'header', sectionLabel: 'هدر و منو', fieldLabel: 'نوار اعلان بالا', preview: draft.announcementText });
    }
    checkObj('home', 'صفحه اصلی', draft.homeSections, HOME_SECTION_FIELDS);
    checkObj('catalog', 'کاتالوگ', draft.catalogTexts, CATALOG_FIELDS);
    checkObj('catalog', 'جزئیات محصول', draft.productDetailTexts, PRODUCT_DETAIL_FIELDS);
    checkObj('pages', 'بلاگ', draft.blogTexts, BLOG_FIELDS);
    checkObj('pages', 'مرکز راهنما', draft.helpCenterTexts, HELP_CENTER_FIELDS);
    checkObj('pages', 'سبد و تسویه', draft.checkoutTexts, CHECKOUT_FIELDS);
    checkObj('pages', 'پنل کاربری', draft.dashboardTexts, DASHBOARD_FIELDS);
    checkObj('footer', 'فوتر', draft.footerTexts, FOOTER_TEXT_FIELDS);

    (draft.heroSlides || []).forEach((s, i) => {
      if (`${s.title} ${s.subtitle} ${s.badge} ${s.ctaLabel}`.toLowerCase().includes(q)) {
        results.push({ sectionId: 'hero', sectionLabel: 'هیرو و اسلایدها', fieldLabel: `اسلاید ${i + 1}`, preview: s.title });
      }
    });
    (draft.homeFaqs || []).forEach((f, i) => {
      if (`${f.question} ${f.answer}`.toLowerCase().includes(q)) {
        results.push({ sectionId: 'faqs', sectionLabel: 'سوالات متداول', fieldLabel: `سوال صفحه اصلی ${i + 1}`, preview: f.question });
      }
    });
    (draft.helpCenterTexts?.helpFaqs || []).forEach((f, i) => {
      if (`${f.question} ${f.answer}`.toLowerCase().includes(q)) {
        results.push({ sectionId: 'faqs', sectionLabel: 'سوالات متداول', fieldLabel: `سوال راهنما ${i + 1}`, preview: f.question });
      }
    });
    (draft.sectionTextBlocks || []).forEach((b, i) => {
      if (`${b.eyebrow || ''} ${b.title} ${b.body}`.toLowerCase().includes(q)) {
        results.push({ sectionId: 'blocks', sectionLabel: 'باکس‌های دلخواه', fieldLabel: `باکس ${i + 1}`, preview: b.title });
      }
    });

    return results.slice(0, 25);
  }, [draft, searchQuery]);

  const renderFieldGrid = (
    title: string,
    sectionKey: keyof SiteConfig,
    defaultsObj: Record<string, any>,
    specs: FieldSpec[]
  ) => {
    const currentObj = (draft[sectionKey] as Record<string, any>) || {};
    const q = searchQuery.trim().toLowerCase();
    const visibleSpecs = q
      ? specs.filter(
          (s) =>
            s.label.toLowerCase().includes(q) ||
            String(currentObj[s.key] ?? '').toLowerCase().includes(q)
        )
      : specs;

    if (q && visibleSpecs.length === 0) return null;

    return (
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-[var(--text-main)]">{title}</h3>
          <span className="text-[11px] text-[var(--text-muted)]">{visibleSpecs.length} فیلد متنی</span>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleSpecs.map((spec) => {
            const currentVal = typeof currentObj[spec.key] === 'string' ? currentObj[spec.key] : String(defaultsObj?.[spec.key] ?? '');
            const defaultVal = String(defaultsObj?.[spec.key] ?? '');
            const isCleared = currentVal === '';
            const fieldId = `site-text-${sectionKey}-${spec.key}`;
            return (
              <div key={spec.key} className={spec.multiline ? 'md:col-span-2' : ''}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor={fieldId} className="text-xs font-semibold text-[var(--text-main)]">{spec.label}</label>
                  <div className="flex items-center gap-2 shrink-0">
                    {currentVal !== defaultVal && (
                      <button
                        type="button"
                        onClick={() => updateNestedText(sectionKey, spec.key, defaultVal)}
                        className="text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer whitespace-nowrap"
                        title="بازگردانی مقدار پیش‌فرض"
                      >
                        پیش‌فرض
                      </button>
                    )}
                    {!isCleared && (
                      <button
                        type="button"
                        onClick={() => updateNestedText(sectionKey, spec.key, '')}
                        className="inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer whitespace-nowrap"
                        title="حذف/خالی کردن این متن در سایت"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>حذف متن</span>
                      </button>
                    )}
                  </div>
                </div>
                {spec.multiline ? (
                  <textarea
                    id={fieldId}
                    rows={2}
                    dir={spec.dir || 'rtl'}
                    value={currentVal}
                    onChange={(e) => updateNestedText(sectionKey, spec.key, e.target.value)}
                    placeholder={isCleared ? 'متن حذف شده (در سایت مخفی می‌ماند)...' : ''}
                    className="w-full rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--border-active)] outline-none px-3 py-2 text-xs text-[var(--text-main)]"
                  />
                ) : (
                  <input
                    id={fieldId}
                    type="text"
                    dir={spec.dir || 'rtl'}
                    value={currentVal}
                    onChange={(e) => updateNestedText(sectionKey, spec.key, e.target.value)}
                    placeholder={isCleared ? 'متن حذف شده (در سایت مخفی می‌ماند)...' : ''}
                    className="w-full rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--border-active)] outline-none px-3 py-2 text-xs text-[var(--text-main)]"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderTopLevelField = (label: string, key: keyof SiteConfig, multiline = false, dir: 'rtl' | 'ltr' = 'rtl') => {
    const currentVal = String(draft[key] ?? '');
    const defaultVal = String(INITIAL_SITE_CONFIG[key] ?? '');
    const fieldId = `site-config-${String(key)}`;
    return (
      <div key={String(key)} className={multiline ? 'md:col-span-2' : ''}>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label htmlFor={fieldId} className="text-xs font-semibold text-[var(--text-main)]">{label}</label>
          <div className="flex items-center gap-2 shrink-0">
            {currentVal !== defaultVal && (
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, [key]: defaultVal }))}
                className="text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer whitespace-nowrap"
              >
                پیش‌فرض
              </button>
            )}
            {currentVal !== '' && (
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, [key]: '' }))}
                className="inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                <Eraser className="w-3 h-3" />
                <span>حذف متن</span>
              </button>
            )}
          </div>
        </div>
        {multiline ? (
          <textarea
            id={fieldId}
            rows={2}
            dir={dir}
            value={currentVal}
            onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
            className="w-full rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--border-active)] outline-none px-3 py-2 text-xs text-[var(--text-main)]"
          />
        ) : (
          <input
            id={fieldId}
            type="text"
            dir={dir}
            value={currentVal}
            onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
            className="w-full rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--border-active)] outline-none px-3 py-2 text-xs text-[var(--text-main)]"
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 text-right font-sans" dir="rtl">
      {/* Sticky Top Action Bar */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-extrabold text-[var(--text-main)] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <span>مدیریت جامع متون و بخش‌های کل سایت</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            ویرایش، حذف (مخفی‌سازی یا پاک‌کردن کامل) و افزودن متن و باکس جدید برای تمام صفحات و بخش‌های ویترین گُردیه
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenStorefront && (
            <button
              type="button"
              onClick={onOpenStorefront}
              className="px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--border-active)] text-xs font-semibold text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>مشاهده ویترین</span>
            </button>
          )}

          {confirmResetMode === 'none' ? (
            <>
              <button
                type="button"
                onClick={() => setConfirmResetMode('section')}
                className="px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-amber-500 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>پیش‌فرض این بخش</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetMode('all')}
                className="px-3 py-2 rounded-md border border-rose-500/30 bg-rose-500/5 hover:bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>بازنشانی کل سایت</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 text-xs">
              <span className="font-semibold text-[var(--text-main)]">
                {confirmResetMode === 'all' ? 'کل متون بازنشانی شوند؟' : 'این بخش پیش‌فرض شود؟'}
              </span>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => handleResetConfirm(confirmResetMode)}
                className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer whitespace-nowrap"
              >
                {isResetting ? '...' : 'تأیید'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetMode('none')}
                className="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-main)] cursor-pointer whitespace-nowrap"
              >
                انصراف
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handlePublish}
            className="px-4 py-2 rounded-md bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>{isSaving ? 'در حال ذخیره...' : 'انتشار و ذخیره دائمی در سایت'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
              : feedback.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-300'
              : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-main)]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-semibold">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            بستن
          </button>
        </div>
      )}

      {/* Search Across All Texts */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-3 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label={"جستجو در متن‌های سایت"}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو در تمام متن‌های سایت (تیترها، دکمه‌ها، سوالات متداول، فوتر، بلاگ...)"
            className="w-full rounded-md bg-[var(--bg-main)] border border-[var(--border-color)] focus:border-[var(--border-active)] outline-none pr-9 pl-20 py-2 text-xs text-[var(--text-main)]"
          />
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              پاک کردن
            </button>
          )}
        </div>

        {searchQuery.trim() && (
          <div className="border-t border-[var(--border-color)] pt-2.5">
            <div className="text-[11px] font-bold text-[var(--text-muted)] mb-2">
              {searchMatches.length > 0
                ? `${searchMatches.length} تطابق پیدا شد (برای پرش به بخش کلیک کنید):`
                : 'موردی با این عبارت پیدا نشد.'}
            </div>
            {searchMatches.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                {searchMatches.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveSection(m.sectionId)}
                    className="text-right p-2 rounded border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--border-active)] cursor-pointer transition-colors"
                  >
                    <div className="text-[10px] font-bold text-[var(--accent-text)]">
                      {m.sectionLabel} ← {m.fieldLabel}
                    </div>
                    <div className="text-[11px] text-[var(--text-main)] truncate mt-0.5">{m.preview || '(خالی)'}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-color)] text-xs bg-[var(--bg-surface)] px-2 rounded-t-lg border-x border-t">
        {SECTION_TABS.map((tab) => {
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveSection(tab.id);
                setConfirmResetMode('none');
              }}
              className={`px-3.5 py-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)] font-bold'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: HEADER, NAV, SEARCH & ANNOUNCEMENT
         ===================================================================== */}
      {activeSection === 'header' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-main)]">نوار اعلان بالای سایت و هویت برند</h3>
                <p className="text-[11px] text-[var(--text-muted)]">امکان فعال/غیرفعال‌سازی نوار اعلان یا حذف متن آن</p>
              </div>
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, announcementEnabled: !p.announcementEnabled }))}
                className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  draft.announcementEnabled
                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                    : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                {draft.announcementEnabled ? 'نوار اعلان فعال' : 'نوار اعلان مخفی'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {renderTopLevelField('متن نوار اعلان بالای سایت', 'announcementText', true)}
              {renderTopLevelField('نام کامل سایت', 'siteName')}
              {renderTopLevelField('نام کوتاه فروشگاه در هدر', 'storeName')}
              {renderTopLevelField('شعار کوتاه فروشگاه', 'siteSlogan', true)}
            </div>
          </div>

          {renderFieldGrid('متون نوار ناوبری و کادر جستجو', 'headerTexts', INITIAL_SITE_CONFIG.headerTexts!, HEADER_TEXT_FIELDS)}

          {/* Header Nav Links Add/Edit/Delete */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-main)]">لینک‌های منوی اصلی هدر و کشوی موبایل</h3>
                <p className="text-[11px] text-[var(--text-muted)]">افزودن، ویرایش، مخفی‌سازی یا حذف آیتم‌های منو</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newLink: SiteNavLink = {
                    id: `nav_${Date.now()}`,
                    label: 'لینک جدید',
                    targetType: 'CATEGORY',
                    targetValue: 'ALL',
                    enabled: true,
                  };
                  setDraft((prev) => ({
                    ...prev,
                    headerTexts: {
                      ...prev.headerTexts!,
                      navLinks: [...(prev.headerTexts?.navLinks || []), newLink],
                    },
                  }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن لینک منو</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.headerTexts?.navLinks || []).map((link, idx) => (
                <div key={link.id} className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-4">
                    <label className="text-[10px] text-[var(--text-muted)] block mb-1">عنوان منو</label>
                    <input
                      type="text"
                      aria-label="عنوان منو"
                       value={link.label}
                      onChange={(e) => {
                        const list = [...(draft.headerTexts?.navLinks || [])];
                        list[idx] = { ...link, label: e.target.value };
                        setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, navLinks: list } }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs text-[var(--text-main)]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-[var(--text-muted)] block mb-1">نوع مقصد</label>
                    <select
                      aria-label="نوع مقصد لینک منو"
                       value={link.targetType}
                      onChange={(e) => {
                        const list = [...(draft.headerTexts?.navLinks || [])];
                        list[idx] = { ...link, targetType: e.target.value as SiteNavLink['targetType'] };
                        setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, navLinks: list } }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2 py-1.5 text-xs text-[var(--text-main)]"
                    >
                      <option value="CATEGORY">دسته‌بندی کالا</option>
                      <option value="PAGE">صفحه داخلی (HOME/BLOG/HELP)</option>
                      <option value="STATIC_PAGE">برگه ثابت (about-us/faq/...)</option>
                      <option value="URL">نشانی دلخواه</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-[var(--text-muted)] block mb-1">مقصد (نام دسته یا مسیر)</label>
                    <input
                      type="text"
                      aria-label="مقصد لینک منو (نام دسته یا مسیر)"
                       value={link.targetValue || ''}
                      onChange={(e) => {
                        const list = [...(draft.headerTexts?.navLinks || [])];
                        list[idx] = { ...link, targetValue: e.target.value };
                        setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, navLinks: list } }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs text-[var(--text-main)]"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-end gap-1.5 pt-4 sm:pt-0">
                    <button
                      type="button"
                      onClick={() => {
                        const list = [...(draft.headerTexts?.navLinks || [])];
                        list[idx] = { ...link, enabled: link.enabled === false };
                        setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, navLinks: list } }));
                      }}
                      className="p-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                      title={link.enabled === false ? 'نمایش در منو' : 'مخفی کردن'}
                    >
                      {link.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const list = (draft.headerTexts?.navLinks || []).filter((_, i) => i !== idx);
                        setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, navLinks: list } }));
                      }}
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="حذف لینک"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Trending Searches Add/Edit/Delete */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">کلمات پیشنهادی زیر کادر جستجو</h3>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    headerTexts: {
                      ...p.headerTexts!,
                      trendingSearches: [...(p.headerTexts?.trendingSearches || []), 'گجت جدید'],
                    },
                  }))
                }
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن عبارت</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(draft.headerTexts?.trendingSearches || []).map((term, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label={`عبارت جستجوی پیشنهادی شماره ${idx + 1}`}
                    value={term}
                    onChange={(e) => {
                      const next = [...(draft.headerTexts?.trendingSearches || [])];
                      next[idx] = e.target.value;
                      setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, trendingSearches: next } }));
                    }}
                    className="flex-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs text-[var(--text-main)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (draft.headerTexts?.trendingSearches || []).filter((_, i) => i !== idx);
                      setDraft((p) => ({ ...p, headerTexts: { ...p.headerTexts!, trendingSearches: next } }));
                    }}
                    className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                    title="حذف عبارت"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: HERO SLIDES, SPOTLIGHT CARDS & PROMO BANNERS
         ===================================================================== */}
      {activeSection === 'hero' && (
        <div className="space-y-4">
          {/* Hero Slides */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-main)]">اسلایدهای بخش اصلی صفحه نخست (Hero Slides)</h3>
                <p className="text-[11px] text-[var(--text-muted)]">افزودن، ویرایش، مخفی‌سازی یا حذف اسلایدها (اسلاید اول با تیتر اصلی همگام است)</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newSlide: HeroSlideConfig = {
                    id: `hero_${Date.now()}`,
                    badge: 'پیشنهاد ویژه گُردیه',
                    title: 'عنوان اسلاید جدید',
                    subtitle: 'توضیح کوتاه و صادقانه درباره محصول یا کاربرد اسلاید.',
                    ctaLabel: 'مشاهده کالا',
                    category: 'ALL',
                    imageUrl: INITIAL_SITE_CONFIG.heroBannerUrl,
                    enabled: true,
                  };
                  setDraft((p) => ({ ...p, heroSlides: [...(p.heroSlides || []), newSlide] }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن اسلاید</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.heroSlides || []).map((slide, idx) => (
                <div key={slide.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--accent-text)]">اسلاید #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateHeroSlideAt(idx, { enabled: slide.enabled === false })}
                        className="px-2.5 py-1 rounded border border-[var(--border-color)] text-[11px] text-[var(--text-main)] cursor-pointer"
                      >
                        {slide.enabled === false ? 'مخفی (کلیک برای فعال‌سازی)' : 'فعال در ویترین'}
                      </button>
                      {(draft.heroSlides || []).length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              heroSlides: (p.heroSlides || []).filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="حذف اسلاید"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">برچسب بالای تیتر</label>
                      <input
                        type="text"
                        aria-label={`برچسب بالای تیتر اسلاید ${idx + 1}`}
                         value={slide.badge}
                        onChange={(e) => updateHeroSlideAt(idx, { badge: e.target.value })}
                        className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">متن دکمه اقدام (CTA)</label>
                      <input
                        type="text"
                        aria-label={`متن دکمهٔ اقدام اسلاید ${idx + 1}`}
                         value={slide.ctaLabel}
                        onChange={(e) => updateHeroSlideAt(idx, { ctaLabel: e.target.value })}
                        className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">عنوان اصلی اسلاید</label>
                      <input
                        type="text"
                        aria-label={`عنوان اصلی اسلاید ${idx + 1}`}
                         value={slide.title}
                        onChange={(e) => updateHeroSlideAt(idx, { title: e.target.value })}
                        className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">توضیح اسلاید</label>
                      <textarea
                        rows={2}
                        aria-label={`توضیح اسلاید ${idx + 1}`}
                         value={slide.subtitle}
                        onChange={(e) => updateHeroSlideAt(idx, { subtitle: e.target.value })}
                        className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">آدرس تصویر اسلاید</label>
                      <input
                        type="text"
                        dir="ltr"
                        aria-label={`نشانی تصویر اسلاید ${idx + 1}`}
                         value={slide.imageUrl}
                        onChange={(e) => updateHeroSlideAt(idx, { imageUrl: e.target.value })}
                        className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)] block mb-1">لینک مقصد یا شناسه محصول/دسته</label>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="/product/... یا ALL"
                        aria-label={`لینک مقصد یا دستهٔ اسلاید ${idx + 1}`}
                         value={slide.ctaUrl || slide.category || ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v.startsWith('/') || v.startsWith('http')) {
                            updateHeroSlideAt(idx, { ctaUrl: v });
                          } else {
                            updateHeroSlideAt(idx, { ctaUrl: '', category: v });
                          }
                        }}
                        className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Spotlight Cards */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">کارت‌های معرفی سریع زیر هیرو (Spotlight Cards)</h3>
              <button
                type="button"
                onClick={() => {
                  const newCard: SpotlightCardConfig = {
                    id: `spot_${Date.now()}`,
                    tag: 'کاربرد روزمره',
                    title: 'عنوان کارت معرفی جدید',
                    ctaLabel: 'مشاهده کالا',
                    category: 'ALL',
                    imageUrl: INITIAL_SITE_CONFIG.promoBanner1.imageUrl,
                    enabled: true,
                  };
                  setDraft((p) => ({ ...p, spotlightCards: [...(p.spotlightCards || []), newCard] }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن کارت</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.spotlightCards || []).map((card, idx) => (
                <div key={card.id} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">برچسب کارت</label>
                    <input
                      type="text"
                      aria-label={`برچسب کارت معرفی ${idx + 1}`}
                      value={card.tag}
                      onChange={(e) => {
                        const list = [...(draft.spotlightCards || [])];
                        list[idx] = { ...card, tag: e.target.value };
                        setDraft((p) => ({ ...p, spotlightCards: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">عنوان کارت</label>
                    <input
                      type="text"
                      aria-label={`عنوان کارت معرفی ${idx + 1}`}
                      value={card.title}
                      onChange={(e) => {
                        const list = [...(draft.spotlightCards || [])];
                        list[idx] = { ...card, title: e.target.value };
                        setDraft((p) => ({ ...p, spotlightCards: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">متن دکمه</label>
                    <input
                      type="text"
                      aria-label={`متن دکمه کارت معرفی ${idx + 1}`}
                      value={card.ctaLabel}
                      onChange={(e) => {
                        const list = [...(draft.spotlightCards || [])];
                        list[idx] = { ...card, ctaLabel: e.target.value };
                        setDraft((p) => ({ ...p, spotlightCards: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const list = [...(draft.spotlightCards || [])];
                        list[idx] = { ...card, enabled: card.enabled === false };
                        setDraft((p) => ({ ...p, spotlightCards: list }));
                      }}
                      className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                      title={card.enabled === false ? 'فعال‌سازی' : 'مخفی‌سازی'}
                    >
                      {card.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          spotlightCards: (p.spotlightCards || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                      title="حذف کارت"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Promo Banners 1, 2 & Extra */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">بنرهای تبلیغاتی میانه صفحه</h3>
              <button
                type="button"
                onClick={() => {
                  const newBanner: PromoBannerConfig = {
                    id: `promo_${Date.now()}`,
                    badge: 'بنر ویژه',
                    title: 'عنوان بنر جدید',
                    subtitle: 'توضیح کوتاه بنر جدید',
                    imageUrl: INITIAL_SITE_CONFIG.promoBanner1.imageUrl,
                    linkUrl: '/',
                    enabled: true,
                  };
                  setDraft((p) => ({ ...p, extraPromoBanners: [...(p.extraPromoBanners || []), newBanner] }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن بنر جدید</span>
              </button>
            </div>

            {(['promoBanner1', 'promoBanner2'] as const).map((bKey, idx) => {
              const banner = draft[bKey];
              return (
                <div key={bKey} className="p-3.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-main)]">بنر اصلی #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, [bKey]: { ...p[bKey], enabled: p[bKey].enabled === false } }))
                      }
                      className="text-xs text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      {banner.enabled === false ? 'مخفی (کلیک برای نمایش)' : 'فعال در سایت'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="برچسب"
                      aria-label={`برچسب بنر اصلی ${idx + 1}`}
                      value={banner.badge}
                      onChange={(e) => setDraft((p) => ({ ...p, [bKey]: { ...p[bKey], badge: e.target.value } }))}
                      className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="عنوان بنر"
                      aria-label={`عنوان بنر اصلی ${idx + 1}`}
                      value={banner.title}
                      onChange={(e) => setDraft((p) => ({ ...p, [bKey]: { ...p[bKey], title: e.target.value } }))}
                      className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="زیرعنوان"
                      aria-label={`زیرعنوان بنر اصلی ${idx + 1}`}
                      value={banner.subtitle}
                      onChange={(e) => setDraft((p) => ({ ...p, [bKey]: { ...p[bKey], subtitle: e.target.value } }))}
                      className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="/product/..."
                      aria-label={`نشانی مقصد بنر اصلی ${idx + 1}`}
                      value={banner.linkUrl}
                      onChange={(e) => setDraft((p) => ({ ...p, [bKey]: { ...p[bKey], linkUrl: e.target.value } }))}
                      className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              );
            })}

            {(draft.extraPromoBanners || []).map((banner, idx) => (
              <div key={banner.id || idx} className="p-3.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--accent-text)]">بنر اضافی #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        extraPromoBanners: (p.extraPromoBanners || []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف بنر</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="برچسب"
                    aria-label={`برچسب بنر اضافی ${idx + 1}`}
                    value={banner.badge}
                    onChange={(e) => {
                      const list = [...(draft.extraPromoBanners || [])];
                      list[idx] = { ...banner, badge: e.target.value };
                      setDraft((p) => ({ ...p, extraPromoBanners: list }));
                    }}
                    className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="عنوان بنر"
                    aria-label={`عنوان بنر اضافی ${idx + 1}`}
                    value={banner.title}
                    onChange={(e) => {
                      const list = [...(draft.extraPromoBanners || [])];
                      list[idx] = { ...banner, title: e.target.value };
                      setDraft((p) => ({ ...p, extraPromoBanners: list }));
                    }}
                    className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="زیرعنوان"
                    aria-label={`زیرعنوان بنر اضافی ${idx + 1}`}
                    value={banner.subtitle}
                    onChange={(e) => {
                      const list = [...(draft.extraPromoBanners || [])];
                      list[idx] = { ...banner, subtitle: e.target.value };
                      setDraft((p) => ({ ...p, extraPromoBanners: list }));
                    }}
                    className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="/product/... یا نشانی"
                    aria-label={`نشانی مقصد بنر اضافی ${idx + 1}`}
                    value={banner.linkUrl}
                    onChange={(e) => {
                      const list = [...(draft.extraPromoBanners || [])];
                      list[idx] = { ...banner, linkUrl: e.target.value };
                      setDraft((p) => ({ ...p, extraPromoBanners: list }));
                    }}
                    className="rounded bg-[var(--bg-surface)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: HOME SECTIONS, CATEGORY TILES, SITUATIONS, TRUST PILLARS
         ===================================================================== */}
      {activeSection === 'home' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-[var(--text-main)]">نمایش بنر مشاوره پیش از خرید (در پایین سوالات متداول)</h3>
              <p className="text-[11px] text-[var(--text-muted)]">امکان مخفی یا فعال کردن باکس مشاوره در صفحه اصلی</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  homeSections: { ...p.homeSections!, consultationEnabled: p.homeSections?.consultationEnabled === false },
                }))
              }
              className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                draft.homeSections?.consultationEnabled !== false
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
              }`}
            >
              {draft.homeSections?.consultationEnabled !== false ? 'فعال در صفحه اصلی' : 'مخفی'}
            </button>
          </div>

          {renderFieldGrid('عناوین، زیرعنوان‌ها و دکمه‌های صفحه اصلی', 'homeSections', INITIAL_SITE_CONFIG.homeSections!, HOME_SECTION_FIELDS)}

          {/* Category Tiles */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">کارت‌های دسته‌بندی صفحه اصلی</h3>
              <button
                type="button"
                onClick={() => {
                  const newTile: CategoryTileConfig = {
                    id: `cat_tile_${Date.now()}`,
                    name: 'دسته جدید',
                    slug: `cat-${Date.now()}`,
                    focusLabel: 'برچسب کوتاه',
                    shortDesc: 'توضیح کوتاه برای دسته جدید',
                    ctaLabel: 'مشاهده دسته',
                    imageUrl: INITIAL_SITE_CONFIG.categoryTiles![0].imageUrl,
                    iconKey: 'sparkles',
                    enabled: true,
                  };
                  setDraft((p) => ({ ...p, categoryTiles: [...(p.categoryTiles || []), newTile] }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن کارت دسته</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.categoryTiles || []).map((tile, idx) => (
                <div key={tile.id} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">نام دسته</label>
                    <input
                      type="text"
                      aria-label={`نام دسته ${idx + 1}`}
                      value={tile.name}
                      onChange={(e) => {
                        const list = [...(draft.categoryTiles || [])];
                        list[idx] = { ...tile, name: e.target.value };
                        setDraft((p) => ({ ...p, categoryTiles: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">برچسب تمرکز</label>
                    <input
                      type="text"
                      aria-label={`برچسب تمرکز دسته ${idx + 1}`}
                      value={tile.focusLabel}
                      onChange={(e) => {
                        const list = [...(draft.categoryTiles || [])];
                        list[idx] = { ...tile, focusLabel: e.target.value };
                        setDraft((p) => ({ ...p, categoryTiles: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">توضیح کوتاه</label>
                    <input
                      type="text"
                      aria-label={`توضیح کوتاه دسته ${idx + 1}`}
                      value={tile.shortDesc}
                      onChange={(e) => {
                        const list = [...(draft.categoryTiles || [])];
                        list[idx] = { ...tile, shortDesc: e.target.value };
                        setDraft((p) => ({ ...p, categoryTiles: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const list = [...(draft.categoryTiles || [])];
                        list[idx] = { ...tile, enabled: tile.enabled === false };
                        setDraft((p) => ({ ...p, categoryTiles: list }));
                      }}
                      className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                    >
                      {tile.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          categoryTiles: (p.categoryTiles || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Situational Tiles */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">کارت‌های کاربرد و سناریو (امروز دنبال چه کاری هستید؟)</h3>
              <button
                type="button"
                onClick={() => {
                  const newSit: SituationalTileConfig = {
                    id: `sit_${Date.now()}`,
                    title: 'کاربرد جدید',
                    tag: 'پیشنهاد گُردیه',
                    ctaLabel: 'مشاهده کالا',
                    category: 'ALL',
                    imageUrl: INITIAL_SITE_CONFIG.situationalTiles![0].imageUrl,
                    iconKey: 'sparkles',
                    enabled: true,
                  };
                  setDraft((p) => ({ ...p, situationalTiles: [...(p.situationalTiles || []), newSit] }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن کاربرد</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.situationalTiles || []).map((sit, idx) => (
                <div key={sit.id} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                  <div className="md:col-span-4">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">عنوان کاربرد</label>
                    <input
                      type="text"
                      aria-label={`عنوان کاربرد ${idx + 1}`}
                      value={sit.title}
                      onChange={(e) => {
                        const list = [...(draft.situationalTiles || [])];
                        list[idx] = { ...sit, title: e.target.value };
                        setDraft((p) => ({ ...p, situationalTiles: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">برچسب</label>
                    <input
                      type="text"
                      aria-label={`برچسب کاربرد ${idx + 1}`}
                      value={sit.tag}
                      onChange={(e) => {
                        const list = [...(draft.situationalTiles || [])];
                        list[idx] = { ...sit, tag: e.target.value };
                        setDraft((p) => ({ ...p, situationalTiles: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">دکمه</label>
                    <input
                      type="text"
                      aria-label={`متن دکمه کاربرد ${idx + 1}`}
                      value={sit.ctaLabel}
                      onChange={(e) => {
                        const list = [...(draft.situationalTiles || [])];
                        list[idx] = { ...sit, ctaLabel: e.target.value };
                        setDraft((p) => ({ ...p, situationalTiles: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const list = [...(draft.situationalTiles || [])];
                        list[idx] = { ...sit, enabled: sit.enabled === false };
                        setDraft((p) => ({ ...p, situationalTiles: list }));
                      }}
                      className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                    >
                      {sit.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          situationalTiles: (p.situationalTiles || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Trust Pillars */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">ستون‌های اعتماد و مزیت گُردیه (Trust Pillars)</h3>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    trustPillars: [
                      ...(p.trustPillars || []),
                      {
                        id: `tp_${Date.now()}`,
                        tag: 'تضمین جدید',
                        title: 'مزیت جدید فروشگاه',
                        text: 'توضیح شفاف و کوتاه درباره این تعهد به مشتری.',
                        enabled: true,
                      },
                    ],
                  }))
                }
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن ستون اعتماد</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.trustPillars || []).map((pillar, idx) => (
                <div key={pillar.id || idx} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-start">
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">برچسب بالایی</label>
                    <input
                      type="text"
                      aria-label={`برچسب بالایی ستون اعتماد ${idx + 1}`}
                      value={pillar.tag || ''}
                      onChange={(e) => {
                        const list = [...(draft.trustPillars || [])];
                        list[idx] = { ...pillar, tag: e.target.value };
                        setDraft((p) => ({ ...p, trustPillars: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">عنوان</label>
                    <input
                      type="text"
                      aria-label={`عنوان ستون اعتماد ${idx + 1}`}
                      value={pillar.title}
                      onChange={(e) => {
                        const list = [...(draft.trustPillars || [])];
                        list[idx] = { ...pillar, title: e.target.value };
                        setDraft((p) => ({ ...p, trustPillars: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">توضیح</label>
                    <textarea
                      rows={2}
                      aria-label={`توضیح ستون اعتماد ${idx + 1}`}
                      value={pillar.text}
                      onChange={(e) => {
                        const list = [...(draft.trustPillars || [])];
                        list[idx] = { ...pillar, text: e.target.value };
                        setDraft((p) => ({ ...p, trustPillars: list }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-end gap-1.5 pt-5">
                    <button
                      type="button"
                      onClick={() => {
                        const list = [...(draft.trustPillars || [])];
                        list[idx] = { ...pillar, enabled: pillar.enabled === false };
                        setDraft((p) => ({ ...p, trustPillars: list }));
                      }}
                      className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                    >
                      {pillar.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          trustPillars: (p.trustPillars || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: HOME FAQS & HELP CENTER FAQS
         ===================================================================== */}
      {activeSection === 'faqs' && (
        <div className="space-y-4">
          {/* Home FAQs */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-main)]">سوالات متداول صفحه اصلی ({(draft.homeFaqs || []).length} مورد)</h3>
                <p className="text-[11px] text-[var(--text-muted)]">افزودن، ویرایش، مخفی‌سازی یا حذف پرسش‌های صفحه نخست</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const item: HomeFaqItem = {
                    id: `faq_${Date.now()}`,
                    question: 'پرسش جدید مشتریان',
                    answer: 'پاسخ شفاف و دقیق گُردیه به این پرسش.',
                    enabled: true,
                  };
                  setDraft((p) => ({ ...p, homeFaqs: [...(p.homeFaqs || []), item] }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن سوال صفحه اصلی</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.homeFaqs || []).map((faq, idx) => (
                <div key={faq.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--accent-text)]">پرسش #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const list = [...(draft.homeFaqs || [])];
                          list[idx] = { ...faq, enabled: faq.enabled === false };
                          setDraft((p) => ({ ...p, homeFaqs: list }));
                        }}
                        className="px-2.5 py-1 rounded border border-[var(--border-color)] text-[11px] cursor-pointer"
                      >
                        {faq.enabled === false ? 'مخفی' : 'فعال'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, homeFaqs: (p.homeFaqs || []).filter((_, i) => i !== idx) }))
                        }
                        className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    aria-label={`سؤال متداول ${idx + 1}`}
                    value={faq.question}
                    onChange={(e) => {
                      const list = [...(draft.homeFaqs || [])];
                      list[idx] = { ...faq, question: e.target.value };
                      setDraft((p) => ({ ...p, homeFaqs: list }));
                    }}
                    placeholder="متن پرسش..."
                    className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-2 text-xs font-semibold"
                  />
                  <textarea
                    rows={2}
                    aria-label={`پاسخ سؤال متداول ${idx + 1}`}
                    value={faq.answer}
                    onChange={(e) => {
                      const list = [...(draft.homeFaqs || [])];
                      list[idx] = { ...faq, answer: e.target.value };
                      setDraft((p) => ({ ...p, homeFaqs: list }));
                    }}
                    placeholder="متن پاسخ..."
                    className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Help Center FAQs */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-main)]">
                  سوالات مرکز راهنما و پشتیبانی ({(draft.helpCenterTexts?.helpFaqs || []).length} مورد)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  const item: HelpFaqItem = {
                    id: `help_faq_${Date.now()}`,
                    category: 'returns',
                    question: 'پرسش جدید مرکز راهنما',
                    answer: 'پاسخ کامل گُردیه.',
                    enabled: true,
                  };
                  setDraft((p) => ({
                    ...p,
                    helpCenterTexts: {
                      ...p.helpCenterTexts!,
                      helpFaqs: [...(p.helpCenterTexts?.helpFaqs || []), item],
                    },
                  }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن سوال راهنما</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.helpCenterTexts?.helpFaqs || []).map((faq, idx) => (
                <div key={faq.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label={`دسته‌بندی سؤال متداول ${idx + 1}`}
                      value={faq.category}
                      onChange={(e) => {
                        const list = [...(draft.helpCenterTexts?.helpFaqs || [])];
                        list[idx] = { ...faq, category: e.target.value as HelpFaqItem['category'] };
                        setDraft((p) => ({
                          ...p,
                          helpCenterTexts: { ...p.helpCenterTexts!, helpFaqs: list },
                        }));
                      }}
                      className="rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1 text-xs"
                    >
                      <option value="returns">تست و تعویض (returns)</option>
                      <option value="payment">پرداخت شاپرک (payment)</option>
                      <option value="shipping">ارسال و تحویل (shipping)</option>
                      <option value="guarantee">ضمانت و کیفیت (guarantee)</option>
                    </select>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const list = [...(draft.helpCenterTexts?.helpFaqs || [])];
                          list[idx] = { ...faq, enabled: faq.enabled === false };
                          setDraft((p) => ({
                            ...p,
                            helpCenterTexts: { ...p.helpCenterTexts!, helpFaqs: list },
                          }));
                        }}
                        className="px-2.5 py-1 rounded border border-[var(--border-color)] text-[11px] cursor-pointer"
                      >
                        {faq.enabled === false ? 'مخفی' : 'فعال'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            helpCenterTexts: {
                              ...p.helpCenterTexts!,
                              helpFaqs: (p.helpCenterTexts?.helpFaqs || []).filter((_, i) => i !== idx),
                            },
                          }))
                        }
                        className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    aria-label={`سؤال متداول ${idx + 1}`}
                    value={faq.question}
                    onChange={(e) => {
                      const list = [...(draft.helpCenterTexts?.helpFaqs || [])];
                      list[idx] = { ...faq, question: e.target.value };
                      setDraft((p) => ({ ...p, helpCenterTexts: { ...p.helpCenterTexts!, helpFaqs: list } }));
                    }}
                    className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-2 text-xs font-semibold"
                  />
                  <textarea
                    rows={2}
                    aria-label={`پاسخ سؤال متداول ${idx + 1}`}
                    value={faq.answer}
                    onChange={(e) => {
                      const list = [...(draft.helpCenterTexts?.helpFaqs || [])];
                      list[idx] = { ...faq, answer: e.target.value };
                      setDraft((p) => ({ ...p, helpCenterTexts: { ...p.helpCenterTexts!, helpFaqs: list } }));
                    }}
                    className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 5: CATALOG & PRODUCT DETAIL TEXTS
         ===================================================================== */}
      {activeSection === 'catalog' && (
        <div className="space-y-4">
          {renderFieldGrid('متون صفحه کاتالوگ و دسته‌بندی‌ها', 'catalogTexts', INITIAL_SITE_CONFIG.catalogTexts!, CATALOG_FIELDS)}
          {renderFieldGrid('متون صفحه جزئیات محصول و جعبه تست', 'productDetailTexts', INITIAL_SITE_CONFIG.productDetailTexts!, PRODUCT_DETAIL_FIELDS)}
        </div>
      )}

      {/* =====================================================================
          TAB 6: BLOG, HELP CENTER, CHECKOUT & DASHBOARD TEXTS
         ===================================================================== */}
      {activeSection === 'pages' && (
        <div className="space-y-4">
          {renderFieldGrid('متون صفحه مجله و بلاگ', 'blogTexts', INITIAL_SITE_CONFIG.blogTexts!, BLOG_FIELDS)}
          {renderFieldGrid('متون صفحه مرکز راهنما و پیگیری سفارش', 'helpCenterTexts', INITIAL_SITE_CONFIG.helpCenterTexts!, HELP_CENTER_FIELDS)}
          {renderFieldGrid('متون سبد خرید و تسویه‌حساب', 'checkoutTexts', INITIAL_SITE_CONFIG.checkoutTexts!, CHECKOUT_FIELDS)}
          {renderFieldGrid('متون پنل کاربری مشتری', 'dashboardTexts', INITIAL_SITE_CONFIG.dashboardTexts!, DASHBOARD_FIELDS)}
        </div>
      )}

      {/* =====================================================================
          TAB 7: FOOTER, CONTACT, LINKS & TRUST TILES
         ===================================================================== */}
      {activeSection === 'footer' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            {renderTopLevelField('توضیح درباره گُردیه در فوتر', 'footerAbout', true)}
            {renderTopLevelField('تلفن پشتیبانی', 'contactPhone', false, 'ltr')}
            {renderTopLevelField('ایمیل پشتیبانی', 'contactEmail', false, 'ltr')}
            {renderTopLevelField('ساعات پاسخگویی', 'supportHours')}
            {renderTopLevelField('نشانی فروشگاه', 'contactAddress', true)}
            {renderTopLevelField('اینستاگرام', 'instagramHandle', false, 'ltr')}
            {renderTopLevelField('تلگرام', 'telegramHandle', false, 'ltr')}
            {renderTopLevelField('ایتا', 'eitaaHandle', false, 'ltr')}
          </div>

          {renderFieldGrid('عناوین، خبرنامه و کپی‌رایت فوتر', 'footerTexts', INITIAL_SITE_CONFIG.footerTexts!, FOOTER_TEXT_FIELDS)}

          {/* Footer Quick Links & Guide Links */}
          {(['quickLinks', 'guideLinks'] as const).map((listKey) => {
            const label = listKey === 'quickLinks' ? 'لینک‌های ستون «دسترسی سریع» فوتر' : 'لینک‌های ستون «راهنمای خرید» فوتر';
            const links = draft.footerTexts?.[listKey] || [];
            return (
              <div key={listKey} className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[var(--text-main)]">{label}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      const newItem: FooterLinkItem = {
                        id: `${listKey}_${Date.now()}`,
                        label: 'لینک جدید فوتر',
                        actionType: 'STATIC_PAGE',
                        actionTarget: 'faq',
                        enabled: true,
                      };
                      setDraft((p) => ({
                        ...p,
                        footerTexts: { ...p.footerTexts!, [listKey]: [...links, newItem] },
                      }));
                    }}
                    className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>افزودن لینک</span>
                  </button>
                </div>
                <div className="divide-y divide-[var(--border-color)]">
                  {links.map((item, idx) => (
                    <div key={item.id} className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          aria-label={`عنوان لینک فوتر ${idx + 1} در ${listKey}`}
                          value={item.label}
                          onChange={(e) => {
                            const next = [...links];
                            next[idx] = { ...item, label: e.target.value };
                            setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, [listKey]: next } }));
                          }}
                          className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <select
                          aria-label={`نوع مقصد لینک فوتر ${idx + 1} در ${listKey}`}
                          value={item.actionType}
                          onChange={(e) => {
                            const next = [...links];
                            next[idx] = { ...item, actionType: e.target.value as FooterLinkItem['actionType'] };
                            setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, [listKey]: next } }));
                          }}
                          className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2 py-1.5 text-xs"
                        >
                          <option value="PAGE">صفحه داخلی</option>
                          <option value="CATEGORY">دسته‌بندی</option>
                          <option value="STATIC_PAGE">برگه ثابت</option>
                          <option value="COMPARE">مقایسه کالاها</option>
                          <option value="COOKIE_SETTINGS">تنظیمات کوکی</option>
                          <option value="URL">نشانی دلخواه</option>
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          aria-label={`مقصد لینک فوتر ${idx + 1} در ${listKey}`}
                          value={item.actionTarget || ''}
                          onChange={(e) => {
                            const next = [...links];
                            next[idx] = { ...item, actionTarget: e.target.value };
                            setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, [listKey]: next } }));
                          }}
                          placeholder="مقصد (slug/url)"
                          className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...links];
                            next[idx] = { ...item, enabled: item.enabled === false };
                            setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, [listKey]: next } }));
                          }}
                          className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                        >
                          {item.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = links.filter((_, i) => i !== idx);
                            setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, [listKey]: next } }));
                          }}
                          className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Footer Trust Tiles */}
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-main)]">کاشی‌های اعتماد فوتر (نمادها و درگاه‌ها)</h3>
              <button
                type="button"
                onClick={() => {
                  const tile: FooterTrustTileItem = {
                    id: `ft_${Date.now()}`,
                    title: 'کاشی جدید',
                    subtitle: 'توضیح کوتاه',
                    actionType: 'STATIC_PAGE',
                    actionTarget: 'licenses',
                    enabled: true,
                  };
                  setDraft((p) => ({
                    ...p,
                    footerTexts: { ...p.footerTexts!, trustTiles: [...(p.footerTexts?.trustTiles || []), tile] },
                  }));
                }}
                className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن کاشی اعتماد</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {(draft.footerTexts?.trustTiles || []).map((tile, idx) => (
                <div key={tile.id} className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      aria-label={`عنوان کاشی اعتماد ${idx + 1}`}
                      value={tile.title}
                      onChange={(e) => {
                        const next = [...(draft.footerTexts?.trustTiles || [])];
                        next[idx] = { ...tile, title: e.target.value };
                        setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, trustTiles: next } }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      aria-label={`توضیح کاشی اعتماد ${idx + 1}`}
                      value={tile.subtitle}
                      onChange={(e) => {
                        const next = [...(draft.footerTexts?.trustTiles || [])];
                        next[idx] = { ...tile, subtitle: e.target.value };
                        setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, trustTiles: next } }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      dir="ltr"
                      aria-label={`مسیر یا مقصد کاشی اعتماد ${idx + 1}`}
                      value={tile.actionTarget || ''}
                      onChange={(e) => {
                        const next = [...(draft.footerTexts?.trustTiles || [])];
                        next[idx] = { ...tile, actionTarget: e.target.value };
                        setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, trustTiles: next } }));
                      }}
                      className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...(draft.footerTexts?.trustTiles || [])];
                        next[idx] = { ...tile, enabled: tile.enabled === false };
                        setDraft((p) => ({ ...p, footerTexts: { ...p.footerTexts!, trustTiles: next } }));
                      }}
                      className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                    >
                      {tile.enabled === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          footerTexts: {
                            ...p.footerTexts!,
                            trustTiles: (p.footerTexts?.trustTiles || []).filter((_, i) => i !== idx),
                          },
                        }))
                      }
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 8: CUSTOM SECTION TEXT BLOCKS (ADD / EDIT / DELETE IN ANY SECTION)
         ===================================================================== */}
      {activeSection === 'blocks' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-main)]">
                  باکس‌های متنی اضافی در تمام بخش‌های سایت ({(draft.sectionTextBlocks || []).length} باکس)
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  می‌توانید برای هر نقطه از سایت (صفحه اصلی، کاتالوگ، محصول، بلاگ، راهنما، سبد خرید، پنل کاربر و فوتر) متن یا اطلاعیه دلخواه اضافه، جابجا یا حذف کنید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const blocks = draft.sectionTextBlocks || [];
                  const newBlock: SiteTextBlock = {
                    id: `txtblk_${Date.now()}`,
                    slot: 'HOME_SECTIONS',
                    eyebrow: 'اطلاعیه ویژه',
                    title: 'عنوان باکس متنی جدید',
                    body: 'متن دلخواه خود را اینجا بنویسید. این متن بلافاصله در بخش انتخابی سایت نمایش داده می‌شود.',
                    ctaLabel: '',
                    ctaUrl: '',
                    enabled: true,
                    order: blocks.length,
                  };
                  setDraft((p) => ({ ...p, sectionTextBlocks: [...blocks, newBlock] }));
                }}
                className="px-3.5 py-2 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن متن/باکس جدید</span>
              </button>
            </div>

            {(draft.sectionTextBlocks || []).length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                هنوز باکس متنی اضافی ایجاد نشده است. برای افزودن متن جدید به هر بخش از سایت، دکمه «افزودن متن/باکس جدید» را بزنید.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {(draft.sectionTextBlocks || []).map((block, idx) => (
                  <div key={block.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[var(--accent-text)]">باکس #{idx + 1}</span>
                        <select
                          aria-label={`جایگاه نمایش باکس متنی ${idx + 1}`}
                          value={block.slot}
                          onChange={(e) => {
                            const next = [...(draft.sectionTextBlocks || [])];
                            next[idx] = { ...block, slot: e.target.value as SiteTextSlot };
                            setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                          }}
                          className="rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-2.5 py-1 text-xs font-semibold text-[var(--text-main)]"
                        >
                          {SLOT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              محل نمایش: {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...(draft.sectionTextBlocks || [])];
                              const temp = next[idx - 1];
                              next[idx - 1] = { ...block, order: idx - 1 };
                              next[idx] = { ...temp, order: idx };
                              setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                            }}
                            className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                            title="انتقال به بالا"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {idx < (draft.sectionTextBlocks || []).length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...(draft.sectionTextBlocks || [])];
                              const temp = next[idx + 1];
                              next[idx + 1] = { ...block, order: idx + 1 };
                              next[idx] = { ...temp, order: idx };
                              setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                            }}
                            className="p-1.5 rounded border border-[var(--border-color)] cursor-pointer"
                            title="انتقال به پایین"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...(draft.sectionTextBlocks || [])];
                            next[idx] = { ...block, enabled: block.enabled === false };
                            setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                          }}
                          className="px-2.5 py-1 rounded border border-[var(--border-color)] text-[11px] cursor-pointer"
                        >
                          {block.enabled === false ? 'مخفی' : 'فعال'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              sectionTextBlocks: (p.sectionTextBlocks || []).filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="حذف باکس"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="برچسب بالای تیتر (اختیاری)"
                        aria-label={`برچسب بالایی باکس متنی ${idx + 1}`}
                        value={block.eyebrow || ''}
                        onChange={(e) => {
                          const next = [...(draft.sectionTextBlocks || [])];
                          next[idx] = { ...block, eyebrow: e.target.value };
                          setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                        }}
                        className="rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="عنوان باکس متنی"
                        aria-label={`عنوان باکس متنی ${idx + 1}`}
                        value={block.title}
                        onChange={(e) => {
                          const next = [...(draft.sectionTextBlocks || [])];
                          next[idx] = { ...block, title: e.target.value };
                          setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                        }}
                        className="rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-1.5 text-xs font-bold"
                      />
                      <div className="md:col-span-2">
                        <textarea
                          rows={3}
                          placeholder="متن کامل..."
                          aria-label={`متن باکس متنی ${idx + 1}`}
                          value={block.body}
                          onChange={(e) => {
                            const next = [...(draft.sectionTextBlocks || [])];
                            next[idx] = { ...block, body: e.target.value };
                            setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                          }}
                          className="w-full rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-2 text-xs"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="متن دکمه لینک (اختیاری)"
                        aria-label={`متن دکمه لینک باکس متنی ${idx + 1}`}
                        value={block.ctaLabel || ''}
                        onChange={(e) => {
                          const next = [...(draft.sectionTextBlocks || [])];
                          next[idx] = { ...block, ctaLabel: e.target.value };
                          setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                        }}
                        className="rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="نشانی لینک دکمه (/blog یا https://...)"
                        aria-label={`نشانی دکمه لینک باکس متنی ${idx + 1}`}
                        value={block.ctaUrl || ''}
                        onChange={(e) => {
                          const next = [...(draft.sectionTextBlocks || [])];
                          next[idx] = { ...block, ctaUrl: e.target.value };
                          setDraft((p) => ({ ...p, sectionTextBlocks: next }));
                        }}
                        className="rounded bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
