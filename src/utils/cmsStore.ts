// CMS and Visual Customizer Store for Commerce OS
// Synced with Gordiyeh Content & Tone Guide v3.0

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
  promoBanner1: {
    title: string;
    subtitle: string;
    badge: string;
    tag?: string;
    imageUrl: string;
    linkUrl: string;
  };
  promoBanner2: {
    title: string;
    subtitle: string;
    badge: string;
    tag?: string;
    imageUrl: string;
    linkUrl: string;
  };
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
  trustPillars?: Array<{ title: string; text: string; enabled: boolean }>;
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

export const INITIAL_SITE_CONFIG: SiteConfig = {
  announcementText: 'شرایط تست و تعویض هر محصول توی صفحه‌ی خودش نوشته شده؛ قبل از خرید می‌بینیدش.',
  announcementEnabled: true,
  announcementBg: 'from-[#1E4635] to-[#182B22]',
  siteName: 'گُردیه (GORDIYEH)',
  storeName: 'گُردیه',
  siteSlogan: 'فروشگاه گجت‌های کاربردی برای خونه، سفر و باشگاه',
  heroHeadline: 'گجت‌هایی که یه کار روزمره رو راحت‌تر می‌کنن',
  heroSubheadline: 'برای هر محصول می‌گیم چه مشکلی رو حل می‌کنه، چه کاری از دستش برنمی‌آد و شرایط تست و تعویضش چیه.',
  heroBannerUrl: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=1400&q=75&fm=webp',
  promoBanner1: {
    title: 'سینمای خونگی روی دیوار و سقف',
    subtitle: 'پروژکتور مگ‌کیوبیک با وای‌فای و اندروید ۱۱ برای اتاق کم‌نور',
    badge: 'برای اتاق خواب و سفر',
    imageUrl: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=75&fm=webp',
    linkUrl: '/product/portable-smart-projector'
  },
  promoBanner2: {
    title: 'یه دستگاه به‌جای چند کابل روی میز',
    subtitle: 'G-Lamp با اسپیکر بلوتوث، شارژر بی‌سیم ۱۵ وات و ساعت دیجیتال',
    badge: 'برای میز کار و اتاق خواب',
    imageUrl: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=800&q=75&fm=webp',
    linkUrl: '/product/g-lamp-smart-speaker'
  },
  contactPhone: '۰۹۹۸۱۰۶۲۱۰',
  contactAddress: 'تهران، بلوار کشاورز، خیابان وصال شیرازی',
  contactEmail: 'support@gordiyeh.ir',
  supportHours: 'شنبه تا چهارشنبه ۹ تا ۱۹، پنج‌شنبه ۹ تا ۱۴',
  instagramHandle: 'به‌زودی',
  telegramHandle: 'به‌زودی',
  eitaaHandle: 'به‌زودی',
  footerAbout: 'گُردیه فروشگاه گجت‌های کاربردی برای خونه، سفر و باشگاهه. برای هر محصول می‌نویسیم چه مشکلی رو حل می‌کنه و چه کاری از دستش برنمی‌آد.',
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
    { title: 'ارسال با رهگیری', text: 'سفارش‌های تهران با پیک و بقیه‌ی شهرها با پست پیشتاز و کد رهگیری ارسال می‌شن.', enabled: true },
    { title: 'تست و تعویض شفاف', text: 'مهلت و شرایطش برای هر محصول جدا و توی صفحه‌ی خودش نوشته شده.', enabled: true },
    { title: 'توضیح صادقانه', text: 'برای هر محصول می‌نویسیم برای چه کسی مناسبه و برای چه کسی نیست.', enabled: true },
    { title: 'پرداخت و پشتیبانی', text: 'پرداخت از درگاه شاپرکی انجام می‌شه و برای راهنمایی می‌تونید با پشتیبانی تماس بگیرید.', enabled: true },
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
};

export const SITE_CONFIG_STORAGE_KEY = 'commerce_os_site_config';
export const SITE_CONFIG_UPDATED_EVENT = 'commerce_os_site_config_updated';

export function loadSiteConfig(): SiteConfig {
  if (typeof window === 'undefined') return INITIAL_SITE_CONFIG;
  try {
    const saved = localStorage.getItem(SITE_CONFIG_STORAGE_KEY);
    if (!saved) return INITIAL_SITE_CONFIG;
    const parsed = JSON.parse(saved);
    return {
      ...INITIAL_SITE_CONFIG,
      ...parsed,
      contactPhone:
        !parsed.contactPhone || parsed.contactPhone === '۰۲۱-۸۸۲۹۹۰۴۰'
          ? INITIAL_SITE_CONFIG.contactPhone
          : parsed.contactPhone,
      contactAddress:
        !parsed.contactAddress || !String(parsed.contactAddress).trim()
          ? INITIAL_SITE_CONFIG.contactAddress
          : parsed.contactAddress,
      instagramHandle:
        !parsed.instagramHandle || parsed.instagramHandle === '@gordiyeh_gadgets'
          ? INITIAL_SITE_CONFIG.instagramHandle
          : parsed.instagramHandle,
      telegramHandle:
        !parsed.telegramHandle || parsed.telegramHandle === '@gordiyeh_gadgets'
          ? INITIAL_SITE_CONFIG.telegramHandle
          : parsed.telegramHandle,
      eitaaHandle:
        !parsed.eitaaHandle || parsed.eitaaHandle === '@gordiyeh'
          ? INITIAL_SITE_CONFIG.eitaaHandle
          : parsed.eitaaHandle,
      homepageSliders: {
        ...INITIAL_SITE_CONFIG.homepageSliders,
        ...(parsed.homepageSliders || {}),
      },
      trustLicenses: {
        ...INITIAL_SITE_CONFIG.trustLicenses,
        ...(parsed.trustLicenses || {}),
      },
      customSections: Array.isArray(parsed.customSections) ? parsed.customSections : [],
    };
  } catch {
    return INITIAL_SITE_CONFIG;
  }
}

export function saveSiteConfig(config: SiteConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SITE_CONFIG_STORAGE_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent(SITE_CONFIG_UPDATED_EVENT, { detail: config }));
  } catch {}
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

۳. ارائه‌دهندگان خدمات و اشتراک‌گذاری ضروری
بخشی از اطلاعات صرفاً در حد نیاز با درگاه‌های بانکی، شرکت‌های حمل‌ونقل، سرویس‌های پیامک، سرویس هوش مصنوعی پشتیبانی (برای تحلیل پیام‌ها و تصاویر ارسالی شما) و مراجع قانونی ذی‌صلاح به اشتراک گذاشته می‌شود.

۴. معیارهای نگهداری داده‌ها
گُردیه یک بازه زمانی ثابت برای نگهداری همه انواع داده‌ها اعلام نمی‌کند؛ مدت نگهداری بر اساس ضرورت ارائه خدمات، اجرای تعهدات سفارش و خدمات پس از فروش، رسیدگی به اختلافات، امنیت و تکالیف قانونی و مالیاتی تعیین می‌شود.

۵. حقوق کاربر و درخواست حذف حساب یا داده‌ها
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
