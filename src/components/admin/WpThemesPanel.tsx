import React, { useState, useEffect } from 'react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import {
  Palette,
  Check,
  Eye,
  SlidersHorizontal,
  Plus,
  Layout,
  Sparkles,
  X,
} from 'lucide-react';
import { A11yBlindIcon } from '../storefront/A11yBlindIcon';
import {
  GordiyehTheme,
  getInitialTheme,
  applyTheme,
} from '../../utils/themeManager';
import {
  SiteConfig,
  loadSiteConfig,
  saveSiteConfig,
} from '../../utils/cmsStore';
import {
  loadAccessibilityPrefs,
  saveAccessibilityPrefs,
} from '../../utils/accessibility';

interface ThemePreset {
  id: string;
  name: string;
  author: string;
  version: string;
  description: string;
  baseTheme: GordiyehTheme;
  highContrast?: boolean;
  largeText?: boolean;
  sliders?: {
    showDiscounts: boolean;
    showNewest: boolean;
    showBestsellers: boolean;
  };
  announcementEnabled?: boolean;
  swatches: [string, string, string];
  tagsText: string;
}

const BUILTIN_THEME_PRESETS: ThemePreset[] = [
  {
    id: 'gordiyeh-forest-light',
    name: 'گُردیه فراست روشن (پیش‌فرض رسمی)',
    author: 'استودیو طراحی گُردیه',
    version: '۳.۰',
    description:
      'پوسته‌ی رسمی با پس‌زمینه آلاباستر گرم، تایپوگرافی وزیرمتن و ساختار کارت‌های شفاف محصول.',
    baseTheme: 'forest-light',
    highContrast: false,
    largeText: false,
    sliders: { showDiscounts: true, showNewest: true, showBestsellers: false },
    announcementEnabled: true,
    swatches: ['#F3EDE0', '#1E4635', '#FFFFFF'],
    tagsText: 'فروشگاهی · روشن · RTL بومی',
  },
  {
    id: 'gordiyeh-forest-dark',
    name: 'گُردیه فراست شب (Dark Studio)',
    author: 'استودیو طراحی گُردیه',
    version: '۳.۰',
    description:
      'پوسته تیره با سبز زغالی و زمردی برای کاهش خستگی چشم در محیط‌های کم‌نور و تمرکز بر تصاویر گجت.',
    baseTheme: 'forest-dark',
    highContrast: false,
    largeText: false,
    swatches: ['#09120E', '#1F7A54', '#182A22'],
    tagsText: 'تیره · کنتراست بهینه · شبانه',
  },
  {
    id: 'gordiyeh-a11y-high-contrast',
    name: 'پوسته‌ی دسترس‌پذیر نابینایان و کم‌بینایان',
    author: 'تیم دسترس‌پذیری گُردیه',
    version: '۲.۱',
    description:
      'بهینه‌شده برای صفحه‌خوان‌ها، کنتراست حداکثری متن، خطوط تمرکز واضح صفحه‌کلید و فونت بزرگ‌تر.',
    baseTheme: 'forest-light',
    highContrast: true,
    largeText: true,
    swatches: ['#FFFFFF', '#0A2E1D', '#D97706'],
    tagsText: 'WCAG AA · خوانش صوتی · کم‌بینایان',
  },
  {
    id: 'gordiyeh-campaign-flash',
    name: 'پوسته‌ی کمپین و حراج فصلی',
    author: 'تیم بازاریابی گُردیه',
    version: '۱.۴',
    description:
      'فعال‌سازی خودکار نوار اعلان بالا، اسلایدر تخفیف‌های ویژه و اسلایدر پرفروش‌ترین کالاهای ویترین.',
    baseTheme: 'forest-light',
    highContrast: false,
    largeText: false,
    sliders: { showDiscounts: true, showNewest: true, showBestsellers: true },
    announcementEnabled: true,
    swatches: ['#EFE9DA', '#1E4635', '#B45309'],
    tagsText: 'کمپین · تخفیف‌ها · پرفروش',
  },
];

