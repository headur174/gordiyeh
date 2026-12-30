// CMS and Visual Customizer Store for Commerce OS
// Synced with Gordiyeh Content & Tone Guide v3.0

export type SiteTextSlot =
  | 'TOP_BAR'
  | 'HERO_BELOW'
  | 'HOME_SECTIONS'
  | 'FAQ_AFTER'
  | 'CATALOG_TOP'
  | 'PRODUCT_DETAIL'
  | 'BLOG_TOP'
  | 'HELP_CENTER'
  | 'CHECKOUT'
  | 'DASHBOARD'
  | 'FOOTER_TOP';

export interface SiteTextBlock {
  id: string;
  slot: SiteTextSlot;
  eyebrow?: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  enabled: boolean;
  order?: number;
}

export interface SiteNavLink {
  id: string;
  label: string;
  targetType: 'HOME' | 'CATALOG' | 'CATEGORY' | 'BLOG' | 'HELP_CENTER' | 'USER_DASHBOARD' | 'STATIC_PAGE' | 'URL';
  targetValue?: string;
  enabled: boolean;
}

export interface HeroSlideConfig {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  category?: string;
  targetProductId?: string;
  ctaUrl?: string;
  imageUrl: string;
  alt?: string;
  enabled: boolean;
}

export interface SpotlightCardConfig {
  id: string;
  tag: string;
  title: string;
  ctaLabel: string;
  targetProductId?: string;
  category?: string;
  ctaUrl?: string;
  imageUrl: string;
  alt?: string;
  enabled: boolean;
}

export interface CategoryTileConfig {
  id: string;
  name: string;
  slug: string;
  focusLabel: string;
  shortDesc: string;
  ctaLabel?: string;
  imageUrl: string;
  iconKey?: 'laptop' | 'home' | 'tent' | 'leaf' | 'sparkles';
  enabled: boolean;
}

export interface SituationalTileConfig {
  id: string;
  title: string;
  tag: string;
  ctaLabel: string;
  targetProductId?: string;
  category?: string;
  ctaUrl?: string;
  imageUrl: string;
  iconKey?: 'dumbbell' | 'briefcase' | 'car' | 'bed' | 'gamepad' | 'home' | 'sparkles';
  enabled: boolean;
}

export interface HomeFaqItem {
  id: string;
  question: string;
  answer: string;
  actionLabel?: string;
  actionType?: 'STATIC_PAGE' | 'BLOG' | 'CATEGORY' | 'HELP_CENTER' | 'CATALOG' | 'URL';
  actionTarget?: string;
  enabled: boolean;
}

export interface HelpFaqItem {
  id: string;
  category: 'returns' | 'payment' | 'shipping' | 'guarantee';
  question: string;
  answer: string;
  enabled: boolean;
}

export interface FooterLinkItem {
  id: string;
  label: string;
  actionType: 'PAGE' | 'CATEGORY' | 'STATIC_PAGE' | 'COMPARE' | 'COOKIE_SETTINGS' | 'URL';
  actionTarget?: string;
  enabled: boolean;
}

export interface FooterTrustTileItem {
  id: string;
  title: string;
  subtitle: string;
  actionType: 'STATIC_PAGE' | 'URL';
  actionTarget?: string;
  enabled: boolean;
}

export interface HeaderTextsConfig {
  brandEnLabel: string;
  homeNavLabel: string;
  blogNavLabel: string;
  searchPlaceholder: string;
  trendingTitle: string;
  trendingSearches: string[];
  mobileMenuTitle: string;
  allProductsMenuLabel: string;
  blogMenuLabel: string;
  helpMenuLabel: string;
  ordersMenuLabel: string;
  navLinks: SiteNavLink[];
}

export interface HomeSectionsTextsConfig {
  heroSecondaryCtaLabel: string;
  discountsTitle: string;
  discountsSubtitle: string;
  discountsCtaLabel: string;
  categoriesSectionTitle: string;
  categoryViewCtaLabel: string;
  newestTitle: string;
  newestSubtitleAuto: string;
  newestSubtitleManual: string;
  newestCtaLabel: string;
  situationsSectionTitle: string;
  bestsellersTitle: string;
  bestsellersSubtitle: string;
  bestsellersCtaLabel: string;
  blogSectionTitle: string;
  blogSectionCtaLabel: string;
  blogCardReadLabel: string;
  faqEyebrow: string;
  faqTitle: string;
  faqSubtitle: string;
  faqCtaLabel: string;
  consultationEnabled: boolean;
  consultationTitle: string;
  consultationSubtitle: string;
  consultationCtaLabel: string;
}

export interface CatalogTextsConfig {
  breadcrumbHome: string;
  allProductsBreadcrumb: string;
  allProductsTitle: string;
  countSuffix: string;
  allSubcategoriesLabel: string;
  emptyTitle: string;
  emptySubtitle: string;
  emptyResetLabel: string;
  guideHeadingPrefix: string;
  criteriaHeading: string;
}

export interface ProductDetailTextsConfig {
  backLabel: string;
  breadcrumbHome: string;
  testBoxTitle: string;
  testWindowLabel: string;
  coveredLabel: string;
  notCoveredLabel: string;
  defaultWarrantyLabel: string;
  defaultTestNote: string;
  keyFeaturesTitle: string;
  allSpecsButton: string;
  suitableForTitle: string;
  notSuitableForTitle: string;
  usageContextsTitle: string;
  sellerLabel: string;
  inStockLabel: string;
  outOfStockLabel: string;
  addToCartLabel: string;
  specsTabLabel: string;
  reviewTabLabel: string;
  reviewsTabLabel: string;
  relatedProductsTitle: string;
}

export interface BlogTextsConfig {
  breadcrumbHome: string;
  breadcrumbBlog: string;
  backToStoreLabel: string;
  backToBlogLabel: string;
  eyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  searchPlaceholder: string;
  allFilterLabel: string;
  readArticleLabel: string;
  authorBoxPrefix: string;
  authorBioText: string;
  newsletterTitle: string;
  newsletterSubtitle: string;
  newsletterButton: string;
  recentTitle: string;
  spotlightLabel: string;
}

export interface HelpCenterTextsConfig {
  breadcrumbHome: string;
  breadcrumbCurrent: string;
  backToStoreLabel: string;
  eyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  trackingPlaceholder: string;
  trackingButton: string;
  faqSectionTitle: string;
  contactTitle: string;
  contactDescription: string;
  ticketSectionTitle: string;
  ticketSubmitLabel: string;
  helpFaqs: HelpFaqItem[];
}

export interface CheckoutTextsConfig {
  cartStepTitle: string;
  addressStepTitle: string;
  paymentStepTitle: string;
  receiptStepTitle: string;
  emptyCartTitle: string;
  emptyCartSubtitle: string;
  emptyCartCta: string;
  clearCartLabel: string;
}

export interface DashboardTextsConfig {
  pageTitle: string;
  pageSubtitle: string;
  backToHomeLabel: string;
}

export interface FooterTextsConfig {
  newsletterHeading: string;
  newsletterSubtitle: string;
  newsletterPlaceholder: string;
  newsletterButton: string;
  quickLinksTitle: string;
  guideLinksTitle: string;
  socialTitle: string;
  socialBadgePrefix: string;
  safePurchaseTitle: string;
  safePurchaseSubtitle: string;
  copyrightText: string;
  quickLinks: FooterLinkItem[];
  guideLinks: FooterLinkItem[];
  trustTiles: FooterTrustTileItem[];
}

export interface PromoBannerConfig {
  id?: string;
  title: string;
  subtitle: string;
  badge: string;
  tag?: string;
  imageUrl: string;
  linkUrl: string;
  enabled?: boolean;
}

export interface SiteConfig {
  announcementText: string;
  announcementEnabled: boolean;
  announcementBg: string;
  siteName: string;
  siteSlogan: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroBadge?: string;
  heroBannerUrl: string;
  promoBanner1: PromoBannerConfig;
  promoBanner2: PromoBannerConfig;
  extraPromoBanners?: PromoBannerConfig[];
  contactPhone: string;
  contactAddress: string;
  contactEmail: string;
  instagramHandle: string;
  telegramHandle: string;
  eitaaHandle: string;
  footerAbout: string;
  storeName?: string;
  supportPhone?: string;
  supportHours?: string;
  supportEmail?: string;
  trustPillars?: Array<{ id?: string; tag?: string; title: string; text: string; enabled: boolean }>;
  homepageSliders?: {
    showDiscounts: boolean;
    showNewest: boolean;
    showBestsellers: boolean;
    deduplicateMode?: 'auto' | 'manual';
    discountProductIds?: string[];
    newestProductIds?: string[];
    bestsellerProductIds?: string[];
  };
  trustLicenses?: {
    enamadUrl?: string;
    enamadCode?: string;
    zarinpalUrl?: string;
    samandehiUrl?: string;
    unionTitle?: string;
    unionUrl?: string;
  };
  customSections?: CustomStorefrontSection[];
  // Complete site-wide editable, deletable & addable texts
  headerTexts?: HeaderTextsConfig;
  heroSlides?: HeroSlideConfig[];
  spotlightCards?: SpotlightCardConfig[];
  categoryTiles?: CategoryTileConfig[];
  situationalTiles?: SituationalTileConfig[];
  homeSections?: HomeSectionsTextsConfig;
  homeFaqs?: HomeFaqItem[];
  catalogTexts?: CatalogTextsConfig;
  productDetailTexts?: ProductDetailTextsConfig;
  blogTexts?: BlogTextsConfig;
  helpCenterTexts?: HelpCenterTextsConfig;
  checkoutTexts?: CheckoutTextsConfig;
  dashboardTexts?: DashboardTextsConfig;
  footerTexts?: FooterTextsConfig;
  sectionTextBlocks?: SiteTextBlock[];
}

export interface CustomStorefrontSection {
  id: string;
  title: string;
  subtitle?: string;
  kind: 'callout' | 'cards' | 'checklist';
  ctaLabel?: string;
  ctaUrl?: string;
  items: Array<{ title: string; text: string }>;
  enabled: boolean;
  createdAt: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  author: string;
  category: string;
  coverImage: string;
  publishedAt: string;
  date?: string;
  readingTimeMinutes: number;
  tags: string[];
  connectedProductId?: string;
  isAIGenerated: boolean;
  delegationMode: 'FULL_AI' | 'HYBRID_CUSTOM' | 'MANUAL';
  podcastAudioUrl?: string;
  podcastConfig?: import('../types/cms').PodcastConfig;
  coverFrameEnabled?: boolean;
  coverFrameVariant?: import('../types/cms').CoverFrameVariant;
  coverThemePreset?: import('../types/cms').CoverThemePreset;
}

export interface StaticPage {
  id: string;
  slug: string;
  title: string;
  summary: string;
  contentHtml: string;
  content?: string;
  lastUpdated: string;
  noindex?: boolean;
  nofollow?: boolean;
}

export interface CategoryDetail {
  id: string;
  name: string;
  slug: string;
  description: string;
  introText?: string;
  selectionCriteria?: Array<{ title: string; question: string }>;
  icon: string;
  bannerUrl: string;
  itemCount: number;
  subcategories: string[];
  seoTitle: string;
  seoDescription: string;
}

