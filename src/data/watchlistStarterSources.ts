import type { WatchlistSourceType } from "../types";

export interface WatchlistStarterSource {
  name: string; siteUrl: string; sourceType: WatchlistSourceType;
  scope: "FULL_SITE" | "CATEGORIES"; categoryLabel: string; categoryUrl: string;
  scheduleMinutes: number; maxItemsPerScan: number; enabled: boolean;
}

// Starter sources are paused. Review access and extraction quality before enabling scans.
export const WATCHLIST_STARTER_SOURCES: WatchlistStarterSource[] = [
  { name: "دیجی‌کالا", siteUrl: "https://www.digikala.com/", sourceType: "MARKETPLACE", scope: "FULL_SITE", categoryLabel: "کل فروشگاه", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "تکنولایف", siteUrl: "https://www.technolife.com/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "کل فروشگاه دیجیتال", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "ترب", siteUrl: "https://torob.com/", sourceType: "PRICE_COMPARISON", scope: "FULL_SITE", categoryLabel: "صفحه اصلی ترب", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "گجتیم", siteUrl: "https://gadgetim.ir/shop/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "فروشگاه و مرتب‌سازی پرفروش", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "های‌گجت", siteUrl: "https://higajet.com/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "پرفروش‌های دسته‌ها", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "گجت‌لایف", siteUrl: "https://gajetlife.com/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "گجت و سبک زندگی", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Geekbuying", siteUrl: "https://www.geekbuying.com/bestselling", sourceType: "SPECIALTY_STORE", scope: "CATEGORIES", categoryLabel: "Best Sellers", categoryUrl: "https://www.geekbuying.com/bestselling", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Banggood", siteUrl: "https://www.banggood.com/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "Consumer Electronics", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Sharper Image", siteUrl: "https://sharperimage.com/collections/gadgets", sourceType: "SPECIALTY_STORE", scope: "CATEGORIES", categoryLabel: "Gadgets", categoryUrl: "https://sharperimage.com/collections/gadgets", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Firebox", siteUrl: "https://firebox.com/gadgets", sourceType: "SPECIALTY_STORE", scope: "CATEGORIES", categoryLabel: "Gadget Gifts", categoryUrl: "https://firebox.com/gadgets", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Hammacher Schlemmer", siteUrl: "https://hammacher.com/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "New Arrivals & Unique Products", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "B&H Photo Video", siteUrl: "https://www.bhphotovideo.com/", sourceType: "SPECIALTY_STORE", scope: "FULL_SITE", categoryLabel: "Electronics & Accessories", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Anker", siteUrl: "https://www.anker.com/collections/best-seller", sourceType: "OFFICIAL_BRAND", scope: "CATEGORIES", categoryLabel: "Best Sellers", categoryUrl: "https://www.anker.com/collections/best-seller", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Baseus", siteUrl: "https://www.baseus.com/collections/best-selling-products", sourceType: "OFFICIAL_BRAND", scope: "CATEGORIES", categoryLabel: "Best Selling Products", categoryUrl: "https://www.baseus.com/collections/best-selling-products", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Satechi", siteUrl: "https://satechi.com/collections/best-sellers", sourceType: "OFFICIAL_BRAND", scope: "CATEGORIES", categoryLabel: "Best Sellers", categoryUrl: "https://satechi.com/collections/best-sellers", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Peak Design", siteUrl: "https://www.peakdesign.com/collections/best-sellers", sourceType: "OFFICIAL_BRAND", scope: "CATEGORIES", categoryLabel: "Best Sellers", categoryUrl: "https://www.peakdesign.com/collections/best-sellers", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "MOFT", siteUrl: "https://www.moft.com/collections/laptop-accessories", sourceType: "OFFICIAL_BRAND", scope: "CATEGORIES", categoryLabel: "Laptop Accessories", categoryUrl: "https://www.moft.com/collections/laptop-accessories", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "Nomad", siteUrl: "https://nomadgoods.com/eu/pages/best-sellers", sourceType: "OFFICIAL_BRAND", scope: "CATEGORIES", categoryLabel: "Best Sellers", categoryUrl: "https://nomadgoods.com/eu/pages/best-sellers", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
  { name: "DJI Store", siteUrl: "https://store.dji.com/", sourceType: "OFFICIAL_BRAND", scope: "FULL_SITE", categoryLabel: "Official Store", categoryUrl: "", scheduleMinutes: 1440, maxItemsPerScan: 25, enabled: false },
];
