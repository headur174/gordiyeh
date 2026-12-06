import React from 'react';
import {
  ArrowDownUp,
  LayoutGrid,
  List,
  Filter,
  ChevronDown,
} from 'lucide-react';

export type SortOption =
  | 'relevant'
  | 'views'
  | 'newest'
  | 'bestseller'
  | 'price_asc'
  | 'price_desc'
  | 'discount'
  | 'fastest';

interface ProductSortBarProps {
  totalCount: number;
  currentSort: SortOption;
  onSortChange: (sort: SortOption) => void;
  viewMode?: 'grid' | 'list';
  onViewModeChange?: (mode: 'grid' | 'list') => void;
  onOpenMobileFilters?: () => void;
  activeFiltersCount?: number;
}

const SORT_TABS: { id: SortOption; label: string }[] = [
  { id: 'relevant', label: 'مرتبط‌ترین' },
  { id: 'bestseller', label: 'منتخب گُردیه' },
  { id: 'newest', label: 'جدیدترین' },
  { id: 'discount', label: 'بیشترین تخفیف' },
  { id: 'price_asc', label: 'ارزان‌ترین' },
  { id: 'price_desc', label: 'گران‌ترین' },
  { id: 'fastest', label: 'سریع‌ترین ارسال' },
];

export const ProductSortBar: React.FC<ProductSortBarProps> = ({
  totalCount,
  currentSort,
  onSortChange,
  viewMode,
  onViewModeChange,
  onOpenMobileFilters,
  activeFiltersCount = 0,
}) => {
  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-[var(--text-main)] transition-colors shadow-sm">
      {/* Mobile / Tablet Single-Row Controls: Filter Button + Dropdown Sort Side-by-Side (< lg) */}
      <div className="flex lg:hidden items-center justify-between gap-2 w-full">
        {onOpenMobileFilters && (
          <button
            type="button"
            onClick={onOpenMobileFilters}
            className="shrink-0 px-3 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[var(--text-main)] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>فیلترها</span>
            {activeFiltersCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] text-[10px] flex items-center justify-center tabular-nums font-bold">
                {activeFiltersCount}
              </span>
            )}
          </button>
        )}

        <div className="relative flex-1 min-w-0">
          <ArrowDownUp className="w-3.5 h-3.5 text-[var(--accent-primary)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            aria-label="مرتب‌سازی محصولات"
            value={currentSort}
            onChange={(e) => onSortChange(e.target.value as SortOption)}
            className="w-full appearance-none pl-7 pr-8 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-xs font-bold text-[var(--text-main)] outline-none cursor-pointer truncate"
          >
            {SORT_TABS.map((tab) => (
              <option key={tab.id} value={tab.id}>
                مرتب‌سازی: {tab.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Desktop Sort Tabs (>= lg) */}
      <div className="hidden lg:flex items-center gap-2 overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] pl-2 border-l border-[var(--border-color)] whitespace-nowrap">
          <ArrowDownUp className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span className="font-bold">مرتب‌سازی:</span>
        </div>

        {SORT_TABS.map((tab) => {
          const isActive = currentSort === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSortChange(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm font-bold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Product counter & view switcher */}
      <div className="flex items-center justify-between lg:justify-end gap-4 w-full lg:w-auto pt-2 lg:pt-0 border-t lg:border-t-0 border-[var(--border-color)]">
        <div className="text-xs text-[var(--text-muted)] tabular-nums">
          <span className="text-[var(--text-main)] font-bold">{totalCount}</span> کالا
        </div>

        {onViewModeChange && (
          <div className="flex items-center gap-1 bg-[var(--bg-main)] p-1 rounded-xl border border-[var(--border-color)]">
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-active)] shadow'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
              title="نمایش شبکه‌ای"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-active)] shadow'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
              title="نمایش سطری"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