export const INITIAL_HERO_SLIDES: HeroSlideConfig[] = [
  {
    id: 'hero_slide_1',
    badge: 'گجت‌های کاربردی برای خونه، سفر و باشگاه',
    title: 'گجت‌هایی که یه کار روزمره رو راحت‌تر می‌کنن',
    subtitle:
      'برای هر محصول می‌گیم چه مشکلی رو حل می‌کنه، چه کاری از دستش برنمی‌آد و شرایط تست و تعویضش چیه.',
    ctaLabel: 'دیدن محصولات',
    category: 'ALL',
    imageUrl: '',
    alt: 'پروژکتور هوشمند قابل حمل در اتاق خواب',
    enabled: true,
  },
  {
    id: 'hero_slide_2',
    badge: 'برای میز کار و اتاق خواب',
    title: 'چند کاربرد توی یک دستگاه روی میز کار',
    subtitle:
      'G-Lamp اسپیکر بلوتوث، پد شارژ بی‌سیم ۱۵ وات، رقص نور ۲۵۶ رنگ و ساعت دیجیتال رو کنار هم جمع کرده.',
    ctaLabel: 'دیدن G-Lamp',
    category: 'لوازم خانگی هوشمند',
    targetProductId: 'prod_ported_g_lamp',
    imageUrl: '',
    alt: 'چراغ و اسپیکر شارژر بی‌سیم G-Lamp',
    enabled: true,
  },
  {
    id: 'hero_slide_3',
    badge: 'برای باشگاه، محل کار و سفر',
    title: 'شیکر و ماساژور همراه برای تمرین و سفر',
    subtitle:
      'مینی شیکر ۶ تیغه با باتری لیتیومی و شارژ Type-C اسموتی رو همون‌جا آماده می‌کنه؛ کنار ماساژور ضربه‌ای برای رفع خستگی عضله.',
    ctaLabel: 'دیدن گجت‌های باشگاه و سفر',
    category: 'سفر و کمپینگ',
    imageUrl: '',
    alt: 'مینی شیکر شارژی قابل حمل با میوه تازه',
    enabled: true,
  },
];

export const INITIAL_SPOTLIGHT_CARDS: SpotlightCardConfig[] = [
  {
    id: 'spot_1',
    tag: 'برای اتاق خواب و سفر',
    title: 'فیلم رو روی دیوار ببینید',
    ctaLabel: 'دیدن پروژکتور',
    targetProductId: 'prod_ported_projector',
    category: 'کالای دیجیتال',
    imageUrl: '',
    alt: 'پروژکتور قابل حمل مگ‌کیوبیک',
    enabled: true,
  },
  {
    id: 'spot_2',
    tag: 'برای میز کار و اتاق خواب',
    title: 'چند کاربرد، یک دستگاه',
    ctaLabel: 'دیدن G-Lamp',
    targetProductId: 'prod_ported_g_lamp',
    category: 'لوازم خانگی هوشمند',
    imageUrl: '',
    alt: 'چراغ هوشمند و اسپیکر G-Lamp',
    enabled: true,
  },
  {
    id: 'spot_3',
    tag: 'برای باشگاه و سفر',
    title: 'گجت‌های همراه تمرین',
    ctaLabel: 'دیدن گجت‌ها',
    targetProductId: 'prod_ported_shaker',
    category: 'زیبایی و سلامت',
    imageUrl: '',
    alt: 'مینی شیکر شارژی و گجت‌های تمرین',
    enabled: true,
  },
];

export const INITIAL_CATEGORY_TILES: CategoryTileConfig[] = [
  {
    id: 'cat_tile_digital',
    name: 'کالای دیجیتال',
    slug: 'digital',
    focusLabel: 'تصویر، صدا و سرگرمی',
    shortDesc: 'فیلم رو روی دیوار ببینید، سفرتون رو ضبط کنید یا با دسته بازی کنید.',
    ctaLabel: 'مشاهده دسته',
    imageUrl: '',
    iconKey: 'laptop',
    enabled: true,
  },
  {
    id: 'cat_tile_smart_home',
    name: 'لوازم خانگی هوشمند',
    slug: 'smart-home',
    focusLabel: 'کاربردی برای منزل',
    shortDesc: 'نظافت، اسموتی و نور شبانه با دستگاه‌های کوچیک.',
    ctaLabel: 'مشاهده دسته',
    imageUrl: '',
    iconKey: 'home',
    enabled: true,
  },
  {
    id: 'cat_tile_travel',
    name: 'سفر و کمپینگ',
    slug: 'travel-camping',
    focusLabel: 'همراه جاده و کمپ',
    shortDesc: 'قهوه‌ی بدون برق و تشک بادی صندلی عقب ماشین.',
    ctaLabel: 'مشاهده دسته',
    imageUrl: '',
    iconKey: 'tent',
    enabled: true,
  },
  {
    id: 'cat_tile_beauty',
    name: 'زیبایی و سلامت',
    slug: 'beauty-health',
    focusLabel: 'مراقبت و ریکاوری',
    shortDesc: 'پاکسازی سطحی منافذ و ماساژ عضله؛ مراقبت روزمره، نه درمان.',
    ctaLabel: 'مشاهده دسته',
    imageUrl: '',
    iconKey: 'leaf',
    enabled: true,
  },
];

export const INITIAL_SITUATIONAL_TILES: SituationalTileConfig[] = [
  {
    id: 'sit_gym',
    title: 'بعد از باشگاه',
    tag: 'ریکاوری و نوشیدنی',
    ctaLabel: 'دیدن گجت تمرین',
    targetProductId: 'prod_ported_shaker',
    category: 'زیبایی و سلامت',
    imageUrl: '',
    iconKey: 'dumbbell',
    enabled: true,
  },
  {
    id: 'sit_desk',
    title: 'میز کار',
    tag: 'نور و شارژ بی‌سیم',
    ctaLabel: 'مرتب‌سازی میز',
    targetProductId: 'prod_ported_g_lamp',
    category: 'لوازم خانگی هوشمند',
    imageUrl: '',
    iconKey: 'briefcase',
    enabled: true,
  },
  {
    id: 'sit_road',
    title: 'سفر و جاده',
    tag: 'اسپرسو و خواب راحت',
    ctaLabel: 'لوازم سفر',
    category: 'سفر و کمپینگ',
    imageUrl: '',
    iconKey: 'car',
    enabled: true,
  },
  {
    id: 'sit_bedroom',
    title: 'اتاق خواب',
    tag: 'نور شب و کهکشان',
    ctaLabel: 'دیدن چراغ خواب',
    targetProductId: 'prod_ported_astronaut_lamp',
    category: 'لوازم خانگی هوشمند',
    imageUrl: '',
    iconKey: 'bed',
    enabled: true,
  },
  {
    id: 'sit_game',
    title: 'فیلم و بازی',
    tag: 'سینمای خانگی و کنسول',
    ctaLabel: 'دیدن پروژکتور و گیم',
    category: 'کالای دیجیتال',
    imageUrl: '',
    iconKey: 'gamepad',
    enabled: true,
  },
  {
    id: 'sit_clean',
    title: 'خونه تمیزتر',
    tag: 'نظافت هوشمند کف',
    ctaLabel: 'دیدن جارو رباتیک',
    targetProductId: 'prod_ported_robot_vacuum',
    category: 'لوازم خانگی هوشمند',
    imageUrl: '',
    iconKey: 'home',
    enabled: true,
  },
];

export const INITIAL_HOME_FAQS: HomeFaqItem[] = [
  {
    id: 'faq-shipping',
    question: 'سفارشم کی می‌رسه و هزینه ارسال چقدره؟',
    answer:
      'سفارش‌های تهران اگه تا ساعت ۱۵ ثبت بشن، همون روز یا حداکثر روز کاری بعد با پیک هماهنگ‌شده تحویل می‌شن. بقیه‌ی شهرها ظرف ۲۴ ساعت کاری تحویل پست پیشتاز می‌شن و کد رهگیری پیامک می‌شه (معمولاً ۲ تا ۴ روز کاری بعد می‌رسه).',
    actionLabel: 'مشاهده شرایط ارسال و قوانین',
    actionType: 'STATIC_PAGE',
    actionTarget: 'faq',
    enabled: true,
  },
  {
    id: 'faq-warranty',
    question: 'شرایط تست و تعویض کالا چطوره؟',
    answer:
      'مهلت و موارد تحت پوشش تست برای هر محصول فرق می‌کنه و قبل از خرید دقیقاً توی صفحه‌ی همون محصول نوشته شده. در صورت وجود ایراد فنی در مهلت تست، کالا بی‌قیدوشرط با نسخه‌ی آکبند تعویض می‌شه.',
    actionLabel: 'جزئیات تست و تعویض',
    actionType: 'STATIC_PAGE',
    actionTarget: 'faq',
    enabled: true,
  },
  {
    id: 'faq-honesty',
    question: 'چطور بفهمم یه گجت دقیقاً به کار من می‌آد یا نه؟',
    answer:
      'توی صفحه‌ی هر محصول بخش «برای چه کسی نیست» رو نوشتیم تا محدودیت‌های واقعی (مثل نور محیط پروژکتور یا حجم مینی شیکر) رو پیش از خرید بدونید و بر اساس کاربرد واقعی تصمیم بگیرید.',
    actionLabel: 'خواندن راهنمای انتخاب',
    actionType: 'BLOG',
    actionTarget: 'BLOG',
    enabled: true,
  },
  {
    id: 'faq-projector',
    question: 'پروژکتور پرتابل به کامپیوتر یا کابل تصویر نیاز داره؟',
    answer:
      'نه؛ اندروید، وای‌فای و بلوتوث داخلی داره. می‌تونید فیلیمو یا یوتیوب رو مستقیم روی دستگاه اجرا کنید یا تصویر گوشی (آیفون و اندروید) رو بی‌سیم روی دیوار بندازید.',
    actionLabel: 'دیدن کالای دیجیتال',
    actionType: 'CATEGORY',
    actionTarget: 'کالای دیجیتال',
    enabled: true,
  },
  {
    id: 'faq-payment',
    question: 'پرداخت از چه طریقی انجام می‌شه و امنیتش چطوره؟',
    answer:
      'تمامی پرداخت‌ها از درگاه امن شاپرک یا کارت‌به‌کارت تاییدشده انجام می‌شن و بلافاصله بعد از ثبت سفارش، فاکتور و کد پیگیری اختصاصی براتون صادر می‌شه.',
    actionLabel: 'حفظ حریم خصوصی و امنیت',
    actionType: 'STATIC_PAGE',
    actionTarget: 'privacy',
    enabled: true,
  },
];

