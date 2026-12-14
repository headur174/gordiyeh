/**
 * Canonical Section-Level RBAC Catalog for Gordiyeh Commerce OS.
 *
 * Supports:
 *  - Built-in roles (SUPER_ADMIN, PUBLISHER, EDITOR, AUTHOR)
 *  - Custom roles created/edited/deleted dynamically by SUPER_ADMIN
 *  - Access Levels ("میزان دسترسی"): NONE | READ | WRITE | FULL
 *  - Action Types ("انواع دسترسی"): VIEW | EDIT | APPROVE | DELETE (+ optional expiration)
 *  - Bidirectional management: Role/User -> Sections AND Section -> Roles/Users
 */

export type BuiltinAdminRole = "SUPER_ADMIN" | "PUBLISHER" | "EDITOR" | "AUTHOR" | "SUPPORT_AGENT";
export type AdminRole = BuiltinAdminRole | (string & {});

export type PermissionCategory = "orders" | "content" | "catalog" | "system";

export type AccessLevel = "NONE" | "READ" | "WRITE" | "FULL";
export type AccessActionType = "VIEW" | "EDIT" | "APPROVE" | "DELETE";

export const VALID_ACCESS_LEVELS: readonly AccessLevel[] = ["NONE", "READ", "WRITE", "FULL"];
export const VALID_ACCESS_ACTIONS: readonly AccessActionType[] = ["VIEW", "EDIT", "APPROVE", "DELETE"];

export const ACCESS_LEVEL_LABELS_FA: Record<AccessLevel, string> = {
  NONE: "عدم دسترسی",
  READ: "فقط مشاهده (خواندنی)",
  WRITE: "مشاهده و ویرایش",
  FULL: "دسترسی کامل (تایید و حذف)",
};

export const ACCESS_ACTION_LABELS_FA: Record<AccessActionType, string> = {
  VIEW: "مشاهده",
  EDIT: "ثبت و ویرایش",
  APPROVE: "تایید و انتشار",
  DELETE: "حذف",
};

export function actionsForLevel(level: AccessLevel): AccessActionType[] {
  switch (level) {
    case "FULL":
      return ["VIEW", "EDIT", "APPROVE", "DELETE"];
    case "WRITE":
      return ["VIEW", "EDIT"];
    case "READ":
      return ["VIEW"];
    default:
      return [];
  }
}

export function normalizeAccessLevel(val: unknown): AccessLevel {
  const up = String(val || "").trim().toUpperCase();
  if (up === "FULL" || up === "WRITE" || up === "READ" || up === "NONE") {
    return up;
  }
  return "NONE";
}

export function normalizeAccessActions(raw: unknown, fallbackLevel: AccessLevel = "NONE"): AccessActionType[] {
  if (!Array.isArray(raw)) {
    return actionsForLevel(fallbackLevel);
  }
  const set = new Set<AccessActionType>();
  for (const item of raw) {
    const up = String(item || "").trim().toUpperCase();
    if (up === "VIEW" || up === "EDIT" || up === "APPROVE" || up === "DELETE") {
      set.add(up);
    }
  }
  // Having EDIT/APPROVE/DELETE implies VIEW for UI visibility
  if (set.size > 0) set.add("VIEW");
  return VALID_ACCESS_ACTIONS.filter((a) => set.has(a));
}

export function inferLevelFromActions(actions: AccessActionType[]): AccessLevel {
  const set = new Set(actions);
  if (set.size === 0) return "NONE";
  if (set.has("DELETE") && set.has("APPROVE") && set.has("EDIT") && set.has("VIEW")) return "FULL";
  if (set.has("EDIT") || set.has("APPROVE") || set.has("DELETE")) return "WRITE";
  return "READ";
}

export type PermissionKey =
  | "dashboard.briefing"
  | "cms.content"
  | "cms.design"
  | "podcast.edit"
  | "podcast.produce"
  | "podcast.publish"
  | "orders.operations"
  | "orders.state_manage"
  | "orders.notifications"
  | "orders.payments_refunds"
  | "orders.manager_approve"
  | "support.manage"
  | "support.configure"
  | "support.owner_approve"
  | "catalog.manage"
  | "suppliers.manage"
  | "rules.automation"
  | "finances.governance"
  | "settings.system";

export interface SectionPermissionDef {
  key: PermissionKey;
  labelFa: string;
  descriptionFa: string;
  category: PermissionCategory;
  sensitive?: boolean;
}

