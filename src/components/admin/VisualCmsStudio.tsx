import React, { useState, useEffect, useMemo } from 'react';
import {
  UnifiedDocument,
  DocumentKind,
  DocumentStatus,
  ContentBlock,
  derivePlainTextFromBlocks,
  normalizePersianText,
} from '../../types/cms';
import { CanonicalProduct } from '../../types';
import {
  GORDIYEH_SYSTEM_INSTRUCTION_V1,
  BANNED_WORDS_DICTIONARY,
  CONTENT_TYPE_TEMPLATES,
  ProductInfoCard,
  buildProductPromptFromCard,
  lintGordiyehCopy,
} from '../../data/contentGuidelines';
import {
  useGordiyehContentValidator,
  ContentValidationIssue,
} from '../../hooks/useGordiyehContentValidator';
import { FAQEngine } from '../storefront/FAQEngine';
import { WpDashboardPanel } from './cms/WpDashboardPanel';
import { WpDocumentTable } from './cms/WpDocumentTable';
import { WpMediaLibraryPanel } from './cms/WpMediaLibraryPanel';
import { WpAppearancePanel } from './cms/WpAppearancePanel';
import { WpGutenbergEditor } from './cms/WpGutenbergEditor';
import { CoverDesignGeneratorModal } from './cms/CoverDesignGeneratorModal';
import { CoverDesignStudio } from './cms/CoverDesignStudio';
import { ArticleAudioStudioModal } from './cms/ArticleAudioStudioModal';
import {
  LayoutDashboard,
  FileText,
  Files,
  Image as ImageIcon,
  Palette,
  Wrench,
  Plus,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Wand2,
  BookOpen,
  Copy,
  Check,
  ExternalLink,
  Layers,
} from 'lucide-react';
import { SiteConfig, loadSiteConfig } from '../../utils/cmsStore';

export type WpSection = 'dashboard' | 'posts' | 'pages' | 'media' | 'appearance' | 'tools';

interface VisualCmsStudioProps {
  products: CanonicalProduct[];
  onSelectProductDetails?: (product: CanonicalProduct) => void;
  onUpdateProduct?: (product: CanonicalProduct) => void;
  headlessShell?: boolean;
  activeSection?: WpSection;
  onSectionChange?: (section: WpSection) => void;
  createTrigger?: { kind: DocumentKind; seq: number } | null;
  navResetSeq?: number;
}

function mapCategoryToGuidelineSlug(category?: string): ProductInfoCard['categorySlug'] {
  if (!category) return 'digital';
  if (category.includes('خانگی')) return 'smart-home';
  if (category.includes('سفر') || category.includes('کمپ')) return 'travel-camping';
  if (category.includes('زیبایی') || category.includes('سلامت')) return 'beauty-health';
  return 'digital';
}