export const INITIAL_HELP_FAQS: HelpFaqItem[] = [
  {
    id: 'help_ret_1',
    category: 'returns',
    question: 'شرایط تست و تعویض چطوره؟',
    answer:
      'شرایط تست و تعویض هر محصول توی صفحه‌ی خودش (توی «جعبه‌ی تست و تعویض») نوشته شده. اگه توی همون مهلت، ایراد فنی یا مغایرت دیدید با ما تماس بگیرید؛ هماهنگ می‌کنیم بفرستید و جایگزین بفرستیم یا مبلغ رو برگردونیم.',
    enabled: true,
  },
  {
    id: 'help_ret_2',
    category: 'returns',
    question: 'کدام محصول‌ها امکان مرجوعی سلیقه‌ای ندارن؟',
    answer:
      'محصول‌های بهداشتی و مراقبت پوست بعد از باز شدن پلمپ امکان مرجوعی سلیقه‌ای ندارن، اما اگه قبل از باز کردن پلمپ ایراد فیزیکی یا مغایرت داشته باشن حتماً تعویض می‌شن.',
    enabled: true,
  },
  {
    id: 'help_pay_1',
    category: 'payment',
    question: 'پرداخت چطور انجام می‌شه؟',
    answer: 'پرداخت اینترنتی از طریق درگاه بانکی شاپرک و با همه‌ی کارت‌های عضو شتاب انجام می‌شه.',
    enabled: true,
  },
  {
    id: 'help_pay_2',
    category: 'payment',
    question: 'اگه پول کم شد ولی سفارش ثبت نشد چی کار کنم؟',
    answer:
      'مبلغ معمولاً ظرف ۷۲ ساعت کاری توسط بانک برگردونده می‌شه. اگر برنگشت، کد پیگیری تراکنش رو به ایمیل support@gordiyeh.ir یا از طریق فرم ارسال پیام همین صفحه بفرستید.',
    enabled: true,
  },
  {
    id: 'help_ship_1',
    category: 'shipping',
    question: 'سفارش‌ها چطور و چه زمانی ارسال می‌شن؟',
    answer:
      'تهران با پیک و سایر شهرها با پست پیشتاز ارسال می‌شن. کد پیگیری بلافاصله بعد از تحویل به پیک یا پست براتون ارسال می‌شه.',
    enabled: true,
  },
  {
    id: 'help_ship_2',
    category: 'shipping',
    question: 'فروش حضوری دارید؟',
    answer:
      'نه، فقط آنلاین می‌فروشیم تا هزینه‌ی اجاره مغازه روی قیمت محصول نیاد و بتونیم منصفانه بفروشیم.',
    enabled: true,
  },
  {
    id: 'help_guar_1',
    category: 'guarantee',
    question: 'تست سلامت و کیفیت محصول‌ها چطوره؟',
    answer:
      'قبل از ارسال هر بسته، محتویات و اقلام همراه چک می‌شن تا محصول بدون نقص و مطابق مشخصات صفحه‌ی خودش به دستتون برسه.',
    enabled: true,
  },
];

export const INITIAL_NAV_LINKS: SiteNavLink[] = [
  { id: 'nav_cat_1', label: 'کالای دیجیتال', targetType: 'CATEGORY', targetValue: 'کالای دیجیتال', enabled: true },
  { id: 'nav_cat_2', label: 'لوازم خانگی هوشمند', targetType: 'CATEGORY', targetValue: 'لوازم خانگی هوشمند', enabled: true },
  { id: 'nav_cat_3', label: 'سفر و کمپینگ', targetType: 'CATEGORY', targetValue: 'سفر و کمپینگ', enabled: true },
  { id: 'nav_cat_4', label: 'زیبایی و سلامت', targetType: 'CATEGORY', targetValue: 'زیبایی و سلامت', enabled: true },
];

export const INITIAL_FOOTER_QUICK_LINKS: FooterLinkItem[] = [
  { id: 'fq_home', label: 'صفحه اصلی', actionType: 'PAGE', actionTarget: 'HOME', enabled: true },
  { id: 'fq_cat', label: 'دسته‌بندی محصولات', actionType: 'CATEGORY', actionTarget: 'ALL', enabled: true },
  { id: 'fq_deals', label: 'پیشنهادهای ویژه', actionType: 'CATEGORY', actionTarget: 'DISCOUNTS', enabled: true },
  { id: 'fq_blog', label: 'راهنمای انتخاب و مجله', actionType: 'PAGE', actionTarget: 'BLOG', enabled: true },
  { id: 'fq_contact', label: 'تماس با ما', actionType: 'STATIC_PAGE', actionTarget: 'contact', enabled: true },
];

export const INITIAL_FOOTER_GUIDE_LINKS: FooterLinkItem[] = [
  { id: 'fg_orders', label: 'پیگیری سفارش‌ها', actionType: 'PAGE', actionTarget: 'USER_DASHBOARD', enabled: true },
  { id: 'fg_terms', label: 'شرایط استفاده و قوانین خرید', actionType: 'STATIC_PAGE', actionTarget: 'terms', enabled: true },
  { id: 'fg_faq', label: 'پرسش‌های متداول', actionType: 'STATIC_PAGE', actionTarget: 'faq', enabled: true },
  { id: 'fg_privacy', label: 'حریم خصوصی و امنیت اطلاعات', actionType: 'STATIC_PAGE', actionTarget: 'privacy', enabled: true },
  { id: 'fg_cookies', label: 'سیاست کوکی‌ها', actionType: 'STATIC_PAGE', actionTarget: 'cookies', enabled: true },
  { id: 'fg_cookie_prefs', label: 'تنظیمات کوکی‌ها', actionType: 'COOKIE_SETTINGS', actionTarget: '', enabled: true },
  { id: 'fg_compare', label: 'مقایسه‌ی محصول‌ها', actionType: 'COMPARE', actionTarget: '', enabled: true },
  { id: 'fg_about', label: 'درباره گُردیه', actionType: 'STATIC_PAGE', actionTarget: 'about-us', enabled: true },
  { id: 'fg_licenses', label: 'مجوزها و نمادهای اعتماد', actionType: 'STATIC_PAGE', actionTarget: 'licenses', enabled: true },
];

export const INITIAL_FOOTER_TRUST_TILES: FooterTrustTileItem[] = [
  { id: 'ft_licenses', title: 'مجوزها و نمادها', subtitle: 'اینماد • زرین‌پال', actionType: 'STATIC_PAGE', actionTarget: 'licenses', enabled: true },
  { id: 'ft_shaparak', title: 'درگاه شاپرک', subtitle: 'SHAPARAK', actionType: 'URL', actionTarget: 'https://shaparak.ir', enabled: true },
  { id: 'ft_shetab', title: 'شبکه شتاب', subtitle: 'SHETAB', actionType: 'URL', actionTarget: 'https://www.cbi.ir', enabled: true },
  { id: 'ft_c2c', title: 'کارت‌به‌کارت امن', subtitle: 'تأیید و پیگیری آنی', actionType: 'STATIC_PAGE', actionTarget: 'faq', enabled: true },
];

