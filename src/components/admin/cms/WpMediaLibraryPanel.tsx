import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Upload,
  Search,
  Copy,
  Check,
  Image as ImageIcon,
  Film,
  Volume2,
  RefreshCw,
} from 'lucide-react';
import { UnifiedDocument } from '../../../types/cms';
import { CanonicalProduct } from '../../../types';

interface UploadedMediaItem {
  filename: string;
  url: string;
  kind: 'image' | 'video' | 'audio';
  sizeBytes?: number;
  updatedAt?: string;
  source: 'upload' | 'product' | 'document';
  label: string;
}

interface WpMediaLibraryPanelProps {
  documents: UnifiedDocument[];
  products: CanonicalProduct[];
  onAuthError?: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const WpMediaLibraryPanel: React.FC<WpMediaLibraryPanelProps> = ({
  documents,
  products,
  onAuthError,
  onNotify,
}) => {
  const [serverUploads, setServerUploads] = useState<UploadedMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [filterSource, setFilterSource] = useState<'all' | 'upload' | 'product' | 'document' | 'video' | 'audio'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedItem, setSelectedItem] = useState<UploadedMediaItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const inferKind = (url: string, explicit?: string): 'image' | 'video' | 'audio' => {
    if (explicit === 'video' || explicit === 'audio' || explicit === 'image') return explicit;
    const lower = url.toLowerCase();
    if (/\.(mp4|webm|mov)(\?|$)/.test(lower) || lower.includes('aparat.com') || lower.includes('youtube.com')) return 'video';
    if (/\.(wav|mp3|ogg|m4a)(\?|$)/.test(lower)) return 'audio';
    return 'image';
  };

