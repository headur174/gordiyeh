import React, { useState, useMemo, useEffect } from 'react';
import {
  Layers,
  Image as ImageIcon,
  Download,
  Save,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  CheckSquare,
  Square,
  Globe,
  Plus,
  Type,
  Stamp,
  Frame,
  Palette,
  Wand2,
  Package,
  FileText,
} from 'lucide-react';
import type {
  UnifiedDocument,
  CoverFrameVariant,
  CoverThemePreset,
  ContentBlock,
} from '../../../types/cms';
import type { CanonicalProduct } from '../../../types';
import {
  GordiyehCoverFrame,
  COVER_FRAME_STYLES,
  COVER_THEME_PRESETS,
  renderCoverDesignToBlob,
} from '../../cms/GordiyehCoverFrame';

type QueueItemKind = 'document' | 'inline_image' | 'product' | 'custom_url';
type QueueFilterTab = 'all' | QueueItemKind;

interface BatchCoverItem {
  id: string;
  kind: QueueItemKind;
  title: string;
  category: string;
  imageUrl: string;
  document?: UnifiedDocument;
  parentDoc?: UnifiedDocument;
  blockId?: string;
  product?: CanonicalProduct;
  isExternal: boolean;
}

interface BatchProcessStatus {
  status: 'idle' | 'processing' | 'done' | 'error';
  message?: string;
  outputUrl?: string;
}

export interface CoverDesignStudioProps {
  documents: UnifiedDocument[];
  products?: CanonicalProduct[];
  initialDocumentId?: string;
  embedded?: boolean;
  onDocumentUpdated?: (updated: UnifiedDocument) => void;
  onProductUpdated?: (updated: CanonicalProduct) => void;
  onBatchComplete?: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

function isExternalUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') || url.startsWith('data:') || url.startsWith('blob:')) return false;
  if (typeof window !== 'undefined' && url.startsWith(window.location.origin)) return false;
  return /^https?:\/\//i.test(url);
}

