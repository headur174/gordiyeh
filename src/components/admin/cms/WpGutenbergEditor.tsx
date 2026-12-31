import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Plus,
  Save,
  Eye,
  ArrowUp,
  ArrowDown,
  Trash2,
  Heading,
  FileText,
  List,
  Image as ImageIcon,
  ShoppingBag,
  MessageSquare,
  Globe,
  ShieldCheck,
  History,
  PanelLeft,
  ChevronDown,
  ChevronUp,
  Upload,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Bold,
  Italic,
  Link2,
  Copy,
  Check,
  Monitor,
  Smartphone,
  RotateCcw,
  Mic,
  Sparkles,
  Download,
  Volume2,
  Library,
  Layers,
  Headphones,
} from 'lucide-react';
import {
  UnifiedDocument,
  DocumentKind,
  DocumentStatus,
  DocumentRevision,
  ContentBlock,
  TextColorToken,
  PodcastConfig,
  PodcastBackgroundSpace,
  derivePlainTextFromBlocks,
} from '../../../types/cms';
import { CanonicalProduct } from '../../../types';
import { BlockRenderer } from '../../cms/BlockRenderer';
import {
  GordiyehCoverFrame,
  exportCoverWithFrameToPng,
  CoverFrameVariant,
  COVER_FRAME_STYLES,
  COVER_THEME_PRESETS,
} from '../../cms/GordiyehCoverFrame';
import { MediaPickerModal } from './MediaPickerModal';
import { CoverDesignGeneratorModal } from './CoverDesignGeneratorModal';
import { ArticleAudioStudioModal } from './ArticleAudioStudioModal';
import { BACKGROUND_SPACES, SYNTHETIC_SOUND_PROFILES } from '../../../utils/podcastAudioMixer';
import { ContentValidationIssue } from '../../../hooks/useGordiyehContentValidator';
import { scoreRankMathDocument } from '../WpRankMathPanel';

interface PreSaveGateState {
  mode: 'blocked' | 'confirm';
  summary: string;
  errors: ContentValidationIssue[];
  warnings: ContentValidationIssue[];
}

interface WpGutenbergEditorProps {
  document: UnifiedDocument;
  onChangeDocument: (doc: UnifiedDocument) => void;
  onBackToList: () => void;
  onSaveDocument: (bypassWarnings: boolean, overrideStatus?: DocumentStatus) => Promise<void>;
  onNormalizeArabicChars: () => void;
  onOpenGuidelines: () => void;
  saveLoading: boolean;
  uploadLoading: boolean;
  onUploadImage: (file: File) => Promise<{ url: string; width: number; height: number } | null>;
  products: CanonicalProduct[];
  productMap: Record<string, CanonicalProduct>;
  validator: {
    score: number;
    wordCount: number;
    sentenceCount: number;
    arabicCharsFound: string[];
    errors: ContentValidationIssue[];
    warnings: ContentValidationIssue[];
    allIssues: ContentValidationIssue[];
  };
  preSaveGate: PreSaveGateState | null;
  onDismissPreSaveGate: () => void;
  conflictError: string | null;
  onRefreshAfterConflict: () => void;
  feedbackBanner: { type: 'success' | 'error' | 'info'; text: string } | null;
  initialViewMode?: 'editor' | 'preview';
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  allDocuments?: UnifiedDocument[];
  onRefreshDocuments?: () => void;
}

const BLOCK_CATALOG: Array<{
  type: ContentBlock['type'];
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'heading', label: 'تیتر بخش (H2-H4)', desc: 'عنوان بخش یا سؤال خریدار', icon: Heading },
  { type: 'paragraph', label: 'پاراگراف متن', desc: 'متن اصلی با پشتیبانی لینک و تأکید', icon: FileText },
  { type: 'list', label: 'فهرست گزینه‌ای', desc: 'لیست نقطه‌ای یا شماره‌دار', icon: List },
  { type: 'image', label: 'تصویر (WebP)', desc: 'آپلود تصویر با ابعاد دقیق سئو', icon: ImageIcon },
  { type: 'product_card', label: 'کارت خرید کالا', desc: 'اتصال زنده قیمت و موجودی محصول', icon: ShoppingBag },
  { type: 'callout', label: 'کادر نکته / هشدار', desc: 'توصیه عملی یا محدودیت کاربرد', icon: MessageSquare },
];

