import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  CheckCircle2,
  Clock,
  ExternalLink,
  Copy,
  Check,
  Edit3,
  Eye,
  Layers,
  Headphones,
} from 'lucide-react';
import {
  UnifiedDocument,
  DocumentKind,
  derivePlainTextFromBlocks,
} from '../../../types/cms';

interface WpDocumentTableProps {
  documents: UnifiedDocument[];
  loading: boolean;
  mode: 'all' | 'article' | 'page';
  onEditDocument: (doc: UnifiedDocument, initialTab?: 'editor' | 'preview') => void;
  onCreateNew: (kind: DocumentKind) => void;
  onOpenBatchCoverStudio?: (initialDoc?: UnifiedDocument) => void;
  onOpenAudioStudio?: (doc: UnifiedDocument) => void;
}

export const WpDocumentTable: React.FC<WpDocumentTableProps> = ({
  documents,
  loading,
  mode,
  onEditDocument,
  onCreateNew,
  onOpenBatchCoverStudio,
  onOpenAudioStudio,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'PUBLISHED' | 'DRAFT'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedSlugId, setCopiedSlugId] = useState<string | null>(null);

  const scopedDocs = useMemo(() => {
    if (mode === 'all') return documents;
    return documents.filter((d) => d.kind === mode);
  }, [documents, mode]);

  const counts = useMemo(() => {
    const publishedCount = scopedDocs.filter((d) => d.status === 'PUBLISHED').length;
    const draftCount = scopedDocs.filter((d) => d.status === 'DRAFT').length;
    return {
      all: scopedDocs.length,
      published: publishedCount,
      draft: draftCount,
    };
  }, [scopedDocs]);

  const filteredDocuments = useMemo(() => {
    return scopedDocs.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = d.title.toLowerCase().includes(q);
        const matchSlug = d.slug.toLowerCase().includes(q);
        const matchAuthor = d.author.toLowerCase().includes(q);
        if (!matchTitle && !matchSlug && !matchAuthor) return false;
      }
      return true;
    });
  }, [scopedDocs, statusFilter, searchQuery]);

  const screenTitle =
    mode === 'article' ? 'نوشته‌ها (مقالات وبلاگ)' : mode === 'page' ? 'برگه‌ها (صفحه‌های ثابت)' : 'همه نوشته‌ها و برگه‌ها';

  const handleCopyPath = async (doc: UnifiedDocument) => {
    const publicPath = `/${doc.kind === 'article' ? 'blog' : 'page'}/${doc.slug}`;
    try {
      await navigator.clipboard.writeText(window.location.origin + publicPath);
      setCopiedSlugId(doc.id);
      setTimeout(() => setCopiedSlugId((prev) => (prev === doc.id ? null : prev)), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };

  return (
    <div className="space-y-4 text-right font-sans">
      {/* Classic WordPress Screen Title + Add New + Batch Cover Studio */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold text-[var(--text-main)]">{screenTitle}</h2>
          <button
            type="button"
            onClick={() => onCreateNew(mode === 'page' ? 'page' : 'article')}
            className="px-3 py-1.5 min-h-[36px] rounded border border-[var(--border-active)] bg-[var(--bg-surface)] hover:bg-[var(--accent-primary)] text-[var(--accent-text)] hover:text-[#F7F3EA] text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>{mode === 'page' ? 'افزودن برگه' : 'افزودن نوشته'}</span>
          </button>

          {onOpenBatchCoverStudio && mode !== 'page' && (
            <button
              type="button"
              onClick={() => onOpenBatchCoverStudio()}
              className="px-3 py-1.5 min-h-[36px] rounded border border-[var(--border-color)] hover:border-[var(--border-active)] bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>طراحی کاور گروهی</span>
            </button>
          )}
        </div>

        {/* Live Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={mode === 'page' ? 'جستجوی برگه...' : 'جستجوی نوشته...'}
            className="w-full pr-8 pl-3 py-1.5 min-h-[36px] rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
          />
        </div>
      </div>

      {/* WordPress Status Sub-nav links (همه | منتشرشده | پیش‌نویس) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[var(--text-muted)] tabular-nums">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`cursor-pointer hover:text-[var(--text-main)] ${
              statusFilter === 'all' ? 'font-bold text-[var(--text-main)]' : 'text-[var(--accent-text)]'
            }`}
          >
            همه ({counts.all.toLocaleString('fa-IR')})
          </button>
          <span aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => setStatusFilter('PUBLISHED')}
            className={`cursor-pointer hover:text-[var(--text-main)] ${
              statusFilter === 'PUBLISHED' ? 'font-bold text-[var(--text-main)]' : 'text-[var(--accent-text)]'
            }`}
          >
            منتشرشده ({counts.published.toLocaleString('fa-IR')})
          </button>
          <span aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => setStatusFilter('DRAFT')}
            className={`cursor-pointer hover:text-[var(--text-main)] ${
              statusFilter === 'DRAFT' ? 'font-bold text-[var(--text-main)]' : 'text-[var(--accent-text)]'
            }`}
          >
            پیش‌نویس ({counts.draft.toLocaleString('fa-IR')})
          </button>
        </div>

        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
          {filteredDocuments.length.toLocaleString('fa-IR')} مورد
        </span>
      </div>

      {/* WordPress List Table */}
      {loading ? (
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="px-4 py-3.5 flex items-center justify-between gap-4 animate-pulse">
              <div className="h-3.5 w-1/3 rounded bg-[var(--bg-card)]" />
              <div className="h-3 w-24 rounded bg-[var(--bg-card)]" />
              <div className="h-3 w-20 rounded bg-[var(--bg-card)]" />
            </div>
          ))}
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="p-10 text-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3">
          <div className="text-sm font-bold text-[var(--text-main)]">موردی یافت نشد</div>
          <p className="text-xs text-[var(--text-muted)]">
            {searchQuery.trim()
              ? 'با تغییر عبارت جستجو یا فیلتر وضعیت دوباره امتحان کنید.'
              : 'اولین سند خود را با ساختار بلوکی گوتنبرگ بسازید.'}
          </p>
          <button
            type="button"
            onClick={() => onCreateNew(mode === 'page' ? 'page' : 'article')}
            className="px-4 py-2 rounded bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-semibold cursor-pointer"
          >
            + ایجاد {mode === 'page' ? 'برگه جدید' : 'نوشته جدید'}
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                  <th className="py-2.5 px-3.5 font-semibold">عنوان</th>
                  {mode === 'all' && <th className="py-2.5 px-3 font-semibold">نوع</th>}
                  <th className="py-2.5 px-3 font-semibold">نویسنده</th>
                  <th className="py-2.5 px-3 font-semibold">مسیر (Slug)</th>
                  <th className="py-2.5 px-3 font-semibold">ساختار</th>
                  <th className="py-2.5 px-3 font-semibold">وضعیت و تاریخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {filteredDocuments.map((doc) => {
                  const words = derivePlainTextFromBlocks(doc.blocks).split(/\s+/).filter(Boolean).length;
                  const publicPath = `/${doc.kind === 'article' ? 'blog' : 'page'}/${doc.slug}`;
                  return (
                    <tr
                      key={doc.id}
                      className="group hover:bg-[var(--bg-card-hover)]/35 transition-colors align-top"
                    >
                      <td className="py-3 px-3.5 max-w-md">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditDocument(doc, 'editor')}
                            className="font-bold text-[var(--text-main)] hover:text-[var(--accent-text)] text-right cursor-pointer"
                          >
                            {doc.title}
                          </button>
                          {doc.status === 'DRAFT' && (
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              — پیش‌نویس
                            </span>
                          )}
                          {doc.noindex && (
                            <span className="text-[11px] text-[var(--text-muted)]">— noindex</span>
                          )}
                        </div>

                        {/* Classic WordPress Row Hover Actions */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] opacity-85 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => onEditDocument(doc, 'editor')}
                            className="text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>ویرایش</span>
                          </button>
                          <span aria-hidden="true">|</span>
                          <button
                            type="button"
                            onClick={() => onEditDocument(doc, 'preview')}
                            className="hover:text-[var(--text-main)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>پیش‌نمایش</span>
                          </button>
                          {onOpenBatchCoverStudio && doc.kind === 'article' && (
                            <>
                              <span aria-hidden="true">|</span>
                              <button
                                type="button"
                                onClick={() => onOpenBatchCoverStudio(doc)}
                                className="hover:text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Layers className="w-3 h-3" />
                                <span>طراحی کاور</span>
                              </button>
                            </>
                          )}
                          {onOpenAudioStudio && doc.kind === 'article' && (
                            <>
                              <span aria-hidden="true">|</span>
                              <button
                                type="button"
                                onClick={() => onOpenAudioStudio(doc)}
                                className="hover:text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Headphones className="w-3 h-3" />
                                <span>{doc.podcastAudioUrl ? 'ویرایش پادکست' : 'ساخت پادکست'}</span>
                              </button>
                            </>
                          )}
                          <span aria-hidden="true">|</span>
                          <button
                            type="button"
                            onClick={() => handleCopyPath(doc)}
                            className="hover:text-[var(--text-main)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedSlugId === doc.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-400">کپی شد</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>کپی پیوند</span>
                              </>
                            )}
                          </button>
                          {doc.status === 'PUBLISHED' && (
                            <>
                              <span aria-hidden="true">|</span>
                              <a
                                href={publicPath}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-[var(--text-main)] hover:underline inline-flex items-center gap-1"
                              >
                                <span>نمایش عمومی</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </>
                          )}
                        </div>
                      </td>

                      {mode === 'all' && (
                        <td className="py-3 px-3 text-[var(--text-secondary)] whitespace-nowrap">
                          {doc.kind === 'article' ? 'نوشته' : 'برگه'}
                        </td>
                      )}

                      <td className="py-3 px-3 text-[var(--text-secondary)] whitespace-nowrap">
                        {doc.author || 'تیم گُردیه'}
                      </td>

                      <td className="py-3 px-3 font-mono text-[11px] text-[var(--accent-text)] whitespace-nowrap" dir="ltr">
                        {publicPath}
                      </td>

                      <td className="py-3 px-3 text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {doc.blocks.length.toLocaleString('fa-IR')} بلوک · {words.toLocaleString('fa-IR')} کلمه
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="space-y-0.5 tabular-nums">
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                              doc.status === 'PUBLISHED'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {doc.status === 'PUBLISHED' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{doc.status === 'PUBLISHED' ? 'منتشرشده' : 'پیش‌نویس'}</span>
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {formatDate(doc.updatedAt)} · نسخه {doc.version}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