export const INITIAL_SITE_CONFIG: SiteConfig = {
  announcementText: 'شرایط تست و تعویض هر محصول توی صفحه‌ی خودش نوشته شده؛ قبل از خرید می‌بینیدش.',
  announcementEnabled: true,
  announcementBg: 'from-[#1E4635] to-[#182B22]',
  siteName: 'گُردیه (GORDIYEH)',
  storeName: 'گُردیه',
  siteSlogan: 'فروشگاه گجت‌های کاربردی برای خونه، سفر و باشگاه',
  heroBadge: 'گجت‌های کاربردی برای خونه، سفر و باشگاه',
  heroHeadline: 'گجت‌هایی که یه کار روزمره رو راحت‌تر می‌کنن',
  heroSubheadline: 'برای هر محصول می‌گیم چه مشکلی رو حل می‌کنه، چه کاری از دستش برنمی‌آد و شرایط تست و تعویضش چیه.',
  heroBannerUrl: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=1400&q=75&fm=webp',
  promoBanner1: {
    title: 'سینمای خونگی روی دیوار و سقف',
    subtitle: 'پروژکتور مگ‌کیوبیک با وای‌فای و اندروید ۱۱ برای اتاق کم‌نور',
    badge: 'برای اتاق خواب و سفر',
    imageUrl: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp',
    linkUrl: '/product/portable-smart-projector',
    enabled: true,
  },
  promoBanner2: {
    title: 'یه دستگاه به‌جای چند کابل روی میز',
    subtitle: 'G-Lamp با اسپیکر بلوتوث، پد شارژ بی‌سیم ۱۵ وات و ساعت دیجیتال',
    badge: 'برای میز کار و اتاق خواب',
    imageUrl: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp',
    linkUrl: '/product/g-lamp-smart-speaker',
    enabled: true,
  },
  extraPromoBanners: [],
  contactPhone: '۰۹۹۸۱۰۶۲۱۰',
  contactAddress: 'تهران، بلوار کشاورز، خیابان وصال شیرازی',
  contactEmail: 'support@gordiyeh.ir',
  supportHours: 'شنبه تا چهارشنبه ۹ تا ۱۹، پنج‌شنبه ۹ تا ۱۴',
  instagramHandle: 'به‌زودی',
  telegramHandle: 'به‌زودی',
  eitaaHandle: 'به‌زودی',
  footerAbout: 'ما اینجا هستیم تا با معرفی محصولات کاربردی و توضیح صادقانه، زندگی روزمره‌تون رو ساده‌تر کنیم.',
  homepageSliders: {
    showDiscounts: true,
    showNewest: true,
    showBestsellers: false,
    deduplicateMode: 'auto',
    discountProductIds: [],
    newestProductIds: [],
    bestsellerProductIds: [],
  },
  trustPillars: [
    { id: 'tp_1', tag: 'تهران و سراسر ایران', title: 'ارسال با رهگیری', text: 'سفارش‌های تهران با پیک و بقیه‌ی شهرها با پست پیشتاز و کد رهگیری ارسال می‌شن.', enabled: true },
    { id: 'tp_2', tag: 'بی‌قیدوشرط در ایراد فنی', title: 'تست و تعویض شفاف', text: 'مهلت و شرایطش برای هر محصول جدا و توی صفحه‌ی خودش نوشته شده.', enabled: true },
    { id: 'tp_3', tag: 'شفافیت پیش از خرید', title: 'توضیح صادقانه', text: 'برای هر محصول می‌نویسیم برای چه کسی مناسبه و برای چه کسی نیست.', enabled: true },
    { id: 'tp_4', tag: 'پاسخ‌گویی واقعی', title: 'پرداخت و پشتیبانی', text: 'پرداخت از درگاه شاپرکی انجام می‌شه و برای راهنمایی می‌تونید با پشتیبانی تماس بگیرید.', enabled: true },
  ],
  trustLicenses: {
    enamadUrl: '',
    enamadCode: '',
    zarinpalUrl: '',
    samandehiUrl: '',
    unionTitle: '',
    unionUrl: '',
  },
  customSections: [],
  headerTexts: {
    brandEnLabel: 'GORDIYEH',
    homeNavLabel: 'خانه',
    blogNavLabel: 'مجله',
    searchPlaceholder: 'جستجوی محصول: پروژکتور، مینی شیکر، G-Lamp، ماساژور...',
    trendingTitle: 'جستجوهای پرکاربرد',
    trendingSearches: ['پروژکتور هوشمند', 'G-Lamp', 'مینی شیکر شارژی', 'ماساژور تفنگی', 'دسته بازی بی‌سیم', 'جارو رباتیک'],
    mobileMenuTitle: 'صفحه‌ی اصلی',
    allProductsMenuLabel: 'همه‌ی محصولات و تخفیف‌ها',
    blogMenuLabel: 'مجله و راهنمای انتخاب',
    helpMenuLabel: 'پشتیبانی و تست و تعویض',
    ordersMenuLabel: 'سفارش‌های من',
    navLinks: INITIAL_NAV_LINKS,
  },
  heroSlides: INITIAL_HERO_SLIDES,
  spotlightCards: INITIAL_SPOTLIGHT_CARDS,
  categoryTiles: INITIAL_CATEGORY_TILES,
  situationalTiles: INITIAL_SITUATIONAL_TILES,
  homeSections: {
    heroSecondaryCtaLabel: 'راهنمای انتخاب',
    discountsTitle: 'کالاهای دارای تخفیف',
    discountsSubtitle: 'تخفیف‌های فعال روی کاتالوگ گُردیه',
    discountsCtaLabel: 'دیدن همه‌ی تخفیف‌ها',
    categoriesSectionTitle: 'دسته‌ها',
    categoryViewCtaLabel: 'مشاهده دسته',
    newestTitle: 'تازه‌ترین‌ها',
    newestSubtitleAuto: 'جدیدترین محصول‌های اضافه‌شده به فروشگاه بدون تکرار',
    newestSubtitleManual: 'جدیدترین و منتخب محصول‌های اضافه‌شده به فروشگاه',
    newestCtaLabel: 'دیدن همه‌ی محصول‌ها',
    situationsSectionTitle: 'امروز دنبال چه کاری هستید؟',
    bestsellersTitle: 'پرفروش‌ترین‌ها',
    bestsellersSubtitle: 'محبوب‌ترین گجت‌های انتخاب‌شده توسط خریداران گُردیه',
    bestsellersCtaLabel: 'دیدن همه‌ی پرفروش‌ها',
    blogSectionTitle: 'قبل از خرید بخونید',
    blogSectionCtaLabel: 'دیدن همه‌ی راهنماها',
    blogCardReadLabel: 'خواندن راهنما',
    faqEyebrow: 'پیش از ثبت سفارش',
    faqTitle: 'سؤال‌های رایج',
    faqSubtitle: 'پاسخ شفاف و سریع درباره نحوه ارسال، شرایط تست و تعویض، پرداخت امن و کاربرد واقعی گجت‌های گُردیه.',
    faqCtaLabel: 'مرکز راهنما و پرسش‌ها',
    consultationEnabled: true,
    consultationTitle: 'پاسخ سؤالتان را پیدا نکردید یا بین دو گجت مردد هستید؟',
    consultationSubtitle: 'پیش از خرید با پشتیبانی واقعی گُردیه تماس بگیرید تا کاربرد و محدودیت هر مدل را صادقانه بررسی کنیم.',
    consultationCtaLabel: 'راهنمای خرید و تست کالا',
  },
  homeFaqs: INITIAL_HOME_FAQS,
  catalogTexts: {
    breadcrumbHome: 'فروشگاه گُردیه',
    allProductsBreadcrumb: 'همه کالاها',
    allProductsTitle: 'همه‌ی محصول‌های گُردیه',
    countSuffix: 'کالای آماده بررسی',
    allSubcategoriesLabel: 'همه زیرشاخه‌ها',
    emptyTitle: 'محصولی با این فیلترها پیدا نشد',
    emptySubtitle: 'فیلترها یا عبارت جستجو رو تغییر بدید.',
    emptyResetLabel: 'پاک کردن فیلترها',
    guideHeadingPrefix: 'راهنمای خرید در دسته‌ی',
    criteriaHeading: 'سه معیار انتخاب',
  },
  productDetailTexts: {
    backLabel: 'برگشت',
    breadcrumbHome: 'فروشگاه گُردیه',
    testBoxTitle: 'جعبه‌ی تست و تعویض گُردیه',
    testWindowLabel: 'مهلت تست:',
    coveredLabel: 'شامل چه چیزهایی می‌شه:',
    notCoveredLabel: 'شامل چه چیزهایی نمی‌شه:',
    defaultWarrantyLabel: 'مهلت تست سلامت فنی و اصالت کالا',
    defaultTestNote: 'تمامی کالاهای گُردیه پیش از ارسال از نظر سلامت ظاهری و عملکرد فنی بررسی می‌شوند و در صورت وجود نقص فنی در مهلت تست تعویض می‌گردند.',
    keyFeaturesTitle: 'ویژگی‌های کلیدی:',
    allSpecsButton: 'مشاهده همه مشخصات',
    suitableForTitle: 'برای چه کسی مناسبه؟',
    notSuitableForTitle: 'برای چه کسی مناسب نیست؟',
    usageContextsTitle: 'کجا به کارتون می‌آد:',
    sellerLabel: 'فروشنده: گُردیه',
    inStockLabel: 'موجود در انبار',
    outOfStockLabel: 'ناموجود',
    addToCartLabel: 'افزودن به سبد خرید',
    specsTabLabel: 'مشخصات فنی',
    reviewTabLabel: 'نقد و بررسی تخصصی',
    reviewsTabLabel: 'دیدگاه خریداران',
    relatedProductsTitle: 'محصول‌های مشابه',
  },
  blogTexts: {
    breadcrumbHome: 'فروشگاه گُردیه',
    breadcrumbBlog: 'مجله گُردیه',
    backToStoreLabel: 'برگشت به فروشگاه',
    backToBlogLabel: 'برگشت به همه‌ی مقاله‌های مجله',
    eyebrow: 'مجله و راهنمای انتخاب گُردیه',
    heroTitle: 'بلاگ گُردیه',
    heroSubtitle: 'راهنمای خرید و یادداشت‌های واقعی قبل از خرید گجت؛ عددها و محدودیت‌ها رو ساده و بی‌اغراق می‌نویسیم.',
    searchPlaceholder: 'جستجو توی مقاله‌ها و راهنماها...',
    allFilterLabel: 'همه‌ی مقاله‌ها',
    readArticleLabel: 'خواندن مقاله',
    authorBoxPrefix: 'درباره نویسنده:',
    authorBioText: 'تحریریه تخصصی گُردیه با تست عملی گجت‌ها و بررسی دقیق مشخصات واقعی و محدودیت‌های استفاده، به شما کمک می‌کند پیش از خرید تصمیم مطمئن‌تری بگیرید.',
    newsletterTitle: 'خبرنامه مجله گُردیه',
    newsletterSubtitle: 'خلاصه بررسی‌ها و راهنماهای تازه',
    newsletterButton: 'عضویت در خبرنامه',
    recentTitle: 'تازه‌های مجله گُردیه',
    spotlightLabel: 'پیشنهاد بررسی گُردیه',
  },
  helpCenterTexts: {
    breadcrumbHome: 'صفحه اصلی گُردیه',
    breadcrumbCurrent: 'راهنما و پیگیری سفارش',
    backToStoreLabel: 'برگشت به فروشگاه',
    eyebrow: 'پشتیبانی و پیگیری سفارش',
    heroTitle: 'راهنما، شرایط تست و پیگیری سفارش',
    heroSubtitle: 'شماره سفارشتون رو وارد کنید یا پاسخ سؤال‌های رایج درباره ارسال، پرداخت شاپرک و شرایط تست و تعویض رو بخونید.',
    trackingPlaceholder: 'شماره سفارش یا کد تیکت (مثلاً ORD-90214 یا TKT-12345)...',
    trackingButton: 'پیگیری سفارش',
    faqSectionTitle: 'سؤال‌های متداول',
    contactTitle: 'تماس با پشتیبانی گُردیه',
    contactDescription: 'شنبه تا چهارشنبه ۹ تا ۱۹ و پنج‌شنبه ۹ تا ۱۴ پاسخ‌گوی شما هستیم. پیام‌های بعد از ساعت کاری صبح روز کاری بعد پیگیری می‌شن.',
    ticketSectionTitle: 'ارسال پیام به پشتیبانی',
    ticketSubmitLabel: 'ارسال پیام',
    helpFaqs: INITIAL_HELP_FAQS,
  },
  checkoutTexts: {
    cartStepTitle: 'سبد خرید',
    addressStepTitle: 'اطلاعات ارسال',
    paymentStepTitle: 'تأیید و پرداخت شاپرک',
    receiptStepTitle: 'رسید سفارش و کد پیگیری',
    emptyCartTitle: 'سبد خریدتون الان خالیه.',
    emptyCartSubtitle: 'می‌تونید از بین دسته‌ها و محصول‌ها گزینه‌ی مناسب خودتون رو انتخاب کنید.',
    emptyCartCta: 'دیدن همه‌ی محصول‌ها',
    clearCartLabel: 'خالی کردن سبد',
  },
  dashboardTexts: {
    pageTitle: 'حساب خریدار و پیگیری سفارش‌ها',
    pageSubtitle: 'سفارش‌ها، تاریخچه گفت‌وگوها، نشانی‌ها و تنظیمات حریم خصوصی',
    backToHomeLabel: 'برگشت به فروشگاه',
  },
  footerTexts: {
    newsletterHeading: 'با جدیدترین تخفیف‌ها، اول باخبر شوید!',
    newsletterSubtitle: 'اطلاع از پیشنهادهای ویژه و کالاهای جدید بدون ایمیل اضافی.',
    newsletterPlaceholder: 'ایمیل شما...',
    newsletterButton: 'عضویت',
    quickLinksTitle: 'دسترسی سریع',
    guideLinksTitle: 'راهنمای خرید',
    socialTitle: 'ارتباط مستقیم و شبکه‌های اجتماعی',
    socialBadgePrefix: 'شبکه‌های اجتماعی:',
    safePurchaseTitle: 'خرید امن و مطمئن',
    safePurchaseSubtitle: 'حفظ حریم خصوصی و مدیریت داده‌ها',
    copyrightText: 'کلیه حقوق این سایت متعلق به فروشگاه گُردیه است.',
    quickLinks: INITIAL_FOOTER_QUICK_LINKS,
    guideLinks: INITIAL_FOOTER_GUIDE_LINKS,
    trustTiles: INITIAL_FOOTER_TRUST_TILES,
  },
  sectionTextBlocks: [],
};

export const SITE_CONFIG_STORAGE_KEY = 'commerce_os_site_config';
export const SITE_CONFIG_UPDATED_EVENT = 'commerce_os_site_config_updated';

/** Strictly validate URLs so unsafe schemes (javascript:, data:, vbscript:) cannot be stored or rendered. */
export function sanitizeSiteConfigUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Allow relative internal paths (single leading slash, not //)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 1000);
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('tel:') ||
    lower.startsWith('mailto:')
  ) {
    return trimmed.slice(0, 1000);
  }
  return '';
}

function clampString(val: unknown, fallback: string, maxLen = 4000): string {
  if (typeof val === 'string') return val.slice(0, maxLen);
  return fallback;
}

function clampOptionalString(val: unknown, maxLen = 4000): string | undefined {
  if (typeof val === 'string') return val.slice(0, maxLen);
  return undefined;
}

export function pickSiteText(value: string | undefined, fallback: string): string {
  return value !== undefined ? value : fallback;
}