export const PERMISSION_CATEGORIES: Array<{ id: PermissionCategory; labelFa: string }> = [
  { id: "orders", labelFa: "فروش، سفارش‌ها و امور مالی سفارش" },
  { id: "content", labelFa: "محتوا، طراحی و استودیو پادکست" },
  { id: "catalog", labelFa: "محصولات، تأمین‌کنندگان و قوانین" },
  { id: "system", labelFa: "حاکمیت مالی، تنظیمات و امنیت" },
];

export const PERMISSIONS_CATALOG: readonly SectionPermissionDef[] = [
  {
    key: "orders.operations",
    labelFa: "عملیات سفارش و ارسال",
    descriptionFa: "مشاهده پرونده سفارش، استعلام تأمین‌کننده و ثبت ارسال و کد رهگیری",
    category: "orders",
  },
  {
    key: "orders.state_manage",
    labelFa: "تغییر وضعیت سفارش و Hold",
    descriptionFa: "انتقال به آماده‌سازی، ثبت تحویل نهایی، لغو سفارش و آزادسازی توقف امنیتی",
    category: "orders",
    sensitive: true,
  },
  {
    key: "orders.notifications",
    labelFa: "پیام‌رسانی هیبریدی به مشتریان",
    descriptionFa: "مشاهده صف پیام‌ها، تلاش مجدد پیامک و ثبت ارسال دستی (واتساپ/ایتا/تماس)",
    category: "orders",
  },
  {
    key: "orders.payments_refunds",
    labelFa: "تطبیق پرداخت و بازپرداخت‌ها",
    descriptionFa: "تطبیق دستی فیش بانکی و مدیریت ۴ مرحله‌ای بازپرداخت سفارش‌ها",
    category: "orders",
    sensitive: true,
  },
  {
    key: "orders.manager_approve",
    labelFa: "تأیید مستقیم پیش از ارسال (به جای تأمین‌کننده)",
    descriptionFa: "صدور مجوز مستقیم آماده‌سازی و ارسال سفارش بدون نیاز به استعلام تأمین‌کننده",
    category: "orders",
    sensitive: true,
  },
  {
    key: "support.manage",
    labelFa: "مرکز پشتیبانی، گفتگوهای زنده، تیکت و گزارش‌ها",
    descriptionFa: "مشاهده و پاسخ به گفتگوهای زنده و تیکت‌ها، بررسی گزارش‌های خطا و تغییر وضعیت حضور پشتیبان",
    category: "orders",
  },
  {
    key: "support.configure",
    labelFa: "پیکربندی دستیار هوشمند، منابع دانش و اسناد حقوقی",
    descriptionFa: "تنظیم رفتار دستیار هوشمند گُردیه، مسیرهای پشتیبانی، دانش مرجع تأییدشده و نسخه‌های اسناد قانونی",
    category: "system",
    sensitive: true,
  },
  {
    key: "support.owner_approve",
    labelFa: "تأیید مالک گُردیه برای تصمیمات مالی و استثنائات",
    descriptionFa: "تایید یا رد جبران خسارت، استرداد خارج از قاعده، اعتبار مالی، تخفیف استثنایی و استثنای قوانین فروشگاه",
    category: "system",
    sensitive: true,
  },
  {
    key: "dashboard.briefing",
    labelFa: "پیشخوان ناظر و خلاصه روزانه",
    descriptionFa: "دسترسی به صفحه اول داشبورد مدیریتی و خلاصه شاخص‌های روزانه",
    category: "content",
  },
  {
    key: "cms.content",
    labelFa: "نوشته‌ها، برگه‌ها و رسانه (CMS)",
    descriptionFa: "ایجاد و ویرایش مقالات، برگه‌های ایستا و مدیریت کتابخانه رسانه",
    category: "content",
  },
  {
    key: "cms.design",
    labelFa: "طراحی، پوسته‌ها، المنتور و سئو",
    descriptionFa: "مدیریت ظاهر فروشگاه، پوسته‌ها، صفحه‌ساز المنتور، سئو رنک‌مث و افزونه‌ها",
    category: "content",
  },
  {
    key: "podcast.edit",
    labelFa: "پادکست: ویرایش اسکریپت و پیش‌نویس",
    descriptionFa: "دسترسی به استودیو پادکست، ویرایش متن بخش‌ها و ارسال برای بازبینی",
    category: "content",
  },
  {
    key: "podcast.produce",
    labelFa: "پادکست: تایید، TTS، مونتاژ و ویدئو",
    descriptionFa: "تایید اسکریپت/صوت/ویدئو، تولید گفتار (TTS)، میکس نهایی و فرهنگ تلفظ",
    category: "content",
  },
  {
    key: "podcast.publish",
    labelFa: "پادکست: انتشار نهایی و بازگشت نسخه",
    descriptionFa: "انتشار روی سایت، RSS.com و یوتیوب، زمان‌بندی انتشار و مدیریت نسخه‌ها",
    category: "content",
    sensitive: true,
  },
  {
    key: "catalog.manage",
    labelFa: "محصولات (ووکامرس)، تأییدها و کارهای دستی",
    descriptionFa: "ویرایش و افزودن محصول، قیمت‌گذاری، صف تایید ناظر و کارهای دستی",
    category: "catalog",
  },
  {
    key: "suppliers.manage",
    labelFa: "مدیریت تأمین‌کنندگان",
    descriptionFa: "مشاهده، افزودن و تغییر وضعیت تأمین‌کنندگان فروشگاه",
    category: "catalog",
  },
  {
    key: "rules.automation",
    labelFa: "موتور قوانین، کمپین‌ها و هوش مصنوعی",
    descriptionFa: "تنظیم قوانین تجاری، شبیه‌ساز کمپین، حافظه تصمیمات و دستیار",
    category: "catalog",
  },
  {
    key: "finances.governance",
    labelFa: "حاکمیت مالی و گزارش‌های بودجه",
    descriptionFa: "مشاهده وضعیت مالی و کنترل بودجه مصرفی سرویس‌ها",
    category: "system",
    sensitive: true,
  },
  {
    key: "settings.system",
    labelFa: "تنظیمات، درگاه‌ها، یکپارچه‌سازی و امنیت",
    descriptionFa: "تنظیم درگاه پرداخت و پیامک، ترب/ایمالز/دیجی‌کالا، و پنل امنیت و COCA",
    category: "system",
    sensitive: true,
  },
] as const;

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSIONS_CATALOG.map((p) => p.key);

