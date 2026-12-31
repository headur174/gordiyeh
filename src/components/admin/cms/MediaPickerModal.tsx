import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  Search,
  Check,
  Image as ImageIcon,
  Film,
  Volume2,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { useModalAccessibility } from '../../../hooks/useModalAccessibility';

export interface MediaLibraryChoice {
  url: string;
  filename: string;
  kind: 'image' | 'video' | 'audio';
  sizeBytes?: number;
  label?: string;
}

interface MediaPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (urls: string[]) => void;
  mode?: 'single' | 'multi';
  mediaFilter?: 'all' | 'image' | 'video';
  initialSelected?: string[];
  extraCatalogItems?: Array<{ url: string; label?: string; kind?: 'image' | 'video' | 'audio' }>;
  title?: string;
}

function inferKindFromUrl(url: string): 'image' | 'video' | 'audio' {
  const lower = url.toLowerCase();
  if (/\.(mp4|webm|mov)(\?|$)/.test(lower) || lower.includes('aparat.com') || lower.includes('youtube.com') || lower.includes('youtu.be')) {
    return 'video';
  }
  if (/\.(wav|mp3|ogg|m4a)(\?|$)/.test(lower)) {
    return 'audio';
  }
  return 'image';
}

export const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  mode = 'single',
  mediaFilter = 'image',
  initialSelected = [],
  extraCatalogItems = [],
  title,
}) => {
  const [activeTab, setActiveTab] = useState<'library' | 'upload' | 'url'>('library');
  const [items, setItems] = useState<MediaLibraryChoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUrls, setSelectedUrls] = useState<string[]>(initialSelected);
  const [directUrl, setDirectUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadLibrary = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/media');
      if (res.ok) {
        const json = await res.json();
        const rows = Array.isArray(json.data) ? json.data : [];
        setItems(
          rows.map((r: any) => ({
            url: r.url,
            filename: r.filename,
            kind: r.kind || inferKindFromUrl(r.url),
            sizeBytes: r.sizeBytes,
            label: r.filename,
          }))
        );
      }
    } catch {
      // ignore network error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSelectedUrls(initialSelected);
      setUploadError(null);
      setUrlError(null);
      setDirectUrl('');
      void loadLibrary();
    }
  }, [isOpen]);

  const combinedItems = useMemo(() => {
    const map = new Map<string, MediaLibraryChoice>();
    for (const item of items) {
      map.set(item.url, item);
    }
    for (const ext of extraCatalogItems) {
      if (ext.url && !map.has(ext.url)) {
        map.set(ext.url, {
          url: ext.url,
          filename: ext.url.split('/').pop() || ext.url,
          kind: ext.kind || inferKindFromUrl(ext.url),
          label: ext.label || ext.url,
        });
      }
    }
    return Array.from(map.values()).filter((item) => {
      if (mediaFilter !== 'all' && item.kind !== mediaFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        return (
          item.url.toLowerCase().includes(q) ||
          (item.label || '').toLowerCase().includes(q) ||
          item.filename.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, extraCatalogItems, mediaFilter, searchTerm]);

  const mediaPickerDialogRef = useModalAccessibility<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  const toggleSelect = (url: string) => {
    if (mode === 'single') {
      setSelectedUrls([url]);
      return;
    }
    setSelectedUrls((prev) =>
      prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url]
    );
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setUploadError(null);

    const uploadedUrls: string[] = [];
    for (const file of files) {
      const formData = new FormData();
      formData.append('file', file);
      try {
        const res = await fetch('/api/admin/media/upload', {
          method: 'POST',
          body: formData,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setUploadError(json.error || 'آپلود فایل با خطا مواجه شد.');
        } else {
          const url = json.data?.url || json.url;
          if (url) uploadedUrls.push(url);
        }
      } catch {
        setUploadError('ارتباط با سرور آپلود برقرار نشد.');
      }
    }

    await loadLibrary();
    if (uploadedUrls.length > 0) {
      if (mode === 'single') {
        setSelectedUrls([uploadedUrls[0]]);
      } else {
        setSelectedUrls((prev) => Array.from(new Set([...prev, ...uploadedUrls])));
      }
      setActiveTab('library');
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddDirectUrl = () => {
    const trimmed = directUrl.trim();
    if (
      !trimmed ||
      (!trimmed.startsWith('https://') && !trimmed.startsWith('http://') && !trimmed.startsWith('/'))
    ) {
      setUrlError('نشانی باید با https:// یا / شروع شود.');
      return;
    }
    setUrlError(null);
    if (mode === 'single') {
      onSelect([trimmed]);
      onClose();
    } else {
      const next = Array.from(new Set([...selectedUrls, trimmed]));
      setSelectedUrls(next);
      setDirectUrl('');
      setActiveTab('library');
    }
  };

  const acceptTypes =
    mediaFilter === 'video'
      ? 'video/mp4,video/webm,video/quicktime'
      : mediaFilter === 'all'
      ? 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime'
      : 'image/jpeg,image/png,image/webp';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-5"
      dir="rtl"
    >
      <div ref={mediaPickerDialogRef} role="dialog" aria-modal="true" aria-labelledby="media-picker-modal-title" className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 id="media-picker-modal-title" className="text-sm font-bold text-[var(--text-main)]">
              {title || (mediaFilter === 'video' ? 'انتخاب یا آپلود ویدیو از گالری رسانه' : 'انتخاب از کتابخانه رسانه گُردیه')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface)] cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 border-b border-[var(--border-color)] flex items-center gap-2 bg-[var(--bg-surface)]">
          {[
            { id: 'library' as const, label: 'کتابخانه رسانه' },
            { id: 'upload' as const, label: 'آپلود فایل جدید' },
            { id: 'url' as const, label: 'افزودن با لینک مستقیم (URL)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-[var(--accent-primary)] text-[var(--accent-text)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'library' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="جستجو در نام فایل یا آدرس..."
                    className="w-full pr-9 pl-3 py-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                  />
                </div>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {combinedItems.length.toLocaleString('fa-IR')} مورد در دسترس
                </span>
              </div>

              {loading && combinedItems.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  در حال بارگذاری کتابخانه رسانه...
                </div>
              ) : combinedItems.length === 0 ? (
                <div className="py-12 text-center rounded-xl border border-dashed border-[var(--border-color)] space-y-2">
                  <p className="text-xs font-bold text-[var(--text-main)]">
                    فایلی با این فیلتر در کتابخانه نیست.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('upload')}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-semibold cursor-pointer"
                  >
                    آپلود اولین فایل
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {combinedItems.map((item) => {
                    const isSelected = selectedUrls.includes(item.url);
                    return (
                      <button
                        key={item.url}
                        type="button"
                        onClick={() => toggleSelect(item.url)}
                        className={`group relative rounded-xl overflow-hidden border text-right transition-all cursor-pointer bg-[var(--bg-main)] ${
                          isSelected
                            ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40'
                            : 'border-[var(--border-color)] hover:border-[var(--border-active)]'
                        }`}
                      >
                        <div className="aspect-[4/3] bg-[var(--bg-subtle)] relative flex items-center justify-center overflow-hidden">
                          {item.kind === 'video' ? (
                            /\.(mp4|webm|mov)(\?|$)/i.test(item.url) ? (
                              <video
                                src={item.url}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-1.5 text-[var(--accent-text)] p-3">
                                <Film className="w-7 h-7" />
                                <span className="text-[10px] font-bold">لینک ویدیو</span>
                              </div>
                            )
                          ) : item.kind === 'audio' ? (
                            <div className="flex flex-col items-center gap-1.5 text-[var(--accent-text)] p-3">
                              <Volume2 className="w-7 h-7" />
                              <span className="text-[10px] font-bold">فایل صوتی</span>
                            </div>
                          ) : (
                            <img
                              src={item.url}
                              alt={item.label || item.filename}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}

                          {isSelected && (
                            <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center shadow">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="p-2 border-t border-[var(--border-color)]">
                          <div className="text-[11px] font-medium text-[var(--text-main)] truncate">
                            {item.label || item.filename}
                          </div>
                          {item.sizeBytes && (
                            <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                              {item.sizeBytes > 1024 * 1024
                                ? `${(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                                : `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB`}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'upload' && (
            <div className="py-8 space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                multiple={mode === 'multi'}
                accept={acceptTypes}
                onChange={handleUploadFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                aria-label={mediaFilter === 'video' ? 'انتخاب فایل ویدیویی برای بارگذاری' : 'انتخاب تصویر یا ویدیو برای بارگذاری'}
                className="w-full p-10 rounded-2xl border-2 border-dashed border-[var(--border-color)] hover:border-[var(--accent-primary)] bg-[var(--bg-main)] text-center space-y-3 cursor-pointer transition-colors disabled:cursor-wait disabled:opacity-70"
              >
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-subtle)] text-[var(--accent-text)] flex items-center justify-center mx-auto">
                  {uploading ? <RefreshCw className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                </div>
                <div className="text-sm font-bold text-[var(--text-main)]">
                  {uploading ? 'در حال آپلود و بهینه‌سازی روی سرور...' : 'برای انتخاب فایل کلیک کنید'}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {mediaFilter === 'video'
                    ? 'فرمت‌های مجاز ویدیو: MP4، WebM، MOV (حداکثر ۵۰ مگابایت)'
                    : 'تصاویر JPG/PNG/WebP به‌صورت خودکار به WebP بهینه می‌شوند (حداکثر ۵ مگابایت) | ویدیوهای MP4/WebM تا ۵۰ مگابایت'}
                </p>
              </button>
              {uploadError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {uploadError}
                </div>
              )}
            </div>
          )}

          {activeTab === 'url' && (
            <div className="py-6 space-y-4 max-w-xl mx-auto">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[var(--text-main)]">
                  لینک مستقیم تصویر یا ویدیو (MP4، آپارات، یوتیوب یا CDN)
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      dir="ltr"
                      value={directUrl}
                      onChange={(e) => setDirectUrl(e.target.value)}
                      placeholder="https://example.com/media.webp یا https://www.aparat.com/v/..."
                      className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddDirectUrl}
                    className="px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {mode === 'single' ? 'انتخاب لینک' : 'افزودن به انتخاب‌ها'}
                  </button>
                </div>
                {urlError && <p className="text-xs text-red-600 dark:text-red-400">{urlError}</p>}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {selectedUrls.length > 0
              ? `${selectedUrls.length.toLocaleString('fa-IR')} مورد انتخاب شده`
              : 'یک یا چند فایل را انتخاب کنید'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-main)] cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={selectedUrls.length === 0}
              onClick={() => {
                onSelect(selectedUrls);
                onClose();
              }}
              className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-40 text-[#F7F3EA] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              تایید و درج رسانه
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
