import React, { useEffect, useState } from 'react';
import {
  Truck,
  ShoppingBag,
  AlertCircle,
  Eye,
  Scale,
  Clock,
  Heart,
} from 'lucide-react';
import { CanonicalProduct, Currency } from '../../types';
import { formatCurrency } from '../../utils';
import { toCanonicalProductUrl } from '../../gordiyehKit';
import { GordiyehCoverFrame } from '../cms/GordiyehCoverFrame';
import { getCustomerAuthHeaders, getSavedSupportPhone } from '../../utils/supportChatStore';

type WishlistCacheEntry = { items: Set<string>; fetchedAt: number; pending?: Promise<Set<string>> };
const wishlistCache = new Map<string, WishlistCacheEntry>();

async function loadWishlistIds(phone: string): Promise<Set<string>> {
  const cached = wishlistCache.get(phone);
  if (cached?.pending) return cached.pending;
  if (cached && Date.now() - cached.fetchedAt < 30_000) return cached.items;
  const entry: WishlistCacheEntry = cached || { items: new Set<string>(), fetchedAt: 0 };
  const pending = fetch('/api/v1/customer/commerce/wishlist', {
    headers: getCustomerAuthHeaders({}, phone),
  }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(data?.items)) {
      throw new Error(data?.error || 'wishlist_fetch_failed');
    }
    const ids = new Set<string>(data.items.map((item: any) => String(item.productId)));
    wishlistCache.set(phone, { items: ids, fetchedAt: Date.now() });
    return ids;
  }).catch((error) => {
    wishlistCache.delete(phone);
    throw error;
  });
  wishlistCache.set(phone, { ...entry, pending });
  return pending;
}

function updateWishlistCache(phone: string, productId: string, saved: boolean): void {
  const entry = wishlistCache.get(phone);
  const items = new Set(entry?.items || []);
  if (saved) items.add(productId);
  else items.delete(productId);
  wishlistCache.set(phone, { items, fetchedAt: Date.now() });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gordiyeh:wishlist-updated', { detail: { productId, saved } }));
  }
}

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\u0600-\u06FF\w\-]+/g, '')
    .replace(/\-\-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '') || 'item';
}