export const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);

export function isValidPermissionKey(val: unknown): val is PermissionKey {
  return typeof val === "string" && VALID_PERMISSION_SET.has(val);
}

export interface RoleDefinitionMeta {
  id: string;
  label: string;
  desc: string;
  isBuiltin: boolean;
}

export const BUILTIN_ROLE_DEFINITIONS: readonly RoleDefinitionMeta[] = [
  {
    id: "SUPER_ADMIN",
    label: "مدیر کل و مالک (Super Admin / Owner)",
    desc: "دسترسی کامل و قفل‌نشدنی به همه بخش‌ها، تایید استثنائات مالی و مدیریت نقش‌ها",
    isBuiltin: true,
  },
  {
    id: "PUBLISHER",
    label: "ناشر / سردبیر (Publisher)",
    desc: "عملیات مالی و انتشار نهایی (قابل تنظیم میزان و نوع دسترسی توسط مدیر کل)",
    isBuiltin: true,
  },
  {
    id: "EDITOR",
    label: "ویراستار (Editor)",
    desc: "تولید محتوا، بازبینی رسانه و پیگیری عملیات ارسال (قابل تنظیم توسط مدیر کل)",
    isBuiltin: true,
  },
  {
    id: "AUTHOR",
    label: "نویسنده (Author)",
    desc: "پیش‌نویس محتوا و پادکست (قابل تنظیم توسط مدیر کل برای هر بخش)",
    isBuiltin: true,
  },
  {
    id: "SUPPORT_AGENT",
    label: "پشتیبان مشتریان (Support Agent)",
    desc: "پاسخگویی زنده به گفتگوها، مدیریت تیکت‌ها، بررسی گزارش‌های خطا و ثبت وضعیت حضور آنلاین",
    isBuiltin: true,
  },
];

export const BUILTIN_ROLE_IDS = new Set<string>(BUILTIN_ROLE_DEFINITIONS.map((r) => r.id));

export const DEFAULT_ROLE_PERMISSIONS: Record<BuiltinAdminRole, readonly PermissionKey[]> = {
  SUPER_ADMIN: ALL_PERMISSION_KEYS,
  PUBLISHER: [
    "dashboard.briefing",
    "cms.content",
    "cms.design",
    "podcast.edit",
    "podcast.produce",
    "podcast.publish",
    "orders.operations",
    "orders.state_manage",
    "orders.notifications",
    "orders.payments_refunds",
    "support.manage",
    "support.configure",
    "catalog.manage",
    "suppliers.manage",
    "rules.automation",
    "finances.governance",
  ],
  EDITOR: [
    "dashboard.briefing",
    "cms.content",
    "cms.design",
    "podcast.edit",
    "podcast.produce",
    "orders.operations",
    "orders.notifications",
    "support.manage",
    "catalog.manage",
    "suppliers.manage",
  ],
  AUTHOR: [
    "dashboard.briefing",
    "cms.content",
    "podcast.edit",
  ],
  SUPPORT_AGENT: [
    "dashboard.briefing",
    "orders.operations",
    "orders.notifications",
    "support.manage",
  ],
};