export const CoverDesignStudio: React.FC<CoverDesignStudioProps> = ({
  documents,
  products = [],
  initialDocumentId,
  embedded = false,
  onDocumentUpdated,
  onProductUpdated,
  onBatchComplete,
  onNotify,
}) => {
  const articleDocs = useMemo(
    () => documents.filter((d) => d.kind === 'article'),
    [documents]
  );

  const initialDoc = useMemo(
    () => documents.find((d) => d.id === initialDocumentId) || articleDocs[0] || documents[0],
    [documents, initialDocumentId, articleDocs]
  );

  // Typography layout, signature theme preset & clean defaults
  const [selectedVariant, setSelectedVariant] = useState<CoverFrameVariant>(
    initialDoc?.coverFrameVariant || 'editorial'
  );
  const [selectedThemePreset, setSelectedThemePreset] = useState<CoverThemePreset>(
    initialDoc?.coverThemePreset || 'emerald-studio'
  );
  const [showWatermark, setShowWatermark] = useState(true);
  const [showDecorations, setShowDecorations] = useState(true);
  const [showTitleOverlay, setShowTitleOverlay] = useState(false);
  const [watermarkText, setWatermarkText] = useState('گُردیه');
  const [defaultCategory, setDefaultCategory] = useState('راهنمای خرید');
  const [customTitleOverride, setCustomTitleOverride] = useState('');
  const [customSubtitle, setCustomSubtitle] = useState('');
  const [aspectMode, setAspectMode] = useState<'auto' | '16:9' | '1:1'>('auto');
  const [objectFitMode, setObjectFitMode] = useState<'cover' | 'contain'>('cover');
  const [queueFilter, setQueueFilter] = useState<QueueFilterTab>('all');

  // Custom external reference URLs added to batch queue
  const [referenceUrlsInput, setReferenceUrlsInput] = useState('');
  const [customItems, setCustomItems] = useState<BatchCoverItem[]>([]);

  // Batch queue selection & progress
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialDoc ? [initialDoc.id] : articleDocs.slice(0, 3).map((d) => d.id)
  );
  const [previewItemId, setPreviewItemId] = useState<string>(initialDoc?.id || '');
  const [statuses, setStatuses] = useState<Record<string, BatchProcessStatus>>({});
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);

  useEffect(() => {
    if (initialDoc && selectedIds.length === 0) {
      setSelectedIds([initialDoc.id]);
      setPreviewItemId(initialDoc.id);
    }
  }, [initialDoc?.id]);

  const allQueueItems: BatchCoverItem[] = useMemo(() => {
    const docItems: BatchCoverItem[] = documents.map((doc) => ({
      id: doc.id,
      kind: 'document',
      title: doc.title,
      category: doc.kind === 'article' ? defaultCategory : 'برگه گُردیه',
      imageUrl: doc.coverImage || '',
      document: doc,
      isExternal: isExternalUrl(doc.coverImage || ''),
    }));

    const inlineItems: BatchCoverItem[] = [];
    for (const doc of documents) {
      let imgSeq = 1;
      for (const blk of doc.blocks || []) {
        if (blk.type === 'image' && blk.url) {
          inlineItems.push({
            id: `inline_${doc.id}_${blk.id}`,
            kind: 'inline_image',
            title: blk.alt || `${doc.title} (تصویر ${imgSeq.toLocaleString('fa-IR')})`,
            category: doc.title,
            imageUrl: blk.url,
            parentDoc: doc,
            blockId: blk.id,
            isExternal: isExternalUrl(blk.url),
          });
          imgSeq++;
        }
      }
    }

    const productItems: BatchCoverItem[] = products.map((product) => ({
      id: `prod_${product.id}`,
      kind: 'product',
      title: product.title,
      category: product.category || 'محصولات گُردیه',
      imageUrl: product.image || '',
      product,
      isExternal: isExternalUrl(product.image || ''),
    }));

    return [...docItems, ...inlineItems, ...productItems, ...customItems];
  }, [documents, products, customItems, defaultCategory]);

  const filteredQueueItems = useMemo(() => {
    if (queueFilter === 'all') return allQueueItems;
    return allQueueItems.filter((item) => item.kind === queueFilter);
  }, [allQueueItems, queueFilter]);

  const activePreviewItem = useMemo(() => {
    return (
      allQueueItems.find((item) => item.id === previewItemId) ||
      allQueueItems.find((item) => selectedIds.includes(item.id) && item.imageUrl) ||
      allQueueItems.find((item) => Boolean(item.imageUrl)) ||
      allQueueItems[0]
    );
  }, [allQueueItems, previewItemId, selectedIds]);

  const resolveItemAspectRatio = (item?: BatchCoverItem): '16:9' | '1:1' => {
    if (aspectMode === '16:9' || aspectMode === '1:1') return aspectMode;
    return item?.kind === 'product' ? '1:1' : '16:9';
  };

  const previewAspectRatio = resolveItemAspectRatio(activePreviewItem);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setPreviewItemId(id);
  };

  const selectAllArticlesWithImages = () => {
    setSelectedIds(
      allQueueItems
        .filter((i) => Boolean(i.imageUrl) && i.kind === 'document' && i.document?.kind === 'article')
        .map((i) => i.id)
    );
  };

  const selectAllInlineImages = () => {
    setSelectedIds(
      allQueueItems
        .filter((i) => Boolean(i.imageUrl) && i.kind === 'inline_image')
        .map((i) => i.id)
    );
  };

  const selectAllProductsWithImages = () => {
    setSelectedIds(
      allQueueItems
        .filter((i) => Boolean(i.imageUrl) && i.kind === 'product')
        .map((i) => i.id)
    );
  };

  const selectExternalReferenceOnly = () => {
    setSelectedIds(allQueueItems.filter((i) => Boolean(i.imageUrl) && i.isExternal).map((i) => i.id));
  };

  const handleAddReferenceUrls = () => {
    const lines = referenceUrlsInput
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const created: BatchCoverItem[] = [];
    for (const line of lines) {
      const parts = line.split('|').map((s) => s.trim());
      const url = parts.length >= 2 ? parts[1] : parts[0];
      const title =
        parts.length >= 2 && parts[0] ? parts[0] : 'بررسی گجت از تصویر سایت مرجع';
      if (!/^https?:\/\//i.test(url)) continue;
      created.push({
        id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'custom_url',
        title,
        category: defaultCategory,
        imageUrl: url,
        isExternal: true,
      });
    }

    if (created.length === 0) {
      onNotify?.('error', 'لطفاً نشانی معتبر تصویر (با https://) وارد کنید.');
      return;
    }

    setCustomItems((prev) => [...created, ...prev]);
    setSelectedIds((prev) => [...created.map((c) => c.id), ...prev]);
    setPreviewItemId(created[0].id);
    setReferenceUrlsInput('');
    onNotify?.(
      'success',
      `${created.length.toLocaleString('fa-IR')} تصویر مرجع به صف پردازش گروهی اضافه شد.`
    );
  };

  const selectedItems = allQueueItems.filter(
    (item) => selectedIds.includes(item.id) && Boolean(item.imageUrl)
  );

  const runBatchProcess = async (
    mode: 'download_png' | 'render_and_save_posts' | 'apply_live_theme'
  ) => {
    if (selectedItems.length === 0) {
      onNotify?.('error', 'حداقل یک مورد دارای آدرس تصویر معتبر را انتخاب کنید.');
      return;
    }

    setIsRunningBatch(true);
    setBatchProgress({ current: 0, total: selectedItems.length });
    const nextStatuses: Record<string, BatchProcessStatus> = { ...statuses };
    let successCount = 0;

    // Track document edits inside a single batch run so cover + multiple inline images never overwrite each other
    const docStateCache = new Map<string, UnifiedDocument>();
    for (const doc of documents) {
      docStateCache.set(doc.id, doc);
    }

    for (let idx = 0; idx < selectedItems.length; idx++) {
      const item = selectedItems[idx];
      setBatchProgress({ current: idx + 1, total: selectedItems.length });

      if (mode === 'apply_live_theme') {
        if (!item.document) {
          nextStatuses[item.id] = {
            status: 'error',
            message: 'اعمال زنده فقط روی کاور مقاله‌ها و برگه‌ها انجام می‌شود؛ برای محصول یا عکس داخل متن از «تولید WebP و اعمال دائمی» استفاده کنید.',
          };
          setStatuses({ ...nextStatuses });
          continue;
        }
        nextStatuses[item.id] = {
          status: 'processing',
          message: 'در حال اعمال قاب امضای گُردیه روی مقاله...',
        };
        setStatuses({ ...nextStatuses });
        try {
          const latestDoc = docStateCache.get(item.document.id) || item.document;
          const docPayload: UnifiedDocument = {
            ...latestDoc,
            coverFrameEnabled: true,
            coverFrameVariant: selectedVariant,
            coverThemePreset: selectedThemePreset,
          };
          const saveRes = await fetch(
            `/api/admin/documents/${encodeURIComponent(latestDoc.id)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(docPayload),
            }
          );
          if (!saveRes.ok) {
            const err = await saveRes.json().catch(() => ({}));
            throw new Error(err.error || 'ذخیره تنظیمات قاب روی مقاله ناموفق بود.');
          }
          const saveJson = await saveRes.json();
          const savedDoc: UnifiedDocument = saveJson.document || saveJson.data || docPayload;
          docStateCache.set(savedDoc.id, savedDoc);
          onDocumentUpdated?.(savedDoc);
          nextStatuses[item.id] = {
            status: 'done',
            message: 'قاب گُردیه به‌صورت زنده اعمال شد',
          };
          setStatuses({ ...nextStatuses });
          successCount++;
        } catch (err: any) {
          nextStatuses[item.id] = {
            status: 'error',
            message: err?.message || 'خطا در بروزرسانی مقاله',
          };
          setStatuses({ ...nextStatuses });
        }
        continue;
      }

      nextStatuses[item.id] = {
        status: 'processing',
        message: 'در حال رندر بوم با حاشیه و نشان گُردیه...',
      };
      setStatuses({ ...nextStatuses });

      const effectiveTitle =
        selectedItems.length === 1 && customTitleOverride.trim()
          ? customTitleOverride.trim()
          : item.title;

      const itemAspect = resolveItemAspectRatio(item);

      const rendered = await renderCoverDesignToBlob({
        imageUrl: item.imageUrl,
        title: effectiveTitle,
        subtitle: customSubtitle.trim() || undefined,
        category: item.category,
        watermarkText,
        variant: selectedVariant,
        themePreset: selectedThemePreset,
        showWatermark,
        showDecorations,
        showTitleOverlay,
        aspectRatio: itemAspect,
        objectFit: objectFitMode,
        useReferenceProxy: true,
        outputFormat: mode === 'download_png' ? 'png' : 'webp',
      });

      if (!rendered.ok || !rendered.blob) {
        nextStatuses[item.id] = {
          status: 'error',
          message: rendered.error || 'خطا در رندر تصویر',
        };
        setStatuses({ ...nextStatuses });
        continue;
      }

      if (mode === 'download_png') {
        const dlUrl = rendered.dataUrl || URL.createObjectURL(rendered.blob);
        const link = document.createElement('a');
        link.href = dlUrl;
        const safeSlug = item.document?.slug || item.product?.sku || item.id;
        link.download = `gordiyeh-${safeSlug}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (!rendered.dataUrl) URL.revokeObjectURL(dlUrl);
        nextStatuses[item.id] = { status: 'done', message: 'فایل PNG دانلود شد' };
        setStatuses({ ...nextStatuses });
        successCount++;
        continue;
      }

      // Upload branded rendered WebP to Gordiyeh Media Library
      try {
        const slugHint = item.document?.slug || item.product?.sku || item.id;
        const file = new File(
          [rendered.blob],
          `gordiyeh-${slugHint}-${Date.now()}.webp`,
          { type: 'image/webp' }
        );
        const fd = new FormData();
        fd.append('file', file);
        const uploadRes = await fetch('/api/admin/media/upload', {
          method: 'POST',
          body: fd,
        });
        if (!uploadRes.ok) {
          const err = await uploadRes.json().catch(() => ({}));
          throw new Error(err.error || 'آپلود تصویر ناموفق بود.');
        }
        const uploadJson = await uploadRes.json();
        const uploadedUrl = uploadJson.url || uploadJson.data?.url;
        if (!uploadedUrl) throw new Error('آدرس تصویر آپلودشده برنگشت.');

        if (item.kind === 'document' && item.document) {
          const latestDoc = docStateCache.get(item.document.id) || item.document;
          const docPayload: UnifiedDocument = {
            ...latestDoc,
            coverImage: uploadedUrl,
            coverFrameVariant: selectedVariant,
            coverThemePreset: selectedThemePreset,
            coverFrameEnabled: false,
          };

          const saveRes = await fetch(
            `/api/admin/documents/${encodeURIComponent(latestDoc.id)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(docPayload),
            }
          );
          if (!saveRes.ok) {
            const err = await saveRes.json().catch(() => ({}));
            throw new Error(err.error || 'ذخیره کاور جدید روی مقاله ناموفق بود.');
          }
          const saveJson = await saveRes.json();
          const savedDoc: UnifiedDocument = saveJson.document || saveJson.data || docPayload;
          docStateCache.set(savedDoc.id, savedDoc);
          onDocumentUpdated?.(savedDoc);
          nextStatuses[item.id] = {
            status: 'done',
            message: 'کاور مقاله با قاب گُردیه ذخیره شد',
            outputUrl: uploadedUrl,
          };
        } else if (item.kind === 'inline_image' && item.parentDoc && item.blockId) {
          const latestDoc = docStateCache.get(item.parentDoc.id) || item.parentDoc;
          const updatedBlocks: ContentBlock[] = (latestDoc.blocks || []).map((b) =>
            b.id === item.blockId && b.type === 'image' ? { ...b, url: uploadedUrl } : b
          );
          const docPayload: UnifiedDocument = {
            ...latestDoc,
            blocks: updatedBlocks,
          };
          const saveRes = await fetch(
            `/api/admin/documents/${encodeURIComponent(latestDoc.id)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(docPayload),
            }
          );
          if (!saveRes.ok) {
            const err = await saveRes.json().catch(() => ({}));
            throw new Error(err.error || 'ذخیره تصویر داخل متن ناموفق بود.');
          }
          const saveJson = await saveRes.json();
          const savedDoc: UnifiedDocument = saveJson.document || saveJson.data || docPayload;
          docStateCache.set(savedDoc.id, savedDoc);
          onDocumentUpdated?.(savedDoc);
          nextStatuses[item.id] = {
            status: 'done',
            message: 'تصویر داخل متن بروزرسانی شد',
            outputUrl: uploadedUrl,
          };
        } else if (item.kind === 'product' && item.product) {
          const updatedProductPayload: CanonicalProduct = {
            ...item.product,
            image: uploadedUrl,
          };
          const saveRes = await fetch(
            `/api/products/${encodeURIComponent(item.product.id)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(updatedProductPayload),
            }
          );
          if (!saveRes.ok) {
            const err = await saveRes.json().catch(() => ({}));
            throw new Error(err.error || 'بروزرسانی تصویر محصول ناموفق بود.');
          }
          const saveJson = await saveRes.json().catch(() => ({}));
          const savedProduct: CanonicalProduct =
            saveJson.product || saveJson.data || updatedProductPayload;
          onProductUpdated?.(savedProduct);
          nextStatuses[item.id] = {
            status: 'done',
            message: 'تصویر محصول با قاب گُردیه ذخیره شد',
            outputUrl: uploadedUrl,
          };
        } else {
          nextStatuses[item.id] = {
            status: 'done',
            message: 'در کتابخانه رسانه گُردیه ذخیره شد',
            outputUrl: uploadedUrl,
          };
        }

        setStatuses({ ...nextStatuses });
        successCount++;
      } catch (err: any) {
        nextStatuses[item.id] = {
          status: 'error',
          message: err?.message || 'خطا در ذخیره تصویر',
        };
        setStatuses({ ...nextStatuses });
      }
    }

    setIsRunningBatch(false);
    setBatchProgress(null);
    if (mode === 'render_and_save_posts' || mode === 'apply_live_theme') {
      onBatchComplete?.();
    }
    onNotify?.(
      successCount > 0 ? 'success' : 'error',
      successCount > 0
        ? `پردازش گروهی برای ${successCount.toLocaleString('fa-IR')} مورد با موفقیت انجام شد.`
        : 'هیچ تصویری پردازش نشد؛ پیام خطای ردیف‌ها را بررسی کنید.'
    );
  };

  return (
    <div
      dir="rtl"
      className={`text-right font-sans ${
        embedded
          ? 'rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden'
          : 'flex flex-col flex-1 min-h-0'
      }`}
    >
      {embedded && (
        <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-main)]">
            <Layers className="w-4 h-4 text-[var(--accent-text)]" />
            <span>استودیوی طراحی قاب و پردازش گروهی تصاویر</span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            قاب خطی گُردیه روی کاور مقالات، تصاویر داخل متن و محصولات فروشگاه
          </span>
        </div>
      )}

      {/* Main Workspace Grid */}
      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Right Column (7 cols): Live Preview + Frame Styles + Theme Colors */}
        <div className="lg:col-span-7 space-y-4">
          {/* Live Preview */}
          <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
                <span>
                  پیش‌نمایش زنده (
                  {previewAspectRatio === '1:1' ? '۱۰۸۰×۱۰۸۰ مربعی' : '۱۲۰۰×۶۷۵ عریض'})
                </span>
              </span>
              {activePreviewItem?.isExternal && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold flex items-center gap-1">
                  <Globe className="w-3 h-3" />
                  <span>تصویر سایت مرجع</span>
                </span>
              )}
            </div>

            {activePreviewItem?.imageUrl ? (
              <GordiyehCoverFrame
                imageUrl={activePreviewItem.imageUrl}
                alt={activePreviewItem.title}
                title={
                  selectedItems.length === 1 && customTitleOverride.trim()
                    ? customTitleOverride.trim()
                    : activePreviewItem.title
                }
                subtitle={customSubtitle.trim() || undefined}
                category={activePreviewItem.category}
                watermarkText={watermarkText}
                enabled={true}
                variant={selectedVariant}
                themePreset={selectedThemePreset}
                showWatermark={showWatermark}
                showDecorations={showDecorations}
                showTitleOverlay={showTitleOverlay}
                objectFit={objectFitMode}
                aspectClassName={
                  previewAspectRatio === '1:1'
                    ? 'aspect-square max-w-[440px] mx-auto'
                    : 'aspect-[16/9]'
                }
              />
            ) : (
              <div className="aspect-[16/9] rounded-xl border border-dashed border-[var(--border-color)] flex flex-col items-center justify-center text-xs text-[var(--text-muted)] gap-2">
                <ImageIcon className="w-8 h-8 opacity-40" />
                <span>برای پیش‌نمایش، یک مقاله، محصول یا نشانی تصویر انتخاب کنید.</span>
              </div>
            )}
          </div>

          {/* Predefined Frame Variants */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>۱. سبک کادر و چیدمان</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {COVER_FRAME_STYLES.map((style) => {
                const active = selectedVariant === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setSelectedVariant(style.id)}
                    className={`p-2.5 rounded-xl border text-right transition-all cursor-pointer space-y-1 ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                        : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[var(--text-main)]">{style.name}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-text)] font-bold">
                        {style.badge}
                      </span>
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)] leading-relaxed line-clamp-2">
                      {style.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* System Theme Decorative Presets */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>۲. رنگ‌بندی خط کادر و تایپوگرافی</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COVER_THEME_PRESETS.map((preset) => {
                const active = selectedThemePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedThemePreset(preset.id)}
                    className={`p-2.5 rounded-xl border text-right transition-all cursor-pointer flex items-start gap-2.5 ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                        : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                    }`}
                  >
                    <div className="flex items-center shrink-0 mt-0.5">
                      <span
                        className="w-5 h-5 rounded-md border border-[var(--border-color)]"
                        style={{ backgroundColor: preset.swatchPrimary }}
                      />
                      <span
                        className="w-5 h-5 -mr-2 rounded-md border border-black/20"
                        style={{ backgroundColor: preset.swatchAccent }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--text-main)]">{preset.name}</div>
                      <p className="text-[10px] text-[var(--text-muted)] leading-relaxed line-clamp-2">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles, Aspect Ratio, Object Fit & Text Overrides */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={showWatermark}
                  onChange={(e) => setShowWatermark(e.target.checked)}
                />
                <Stamp className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>نشان و نام برند</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={showDecorations}
                  onChange={(e) => setShowDecorations(e.target.checked)}
                />
                <Frame className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>خط قاب دور تصویر</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={showTitleOverlay}
                  onChange={(e) => setShowTitleOverlay(e.target.checked)}
                />
                <Type className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>تیتر تحریریه روی عکس</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  نسبت تصویر خروجی
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: 'auto' as const, label: 'خودکار' },
                    { id: '16:9' as const, label: '۱۶:۹ عریض' },
                    { id: '1:1' as const, label: '۱:۱ مربع' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAspectMode(opt.id)}
                      className={`py-1.5 rounded border text-[11px] font-bold cursor-pointer ${
                        aspectMode === opt.id
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[#F7F3EA]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-main)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  جاگیری عکس در قاب
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {[
                    { id: 'cover' as const, label: 'تمام‌کادر (Cover)' },
                    { id: 'contain' as const, label: 'کامل بدون برش' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setObjectFitMode(opt.id)}
                      className={`py-1.5 rounded border text-[11px] font-bold cursor-pointer ${
                        objectFitMode === opt.id
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[#F7F3EA]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-main)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  متن امضای بالای قاب
                </label>
                <input
                  type="text"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  برچسب دسته‌بندی (در حالت تیتر)
                </label>
                <input
                  type="text"
                  value={defaultCategory}
                  onChange={(e) => setDefaultCategory(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                />
              </div>
              {showTitleOverlay && (
                <>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      تیتر سفارشی (در انتخاب تکی)
                    </label>
                    <input
                      type="text"
                      value={customTitleOverride}
                      onChange={(e) => setCustomTitleOverride(e.target.value)}
                      placeholder="خالی = عنوان خود مورد"
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      زیرتیتر کوتاه (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={customSubtitle}
                      onChange={(e) => setCustomSubtitle(e.target.value)}
                      placeholder="توضیح کوتاه"
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Left Column (5 cols): External Reference URL Importer & Unified Batch Checklist */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2 text-xs">
            <span className="font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>افزودن لینک تصاویر سایت‌های مرجع</span>
            </span>
            <textarea
              rows={2}
              dir="ltr"
              value={referenceUrlsInput}
              onChange={(e) => setReferenceUrlsInput(e.target.value)}
              placeholder={'https://example.com/product.jpg\nتیتر دلخواه | https://example.com/gadget.jpg'}
              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]"
            />
            <button
              type="button"
              onClick={handleAddReferenceUrls}
              className="w-full py-1.5 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-semibold text-[var(--text-main)] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>افزودن به صف پردازش گروهی</span>
            </button>
          </div>

          <div className="flex-1 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-col overflow-hidden min-h-[280px]">
            {/* Queue Source Tabs */}
            <div className="px-3 pt-2.5 pb-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-main)] tabular-nums">
                  صف پردازش ({selectedItems.length.toLocaleString('fa-IR')} انتخاب‌شده)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllArticlesWithImages}
                    className="text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    مقاله‌ها
                  </button>
                  <span aria-hidden="true">|</span>
                  <button
                    type="button"
                    onClick={selectAllInlineImages}
                    className="text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    عکس‌های متن
                  </button>
                  <span aria-hidden="true">|</span>
                  <button
                    type="button"
                    onClick={selectAllProductsWithImages}
                    className="text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    محصولات
                  </button>
                  <span aria-hidden="true">|</span>
                  <button
                    type="button"
                    onClick={selectExternalReferenceOnly}
                    className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    لینک‌های مرجع
                  </button>
                  <span aria-hidden="true">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[var(--text-muted)] hover:underline cursor-pointer"
                  >
                    هیچ‌کدام
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'all' as const, label: 'همه' },
                  { id: 'document' as const, label: 'کاور مقاله‌ها' },
                  { id: 'inline_image' as const, label: 'تصاویر داخل متن' },
                  { id: 'product' as const, label: 'محصولات' },
                  { id: 'custom_url' as const, label: 'لینک مرجع' },
                ].map((tab) => {
                  const count =
                    tab.id === 'all'
                      ? allQueueItems.length
                      : allQueueItems.filter((i) => i.kind === tab.id).length;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQueueFilter(tab.id)}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer tabular-nums ${
                        queueFilter === tab.id
                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {tab.label} ({count.toLocaleString('fa-IR')})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-color)] max-h-[380px]">
              {filteredQueueItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                  موردی در این دسته‌بندی ثبت نشده است.
                </div>
              ) : (
                filteredQueueItems.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  const st = statuses[item.id];
                  const isPreviewing = activePreviewItem?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`px-3 py-2.5 flex items-start gap-2.5 transition-colors ${
                        isPreviewing ? 'bg-[var(--accent-soft)]/50' : 'hover:bg-[var(--bg-surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(item.id);
                        }}
                        disabled={!item.imageUrl}
                        className="mt-0.5 text-[var(--accent-text)] disabled:opacity-30 cursor-pointer shrink-0"
                        aria-label={`انتخاب ${item.title}`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4 text-[var(--text-muted)]" />
                        )}
                      </button>

                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-9 rounded object-cover border border-[var(--border-color)] shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-12 h-9 rounded border border-dashed border-[var(--border-color)] flex items-center justify-center shrink-0 text-[var(--text-muted)]">
                          <ImageIcon className="w-3.5 h-3.5 opacity-50" />
                        </div>
                      )}

                      <button
                        type="button"
                        aria-pressed={isPreviewing}
                        aria-label={`پیش‌نمایش تصویر ${item.title}`}
                        onClick={() => setPreviewItemId(item.id)}
                        className="min-w-0 flex-1 space-y-0.5 text-right rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
                      >
                        <div className="text-xs font-bold text-[var(--text-main)] truncate">
                          {item.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          {item.kind === 'product' && (
                            <span className="inline-flex items-center gap-0.5 text-[var(--accent-text)] font-bold">
                              <Package className="w-3 h-3" />
                              <span>محصول</span>
                            </span>
                          )}
                          {item.kind === 'inline_image' && (
                            <span className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400 font-bold">
                              <FileText className="w-3 h-3" />
                              <span>عکس داخل متن</span>
                            </span>
                          )}
                          {!item.imageUrl ? (
                            <span className="text-rose-500">بدون تصویر</span>
                          ) : item.isExternal ? (
                            <span className="text-amber-700 dark:text-amber-300">
                              تصویر سایت مرجع خارجی
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              تصویر گُردیه
                            </span>
                          )}
                        </div>
                        {st && st.status !== 'idle' && (
                          <div
                            className={`text-[10px] flex items-center gap-1 font-medium ${
                              st.status === 'done'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : st.status === 'error'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-[var(--accent-text)]'
                            }`}
                          >
                            {st.status === 'processing' && (
                              <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                            )}
                            {st.status === 'done' && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                            {st.status === 'error' && <AlertCircle className="w-3 h-3 shrink-0" />}
                            <span className="truncate">{st.message}</span>
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)] tabular-nums">
          {batchProgress ? (
            <span className="flex items-center gap-2 font-bold text-[var(--accent-text)]">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>
                در حال پردازش {batchProgress.current.toLocaleString('fa-IR')} از{' '}
                {batchProgress.total.toLocaleString('fa-IR')}...
              </span>
            </span>
          ) : (
            <span>
              می‌توانید قاب زنده روی مقاله‌ها بگذارید یا خروجی نهایی WebP/PNG روی مقالات، عکس‌های متن و محصولات ذخیره کنید.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isRunningBatch || selectedItems.length === 0}
            onClick={() => void runBatchProcess('download_png')}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] text-[var(--text-main)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[var(--accent-text)]" />
            <span>دانلود PNG ({selectedItems.length.toLocaleString('fa-IR')})</span>
          </button>

          <button
            type="button"
            disabled={isRunningBatch || selectedItems.length === 0}
            onClick={() => void runBatchProcess('apply_live_theme')}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-active)] bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent-text)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Wand2 className="w-4 h-4" />
            <span>اعمال زنده روی مقاله‌ها</span>
          </button>

          <button
            type="button"
            disabled={isRunningBatch || selectedItems.length === 0}
            onClick={() => void runBatchProcess('render_and_save_posts')}
            className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>تولید WebP و اعمال دائمی</span>
          </button>
        </div>
      </div>
    </div>
  );
};