export const VisualCmsStudio: React.FC<VisualCmsStudioProps> = ({
  products,
  onUpdateProduct,
  headlessShell = false,
  activeSection,
  onSectionChange,
  createTrigger,
  navResetSeq,
}) => {
  const [documents, setDocuments] = useState<UnifiedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [wpSection, setWpSectionState] = useState<WpSection>(activeSection || 'dashboard');
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(() => loadSiteConfig());
  const lastCreateSeqRef = React.useRef<number>(0);
  const lastNavResetSeqRef = React.useRef<number>(navResetSeq || 0);
  const prevSectionPropRef = React.useRef<WpSection | undefined>(activeSection);

  const setWpSection = (sec: WpSection) => {
    setWpSectionState(sec);
    onSectionChange?.(sec);
  };

  // Selected document for Gutenberg Editor (null = WP Admin shell views)
  const [editingDoc, setEditingDoc] = useState<UnifiedDocument | null>(null);
  const [editorInitialView, setEditorInitialView] = useState<'editor' | 'preview'>('editor');
  const [saveLoading, setSaveLoading] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [preSaveGate, setPreSaveGate] = useState<{
    mode: 'blocked' | 'confirm';
    summary: string;
    errors: ContentValidationIssue[];
    warnings: ContentValidationIssue[];
  } | null>(null);

  // Batch Cover Design Generator & Article Audio Studio modal targets
  const [coverStudioModal, setCoverStudioModal] = useState<{
    open: boolean;
    initialDocId?: string;
  }>({ open: false });
  const [audioStudioDoc, setAudioStudioDoc] = useState<UnifiedDocument | null>(null);

  // Content Tools & Prompt Builder State
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedPrefillProductId, setSelectedPrefillProductId] = useState<string>(products[0]?.id || '');
  const [productCardForm, setProductCardForm] = useState<ProductInfoCard>(() => {
    const p = products[0];
    if (p) {
      return {
        nameAndModel: p.title,
        brand: p.brand || 'گُردیه',
        categorySlug: mapCategoryToGuidelineSlug(p.category),
        priceToman: `${new Intl.NumberFormat('fa-IR').format(p.retailPrice)} تومان`,
        warranty: p.warranty || '',
        testWindow: p.testExchangeBox?.testWindow || '',
        testCovered: p.testExchangeBox?.covered || '',
        testNotCovered: p.testExchangeBox?.notCovered || '',
        confirmedSpecs: (p.keyFeatures || []).join(' • '),
        usageSituations: (p.usageContexts || []).join(' • '),
        limitationsAndNotSuitableFor: p.notSuitableFor || '',
        safetyWarnings: '',
        ourTestNotes: '',
      };
    }
    return {
      nameAndModel: '',
      brand: '',
      categorySlug: 'digital',
      priceToman: '',
      warranty: '',
      testWindow: '',
      testCovered: '',
      testNotCovered: '',
      confirmedSpecs: '',
      usageSituations: '',
      limitationsAndNotSuitableFor: '',
      safetyWarnings: '',
      ourTestNotes: '',
    };
  });

  const [sandboxDraftTitle, setSandboxDraftTitle] = useState('راهنمای خرید مینی پروژکتور: لومن واقعی ANSI چیه؟');
  const [sandboxSeoTitle, setSandboxSeoTitle] = useState('راهنمای خرید مینی پروژکتور: لومن واقعی ANSI چیه؟');
  const [sandboxSeoDesc, setSandboxSeoDesc] = useState(
    'چرا عددهای روی جعبه‌ی پروژکتورها با هم مقایسه نمی‌شن، تفاوت ANSI و LED لومن چیه و چه کسی پروژکتور پرتابل نخره.'
  );
  const [sandboxPlainText, setSandboxPlainText] = useState(
    'اگه می‌خواید توی اتاق کم‌نور فیلم ببینید، فقط به عدد ANSI لومن نگاه کنید. برای اتاق روشن و زیر نور آفتاب، پروژکتور پرتابل کوچیک مناسب نیست.'
  );

  const showBanner = (type: 'success' | 'error' | 'info', text: string) => {
    setFeedbackBanner({ type, text });
    setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2500);
    } catch {
      showBanner('info', 'امکان دسترسی خودکار به کلیپ‌بورد نبود؛ متن رو دستی انتخاب و کپی کنید.');
    }
  };

  const applyProductToCardForm = (productId: string) => {
    setSelectedPrefillProductId(productId);
    const p = products.find((item) => item.id === productId);
    if (!p) return;
    setProductCardForm({
      nameAndModel: p.title,
      brand: p.brand || 'گُردیه',
      categorySlug: mapCategoryToGuidelineSlug(p.category),
      priceToman: `${new Intl.NumberFormat('fa-IR').format(p.retailPrice)} تومان`,
      warranty: p.warranty || '',
      testWindow: p.testExchangeBox?.testWindow || '',
      testCovered: p.testExchangeBox?.covered || '',
      testNotCovered: p.testExchangeBox?.notCovered || '',
      confirmedSpecs: (p.keyFeatures || []).join(' • '),
      usageSituations: (p.usageContexts || []).join(' • '),
      limitationsAndNotSuitableFor: p.notSuitableFor || '',
      safetyWarnings: '',
      ourTestNotes: '',
    });
  };

  const productMap = useMemo(() => {
    const map: Record<string, CanonicalProduct> = {};
    for (const p of products) {
      map[p.id] = p;
    }
    return map;
  }, [products]);

  const promptResult = useMemo(() => buildProductPromptFromCard(productCardForm), [productCardForm]);

  const lintReport = useMemo(() => {
    if (editingDoc) {
      return lintGordiyehCopy({
        title: editingDoc.title,
        seoTitle: editingDoc.seoTitle,
        seoDescription: editingDoc.seoDescription,
        plainText: derivePlainTextFromBlocks(editingDoc.blocks),
        kind: editingDoc.kind,
      });
    }
    return lintGordiyehCopy({
      title: sandboxDraftTitle,
      seoTitle: sandboxSeoTitle,
      seoDescription: sandboxSeoDesc,
      plainText: sandboxPlainText,
      kind: 'article',
    });
  }, [editingDoc, sandboxDraftTitle, sandboxSeoTitle, sandboxSeoDesc, sandboxPlainText]);

  const validatorInput = useMemo(
    () =>
      editingDoc
        ? {
            title: editingDoc.title,
            slug: editingDoc.slug,
            seoTitle: editingDoc.seoTitle,
            seoDescription: editingDoc.seoDescription,
            blocks: editingDoc.blocks,
            kind: editingDoc.kind,
            status: editingDoc.status,
          }
        : {
            title: sandboxDraftTitle,
            seoTitle: sandboxSeoTitle,
            seoDescription: sandboxSeoDesc,
            plainText: sandboxPlainText,
            kind: 'article' as const,
            status: 'PUBLISHED' as const,
          },
    [editingDoc, sandboxDraftTitle, sandboxSeoTitle, sandboxSeoDesc, sandboxPlainText]
  );

  const validator = useGordiyehContentValidator(validatorInput);

  useEffect(() => {
    setPreSaveGate(null);
  }, [
    editingDoc?.id,
    editingDoc?.title,
    editingDoc?.slug,
    editingDoc?.status,
    editingDoc?.seoTitle,
    editingDoc?.seoDescription,
    editingDoc?.blocks,
  ]);

  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/documents');
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        showBanner('error', 'نشست مدیریت منقضی شده یا وارد نشده‌اید؛ لطفاً صفحه /admin را بازگذاری و ورود کنید.');
        return;
      }
      if (res.ok) {
        setAuthRequired(false);
        const data = await res.json();
        setDocuments(data.documents || []);
      }
    } catch (err) {
      console.error('Failed to fetch CMS documents:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDocuments();
  }, []);

  // Sync controlled WordPress sidebar section from unified /admin shell
  useEffect(() => {
    if (activeSection && activeSection !== prevSectionPropRef.current) {
      prevSectionPropRef.current = activeSection;
      setWpSectionState(activeSection);
      if (!createTrigger || createTrigger.seq === lastCreateSeqRef.current) {
        setEditingDoc(null);
      }
    }
  }, [activeSection, createTrigger]);

  // Exit Gutenberg editor when sidebar item is re-clicked
  useEffect(() => {
    if (typeof navResetSeq === 'number' && navResetSeq !== lastNavResetSeqRef.current) {
      lastNavResetSeqRef.current = navResetSeq;
      if (!createTrigger || createTrigger.seq === lastCreateSeqRef.current) {
        setEditingDoc(null);
      }
    }
  }, [navResetSeq, createTrigger]);

  // Handle "+ تازه -> نوشته/برگه" quick-create trigger from unified /admin top bar or sidebar
  useEffect(() => {
    if (createTrigger && createTrigger.seq > 0 && createTrigger.seq !== lastCreateSeqRef.current) {
      lastCreateSeqRef.current = createTrigger.seq;
      handleCreateNew(createTrigger.kind);
    }
  });

  const handleCreateNew = (kind: DocumentKind, starterBlocks?: ContentBlock[], starterTitle?: string) => {
    const newDoc: UnifiedDocument = {
      id: `doc_${Date.now()}`,
      kind,
      slug:
        kind === 'article'
          ? `new-article-${Date.now().toString().slice(-4)}`
          : `new-page-${Date.now().toString().slice(-4)}`,
      title: starterTitle || (kind === 'article' ? 'عنوان نوشته‌ی جدید' : 'عنوان برگه‌ی جدید'),
      status: 'DRAFT',
      version: 0,
      author: 'تیم گُردیه',
      noindex: false,
      updatedAt: new Date().toISOString(),
      contentModifiedAt: new Date().toISOString(),
      derivedPlainText: '',
      blocks: starterBlocks
        ? starterBlocks.map((b, idx) => ({ ...b, id: `blk_${Date.now()}_${idx}` }))
        : [
            {
              id: `blk_${Date.now()}_1`,
              schemaVersion: 1,
              type: 'heading',
              level: 2,
              text: 'سؤال یا تیتر بخش اول',
            },
            {
              id: `blk_${Date.now()}_2`,
              schemaVersion: 1,
              type: 'paragraph',
              html: 'متن مقدمه‌ی خود را با لحن شفاف گُردیه اینجا بنویسید...',
              colorToken: 'default',
            },
          ],
    };

    setEditingDoc(newDoc);
    setEditorInitialView('editor');
    setConflictError(null);
    setFeedbackBanner(null);
  };

  const handleCreateQuickDraft = async (title: string, bodyText: string): Promise<boolean> => {
    const now = Date.now();
    const draftDoc: UnifiedDocument = {
      id: `doc_${now}`,
      kind: 'article',
      slug: `quick-draft-${now.toString().slice(-6)}`,
      title,
      status: 'DRAFT',
      version: 0,
      author: 'تیم گُردیه',
      noindex: false,
      updatedAt: new Date().toISOString(),
      contentModifiedAt: new Date().toISOString(),
      derivedPlainText: bodyText,
      blocks: [
        {
          id: `blk_${now}_1`,
          schemaVersion: 1,
          type: 'paragraph',
          html: bodyText || 'یادداشت پیش‌نویس سریع...',
          colorToken: 'default',
        },
      ],
    };

    try {
      const res = await fetch('/api/admin/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftDoc),
      });
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        return false;
      }
      if (!res.ok) return false;
      await fetchDocuments();
      return true;
    } catch {
      return false;
    }
  };

  const handleUploadImage = async (
    file: File
  ): Promise<{ url: string; width: number; height: number } | null> => {
    setUploadLoading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/admin/media/upload', {
        method: 'POST',
        body: formData,
      });

      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        showBanner('error', 'نشست مدیریت منقضی شده است؛ لطفاً صفحه /admin را بازگذاری و مجدداً وارد شوید.');
        return null;
      }
      if (res.ok) {
        setAuthRequired(false);
        const data = await res.json();
        const uploaded = data.data || data;
        showBanner('success', 'تصویر با فرمت WebP آپلود و اندازه‌گیری شد.');
        return {
          url: uploaded.url,
          width: uploaded.width,
          height: uploaded.height,
        };
      }
      const errData = await res.json().catch(() => ({}));
      showBanner('error', `خطا در آپلود تصویر: ${errData.error || 'فرمت یا حجم تصویر مجاز نیست'}`);
      return null;
    } catch {
      showBanner('error', 'ارتباط با سرور آپلود برقرار نشد.');
      return null;
    } finally {
      setUploadLoading(false);
    }
  };

  const handleSaveDocument = async (bypassWarnings = false, overrideStatus?: DocumentStatus) => {
    if (!editingDoc) return;

    const targetDoc: UnifiedDocument = overrideStatus
      ? { ...editingDoc, status: overrideStatus }
      : editingDoc;

    if (overrideStatus && overrideStatus !== editingDoc.status) {
      setEditingDoc(targetDoc);
    }

    // Run validation gate only when publishing (saving a DRAFT stays frictionless like WordPress!)
    if (targetDoc.status === 'PUBLISHED') {
      const validationCheck = validator.validateBeforeSave();
      if (!validationCheck.allowed) {
        setPreSaveGate({
          mode: 'blocked',
          summary: validationCheck.summary,
          errors: validationCheck.errors,
          warnings: validationCheck.warnings,
        });
        showBanner('error', validationCheck.summary);
        return;
      }

      if (validationCheck.requiresWarningConfirmation && !bypassWarnings) {
        setPreSaveGate({
          mode: 'confirm',
          summary: validationCheck.summary,
          errors: validationCheck.errors,
          warnings: validationCheck.warnings,
        });
        return;
      }
    }

    setPreSaveGate(null);
    setSaveLoading(true);
    setConflictError(null);
    setFeedbackBanner(null);

    try {
      const res = await fetch('/api/admin/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetDoc),
      });

      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        showBanner('error', 'نشست مدیریت منقضی شده است؛ لطفاً صفحه /admin را بازگذاری و مجدداً وارد شوید.');
        return;
      }

      if (res.status === 409) {
        setConflictError(
          'تداخل در ذخیره: این سند توسط کاربر یا تب دیگه‌ای تغییر کرده. برای جلوگیری از رونویسی، اول سندها رو دوباره بارگذاری کنید.'
        );
        return;
      }

      if (res.ok) {
        setAuthRequired(false);
        const result = await res.json();
        setEditingDoc(result.document);
        showBanner(
          'success',
          targetDoc.status === 'PUBLISHED'
            ? 'سند منتشر و اطلاعات سئو همگام‌سازی شد.'
            : 'پیش‌نویس سند ذخیره شد.'
        );
        void fetchDocuments();
      } else {
        const err = await res.json().catch(() => ({}));
        showBanner('error', `خطا در ذخیره: ${err.error || 'اطلاعات سند کامل یا معتبر نیست'}`);
      }
    } catch {
      showBanner('error', 'خطا در ارسال اطلاعات به سرور.');
    } finally {
      setSaveLoading(false);
    }
  };

  const handleNormalizeActiveDocArabicChars = () => {
    if (!editingDoc) return;
    const cleanedBlocks = editingDoc.blocks.map((b) => {
      if (b.type === 'heading') return { ...b, text: normalizePersianText(b.text) };
      if (b.type === 'paragraph') return { ...b, html: normalizePersianText(b.html) };
      if (b.type === 'list') return { ...b, items: b.items.map(normalizePersianText) };
      if (b.type === 'callout') {
        return {
          ...b,
          title: b.title ? normalizePersianText(b.title) : b.title,
          text: normalizePersianText(b.text),
        };
      }
      if (b.type === 'image') {
        return {
          ...b,
          alt: normalizePersianText(b.alt),
          caption: b.caption ? normalizePersianText(b.caption) : b.caption,
        };
      }
      return b;
    });

    setEditingDoc({
      ...editingDoc,
      title: normalizePersianText(editingDoc.title),
      seoTitle: editingDoc.seoTitle ? normalizePersianText(editingDoc.seoTitle) : editingDoc.seoTitle,
      seoDescription: editingDoc.seoDescription
        ? normalizePersianText(editingDoc.seoDescription)
        : editingDoc.seoDescription,
      blocks: cleanedBlocks,
    });
    showBanner('success', 'همه‌ی حرف‌های عربی (ي و ك) توی سند فعلی به فارسی تبدیل شدن.');
  };

  const handleInsertQuestionHeading = (question: string, documentedAnswer?: string) => {
    if (editingDoc) {
      const ts = Date.now();
      const rand = Math.random().toString(36).substring(2, 6);
      const addedBlocks: ContentBlock[] = [
        { id: `blk_${ts}_${rand}_h`, schemaVersion: 1, type: 'heading', level: 2, text: question },
      ];
      if (documentedAnswer && documentedAnswer.trim()) {
        addedBlocks.push({
          id: `blk_${ts}_${rand}_p`,
          schemaVersion: 1,
          type: 'paragraph',
          html: documentedAnswer.trim(),
          colorToken: 'default',
        });
      }
      setEditingDoc({
        ...editingDoc,
        blocks: [...editingDoc.blocks, ...addedBlocks],
      });
      showBanner('success', 'تیتر سؤال به انتهای سند اضافه شد.');
    } else {
      void handleCopyText(`q_${question}`, documentedAnswer ? `${question}\n${documentedAnswer}` : question);
    }
  };

  const handleApplyAudioFromTableStudio = async (
    targetDoc: UnifiedDocument,
    patch: { podcastAudioUrl?: string; podcastConfig: UnifiedDocument['podcastConfig'] }
  ) => {
    const nextDoc: UnifiedDocument = {
      ...targetDoc,
      podcastAudioUrl: patch.podcastAudioUrl,
      podcastConfig: patch.podcastConfig,
    };
    setAudioStudioDoc(nextDoc);
    try {
      const res = await fetch(`/api/admin/documents/${encodeURIComponent(targetDoc.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextDoc),
      });
      if (res.ok) {
        const json = await res.json();
        const saved: UnifiedDocument = json.document || json.data || nextDoc;
        setDocuments((prev) => prev.map((d) => (d.id === saved.id ? saved : d)));
        setAudioStudioDoc(saved);
        showBanner('success', 'پادکست و تنظیمات صدای مقاله روی نوشته ذخیره شد.');
      }
    } catch {
      showBanner('error', 'خطا در ذخیره تنظیمات پادکست روی سرور.');
    }
  };

  // WordPress Playbook & Writing Tools View
  const renderWritingToolsView = () => (
    <div className="space-y-5 text-right font-sans">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-main)]">ابزارهای نگارش و دستورالعمل محتوا</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            پایشگر لحن گُردیه، ساخت پرامپت استاندارد از کارت محصول، الگوهای آماده و طراحی کاور گروهی
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCoverStudioModal({ open: true })}
          className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Layers className="w-4 h-4" />
          <span>ابزار طراحی کاور گروهی</span>
        </button>
      </div>

      {/* 1. Automated 11-Point Lint Report */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-main)]">
            <ShieldCheck className="w-4 h-4 text-[var(--accent-text)]" />
            <span>پایشگر خودکار دستورالعمل گُردیه (پیش‌نویس آزمایشی)</span>
          </div>
          <span
            className={`text-xs font-bold font-mono tabular-nums ${
              lintReport.score >= 85
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            امتیاز: {lintReport.score}% ({lintReport.passedCount}/{lintReport.totalCount})
          </span>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-2">
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">تیتر نمونه</label>
              <input
                type="text"
                aria-label="تیتر نمونه در آزمایشگاه محتوا"
                value={sandboxDraftTitle}
                onChange={(e) => setSandboxDraftTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              />
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">عنوان سئو</label>
              <input
                type="text"
                aria-label="عنوان سئوی نمونه"
                value={sandboxSeoTitle}
                onChange={(e) => setSandboxSeoTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              />
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">توضیحات متا</label>
              <textarea
                rows={2}
                aria-label="توضیحات متای نمونه"
                value={sandboxSeoDesc}
                onChange={(e) => setSandboxSeoDesc(e.target.value)}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              />
            </div>

            <div className="flex flex-col space-y-2">
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">متن پیش‌نویس</label>
              <textarea
                rows={6}
                aria-label="متن پیش‌نویس برای بررسی محتوا"
                value={sandboxPlainText}
                onChange={(e) => setSandboxPlainText(e.target.value)}
                className="w-full flex-1 px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] leading-relaxed"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs pt-2 border-t border-[var(--border-color)] tabular-nums">
            <div className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">کلمات و جمله‌ها</div>
              <div className="font-bold text-[var(--text-main)] mt-0.5">
                {validator.wordCount} کلمه · {validator.sentenceCount} جمله
              </div>
            </div>
            <div className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">طول جمله (مطلوب ۱۲–۱۸)</div>
              <div className="font-bold text-[var(--text-main)] mt-0.5">
                میانگین {validator.avgSentenceWords} · سقف {validator.maxSentenceWords}
              </div>
            </div>
            <div className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">تعجب / ایموجی / عربی</div>
              <div className="font-bold text-[var(--text-main)] mt-0.5">
                {validator.exclamationCount} ! · {validator.emojiCount} ایموجی · {validator.arabicCharsFound.length} عربی
              </div>
            </div>
            <div className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <div className="text-[11px] text-[var(--text-muted)]">خطا و هشدار</div>
              <div className="font-bold mt-0.5">
                <span className={validator.errors.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                  {validator.errors.length} خطا
                </span>
                <span className="mx-1 text-[var(--text-muted)]">·</span>
                <span className={validator.warnings.length > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                  {validator.warnings.length} هشدار
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Product Prompt Generator */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-main)]">
            <Wand2 className="w-4 h-4 text-[var(--accent-text)]" />
            <span>ساخت پرامپت استاندارد از کارت اطلاعات محصول</span>
          </div>
          <select
            aria-label="انتخاب محصول برای تکمیل خودکار کارت اطلاعات"
            value={selectedPrefillProductId}
            onChange={(e) => applyProductToCardForm(e.target.value)}
            className="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] max-w-xs"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">اسم و مدل دقیق</label>
              <input
                type="text"
                aria-label="اسم و مدل دقیق محصول"
                value={productCardForm.nameAndModel}
                onChange={(e) => setProductCardForm({ ...productCardForm, nameAndModel: e.target.value })}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">مهلت تست و تعویض</label>
              <input
                type="text"
                aria-label="مهلت تست و تعویض محصول"
                value={productCardForm.testWindow || ''}
                onChange={(e) => setProductCardForm({ ...productCardForm, testWindow: e.target.value })}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-bold text-[var(--text-main)]">متن پرامپت آماده</span>
            <button
              type="button"
              onClick={() => void handleCopyText('product_prompt', promptResult.prompt)}
              className="px-3 py-1.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedId === 'product_prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'product_prompt' ? 'کپی شد' : 'کپی پرامپت'}</span>
            </button>
          </div>

          <pre className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto font-sans">
            {promptResult.prompt}
          </pre>
        </div>
      </div>

      {/* 3. Starter Templates & FAQ Bank */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2 text-xs font-bold text-[var(--text-main)]">
            <BookOpen className="w-4 h-4 text-[var(--accent-text)]" />
            <span>الگوهای شروع سریع نوشته و برگه</span>
          </div>
          <div className="divide-y divide-[var(--border-color)]">
            {CONTENT_TYPE_TEMPLATES.map((tpl) => (
              <div key={tpl.kind} className="p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--text-main)]">{tpl.title}</span>
                  {tpl.starterBlocks && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCreateNew(tpl.kind === 'terms' ? 'page' : 'article', tpl.starterBlocks, tpl.title)
                      }
                      className="px-3 py-1 rounded border border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      + ساخت با الگو
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">{tpl.description}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-4">
          <FAQEngine
            mode="manager"
            products={products}
            onInsertToDocument={(question, documentedAnswer) => handleInsertQuestionHeading(question, documentedAnswer)}
          />
        </div>
      </div>

      {/* 4. System Instruction & Banned Words Reference */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--text-main)]">
            دستورالعمل نگارش گُردیه و مرجع واژه‌های ممنوع ({BANNED_WORDS_DICTIONARY.length} مورد)
          </span>
          <button
            type="button"
            onClick={() => void handleCopyText('sys_inst', GORDIYEH_SYSTEM_INSTRUCTION_V1)}
            className="px-3 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
          >
            {copiedId === 'sys_inst' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedId === 'sys_inst' ? 'کپی شد' : 'کپی دستورالعمل'}</span>
          </button>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto text-[11px]">
          {BANNED_WORDS_DICTIONARY.map((item, idx) => (
            <div key={idx} className="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-rose-700 dark:text-rose-300">«{item.word}»</span>
                <span className="text-[var(--text-muted)]">{item.category}</span>
              </div>
              <div className="text-[var(--text-muted)] mt-0.5">{item.suggestion}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Embedded Batch Cover Design Studio */}
      <CoverDesignStudio
        embedded
        documents={documents}
        products={products}
        onDocumentUpdated={(updated) =>
          setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
        }
        onProductUpdated={onUpdateProduct}
        onBatchComplete={() => void fetchDocuments()}
        onNotify={showBanner}
      />
    </div>
  );

  // ------------------------------------------------------------------
  // MODE A: WORDPRESS GUTENBERG BLOCK EDITOR (When editingDoc is active)
  // ------------------------------------------------------------------
  if (editingDoc) {
    return (
      <WpGutenbergEditor
        document={editingDoc}
        onChangeDocument={setEditingDoc}
        onBackToList={() => {
          setEditingDoc(null);
          void fetchDocuments();
        }}
        onSaveDocument={handleSaveDocument}
        onNormalizeArabicChars={handleNormalizeActiveDocArabicChars}
        onOpenGuidelines={() => {
          setEditingDoc(null);
          setWpSection('tools');
        }}
        saveLoading={saveLoading}
        uploadLoading={uploadLoading}
        onUploadImage={handleUploadImage}
        products={products}
        productMap={productMap}
        validator={validator}
        preSaveGate={preSaveGate}
        onDismissPreSaveGate={() => setPreSaveGate(null)}
        conflictError={conflictError}
        onRefreshAfterConflict={() => {
          setConflictError(null);
          void fetchDocuments();
        }}
        feedbackBanner={feedbackBanner}
        initialViewMode={editorInitialView}
        onNotify={showBanner}
        allDocuments={documents}
        onRefreshDocuments={() => void fetchDocuments()}
      />
    );
  }

  // ------------------------------------------------------------------
  // MODE B: WORKSPACE RENDERER (Headless inside /admin OR Standalone)
  // ------------------------------------------------------------------
  const renderWorkspaceContent = () => (
    <div className="space-y-4">
      {authRequired && (
        <div className="p-3.5 rounded border border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>برای دسترسی به ابزارهای مدیریت محتوا، نشست مدیر باید فعال باشد.</span>
          </div>
          <a
            href="/admin"
            className="px-3 py-1.5 rounded bg-amber-500 text-[#182B22] font-bold hover:bg-amber-400 transition-colors"
          >
            ورود مجدد به پنل مدیریت
          </a>
        </div>
      )}

      {feedbackBanner && (
        <div
          className={`p-3 rounded border text-xs flex items-center gap-2 ${
            feedbackBanner.type === 'success'
              ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : feedbackBanner.type === 'error'
              ? 'border-rose-500/45 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-main)]'
          }`}
        >
          {feedbackBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackBanner.text}</span>
        </div>
      )}

      {wpSection === 'dashboard' && (
        <WpDashboardPanel
          documents={documents}
          products={products}
          onOpenDocument={(doc) => {
            setEditingDoc(doc);
            setEditorInitialView('editor');
          }}
          onCreateNew={(kind) => handleCreateNew(kind)}
          onCreateQuickDraft={handleCreateQuickDraft}
          onNavigateSection={(sec) => setWpSection(sec)}
        />
      )}

      {wpSection === 'posts' && (
        <WpDocumentTable
          documents={documents}
          loading={loading}
          mode="article"
          onEditDocument={(doc, tab) => {
            setEditingDoc(doc);
            setEditorInitialView(tab || 'editor');
          }}
          onCreateNew={(kind) => handleCreateNew(kind)}
          onOpenBatchCoverStudio={(doc) =>
            setCoverStudioModal({ open: true, initialDocId: doc?.id })
          }
          onOpenAudioStudio={(doc) => setAudioStudioDoc(doc)}
        />
      )}

      {wpSection === 'pages' && (
        <WpDocumentTable
          documents={documents}
          loading={loading}
          mode="page"
          onEditDocument={(doc, tab) => {
            setEditingDoc(doc);
            setEditorInitialView(tab || 'editor');
          }}
          onCreateNew={(kind) => handleCreateNew(kind)}
        />
      )}

      {wpSection === 'media' && (
        <WpMediaLibraryPanel
          documents={documents}
          products={products}
          onAuthError={() => setAuthRequired(true)}
          onNotify={showBanner}
        />
      )}

      {wpSection === 'appearance' && (
        <WpAppearancePanel
          siteConfig={siteConfig}
          setSiteConfig={setSiteConfig}
          products={products}
          onNotify={showBanner}
        />
      )}

      {wpSection === 'tools' && renderWritingToolsView()}

      <CoverDesignGeneratorModal
        isOpen={coverStudioModal.open}
        onClose={() => setCoverStudioModal({ open: false })}
        documents={documents}
        products={products}
        initialDocumentId={coverStudioModal.initialDocId}
        onDocumentUpdated={(updated) =>
          setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
        }
        onProductUpdated={onUpdateProduct}
        onBatchComplete={() => void fetchDocuments()}
        onNotify={showBanner}
      />

      {audioStudioDoc && (
        <ArticleAudioStudioModal
          isOpen={true}
          onClose={() => setAudioStudioDoc(null)}
          document={audioStudioDoc}
          onApplyAudioToDocument={(patch) => void handleApplyAudioFromTableStudio(audioStudioDoc, patch)}
          onNotify={showBanner}
        />
      )}
    </div>
  );

  // Unified /admin shell mode: skip duplicate inner top bar & sidebar
  if (headlessShell) {
    return (
      <div className="text-right font-sans">
        {renderWorkspaceContent()}
      </div>
    );
  }

  // Standalone fallback shell
  const sidebarItems: Array<{
    id: WpSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'پیشخوان', icon: LayoutDashboard },
    {
      id: 'posts',
      label: 'نوشته‌ها',
      icon: FileText,
      count: documents.filter((d) => d.kind === 'article').length,
    },
    {
      id: 'pages',
      label: 'برگه‌ها',
      icon: Files,
      count: documents.filter((d) => d.kind === 'page').length,
    },
    { id: 'media', label: 'رسانه', icon: ImageIcon },
    { id: 'appearance', label: 'نمایش و ویترین', icon: Palette },
    { id: 'tools', label: 'ابزارهای نگارش', icon: Wrench },
  ];

  return (
    <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] overflow-hidden text-right font-sans">
      <div className="px-3 sm:px-4 h-11 bg-[#182B22] text-[#F2EFE7] border-b border-white/10 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-bold whitespace-nowrap">مدیریت محتوای گُردیه</span>
          <span className="text-white/30" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => handleCreateNew('article')}
            className="hover:text-[#6EE7B7] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>نوشته‌ی تازه</span>
          </button>
          <button
            type="button"
            onClick={() => handleCreateNew('page')}
            className="hidden sm:flex hover:text-[#6EE7B7] items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>برگه‌ی تازه</span>
          </button>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void fetchDocuments()}
            className="text-white/80 hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">به‌روزرسانی</span>
          </button>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/80 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            <span>نمایش سایت</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="flex flex-col md:flex-row min-h-[680px]">
        <aside className="md:w-[215px] shrink-0 bg-[#182B22] text-[#CFDCD4] md:border-l border-b md:border-b-0 border-white/10">
          <nav className="flex md:flex-col overflow-x-auto md:overflow-x-visible py-1.5 md:py-2.5 text-xs">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = wpSection === item.id;
              return (
                <div key={item.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setWpSection(item.id)}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-2.5 text-right transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                        : 'hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-[11px] opacity-80 tabular-nums">
                        {item.count.toLocaleString('fa-IR')}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </nav>
        </aside>

        <div className="flex-1 p-4 sm:p-6 overflow-x-hidden">
          {renderWorkspaceContent()}
        </div>
      </div>
    </div>
  );
};