export function mergeSiteConfig(raw: any): SiteConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return INITIAL_SITE_CONFIG;
  }

  const pickLegacyOrValue = (val: unknown, legacyMatches: string[], fallback: string): string => {
    if (typeof val !== 'string') return fallback;
    if (legacyMatches.includes(val)) return fallback;
    return val;
  };

  const mergedHeader: HeaderTextsConfig = {
    ...INITIAL_SITE_CONFIG.headerTexts!,
    ...(raw.headerTexts && typeof raw.headerTexts === 'object' ? raw.headerTexts : {}),
    trendingSearches: Array.isArray(raw.headerTexts?.trendingSearches)
      ? raw.headerTexts.trendingSearches.filter((x: unknown): x is string => typeof x === 'string').slice(0, 20)
      : INITIAL_SITE_CONFIG.headerTexts!.trendingSearches,
    navLinks: Array.isArray(raw.headerTexts?.navLinks)
      ? raw.headerTexts.navLinks
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 20)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `nav_${idx}`),
            label: clampString(x.label, ''),
            targetType: x.targetType || 'CATEGORY',
            targetValue: x.targetType === 'URL' ? sanitizeSiteConfigUrl(x.targetValue) : clampOptionalString(x.targetValue, 300),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.headerTexts!.navLinks,
  };

  const mergedHomeSections: HomeSectionsTextsConfig = {
    ...INITIAL_SITE_CONFIG.homeSections!,
    ...(raw.homeSections && typeof raw.homeSections === 'object' ? raw.homeSections : {}),
  };

  const mergedCatalogTexts: CatalogTextsConfig = {
    ...INITIAL_SITE_CONFIG.catalogTexts!,
    ...(raw.catalogTexts && typeof raw.catalogTexts === 'object' ? raw.catalogTexts : {}),
  };

  const mergedProductDetailTexts: ProductDetailTextsConfig = {
    ...INITIAL_SITE_CONFIG.productDetailTexts!,
    ...(raw.productDetailTexts && typeof raw.productDetailTexts === 'object' ? raw.productDetailTexts : {}),
  };

  const mergedBlogTexts: BlogTextsConfig = {
    ...INITIAL_SITE_CONFIG.blogTexts!,
    ...(raw.blogTexts && typeof raw.blogTexts === 'object' ? raw.blogTexts : {}),
  };

  const mergedHelpCenterTexts: HelpCenterTextsConfig = {
    ...INITIAL_SITE_CONFIG.helpCenterTexts!,
    ...(raw.helpCenterTexts && typeof raw.helpCenterTexts === 'object' ? raw.helpCenterTexts : {}),
    helpFaqs: Array.isArray(raw.helpCenterTexts?.helpFaqs)
      ? raw.helpCenterTexts.helpFaqs
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 60)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `help_faq_${idx}`),
            category: ['returns', 'payment', 'shipping', 'guarantee'].includes(x.category) ? x.category : 'returns',
            question: clampString(x.question, ''),
            answer: clampString(x.answer, ''),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.helpCenterTexts!.helpFaqs,
  };

  const mergedCheckoutTexts: CheckoutTextsConfig = {
    ...INITIAL_SITE_CONFIG.checkoutTexts!,
    ...(raw.checkoutTexts && typeof raw.checkoutTexts === 'object' ? raw.checkoutTexts : {}),
  };

  const mergedDashboardTexts: DashboardTextsConfig = {
    ...INITIAL_SITE_CONFIG.dashboardTexts!,
    ...(raw.dashboardTexts && typeof raw.dashboardTexts === 'object' ? raw.dashboardTexts : {}),
  };

  const mergedFooterTexts: FooterTextsConfig = {
    ...INITIAL_SITE_CONFIG.footerTexts!,
    ...(raw.footerTexts && typeof raw.footerTexts === 'object' ? raw.footerTexts : {}),
    quickLinks: Array.isArray(raw.footerTexts?.quickLinks)
      ? raw.footerTexts.quickLinks
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 30)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `fq_${idx}`),
            label: clampString(x.label, ''),
            actionType: x.actionType || 'PAGE',
            actionTarget: x.actionType === 'URL' ? sanitizeSiteConfigUrl(x.actionTarget) : clampOptionalString(x.actionTarget, 300),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.footerTexts!.quickLinks,
    guideLinks: Array.isArray(raw.footerTexts?.guideLinks)
      ? raw.footerTexts.guideLinks
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 30)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `fg_${idx}`),
            label: clampString(x.label, ''),
            actionType: x.actionType || 'STATIC_PAGE',
            actionTarget: x.actionType === 'URL' ? sanitizeSiteConfigUrl(x.actionTarget) : clampOptionalString(x.actionTarget, 300),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.footerTexts!.guideLinks,
    trustTiles: Array.isArray(raw.footerTexts?.trustTiles)
      ? raw.footerTexts.trustTiles
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 12)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `ft_${idx}`),
            title: clampString(x.title, ''),
            subtitle: clampString(x.subtitle, ''),
            actionType: x.actionType === 'URL' ? 'URL' : 'STATIC_PAGE',
            actionTarget: x.actionType === 'URL' ? sanitizeSiteConfigUrl(x.actionTarget) : clampOptionalString(x.actionTarget, 300),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.footerTexts!.trustTiles,
  };

  return {
    ...INITIAL_SITE_CONFIG,
    ...raw,
    announcementText: clampString(raw.announcementText, INITIAL_SITE_CONFIG.announcementText),
    announcementEnabled: typeof raw.announcementEnabled === 'boolean' ? raw.announcementEnabled : INITIAL_SITE_CONFIG.announcementEnabled,
    siteName: clampString(raw.siteName, INITIAL_SITE_CONFIG.siteName, 200),
    storeName: clampString(raw.storeName, INITIAL_SITE_CONFIG.storeName || 'گُردیه', 200),
    siteSlogan: clampString(raw.siteSlogan, INITIAL_SITE_CONFIG.siteSlogan, 500),
    heroBadge: typeof raw.heroBadge === 'string' ? clampString(raw.heroBadge, '') : INITIAL_SITE_CONFIG.heroBadge,
    heroHeadline: clampString(raw.heroHeadline, INITIAL_SITE_CONFIG.heroHeadline, 500),
    heroSubheadline: clampString(raw.heroSubheadline, INITIAL_SITE_CONFIG.heroSubheadline, 1500),
    heroBannerUrl: raw.heroBannerUrl !== undefined ? sanitizeSiteConfigUrl(raw.heroBannerUrl) : INITIAL_SITE_CONFIG.heroBannerUrl,
    promoBanner1: {
      ...INITIAL_SITE_CONFIG.promoBanner1,
      ...(raw.promoBanner1 && typeof raw.promoBanner1 === 'object' ? raw.promoBanner1 : {}),
      imageUrl: raw.promoBanner1?.imageUrl !== undefined ? sanitizeSiteConfigUrl(raw.promoBanner1.imageUrl) : INITIAL_SITE_CONFIG.promoBanner1.imageUrl,
      linkUrl: raw.promoBanner1?.linkUrl !== undefined ? sanitizeSiteConfigUrl(raw.promoBanner1.linkUrl) : INITIAL_SITE_CONFIG.promoBanner1.linkUrl,
      enabled: raw.promoBanner1?.enabled !== false,
    },
    promoBanner2: {
      ...INITIAL_SITE_CONFIG.promoBanner2,
      ...(raw.promoBanner2 && typeof raw.promoBanner2 === 'object' ? raw.promoBanner2 : {}),
      imageUrl: raw.promoBanner2?.imageUrl !== undefined ? sanitizeSiteConfigUrl(raw.promoBanner2.imageUrl) : INITIAL_SITE_CONFIG.promoBanner2.imageUrl,
      linkUrl: raw.promoBanner2?.linkUrl !== undefined ? sanitizeSiteConfigUrl(raw.promoBanner2.linkUrl) : INITIAL_SITE_CONFIG.promoBanner2.linkUrl,
      enabled: raw.promoBanner2?.enabled !== false,
    },
    extraPromoBanners: Array.isArray(raw.extraPromoBanners)
      ? raw.extraPromoBanners
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 12)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `promo_extra_${idx}`),
            badge: clampString(x.badge, ''),
            title: clampString(x.title, ''),
            subtitle: clampString(x.subtitle, ''),
            imageUrl: sanitizeSiteConfigUrl(x.imageUrl),
            linkUrl: sanitizeSiteConfigUrl(x.linkUrl),
            enabled: x.enabled !== false,
          }))
      : [],
    contactPhone: pickLegacyOrValue(raw.contactPhone, ['۰۲۱-۸۸۲۹۹۰۴۰'], INITIAL_SITE_CONFIG.contactPhone),
    contactAddress: typeof raw.contactAddress === 'string' ? clampString(raw.contactAddress, '') : INITIAL_SITE_CONFIG.contactAddress,
    contactEmail: typeof raw.contactEmail === 'string' ? clampString(raw.contactEmail, '') : INITIAL_SITE_CONFIG.contactEmail,
    supportHours: typeof raw.supportHours === 'string' ? clampString(raw.supportHours, '') : INITIAL_SITE_CONFIG.supportHours,
    instagramHandle: pickLegacyOrValue(raw.instagramHandle, ['@gordiyeh_gadgets'], INITIAL_SITE_CONFIG.instagramHandle),
    telegramHandle: pickLegacyOrValue(raw.telegramHandle, ['@gordiyeh_gadgets'], INITIAL_SITE_CONFIG.telegramHandle),
    eitaaHandle: pickLegacyOrValue(raw.eitaaHandle, ['@gordiyeh'], INITIAL_SITE_CONFIG.eitaaHandle),
    footerAbout: typeof raw.footerAbout === 'string' ? clampString(raw.footerAbout, '') : INITIAL_SITE_CONFIG.footerAbout,
    homepageSliders: {
      ...INITIAL_SITE_CONFIG.homepageSliders,
      ...(raw.homepageSliders || {}),
    },
    trustPillars: Array.isArray(raw.trustPillars)
      ? raw.trustPillars
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 16)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `tp_${idx}`),
            tag: typeof x.tag === 'string' ? clampString(x.tag, '') : undefined,
            title: clampString(x.title, ''),
            text: clampString(x.text, ''),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.trustPillars,
    trustLicenses: {
      ...INITIAL_SITE_CONFIG.trustLicenses,
      ...(raw.trustLicenses || {}),
      enamadUrl: sanitizeSiteConfigUrl(raw.trustLicenses?.enamadUrl),
      zarinpalUrl: sanitizeSiteConfigUrl(raw.trustLicenses?.zarinpalUrl),
      samandehiUrl: sanitizeSiteConfigUrl(raw.trustLicenses?.samandehiUrl),
      unionUrl: sanitizeSiteConfigUrl(raw.trustLicenses?.unionUrl),
    },
    customSections: Array.isArray(raw.customSections)
      ? raw.customSections
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 30)
          .map((x: any, idx: number) => ({
            ...x,
            id: clampString(x.id, `csec_${idx}`),
            title: clampString(x.title, ''),
            subtitle: clampOptionalString(x.subtitle),
            ctaLabel: clampOptionalString(x.ctaLabel, 120),
            ctaUrl: x.ctaUrl ? sanitizeSiteConfigUrl(x.ctaUrl) : undefined,
            enabled: x.enabled !== false,
          }))
      : [],
    headerTexts: mergedHeader,
    heroSlides: Array.isArray(raw.heroSlides)
      ? raw.heroSlides
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 15)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `hero_${idx}`),
            badge: clampString(x.badge, ''),
            title: clampString(x.title, ''),
            subtitle: clampString(x.subtitle, ''),
            ctaLabel: clampString(x.ctaLabel, ''),
            category: clampOptionalString(x.category, 120),
            targetProductId: clampOptionalString(x.targetProductId, 120),
            ctaUrl: x.ctaUrl ? sanitizeSiteConfigUrl(x.ctaUrl) : undefined,
            imageUrl: x.imageUrl ? sanitizeSiteConfigUrl(x.imageUrl) : '',
            alt: clampOptionalString(x.alt, 200),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.heroSlides,
    spotlightCards: Array.isArray(raw.spotlightCards)
      ? raw.spotlightCards
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 12)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `spot_${idx}`),
            tag: clampString(x.tag, ''),
            title: clampString(x.title, ''),
            ctaLabel: clampString(x.ctaLabel, ''),
            targetProductId: clampOptionalString(x.targetProductId, 120),
            category: clampOptionalString(x.category, 120),
            ctaUrl: x.ctaUrl ? sanitizeSiteConfigUrl(x.ctaUrl) : undefined,
            imageUrl: x.imageUrl ? sanitizeSiteConfigUrl(x.imageUrl) : '',
            alt: clampOptionalString(x.alt, 200),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.spotlightCards,
    categoryTiles: Array.isArray(raw.categoryTiles)
      ? raw.categoryTiles
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 16)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `cat_tile_${idx}`),
            name: clampString(x.name, ''),
            slug: clampString(x.slug, `cat-${idx}`),
            focusLabel: clampString(x.focusLabel, ''),
            shortDesc: clampString(x.shortDesc, ''),
            ctaLabel: clampOptionalString(x.ctaLabel, 100),
            imageUrl: x.imageUrl ? sanitizeSiteConfigUrl(x.imageUrl) : '',
            iconKey: x.iconKey || 'sparkles',
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.categoryTiles,
    situationalTiles: Array.isArray(raw.situationalTiles)
      ? raw.situationalTiles
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 16)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `sit_tile_${idx}`),
            title: clampString(x.title, ''),
            tag: clampString(x.tag, ''),
            ctaLabel: clampString(x.ctaLabel, ''),
            targetProductId: clampOptionalString(x.targetProductId, 120),
            category: clampOptionalString(x.category, 120),
            ctaUrl: x.ctaUrl ? sanitizeSiteConfigUrl(x.ctaUrl) : undefined,
            imageUrl: x.imageUrl ? sanitizeSiteConfigUrl(x.imageUrl) : '',
            iconKey: x.iconKey || 'sparkles',
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.situationalTiles,
    homeSections: mergedHomeSections,
    homeFaqs: Array.isArray(raw.homeFaqs)
      ? raw.homeFaqs
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 40)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `faq_${idx}`),
            question: clampString(x.question, ''),
            answer: clampString(x.answer, ''),
            actionLabel: clampOptionalString(x.actionLabel, 120),
            actionType: x.actionType || 'STATIC_PAGE',
            actionTarget: x.actionType === 'URL' ? sanitizeSiteConfigUrl(x.actionTarget) : clampOptionalString(x.actionTarget, 300),
            enabled: x.enabled !== false,
          }))
      : INITIAL_SITE_CONFIG.homeFaqs,
    catalogTexts: mergedCatalogTexts,
    productDetailTexts: mergedProductDetailTexts,
    blogTexts: mergedBlogTexts,
    helpCenterTexts: mergedHelpCenterTexts,
    checkoutTexts: mergedCheckoutTexts,
    dashboardTexts: mergedDashboardTexts,
    footerTexts: mergedFooterTexts,
    sectionTextBlocks: Array.isArray(raw.sectionTextBlocks)
      ? raw.sectionTextBlocks
          .filter((x: any) => x && typeof x === 'object')
          .slice(0, 80)
          .map((x: any, idx: number) => ({
            id: clampString(x.id, `txtblk_${idx}`),
            slot: x.slot || 'HOME_SECTIONS',
            eyebrow: clampOptionalString(x.eyebrow, 200),
            title: clampString(x.title, ''),
            body: clampString(x.body, '', 6000),
            ctaLabel: clampOptionalString(x.ctaLabel, 120),
            ctaUrl: x.ctaUrl ? sanitizeSiteConfigUrl(x.ctaUrl) : undefined,
            enabled: x.enabled !== false,
            order: typeof x.order === 'number' ? x.order : idx,
          }))
      : [],
  };
}

