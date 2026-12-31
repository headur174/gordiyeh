import React, { useState, useEffect } from 'react';
import {
  Layout,
  Plus,
  Monitor,
  Tablet,
  Smartphone,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  Save,
  Layers,
  Heading,
  CreditCard,
  CheckSquare,
  MessageSquare,
  SlidersHorizontal,
  ExternalLink,
} from 'lucide-react';
import {
  SiteConfig,
  CustomStorefrontSection,
  loadSiteConfig,
  saveSiteConfig,
} from '../../utils/cmsStore';

interface WpElementorStudioProps {
  onOpenStorefront?: () => void;
}

const ELEMENTOR_WIDGETS: Array<{
  kind: CustomStorefrontSection['kind'];
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  template: Omit<CustomStorefrontSection, 'id' | 'createdAt'>;
}> = [
  {
    kind: 'cards',
    title: 'بخش کارت‌های چندستونه',
    desc: 'نمایش ۲ تا ۳ کارت مزیت، ویژگی یا دسته‌بندی کنار هم',
    icon: CreditCard,
    template: {
      title: 'چرا خرید گجت از گُردیه مطمئن‌تر است؟',
      subtitle: 'توضیح صادقانه، تست پیش از ارسال و شرایط شفاف تعویض برای هر کالا',
      kind: 'cards',
      ctaLabel: 'مشاهده کاتالوگ محصولات',
      ctaUrl: '/catalog',
      items: [
        { title: 'محدودیت کاربرد شفاف', text: 'برای هر کالا می‌نویسیم دقیقاً به چه کاری می‌آید و برای چه کسی مناسب نیست.' },
        { title: 'مهلت تست تخصصی', text: 'شرایط تست و تعویض هر محصول مستقیماً در صفحه خودش درج شده است.' },
        { title: 'ارسال با کد رهگیری', text: 'تهران با پیک هماهنگ‌شده و سایر شهرها با پست پیشتاز و کد رهگیری.' },
      ],
      enabled: true,
    },
  },
  {
    kind: 'checklist',
    title: 'چک‌لیست راهنما و گام‌ها',
    desc: 'فهرست تیک‌دار نکات انتخاب یا راهنمای استفاده پیش از خرید',
    icon: CheckSquare,
    template: {
      title: 'قبل از سفارش پروژکتور یا گجت خانگی این ۳ مورد را چک کنید',
      subtitle: 'راهنمای کوتاه برای انتخاب دقیق‌تر و جلوگیری از مرجوعی',
      kind: 'checklist',
      ctaLabel: 'مشاهده راهنمای خرید',
      ctaUrl: '/blog',
      items: [
        { title: 'میزان نور محیط یا فضای میز', text: 'ابعاد و توان دستگاه را با محیط استفاده خود تطبیق دهید.' },
        { title: 'تغذیه و آداپتور استاندارد', text: 'بخش «توصیه ایمنی شارژ» را در برگه محصول بخوانید.' },
      ],
      enabled: true,
    },
  },
  {
    kind: 'callout',
    title: 'کادر اطلاع‌رسانی / بنر اقدام',
    desc: 'بخش تأکیدی برای اطلاعیه‌ها، پیشنهادهای ویژه یا راهنمای پشتیبانی',
    icon: MessageSquare,
    template: {
      title: 'نیاز به راهنمایی قبل از خرید دارید؟',
      subtitle: 'کارشناسان فنی گُردیه شنبه تا پنج‌شنبه آماده پاسخ‌گویی صادقانه به سؤالات شما هستند.',
      kind: 'callout',
      ctaLabel: 'ورود به مرکز راهنما',
      ctaUrl: '/help',
      items: [
        { title: 'تماس مستقیم پشتیبانی', text: 'شماره ۰۲۱-۸۸۲۹۹۰۴۰ در ساعات اداری پاسخ‌گوی شماست.' },
      ],
      enabled: true,
    },
  },
];