  const fetchMediaList = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/media');
      if (res.status === 401 || res.status === 403) {
        onAuthError?.();
        return;
      }
      if (res.ok) {
        const json = await res.json();
        const rows = Array.isArray(json.data) ? json.data : [];
        setServerUploads(
          rows.map((item: any) => ({
            filename: item.filename,
            url: item.url,
            kind: inferKind(item.url, item.kind),
            sizeBytes: item.sizeBytes,
            updatedAt: item.updatedAt,
            source: 'upload' as const,
            label: item.filename,
          }))
        );
      }
    } catch {
      // keep existing items
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchMediaList();
  }, []);

  const allItems = useMemo(() => {
    const map = new Map<string, UploadedMediaItem>();
    for (const item of serverUploads) {
      map.set(item.url, item);
    }
    for (const doc of documents) {
      if (doc.coverImage && !map.has(doc.coverImage)) {
        map.set(doc.coverImage, {
          filename: doc.coverImage.split('/').pop() || doc.slug,
          url: doc.coverImage,
          kind: 'image',
          source: 'document',
          label: `شاخص: ${doc.title}`,
        });
      }
      if (doc.podcastAudioUrl && !map.has(doc.podcastAudioUrl)) {
        map.set(doc.podcastAudioUrl, {
          filename: doc.podcastAudioUrl.split('/').pop() || doc.slug,
          url: doc.podcastAudioUrl,
          kind: 'audio',
          source: 'document',
          label: `پادکست: ${doc.title}`,
        });
      }
      for (const blk of doc.blocks) {
        if (blk.type === 'image' && blk.url && !map.has(blk.url)) {
          map.set(blk.url, {
            filename: blk.url.split('/').pop() || blk.id,
            url: blk.url,
            kind: 'image',
            source: 'document',
            label: blk.alt || doc.title,
          });
        }
      }
    }
    for (const prod of products) {
      if (prod.image && !map.has(prod.image)) {
        map.set(prod.image, {
          filename: prod.sku || prod.id,
          url: prod.image,
          kind: 'image',
          source: 'product',
          label: prod.title,
        });
      }
      for (const gUrl of prod.gallery || []) {
        if (gUrl && !map.has(gUrl)) {
          map.set(gUrl, {
            filename: `${prod.sku}-gallery`,
            url: gUrl,
            kind: 'image',
            source: 'product',
            label: `گالری: ${prod.title}`,
          });
        }
      }
      for (const vUrl of prod.videoUrls || []) {
        if (vUrl && !map.has(vUrl)) {
          map.set(vUrl, {
            filename: `${prod.sku}-video`,
            url: vUrl,
            kind: 'video',
            source: 'product',
            label: `ویدیو: ${prod.title}`,
          });
        }
      }
    }
    return Array.from(map.values());
  }, [serverUploads, documents, products]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (filterSource === 'video' && item.kind !== 'video') return false;
      if (filterSource === 'audio' && item.kind !== 'audio') return false;
      if (['upload', 'product', 'document'].includes(filterSource) && item.source !== filterSource) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        return item.label.toLowerCase().includes(q) || item.url.toLowerCase().includes(q);
      }
      return true;
    });
  }, [allItems, filterSource, searchTerm]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/admin/media/upload', {
        method: 'POST',
        body: formData,
      });
      if (res.status === 401 || res.status === 403) {
        onAuthError?.();
        onNotify?.('error', 'نشست مدیریت معتبر نیست؛ ابتدا وارد /admin شوید.');
        return;
      }
      if (res.ok) {
        const json = await res.json();
        const uploaded = json.data || json;
        const kind = inferKind(uploaded.url, uploaded.kind);
        onNotify?.(
          'success',
          kind === 'video'
            ? 'ویدیو با موفقیت در کتابخانه رسانه ذخیره شد.'
            : `تصویر به فرمت WebP (${uploaded.width}×${uploaded.height}) در کتابخانه ذخیره شد.`
        );
        await fetchMediaList();
        setSelectedItem({
          filename: uploaded.url.split('/').pop() || file.name,
          url: uploaded.url,
          kind,
          sizeBytes: uploaded.sizeBytes,
          source: 'upload',
          label: file.name,
        });
      } else {
        const err = await res.json().catch(() => ({}));
        onNotify?.('error', err.error || 'آپلود فایل با خطا مواجه شد.');
      }
    } catch {
      onNotify?.('error', 'ارتباط با سرویس آپلود برقرار نشد.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl((prev) => (prev === url ? null : prev)), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4 text-right font-sans">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        onChange={handleUploadFile}
        className="hidden"
      />

      {/* Screen Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold text-[var(--text-main)]">کتابخانه پرونده‌های چندرسانه‌ای</h2>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-1.5 min-h-[38px] rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {uploading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{uploading ? 'در حال آپلود...' : 'افزودن عکس یا ویدیو'}</span>
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="جستجو در نام یا نشانی فایل..."
            className="w-full pr-8 pl-3 py-1.5 min-h-[36px] rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-[var(--text-muted)]">
          {[
            { id: 'all' as const, label: 'همه پرونده‌ها' },
            { id: 'upload' as const, label: 'آپلودهای سرور' },
            { id: 'video' as const, label: 'ویدیوها' },
            { id: 'audio' as const, label: 'پادکست‌ها' },
            { id: 'document' as const, label: 'رسانه‌های نوشته‌ها' },
            { id: 'product' as const, label: 'رسانه‌های محصولات' },
          ].map((tab, idx) => (
            <React.Fragment key={tab.id}>
              {idx > 0 && <span aria-hidden="true">|</span>}
              <button
                type="button"
                onClick={() => setFilterSource(tab.id)}
                className={`cursor-pointer whitespace-nowrap ${
                  filterSource === tab.id ? 'font-bold text-[var(--text-main)]' : 'text-[var(--accent-text)] hover:underline'
                }`}
              >
                {tab.label}
              </button>
            </React.Fragment>
          ))}
        </div>
        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
          {filteredItems.length.toLocaleString('fa-IR')} مورد
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Media Grid */}
        <div className={selectedItem ? 'lg:col-span-8' : 'lg:col-span-12'}>
          {loading && allItems.length === 0 ? (
            <div className="p-10 text-center text-xs text-[var(--text-muted)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
              در حال بارگذاری کتابخانه رسانه...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-10 text-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
              <ImageIcon className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
              <div className="text-xs font-bold text-[var(--text-main)]">پرونده‌ای با این فیلتر پیدا نشد</div>
              <p className="text-[11px] text-[var(--text-muted)]">
                با دکمه‌ی «افزودن پرونده تازه» تصویر JPG/PNG خود را به WebP بهینه تبدیل و ذخیره کنید.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.url === item.url;
                return (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className={`rounded-lg overflow-hidden border text-right transition-all cursor-pointer bg-[var(--bg-surface)] ${
                      isSelected
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30'
                        : 'border-[var(--border-color)] hover:border-[var(--border-active)]'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-[var(--bg-subtle)] relative flex items-center justify-center overflow-hidden">
                      {item.kind === 'video' ? (
                        <div className="flex flex-col items-center gap-1.5 text-[var(--accent-text)] p-3">
                          <Film className="w-7 h-7" />
                          <span className="text-[10px] font-bold">ویدیو</span>
                        </div>
                      ) : item.kind === 'audio' ? (
                        <div className="flex flex-col items-center gap-1.5 text-[var(--accent-text)] p-3">
                          <Volume2 className="w-7 h-7" />
                          <span className="text-[10px] font-bold">پادکست صوتی</span>
                        </div>
                      ) : (
                        <img
                          src={item.url}
                          alt={item.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="p-2 border-t border-[var(--border-color)] space-y-0.5">
                      <div className="text-[11px] font-medium text-[var(--text-main)] truncate">
                        {item.label}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                        {item.kind === 'video'
                          ? 'ویدیو'
                          : item.kind === 'audio'
                          ? 'فایل صوتی WAV'
                          : item.source === 'upload'
                          ? item.sizeBytes
                            ? `آپلود WebP · ${Math.max(1, Math.round(item.sizeBytes / 1024))} KB`
                            : 'آپلود سرور'
                          : item.source === 'product'
                          ? 'کاتالوگ کالا'
                          : 'سند محتوا'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Media Attachment Details Panel */}
        {selectedItem && (
          <div className="lg:col-span-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden sticky top-4">
            <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-main)]">جزئیات پیوست</span>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                بستن
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="aspect-video rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] overflow-hidden flex items-center justify-center">
                {selectedItem.kind === 'video' ? (
                  <video src={selectedItem.url} controls className="w-full h-full object-contain" />
                ) : selectedItem.kind === 'audio' ? (
                  <div className="w-full p-4">
                    <audio src={selectedItem.url} controls className="w-full" />
                  </div>
                ) : (
                  <img
                    src={selectedItem.url}
                    alt={selectedItem.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                )}
              </div>

              <div className="space-y-1">
                <div className="font-bold text-[var(--text-main)]">{selectedItem.label}</div>
                <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  نام فایل: {selectedItem.filename}
                </div>
                {selectedItem.sizeBytes && (
                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    حجم فایل: {Math.max(1, Math.round(selectedItem.sizeBytes / 1024)).toLocaleString('fa-IR')} کیلوبایت
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[var(--text-muted)]">نشانی پرونده (URL)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={selectedItem.url}
                    className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] font-mono text-[var(--text-main)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(selectedItem.url)}
                    className="px-3 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedUrl === selectedItem.url ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>کپی</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