export const WpGutenbergEditor: React.FC<WpGutenbergEditorProps> = ({
  document: editingDoc,
  onChangeDocument,
  onBackToList,
  onSaveDocument,
  onNormalizeArabicChars,
  onOpenGuidelines,
  saveLoading,
  uploadLoading,
  onUploadImage,
  products,
  productMap,
  validator,
  preSaveGate,
  onDismissPreSaveGate,
  conflictError,
  onRefreshAfterConflict,
  feedbackBanner,
  initialViewMode = 'editor',
  onNotify,
  allDocuments,
  onRefreshDocuments,
}) => {
  const [canvasMode, setCanvasMode] = useState<'editor' | 'preview'>(initialViewMode);
  const [showSidebar, setShowSidebar] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'document' | 'block'>('document');
  const [showInserter, setShowInserter] = useState(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(
    editingDoc.blocks[0]?.id || null
  );
  const [seoOpen, setSeoOpen] = useState(true);
  const [serpDevice, setSerpDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [rankMathTab, setRankMathTab] = useState<'general' | 'advanced' | 'schema' | 'social'>('general');
  const [focusKeyword, setFocusKeyword] = useState<string>('');
  const [robotsIndex, setRobotsIndex] = useState<'index' | 'noindex'>(editingDoc.noindex ? 'noindex' : 'index');
  const [robotsFollow, setRobotsFollow] = useState<'follow' | 'nofollow'>('follow');
  const [robotsArchive, setRobotsArchive] = useState<boolean>(true);
  const [schemaType, setSchemaType] = useState<'Article' | 'BlogPosting' | 'FAQPage' | 'HowTo'>(
    editingDoc.kind === 'article' ? 'Article' : 'FAQPage'
  );
  const [ogTitle, setOgTitle] = useState<string>('');
  const [ogDescription, setOgDescription] = useState<string>('');
  const [openAccordion, setOpenAccordion] = useState<'status' | 'slug' | 'featured' | 'podcast' | 'revisions' | 'lint'>('status');

  // WordPress Media Picker & Dedicated Studio Modals State
  const [mediaPickerTarget, setMediaPickerTarget] = useState<'featured' | string | null>(null);
  const [showCoverStudioModal, setShowCoverStudioModal] = useState(false);
  const [showAudioStudioModal, setShowAudioStudioModal] = useState(false);

  // Podcast Studio State
  const [podcastScriptLoading, setPodcastScriptLoading] = useState(false);
  const [podcastAudioLoading, setPodcastAudioLoading] = useState(false);
  const [exportingCover, setExportingCover] = useState(false);

  // Revisions state (from real backend /api/admin/documents/:id/revisions)
  const [revisions, setRevisions] = useState<DocumentRevision[]>([]);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [rollingBackVersion, setRollingBackVersion] = useState<number | null>(null);

  // Draft preview link generation
  const [previewLinkCopied, setPreviewLinkCopied] = useState(false);

  // File upload target: 'featured' | blockId
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTarget, setUploadTarget] = useState<string | null>(null);

  const currentPodcastConfig: PodcastConfig = editingDoc.podcastConfig || {
    speakerMode: 'single',
    voiceName: 'Kore',
    secondaryVoiceName: 'Puck',
    stylePrompt: 'گوینده مجله تخصصی گجت، لحن گرم، متین و صادقانه',
    secondStylePrompt: 'تحلیلگر فنی کنجکاو و دقیق',
    pace: 'normal',
    script: '',
  };

  const updatePodcastConfig = (patch: Partial<PodcastConfig>) => {
    onChangeDocument({
      ...editingDoc,
      podcastConfig: {
        ...currentPodcastConfig,
        ...patch,
      },
    });
  };

  const handleGeneratePodcastScript = async () => {
    setPodcastScriptLoading(true);
    try {
      const plainText = derivePlainTextFromBlocks(editingDoc.blocks);
      const res = await fetch('/api/v1/admin/cms/podcast/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editingDoc.title,
          plainText,
          speakerMode: currentPodcastConfig.speakerMode,
          stylePrompt: currentPodcastConfig.stylePrompt,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', json.error || 'تنظیم خودکار متن پادکست ناموفق بود.');
        return;
      }
      updatePodcastConfig({ script: json.script || '' });
      onNotify('success', 'متن پادکست آماده شد؛ پیش از تولید صدا می‌توانید ویرایش کنید.');
    } catch {
      onNotify('error', 'خطا در ارتباط با سرویس تنظیم متن پادکست.');
    } finally {
      setPodcastScriptLoading(false);
    }
  };

  const handleGeneratePodcastAudio = async () => {
    const scriptText = (currentPodcastConfig.script || derivePlainTextFromBlocks(editingDoc.blocks)).trim();
    if (scriptText.length < 10) {
      onNotify('error', 'ابتدا متن پادکست را بنویسید یا از دکمه‌ی تنظیم خودکار استفاده کنید.');
      return;
    }
    setPodcastAudioLoading(true);
    try {
      const res = await fetch('/api/v1/admin/cms/podcast/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...currentPodcastConfig,
          script: scriptText,
          slug: editingDoc.slug,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', json.error || 'تولید فایل صوتی پادکست ناموفق بود.');
        return;
      }
      onChangeDocument({
        ...editingDoc,
        podcastAudioUrl: json.audioUrl,
        podcastConfig: { ...currentPodcastConfig, script: scriptText },
      });
      onNotify('success', 'فایل صوتی پادکست ساخته شد! برای انتشار در مجله سند را ذخیره/به‌روزرسانی کنید.');
    } catch {
      onNotify('error', 'خطا در ساخت فایل صوتی پادکست.');
    } finally {
      setPodcastAudioLoading(false);
    }
  };

  const handleExportCoverPng = async () => {
    if (!editingDoc.coverImage) {
      onNotify('error', 'ابتدا تصویر شاخص را انتخاب کنید.');
      return;
    }
    setExportingCover(true);
    const result = await exportCoverWithFrameToPng({
      imageUrl: editingDoc.coverImage,
      category: editingDoc.kind === 'article' ? 'مجله گُردیه' : 'گُردیه',
      title: editingDoc.title,
      variant: editingDoc.coverFrameVariant || 'editorial',
      themePreset: editingDoc.coverThemePreset || 'emerald-studio',
    });
    setExportingCover(false);
    if (result.ok) {
      onNotify('success', 'تصویر کاور با قالب ثابت گُردیه دانلود شد.');
    } else if (result.error) {
      onNotify('error', result.error);
    }
  };

  useEffect(() => {
    setCanvasMode(initialViewMode);
  }, [initialViewMode, editingDoc.id]);

  useEffect(() => {
    if (selectedBlockId && !editingDoc.blocks.some((b) => b.id === selectedBlockId)) {
      setSelectedBlockId(editingDoc.blocks[0]?.id || null);
    }
  }, [editingDoc.blocks, selectedBlockId]);

  const loadRevisions = async () => {
    if (!editingDoc.id || editingDoc.version <= 0) {
      setRevisions([]);
      return;
    }
    setRevisionsLoading(true);
    try {
      const res = await fetch(`/api/admin/documents/${encodeURIComponent(editingDoc.id)}/revisions`);
      if (res.ok) {
        const json = await res.json();
        setRevisions(Array.isArray(json.data) ? json.data : []);
      }
    } catch {
      // ignore
    } finally {
      setRevisionsLoading(false);
    }
  };

  useEffect(() => {
    if (openAccordion === 'revisions') {
      void loadRevisions();
    }
  }, [openAccordion, editingDoc.id, editingDoc.version]);

  const handleRollback = async (version: number) => {
    setRollingBackVersion(version);
    try {
      const res = await fetch(`/api/admin/documents/${encodeURIComponent(editingDoc.id)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      if (res.ok) {
        const json = await res.json();
        const restored = json.document || json.data;
        if (restored) {
          onChangeDocument(restored);
          onNotify('success', `سند به نسخه ${version} بازگردانی شد.`);
          void loadRevisions();
        }
      } else {
        onNotify('error', 'بازگردانی نسخه انجام نشد.');
      }
    } catch {
      onNotify('error', 'خطا در ارتباط با سرور برای بازگردانی نسخه.');
    } finally {
      setRollingBackVersion(null);
    }
  };

  const handleCopyPreviewLink = async () => {
    try {
      const res = await fetch(`/api/admin/documents/${encodeURIComponent(editingDoc.id)}/preview-token`, {
        method: 'POST',
      });
      if (!res.ok) {
        onNotify('error', 'ساخت پیوند پیش‌نمایش ممکن نشد؛ ابتدا سند را ذخیره کنید.');
        return;
      }
      const json = await res.json();
      const token = json.data?.previewToken;
      if (!token) return;
      const url = `${window.location.origin}/${editingDoc.kind === 'article' ? 'blog' : 'page'}/${editingDoc.slug}?preview_token=${encodeURIComponent(token)}`;
      await navigator.clipboard.writeText(url);
      setPreviewLinkCopied(true);
      onNotify('success', 'پیوند پیش‌نمایش امن کپی شد (معتبر به مدت ۱ ساعت).');
      setTimeout(() => setPreviewLinkCopied(false), 2500);
    } catch {
      onNotify('error', 'ساخت پیوند پیش‌نمایش با خطا مواجه شد.');
    }
  };

  const addBlock = (type: ContentBlock['type'], afterIndex?: number) => {
    const blockId = `blk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    let newBlock: ContentBlock;
    switch (type) {
      case 'heading':
        newBlock = { id: blockId, schemaVersion: 1, type: 'heading', level: 2, text: 'تیتر بخش یا سؤال خریدار' };
        break;
      case 'paragraph':
        newBlock = {
          id: blockId,
          schemaVersion: 1,
          type: 'paragraph',
          html: 'متن پاراگراف را اینجا بنویسید...',
          colorToken: 'default',
        };
        break;
      case 'list':
        newBlock = { id: blockId, schemaVersion: 1, type: 'list', ordered: false, items: ['نکته اول', 'نکته دوم'] };
        break;
      case 'image':
        newBlock = {
          id: blockId,
          schemaVersion: 1,
          type: 'image',
          url: products[0]?.image || '/assets/gordiyeh-logo-emblem.webp',
          alt: 'تصویر مرتبط با متن',
          width: 800,
          height: 500,
          caption: '',
        };
        break;
      case 'product_card':
        newBlock = {
          id: blockId,
          schemaVersion: 1,
          type: 'product_card',
          productId: products[0]?.id || 'prod_ported_projector',
        };
        break;
      case 'callout':
        newBlock = {
          id: blockId,
          schemaVersion: 1,
          type: 'callout',
          intent: 'info',
          title: 'نکته کاربردی',
          text: 'توضیح یا محدودیت مهم برای تصمیم‌گیری خریدار.',
        };
        break;
    }

    const nextBlocks = [...editingDoc.blocks];
    if (typeof afterIndex === 'number' && afterIndex >= 0 && afterIndex < nextBlocks.length) {
      nextBlocks.splice(afterIndex + 1, 0, newBlock);
    } else {
      nextBlocks.push(newBlock);
    }
    onChangeDocument({ ...editingDoc, blocks: nextBlocks });
    setSelectedBlockId(blockId);
    setSidebarTab('block');
    setShowInserter(false);
    setCanvasMode('editor');
  };

  const updateBlockAt = (index: number, updated: ContentBlock) => {
    const next = [...editingDoc.blocks];
    next[index] = updated;
    onChangeDocument({ ...editingDoc, blocks: next });
  };

  const moveBlock = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= editingDoc.blocks.length) return;
    const next = [...editingDoc.blocks];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChangeDocument({ ...editingDoc, blocks: next });
  };

  const removeBlockAt = (index: number) => {
    const removed = editingDoc.blocks[index];
    const next = editingDoc.blocks.filter((_, idx) => idx !== index);
    onChangeDocument({ ...editingDoc, blocks: next });
    if (removed?.id === selectedBlockId) {
      setSelectedBlockId(next[Math.min(index, next.length - 1)]?.id || null);
    }
  };

  const triggerUpload = (target: string) => {
    setUploadTarget(target);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTarget) return;
    const uploaded = await onUploadImage(file);
    if (uploaded) {
      if (uploadTarget === 'featured') {
        onChangeDocument({ ...editingDoc, coverImage: uploaded.url });
      } else {
        const idx = editingDoc.blocks.findIndex((b) => b.id === uploadTarget);
        if (idx !== -1 && editingDoc.blocks[idx].type === 'image') {
          const blk = editingDoc.blocks[idx] as Extract<ContentBlock, { type: 'image' }>;
          updateBlockAt(idx, {
            ...blk,
            url: uploaded.url,
            width: uploaded.width,
            height: uploaded.height,
          });
        }
      }
    }
    setUploadTarget(null);
  };

  const insertInlineHtmlTag = (index: number, tag: 'strong' | 'em' | 'link') => {
    const blk = editingDoc.blocks[index];
    if (!blk || blk.type !== 'paragraph') return;
    let snippet = '';
    if (tag === 'strong') snippet = ' <strong>متن مهم</strong> ';
    if (tag === 'em') snippet = ' <em>تاکید</em> ';
    if (tag === 'link') snippet = ' <a href="/category/digital">عنوان لینک</a> ';
    updateBlockAt(index, { ...blk, html: `${blk.html}${snippet}` });
  };

  const selectedBlockIndex = editingDoc.blocks.findIndex((b) => b.id === selectedBlockId);
  const selectedBlock = selectedBlockIndex >= 0 ? editingDoc.blocks[selectedBlockIndex] : null;
  const wordCount = derivePlainTextFromBlocks(editingDoc.blocks).split(/\s+/).filter(Boolean).length;
  const publicPath = `/${editingDoc.kind === 'article' ? 'blog' : 'page'}/${editingDoc.slug}`;

  const seoTitleVal = editingDoc.seoTitle || editingDoc.title || '';
  const seoDescVal = editingDoc.seoDescription || '';

  return (
    <div className="flex flex-col rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] overflow-hidden text-right font-sans min-h-[760px]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* 1. GUTENBERG TOP EDITOR BAR */}
      <div className="px-3 sm:px-4 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2.5">
        {/* Right side: Back + Block Inserter + Normalize */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToList}
            className="px-3 py-1.5 min-h-[38px] rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            <span>بازگشت</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowInserter((v) => !v);
              setCanvasMode('editor');
            }}
            className={`px-3 py-1.5 min-h-[38px] rounded text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              showInserter
                ? 'bg-[var(--text-main)] text-[var(--bg-main)]'
                : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA]'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>افزودن بلوک</span>
          </button>

          {validator.arabicCharsFound.length > 0 && (
            <button
              type="button"
              onClick={onNormalizeArabicChars}
              className="px-3 py-1.5 min-h-[38px] rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              اصلاح ي و ك
            </button>
          )}

          <div className="hidden md:flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] pr-2 tabular-nums">
            <span>{editingDoc.kind === 'article' ? 'نوشته' : 'برگه'}</span>
            <span aria-hidden="true">·</span>
            <span>نسخه {editingDoc.version}</span>
            <span aria-hidden="true">·</span>
            <span>{wordCount.toLocaleString('fa-IR')} کلمه</span>
          </div>
        </div>

        {/* Left side: Save Draft, Preview, Publish/Update, Inspector Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saveLoading}
            onClick={() => void onSaveDocument(false, 'DRAFT')}
            className="px-3 py-1.5 min-h-[38px] rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            ذخیره پیش‌نویس
          </button>

          <button
            type="button"
            onClick={() => setCanvasMode((m) => (m === 'editor' ? 'preview' : 'editor'))}
            className={`px-3 py-1.5 min-h-[38px] rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              canvasMode === 'preview'
                ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-text)] font-bold'
                : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-main)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>{canvasMode === 'preview' ? 'بازگشت به ویرایش' : 'پیش‌نمایش'}</span>
          </button>

          {editingDoc.version > 0 && (
            <button
              type="button"
              onClick={handleCopyPreviewLink}
              title="ساخت و کپی پیوند پیش‌نمایش امن"
              className="px-2.5 py-1.5 min-h-[38px] rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {previewLinkCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">لینک پیش‌نمایش</span>
            </button>
          )}

          <button
            type="button"
            disabled={saveLoading}
            onClick={() => void onSaveDocument(false, editingDoc.status === 'PUBLISHED' ? 'PUBLISHED' : 'PUBLISHED')}
            className="px-4 py-1.5 min-h-[38px] rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {saveLoading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Save className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{editingDoc.status === 'PUBLISHED' && editingDoc.version > 0 ? 'به‌روزرسانی' : 'انتشار'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSidebar((s) => !s)}
            title="نمایش یا مخفی‌سازی ستون تنظیمات"
            className={`p-2 min-h-[38px] min-w-[38px] rounded border flex items-center justify-center cursor-pointer ${
              showSidebar
                ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)]'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Validation Gate / Conflict / Feedback Alerts */}
      {(preSaveGate || conflictError || feedbackBanner) && (
        <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] space-y-2 text-xs">
          {conflictError && (
            <div className="p-3 rounded border border-rose-500/45 bg-rose-500/10 text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
              <span>{conflictError}</span>
              <button
                type="button"
                onClick={onRefreshAfterConflict}
                className="px-3 py-1.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
              >
                بارگذاری مجدد از سرور
              </button>
            </div>
          )}

          {preSaveGate && (
            <div
              className={`p-3 rounded border space-y-2 ${
                preSaveGate.mode === 'blocked'
                  ? 'border-rose-500/45 bg-rose-500/10 text-rose-900 dark:text-rose-100'
                  : 'border-amber-500/45 bg-amber-500/10 text-amber-900 dark:text-amber-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold flex items-center gap-1.5">
                  {preSaveGate.mode === 'blocked' ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span>{preSaveGate.summary}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenGuidelines}
                    className="px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] font-medium cursor-pointer"
                  >
                    بازبینی کامل
                  </button>
                  {preSaveGate.mode === 'confirm' && (
                    <button
                      type="button"
                      disabled={saveLoading}
                      onClick={() => void onSaveDocument(true)}
                      className="px-3 py-1.5 rounded bg-amber-500 text-[#182B22] font-bold cursor-pointer"
                    >
                      تایید و ذخیره
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDismissPreSaveGate}
                    className="px-2.5 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                  >
                    بستن
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {[...preSaveGate.errors, ...preSaveGate.warnings].slice(0, 4).map((iss) => (
                  <div
                    key={iss.id}
                    className="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]"
                  >
                    <div className="font-bold">{iss.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{iss.message}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {feedbackBanner && (
            <div
              className={`p-2.5 rounded border flex items-center gap-2 ${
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
        </div>
      )}

      {/* 2. GUTENBERG WORKSPACE SPLIT */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Optional Block Inserter Drawer (Right Side in RTL) */}
        {showInserter && canvasMode === 'editor' && (
          <aside className="lg:w-[260px] shrink-0 bg-[var(--bg-surface)] border-b lg:border-b-0 lg:border-l border-[var(--border-color)] p-3 space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
              <span className="text-xs font-bold text-[var(--text-main)]">درج بلوک در سند</span>
              <button
                type="button"
                onClick={() => setShowInserter(false)}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                بستن
              </button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
              {BLOCK_CATALOG.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addBlock(item.type, selectedBlockIndex >= 0 ? selectedBlockIndex : undefined)}
                    className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--border-active)] text-right flex items-start gap-2.5 cursor-pointer transition-colors"
                  >
                    <Icon className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-main)]">{item.label}</div>
                      <div className="text-[10px] text-[var(--text-muted)] leading-snug">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Center Writing Paper + Yoast SEO Metabox */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {canvasMode === 'preview' ? (
            <div className="max-w-[780px] mx-auto rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-6 sm:p-10 space-y-6">
              <div className="pb-3 border-b border-[var(--border-color)] flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--accent-text)]">پیش‌نمایش زنده سایت</span>
                <span className="font-mono" dir="ltr">
                  {publicPath}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-main)] leading-snug">
                {editingDoc.title}
              </h1>

              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] pb-4 border-b border-[var(--border-color)]">
                <span>نویسنده: {editingDoc.author}</span>
                <span aria-hidden="true">·</span>
                <span>{editingDoc.status === 'PUBLISHED' ? 'منتشرشده' : 'پیش‌نویس'}</span>
              </div>

              <BlockRenderer
                blocks={editingDoc.blocks}
                products={productMap}
                onAddToCart={(p) => onNotify('info', `پیش‌نمایش افزودن به سبد: ${p.title}`)}
              />
            </div>
          ) : (
            <>
              {/* Clean Gutenberg Writing Paper */}
              <div className="max-w-[780px] mx-auto rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-5 sm:p-9 space-y-5">
                {/* Title (H1) & Inline Slug */}
                <div className="space-y-2 pb-4 border-b border-[var(--border-color)]">
                  <input
                    type="text"
                    aria-label={"عنوان نوشته یا برگه"}
value={editingDoc.title}
                    onChange={(e) => onChangeDocument({ ...editingDoc, title: e.target.value })}
                    placeholder="افزودن عنوان..."
                    className="w-full bg-transparent text-xl sm:text-2xl font-bold text-[var(--text-main)] placeholder:text-[var(--text-muted)]/60 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span>پیوند یکتا:</span>
                    <span className="font-mono text-[var(--accent-text)]" dir="ltr">
                      {publicPath}
                    </span>
                  </div>
                </div>

                {/* Blocks Canvas Stream */}
                <div className="space-y-3">
                  {editingDoc.blocks.length === 0 && (
                    <div className="py-10 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-color)] rounded">
                      این نوشته هنوز بلوکی ندارد. از دکمه‌ی زیر اولین بلوک را اضافه کنید.
                    </div>
                  )}

                  {editingDoc.blocks.map((block, idx) => {
                    const isSelected = block.id === selectedBlockId;
                    return (
                      <div
                        key={block.id}
                        className={`rounded-md p-3 transition-colors border ${
                          isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-main)]/50'
                            : 'border-transparent hover:border-[var(--border-color)]'
                        }`}
                      >
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`انتخاب بلوک ${idx + 1} از نوع ${block.type}`}
                          onClick={() => {
                            setSelectedBlockId(block.id);
                            setSidebarTab('block');
                          }}
                          className="mb-2 rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-main)] hover:border-[var(--border-active)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
                        >
                          انتخاب بلوک #{idx + 1}
                        </button>

                        {/* Gutenberg Block Mini-Toolbar (shown on active block) */}
                        {isSelected && (
                          <div className="mb-2.5 pb-2 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-[var(--text-muted)] tabular-nums">
                                بلوک #{idx + 1}
                              </span>

                              {block.type === 'heading' && (
                                <div className="flex items-center gap-1 pr-2">
                                  {[2, 3, 4].map((lvl) => (
                                    <button
                                      key={lvl}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        updateBlockAt(idx, { ...block, level: lvl as 2 | 3 | 4 });
                                      }}
                                      className={`px-2 py-0.5 rounded font-mono font-bold cursor-pointer ${
                                        block.level === lvl
                                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                          : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                                      }`}
                                    >
                                      H{lvl}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {block.type === 'paragraph' && (
                                <div className="flex items-center gap-1 pr-2">
                                  <button
                                    type="button"
                                    title="متن پررنگ"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      insertInlineHtmlTag(idx, 'strong');
                                    }}
                                    className="p-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] cursor-pointer"
                                  >
                                    <Bold className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title="متن مورب"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      insertInlineHtmlTag(idx, 'em');
                                    }}
                                    className="p-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] cursor-pointer"
                                  >
                                    <Italic className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title="درج لینک"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      insertInlineHtmlTag(idx, 'link');
                                    }}
                                    className="p-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] cursor-pointer"
                                  >
                                    <Link2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}

                              {block.type === 'list' && (
                                <div className="flex items-center gap-1 pr-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateBlockAt(idx, { ...block, ordered: false });
                                    }}
                                    className={`px-2 py-0.5 rounded cursor-pointer ${
                                      !block.ordered
                                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                        : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    نقطه‌ای
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateBlockAt(idx, { ...block, ordered: true });
                                    }}
                                    className={`px-2 py-0.5 rounded cursor-pointer ${
                                      block.ordered
                                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                        : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    شماره‌دار
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveBlock(idx, 'up');
                                }}
                                title="انتقال به بالا"
                                className="p-1 rounded hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === editingDoc.blocks.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveBlock(idx, 'down');
                                }}
                                title="انتقال به پایین"
                                className="p-1 rounded hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeBlockAt(idx);
                                }}
                                title="حذف بلوک"
                                className="p-1 rounded hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Inline Block Body Inputs */}
                        {block.type === 'heading' && (
                          <input
                            type="text"
                            aria-label={`تیتر بلوک ${idx + 1}`}
                            value={block.text}
                            onChange={(e) => updateBlockAt(idx, { ...block, text: e.target.value })}
                            placeholder="تیتر بخش را بنویسید..."
                            className={`w-full bg-transparent font-bold text-[var(--text-main)] focus:outline-none ${
                              block.level === 2 ? 'text-lg' : block.level === 3 ? 'text-base' : 'text-sm'
                            }`}
                          />
                        )}

                        {block.type === 'paragraph' && (
                          <textarea
                            rows={Math.max(2, Math.min(8, Math.ceil(block.html.length / 80)))}
                            aria-label={`متن پاراگراف بلوک ${idx + 1}`}
value={block.html}
                            onChange={(e) => updateBlockAt(idx, { ...block, html: e.target.value })}
                            placeholder="شروع به نوشتن متن کنید..."
                            className="w-full bg-transparent text-xs sm:text-sm text-[var(--text-main)] leading-relaxed focus:outline-none resize-y"
                          />
                        )}

                        {block.type === 'list' && (
                          <div className="space-y-1.5">
                            {block.items.map((item, itemIdx) => (
                              <div key={itemIdx} className="flex items-center gap-2 text-xs">
                                <span className="text-[var(--text-muted)] tabular-nums w-5 text-center">
                                  {block.ordered ? `${itemIdx + 1}.` : '•'}
                                </span>
                                <input
                                  type="text"
                                  aria-label={`آیتم ${itemIdx + 1} از فهرست بلوک ${idx + 1}`}
value={item}
                                  onChange={(e) => {
                                    const nextItems = [...block.items];
                                    nextItems[itemIdx] = e.target.value;
                                    updateBlockAt(idx, { ...block, items: nextItems });
                                  }}
                                  className="flex-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (block.items.length <= 1) return;
                                    updateBlockAt(idx, {
                                      ...block,
                                      items: block.items.filter((_, i) => i !== itemIdx),
                                    });
                                  }}
                                  className="text-rose-600 dark:text-rose-400 px-1.5 py-0.5 text-xs cursor-pointer"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => updateBlockAt(idx, { ...block, items: [...block.items, 'مورد جدید'] })}
                              className="text-[11px] text-[var(--accent-text)] hover:underline pr-7 cursor-pointer"
                            >
                              + افزودن سطر جدید
                            </button>
                          </div>
                        )}

                        {block.type === 'image' && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-3">
                              {block.url && (
                                <img
                                  src={block.url}
                                  alt={block.alt}
                                  referrerPolicy="no-referrer"
                                  className="w-32 h-20 rounded object-cover border border-[var(--border-color)] shrink-0"
                                />
                              )}
                              <div className="flex-1 min-w-[200px] space-y-1.5 text-xs">
                                <div className="font-medium text-[var(--text-main)] truncate">
                                  {block.alt || 'بدون متن جایگزین (Alt)'}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)] font-mono truncate" dir="ltr">
                                  {block.url} ({block.width}×{block.height})
                                </div>
                                <button
                                  type="button"
                                  disabled={uploadLoading}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    triggerUpload(block.id);
                                  }}
                                  className="px-3 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] text-[var(--text-main)] inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Upload className="w-3 h-3" />
                                  <span>{uploadLoading ? 'در حال آپلود...' : 'جایگزینی تصویر (WebP)'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {block.type === 'product_card' && (
                          <div className="flex items-center gap-3 p-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                            {productMap[block.productId] ? (
                              <>
                                <img
                                  src={productMap[block.productId].image}
                                  alt={productMap[block.productId].title}
                                  referrerPolicy="no-referrer"
                                  className="w-12 h-12 rounded object-cover shrink-0"
                                />
                                <div className="min-w-0 text-xs">
                                  <div className="font-bold text-[var(--text-main)] truncate">
                                    {productMap[block.productId].title}
                                  </div>
                                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                                    کارت محصول متصل · قیمت: {productMap[block.productId].retailPrice.toLocaleString('fa-IR')} تومان
                                  </div>
                                </div>
                              </>
                            ) : (
                              <span className="text-xs text-[var(--text-muted)]">محصول انتخاب‌شده در دسترس نیست</span>
                            )}
                          </div>
                        )}

                        {block.type === 'callout' && (
                          <div className="p-3 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] space-y-1.5">
                            <input
                              type="text"
                              aria-label={`عنوان کادر نکته بلوک ${idx + 1}`}
value={block.title || ''}
                              onChange={(e) => updateBlockAt(idx, { ...block, title: e.target.value })}
                              placeholder="عنوان کادر نکته..."
                              className="w-full bg-transparent text-xs font-bold text-[var(--text-main)] focus:outline-none"
                            />
                            <textarea
                              aria-label={`متن کادر نکته یا هشدار بلوک ${idx + 1}`}
                              rows={2}
                              value={block.text}
                              onChange={(e) => updateBlockAt(idx, { ...block, text: e.target.value })}
                              placeholder="متن نکته یا هشدار..."
                              className="w-full bg-transparent text-xs text-[var(--text-secondary)] focus:outline-none resize-y"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Quick Block Bar (like Gutenberg +) */}
                <div className="pt-4 border-t border-[var(--border-color)] flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[11px] text-[var(--text-muted)]">افزودن سریع بلوک:</span>
                  {BLOCK_CATALOG.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => addBlock(item.type)}
                        className="px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
                      >
                        <Icon className="w-3 h-3 text-[var(--accent-text)]" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rank Math SEO Metabox */}
              {(() => {
                const rmBase = scoreRankMathDocument(editingDoc);
                const plainText = derivePlainTextFromBlocks(editingDoc.blocks);
                const wordCount = plainText.split(/\s+/).filter(Boolean).length;
                const kw = focusKeyword.trim().toLowerCase();
                const hasKwInTitle = kw ? seoTitleVal.toLowerCase().includes(kw) : false;
                const hasKwInDesc = kw ? seoDescVal.toLowerCase().includes(kw) : false;
                const hasKwInUrl = kw ? (editingDoc.slug || '').toLowerCase().includes(kw.replace(/\s+/g, '-')) : false;
                const hasKwInBody = kw ? plainText.toLowerCase().includes(kw) : false;
                const hasH2 = editingDoc.blocks.some((b) => b.type === 'heading');
                const kwBonus = kw
                  ? (hasKwInTitle ? 8 : 0) + (hasKwInDesc ? 4 : 0) + (hasKwInBody ? 5 : 0) + (hasKwInUrl ? 3 : 0)
                  : 0;
                const effectiveRmScore = Math.min(100, kw ? Math.round(rmBase.score * 0.8 + kwBonus) : rmBase.score);
                const scoreBadgeCls =
                  effectiveRmScore >= 80
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : effectiveRmScore >= 50
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300';

                const basicChecks = [
                  {
                    ok: Boolean(kw),
                    label: kw ? `کلمه کلیدی کانونی تنظیم شد: «${focusKeyword.trim()}»` : 'کلمه کلیدی کانونی (Focus Keyword) هنوز مشخص نشده است',
                  },
                  {
                    ok: kw ? hasKwInTitle : seoTitleVal.length >= 25 && seoTitleVal.length <= 65,
                    label: kw
                      ? hasKwInTitle
                        ? 'کلمه کلیدی در عنوان سئو وجود دارد'
                        : 'کلمه کلیدی در عنوان سئو (Title) دیده نشد'
                      : `طول عنوان سئو (${seoTitleVal.length} کاراکتر — مطلوب ۲۵ تا ۶۵)`,
                  },
                  {
                    ok: kw ? hasKwInDesc : seoDescVal.length >= 100 && seoDescVal.length <= 165,
                    label: kw
                      ? hasKwInDesc
                        ? 'کلمه کلیدی در توضیحات متا درج شده است'
                        : 'کلمه کلیدی را در توضیحات متا (Meta Description) نیز بیاورید'
                      : `طول توضیحات متا (${seoDescVal.length} کاراکتر — مطلوب ۱۰۰ تا ۱۶۵)`,
                  },
                  {
                    ok: kw ? hasKwInBody : wordCount >= 120,
                    label: kw
                      ? hasKwInBody
                        ? 'کلمه کلیدی در متن اصلی سند تکرار شده است'
                        : 'کلمه کلیدی در پاراگراف‌های متن اصلی یافت نشد'
                      : `تعداد کلمات محتوا: ${wordCount} کلمه (پیشنهاد سئو: حداقل ۱۲۰ کلمه)`,
                  },
                ];

                const additionalChecks = [
                  {
                    ok: Boolean(editingDoc.slug && editingDoc.slug.length >= 3),
                    label: `نشانی پیوند یکتا: ${publicPath}`,
                  },
                  {
                    ok: hasH2,
                    label: hasH2 ? 'دارای تیتر ساختاری (H2/H3) برای خوانایی موتور جستجو' : 'حداقل یک تیتر H2/H3 به متن اضافه کنید',
                  },
                  {
                    ok: Boolean(editingDoc.coverImage),
                    label: editingDoc.coverImage ? 'تصویر شاخص برای نمایش OG و گوگل ثبت شده است' : 'تصویر شاخص هنوز انتخاب نشده است',
                  },
                  {
                    ok: !editingDoc.noindex,
                    label: editingDoc.noindex ? 'وضعیت Robots روی Noindex قرار دارد (در گوگل ایندکس نمی‌شود)' : 'وضعیت Robots روی Index / Follow فعال است',
                  },
                ];

                return (
                  <div className="max-w-[780px] mx-auto rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setSeoOpen((v) => !v)}
                      className="w-full px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 text-xs font-bold text-[var(--text-main)]">
                        <Globe className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                        <span>رنک مث سئو (Rank Math SEO)</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className={`px-2.5 py-0.5 rounded border text-[11px] font-bold font-mono tabular-nums ${scoreBadgeCls}`}>
                          {effectiveRmScore} / ۱۰۰
                        </span>
                        {seoOpen ? (
                          <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                        )}
                      </div>
                    </button>

                    {seoOpen && (
                      <div className="text-xs">
                        {/* Rank Math 4-Tab Bar */}
                        <div className="grid grid-cols-4 border-b border-[var(--border-color)] bg-[var(--bg-main)] font-bold text-[11px]">
                          {[
                            { id: 'general' as const, label: 'عمومی و SERP' },
                            { id: 'advanced' as const, label: 'پیشرفته (Robots)' },
                            { id: 'schema' as const, label: 'اسکیما (Schema)' },
                            { id: 'social' as const, label: 'اجتماعی (OG)' },
                          ].map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setRankMathTab(t.id)}
                              className={`py-2.5 px-2 text-center border-b-2 transition-colors cursor-pointer whitespace-nowrap truncate ${
                                rankMathTab === t.id
                                  ? 'border-[var(--accent-primary)] text-[var(--text-main)] bg-[var(--bg-surface)]'
                                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                              }`}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>

                        <div className="p-5 space-y-4">
                          {rankMathTab === 'general' && (
                            <>
                              {/* Live Google SERP Preview */}
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[var(--text-main)]">پیش‌نمایش در نتایج گوگل (Snippet)</span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setSerpDevice('desktop')}
                                      className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                                        serpDevice === 'desktop'
                                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                          : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                                      }`}
                                    >
                                      <Monitor className="w-3 h-3" />
                                      <span>دسکتاپ</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSerpDevice('mobile')}
                                      className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
                                        serpDevice === 'mobile'
                                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                          : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-muted)]'
                                      }`}
                                    >
                                      <Smartphone className="w-3 h-3" />
                                      <span>موبایل</span>
                                    </button>
                                  </div>
                                </div>

                                <div
                                  className={`p-3.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1 ${
                                    serpDevice === 'mobile' ? 'max-w-sm' : 'w-full'
                                  }`}
                                >
                                  <div className="text-[11px] text-[var(--text-muted)] font-mono truncate" dir="ltr">
                                    gordiyeh.ir{publicPath}
                                  </div>
                                  <div className="text-sm font-bold text-sky-700 dark:text-sky-400 truncate">
                                    {seoTitleVal || 'عنوان صفحه در نتایج گوگل'}
                                  </div>
                                  <div className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                                    {seoDescVal || 'توضیحات متا برای راهنمایی کاربر قبل از کلیک روی لینک در نتایج جستجو اینجا نمایش داده می‌شود.'}
                                  </div>
                                </div>
                              </div>

                              {/* Focus Keyword */}
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="font-bold text-[var(--text-main)]">کلمه کلیدی کانونی (Focus Keyword)</label>
                                  <span className="text-[11px] text-[var(--text-muted)]">بررسی زنده چگالی و حضور در تیتر/متا</span>
                                </div>
                                <input
                                  type="text"
                                  aria-label={"کلمه کلیدی کانونی سند"}
                                  value={focusKeyword}
                                  onChange={(e) => setFocusKeyword(e.target.value)}
                                  placeholder="مثلاً: راهنمای خرید پروژکتور خانگی"
                                  className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                                />
                              </div>

                              {/* Title & Meta Description */}
                              <div className="grid grid-cols-1 gap-3.5">
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="font-medium text-[var(--text-muted)]">عنوان سئو (Title Tag)</label>
                                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                                      {seoTitleVal.length}/60
                                    </span>
                                  </div>
                                  <input
                                    type="text"
                                    aria-label={"عنوان سئوی سند"}
                                    value={editingDoc.seoTitle || ''}
                                    onChange={(e) => onChangeDocument({ ...editingDoc, seoTitle: e.target.value })}
                                    placeholder={editingDoc.title}
                                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                                  />
                                  <div className="mt-1 h-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${
                                        seoTitleVal.length > 60
                                          ? 'bg-rose-500'
                                          : seoTitleVal.length >= 25
                                          ? 'bg-emerald-500'
                                          : 'bg-amber-500'
                                      }`}
                                      style={{ width: `${Math.min(100, Math.round((seoTitleVal.length / 60) * 100))}%` }}
                                    />
                                  </div>
                                </div>

                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="font-medium text-[var(--text-muted)]">توضیحات متا (Meta Description)</label>
                                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                                      {seoDescVal.length}/160
                                    </span>
                                  </div>
                                  <textarea
                                    rows={2}
                                    aria-label={"توضیحات متای سند"}
                                    value={editingDoc.seoDescription || ''}
                                    onChange={(e) => onChangeDocument({ ...editingDoc, seoDescription: e.target.value })}
                                    placeholder="خلاصه روشن ۱۲۰ تا ۱۵۵ کاراکتری برای موتورهای جستجو..."
                                    className="w-full px-3 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                                  />
                                  <div className="mt-1 h-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${
                                        seoDescVal.length > 160
                                          ? 'bg-rose-500'
                                          : seoDescVal.length >= 110
                                          ? 'bg-emerald-500'
                                          : 'bg-amber-500'
                                      }`}
                                      style={{ width: `${Math.min(100, Math.round((seoDescVal.length / 160) * 100))}%` }}
                                    />
                                  </div>
                                </div>
                              </div>

                              {/* Rank Math Categorized Checklists */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-color)]">
                                <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                                  <div className="font-bold text-[var(--text-main)] text-[11px]">سئو پایه (Basic SEO)</div>
                                  <ul className="space-y-1.5">
                                    {basicChecks.map((c, idx) => (
                                      <li key={idx} className="flex items-start gap-1.5 text-[11px] leading-relaxed">
                                        {c.ok ? (
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                        ) : (
                                          <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                                        )}
                                        <span className={c.ok ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'}>
                                          {c.label}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>

                                <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                                  <div className="font-bold text-[var(--text-main)] text-[11px]">سئو تکمیلی و خوانایی</div>
                                  <ul className="space-y-1.5">
                                    {additionalChecks.map((c, idx) => (
                                      <li key={idx} className="flex items-start gap-1.5 text-[11px] leading-relaxed">
                                        {c.ok ? (
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                        ) : (
                                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                                        )}
                                        <span className={c.ok ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'}>
                                          {c.label}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            </>
                          )}

                          {rankMathTab === 'advanced' && (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                                  <span className="font-bold text-[var(--text-main)] block">دستورات خزنده‌های گوگل (Robots Meta)</span>
                                  <div className="flex flex-wrap gap-3 text-[11px]">
                                    <label className="flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="radio"
                                        name="rm-index"
                                        checked={!editingDoc.noindex}
                                        onChange={() => {
                                          setRobotsIndex('index');
                                          onChangeDocument({ ...editingDoc, noindex: false });
                                        }}
                                      />
                                      <span>Index (ثبت در گوگل)</span>
                                    </label>
                                    <label className="flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="radio"
                                        name="rm-index"
                                        checked={editingDoc.noindex}
                                        onChange={() => {
                                          setRobotsIndex('noindex');
                                          onChangeDocument({ ...editingDoc, noindex: true });
                                        }}
                                      />
                                      <span>Noindex (مخفی از گوگل)</span>
                                    </label>
                                  </div>
                                  <div className="flex flex-wrap gap-3 text-[11px] pt-1 border-t border-[var(--border-color)]">
                                    <label className="flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={robotsFollow === 'nofollow'}
                                        onChange={(e) => setRobotsFollow(e.target.checked ? 'nofollow' : 'follow')}
                                      />
                                      <span>Nofollow (عدم انتقال اعتبار لینک)</span>
                                    </label>
                                    <label className="flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={!robotsArchive}
                                        onChange={(e) => setRobotsArchive(!e.target.checked)}
                                      />
                                      <span>Noarchive (عدم نمایش کش گوگل)</span>
                                    </label>
                                  </div>
                                </div>

                                <div className="p-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                                  <label className="block font-bold text-[var(--text-main)]">
                                    آدرس کنونیکال (Canonical URL)
                                  </label>
                                  <input
                                    type="text"
                                    dir="ltr"
                                    aria-label={"نشانی canonical سند"}
                                    value={editingDoc.canonicalUrl || ''}
                                    onChange={(e) => onChangeDocument({ ...editingDoc, canonicalUrl: e.target.value })}
                                    placeholder={`https://gordiyeh.ir${publicPath}`}
                                    className="w-full px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono"
                                  />
                                  <p className="text-[11px] text-[var(--text-muted)]">
                                    مقدار متای فعال فعلی:{' '}
                                    <span className="font-mono text-[var(--text-main)]" dir="ltr">
                                      {editingDoc.noindex ? 'noindex' : robotsIndex}, {robotsFollow}{robotsArchive ? '' : ', noarchive'}
                                    </span>
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}

                          {rankMathTab === 'schema' && (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="font-bold text-[var(--text-main)]">نوع اسکیمای ساختاریافته (Rich Snippet Schema):</label>
                                <select
                                  aria-label={"نوع اسکیمای ساختاریافته سند"}
                                  value={schemaType}
                                  onChange={(e) => setSchemaType(e.target.value as any)}
                                  className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                                >
                                  <option value="Article">مقاله استاندارد (Article)</option>
                                  <option value="BlogPosting">پست وبلاگ (BlogPosting)</option>
                                  <option value="FAQPage">پرسش و پاسخ متداول (FAQPage)</option>
                                  <option value="HowTo">راهنمای گام‌به‌گام (HowTo)</option>
                                </select>
                              </div>
                              <pre
                                dir="ltr"
                                className="p-3 rounded bg-[#182B22] text-[#E6ECE8] font-mono text-[11px] overflow-x-auto leading-relaxed"
                              >
{JSON.stringify(
  {
    '@context': 'https://schema.org',
    '@type': schemaType,
    headline: seoTitleVal || editingDoc.title,
    description: seoDescVal,
    url: editingDoc.canonicalUrl || `https://gordiyeh.ir${publicPath}`,
    inLanguage: 'fa-IR',
    publisher: { '@type': 'Organization', name: 'Gordiyeh' },
  },
  null,
  2
)}
                              </pre>
                            </div>
                          )}

                          {rankMathTab === 'social' && (
                            <div className="space-y-3">
                              <div className="p-3.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1.5">
                                <div className="text-[10px] font-mono text-[var(--text-muted)]" dir="ltr">
                                  OPEN GRAPH / TELEGRAM / X CARD PREVIEW
                                </div>
                                <div className="font-bold text-sm text-[var(--text-main)]">
                                  {ogTitle.trim() || seoTitleVal || editingDoc.title}
                                </div>
                                <div className="text-xs text-[var(--text-secondary)]">
                                  {ogDescription.trim() || seoDescVal || 'خلاصه اشتراک‌گذاری در شبکه‌های اجتماعی'}
                                </div>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block font-medium text-[var(--text-muted)] mb-1">عنوان اشتراک‌گذاری (OG Title)</label>
                                  <input
                                    type="text"
                                    aria-label={"عنوان کارت اشتراک‌گذاری شبکه‌های اجتماعی"}
                                    value={ogTitle}
                                    onChange={(e) => setOgTitle(e.target.value)}
                                    placeholder={seoTitleVal || editingDoc.title}
                                    className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                                  />
                                </div>
                                <div>
                                  <label className="block font-medium text-[var(--text-muted)] mb-1">توضیح کارت شبکه اجتماعی</label>
                                  <input
                                    type="text"
                                    aria-label={"توضیح کارت اشتراک‌گذاری شبکه‌های اجتماعی"}
                                    value={ogDescription}
                                    onChange={(e) => setOgDescription(e.target.value)}
                                    placeholder={seoDescVal}
                                    className="w-full px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}
        </div>

        {/* 3. LEFT GUTENBERG INSPECTOR SIDEBAR (Document | Block) */}
        {showSidebar && (
          <aside className="lg:w-[310px] shrink-0 bg-[var(--bg-surface)] border-t lg:border-t-0 lg:border-r border-[var(--border-color)] flex flex-col">
            {/* Inspector Tabs */}
            <div className="grid grid-cols-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setSidebarTab('document')}
                className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                  sidebarTab === 'document'
                    ? 'border-[var(--accent-primary)] text-[var(--text-main)] bg-[var(--bg-surface)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {editingDoc.kind === 'article' ? 'نوشته' : 'برگه'}
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('block')}
                className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                  sidebarTab === 'block'
                    ? 'border-[var(--accent-primary)] text-[var(--text-main)] bg-[var(--bg-surface)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                بلوک
              </button>
            </div>

            {/* Inspector Body */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-color)] text-xs">
              {sidebarTab === 'document' ? (
                <>
                  {/* Accordion 1: Status & Visibility */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion(openAccordion === 'status' ? 'slug' : 'status')}
                      className="w-full px-4 py-3 flex items-center justify-between font-bold text-[var(--text-main)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span>خلاصه و وضعیت انتشار</span>
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                    </button>
                    {openAccordion === 'status' && (
                      <div className="px-4 pb-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">وضعیت</span>
                          <select
                            aria-label={"وضعیت انتشار سند"}
value={editingDoc.status}
                            onChange={(e) =>
                              onChangeDocument({ ...editingDoc, status: e.target.value as DocumentStatus })
                            }
                            className="px-2.5 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-main)]"
                          >
                            <option value="DRAFT">پیش‌نویس</option>
                            <option value="PUBLISHED">منتشرشده</option>
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">نوع سند</span>
                          <select
                            aria-label={"نوع سند: نوشته یا برگه"}
value={editingDoc.kind}
                            onChange={(e) =>
                              onChangeDocument({ ...editingDoc, kind: e.target.value as DocumentKind })
                            }
                            className="px-2.5 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-main)]"
                          >
                            <option value="article">نوشته وبلاگ</option>
                            <option value="page">برگه ثابت</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[var(--text-muted)] mb-1">نویسنده</label>
                          <input
                            type="text"
                            aria-label={"نام نویسنده سند"}
value={editingDoc.author}
                            onChange={(e) => onChangeDocument({ ...editingDoc, author: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Accordion 2: Permalink / Slug */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion('slug')}
                      className="w-full px-4 py-3 flex items-center justify-between font-bold text-[var(--text-main)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span>پیوند یکتا (Slug)</span>
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                    </button>
                    {openAccordion === 'slug' && (
                      <div className="px-4 pb-4 space-y-2">
                        <label className="block text-[11px] text-[var(--text-muted)]">
                          بخش انگلیسی نشانی (فقط حروف کوچک و خط تیره)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          aria-label={"بخش انگلیسی نشانی سند (Slug)"}
                          value={editingDoc.slug}
                          onChange={(e) =>
                            onChangeDocument({
                              ...editingDoc,
                              slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)]"
                        />
                        <div className="text-[11px] font-mono text-[var(--accent-text)] truncate" dir="ltr">
                          {publicPath}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Accordion 3: Featured Image + Fixed Branded Cover Frame */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion(openAccordion === 'featured' ? 'status' : 'featured')}
                      className="w-full px-4 py-3 flex items-center justify-between font-bold text-[var(--text-main)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span>تصویر شاخص و قالب ثابت کاور</span>
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                    </button>
                    {openAccordion === 'featured' && (
                      <div className="px-4 pb-4 space-y-3">
                        {editingDoc.coverImage && (
                          <GordiyehCoverFrame
                            imageUrl={editingDoc.coverImage}
                            alt={editingDoc.title}
                            category={editingDoc.kind === 'article' ? 'راهنمای خرید' : 'گُردیه'}
                            title={editingDoc.title}
                            enabled={editingDoc.coverFrameEnabled ?? true}
                            variant={editingDoc.coverFrameVariant || 'editorial'}
                            themePreset={editingDoc.coverThemePreset || 'emerald-studio'}
                            compact
                            aspectClassName="aspect-video"
                          />
                        )}
                        <input
                          type="text"
                          dir="ltr"
                          aria-label={"نشانی تصویر شاخص سند"}
value={editingDoc.coverImage || ''}
                          onChange={(e) => onChangeDocument({ ...editingDoc, coverImage: e.target.value })}
                          placeholder="https://... یا /uploads/..."
                          className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setMediaPickerTarget('featured')}
                            className="py-1.5 px-2.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Library className="w-3.5 h-3.5" />
                            <span>کتابخانه رسانه</span>
                          </button>
                          <button
                            type="button"
                            disabled={uploadLoading}
                            onClick={() => triggerUpload('featured')}
                            className="py-1.5 px-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-medium text-[var(--text-main)] flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{uploadLoading ? 'در حال آپلود...' : 'آپلود مستقیم'}</span>
                          </button>
                        </div>

                        <div className="pt-2 border-t border-[var(--border-color)] space-y-2">
                          <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--text-main)] cursor-pointer">
                            <span>قالب ثابت برند گُردیه روی کاور</span>
                            <input
                              type="checkbox"
                              checked={editingDoc.coverFrameEnabled ?? true}
                              onChange={(e) =>
                                onChangeDocument({ ...editingDoc, coverFrameEnabled: e.target.checked })
                              }
                            />
                          </label>

                          {(editingDoc.coverFrameEnabled ?? true) && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-2 gap-1">
                                {COVER_FRAME_STYLES.map((v) => (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() =>
                                      onChangeDocument({ ...editingDoc, coverFrameVariant: v.id })
                                    }
                                    className={`py-1 px-1.5 rounded text-[11px] font-semibold cursor-pointer ${
                                      (editingDoc.coverFrameVariant || 'editorial') === v.id
                                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                        : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                    }`}
                                  >
                                    {v.name}
                                  </button>
                                ))}
                              </div>
                              <div>
                                <span className="block text-[10px] text-[var(--text-muted)] mb-1">
                                  المان تزئینی تم روی کاور:
                                </span>
                                <div className="grid grid-cols-2 gap-1">
                                  {COVER_THEME_PRESETS.map((tp) => (
                                    <button
                                      key={tp.id}
                                      type="button"
                                      onClick={() =>
                                        onChangeDocument({ ...editingDoc, coverThemePreset: tp.id })
                                      }
                                      className={`py-1 px-1.5 rounded text-[10px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                                        (editingDoc.coverThemePreset || 'emerald-studio') === tp.id
                                          ? 'bg-[var(--accent-soft)] border border-[var(--accent-primary)] text-[var(--accent-text)] font-bold'
                                          : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                      }`}
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: tp.swatchAccent }}
                                      />
                                      <span className="truncate">{tp.name}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => setShowCoverStudioModal(true)}
                            className="w-full py-1.5 px-3 rounded bg-[var(--accent-soft)] border border-[var(--border-active)]/40 text-[11px] font-bold text-[var(--accent-text)] flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>استودیوی طراحی کاور و پردازش گروهی</span>
                          </button>

                          {editingDoc.coverImage && (
                            <button
                              type="button"
                              disabled={exportingCover}
                              onClick={handleExportCoverPng}
                              className="w-full py-1.5 px-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[11px] font-semibold text-[var(--text-main)] flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                              <span>{exportingCover ? 'در حال رندر PNG...' : 'دانلود کاور قاب‌شده (PNG)'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Accordion 3.5: Article Podcast Studio + Voice Customization */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion(openAccordion === 'podcast' ? 'status' : 'podcast')}
                      className="w-full px-4 py-3 flex items-center justify-between font-bold text-[var(--text-main)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>استودیوی پادکست مقاله</span>
                      </span>
                      {editingDoc.podcastAudioUrl && (
                        <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </button>
                    {openAccordion === 'podcast' && (
                      <div className="px-4 pb-4 space-y-3">
                        {/* Mode Toggle */}
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { id: 'single' as const, label: 'تک‌گوینده' },
                            { id: 'dual' as const, label: 'گفتگوی دو‌نفره' },
                          ].map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => updatePodcastConfig({ speakerMode: m.id })}
                              className={`py-1.5 px-2 rounded text-[11px] font-bold cursor-pointer ${
                                currentPodcastConfig.speakerMode === m.id
                                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                  : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>

                        {/* Synthetic Sound Profile Presets */}
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            پروفایل صدای ترکیبی
                          </label>
                          <div className="flex flex-wrap gap-1">
                            {SYNTHETIC_SOUND_PROFILES.map((pr) => (
                              <button
                                key={pr.id}
                                type="button"
                                onClick={() =>
                                  updatePodcastConfig({
                                    syntheticSoundProfile: pr.id,
                                    voiceName: pr.defaultVoice,
                                    secondaryVoiceName: pr.secondaryVoice,
                                    stylePrompt: pr.stylePrompt,
                                    secondStylePrompt: pr.secondStylePrompt,
                                  })
                                }
                                className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                                  (currentPodcastConfig.syntheticSoundProfile || 'editorial') === pr.id
                                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                    : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                }`}
                              >
                                {pr.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Voice Persona Selection */}
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              {currentPodcastConfig.speakerMode === 'dual' ? 'صدای گوینده اول (مهرسا)' : 'انتخاب صدای گوینده'}
                            </label>
                            <select
                              aria-label={currentPodcastConfig.speakerMode === 'dual' ? "صدای گوینده اول (مهرسا)" : "انتخاب صدای گوینده"}
                              value={currentPodcastConfig.voiceName}
                              onChange={(e) => updatePodcastConfig({ voiceName: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                            >
                              <option value="Kore">Kore — گرم، متین و تحریریه</option>
                              <option value="Zephyr">Zephyr — روشن، روان و ملایم</option>
                              <option value="Puck">Puck — صمیمی و پرانرژی</option>
                              <option value="Charon">Charon — عمیق و مستند</option>
                              <option value="Fenrir">Fenrir — جدی و خبری</option>
                            </select>
                          </div>

                          {currentPodcastConfig.speakerMode === 'dual' && (
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                صدای گوینده دوم (کیان)
                              </label>
                              <select
                                aria-label={"صدای گوینده دوم پادکست (کیان)"}
                                value={currentPodcastConfig.secondaryVoiceName || 'Puck'}
                                onChange={(e) => updatePodcastConfig({ secondaryVoiceName: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                              >
                                <option value="Puck">Puck — صمیمی و پرانرژی</option>
                                <option value="Charon">Charon — عمیق و مستند</option>
                                <option value="Fenrir">Fenrir — جدی و تحلیلگر</option>
                                <option value="Kore">Kore — گرم و متین</option>
                                <option value="Zephyr">Zephyr — روشن و روان</option>
                              </select>
                            </div>
                          )}
                        </div>

                        {/* Pace & Style Presets */}
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">لحن و بیان صدا</label>
                          <div className="flex flex-wrap gap-1 mb-1.5">
                            {[
                              { label: 'تحریریه شفاف', style: 'لحن حرفه‌ای مجله تخصصی تکنولوژی، شفاف و صادقانه' },
                              { label: 'دوستانه', style: 'لحن گرم، صمیمی و رادیویی' },
                              { label: 'مستند فنی', style: 'لحن آرام، مستند و تحلیلی' },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => updatePodcastConfig({ stylePrompt: preset.style })}
                                className="px-2 py-0.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[10px] text-[var(--text-main)] cursor-pointer"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            aria-label={"توضیح لحن دلخواه گوینده پادکست"}
value={currentPodcastConfig.stylePrompt}
                            onChange={(e) => updatePodcastConfig({ stylePrompt: e.target.value })}
                            placeholder="توضیح لحن دلخواه گوینده..."
                            className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-main)]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">سرعت بیان و فضای پس‌زمینه</label>
                          <div className="grid grid-cols-3 gap-1 mb-2">
                            {[
                              { id: 'slow' as const, label: 'شمرده' },
                              { id: 'normal' as const, label: 'طبیعی' },
                              { id: 'fast' as const, label: 'تند' },
                            ].map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => updatePodcastConfig({ pace: p.id })}
                                className={`py-1 rounded text-[11px] cursor-pointer ${
                                  (currentPodcastConfig.pace || 'normal') === p.id
                                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                    : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                }`}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>

                          <select
                            aria-label={"فضای موسیقی پس‌زمینه پادکست"}
value={currentPodcastConfig.backgroundSpace || 'warm-lounge'}
                            onChange={(e) =>
                              updatePodcastConfig({
                                backgroundSpace: e.target.value as PodcastBackgroundSpace,
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-main)] mb-1.5"
                          >
                            {BACKGROUND_SPACES.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => setShowAudioStudioModal(true)}
                            className="w-full py-1.5 px-2.5 rounded bg-[var(--accent-soft)] border border-[var(--border-active)]/40 text-[11px] font-bold text-[var(--accent-text)] flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Headphones className="w-3.5 h-3.5" />
                            <span>باز کردن استودیوی پیشرفته صدا و فضای پس‌زمینه</span>
                          </button>
                        </div>

                        {/* Auto-Draft Script + Script Textarea */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-bold text-[var(--text-main)]">متن پادکست</label>
                            <button
                              type="button"
                              disabled={podcastScriptLoading}
                              onClick={handleGeneratePodcastScript}
                              className="px-2 py-1 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {podcastScriptLoading ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              <span>تنظیم خودکار از مقاله</span>
                            </button>
                          </div>
                          <textarea
                            rows={5}
                            aria-label={"متن گفتار پادکست مقاله"}
value={currentPodcastConfig.script}
                            onChange={(e) => updatePodcastConfig({ script: e.target.value })}
                            placeholder={
                              currentPodcastConfig.speakerMode === 'dual'
                                ? 'مهرسا: سلام به همه...\nکیان: سلام، امروز درباره...'
                                : 'متن پادکست مقاله را اینجا بنویسید یا دکمه تنظیم خودکار را بزنید...'
                            }
                            className="w-full px-2.5 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] leading-relaxed text-[var(--text-main)]"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={podcastAudioLoading}
                          onClick={handleGeneratePodcastAudio}
                          className="w-full py-2 px-3 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {podcastAudioLoading ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mic className="w-3.5 h-3.5" />
                          )}
                          <span>{podcastAudioLoading ? 'در حال ساخت صدای پادکست...' : 'تولید فایل صوتی پادکست'}</span>
                        </button>

                        {editingDoc.podcastAudioUrl && (
                          <div className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                پادکست آماده پخش
                              </span>
                              <button
                                type="button"
                                onClick={() => onChangeDocument({ ...editingDoc, podcastAudioUrl: '' })}
                                className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                              >
                                حذف صدا
                              </button>
                            </div>
                            <audio controls src={editingDoc.podcastAudioUrl} className="w-full h-8" />
                          </div>
                        )}

                        {editingDoc.id && !editingDoc.id.startsWith('new_') && (
                          <button
                            type="button"
                            onClick={() => {
                              fetch(`/api/v1/podcast/admin/episodes/from-article/${encodeURIComponent(editingDoc.id)}`, {
                                method: 'POST',
                                credentials: 'include',
                              })
                                .then(() => {
                                  window.location.href = '/admin?tab=podcast_hub';
                                })
                                .catch(() => {
                                  window.location.href = '/admin?tab=podcast_hub';
                                });
                            }}
                            className="w-full py-1.5 px-3 rounded border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--border-active)] text-[11px] font-bold text-[var(--accent-text)] cursor-pointer transition-colors"
                          >
                            مدیریت کامل در استودیو پادکست و رسانه ←
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Accordion 4: Revisions History */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion('revisions')}
                      className="w-full px-4 py-3 flex items-center justify-between font-bold text-[var(--text-main)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>بازبینی‌ها و تاریخچه نسخه</span>
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">v{editingDoc.version}</span>
                    </button>
                    {openAccordion === 'revisions' && (
                      <div className="px-4 pb-4 space-y-2">
                        {editingDoc.version <= 0 ? (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            پس از اولین ذخیره، نسخه‌های قبلی در اینجا ثبت می‌شوند.
                          </div>
                        ) : revisionsLoading ? (
                          <div className="text-[11px] text-[var(--text-muted)]">در حال دریافت تاریخچه...</div>
                        ) : revisions.length === 0 ? (
                          <div className="text-[11px] text-[var(--text-muted)]">نسخه قبلی ذخیره نشده است.</div>
                        ) : (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto">
                            {revisions.map((rev) => (
                              <div
                                key={rev.id}
                                className="p-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] flex items-center justify-between gap-2 text-[11px]"
                              >
                                <div className="tabular-nums">
                                  <div className="font-bold text-[var(--text-main)]">نسخه {rev.version}</div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    {rev.savedBy} · {rev.savedAt.slice(0, 10)}
                                  </div>
                                </div>
                                {rev.version !== editingDoc.version && (
                                  <button
                                    type="button"
                                    disabled={rollingBackVersion === rev.version}
                                    onClick={() => void handleRollback(rev.version)}
                                    className="px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>بازگردانی</span>
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Accordion 5: Writing Quality / Lint Summary */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion('lint')}
                      className="w-full px-4 py-3 flex items-center justify-between font-bold text-[var(--text-main)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>کیفیت و لحن گُردیه</span>
                      </span>
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">{validator.score}%</span>
                    </button>
                    {openAccordion === 'lint' && (
                      <div className="px-4 pb-4 space-y-2.5 text-[11px]">
                        <div className="flex items-center justify-between tabular-nums">
                          <span className={validator.errors.length > 0 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-bold'}>
                            {validator.errors.length} خطا
                          </span>
                          <span className={validator.warnings.length > 0 ? 'text-amber-700 dark:text-amber-400 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-bold'}>
                            {validator.warnings.length} هشدار
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenGuidelines}
                          className="w-full py-1.5 px-3 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] cursor-pointer"
                        >
                          گزارش کامل پایشگر و الگوها
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* Block Inspector Panel */
                <div className="p-4 space-y-4">
                  {!selectedBlock ? (
                    <div className="py-6 text-center text-[var(--text-muted)]">
                      روی یکی از بلوک‌های نوشته کلیک کنید تا تنظیماتش نمایش داده شود.
                    </div>
                  ) : (
                    <>
                      <div className="pb-2 border-b border-[var(--border-color)] flex items-center justify-between">
                        <span className="font-bold text-[var(--text-main)]">
                          تنظیمات بلوک #{selectedBlockIndex + 1}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">{selectedBlock.type}</span>
                      </div>

                      {selectedBlock.type === 'heading' && (
                        <div className="space-y-2">
                          <label className="block font-medium text-[var(--text-muted)]">سطح تیتر HTML</label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {[2, 3, 4].map((lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() =>
                                  updateBlockAt(selectedBlockIndex, { ...selectedBlock, level: lvl as 2 | 3 | 4 })
                                }
                                className={`py-1.5 rounded font-mono font-bold cursor-pointer ${
                                  selectedBlock.level === lvl
                                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                                    : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                }`}
                              >
                                H{lvl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedBlock.type === 'paragraph' && (
                        <div className="space-y-3">
                          <div>
                            <label className="block font-medium text-[var(--text-muted)] mb-1.5">رنگ متن</label>
                            <div className="grid grid-cols-2 gap-1.5">
                              {[
                                { token: 'default', label: 'پیش‌فرض' },
                                { token: 'accent', label: 'تاکید برند' },
                                { token: 'secondary', label: 'ثانویه' },
                                { token: 'muted', label: 'کم‌رنگ' },
                                { token: 'warning', label: 'هشدار' },
                              ].map((c) => (
                                <button
                                  key={c.token}
                                  type="button"
                                  onClick={() =>
                                    updateBlockAt(selectedBlockIndex, {
                                      ...selectedBlock,
                                      colorToken: c.token as TextColorToken,
                                    })
                                  }
                                  className={`py-1.5 px-2 rounded text-[11px] cursor-pointer ${
                                    (selectedBlock.colorToken || 'default') === c.token
                                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                      : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                  }`}
                                >
                                  {c.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                            تگ‌های امن مجاز در متن پاراگراف: &lt;strong&gt;، &lt;em&gt;، &lt;a href="..."&gt;، &lt;br&gt;
                          </div>
                        </div>
                      )}

                      {selectedBlock.type === 'list' && (
                        <div className="space-y-2">
                          <label className="block font-medium text-[var(--text-muted)]">نوع فهرست</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateBlockAt(selectedBlockIndex, { ...selectedBlock, ordered: false })}
                              className={`py-1.5 rounded cursor-pointer ${
                                !selectedBlock.ordered
                                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                  : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                              }`}
                            >
                              نقطه‌ای (UL)
                            </button>
                            <button
                              type="button"
                              onClick={() => updateBlockAt(selectedBlockIndex, { ...selectedBlock, ordered: true })}
                              className={`py-1.5 rounded cursor-pointer ${
                                selectedBlock.ordered
                                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                  : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                              }`}
                            >
                              شماره‌دار (OL)
                            </button>
                          </div>
                        </div>
                      )}

                      {selectedBlock.type === 'image' && (
                        <div className="space-y-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-medium text-[var(--text-muted)]">نشانی تصویر</label>
                              <button
                                type="button"
                                onClick={() => setMediaPickerTarget(selectedBlock.id)}
                                className="text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                              >
                                انتخاب از گالری رسانه
                              </button>
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              aria-label={"نشانی فایل تصویری بلوک انتخاب‌شده"}
value={selectedBlock.url}
                              onChange={(e) =>
                                updateBlockAt(selectedBlockIndex, { ...selectedBlock, url: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-[var(--text-muted)] mb-1">متن جایگزین (Alt سئو) *</label>
                            <input
                              type="text"
                              aria-label={"متن جایگزین تصویر بلوک"}
                              value={selectedBlock.alt}
                              onChange={(e) =>
                                updateBlockAt(selectedBlockIndex, { ...selectedBlock, alt: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-[var(--text-muted)] mb-1">توضیح زیر تصویر (Caption)</label>
                            <input
                              type="text"
                              aria-label={"توضیح زیر تصویر بلوک"}
                              value={selectedBlock.caption || ''}
                              onChange={(e) =>
                                updateBlockAt(selectedBlockIndex, { ...selectedBlock, caption: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">عرض (px)</label>
                              <input
                                type="number"
                                aria-label={"عرض تصویر بلوک بر حسب پیکسل"}
                                value={selectedBlock.width}
                                onChange={(e) =>
                                  updateBlockAt(selectedBlockIndex, {
                                    ...selectedBlock,
                                    width: parseInt(e.target.value, 10) || 800,
                                  })
                                }
                                className="w-full px-2 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">ارتفاع (px)</label>
                              <input
                                type="number"
                                aria-label={"ارتفاع تصویر بلوک بر حسب پیکسل"}
                                value={selectedBlock.height}
                                onChange={(e) =>
                                  updateBlockAt(selectedBlockIndex, {
                                    ...selectedBlock,
                                    height: parseInt(e.target.value, 10) || 500,
                                  })
                                }
                                className="w-full px-2 py-1 rounded bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)]"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {selectedBlock.type === 'product_card' && (
                        <div className="space-y-2">
                          <label className="block font-medium text-[var(--text-muted)]">انتخاب محصول متصل</label>
                          <select
                            aria-label={"محصول متصل به بلوک محصول"}
                            value={selectedBlock.productId}
                            onChange={(e) =>
                              updateBlockAt(selectedBlockIndex, { ...selectedBlock, productId: e.target.value })
                            }
                            className="w-full px-2.5 py-2 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title} ({p.sku})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {selectedBlock.type === 'callout' && (
                        <div className="space-y-2">
                          <label className="block font-medium text-[var(--text-muted)]">نوع کادر</label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {[
                              { id: 'info', label: 'اطلاع' },
                              { id: 'warning', label: 'هشدار' },
                              { id: 'tip', label: 'نکته' },
                            ].map((it) => (
                              <button
                                key={it.id}
                                type="button"
                                onClick={() =>
                                  updateBlockAt(selectedBlockIndex, {
                                    ...selectedBlock,
                                    intent: it.id as 'info' | 'warning' | 'tip',
                                  })
                                }
                                className={`py-1.5 rounded text-xs cursor-pointer ${
                                  selectedBlock.intent === it.id
                                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                    : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)]'
                                }`}
                              >
                                {it.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* WordPress Media Library Picker Modal */}
      {mediaPickerTarget && (
        <MediaPickerModal
          isOpen={Boolean(mediaPickerTarget)}
          onClose={() => setMediaPickerTarget(null)}
          mode="single"
          mediaFilter="image"
          initialSelected={
            mediaPickerTarget === 'featured' && editingDoc.coverImage
              ? [editingDoc.coverImage]
              : []
          }
          onSelect={(urls) => {
            const url = urls[0];
            if (!url) return;
            if (mediaPickerTarget === 'featured') {
              onChangeDocument({ ...editingDoc, coverImage: url });
            } else {
              const idx = editingDoc.blocks.findIndex((b) => b.id === mediaPickerTarget);
              if (idx !== -1 && editingDoc.blocks[idx].type === 'image') {
                const blk = editingDoc.blocks[idx] as Extract<ContentBlock, { type: 'image' }>;
                updateBlockAt(idx, { ...blk, url });
              }
            }
          }}
        />
      )}

      {/* Cover Design Generator & Batch Processing Modal */}
      <CoverDesignGeneratorModal
        isOpen={showCoverStudioModal}
        onClose={() => setShowCoverStudioModal(false)}
        documents={
          allDocuments && allDocuments.some((d) => d.id === editingDoc.id)
            ? allDocuments.map((d) => (d.id === editingDoc.id ? editingDoc : d))
            : [editingDoc, ...(allDocuments || [])]
        }
        products={products}
        initialDocumentId={editingDoc.id}
        onDocumentUpdated={(updated) => {
          if (updated.id === editingDoc.id) {
            onChangeDocument(updated);
          }
          onRefreshDocuments?.();
        }}
        onBatchComplete={() => onRefreshDocuments?.()}
        onNotify={onNotify}
      />

      {/* AI Article-to-Audio Customization Studio Modal */}
      <ArticleAudioStudioModal
        isOpen={showAudioStudioModal}
        onClose={() => setShowAudioStudioModal(false)}
        document={editingDoc}
        onApplyAudioToDocument={(patch) =>
          onChangeDocument({
            ...editingDoc,
            podcastAudioUrl: patch.podcastAudioUrl,
            podcastConfig: patch.podcastConfig,
          })
        }
        onNotify={onNotify}
      />
    </div>
  );
};