export const WpElementorStudio: React.FC<WpElementorStudioProps> = ({ onOpenStorefront }) => {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(() => loadSiteConfig());
  const [sections, setSections] = useState<CustomStorefrontSection[]>(
    () => loadSiteConfig().customSections || []
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    () => (loadSiteConfig().customSections || [])[0]?.id || null
  );
  const [inspectorTab, setInspectorTab] = useState<'widgets' | 'content' | 'style'>('widgets');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  useEffect(() => {
    const cfg = loadSiteConfig();
    setSiteConfig(cfg);
    setSections(cfg.customSections || []);
  }, []);

  const selectedSection = sections.find((s) => s.id === selectedId) || null;

  const updateSections = (next: CustomStorefrontSection[]) => {
    setSections(next);
    setHasUnsaved(true);
  };

  const handleAddWidget = (widget: (typeof ELEMENTOR_WIDGETS)[number]) => {
    const created: CustomStorefrontSection = {
      ...widget.template,
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      items: widget.template.items.map((it) => ({ ...it })),
      createdAt: new Date().toISOString(),
    };
    const next = [...sections, created];
    updateSections(next);
    setSelectedId(created.id);
    setInspectorTab('content');
  };

  const handleSelectSection = (id: string) => {
    setSelectedId(id);
    if (inspectorTab === 'widgets') {
      setInspectorTab('content');
    }
  };

  const handleMoveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updateSections(next);
  };

  const handleDuplicateSection = (index: number) => {
    const src = sections[index];
    if (!src) return;
    const copy: CustomStorefrontSection = {
      ...src,
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${src.title} (کپی)`,
      items: src.items.map((it) => ({ ...it })),
      createdAt: new Date().toISOString(),
    };
    const next = [...sections];
    next.splice(index + 1, 0, copy);
    updateSections(next);
    setSelectedId(copy.id);
  };

  const handleDeleteSection = (id: string) => {
    const next = sections.filter((s) => s.id !== id);
    updateSections(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id || null);
    }
  };

  const handlePatchSelected = (patch: Partial<CustomStorefrontSection>) => {
    if (!selectedSection) return;
    updateSections(
      sections.map((s) => (s.id === selectedSection.id ? { ...s, ...patch } : s))
    );
  };

  const handleUpdateItem = (idx: number, key: 'title' | 'text', value: string) => {
    if (!selectedSection) return;
    const items = selectedSection.items.map((it, i) =>
      i === idx ? { ...it, [key]: value } : it
    );
    handlePatchSelected({ items });
  };

  const handleAddItem = () => {
    if (!selectedSection) return;
    handlePatchSelected({
      items: [
        ...selectedSection.items,
        { title: 'مورد جدید', text: 'توضیح کوتاه برای این بخش...' },
      ],
    });
  };

  const handleRemoveItem = (idx: number) => {
    if (!selectedSection) return;
    handlePatchSelected({
      items: selectedSection.items.filter((_, i) => i !== idx),
    });
  };

  const handlePublish = () => {
    const updated: SiteConfig = {
      ...siteConfig,
      customSections: sections,
    };
    saveSiteConfig(updated);
    setSiteConfig(updated);
    setHasUnsaved(false);
    setPublishNotice('چیدمان المنتور با موفقیت ذخیره و روی ویترین فروشگاه منتشر شد.');
    window.setTimeout(() => setPublishNotice(null), 3500);
  };

  return (
    <div className="space-y-4 text-right font-sans">
      {/* Elementor Top Workbench Bar */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center shrink-0">
            <Layout className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[var(--text-main)] truncate">
              صفحه‌ساز دیداری المنتور (Elementor Studio)
            </h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              ساخت و ویرایش بخش‌های صفحه اصلی ویترین با پیش‌نمایش زنده دسکتاپ و موبایل
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Responsive Viewport Switcher */}
          <div className="flex items-center bg-[var(--bg-main)] p-1 rounded border border-[var(--border-color)]">
            {[
              { id: 'desktop' as const, label: 'دسکتاپ', icon: Monitor },
              { id: 'tablet' as const, label: 'تبلت', icon: Tablet },
              { id: 'mobile' as const, label: 'موبایل', icon: Smartphone },
            ].map((vp) => {
              const Icon = vp.icon;
              const active = viewport === vp.id;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setViewport(vp.id)}
                  title={vp.label}
                  className={`px-2.5 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{vp.label}</span>
                </button>
              );
            })}
          </div>

          {onOpenStorefront && (
            <button
              type="button"
              onClick={onOpenStorefront}
              className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>مشاهده ویترین</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePublish}
            className="px-4 py-1.5 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{hasUnsaved ? 'انتشار تغییرات*' : 'به‌روزرسانی ویترین'}</span>
          </button>
        </div>
      </div>

      {publishNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{publishNotice}</span>
        </div>
      )}

      {/* Elementor Two-Pane Editor (Sidebar Inspector + Live Preview Canvas) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Right Sidebar (RTL): Elementor Panel */}
        <aside className="lg:col-span-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          {/* Panel Tabs */}
          <div className="grid grid-cols-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] text-xs font-bold">
            <button
              type="button"
              onClick={() => setInspectorTab('widgets')}
              className={`py-2.5 flex items-center justify-center gap-1 border-b-2 cursor-pointer ${
                inspectorTab === 'widgets'
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)] bg-[var(--bg-surface)]'
                  : 'border-transparent text-[var(--text-muted)]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ویجت‌ها</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('content')}
              className={`py-2.5 flex items-center justify-center gap-1 border-b-2 cursor-pointer ${
                inspectorTab === 'content'
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)] bg-[var(--bg-surface)]'
                  : 'border-transparent text-[var(--text-muted)]'
              }`}
            >
              <Heading className="w-3.5 h-3.5" />
              <span>محتوا</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('style')}
              className={`py-2.5 flex items-center justify-center gap-1 border-b-2 cursor-pointer ${
                inspectorTab === 'style'
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)] bg-[var(--bg-surface)]'
                  : 'border-transparent text-[var(--text-muted)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>نوع و پیشرفته</span>
            </button>
          </div>

          <div className="p-4 space-y-4 max-h-[680px] overflow-y-auto text-xs">
            {inspectorTab === 'widgets' && (
              <div className="space-y-3">
                <div className="text-[11px] font-bold text-[var(--text-muted)]">
                  المان‌ها و ویجت‌های المنتور (برای افزودن کلیک کنید)
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {ELEMENTOR_WIDGETS.map((w) => {
                    const Icon = w.icon;
                    return (
                      <button
                        key={w.title}
                        type="button"
                        onClick={() => handleAddWidget(w)}
                        className="p-3 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-right flex items-start gap-3 transition-colors cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--text-main)]">{w.title}</div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                            {w.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Navigator List */}
                <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5" />
                      <span>ناوبر بخش‌های ویترین ({sections.length})</span>
                    </span>
                  </div>
                  {sections.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      هنوز بخشی اضافه نشده است. یکی از ویجت‌های بالا را انتخاب کنید.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {sections.map((sec, i) => (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => handleSelectSection(sec.id)}
                          className={`w-full px-3 py-2 rounded border text-right flex items-center justify-between gap-2 cursor-pointer ${
                            selectedId === sec.id
                              ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--text-main)] font-bold'
                              : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <span className="truncate">
                            {i + 1}. {sec.title}
                          </span>
                          <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                            {sec.enabled ? 'نمایش' : 'مخفی'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === 'content' && (
              <>
                {!selectedSection ? (
                  <div className="py-8 text-center text-[var(--text-muted)] space-y-2">
                    <p>یک بخش را روی بوم انتخاب کنید یا از تب ویجت‌ها یک بخش تازه بسازید.</p>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('widgets')}
                      className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold cursor-pointer"
                    >
                      باز کردن لیست ویجت‌ها
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div>
                      <label className="block font-medium text-[var(--text-muted)] mb-1">تیتر بخش *</label>
                      <input
                        type="text"
                        value={selectedSection.title}
                        onChange={(e) => handlePatchSelected({ title: e.target.value })}
                        className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[var(--text-muted)] mb-1">توضیح یا زیرتیتر</label>
                      <textarea
                        rows={2}
                        value={selectedSection.subtitle || ''}
                        onChange={(e) => handlePatchSelected({ subtitle: e.target.value })}
                        className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-[var(--text-muted)] mb-1">متن دکمه فراخوان</label>
                        <input
                          type="text"
                          value={selectedSection.ctaLabel || ''}
                          onChange={(e) => handlePatchSelected({ ctaLabel: e.target.value })}
                          placeholder="مثلاً مشاهده محصولات"
                          className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-[var(--text-muted)] mb-1">پیوند دکمه</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={selectedSection.ctaUrl || ''}
                          onChange={(e) => handlePatchSelected({ ctaUrl: e.target.value })}
                          placeholder="/catalog"
                          className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)]"
                        />
                      </div>
                    </div>

                    {/* Items editor */}
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[var(--text-main)]">
                          آیتم‌های داخل بخش ({selectedSection.items.length})
                        </span>
                        <button
                          type="button"
                          onClick={handleAddItem}
                          className="px-2 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-bold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>افزودن آیتم</span>
                        </button>
                      </div>

                      {selectedSection.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-[var(--text-muted)]">
                              آیتم #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="text-rose-600 dark:text-rose-400 hover:underline text-[11px] cursor-pointer"
                            >
                              حذف
                            </button>
                          </div>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) => handleUpdateItem(idx, 'title', e.target.value)}
                            placeholder="عنوان آیتم"
                            className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)]"
                          />
                          <textarea
                            rows={2}
                            value={item.text}
                            onChange={(e) => handleUpdateItem(idx, 'text', e.target.value)}
                            placeholder="توضیح آیتم..."
                            className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {inspectorTab === 'style' && (
              <>
                {!selectedSection ? (
                  <div className="py-8 text-center text-[var(--text-muted)]">
                    ابتدا یک بخش را انتخاب کنید.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-medium text-[var(--text-muted)] mb-1.5">نوع چیدمان ویجت</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'cards' as const, label: 'کارت ستونی' },
                          { id: 'checklist' as const, label: 'چک‌لیست' },
                          { id: 'callout' as const, label: 'کادر نکته' },
                        ].map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => handlePatchSelected({ kind: k.id })}
                            className={`py-2 px-2 rounded text-xs cursor-pointer ${
                              selectedSection.kind === k.id
                                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                            }`}
                          >
                            {k.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between">
                      <span className="font-medium text-[var(--text-main)]">وضعیت نمایش در ویترین</span>
                      <button
                        type="button"
                        onClick={() => handlePatchSelected({ enabled: !selectedSection.enabled })}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                          selectedSection.enabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                        }`}
                      >
                        {selectedSection.enabled ? 'فعال و قابل مشاهده' : 'مخفی (پیش‌نویس)'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>

        {/* Left Live Elementor Canvas */}
        <div className="lg:col-span-8 rounded-lg bg-[var(--bg-card)]/40 border border-[var(--border-color)] p-4 sm:p-6 min-h-[540px]">
          <div
            className={`mx-auto transition-[max-width] duration-200 space-y-4 ${
              viewport === 'mobile'
                ? 'max-w-[390px]'
                : viewport === 'tablet'
                ? 'max-w-[768px]'
                : 'max-w-full'
            }`}
          >
            {/* Reference Header Banner (non-editable context) */}
            <div className="rounded-lg bg-[var(--bg-surface)] border border-dashed border-[var(--border-color)] px-4 py-3 flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>پیش‌نمایش زنده ناحیه ویجت‌های سفارشی صفحه اصلی ({siteConfig.storeName || 'گُردیه'})</span>
              <span className="font-mono text-[11px] tabular-nums">
                {sections.filter((s) => s.enabled).length} بخش فعال
              </span>
            </div>

            {sections.length === 0 ? (
              <div className="rounded-lg bg-[var(--bg-surface)] border border-dashed border-[var(--border-active)] p-10 text-center space-y-3">
                <Layout className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
                <div className="text-sm font-bold text-[var(--text-main)]">
                  بوم المنتور خالی است
                </div>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  از پنل «ویجت‌ها» در سمت راست، یک بخش کارت، چک‌لیست یا کادر اطلاع‌رسانی اضافه کنید تا به صورت زنده طراحی و روی فروشگاه منتشر شود.
                </p>
                <button
                  type="button"
                  onClick={() => handleAddWidget(ELEMENTOR_WIDGETS[0])}
                  className="px-4 py-2 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>افزودن اولین بخش</span>
                </button>
              </div>
            ) : (
              sections.map((sec, idx) => {
                const isSelected = selectedId === sec.id;
                return (
                  <div
                    key={sec.id}
                    className={`rounded-xl bg-[var(--bg-surface)] border transition-all relative group ${
                      isSelected
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30'
                        : 'border-[var(--border-color)] hover:border-[var(--border-active)]'
                    } ${!sec.enabled ? 'opacity-55' : ''}`}
                  >
                    {/* Elementor Section Handle Bar */}
                    <div
                      className={`px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] rounded-t-xl flex items-center justify-between gap-2 text-[11px] ${
                        isSelected ? 'text-[var(--accent-text)] font-bold' : 'text-[var(--text-muted)]'
                      }`}
                    >
                       <button
                         type="button"
                         aria-pressed={isSelected}
                         aria-label={`انتخاب بخش ${idx + 1} در سازنده صفحه`}
                         onClick={() => handleSelectSection(sec.id)}
                         className="text-right font-bold hover:text-[var(--accent-text)] focus-visible:underline cursor-pointer"
                       >
                        بخش #{idx + 1} · {sec.kind === 'cards' ? 'کارت‌های ستونی' : sec.kind === 'checklist' ? 'چک‌لیست' : 'کادر نکته'}
                        {!sec.enabled ? ' (مخفی)' : ''}
                       </button>
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleMoveSection(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded hover:bg-[var(--bg-card)] disabled:opacity-30 cursor-pointer"
                          title="انتقال به بالا"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSection(idx, 1)}
                          disabled={idx === sections.length - 1}
                          className="p-1 rounded hover:bg-[var(--bg-card)] disabled:opacity-30 cursor-pointer"
                          title="انتقال به پایین"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateSection(idx)}
                          className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                          title="تکثیر بخش"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSections(
                              sections.map((s) =>
                                s.id === sec.id ? { ...s, enabled: !s.enabled } : s
                              )
                            )
                          }
                          className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                          title={sec.enabled ? 'مخفی کردن' : 'نمایش'}
                        >
                          {sec.enabled ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSection(sec.id)}
                          className="p-1 rounded hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="حذف بخش"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Live Rendered Preview (matching StorefrontView 7B) */}
                    <div className="p-5 sm:p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <h2 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
                            {sec.title}
                          </h2>
                          {sec.subtitle && (
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                              {sec.subtitle}
                            </p>
                          )}
                        </div>
                        {sec.ctaLabel && (
                          <span className="px-3.5 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold shrink-0 self-start sm:self-auto">
                            {sec.ctaLabel}
                          </span>
                        )}
                      </div>

                      {sec.items && sec.items.length > 0 && (
                        <div
                          className={
                            sec.kind === 'cards'
                              ? `grid gap-3 ${
                                  viewport === 'mobile'
                                    ? 'grid-cols-1'
                                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                                }`
                              : 'space-y-2'
                          }
                        >
                          {sec.items.map((item, i) => (
                            <div
                              key={i}
                              className="p-3.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1"
                            >
                              <div className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                                {sec.kind === 'checklist' && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                                )}
                                <span>{item.title}</span>
                              </div>
                              {item.text && (
                                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                                  {item.text}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