export function loadSiteConfig(): SiteConfig {
  if (typeof window === 'undefined') return INITIAL_SITE_CONFIG;
  try {
    const saved = localStorage.getItem(SITE_CONFIG_STORAGE_KEY);
    if (!saved) return INITIAL_SITE_CONFIG;
    return mergeSiteConfig(JSON.parse(saved));
  } catch {
    return INITIAL_SITE_CONFIG;
  }
}

export function saveSiteConfig(config: SiteConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = mergeSiteConfig(config);
    localStorage.setItem(SITE_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(SITE_CONFIG_UPDATED_EVENT, { detail: normalized }));
  } catch {}
}

export async function fetchRemoteSiteConfig(): Promise<SiteConfig | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/v1/site-config');
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json?.success || !json?.config) return null;
    const merged = mergeSiteConfig(json.config);
    saveSiteConfig(merged);
    return merged;
  } catch {
    return null;
  }
}

export async function syncSiteConfigToServer(
  config: SiteConfig
): Promise<{ ok: boolean; syncedToServer: boolean; config: SiteConfig; status?: number; error?: string }> {
  const normalized = mergeSiteConfig(config);
  saveSiteConfig(normalized);
  if (typeof window === 'undefined') {
    return { ok: true, syncedToServer: false, config: normalized };
  }
  try {
    const res = await fetch('/api/v1/site-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(normalized),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        syncedToServer: false,
        config: normalized,
        status: res.status,
        error: json?.error || (res.status === 401 || res.status === 403 ? 'نیاز به ورود با دسترسی ویرایش محتوا/نمایش دارید.' : 'خطا در ذخیره روی سرور'),
      };
    }
    const serverConfig = json?.config ? mergeSiteConfig(json.config) : normalized;
    saveSiteConfig(serverConfig);
    return { ok: true, syncedToServer: true, config: serverConfig, status: res.status };
  } catch {
    return {
      ok: false,
      syncedToServer: false,
      config: normalized,
      error: 'تغییرات موقتاً در مرورگر ذخیره شد؛ ارتباط با سرور برقرار نشد.',
    };
  }
}

export async function resetSiteConfigSectionOnServer(
  section?: string
): Promise<{ ok: boolean; config?: SiteConfig; error?: string }> {
  try {
    const res = await fetch('/api/v1/site-config/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ section: section || 'ALL' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.config) {
      return { ok: false, error: json?.error || 'خطا در بازنشانی تنظیمات روی سرور' };
    }
    const merged = mergeSiteConfig(json.config);
    saveSiteConfig(merged);
    return { ok: true, config: merged };
  } catch {
    return { ok: false, error: 'خطا در ارتباط با سرور' };
  }
}

export const INITIAL_BLOG_POSTS: BlogPost[] = [
  {
    id: 'post_1',
    slug: 'how-to-choose-a-real-mini-projector',
    title: 'راهنمای خرید مینی پروژکتور: لومن واقعی (ANSI) چیه و چقدر لازمه؟',
    excerpt: 'چرا عددهای روی جعبه‌ی پروژکتورها با هم مقایسه نمی‌شن و برای اتاق تاریک یا نیمه‌روشن واقعاً چند ANSI لومن لازمه.',
    content: `عدد لومن روی جعبه‌ی پروژکتورها همیشه یه چیز رو نمی‌سنجه. فقط ANSI لومن یه روش اندازه‌گیری استاندارد داره و مقایسه‌ی درست با همون انجام می‌شه. توی اتاق تاریک یا کم‌نور معمولاً از ۱۰۰ تا چند صد ANSI لومن کافیه؛ برای اتاق روشن‌تر باید سراغ مدل‌های خیلی پرنورتر رفت.`,
    author: 'تیم گُردیه',
    category: 'راهنمای خرید',
    coverImage: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp',
    publishedAt: '۱۴۰۵/۰۸/۲۳',
    readingTimeMinutes: 4,
    tags: ['پروژکتور', 'لومن_ANSI', 'راهنمای_خرید'],
    connectedProductId: 'prod_ported_projector',
    isAIGenerated: false,
    delegationMode: 'MANUAL',
    coverFrameEnabled: true,
    coverFrameVariant: 'emerald-badge',
    coverThemePreset: 'emerald-studio',
    podcastConfig: {
      speakerMode: 'dual',
      voiceName: 'Kore',
      secondaryVoiceName: 'Puck',
      syntheticSoundProfile: 'editorial',
      backgroundSpace: 'deep-tech',
      ambientVolume: 0.16,
      playbackRate: 1,
      pace: 'normal',
      stylePrompt: 'گوینده مجله تخصصی گجت گُردیه، لحن متین، شفاف و صادقانه',
      secondStylePrompt: 'تحلیلگر فنی کنجکاو و دقیق',
      script: '',
    },
  },
  {
    id: 'post_2',
    slug: 'smart-lighting-and-desk-setup',
    title: 'میز کار مرتب‌تر: چطور کابل‌ها رو کم کنیم و نور و صدا رو جمع کنیم؟',
    excerpt: 'چطور با یه پد شارژ بی‌سیم و انتخاب درست نور کار و نور شب، کابل‌های روی میز رو کم کنید و کی دستگاه چندکاره براتون لازم نیست.',
    content: `میز شلوغ معمولاً از چند دستگاه جدا می‌آد: شارژر، اسپیکر و چراغ. اگه گوشی‌تون شارژ بی‌سیم داره، یه پد روی میز وصل و جدا کردن مداوم کابل رو حذف می‌کنه. نور رو هم با کار متناسب کنید: روشن و خنثی برای کار، ملایم برای شب.`,
    author: 'تیم گُردیه',
    category: 'بررسی کاربرد',
    coverImage: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp',
    publishedAt: '۱۴۰۵/۰۸/۲۳',
    readingTimeMinutes: 3,
    tags: ['میز_کار', 'شارژ_بی‌سیم', 'نور_میز'],
    connectedProductId: 'prod_ported_g_lamp',
    isAIGenerated: false,
    delegationMode: 'MANUAL',
    coverFrameEnabled: true,
    coverFrameVariant: 'split-banner',
    coverThemePreset: 'botanical-dark',
    podcastConfig: {
      speakerMode: 'single',
      voiceName: 'Zephyr',
      syntheticSoundProfile: 'warm-radio',
      backgroundSpace: 'ambient-lofi',
      ambientVolume: 0.18,
      playbackRate: 1,
      pace: 'normal',
      stylePrompt: 'مجری پادکست با لحن گرم، صمیمی و بیان محاوره‌ای مؤدبانه',
      script: '',
    },
  },
  {
    id: 'post_3',
    slug: 'fast-charging-battery-health-myths',
    title: 'باورهای غلط درباره باتری گجت‌های شارژی: چی واقعاً عمرش رو کم می‌کنه؟',
    excerpt: 'چرا باتری لیتیوم‌یون حافظه نداره، چرا نباید تا صفر خالیش کرد و گرما چه بلایی سر عمر باتری گجت‌های شارژی می‌آره.',
    content: `باتری لیتیوم‌یون «حافظه» نداره و لازم نیست مرتب تا صفر خالی بشه. چیزی که عمرش رو بیشتر کم می‌کنه گرما و نگه‌داشتن توی شارژ کامله. این راهنما برای لیتیوم‌یون‌های رایجه؛ عمر واقعی هر دستگاه به ظرفیت و کیفیت سلول‌هاش بستگی داره و دفترچه‌ی همون دستگاه مقدمه.`,
    author: 'تیم گُردیه',
    category: 'آموزش و نگهداری',
    coverImage: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=800&q=75&fm=webp',
    publishedAt: '۱۴۰۵/۰۸/۲۳',
    readingTimeMinutes: 4,
    tags: ['باتری', 'گجت_شارژی', 'نگهداری'],
    connectedProductId: 'prod_ported_shaker',
    isAIGenerated: false,
    delegationMode: 'MANUAL',
    coverFrameEnabled: true,
    coverFrameVariant: 'spotlight',
    coverThemePreset: 'botanical-gold',
    podcastConfig: {
      speakerMode: 'single',
      voiceName: 'Charon',
      syntheticSoundProfile: 'storyteller',
      backgroundSpace: 'warm-lounge',
      ambientVolume: 0.15,
      playbackRate: 1,
      pace: 'normal',
      stylePrompt: 'راوی مستند فناوری با صدای بم، آرام و عمق بیان',
      script: '',
    },
  },
];