const ACTIVE_PRESET_KEY = 'gordiyeh_active_theme_preset';
const CUSTOM_PRESETS_KEY = 'gordiyeh_custom_theme_presets';

interface WpThemesPanelProps {
  onOpenCustomizer?: () => void;
  onOpenElementor?: () => void;
  onOpenThemeModal?: () => void;
}

export const WpThemesPanel: React.FC<WpThemesPanelProps> = ({
  onOpenCustomizer,
  onOpenElementor,
  onOpenThemeModal,
}) => {
  const [activeTheme, setActiveTheme] = useState<GordiyehTheme>(getInitialTheme());
  const [activePresetId, setActivePresetId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_PRESET_KEY);
      if (saved) return saved;
    } catch {}
    return getInitialTheme() === 'forest-dark' ? 'gordiyeh-forest-dark' : 'gordiyeh-forest-light';
  });
  const [customPresets, setCustomPresets] = useState<ThemePreset[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [previewPreset, setPreviewPreset] = useState<ThemePreset | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newBase, setNewBase] = useState<GordiyehTheme>('forest-light');
  const [newHighContrast, setNewHighContrast] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const previewThemeDialogRef = useModalAccessibility<HTMLDivElement>(Boolean(previewPreset), () => setPreviewPreset(null));

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const current = (document.documentElement.getAttribute('data-theme') as GordiyehTheme) || 'forest-light';
      setActiveTheme(current);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const allPresets = [...BUILTIN_THEME_PRESETS, ...customPresets];

  const handleActivatePreset = (preset: ThemePreset) => {
    applyTheme(preset.baseTheme);
    setActiveTheme(preset.baseTheme);
    setActivePresetId(preset.id);
    try {
      localStorage.setItem(ACTIVE_PRESET_KEY, preset.id);
    } catch {}

    // Apply accessibility presets if defined
    const currentA11y = loadAccessibilityPrefs();
    saveAccessibilityPrefs({
      ...currentA11y,
      highContrast: Boolean(preset.highContrast),
      largeText: Boolean(preset.largeText),
    });

    // Apply storefront layout presets if defined
    if (preset.sliders || typeof preset.announcementEnabled === 'boolean') {
      const cfg: SiteConfig = loadSiteConfig();
      const updated: SiteConfig = {
        ...cfg,
        announcementEnabled:
          typeof preset.announcementEnabled === 'boolean'
            ? preset.announcementEnabled
            : cfg.announcementEnabled,
        homepageSliders: preset.sliders
          ? {
              ...(cfg.homepageSliders || {}),
              ...preset.sliders,
            }
          : cfg.homepageSliders,
      };
      saveSiteConfig(updated);
    }

    setPreviewPreset(null);
    setNotice(`پوسته‌ی «${preset.name}» با موفقیت فعال و روی ویترین اعمال شد.`);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const handleCreateCustomPreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created: ThemePreset = {
      id: `custom_theme_${Date.now()}`,
      name: newName.trim(),
      author: 'ساخته‌شده توسط مدیر فروشگاه',
      version: '۱.۰',
      description: newDesc.trim() || 'پوسته سفارشی ذخیره‌شده از تنظیمات فعلی.',
      baseTheme: newBase,
      highContrast: newHighContrast,
      swatches:
        newBase === 'forest-dark'
          ? ['#09120E', '#1F7A54', '#182A22']
          : ['#F3EDE0', '#1E4635', '#FFFFFF'],
      tagsText: `${newBase === 'forest-dark' ? 'تیره' : 'روشن'} · سفارشی`,
    };
    const next = [...customPresets, created];
    setCustomPresets(next);
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {}
    setNewName('');
    setNewDesc('');
    setShowAddForm(false);
    handleActivatePreset(created);
  };

  return (
    <div className="space-y-5 text-right font-sans">
      {/* WordPress Appearance -> Themes Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-bold text-[var(--text-main)]">پوسته‌ها</h1>
          <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
            ({allPresets.length} قالب آماده)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenElementor && (
            <button
              type="button"
              onClick={onOpenElementor}
              className="px-3.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layout className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>ویرایش با صفحه‌ساز المنتور</span>
            </button>
          )}
          {onOpenThemeModal && (
            <button
              type="button"
              onClick={onOpenThemeModal}
              className="px-3.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>تنظیم تراکم و رنگ</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3.5 py-2 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن پوسته‌ی تازه</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Optional Add Custom Theme Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateCustomPreset}
          className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <h2 className="text-xs font-bold text-[var(--text-main)]">ساخت و ذخیره پوسته‌ی سفارشی جدید</h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              بستن
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">نام پوسته *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثلاً پوسته‌ی ویژه یلدا"
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              />
            </div>
            <div>
              <label className="block font-medium text-[var(--text-muted)] mb-1">حالت پایه رنگ</label>
              <select
                value={newBase}
                onChange={(e) => setNewBase(e.target.value as GordiyehTheme)}
                className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              >
                <option value="forest-light">روشن فراست (روز)</option>
                <option value="forest-dark">تیره فراست (شب)</option>
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={newHighContrast}
                  onChange={(e) => setNewHighContrast(e.target.checked)}
                />
                <span>کنتراست بالا برای دسترس‌پذیری</span>
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">توضیح کوتاه کاربرد</label>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="توضیحی درباره سبک چیدمان و کاربرد این پوسته..."
              className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-muted)] cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold cursor-pointer"
            >
              ساخت و فعال‌سازی پوسته
            </button>
          </div>
        </form>
      )}

      {/* WordPress Themes Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {allPresets.map((preset) => {
          const isActive =
            activePresetId === preset.id ||
            (!allPresets.some((p) => p.id === activePresetId) && preset.baseTheme === activeTheme);
          const [bgColor, accentColor, cardColor] = preset.swatches;

          return (
            <div
              key={preset.id}
              className={`rounded-lg bg-[var(--bg-surface)] border overflow-hidden flex flex-col transition-colors ${
                isActive ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]' : 'border-[var(--border-color)]'
              }`}
            >
              {/* Miniature Storefront Wireframe Preview */}
              <div
                className="h-44 p-4 border-b border-[var(--border-color)] flex flex-col justify-between relative"
                style={{ backgroundColor: bgColor }}
              >
                {/* Mini header */}
                <div className="flex items-center justify-between gap-2 pb-2" style={{ borderBottom: `1px solid ${accentColor}30` }}>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded-sm inline-block" style={{ backgroundColor: accentColor }} />
                    <span className="w-12 h-2 rounded-sm inline-block" style={{ backgroundColor: accentColor, opacity: 0.7 }} />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-6 h-1.5 rounded-sm inline-block" style={{ backgroundColor: accentColor, opacity: 0.35 }} />
                    <span className="w-6 h-1.5 rounded-sm inline-block" style={{ backgroundColor: accentColor, opacity: 0.35 }} />
                  </div>
                </div>

                {/* Mini Hero */}
                <div className="rounded p-2.5 flex items-center justify-between gap-2" style={{ backgroundColor: cardColor, border: `1px solid ${accentColor}25` }}>
                  <div className="space-y-1.5 flex-1">
                    <div className="w-3/4 h-2.5 rounded-sm" style={{ backgroundColor: accentColor }} />
                    <div className="w-1/2 h-1.5 rounded-sm" style={{ backgroundColor: accentColor, opacity: 0.45 }} />
                    <div className="w-14 h-3.5 rounded-sm mt-1" style={{ backgroundColor: accentColor }} />
                  </div>
                  <div className="w-14 h-12 rounded-sm shrink-0" style={{ backgroundColor: accentColor, opacity: 0.16 }} />
                </div>

                {/* Mini Product Grid */}
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3].map((slot) => (
                    <div
                      key={slot}
                      className="h-9 rounded-sm p-1.5 flex flex-col justify-between"
                      style={{ backgroundColor: cardColor, border: `1px solid ${accentColor}22` }}
                    >
                      <div className="w-full h-3 rounded-xs" style={{ backgroundColor: accentColor, opacity: 0.14 }} />
                      <div className="w-2/3 h-1.5 rounded-xs" style={{ backgroundColor: accentColor, opacity: 0.55 }} />
                    </div>
                  ))}
                </div>

                {preset.highContrast && (
                  <span
                    className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1"
                    style={{ backgroundColor: accentColor, color: bgColor }}
                  >
                    <A11yBlindIcon className="w-3 h-3" strokeWidth={2} />
                    <span>دسترس‌پذیر</span>
                  </span>
                )}
              </div>

              {/* Theme Details */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
                      {isActive ? `فعال: ${preset.name}` : preset.name}
                    </h2>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                      نسخه {preset.version}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {preset.author} · {preset.tagsText}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {preset.description}
                  </p>
                </div>

                {/* WordPress Theme Action Footer */}
                <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                  {isActive ? (
                    <button
                      type="button"
                      onClick={() => onOpenCustomizer?.()}
                      className="px-3 py-1.5 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>سفارشی‌سازی</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleActivatePreset(preset)}
                      className="px-3 py-1.5 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>فعال‌سازی</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPreviewPreset(preset)}
                    className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>پیش‌نمایش زنده</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Preview Modal */}
      {previewPreset && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewPreset(null)}
        >
          <div
            ref={previewThemeDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`پیش‌نمایش پوسته ${previewPreset.name}`}
            className="w-full max-w-2xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-main)]">{previewPreset.name}</h3>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {previewPreset.author} · {previewPreset.tagsText}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPreset(null)}
                className="p-1 rounded hover:bg-[var(--bg-card)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div
                className="rounded-lg p-6 border border-[var(--border-color)] space-y-4"
                style={{
                  backgroundColor: previewPreset.swatches[0],
                  color: previewPreset.baseTheme === 'forest-dark' ? '#F2EFE7' : '#182B22',
                }}
              >
                <div className="flex items-center justify-between pb-3" style={{ borderBottom: `1px solid ${previewPreset.swatches[1]}33` }}>
                  <span className="font-bold text-sm">گُردیه (پیش‌نمایش سبک پوسته)</span>
                  <span className="text-xs opacity-75">ویترین فروشگاه</span>
                </div>
                <div
                  className="p-4 rounded space-y-2"
                  style={{
                    backgroundColor: previewPreset.swatches[2],
                    border: `1px solid ${previewPreset.swatches[1]}33`,
                  }}
                >
                  <div className="text-base font-bold">گجت‌هایی که یک کار روزمره را راحت‌تر می‌کنند</div>
                  <p className="text-xs opacity-80 leading-relaxed">
                    برای هر محصول می‌نویسیم چه مشکلی را حل می‌کند، چه کاری از دستش برنمی‌آید و شرایط تست و تعویضش چیست.
                  </p>
                  <span
                    className="inline-block px-3 py-1.5 rounded text-xs font-bold"
                    style={{
                      backgroundColor: previewPreset.swatches[1],
                      color: previewPreset.baseTheme === 'forest-dark' ? '#F2EFE7' : '#FFFFFF',
                    }}
                  >
                    مشاهده کاتالوگ محصولات
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewPreset(null)}
                  className="px-4 py-2 rounded border border-[var(--border-color)] text-xs text-[var(--text-main)] cursor-pointer"
                >
                  بستن
                </button>
                <button
                  type="button"
                  onClick={() => handleActivatePreset(previewPreset)}
                  className="px-4 py-2 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>فعال‌سازی روی فروشگاه</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
