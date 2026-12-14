import React, { useState } from 'react';
import {
  Save,
  Check,
  Image as ImageIcon,
  X,
  ArrowRight,
  ChevronLeft,
  SlidersHorizontal,
  LayoutTemplate,
  Megaphone,
  Layers,
  Phone,
  Sparkles,
  HelpCircle,
  Plus,
  Trash2,
  Type,
  ExternalLink,
} from 'lucide-react';
import {
  SiteConfig,
  SiteTextBlock,
  SiteTextSlot,
  HomeFaqItem,
  syncSiteConfigToServer,
} from '../../utils/cmsStore';
import { CanonicalProduct } from '../../types';

interface SiteVisualEditorProps {
  isOpen: boolean;
  onClose: () => void;
  config: SiteConfig;
  onSaveConfig: (newConfig: SiteConfig) => void;
  products?: CanonicalProduct[];
  onOpenFullTextsManager?: () => void;
}

type CustomizerSection =
  | 'root'
  | 'sliders'
  | 'hero'
  | 'announcement'
  | 'banners'
  | 'faqs'
  | 'blocks'
  | 'contact';

const SECTION_MENU: Array<{
  id: Exclude<CustomizerSection, 'root'>;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'sliders',
    label: 'اسلایدرهای صفحه اصلی',
    desc: 'نمایش یا مخفی‌سازی تخفیف‌ها، تازه‌ترین‌ها و انتخاب دستی کالا',
    icon: SlidersHorizontal,
  },
  {
    id: 'hero',
    label: 'سربرگ و تصویر اصلی (Hero)',
    desc: 'سرتیتر، زیرعنوان توضیحی و بنر اول صفحه',
    icon: LayoutTemplate,
  },
  {
    id: 'announcement',
    label: 'نوار اعلان بالای سایت',
    desc: 'متن اطلاع‌رسانی بالای هدر فروشگاه',
    icon: Megaphone,
  },
  {
    id: 'banners',
    label: 'بنرهای تبلیغاتی دوتایی',
    desc: 'ویرایش بنر راست و چپ صفحه نخست',
    icon: Layers,
  },
  {
    id: 'faqs',
    label: 'سوالات متداول و اعتماد',
    desc: 'افزودن، ویرایش یا حذف پرسش‌های متداول صفحه اصلی',
    icon: HelpCircle,
  },
  {
    id: 'blocks',
    label: 'افزودن باکس متنی به بخش‌ها',
    desc: 'درج یا حذف باکس متن در بالای هدر، هیرو، کاتالوگ، فوتر و...',
    icon: Type,
  },
  {
    id: 'contact',
    label: 'اطلاعات تماس، فوتر و کپی‌رایت',
    desc: 'تلفن پشتیبانی، نشانی، معرفی و متن کپی‌رایت فوتر',
    icon: Phone,
  },
];

const SLOT_OPTIONS: Array<{ value: SiteTextSlot; label: string }> = [
  { value: 'TOP_BAR', label: 'بالای سایت (زیر هدر)' },
  { value: 'HERO_BELOW', label: 'زیر هیرو و کارت‌های ویژه' },
  { value: 'HOME_SECTIONS', label: 'میانه صفحه اصلی' },
  { value: 'FAQ_AFTER', label: 'پس از سوالات متداول' },
  { value: 'CATALOG_TOP', label: 'بالای کاتالوگ محصولات' },
  { value: 'PRODUCT_DETAIL', label: 'صفحه جزئیات محصول' },
  { value: 'BLOG_TOP', label: 'بالای مجله / بلاگ' },
  { value: 'HELP_CENTER', label: 'مرکز راهنما و پیگیری' },
  { value: 'CHECKOUT', label: 'سبد خرید و تسویه' },
  { value: 'DASHBOARD', label: 'پنل کاربری مشتری' },
  { value: 'FOOTER_TOP', label: 'بالای فوتر سایت' },
];

