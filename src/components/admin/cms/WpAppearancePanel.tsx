import React, { useState } from 'react';
import { SlidersHorizontal, LayoutTemplate, ShieldCheck, Check } from 'lucide-react';
import { SiteConfig, saveSiteConfig, syncSiteConfigToServer } from '../../../utils/cmsStore';
import { CanonicalProduct } from '../../../types';
import { useAccessibleTabs } from '../../../hooks/useAccessibleTabs';

interface WpAppearancePanelProps {
  siteConfig: SiteConfig;
  setSiteConfig: (cfg: SiteConfig) => void;
  products: CanonicalProduct[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const WpAppearancePanel: React.FC<WpAppearancePanelProps> = ({
  siteConfig,
  setSiteConfig,
  products,
  onNotify,
}) => {
  const [subSection, setSubSection] = useState<'sliders' | 'hero' | 'licenses'>('sliders');
  const appearanceTabIds = ['sliders', 'hero', 'licenses'] as const;
  const accessibleTabs = useAccessibleTabs<(typeof appearanceTabIds)[number]>(appearanceTabIds, subSection, setSubSection, 'appearance-panel-tabs');
  const [savedPing, setSavedPing] = useState(false);

  const syncTimerRef = React.useRef<number | null>(null);

  const commitConfig = (updated: SiteConfig, message = 'تنظیمات نمایش ذخیره و روی ویترین اعمال شد.') => {
    setSiteConfig(updated);
    saveSiteConfig(updated);
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(async () => {
      const res = await syncSiteConfigToServer(updated);
      if (res.ok && res.syncedToServer) {
        setSavedPing(true);
        setTimeout(() => setSavedPing(false), 1800);
        onNotify('success', message);
      } else {
        onNotify('error', res.error || 'تغییر در مرورگر ذخیره شد؛ همگام‌سازی با سرور انجام نشد.');
      }
    }, 350);
  };

  const sliders = {
    showDiscounts: true,
    showNewest: true,
    showBestsellers: false,
    deduplicateMode: 'auto' as const,
    discountProductIds: [] as string[],
    newestProductIds: [] as string[],
    bestsellerProductIds: [] as string[],
    ...(siteConfig.homepageSliders || {}),
  };

  const updateSliders = (patch: Partial<NonNullable<SiteConfig['homepageSliders']>>) => {
    commitConfig({
      ...siteConfig,
      homepageSliders: { ...sliders, ...patch },
    });
  };

  const toggleProductInSlider = (
    listKey: 'discountProductIds' | 'newestProductIds' | 'bestsellerProductIds',
    productId: string
  ) => {
    const current = sliders[listKey] || [];
    const next = current.includes(productId)
      ? current.filter((id) => id !== productId)
      : [...current, productId];
    updateSliders({ [listKey]: next });
  };

  return (
    <div className="space-y-4 text-right font-sans">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-main)]">نمایش و سفارشی‌سازی ویترین</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            تنظیم چیدمان اسلایدرها، پیام هیرو، نوار اعلان بالا و پیوندهای مجوز اعتماد فروشگاه
          </p>
        </div>

        {savedPing && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <Check className="w-3.5 h-3.5" />
            <span>ذخیره شد</span>
          </span>
        )}
      </div>