interface ProductCardProps {
  product: CanonicalProduct;
  currency: Currency;
  viewMode?: 'grid' | 'list';
  onSelect?: (product: CanonicalProduct) => void;
  onSelectProduct?: (product: CanonicalProduct) => void;
  onAddToCart: (product: CanonicalProduct) => void;
  isInCompare?: boolean;
  onToggleCompare?: (product: CanonicalProduct) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  currency,
  viewMode = 'grid',
  onSelect,
  onSelectProduct,
  onAddToCart,
  isInCompare = false,
  onToggleCompare,
}) => {
  const handleSelect = onSelectProduct || onSelect || (() => {});
  const [isInWishlist, setIsInWishlist] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const [wishlistMessage, setWishlistMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const phone = getSavedSupportPhone();
    if (!phone) {
      setIsInWishlist(false);
      return;
    }
    void loadWishlistIds(phone)
      .then((ids) => {
        if (!cancelled) setIsInWishlist(ids.has(product.id));
      })
      .catch(() => {});
    const onWishlistUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ productId?: string; saved?: boolean }>).detail;
      if (detail?.productId === product.id) setIsInWishlist(detail.saved === true);
    };
    window.addEventListener('gordiyeh:wishlist-updated', onWishlistUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('gordiyeh:wishlist-updated', onWishlistUpdated);
    };
  }, [product.id]);

  const handleToggleWishlist = async () => {
    if (wishlistBusy) return;
    const phone = getSavedSupportPhone();
    if (!phone) {
      setWishlistMessage('برای ذخیره علاقه‌مندی، ابتدا وارد حساب شوید.');
      return;
    }
    setWishlistBusy(true);
    setWishlistMessage(null);
    try {
      const response = await fetch(
        isInWishlist
          ? `/api/v1/customer/commerce/wishlist/${encodeURIComponent(product.id)}`
          : '/api/v1/customer/commerce/wishlist',
        {
          method: isInWishlist ? 'DELETE' : 'POST',
          headers: getCustomerAuthHeaders({ 'Content-Type': 'application/json' }, phone),
          ...(isInWishlist ? {} : { body: JSON.stringify({ productId: product.id }) }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setWishlistMessage(data?.error || 'ذخیره علاقه‌مندی انجام نشد.');
        return;
      }
      const nextSaved = !isInWishlist;
      updateWishlistCache(phone, product.id, nextSaved);
      setIsInWishlist(nextSaved);
    } catch {
      setWishlistMessage('ارتباط با فهرست علاقه‌مندی برقرار نشد.');
    } finally {
      setWishlistBusy(false);
    }
  };
  const activeOffer = product.supplierOffers?.find(o => o.id === product.selectedOfferId) || product.supplierOffers?.[0];
  const isComingSoon = product.availabilityStatus === 'COMING_SOON';
  const isOutOfStock = isComingSoon || !activeOffer || activeOffer.stock <= 0;
  const isLowStock = !isComingSoon && activeOffer && activeOffer.stock > 0 && activeOffer.stock <= 5;
  const isExpress = !isComingSoon && (activeOffer?.dispatchTimeHours || 24) <= 6;
  const discountPercent = product.discountPercent || (product.originalPrice && product.originalPrice > product.retailPrice
    ? Math.round(((product.originalPrice - product.retailPrice) / product.originalPrice) * 100)
    : 0);

  const productUrl = toCanonicalProductUrl(product.id);

  if (viewMode === 'list') {
    return (
      <div className="group bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] shadow-sm rounded-2xl p-4 transition-all flex flex-col sm:flex-row items-center gap-5">
        <a
          href={productUrl}
          onClick={(e) => {
            e.preventDefault();
            handleSelect(product);
          }}
          className="w-full sm:w-52 shrink-0 cursor-pointer block"
        >
          <GordiyehCoverFrame
            imageUrl={product.image}
            alt={product.title}
            variant="editorial"
            themePreset="emerald-studio"
            compact
            showTitleOverlay={false}
            objectFit="cover"
            aspectClassName="aspect-[4/3]"
            className="rounded-xl"
            imageClassName="group-hover:scale-105 transition-transform duration-300"
          />
        </a>

        <div className="flex-1 min-w-0 space-y-2 w-full">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--accent-primary)]">{product.brandFa || product.brand || product.category}</span>
              {discountPercent > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">{discountPercent}٪ تخفیف</span>
                </>
              )}
            </div>
            <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">{product.sku}</span>
          </div>

          <a
            href={productUrl}
            onClick={(e) => {
              e.preventDefault();
              handleSelect(product);
            }}
            className="block text-[13px] sm:text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent-primary)] transition-colors line-clamp-2 leading-[1.8]"
          >
            {product.title}
          </a>

          {product.keyFeatures && product.keyFeatures.length > 0 && (
            <div className="hidden md:flex flex-wrap gap-2 pt-1 text-xs text-[var(--text-secondary)] leading-[1.8]">
              {product.keyFeatures.slice(0, 2).map((feat, idx) => (
                <span key={idx}>{idx > 0 ? `· ${feat}` : feat}</span>
              ))}
            </div>
          )}
        </div>

        <div className="sm:border-r border-[var(--border-color)] sm:pr-5 flex flex-col items-end justify-between self-stretch gap-3 w-full sm:w-56">
          <div className="text-left w-full space-y-1">
            {product.originalPrice && product.originalPrice > product.retailPrice && (
              <div className="text-xs text-[var(--text-muted)] line-through tabular-nums">
                {formatCurrency(product.originalPrice, currency)}
              </div>
            )}
            <div className="text-[15px] sm:text-base font-bold text-[var(--text-main)] tabular-nums leading-[1.65]">
              {formatCurrency(product.retailPrice, currency)}
            </div>
            {isLowStock && (
              <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                <span>فقط {activeOffer?.stock} عدد مونده</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => (isComingSoon ? handleSelect(product) : onAddToCart(product))}
              disabled={!isComingSoon && isOutOfStock}
              className={`flex-1 py-2 px-4 rounded-full text-xs font-bold transition-all flex items-center justify-center gap-1.5 min-h-[40px] ${
                isComingSoon
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/40 cursor-pointer'
                  : isOutOfStock
                  ? 'bg-[var(--bg-card)] text-[var(--text-muted)] cursor-not-allowed border border-[var(--border-color)]'
                  : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] shadow-sm'
              }`}
            >
              {isComingSoon ? <Clock className="w-3.5 h-3.5" /> : <ShoppingBag className="w-3.5 h-3.5" />}
              <span>{isComingSoon ? 'به‌زودی · خبرم کن' : isOutOfStock ? 'ناموجوده' : 'افزودن به سبد'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleWishlist()}
              disabled={wishlistBusy}
              title={wishlistMessage || (isInWishlist ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها')}
              aria-label={wishlistMessage || (isInWishlist ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها')}
              className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${isInWishlist ? 'bg-rose-500/10 border-rose-500 text-rose-600' : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)] hover:text-rose-600'}`}
            >
              <Heart className="w-4 h-4" fill={isInWishlist ? 'currentColor' : 'none'} />
            </button>
            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(product)}
                title={isInCompare ? 'حذف از مقایسه' : 'افزودن به مقایسه'}
                aria-label={isInCompare ? 'حذف از مقایسه' : 'افزودن به مقایسه'}
                className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  isInCompare
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] text-[var(--text-muted)] hover:border-[var(--border-active)] hover:text-[var(--text-main)]'
                }`}
              >
                <Scale className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Grid View — 10/10 Clean Persian Gadget Retail Card
  const shortSpecs = (product.keyFeatures || [])
    .slice(0, 2)
    .map((f) => f.split('(')[0].split(':')[0].trim())
    .filter(Boolean);

  return (
    <div className="group bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] rounded-2xl p-3.5 shadow-sm hover:shadow-[var(--shadow-glow)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between h-full">
      <div>
        {/* 1. Branded Signature Photo Stage (full-bleed 4:3 with open gallery frame) */}
        <div className="relative mb-3">
          <a
            href={productUrl}
            onClick={(e) => {
              e.preventDefault();
              handleSelect(product);
            }}
            className="block w-full cursor-pointer"
          >
            <GordiyehCoverFrame
              imageUrl={product.image}
              alt={product.title}
              variant="editorial"
              themePreset="emerald-studio"
              compact
              showTitleOverlay={false}
              objectFit="cover"
              aspectClassName="aspect-[4/3]"
              className="rounded-xl"
              imageClassName="group-hover:scale-105 transition-transform duration-300"
            />
          </a>

          {isComingSoon ? (
            <span className="absolute bottom-4 right-4 z-20 px-2.5 py-0.5 rounded-full bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-sm pointer-events-none">
              <Clock className="w-3 h-3" aria-hidden="true" />
              <span>به‌زودی</span>
            </span>
          ) : discountPercent > 0 ? (
            <span className="absolute bottom-4 right-4 z-20 px-2.5 py-0.5 rounded-full bg-[var(--accent-primary)] text-white text-[11px] font-bold tabular-nums shadow-sm pointer-events-none">
              {discountPercent}٪ تخفیف
            </span>
          ) : isExpress ? (
            <span className="absolute bottom-4 right-4 z-20 px-2.5 py-0.5 rounded-full bg-[var(--bg-glass)] border border-[var(--border-color)] text-[var(--text-main)] text-[11px] font-medium inline-flex items-center gap-1 backdrop-blur-sm pointer-events-none">
              <Truck className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              <span>ارسال سریع</span>
            </span>
          ) : null}

          <div className="absolute top-4 left-4 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => handleSelect(product)}
              className="w-8 h-8 rounded-full bg-[var(--bg-glass)] backdrop-blur-sm border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center opacity-85 group-hover:opacity-100 transition-all cursor-pointer"
              title={`مشاهده ${product.title}`}
              aria-label={`مشاهده جزئیات ${product.title}`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void handleToggleWishlist()}
              disabled={wishlistBusy}
              className={`w-8 h-8 rounded-full backdrop-blur-sm border flex items-center justify-center transition-all cursor-pointer disabled:opacity-50 ${isInWishlist ? 'bg-rose-500 text-white border-rose-500' : 'bg-[var(--bg-glass)] border-[var(--border-color)] text-[var(--text-main)] hover:text-rose-600'}`}
              title={isInWishlist ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
              aria-label={isInWishlist ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
            >
              <Heart className="w-3.5 h-3.5" fill={isInWishlist ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
            {onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(product)}
                className={`w-8 h-8 rounded-full backdrop-blur-sm border flex items-center justify-center transition-all cursor-pointer ${
                  isInCompare
                    ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[#F7F3EA] opacity-100 shadow-sm'
                    : 'bg-[var(--bg-glass)] border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] opacity-85 group-hover:opacity-100'
                }`}
                title={isInCompare ? 'توی لیست مقایسه‌ست' : 'افزودن به مقایسه'}
                aria-label={isInCompare ? `حذف ${product.title} از مقایسه` : `افزودن ${product.title} به مقایسه`}
              >
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 2. Brand + Visible Swatches Row */}
        <div className="flex items-center justify-between gap-2 px-0.5 mb-1.5">
          <span className="text-[11px] font-bold text-[var(--accent-text)] truncate">
            {product.brandFa || product.brand || product.category}
          </span>

          {product.colors && product.colors.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0" aria-label="رنگ‌های موجود">
              {product.colors.slice(0, 4).map((c) => (
                <span
                  key={c.name}
                  title={c.name}
                  style={{ backgroundColor: c.hex }}
                  className="w-3.5 h-3.5 rounded-full border border-[var(--border-color)] ring-1 ring-inset ring-black/15 inline-block shadow-xs"
                />
              ))}
              {product.colors.length > 4 && (
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  +{product.colors.length - 4}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 3. Balanced 2-Line Title */}
        <a
          href={productUrl}
          onClick={(e) => {
            e.preventDefault();
            handleSelect(product);
          }}
          className="block px-0.5 text-[13px] sm:text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors cursor-pointer line-clamp-2 leading-[1.8] min-h-[3.1rem]"
        >
          {product.title}
        </a>

        {/* 4. Concise 2 Key Specs (Readable Text Meta) */}
        {shortSpecs.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mt-2 px-0.5">
            {shortSpecs.map((spec, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11px] font-medium text-[var(--text-secondary)] truncate max-w-[138px]"
                title={spec}
              >
                {spec}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 5. Aligned Price & Primary Add-to-Cart Bar */}
      <div className="pt-3 mt-3 border-t border-[var(--border-color)] space-y-2.5 px-0.5">
        <div className="flex items-center justify-between gap-2 min-h-[36px]">
          <div>
            {isLowStock ? (
              <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium tabular-nums">
                فقط {activeOffer?.stock} عدد مونده
              </div>
            ) : isExpress && discountPercent > 0 ? (
              <span className="text-[11px] text-[var(--text-secondary)] inline-flex items-center gap-1 font-medium">
                <Truck className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>ارسال سریع</span>
              </span>
            ) : null}
          </div>

          <div className="text-left mr-auto">
            {product.originalPrice && product.originalPrice > product.retailPrice && (
              <div className="text-[11px] text-[var(--text-muted)] line-through tabular-nums">
                {formatCurrency(product.originalPrice, currency)}
              </div>
            )}
            <div className="text-[15px] sm:text-base font-bold text-[var(--text-main)] tabular-nums leading-[1.5]">
              {formatCurrency(product.retailPrice, currency)}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (isComingSoon ? handleSelect(product) : onAddToCart(product))}
          disabled={!isComingSoon && isOutOfStock}
          aria-label={
            isComingSoon
              ? `${product.title} به‌زودی موجود می‌شود؛ برای ثبت خبرم کن کلیک کنید`
              : isOutOfStock
              ? `${product.title} در حال حاضر ناموجود است`
              : `افزودن ${product.title} به سبد خرید با قیمت ${formatCurrency(product.retailPrice, currency)}`
          }
          className={`w-full min-h-[40px] py-2 px-3 rounded-full text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
            isComingSoon
              ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/40'
              : isOutOfStock
              ? 'bg-[var(--bg-card)] text-[var(--text-muted)] cursor-not-allowed border border-[var(--border-color)]'
              : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-white shadow-sm'
          }`}
        >
          {isComingSoon ? (
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{isComingSoon ? 'به‌زودی · خبرم کن' : isOutOfStock ? 'ناموجوده' : 'افزودن به سبد'}</span>
        </button>
      </div>
    </div>
  );
};