export const SiteVisualEditor: React.FC<SiteVisualEditorProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  products = [],
  onOpenFullTextsManager,
}) => {
  const [formData, setFormData] = useState<SiteConfig>(config);
  const [activeSection, setActiveSection] = useState<CustomizerSection>('root');
  const [isRewriting, setIsRewriting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  React.useEffect(() => {
    setFormData(config);
  }, [config]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    const res = await syncSiteConfigToServer(formData);
    setIsSaving(false);
    if (!res.ok) {
      setSaveError(res.error || 'خطا در ثبت تغییرات روی سرور');
      return;
    }
    onSaveConfig(res.config);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 900);
  };

  const handleAIRewrite = async (fieldKey: 'heroHeadline' | 'heroSubheadline' | 'announcementText') => {
    setIsRewriting(true);
    try {
      const res = await fetch('/api/ask-commerce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `لطفا این متن فروشگاهی را بازنویسی جذاب، ترغیب‌کننده و کوتاه کن (فقط یک جمله فارسی پیشنهاد بده): "${formData[fieldKey]}"`,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.reply) {
          const cleanText = data.reply.replace(/["*]/g, '').trim();
          setFormData((prev) => ({ ...prev, [fieldKey]: cleanText }));
        }
      }
    } catch {
      if (fieldKey === 'heroHeadline') {
        setFormData((prev) => ({ ...prev, heroHeadline: 'تجربه خریدی شفاف، هوشمند و لذت‌بخش با اصالت قطعی' }));
      }
    } finally {
      setIsRewriting(false);
    }
  };

  const activeMeta = SECTION_MENU.find((s) => s.id === activeSection);
  const homeFaqs: HomeFaqItem[] = formData.homeFaqs || [];
  const textBlocks: SiteTextBlock[] = formData.sectionTextBlocks || [];

  const updateHeroSync = (patch: Partial<SiteConfig>) => {
    setFormData((prev) => {
      const next = { ...prev, ...patch };
      if (Array.isArray(next.heroSlides) && next.heroSlides.length > 0) {
        const s0 = { ...next.heroSlides[0] };
        if (patch.heroHeadline !== undefined) s0.title = patch.heroHeadline;
        if (patch.heroSubheadline !== undefined) s0.subtitle = patch.heroSubheadline;
        if (patch.heroBannerUrl !== undefined) s0.imageUrl = patch.heroBannerUrl;
        next.heroSlides = [s0, ...next.heroSlides.slice(1)];
      }
      return next;
    });
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[420px] bg-[var(--bg-surface)] border-l border-[var(--border-color)] shadow-2xl flex flex-col font-sans text-right text-[var(--text-main)]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
        <div className="flex items-center gap-2 min-w-0">
          {activeSection !== 'root' && (
            <button
              type="button"
              onClick={() => setActiveSection('root')}
              className="p-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] cursor-pointer shrink-0"
              aria-label="بازگشت به فهرست بخش‌ها"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <div className="text-[10px] text-[var(--text-muted)]">
              {activeSection === 'root' ? 'ویرایشگر زنده ویترین' : 'در حال ویرایش بخش:'}
            </div>
            <h2 className="text-xs font-bold text-[var(--text-main)] truncate">
              {activeMeta ? activeMeta.label : 'ویرایش، حذف و افزودن متون سایت'}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded hover:bg-[var(--bg-card-hover)] cursor-pointer shrink-0"
          aria-label="بستن"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {activeSection === 'root' && (
          <div className="divide-y divide-[var(--border-color)]">
            {onOpenFullTextsManager && (
              <div className="p-4 bg-[var(--accent-soft)]/50 border-b border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullTextsManager();
                  }}
                  className="w-full py-2.5 px-3 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>مدیریت کامل متون و کل بخش‌های سایت در پنل ادمین</span>
                </button>
              </div>
            )}

            {SECTION_MENU.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-[var(--bg-card-hover)]/45 transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-main)]">{item.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.desc}</div>
                    </div>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              );
            })}
          </div>
        )}

        {activeSection === 'hero' && (
          <div className="p-4 space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[var(--text-main)]">سرتیتر اصلی (H1)</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateHeroSync({ heroHeadline: '' })}
                    className="text-[11px] text-rose-500 hover:underline cursor-pointer"
                  >
                    حذف متن
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAIRewrite('heroHeadline')}
                    disabled={isRewriting}
                    className="text-[11px] text-[var(--accent-text)] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>پیشنهاد بازنویسی</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                value={formData.heroHeadline}
                onChange={(e) => updateHeroSync({ heroHeadline: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded p-2.5 text-xs text-[var(--text-main)]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[var(--text-main)]">زیرعنوان توضیحی</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateHeroSync({ heroSubheadline: '' })}
                    className="text-[11px] text-rose-500 hover:underline cursor-pointer"
                  >
                    حذف متن
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAIRewrite('heroSubheadline')}
                    disabled={isRewriting}
                    className="text-[11px] text-[var(--accent-text)] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>پیشنهاد بازنویسی</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={formData.heroSubheadline}
                onChange={(e) => updateHeroSync({ heroSubheadline: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded p-2.5 text-xs text-[var(--text-main)]"
              />
            </div>

            <div>
              <label className="font-bold text-[var(--text-main)] mb-1 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>نشانی تصویر پس‌زمینه هیرو</span>
              </label>
              <input
                type="url"
                dir="ltr"
                value={formData.heroBannerUrl}
                onChange={(e) => updateHeroSync({ heroBannerUrl: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs font-mono text-[var(--text-main)]"
              />
              {formData.heroBannerUrl && (
                <div className="mt-2 rounded overflow-hidden border border-[var(--border-color)] h-28 bg-[var(--bg-card)]">
                  <img src={formData.heroBannerUrl} alt="Preview" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
          </div>
        )}

        {activeSection === 'announcement' && (
          <div className="p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between p-3 bg-[var(--bg-main)] rounded border border-[var(--border-color)]">
              <span className="font-bold text-[var(--text-main)]">نمایش نوار اعلان بالای صفحه</span>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, announcementEnabled: !formData.announcementEnabled })}
                className={`px-3 py-1 rounded text-[11px] font-bold cursor-pointer ${
                  formData.announcementEnabled
                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                    : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                }`}
              >
                {formData.announcementEnabled ? 'فعال' : 'مخفی'}
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-bold text-[var(--text-main)]">متن نوار اعلان</label>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, announcementText: '' })}
                  className="text-[11px] text-rose-500 hover:underline cursor-pointer"
                >
                  حذف متن
                </button>
              </div>
              <textarea
                rows={3}
                value={formData.announcementText}
                onChange={(e) => setFormData({ ...formData, announcementText: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded p-2.5 text-xs text-[var(--text-main)]"
              />
            </div>
          </div>
        )}

        {activeSection === 'sliders' && (() => {
          const sliders = {
            showDiscounts: true,
            showNewest: true,
            showBestsellers: false,
            deduplicateMode: 'auto' as const,
            discountProductIds: [] as string[],
            newestProductIds: [] as string[],
            bestsellerProductIds: [] as string[],
            ...(formData.homepageSliders || {}),
          };

          const toggleProductInSlider = (
            listKey: 'discountProductIds' | 'newestProductIds' | 'bestsellerProductIds',
            productId: string
          ) => {
            const current = sliders[listKey] || [];
            const next = current.includes(productId)
              ? current.filter((id) => id !== productId)
              : [...current, productId];
            setFormData({
              ...formData,
              homepageSliders: { ...sliders, [listKey]: next },
            });
          };

          return (
            <div className="p-4 space-y-4 text-xs">
              <div className="rounded border border-[var(--border-color)] divide-y divide-[var(--border-color)] bg-[var(--bg-main)]">
                {[
                  { key: 'showDiscounts' as const, label: 'اسلایدر کالاهای دارای تخفیف' },
                  { key: 'showNewest' as const, label: 'اسلایدر تازه‌ترین‌ها' },
                  { key: 'showBestsellers' as const, label: 'اسلایدر پرفروش‌ترین‌ها' },
                ].map((item) => {
                  const enabled = Boolean(sliders[item.key]);
                  return (
                    <div key={item.key} className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-main)]">{item.label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            homepageSliders: { ...sliders, [item.key]: !enabled },
                          })
                        }
                        className={`px-3 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          enabled
                            ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                            : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                        }`}
                      >
                        {enabled ? 'آشکار' : 'مخفی'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <span className="font-bold text-[var(--text-main)] block">نحوه مدیریت تکرار کالا</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        homepageSliders: { ...sliders, deduplicateMode: 'auto' },
                      })
                    }
                    className={`p-2.5 rounded border text-right cursor-pointer ${
                      sliders.deduplicateMode !== 'manual'
                        ? 'bg-[var(--accent-soft)] border-[var(--border-active)] font-bold'
                        : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    خودکار (بدون تکرار)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        homepageSliders: { ...sliders, deduplicateMode: 'manual' },
                      })
                    }
                    className={`p-2.5 rounded border text-right cursor-pointer ${
                      sliders.deduplicateMode === 'manual'
                        ? 'bg-[var(--accent-soft)] border-[var(--border-active)] font-bold'
                        : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    دستی (انتخاب دلخواه)
                  </button>
                </div>
              </div>

              {sliders.deduplicateMode === 'manual' && products.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-[var(--border-color)]">
                  {[
                    { key: 'discountProductIds' as const, title: 'کالاهای دارای تخفیف' },
                    { key: 'newestProductIds' as const, title: 'تازه‌ترین‌ها' },
                    { key: 'bestsellerProductIds' as const, title: 'پرفروش‌ترین‌ها' },
                  ].map((group) => {
                    const selectedIds = sliders[group.key] || [];
                    return (
                      <div key={group.key} className="space-y-1">
                        <div className="font-bold text-[var(--text-main)] flex items-center justify-between">
                          <span>{group.title}</span>
                          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {selectedIds.length} مورد
                          </span>
                        </div>
                        <div className="max-h-28 overflow-y-auto space-y-1 p-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
                          {products.map((prod) => (
                            <label
                              key={`${group.key}-${prod.id}`}
                              className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(prod.id)}
                                onChange={() => toggleProductInSlider(group.key, prod.id)}
                              />
                              <span className="truncate">{prod.title}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {activeSection === 'banners' && (
          <div className="p-4 space-y-4 text-xs">
            <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-[var(--text-main)]">بنر اول (سمت راست)</div>
                <button
                  type="button"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      promoBanner1: {
                        ...formData.promoBanner1,
                        enabled: formData.promoBanner1.enabled === false,
                      },
                    })
                  }
                  className="text-[11px] font-bold text-[var(--accent-primary)] cursor-pointer"
                >
                  {formData.promoBanner1.enabled !== false ? 'فعال' : 'مخفی'}
                </button>
              </div>
              <input
                type="text"
                value={formData.promoBanner1.title}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    promoBanner1: { ...formData.promoBanner1, title: e.target.value },
                  })
                }
                placeholder="عنوان بنر"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
              />
              <input
                type="text"
                value={formData.promoBanner1.subtitle}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    promoBanner1: { ...formData.promoBanner1, subtitle: e.target.value },
                  })
                }
                placeholder="زیرعنوان"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
              />
              <input
                type="url"
                dir="ltr"
                value={formData.promoBanner1.imageUrl}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    promoBanner1: { ...formData.promoBanner1, imageUrl: e.target.value },
                  })
                }
                placeholder="https://..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
              />
            </div>

            <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-[var(--text-main)]">بنر دوم (سمت چپ)</div>
                <button
                  type="button"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      promoBanner2: {
                        ...formData.promoBanner2,
                        enabled: formData.promoBanner2.enabled === false,
                      },
                    })
                  }
                  className="text-[11px] font-bold text-[var(--accent-primary)] cursor-pointer"
                >
                  {formData.promoBanner2.enabled !== false ? 'فعال' : 'مخفی'}
                </button>
              </div>
              <input
                type="text"
                value={formData.promoBanner2.title}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    promoBanner2: { ...formData.promoBanner2, title: e.target.value },
                  })
                }
                placeholder="عنوان بنر"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
              />
              <input
                type="text"
                value={formData.promoBanner2.subtitle}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    promoBanner2: { ...formData.promoBanner2, subtitle: e.target.value },
                  })
                }
                placeholder="زیرعنوان"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
              />
              <input
                type="url"
                dir="ltr"
                value={formData.promoBanner2.imageUrl}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    promoBanner2: { ...formData.promoBanner2, imageUrl: e.target.value },
                  })
                }
                placeholder="https://..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
              />
            </div>
          </div>
        )}

        {activeSection === 'faqs' && (
          <div className="p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--text-main)]">سوالات متداول صفحه اصلی</span>
              <button
                type="button"
                onClick={() =>
                  setFormData({
                    ...formData,
                    homeFaqs: [
                      ...homeFaqs,
                      {
                        id: `faq_${Date.now()}`,
                        question: 'پرسش جدید...',
                        answer: 'پاسخ کامل را اینجا بنویسید...',
                        actionLabel: 'مشاهده جزئیات',
                        actionType: 'HELP_CENTER',
                        enabled: true,
                      },
                    ],
                  })
                }
                className="px-2.5 py-1 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>افزودن سوال</span>
              </button>
            </div>

            {homeFaqs.map((faq, idx) => (
              <div
                key={faq.id}
                className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--text-muted)]">سوال {idx + 1}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          homeFaqs: homeFaqs.map((f, i) =>
                            i === idx ? { ...f, enabled: f.enabled === false } : f
                          ),
                        })
                      }
                      className="text-[11px] font-bold text-[var(--accent-primary)] cursor-pointer"
                    >
                      {faq.enabled !== false ? 'فعال' : 'مخفی'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          homeFaqs: homeFaqs.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-rose-500 hover:text-rose-600 cursor-pointer"
                      aria-label="حذف سوال"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      homeFaqs: homeFaqs.map((f, i) => (i === idx ? { ...f, question: e.target.value } : f)),
                    })
                  }
                  placeholder="عنوان پرسش"
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
                />
                <textarea
                  rows={2}
                  value={faq.answer}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      homeFaqs: homeFaqs.map((f, i) => (i === idx ? { ...f, answer: e.target.value } : f)),
                    })
                  }
                  placeholder="پاسخ"
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
                />
              </div>
            ))}
          </div>
        )}

        {activeSection === 'blocks' && (
          <div className="p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--text-main)]">باکس‌های متنی اضافه‌شده</span>
              <button
                type="button"
                onClick={() =>
                  setFormData({
                    ...formData,
                    sectionTextBlocks: [
                      ...textBlocks,
                      {
                        id: `blk_${Date.now()}`,
                        slot: 'HERO_BELOW',
                        eyebrow: 'اطلاعیه',
                        title: 'تیتر باکس جدید',
                        body: 'متن دلخواه خود را اینجا بنویسید.',
                        enabled: true,
                        order: textBlocks.length,
                      },
                    ],
                  })
                }
                className="px-2.5 py-1 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>افزودن متن</span>
              </button>
            </div>

            {textBlocks.length === 0 ? (
              <div className="p-4 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-center text-[var(--text-muted)]">
                هنوز باکس متنی اضافه نشده است. روی «افزودن متن» کلیک کنید.
              </div>
            ) : (
              textBlocks.map((blk, idx) => (
                <div
                  key={blk.id}
                  className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={blk.slot}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          sectionTextBlocks: textBlocks.map((b, i) =>
                            i === idx ? { ...b, slot: e.target.value as SiteTextSlot } : b
                          ),
                        })
                      }
                      className="px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px]"
                    >
                      {SLOT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          sectionTextBlocks: textBlocks.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-rose-500 cursor-pointer"
                      aria-label="حذف باکس"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={blk.title}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        sectionTextBlocks: textBlocks.map((b, i) =>
                          i === idx ? { ...b, title: e.target.value } : b
                        ),
                      })
                    }
                    placeholder="عنوان باکس"
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
                  />
                  <textarea
                    rows={2}
                    value={blk.body}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        sectionTextBlocks: textBlocks.map((b, i) =>
                          i === idx ? { ...b, body: e.target.value } : b
                        ),
                      })
                    }
                    placeholder="متن باکس"
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
                  />
                </div>
              ))
            )}
          </div>
        )}

        {activeSection === 'contact' && (
          <div className="p-4 space-y-3.5 text-xs">
            <div>
              <label className="font-bold text-[var(--text-main)] block mb-1">تلفن پشتیبانی</label>
              <input
                type="text"
                value={formData.contactPhone}
                onChange={(e) => setFormData({ ...formData, contactPhone: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)]"
              />
            </div>
            <div>
              <label className="font-bold text-[var(--text-main)] block mb-1">نشانی فروشگاه یا انبار</label>
              <input
                type="text"
                value={formData.contactAddress}
                onChange={(e) => setFormData({ ...formData, contactAddress: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)]"
              />
            </div>
            <div>
              <label className="font-bold text-[var(--text-main)] block mb-1">متن درباره فروشگاه در فوتر</label>
              <textarea
                rows={3}
                value={formData.footerAbout}
                onChange={(e) => setFormData({ ...formData, footerAbout: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)]"
              />
            </div>
            <div>
              <label className="font-bold text-[var(--text-main)] block mb-1">متن کپی‌رایت فوتر</label>
              <input
                type="text"
                value={formData.footerTexts?.copyrightText ?? ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    footerTexts: {
                      ...(formData.footerTexts || {
                        newsletterHeading: '',
                        newsletterSubtitle: '',
                        newsletterPlaceholder: '',
                        newsletterButton: '',
                        quickLinksTitle: '',
                        guideLinksTitle: '',
                        socialTitle: '',
                        socialBadgePrefix: '',
                        safePurchaseTitle: '',
                        safePurchaseSubtitle: '',
                        copyrightText: '',
                        quickLinks: [],
                        guideLinks: [],
                        trustTiles: [],
                      }),
                      copyrightText: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
        {saveError && (
          <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-500 text-[11px] font-bold">
            {saveError}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-[var(--text-muted)]">
            {savedSuccess ? (
              <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-bold">
                <Check className="w-3.5 h-3.5" />
                <span>در سرور ذخیره و منتشر شد</span>
              </span>
            ) : (
              <span>تغییرات زنده روی ویترین</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="px-4 py-1.5 min-h-[36px] rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-60 text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'در حال ذخیره...' : 'انتشار تغییرات'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