export const INITIAL_STATIC_PAGES: StaticPage[] = [
  {
    id: 'page_about',
    slug: 'about-us',
    title: 'درباره گُردیه',
    summary: 'فروشگاه گجت‌های کاربردی برای خونه، سفر و باشگاه؛ با توضیح صادقانه برای هر محصول.',
    lastUpdated: '۱۴۰۵/۰۹/۱۷',
    contentHtml: `توی بازار گجت، عدد و ادعای یه مدل از فروشگاهی به فروشگاه دیگه خیلی فرق می‌کنه و محدودیت‌ها کمتر گفته می‌شن. گُردیه رو با یه قول ساده شروع کردیم: چیزی ننویسیم که نتونیم پشتش بایستیم.

برای هر محصول سه چیز می‌نویسیم: چه مشکلی رو حل می‌کنه، به چه کسی کمک می‌کنه و برای چه کسی مناسب نیست. اگه عددی رو نتونیم نشون بدیم، نمی‌نویسیمش.

سه تعهد ما:
۱. توضیح صادقانه: هر محصول بخش «برای چه کسی نیست» داره.
۲. تست و تعویض شفاف: مهلت و شرایط هر محصول جدا نوشته می‌شه و قبل از خرید می‌بینیدش.
۳. حداقل اطلاعات: فقط چیزی رو نگه می‌داریم که برای ارسال لازمه و اطلاعات شما رو به شخص ثالث نمی‌دیم.

نام «گُردیه» برگرفته از روایت‌های کهن ایرانی و شاهنامه است؛ یادآور بانویی خردمند، استوار و راستگو که در برابر هیاهو و فشارهای زمانه پای پیمان و حقیقت ایستاد و فریب ظاهر را نخورد. در فرهنگ ما، «گُردیه» تنها یک نام تاریخی نیست، بلکه نماد شجاعت در گفتن حقیقت و پایداری بر عهد است. ما همین نگاه را وارد فروشگاه گجت‌های گُردیه کرده‌ایم: به‌جای بزرگ‌نمایی تبلیغاتی و پنهان‌کردن ضعف‌های کالا، محدودیت‌ها و کاربرد واقعی هر محصول را صریح می‌نویسیم تا خریدتان بر پایه شناخت و اطمینان باشد. اگر پرسش، نقد یا پیشنهادی دارید که به شفاف‌تر شدن معرفی کالاها کمک می‌کند، خوشحال می‌شویم از صفحه‌ی تماس با ما برای‌مان بنویسید.`
  },
  {
    id: 'page_faq',
    slug: 'faq',
    title: 'قوانین خرید و پرسش‌های متداول',
    summary: 'پیش از خرید، شرایط تست و تعویض، حقوق مصرف‌کننده مطابق قانون تجارت الکترونیک، نحوه ارسال، امنیت پرداخت و راه‌های پیگیری سفارش را در این بخش مرور کنید.',
    lastUpdated: '۱۴۰۵/۰۹/۱۷',
    contentHtml: `پیش از ثبت سفارش یا دریافت بسته، طبیعی است درباره شرایط تست و تعویض کالا، زمان‌بندی ارسال در تهران و شهرستان‌ها، امنیت پرداخت شاپرکی و حقوق قانونی خود پرسش‌هایی داشته باشید. در این صفحه مهم‌ترین قوانین خرید و پاسخ پرسش‌های پرتکرار مشتریان را به‌صورت شفاف جمع‌آوری کرده‌ایم تا با خیال آسوده تصمیم بگیرید.

۱. قوانین تست و تعویض
مهلت و شرایط تست و تعویض هر محصول توی صفحه‌ی همون محصول نوشته شده. اگه توی اون مهلت نقص فنی پیدا شد، دستگاه با یه کالای نو و آکبند تعویض می‌شه. آسیب ناشی از ضربه‌ی شدید، سقوط در آب یا استفاده از آداپتور فست‌شارژ غیراستاندارد شامل تعویض نیست.

۲. حقوق خریدار بر اساس قانون تجارت الکترونیک (مصوب ۱۳۸۲)
• شفافیت پیش از خرید (مواد ۳۳ و ۳۴): مشخصات فنی، محدودیت‌ها، قیمت نهایی و هزینه‌ی ارسال پیش از ثبت سفارش در صفحه‌ی کالا نمایش داده می‌شود.
• حق انصراف ۷ روزه (مواد ۳۷ و ۳۸): در خریدهای غیرحضوری، مصرف‌کننده از زمان تحویل کالا تا ۷ روز کاری امکان استفاده از حق انصراف را دارد؛ در صورت انصراف بدون ایراد کالا، عودت وجه طبق قانون و پس از بازگشت کالا با بسته‌بندی سالم انجام می‌شود.
• موارد استثنا (ماده ۴۲): کالاهایی که بنا به درخواست مشتری شخصی‌سازی شده‌اند یا بسته‌بندی بهداشتی و پلمپ‌شده‌ای دارند که پس از تحویل باز شده باشد (مانند برخی سری‌های بهداشتی یا مراقبت پوستی)، مشمول استثنای قانونی حق انصراف هستند.

۳. شرایط ارسال و زمان تحویل
سفارش‌های تهران اگه تا ساعت ۱۵ ثبت بشن، همون روز یا حداکثر روز کاری بعد با هماهنگی و پیک تحویل داده می‌شن. بقیه‌ی شهرها ظرف ۲۴ ساعت کاری با بسته‌بندی چندلایه و ضربه‌گیر به پست پیشتاز تحویل داده می‌شن و کد رهگیری پیامک می‌شه (معمولاً ۲ تا ۴ روز کاری بعد می‌رسن).

۴. پرداخت شاپرکی و امنیت تراکنش
پرداخت از درگاه شاپرکی و با رمزنگاری TLS انجام می‌شه. اگه شبکه یا درگاه مشکل داشت، فیش کارت‌به‌کارت با نظارت اپراتور پشتیبانی ثبت می‌شه.

۵. انصراف قبل از ارسال
اگه قبل از خروج بسته از انبار منصرف بشید، کل مبلغ حداکثر ۲۴ ساعت کاری بعد به شماره‌ی شبای مبدأ برمی‌گرده.

۶. چطور می‌توانم سفارش خود را پیگیری کنم یا پیش از خرید مشاوره بگیرم؟
پس از ثبت سفارش، کد پیگیری و وضعیت مرسوله از طریق پیامک و بخش «رهگیری سفارش» قابل مشاهده است. همچنین پیش از خرید می‌توانید برای مشاوره و بررسی کاربرد واقعی هر کالا با پشتیبانی گُردیه تماس بگیرید یا از صفحه‌ی تماس با ما پیام ارسال کنید.

۷. تماس با پشتیبانی و نشانی گُردیه
با شماره‌ی ۰۹۹۸۱۰۶۲۱۰ (شنبه تا چهارشنبه ۹ تا ۱۹، پنج‌شنبه ۹ تا ۱۴) تماس بگیرید، به support@gordiyeh.ir ایمیل بزنید یا از برگه‌ی «تماس با ما» پیام بفرستید.`
  },
  {
    id: 'page_contact',
    slug: 'contact',
    title: 'تماس با ما',
    summary: 'تلفن پشتیبانی ۰۹۹۸۱۰۶۲۱۰، نشانی فروشگاه در تهران (بلوار کشاورز، خیابان وصال شیرازی)، ایمیل و فرم تماس مستقیم با گُردیه.',
    lastUpdated: '۱۴۰۵/۰۹/۱۷',
    contentHtml: `سؤال قبل از خرید دارید، سفارشتون رو پیگیری می‌کنید یا بعد از تحویل مشکلی پیش اومده؟ از راه‌های زیر مستقیماً با ما در ارتباط باشید:

• تلفن پشتیبانی: ۰۹۹۸۱۰۶۲۱۰ (شنبه تا چهارشنبه ۹ تا ۱۹، پنج‌شنبه ۹ تا ۱۴)
• نشانی گُردیه: تهران، بلوار کشاورز، خیابان وصال شیرازی
• ایمیل پشتیبانی: support@gordiyeh.ir
• شبکه‌های اجتماعی (اینستاگرام، تلگرام و ایتا): به‌زودی (Coming Soon)`
  },
  {
    id: 'page_terms',
    slug: 'terms',
    title: 'شرایط استفاده و قوانین خرید',
    summary: 'اصول ثبت‌نام، ثبت سفارش، پرداخت و استرداد، قیمت‌گذاری، ارسال، رسیدگی به کالای معیوب یا مغایر و حقوق قانونی مصرف‌کننده.',
    lastUpdated: '۱۴۰۵/۰۹/۲۴',
    contentHtml: `۱. ثبت‌نام و حساب کاربری
ایجاد حساب کاربری در گُردیه با پذیرش این شرایط و سیاست حریم خصوصی انجام می‌شود. کاربر مسئول حفاظت از دسترسی به شماره موبایل و نشست‌های ورود خود است.

۲. صحت اطلاعات ارائه‌شده توسط مشتری
مشتری متعهد است نام، شماره تماس، نشانی دقیق و کد پستی را به‌صورت صحیح وارد کند.

۳. ثبت و تأیید سفارش
ثبت اولیه سفارش به معنای ارسال درخواست خرید است و نهایی شدن آماده‌سازی منوط به تأیید پرداخت و بررسی موجودی واقعی کالا است.

۴. پرداخت و بازپرداخت
پرداخت‌های آنلاین از طریق درگاه‌های بانکی مجاز انجام می‌شود. درخواست‌های بازپرداخت خارج از قواعد استاندارد یا جبران خسارت تنها پس از بررسی و تأیید مالک گُردیه قطعی می‌شوند.

۵. قیمت‌گذاری و موجودی
اگر کالایی فاقد قیمت قطعی و تأییدشده باشد یا در کاتالوگ موجود نباشد، فروشگاه و دستیار هوشمند از اعلام قیمت حدسی خودداری می‌کنند.

۶. ارسال و تحویل
کد رهگیری واقعی تنها پس از تحویل واقعی مرسوله به حمل‌کننده ثبت و اطلاع‌رسانی می‌گردد.

۷. کالاهای آسیب‌دیده، معیوب یا مغایر
چنانچه کالای تحویل‌شده آسیب ظاهری، ایراد فنی یا مغایرت داشت، موضوع را همراه با مستندات یا تصویر بسته از طریق پشتیبانی ثبت کنید تا طبق شرایط محصول بررسی شود.

۸. حق انصراف و استثنائات قانونی
حقوق قانونی مصرف‌کننده در خرید غیرحضوری محفوظ است؛ کالاهای شخصی‌سازی‌شده یا اقلام بهداشتی دارای پلمپ بازشده مشمول استثنائات قانونی هستند.`
  },
  {
    id: 'page_privacy',
    slug: 'privacy',
    title: 'حریم خصوصی و امنیت اطلاعات',
    summary: 'سیاست حفاظت از داده‌های شخصی کاربران گُردیه بر مبنای شفافیت کامل، تفکیک پردازش ضروری و اختیاری و امکان ثبت درخواست بررسی یا حذف از طریق تیکت پشتیبانی.',
    lastUpdated: '۱۴۰۵/۰۹/۲۴',
    contentHtml: `گُردیه تنها داده‌هایی را دریافت و پردازش می‌کند که برای ارائه خدمات فروشگاه یا با رضایت صریح شما ثبت می‌شوند.

۱. دسته‌بندی داده‌های جمع‌آوری‌شده
اطلاعات هویتی و تماس (شماره موبایل، نام، ایمیل و کد ملی در موارد لازم)، اطلاعات سفارش و ارسال (نشانی، کد پستی، گیرنده)، سوابق پشتیبانی و تصاویر ارسالی، و داده‌های فنی نشست و ترجیحات کوکی‌ها.

۲. تفکیک پردازش ضروری از اختیاری
پردازش ضروری برای ایجاد حساب، ثبت و ارسال سفارش و پشتیبانی الزامی است؛ اما پیام‌های تبلیغاتی پیامکی/ایمیلی و کوکی‌های اختیاری کاملاً جداگانه و با رضایت صریح شما فعال می‌شوند.

۳. شفافیت ردیابی و فناوری‌های ذخیره‌سازی
در وضعیت فعلی انتشار گُردیه، هیچ اسکریپت تحلیلی یا ردیاب تبلیغاتی شخص ثالثی به‌صورت پیش‌فرض اجرا نمی‌شود. کوکی‌ها و فضای ذخیره‌سازی ضروری مرورگر برای عملکرد فروشگاه و امنیت نشست استفاده می‌شوند؛ هر ابزار تحلیلی یا تبلیغاتی اختیاری آینده، تنها پس از اطلاع‌رسانی و رضایت صریح شما فعال خواهد شد.

۴. ارائه‌دهندگان خدمات و اشتراک‌گذاری ضروری
بخشی از اطلاعات صرفاً در حد نیاز با درگاه‌های بانکی، شرکت‌های حمل‌ونقل، سرویس‌های پیامک، سرویس هوش مصنوعی پشتیبانی (برای تحلیل پیام‌ها و تصاویر ارسالی شما) و مراجع قانونی ذی‌صلاح به اشتراک گذاشته می‌شود.

۵. معیارهای نگهداری داده‌ها
گُردیه یک بازه زمانی ثابت برای نگهداری همه انواع داده‌ها اعلام نمی‌کند؛ مدت نگهداری بر اساس ضرورت ارائه خدمات، اجرای تعهدات سفارش و خدمات پس از فروش، رسیدگی به اختلافات، امنیت و تکالیف قانونی و مالیاتی تعیین می‌شود.

۶. حقوق کاربر و درخواست حذف حساب یا داده‌ها
امکان ویرایش پروفایل، تغییر رضایت تبلیغاتی و ارسال درخواست بررسی یا حذف حساب/داده‌ها از طریق تیکت پشتیبانی در بخش حریم خصوصی پنل کاربری فراهم است (دکمه حذف مستقل خودکار وجود ندارد و موارد مشمول تکالیف قانونی حفظ می‌شوند).`
  },
  {
    id: 'page_cookies',
    slug: 'cookies',
    title: 'سیاست کوکی‌ها و فناوری‌های ذخیره‌سازی',
    summary: 'توضیح شفاف درباره کوکی‌ها و حافظه محلی مرورگر در گُردیه، تفکیک ضروری و اختیاری، و امکان مدیریت یا رد کوکی‌های غیراختیاری.',
    lastUpdated: '۱۴۰۵/۰۹/۲۴',
    contentHtml: `۱. کوکی و ذخیره‌سازی محلی چیست؟
کوکی‌ها و فضای ذخیره‌سازی مرورگر (LocalStorage) برای حفظ سبد خرید، امنیت نشست ورود، پوسته نمایشی و ذخیره انتخاب‌های شما کاربرد دارند.

۲. کوکی‌ها و حافظه‌های ضروری (همیشه فعال)
برای عملکرد پایه فروشگاه، نشست احراز هویت و حفظ تنظیمات انتخابی کوکی شما ضروری هستند.

۳. کوکی‌های تحلیلی و تبلیغاتی (اختیاری)
در وضعیت فعلی انتشار گُردیه، هیچ اسکریپت تحلیلی یا ردیاب تبلیغاتی شخص ثالثی به‌صورت پیش‌فرض اجرا نمی‌شود و هرگونه ابزار اختیاری آینده منوط به رضایت صریح شما است.

۴. مدیریت و تغییر ترجیحات
در هر زمان می‌توانید از طریق «تنظیمات کوکی‌ها» در پایین صفحه یا بخش حریم خصوصی پنل کاربری انتخاب خود را تغییر دهید.`
  },
  {
    id: 'page_licenses',
    slug: 'licenses',
    title: 'مجوزها و نمادهای اعتماد',
    summary: 'محل درج و استعلام رسمی نماد اعتماد الکترونیکی (اینماد)، گواهی پرداخت زرین‌پال، نشان ساماندهی و اصالت درگاه‌های بانکی فروشگاه گُردیه.',
    lastUpdated: '۱۴۰۵/۰۸/۲۳',
    noindex: true,
    nofollow: true,
    contentHtml: `۱. نماد اعتماد الکترونیکی (اینماد) و ساماندهی
کد و لینک استعلام رسمی اینماد و نشان ملی ثبت رسانه‌های دیجیتال (ساماندهی) پس از ثبت و تایید نهایی در کادرهای اختصاصی همین صفحه قرار می‌گیرند تا با یک کلیک قابل بررسی باشند.

۲. درگاه‌های پرداخت شاپرک و زرین‌پال
پرداخت‌های آنلاین فروشگاه از طریق درگاه‌های دارای رمزنگاری TLS و تحت شبکه شاپرک و شتاب انجام می‌شود و اطلاعات کارت بانکی در سرورهای فروشگاه ذخیره نمی‌گردد.`
  }
];

