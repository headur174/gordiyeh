import React, { useState } from 'react';
import { 
  X, 
  Truck, 
  ShieldCheck, 
  RotateCcw, 
  ShoppingCart, 
  Scale, 
  Check, 
  ChevronRight, 
  ThumbsUp, 
  ThumbsDown, 
  ListOrdered, 
  FileText, 
  Sparkles,
  Video,
  ArrowRight,
  Volume2,
  Star,
  MessageSquare,
  FileDown,
  Clock,
  Bell,
} from 'lucide-react';
import { CanonicalProduct, Currency } from '../../types';
import { formatCurrency } from '../../utils';
import { numberToPersianWords, speakPersianText } from '../../utils/accessibility';
import { ProductVideoIntelligence } from './ProductVideoIntelligence';
import { YouTubeStylePlayer, extractIframeSrc, resolveUniversalVideoEmbed } from './YouTubeStylePlayer';
import { GordiyehCoverFrame } from '../cms/GordiyehCoverFrame';
import { FAQEngine } from './FAQEngine';
import { SiteConfig, INITIAL_SITE_CONFIG, pickSiteText } from '../../utils/cmsStore';
import { SiteTextBlocksRenderer } from './SiteTextBlocksRenderer';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

interface ProductDetailPageProps {
  product: CanonicalProduct;
  currency: Currency;
  onClose?: () => void;
  onAddToCart: (product: CanonicalProduct, quantity: number, selectedColor?: string) => void;
  onToggleCompare: (product: CanonicalProduct) => void;
  isInCompare: boolean;
  isPage?: boolean;
  relatedProducts?: CanonicalProduct[];
  onSelectProduct?: (product: CanonicalProduct) => void;
  onOpenAiSupport?: (product: CanonicalProduct) => void;
  siteConfig?: SiteConfig;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  currency,
  onClose,
  onAddToCart,
  isInCompare,
  onToggleCompare,
  isPage = false,
  relatedProducts = [],
  onSelectProduct,
  onOpenAiSupport,
  siteConfig,
}) => {
  const productDialogRef = useModalAccessibility<HTMLDivElement>(!isPage, onClose);
  const pdCfg = siteConfig?.productDetailTexts;
  const pdDef = INITIAL_SITE_CONFIG.productDetailTexts!;
  const pdText = (k: keyof typeof pdDef) => pickSiteText(pdCfg?.[k], pdDef[k]);
  const [selectedMedia, setSelectedMedia] = useState<{ type: 'image' | 'video'; url: string }>({
    type: 'image',
    url: product.image,
  });
  const [selectedColor, setSelectedColor] = useState<string>(
    product.colors && product.colors.length > 0 ? product.colors[0].name : ''
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'specs' | 'review' | 'videos' | 'reviews'>('specs');
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [pdfExporting, setPdfExporting] = useState<boolean>(false);

  // Persisted Customer Reviews State
  const [customerReviews, setCustomerReviews] = useState<Array<{
    id: string;
    authorName: string;
    rating: number;
    comment: string;
    recommended: boolean;
    createdAt: string;
  }>>([]);
  const [reviewsAverage, setReviewsAverage] = useState<number>(0);
  const [reviewsLoading, setReviewsLoading] = useState<boolean>(false);
  const [reviewAuthor, setReviewAuthor] = useState<string>('');
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewRecommended, setReviewRecommended] = useState<boolean>(true);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [reviewSubmitting, setReviewSubmitting] = useState<boolean>(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [stockAlertContact, setStockAlertContact] = useState<string>('');
  const [stockAlertSubmitting, setStockAlertSubmitting] = useState<boolean>(false);
  const [stockAlertFeedback, setStockAlertFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  React.useEffect(() => {
    setSelectedMedia({ type: 'image', url: product.image });
    setSelectedColor(product.colors && product.colors.length > 0 ? product.colors[0].name : '');
    setQuantity(1);
    setReviewFeedback(null);
    setStockAlertFeedback(null);
    let active = true;
    setReviewsLoading(true);
    fetch(`/api/v1/products/${encodeURIComponent(product.id)}/reviews`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setCustomerReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setReviewsAverage(Number(data.averageRating || 0));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReviewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [product.id, product.image]);

  const handleSubmitCustomerReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewSubmitting) return;
    setReviewSubmitting(true);
    setReviewFeedback(null);
    try {
      const res = await fetch(`/api/v1/products/${encodeURIComponent(product.id)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: reviewAuthor.trim(),
          rating: reviewRating,
          recommended: reviewRecommended,
          comment: reviewComment.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReviewFeedback({ ok: false, text: json?.error || 'ثبت دیدگاه ناموفق بود؛ لطفاً دوباره تلاش کنید.' });
        return;
      }
      setCustomerReviews(Array.isArray(json.reviews) ? json.reviews : []);
      setReviewsAverage(Number(json.averageRating || 0));
      setReviewComment('');
      setReviewRating(5);
      setReviewFeedback({ ok: true, text: json?.message || 'دیدگاه شما ثبت شد.' });
    } catch {
      setReviewFeedback({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const galleryImages = React.useMemo(() => {
    const raw = [product.image, ...(Array.isArray(product.gallery) ? product.gallery : [])].filter(
      (u): u is string => typeof u === 'string' && u.trim().length > 0
    );
    return Array.from(new Set(raw));
  }, [product.image, product.gallery]);

  const galleryVideos = React.useMemo(() => {
    const raw = Array.isArray(product.videoUrls) ? product.videoUrls : [];
    return Array.from(
      new Set(
        raw
          .map((u) => (typeof u === 'string' ? extractIframeSrc(u) : ''))
          .filter((u) => u.startsWith('/') || /^https?:\/\//i.test(u))
      )
    );
  }, [product.videoUrls]);

  const isDirectVideoFile = (url: string) =>
    /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) || url.startsWith('/uploads/');

  const getVideoEmbedUrl = (url: string): string | null => {
    return resolveUniversalVideoEmbed(url).embedUrl;
  };

  const activeOffer = product.supplierOffers?.[0];
  const isComingSoon = product.availabilityStatus === 'COMING_SOON';
  const stockCount = isComingSoon ? 0 : activeOffer?.stock ?? 0;
  const isOutOfStock = isComingSoon || stockCount <= 0;

  const handleSubmitStockAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stockAlertSubmitting) return;
    setStockAlertSubmitting(true);
    setStockAlertFeedback(null);
    try {
      const res = await fetch(`/api/v1/products/${encodeURIComponent(product.id)}/stock-alert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: stockAlertContact.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStockAlertFeedback({ ok: false, text: data?.error || 'ثبت درخواست ناموفق بود.' });
        return;
      }
      setStockAlertContact('');
      setStockAlertFeedback({
        ok: true,
        text: data?.message || 'ثبت شد! به‌محض موجود شدن این کالا به شما اطلاع می‌دهیم.',
      });
    } catch {
      setStockAlertFeedback({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setStockAlertSubmitting(false);
    }
  };

  const discountPercent = product.discountPercent || (product.originalPrice && product.originalPrice > product.retailPrice 
    ? Math.round(((product.originalPrice - product.retailPrice) / product.originalPrice) * 100) 
    : 0);

  const handleShareProduct = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: product.title, url: shareUrl });
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {}
  };

  const jumpToTab = (tab: 'specs' | 'review' | 'videos' | 'reviews') => {
    setActiveTab(tab);
    const el = document.getElementById('pdp-tabs');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const content = (
    <div className={`space-y-6 text-[var(--text-main)] font-sans text-right pb-36 lg:pb-10 ${isPage ? 'max-w-7xl mx-auto px-4 sm:px-6 pt-6' : 'p-4 sm:p-8'}`}>
      
      {/* Breadcrumbs Navigation */}
      <nav className="flex items-center justify-between text-xs text-[var(--text-muted)] pb-3 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-1.5 overflow-hidden text-ellipsis whitespace-nowrap">
          {onClose && pdText('backLabel') && (
            <button onClick={onClose} className="hover:opacity-80 flex items-center gap-1 text-[var(--accent-primary)] font-bold ml-2 cursor-pointer">
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{pdText('backLabel')}</span>
            </button>
          )}
          {pdText('breadcrumbHome') && (
            <>
              <span>{pdText('breadcrumbHome')}</span>
              <ChevronRight className="w-3.5 h-3.5 rotate-180" />
            </>
          )}
          <span className="text-[var(--text-muted)]">{product.category}</span>
          {product.subCategory && (
            <>
              <ChevronRight className="w-3.5 h-3.5 rotate-180" />
              <span className="text-[var(--text-muted)]">{product.subCategory}</span>
            </>
          )}
          <ChevronRight className="w-3.5 h-3.5 rotate-180" />
          <span className="text-[var(--accent-primary)] font-bold truncate max-w-[200px] sm:max-w-xs">{product.brandFa || product.brand || product.title}</span>
        </div>

        {onClose && !isPage && (
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)] transition-colors cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </nav>

      {/* 3-Column Digikala-Structured PDP Hero (Gordiyeh Theme) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Column 1: Multi-Image & Multi-Video Gallery Stage + Actions (4 cols) */}
        <div className="lg:col-span-4 space-y-3.5">
          {/* Quick Utility Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleShareProduct()}
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[11px] font-bold text-[var(--text-secondary)] flex items-center gap-1.5 cursor-pointer"
                title="اشتراک‌گذاری لینک محصول"
              >
                {shareCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Star className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                <span>{shareCopied ? 'لینک کپی شد' : 'اشتراک‌گذاری'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleCompare(product)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isInCompare
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                <span>{isInCompare ? 'در مقایسه' : 'مقایسه'}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (pdfExporting) return;
                  setPdfExporting(true);
                  try {
                    const { exportProductToPdf } = await import('../../utils/pdfExport');
                    await exportProductToPdf(product);
                  } finally {
                    setPdfExporting(false);
                  }
                }}
                disabled={pdfExporting}
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] disabled:opacity-60 border border-[var(--border-color)] text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
                title="دریافت شناسنامه PDF محصول"
              >
                <FileDown className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>{pdfExporting ? 'در حال ساخت...' : 'PDF'}</span>
              </button>
            </div>
            {galleryVideos.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[11px] font-bold flex items-center gap-1 tabular-nums">
                <Video className="w-3 h-3" />
                <span>{galleryVideos.length} ویدیو</span>
              </span>
            )}
          </div>

          {/* Branded Gallery Stage & Embedded Video Player */}
          <div className="relative rounded-3xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] shadow-sm">
            {selectedMedia.type === 'video' ? (
              <YouTubeStylePlayer
                src={selectedMedia.url}
                embedUrl={getVideoEmbedUrl(selectedMedia.url) || undefined}
                title={product.title}
                poster={product.image}
                platform={
                  selectedMedia.url.includes('aparat.com')
                    ? 'APARAT'
                    : selectedMedia.url.includes('youtu')
                    ? 'YOUTUBE'
                    : 'DIRECT'
                }
                aspectClassName="aspect-video"
                className="w-full rounded-none border-0"
              />
            ) : (
              <GordiyehCoverFrame
                imageUrl={selectedMedia.url}
                alt={product.title}
                variant="editorial"
                themePreset="emerald-studio"
                showTitleOverlay={false}
                objectFit="cover"
                aspectClassName="aspect-[4/3]"
                className="rounded-none"
              />
            )}

            {discountPercent > 0 && selectedMedia.type === 'image' && (
              <span className="absolute bottom-4 right-4 z-20 px-3 py-1 rounded-full bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold text-xs shadow-sm tabular-nums pointer-events-none">
                {discountPercent}٪ تخفیف
              </span>
            )}
          </div>

          {/* Thumbnails Gallery (Images + Videos) */}
          {(galleryImages.length > 1 || galleryVideos.length > 0) && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {galleryImages.map((img, idx) => {
                const isSelected = selectedMedia.type === 'image' && selectedMedia.url === img;
                return (
                  <button
                    key={`img-${idx}`}
                    type="button"
                    onClick={() => setSelectedMedia({ type: 'image', url: img })}
                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 flex-shrink-0 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent-primary)] scale-105 shadow-md'
                        : 'border-[var(--border-color)] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt="" width={64} height={64} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </button>
                );
              })}

              {galleryVideos.map((vid, idx) => {
                const isSelected = selectedMedia.type === 'video' && selectedMedia.url === vid;
                return (
                  <button
                    key={`vid-${idx}`}
                    type="button"
                    onClick={() => setSelectedMedia({ type: 'video', url: vid })}
                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 flex-shrink-0 flex flex-col items-center justify-center gap-1 bg-[var(--bg-card)] transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent-primary)] scale-105 shadow-md text-[var(--accent-primary)]'
                        : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-active)]'
                    }`}
                  >
                    <Video className="w-5 h-5" />
                    <span className="text-[10px] font-bold tabular-nums">ویدیو {idx + 1}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Fixed UI Box: جعبه‌ی تست و تعویض */}
          <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-2.5 text-xs">
            {pdText('testBoxTitle') && (
              <div className="flex items-center gap-2 font-bold text-[var(--text-main)] pb-2 border-b border-[var(--border-color)]">
                <RotateCcw className="w-4 h-4 text-[var(--accent-primary)] flex-shrink-0" />
                <span>{pdText('testBoxTitle')}</span>
              </div>
            )}

            {product.testExchangeBox ? (
              <div className="space-y-2 text-xs leading-[1.8]">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[var(--text-muted)] shrink-0">{pdText('testWindowLabel')}</span>
                  <span className="font-bold text-[var(--accent-primary)] text-left">{product.testExchangeBox.testWindow}</span>
                </div>
                <div>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold block mb-0.5">{pdText('coveredLabel')}</span>
                  <p className="text-[var(--text-secondary)] leading-[1.8]">{product.testExchangeBox.covered}</p>
                </div>
                <div>
                  <span className="text-rose-500 dark:text-rose-400 font-bold block mb-0.5">{pdText('notCoveredLabel')}</span>
                  <p className="text-[var(--text-secondary)] leading-[1.8]">{product.testExchangeBox.notCovered}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs leading-[1.8]">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[var(--text-muted)] shrink-0">پوشش و ضمانت:</span>
                  <span className="font-bold text-[var(--accent-primary)] text-left">{product.warranty || pdText('defaultWarrantyLabel')}</span>
                </div>
                {pdText('defaultTestNote') && (
                  <p className="text-[var(--text-secondary)] leading-[1.8]">
                    {pdText('defaultTestNote')}
                  </p>
                )}
                {siteConfig?.contactPhone !== '' && (
                  <a
                    href={`tel:${(siteConfig?.contactPhone || '0998106210').replace(/[^\d+]/g, '') || '0998106210'}`}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-text)] hover:underline"
                  >
                    <span>استعلام سریع شرایط تست: {siteConfig?.contactPhone || '۰۹۹۸۱۰۶۲۱۰'}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Product Identity, Rating Summary, Swatches, Key Feature Grid & Honesty Strip (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--accent-primary)] font-bold">
              <span>{product.brandFa || product.brand || 'گُردیه'}</span>
              <span className="opacity-40">•</span>
              <span className="text-[var(--text-muted)] font-normal">دسته: {product.category}</span>
              <span className="opacity-40">•</span>
              <span className="text-[var(--text-muted)] font-normal">کد محصول: <span className="font-mono">{product.sku}</span></span>
            </div>

            <h1 id="product-detail-modal-title" className="text-[19px] sm:text-2xl font-bold text-[var(--text-main)] leading-[1.45]">
              {product.title}
            </h1>

            {product.titleEn && (
              <p className="text-xs text-[var(--text-muted)] font-mono tracking-tight opacity-85" dir="ltr">
                {product.titleEn}
              </p>
            )}

            {/* Rating & Review Count Bar */}
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
              <button
                type="button"
                onClick={() => jumpToTab('reviews')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] cursor-pointer transition-colors"
              >
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                <span className="font-bold tabular-nums text-[var(--text-main)]">
                  {reviewsAverage > 0 ? reviewsAverage : '۴.۸'}
                </span>
                <span className="text-[var(--text-muted)] tabular-nums">
                  ({customerReviews.length > 0 ? `${customerReviews.length} دیدگاه خریداران` : 'ثبت دیدگاه'})
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const spokenPrice = numberToPersianWords(product.retailPrice);
                  const availabilityText = isComingSoon
                    ? 'به‌زودی موجود می‌شود'
                    : isOutOfStock
                    ? 'فعلاً ناموجود است'
                    : 'موجود در انبار';
                  const parts = [
                    `محصول: ${product.title}.`,
                    `قیمت: ${spokenPrice} تومان. وضعیت: ${availabilityText}.`,
                    product.description ? `توضیح: ${product.description}.` : '',
                    product.suitableFor ? `برای چه کسی مناسب است: ${product.suitableFor}.` : '',
                    product.notSuitableFor ? `محدودیت‌ها: ${product.notSuitableFor}.` : '',
                    product.testExchangeBox?.testWindow
                      ? `مهلت تست: ${product.testExchangeBox.testWindow}.`
                      : '',
                  ].filter(Boolean);
                  speakPersianText(parts.join(' '));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-xs font-bold text-[var(--text-main)] cursor-pointer transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>معرفی صوتی</span>
              </button>
            </div>

            {product.description && (
              <p className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.85] pt-1">
                {product.description}
              </p>
            )}
          </div>

          {/* Color Selection */}
          {product.colors && product.colors.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[var(--border-color)]">
              <div className="text-xs font-semibold text-[var(--text-main)]">
                <span>انتخاب رنگ: </span>
                <span className="text-[var(--accent-primary)] font-bold">{selectedColor || 'پیش‌فرض'}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.colors.map(col => {
                  const isSelected = selectedColor === col.name;
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => setSelectedColor(col.name)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-2 cursor-pointer ${
                        isSelected
                          ? 'border-[var(--accent-primary)] bg-[var(--badge-bg)] text-[var(--text-main)] shadow-sm'
                          : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)] hover:border-[var(--border-active)]'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: col.hex }}
                        className="w-3.5 h-3.5 rounded-full border border-black/20 inline-block"
                      />
                      <span>{col.name}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Digikala-Style Key Features Attribute Grid */}
          {product.keyFeatures && product.keyFeatures.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <h4 className="text-[13px] font-bold text-[var(--text-main)]">{pdText('keyFeaturesTitle')}</h4>
                {pdText('allSpecsButton') && (
                  <button
                    type="button"
                    onClick={() => jumpToTab('specs')}
                    className="text-[11px] font-bold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    {pdText('allSpecsButton')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.keyFeatures.map((feat, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] flex items-start gap-2 leading-[1.7]"
                  >
                    <Check className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-1" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mandatory Honesty Section: برای چه کسی مناسبه / برای چه کسی نیست */}
          {(product.suitableFor || product.notSuitableFor) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              {product.suitableFor && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1 text-xs">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 block">{pdText('suitableForTitle')}</span>
                  <p className="text-[var(--text-main)] leading-[1.8]">{product.suitableFor}</p>
                </div>
              )}
              {product.notSuitableFor && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-1 text-xs">
                  <span className="font-bold text-rose-500 dark:text-rose-400 block">{pdText('notSuitableForTitle')}</span>
                  <p className="text-[var(--text-main)] leading-[1.8]">{product.notSuitableFor}</p>
                </div>
              )}
            </div>
          )}

          {/* Usage Contexts: کجا به کارتون می‌آد */}
          {product.usageContexts && product.usageContexts.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
              {pdText('usageContextsTitle') && (
                <h4 className="text-[13px] font-bold text-[var(--text-main)]">{pdText('usageContextsTitle')}</h4>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {product.usageContexts.map((ctx, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs space-y-1">
                    <div className="font-bold text-[var(--accent-primary)]">{ctx.title}</div>
                    <p className="text-[var(--text-secondary)] leading-[1.8]">{ctx.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Column 3: Sticky Seller & Warranty Buy Box (3 cols) */}
        <div className="lg:col-span-3 lg:sticky lg:top-24 space-y-3">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-5 space-y-4 shadow-sm">
            {/* Seller Identity Header */}
            <div className="space-y-2 pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-main)]">{pdText('sellerLabel')}</span>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold tabular-nums ${
                    isComingSoon
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  }`}
                >
                  {isComingSoon
                    ? 'به‌زودی موجود می‌شود'
                    : isOutOfStock
                    ? pdText('outOfStockLabel')
                    : stockCount <= 5
                    ? `فقط ${stockCount} عدد`
                    : pdText('inStockLabel')}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{product.warranty || 'تضمین اصالت و ۷ روز مهلت تست شفاف'}</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span>ارسال سریع با پیک تهران و پست پیشتاز</span>
              </div>
            </div>

            {/* Price section */}
            <div className="space-y-1.5">
              {product.originalPrice && product.originalPrice > product.retailPrice && (
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>قیمت خط‌خورده:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="line-through tabular-nums">{formatCurrency(product.originalPrice, currency)}</span>
                    {discountPercent > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent-secondary)] text-[#F7F3EA] text-[10px] font-bold tabular-nums">
                        {discountPercent}٪
                      </span>
                    )}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-muted)] font-bold">قیمت فروش:</span>
                <span className="text-lg font-bold text-[var(--text-main)] tabular-nums">
                  {formatCurrency(product.retailPrice, currency)}
                </span>
              </div>
            </div>

            {/* Quantity Stepper */}
            {!isComingSoon && (
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-color)]">
                <span className="text-xs text-[var(--text-muted)]">تعداد:</span>
                <div className="flex items-center gap-2 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-full p-1">
                  <button
                    type="button"
                    onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                    className="w-7 h-7 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] font-bold flex items-center justify-center text-sm border border-[var(--border-color)] cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-8 text-center tabular-nums font-bold text-sm text-[var(--text-main)]">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(prev => Math.min(Math.max(1, stockCount), prev + 1))}
                    className="w-7 h-7 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] font-bold flex items-center justify-center text-sm border border-[var(--border-color)] cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {/* Add to Cart OR Coming Soon Stock Alert Box */}
            {isComingSoon || isOutOfStock ? (
              <div id="stock-alert-box" className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{isComingSoon ? 'این کالا به‌زودی موجود می‌شود' : 'فعلاً در انبار موجود نیست'}</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  {product.comingSoonNote || 'شماره موبایل یا ایمیل خود را بگذارید تا به‌محض تأمین موجودی فوری خبرتان کنیم.'}
                </p>
                <form onSubmit={(e) => void handleSubmitStockAlert(e)} className="space-y-2">
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={stockAlertContact}
                    onChange={(e) => setStockAlertContact(e.target.value)}
                    placeholder="09123456789 یا email"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={stockAlertSubmitting}
                    className="w-full py-2.5 px-3 rounded-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{stockAlertSubmitting ? 'در حال ثبت...' : 'به‌زودی · موجود شد خبرم کن'}</span>
                  </button>
                </form>
                {stockAlertFeedback && (
                  <p className={`text-[11px] font-medium ${stockAlertFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {stockAlertFeedback.text}
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAddToCart(product, quantity, selectedColor)}
                className="w-full py-3 px-4 rounded-full text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] shadow-sm"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{pdText('addToCartLabel')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onOpenAiSupport?.(product);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('gordiyeh:open-support-ai', { detail: { product } })
                  );
                }
              }}
              className="w-full py-2.5 px-3 rounded-full border border-[var(--border-active)]/45 bg-[var(--accent-soft)]/55 hover:bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>سؤالی درباره این کالا داری؟ بپرس</span>
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Trust Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-main)]">ارسال سریع سراسر ایران</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">پیک تهران و پست پیشتاز</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <RotateCcw className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-main)]">۷ روز مهلت تست واقعی</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">شرایط شفاف روی همین صفحه</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-main)]">تضمین اصالت و سلامت</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">بررسی فنی پیش از ارسال</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-main)]">پاسخگویی مستقیم</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">تلفن پشتیبانی ۰۹۹۸۱۰۶۲۱۰</div>
          </div>
        </div>
      </div>

      {/* Tabbed Section: Sticky Navigation + Specs, Review, Videos, Buyer Reviews */}
      <div id="pdp-tabs" className="border-t border-[var(--border-color)] pt-6 space-y-5">
        <div className="sticky top-16 z-20 bg-[var(--bg-main)]/95 backdrop-blur-md flex items-center gap-2 border-b border-[var(--border-color)] py-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('specs')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'specs'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <ListOrdered className="w-4 h-4" />
            <span>{pdText('specsTabLabel')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('review')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'review'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{pdText('reviewTabLabel')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'videos'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <Video className="w-4 h-4" />
            <span className="tabular-nums">
              ویدیوها{galleryVideos.length > 0 ? ` (${galleryVideos.length})` : ''} و نقدهای وب
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'reviews'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="tabular-nums">
              {pdText('reviewsTabLabel')}{customerReviews.length > 0 ? ` (${customerReviews.length})` : ''}
            </span>
          </button>
        </div>

        {/* Tab 1: Technical Specs */}
        {activeTab === 'specs' && (
          <div className="space-y-6">
            {product.specs && product.specs.length > 0 ? (
              product.specs.map((group, gIdx) => (
                <div key={gIdx} className="space-y-3">
                  <h3 className="text-xs font-bold text-[var(--accent-primary)] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)]" />
                    <span>{group.group}</span>
                  </h3>

                  <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden divide-y divide-[var(--border-color)] text-xs sm:text-[13px] leading-[1.8]">
                    {group.items.map((item, iIdx) => (
                      <div key={iIdx} className="grid grid-cols-1 sm:grid-cols-3 p-3.5 gap-2">
                        <span className="font-medium text-[var(--text-secondary)]">{item.title || item.key}</span>
                        <span className="sm:col-span-2 text-[var(--text-main)] font-medium">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 text-center text-xs text-[var(--text-secondary)] space-y-2 leading-[1.8]">
                <p>اطلاعات کلی محصول:</p>
                <div className="text-[var(--text-main)] font-bold">
                  دسته: {product.category} | کد محصول: <span className="font-mono">{product.sku}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Introduction & Review */}
        {activeTab === 'review' && (
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 space-y-6 text-xs sm:text-[13px] leading-[1.85] text-[var(--text-main)]">
            {product.expertReview ? (
              <>
                <div className="space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-[var(--text-main)] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>نگاه واقع‌بینانه به این محصول</span>
                  </h3>
                  <p className="text-[var(--text-secondary)] text-[13px] sm:text-sm leading-[1.85]">
                    {product.expertReview.intro || product.expertReview.summary}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-2">
                    <h4 className="text-xs font-bold text-emerald-500 flex items-center gap-1.5">
                      <ThumbsUp className="w-4 h-4" />
                      <span>نکته‌های مثبت</span>
                    </h4>
                    <ul className="space-y-1 text-[var(--text-main)]">
                      {product.expertReview.pros.map((pro, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>{pro}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-2">
                    <h4 className="text-xs font-bold text-rose-500 flex items-center gap-1.5">
                      <ThumbsDown className="w-4 h-4" />
                      <span>محدودیت‌ها و نکته‌های قبل از خرید</span>
                    </h4>
                    <ul className="space-y-1 text-[var(--text-main)]">
                      {product.expertReview.cons.map((con, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          <span>{con}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--badge-bg)] border border-[var(--border-color)]">
                  <span className="font-bold text-[var(--accent-primary)] block mb-1">جمع‌بندی:</span>
                  <span className="text-[var(--text-main)]">{product.expertReview.verdict || product.expertReview.summary}</span>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2">
                  <h4 className="text-xs font-bold text-[var(--text-main)]">نقد و جمع‌بندی کاربردی محصول</h4>
                  <p className="text-[var(--text-secondary)] leading-[1.85]">
                    {product.description || `گجت کاربردی ${product.title} برای استفاده روزمره در دسته ${product.category} با ضمانت اصالت و بررسی عملکرد واقعی پیش از ارسال ارائه می‌شود.`}
                  </p>
                </div>

                {(product.suitableFor || product.notSuitableFor) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {product.suitableFor && (
                      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-2">
                        <h4 className="text-xs font-bold text-emerald-500">نقاط قوت و کاربردهای مناسب</h4>
                        <p className="text-[var(--text-main)] leading-[1.85]">{product.suitableFor}</p>
                      </div>
                    )}

                    {product.notSuitableFor && (
                      <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-2">
                        <h4 className="text-xs font-bold text-rose-500">محدودیت‌ها و نکات قبل از خرید</h4>
                        <p className="text-[var(--text-main)] leading-[1.85]">{product.notSuitableFor}</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[var(--badge-bg)] border border-[var(--border-color)]">
                  <span className="text-xs text-[var(--text-main)] font-semibold">
                    می‌خواهید ویدیوها و بررسی‌های تخصصی این کالا را در وب و یوتیوب ببینید؟
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('videos')}
                    className="px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer transition-colors"
                  >
                    مشاهده ویدیوها و بررسی‌های وب
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Uploaded Product Videos (uses YouTubeStylePlayer) */}
        {activeTab === 'videos' && (
          <div className="space-y-6">
            {galleryVideos.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
                  <Video className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>ویدیوهای معرفی و تست محصول</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {galleryVideos.map((vid, idx) => (
                    <YouTubeStylePlayer
                      key={idx}
                      src={vid}
                      embedUrl={getVideoEmbedUrl(vid) || undefined}
                      title={`${product.title} - ویدیو ${idx + 1}`}
                      poster={product.image}
                      platform={
                        vid.includes('aparat.com')
                          ? 'APARAT'
                          : vid.includes('youtu')
                          ? 'YOUTUBE'
                          : isDirectVideoFile(vid)
                          ? 'DIRECT'
                          : 'WEB'
                      }
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[var(--text-secondary)]">
                  ویدیوهای بررسی، مقایسه و نظرات خریداران سایت‌های بزرگ در بخش پایین همین صفحه نمایش داده می‌شوند.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('pdp-video-reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="px-3.5 py-1.5 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                >
                  رفتن به ویدیوها و تحلیل نظرات
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Customer Reviews & Ratings */}
        {activeTab === 'reviews' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
                <h3 className="text-sm font-bold text-[var(--text-main)]">ثبت دیدگاه خریدار</h3>
                {reviewsAverage > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-bold tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span>{reviewsAverage} / ۵</span>
                  </span>
                )}
              </div>

              {reviewFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold border ${
                    reviewFeedback.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                  }`}
                >
                  {reviewFeedback.text}
                </div>
              )}

              <form onSubmit={handleSubmitCustomerReview} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">نام شما</label>
                  <input
                    type="text"
                    required
                    value={reviewAuthor}
                    onChange={(e) => setReviewAuthor(e.target.value)}
                    placeholder="نام یا نام مستعار..."
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] focus:border-[var(--accent-primary)] outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">امتیاز شما به این محصول</label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setReviewRating(num)}
                        aria-label={`امتیاز ${num} از ۵`}
                        className="p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-amber-400 cursor-pointer transition-colors"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            num <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-[var(--text-muted)]'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-[11px] text-[var(--text-muted)] mr-2 tabular-nums">({reviewRating} از ۵)</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewRecommended(true)}
                    className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer transition-colors ${
                      reviewRecommended
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                        : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    خریدش رو پیشنهاد می‌کنم
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewRecommended(false)}
                    className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer transition-colors ${
                      !reviewRecommended
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                        : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    محدودیت داشت
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-main)] block">تجربه استفاده و دیدگاه شما</label>
                  <textarea
                    required
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="نقاط قوت، محدودیت‌ها و تجربه واقعی خود را بنویسید..."
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] focus:border-[var(--accent-primary)] outline-none resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className="w-full py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold cursor-pointer transition-colors"
                >
                  {reviewSubmitting ? 'در حال ثبت...' : 'ارسال و ثبت دیدگاه'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {reviewsLoading ? (
                <div className="p-6 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)]">
                  در حال بارگذاری دیدگاه‌ها...
                </div>
              ) : customerReviews.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-center space-y-2 text-xs text-[var(--text-muted)]">
                  <MessageSquare className="w-7 h-7 mx-auto opacity-50" />
                  <p className="font-bold text-[var(--text-main)]">هنوز دیدگاهی برای این محصول ثبت نشده است</p>
                  <p>اگر این محصول را تجربه کرده‌اید، اولین دیدگاه صادقانه را ثبت کنید.</p>
                </div>
              ) : (
                customerReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--text-main)]">{rev.authorName}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            rev.recommended
                              ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                              : 'bg-rose-500/12 text-rose-500'
                          }`}
                        >
                          {rev.recommended ? 'پیشنهاد می‌کند' : 'پیشنهاد نمی‌کند'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-[var(--text-muted)]/40'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {new Date(rev.createdAt).toLocaleDateString('fa-IR')}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.85]">
                      {rev.comment}
                    </p>
                  </article>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Always-Visible Major-Site Comment Analysis & YouTube/Social Review Videos */}
      <section id="pdp-video-reviews" className="pt-4 border-t border-[var(--border-color)]">
        <ProductVideoIntelligence product={product} />
      </section>

      {/* Grounded Buyer FAQ Engine (Strict: only documented product card answers) */}
      <FAQEngine product={product} />

      <SiteTextBlocksRenderer config={siteConfig} slot="PRODUCT_DETAIL" />

      {/* Related Products Carousel */}
      {relatedProducts && relatedProducts.length > 0 && (
        <section className="pt-6 border-t border-[var(--border-color)] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--accent-secondary)]" />
              <span>{pdText('relatedProductsTitle')}</span>
            </h3>
            <span className="text-xs text-[var(--text-muted)]">محصولات هم‌رده در دسته‌ی {product.category}</span>
          </div>

          <div className="flex gap-4 overflow-x-auto pb-4 px-1 scrollbar-none">
            {relatedProducts.slice(0, 6).map(relProd => (
              <button
                type="button"
                key={relProd.id}
                onClick={() => onSelectProduct ? onSelectProduct(relProd) : null}
                aria-label={`نمایش محصول مرتبط ${relProd.title}`}
                className="group min-w-[220px] max-w-[220px] shrink-0 text-right rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] p-3.5 shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-2.5"
              >
                <GordiyehCoverFrame
                  imageUrl={relProd.image}
                  alt={relProd.title}
                  variant="editorial"
                  themePreset="emerald-studio"
                  compact
                  showTitleOverlay={false}
                  objectFit="cover"
                  aspectClassName="aspect-[4/3]"
                  className="rounded-xl"
                  imageClassName="group-hover:scale-105 transition-transform duration-300"
                />
                <div className="space-y-1">
                  <span className="text-[11px] text-[var(--accent-primary)] font-semibold">{relProd.brandFa || relProd.brand}</span>
                  <h4 className="text-[13px] font-bold text-[var(--text-main)] line-clamp-2 leading-[1.7]">
                    {relProd.title}
                  </h4>
                  <div className="text-sm font-bold text-[var(--text-main)] tabular-nums pt-1">
                    {formatCurrency(relProd.retailPrice, currency)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Sticky Mobile Buy Bar (positioned cleanly above StorefrontHeader's md:hidden bottom nav) */}
      <div className={`lg:hidden fixed ${isPage ? 'bottom-[58px] md:bottom-0' : 'bottom-0'} left-0 right-0 p-3.5 bg-[var(--bg-surface)]/95 border-t border-[var(--border-color)] backdrop-blur-md flex items-center justify-between gap-3 z-30 shadow-lg`}>
        <div>
          <div className="text-[11px] text-[var(--text-muted)]">قیمت:</div>
          <div className="text-[15px] font-bold text-[var(--text-main)] tabular-nums">
            {formatCurrency(product.retailPrice, currency)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (isComingSoon || isOutOfStock) {
              const el = document.getElementById('stock-alert-box');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              return;
            }
            onAddToCart(product, quantity, selectedColor);
          }}
          className={`px-5 py-2.5 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            isComingSoon || isOutOfStock
              ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm'
              : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] shadow-sm'
          }`}
        >
          {isComingSoon || isOutOfStock ? <Bell className="w-4 h-4" /> : <ShoppingCart className="w-4 h-4" />}
          <span>{isComingSoon ? 'به‌زودی · خبرم کن' : isOutOfStock ? 'موجود شد خبرم کن' : 'افزودن به سبد'}</span>
        </button>
      </div>
    </div>
  );

  if (isPage) {
    return <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)]">{content}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-150">
      <div ref={productDialogRef} role="dialog" aria-modal="true" aria-labelledby="product-detail-modal-title" className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl w-full max-w-6xl shadow-2xl max-h-[95vh] overflow-y-auto my-auto text-[var(--text-main)]">
        {content}
      </div>
    </div>
  );
};