      {/* Sub-navigation strip */}
      <div role="tablist" aria-label="بخش‌های تنظیمات ظاهر ویترین" aria-orientation="horizontal" dir="rtl" className="flex flex-wrap items-center gap-1 border-b border-[var(--border-color)] text-xs">
        {[
          { id: 'sliders' as const, label: 'اسلایدرهای صفحه اصلی', icon: SlidersHorizontal },
          { id: 'hero' as const, label: 'هیرو، نوار اعلان و بنرها', icon: LayoutTemplate },
          { id: 'licenses' as const, label: 'نمادها و مجوزها (/page/licenses)', icon: ShieldCheck },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              {...accessibleTabs.getTabProps(tab.id)}
              className={`px-4 py-2.5 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)] font-bold bg-[var(--bg-surface)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div {...accessibleTabs.getPanelProps(subSection)}>
      {subSection === 'sliders' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
              <h3 className="text-xs font-bold text-[var(--text-main)]">وضعیت نمایش اسلایدرهای ویترین</h3>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {[
                { key: 'showDiscounts' as const, title: 'کالاهای دارای تخفیف', desc: 'نمایش بعد از کارت‌های معرفی' },
                { key: 'showNewest' as const, title: 'تازه‌ترین‌ها', desc: 'نمایش بین دسته‌ها و کاربردها' },
                { key: 'showBestsellers' as const, title: 'پرفروش‌ترین‌ها', desc: 'مناسب بعد از رشد سفارش‌ها' },
              ].map((item) => {
                const enabled = Boolean(sliders[item.key]);
                return (
                  <div key={item.key} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-[var(--text-main)]">{item.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateSliders({ [item.key]: !enabled })}
                      className={`px-3.5 py-1.5 min-h-[34px] rounded text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                        enabled
                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                          : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                      }`}
                    >
                      {enabled ? 'فعال در سایت' : 'مخفی'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
              <h3 className="text-xs font-bold text-[var(--text-main)]">کنترل تکرار کالا بین اسلایدرها</h3>
            </div>
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => updateSliders({ deduplicateMode: 'auto' })}
                className={`p-3.5 rounded-md border text-right transition-colors cursor-pointer ${
                  sliders.deduplicateMode !== 'manual'
                    ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--text-main)]'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                <div className="text-xs font-bold">جلوگیری خودکار از تکرار</div>
                <div className="text-[11px] mt-1 opacity-85">
                  کالای نمایش‌داده‌شده در اسلایدر قبلی در اسلایدر بعدی تکرار نمی‌شود.
                </div>
              </button>

              <button
                type="button"
                onClick={() => updateSliders({ deduplicateMode: 'manual' })}
                className={`p-3.5 rounded-md border text-right transition-colors cursor-pointer ${
                  sliders.deduplicateMode === 'manual'
                    ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--text-main)]'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                <div className="text-xs font-bold">انتخاب دستی محصولات هر اسلایدر</div>
                <div className="text-[11px] mt-1 opacity-85">
                  انتخاب دقیق فهرست محصولات برای هر اسلایدر به‌صورت مستقل.
                </div>
              </button>
            </div>
          </div>

          {sliders.deduplicateMode === 'manual' && (
            <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
                <h3 className="text-xs font-bold text-[var(--text-main)]">انتخاب دستی محصولات</h3>
                <button
                  type="button"
                  onClick={() =>
                    updateSliders({
                      discountProductIds: [],
                      newestProductIds: [],
                      bestsellerProductIds: [],
                    })
                  }
                  className="text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  بازنشانی پیش‌فرض
                </button>
              </div>

              <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
                {[
                  { key: 'discountProductIds' as const, title: 'تخفیف‌دارها' },
                  { key: 'newestProductIds' as const, title: 'تازه‌ترین‌ها' },
                  { key: 'bestsellerProductIds' as const, title: 'پرفروش‌ترین‌ها' },
                ].map((group) => {
                  const selectedIds = sliders[group.key] || [];
                  return (
                    <div key={group.key} className="space-y-2 border-b lg:border-b-0 lg:border-l last:border-0 border-[var(--border-color)] lg:pl-3 pb-3 lg:pb-0">
                      <div className="flex items-center justify-between text-xs font-bold text-[var(--text-main)]">
                        <span>{group.title}</span>
                        <span className="text-[11px] text-[var(--accent-text)] tabular-nums">
                          {selectedIds.length > 0 ? `${selectedIds.length} مورد` : 'پیش‌فرض'}
                        </span>
                      </div>
                      <div className="max-h-52 overflow-y-auto space-y-1.5 pl-1">
                        {products.map((prod) => (
                          <label
                            key={`${group.key}-${prod.id}`}
                            className="flex items-center gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)] cursor-pointer py-0.5"
                          >
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(prod.id)}
                              onChange={() => toggleProductInSlider(group.key, prod.id)}
                              className="rounded border-[var(--border-color)]"
                            />
                            <span className="truncate">{prod.title}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {subSection === 'hero' && (
        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
            <h3 className="text-xs font-bold text-[var(--text-main)]">هویت بخش اصلی (Hero)، نوار اعلان و بنرها</h3>
          </div>
          <div className="p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
              <div>
                <div className="font-bold text-[var(--text-main)]">نوار اعلان بالای صفحه</div>
                <div className="text-[11px] text-[var(--text-muted)]">نمایش پیام سراسری بالای هدر فروشگاه</div>
              </div>
              <button
                type="button"
                onClick={() => commitConfig({ ...siteConfig, announcementEnabled: !siteConfig.announcementEnabled })}
                className={`px-3.5 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                  siteConfig.announcementEnabled
                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                    : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                {siteConfig.announcementEnabled ? 'فعال' : 'غیرفعال'}
              </button>
            </div>

            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">متن نوار اعلان</label>
              <input
                type="text"
                aria-label={"متن نوار اعلان ویترین"}
                value={siteConfig.announcementText}
                onChange={(e) => commitConfig({ ...siteConfig, announcementText: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-medium text-[var(--text-muted)] mb-1">تیتر اصلی هیرو (H1)</label>
                <input
                  type="text"
                  aria-label={"تیتر اصلی هیرو (H1)"}
                  value={siteConfig.heroHeadline}
                  onChange={(e) => {
                    const nextSlides = [...(siteConfig.heroSlides || [])];
                    if (nextSlides[0]) nextSlides[0] = { ...nextSlides[0], title: e.target.value };
                    commitConfig({ ...siteConfig, heroHeadline: e.target.value, heroSlides: nextSlides });
                  }}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--text-muted)] mb-1">زیرعنوان هیرو</label>
                <input
                  type="text"
                  aria-label={"زیرعنوان هیرو"}
                  value={siteConfig.heroSubheadline}
                  onChange={(e) => {
                    const nextSlides = [...(siteConfig.heroSlides || [])];
                    if (nextSlides[0]) nextSlides[0] = { ...nextSlides[0], subtitle: e.target.value };
                    commitConfig({ ...siteConfig, heroSubheadline: e.target.value, heroSlides: nextSlides });
                  }}
                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2 border-t border-[var(--border-color)]">
              <div className="space-y-2">
                <div className="font-bold text-[var(--text-main)]">بنر تبلیغاتی اول</div>
                <input
                  type="text"
                  aria-label="عنوان بنر تبلیغاتی اول"
                  placeholder="عنوان"
                  value={siteConfig.promoBanner1.title}
                  onChange={(e) =>
                    commitConfig({
                      ...siteConfig,
                      promoBanner1: { ...siteConfig.promoBanner1, title: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
                <input
                  type="text"
                  aria-label="زیرعنوان بنر تبلیغاتی اول"
                  placeholder="زیرعنوان"
                  value={siteConfig.promoBanner1.subtitle}
                  onChange={(e) =>
                    commitConfig({
                      ...siteConfig,
                      promoBanner1: { ...siteConfig.promoBanner1, subtitle: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
              </div>

              <div className="space-y-2">
                <div className="font-bold text-[var(--text-main)]">بنر تبلیغاتی دوم</div>
                <input
                  type="text"
                  aria-label="عنوان بنر تبلیغاتی دوم"
                  placeholder="عنوان"
                  value={siteConfig.promoBanner2.title}
                  onChange={(e) =>
                    commitConfig({
                      ...siteConfig,
                      promoBanner2: { ...siteConfig.promoBanner2, title: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
                <input
                  type="text"
                  aria-label="زیرعنوان بنر تبلیغاتی دوم"
                  placeholder="زیرعنوان"
                  value={siteConfig.promoBanner2.subtitle}
                  onChange={(e) =>
                    commitConfig({
                      ...siteConfig,
                      promoBanner2: { ...siteConfig.promoBanner2, subtitle: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {subSection === 'licenses' && (
        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
            <h3 className="text-xs font-bold text-[var(--text-main)]">
              پیوندها و شناسه‌های نماد اعتماد (/page/licenses)
            </h3>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">لینک استعلام اینماد (eNamad URL)</label>
              <input
                type="url"
                dir="ltr"
                placeholder="https://trustseal.enamad.ir/?id=...&Code=..."
                aria-label={"نشانی استعلام اینماد"}
                value={siteConfig.trustLicenses?.enamadUrl || ''}
                onChange={(e) =>
                  commitConfig({
                    ...siteConfig,
                    trustLicenses: { ...(siteConfig.trustLicenses || {}), enamadUrl: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
              />
            </div>

            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">شناسه اینماد</label>
              <input
                type="text"
                dir="ltr"
                placeholder="123456"
                aria-label={"شناسه اینماد"}
                value={siteConfig.trustLicenses?.enamadCode || ''}
                onChange={(e) =>
                  commitConfig({
                    ...siteConfig,
                    trustLicenses: { ...(siteConfig.trustLicenses || {}), enamadCode: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
              />
            </div>

            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">گواهی پرداخت زرین‌پال</label>
              <input
                type="url"
                dir="ltr"
                placeholder="https://www.zarinpal.com/trustPage/..."
                aria-label={"نشانی گواهی پرداخت زرین‌پال"}
                value={siteConfig.trustLicenses?.zarinpalUrl || ''}
                onChange={(e) =>
                  commitConfig({
                    ...siteConfig,
                    trustLicenses: { ...(siteConfig.trustLicenses || {}), zarinpalUrl: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
              />
            </div>

            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">ساماندهی / اتحادیه کشوری</label>
              <input
                type="url"
                dir="ltr"
                placeholder="https://logo.samandehi.ir/Verify.aspx?..."
                aria-label={"نشانی اعتبارسنجی ساماندهی"}
                value={siteConfig.trustLicenses?.samandehiUrl || ''}
                onChange={(e) =>
                  commitConfig({
                    ...siteConfig,
                    trustLicenses: { ...(siteConfig.trustLicenses || {}), samandehiUrl: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
              />
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