export const INITIAL_CATEGORIES: CategoryDetail[] = [
  {
    id: 'cat_digital',
    name: 'کالای دیجیتال',
    slug: 'digital',
    description: 'فیلم رو روی دیوار ببینید، سفرتون رو ضبط کنید یا با دسته بازی کنید.',
    icon: 'Laptop',
    bannerUrl: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=800&q=75&fm=webp',
    itemCount: 4,
    subcategories: ['پروژکتور هوشمند', 'دوربین ورزشی', 'چراغ هوشمند چندکاره', 'دسته بازی بی‌سیم'],
    seoTitle: 'کالای دیجیتال: پروژکتور، دوربین ورزشی و گیم‌پد | گُردیه',
    seoDescription: 'پروژکتور پرتابل، دوربین اکشن و دسته بازی بی‌سیم با توضیح صادقانه برای هر محصول. شرایط تست هر کدوم توی صفحه‌ی خودش نوشته شده.',
    introText: 'می‌خواید فیلم رو روی دیوار ببینید، سفرتون رو ضبط کنید یا با گوشی و کامپیوتر بازی کنید؟ این دسته گجت‌هایی داره که هر کدوم یه کار مشخص رو راحت‌تر می‌کنه. زیر هر محصول نوشتیم برای چه کسی مناسبه و برای چه کسی نیست، پس لازم نیست از روی ظاهر انتخاب کنید.',
    selectionCriteria: [
      { title: 'اتصال', question: 'دستگاه با گوشی یا کامپیوتر شما سازگاره؟' },
      { title: 'محل استفاده', question: 'داخل خونه، بیرون یا توی آب؟' },
      { title: 'باتری و شارژ', question: 'با چه پورتی شارژ می‌شه و با یک شارژ چقدر کار می‌کنه؟' },
    ]
  },
  {
    id: 'cat_smart_home',
    name: 'لوازم خانگی هوشمند',
    slug: 'smart-home',
    description: 'نظافت، اسموتی و نور شبانه با دستگاه‌های کوچیک.',
    icon: 'Sparkles',
    bannerUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=800&q=75&fm=webp',
    itemCount: 3,
    subcategories: ['شیکر و بلندر شارژی', 'جارو رباتیک هوشمند', 'چراغ خواب کهکشانی'],
    seoTitle: 'لوازم خانگی هوشمند: شیکر، جارو رباتیک و چراغ خواب | گُردیه',
    seoDescription: 'مینی شیکر شارژی، جارو رباتیک و چراغ خواب کهکشانی برای کارهای روزمره‌ی خونه. برای هر محصول می‌نویسیم به چه کاری نمی‌خوره.',
    introText: 'نظافت کف، آماده کردن اسموتی یا ساختن فضای آروم برای خواب، کارهایی‌ان که هر روز تکرار می‌شن. این دسته دستگاه‌های کوچیکی داره که هر کدوم یکی از این کارها رو سبک‌تر می‌کنه. توضیح هر محصول می‌گه به چه کاری می‌آد و به چه کاری نمی‌خوره.',
    selectionCriteria: [
      { title: 'اندازه و جای نگه‌داری', question: 'توی خونه‌ی شما جا می‌گیره؟' },
      { title: 'منبع انرژی', question: 'برق مستقیم یا باتری؟' },
      { title: 'شستن و نگه‌داری', question: 'چه بخش‌هایی رو باید مرتب تمیز کنید؟' },
    ]
  },
  {
    id: 'cat_travel',
    name: 'سفر و کمپینگ',
    slug: 'travel-camping',
    description: 'قهوه‌ی بدون برق و تشک بادی صندلی عقب ماشین.',
    icon: 'Coffee',
    bannerUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=75&fm=webp',
    itemCount: 2,
    subcategories: ['اسپرسوساز همراه', 'تشک بادی خودرو'],
    seoTitle: 'تجهیزات سفر و کمپینگ: مینی‌پرسو و تشک بادی خودرو | گُردیه',
    seoDescription: 'اسپرسوساز همراه بدون برق و تشک بادی صندلی عقب خودرو برای سفر و کمپ، با توضیح روشن درباره‌ی کاربرد و محدودیت هر کدوم از دستگاه‌ها.',
    introText: 'توی سفر و جاده، پریز و تخت راحت همیشه دم دست نیست. اسپرسوساز همراه بدون برق کار می‌کنه و تشک بادی، صندلی عقب ماشین رو به جای استراحت تبدیل می‌کنه. هر دو رو با توضیح صادقانه معرفی کردیم.',
    selectionCriteria: [
      { title: 'منبع انرژی', question: 'بدون برق یا با فندکی خودرو؟' },
      { title: 'حجم و وزن', question: 'توی ساک یا صندوق عقب جا می‌شه؟' },
      { title: 'زمان آماده‌سازی', question: 'از لحظه‌ی بیرون آوردن تا استفاده چقدر طول می‌کشه؟' },
    ]
  },
  {
    id: 'cat_beauty',
    name: 'زیبایی و سلامت',
    slug: 'beauty-health',
    description: 'پاکسازی سطحی منافذ و ماساژ عضله؛ مراقبت روزمره، نه درمان.',
    icon: 'Heart',
    bannerUrl: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=75&fm=webp',
    itemCount: 2,
    subcategories: ['دستگاه میکرودرم خانگی', 'ماساژورهای عضلانی'],
    seoTitle: 'زیبایی و سلامت: میکرودرم و ماساژور تفنگی | گُردیه',
    seoDescription: 'میکرودرم برای پاکسازی سطحی منافذ و ماساژور تفنگی برای سفتی عضله بعد از ورزش. ابزار مراقبت روزمره‌ن، نه درمان؛ موارد احتیاط رو بخونید.',
    introText: 'این دستگاه‌ها برای مراقبت روزمره‌ن، نه درمان. میکرودرم برای پاکسازی سطحی منافذ و ماساژور تفنگی برای کم کردن سفتی عضله بعد از ورزش یا کار طولانی. اگه بیماری پوستی یا عضلانی دارید، قبل از استفاده با پزشک مشورت کنید.',
    selectionCriteria: [
      { title: 'تنظیم شدت', question: 'می‌تونید قدرت رو خودتون کم و زیاد کنید؟' },
      { title: 'سرهای قابل تعویض', question: 'تمیز کردن و تعویضشون چقدر راحته؟' },
      { title: 'دفترچه‌ی ایمنی', question: 'موارد منع مصرف توش نوشته شده؟' },
    ]
  }
];
