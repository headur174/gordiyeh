import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  ExternalLink,
  Clock,
  Sparkles,
  Globe,
  ThumbsUp,
  ThumbsDown,
  RefreshCw,
  Search,
  Volume2,
  Link2,
  AlertCircle,
} from 'lucide-react';
import { CanonicalProduct } from '../../types';
import { speakPersianText } from '../../utils/accessibility';
import { YouTubeStylePlayer } from './YouTubeStylePlayer';

interface VideoItem {
  id: string;
  platform: 'YOUTUBE' | 'APARAT' | 'INSTAGRAM' | 'TELEGRAM' | 'WEB';
  title: string;
  channelName: string;
  publishedDate: string;
  videoType: 'REVIEW' | 'UNBOXING' | 'COMPARISON';
  embedUrl?: string;
  externalUrl: string;
  duration?: string;
  summaryPoints?: string[];
}

interface ExternalReviewItem {
  id: string;
  region: 'IRAN' | 'INTERNATIONAL';
  sourceName: string;
  sourceDomain?: string;
  rating?: string;
  sentiment: 'POSITIVE' | 'MIXED' | 'NEGATIVE';
  summary: string;
  pros?: string[];
  cons?: string[];
  sourceUrl?: string;
}

interface GroundingSource {
  title: string;
  url: string;
}

interface ProductVideoIntelligenceProps {
  product: CanonicalProduct;
}

export const ProductVideoIntelligence: React.FC<ProductVideoIntelligenceProps> = ({ product }) => {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [externalReviews, setExternalReviews] = useState<ExternalReviewItem[]>([]);
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [overallVerdict, setOverallVerdict] = useState<string>('');
  const [discoveredAt, setDiscoveredAt] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDiscovering, setIsDiscovering] = useState<boolean>(false);
  const [discoverError, setDiscoverError] = useState<string>('');
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);
  const [regionFilter, setRegionFilter] = useState<'ALL' | 'IRAN' | 'INTERNATIONAL'>('ALL');
  const activeProductIdRef = useRef<string>(product.id);

  useEffect(() => {
    activeProductIdRef.current = product.id;
  }, [product.id]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const applyPayload = (data: any) => {
    const vids: VideoItem[] = Array.isArray(data?.videos) ? data.videos : [];
    const revs: ExternalReviewItem[] = Array.isArray(data?.externalReviews) ? data.externalReviews : [];
    const srcs: GroundingSource[] = Array.isArray(data?.groundingSources) ? data.groundingSources : [];
    setVideos(vids);
    setActiveVideo(vids.find((v) => Boolean(v.embedUrl)) || vids[0] || null);
    setExternalReviews(revs);
    setGroundingSources(srcs);
    setOverallVerdict(typeof data?.overallVerdict === 'string' ? data.overallVerdict : '');
    setDiscoveredAt(data?.discoveredAt || null);
  };

  const handleDiscoverFromWeb = async () => {
    if (isDiscovering || cooldownSeconds > 0) return;
    const requestedProductId = product.id;
    setIsDiscovering(true);
    setDiscoverError('');
    try {
      const res = await fetch(`/api/products/${requestedProductId}/discover-media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          force: videos.length > 0 || externalReviews.length > 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (activeProductIdRef.current !== requestedProductId) return;
      if (res.status === 429) {
        const retrySec = Number(data?.retryAfterSeconds) || 60;
        setCooldownSeconds(Math.max(5, Math.min(300, Math.ceil(retrySec))));
        setDiscoverError(
          data?.error ||
            `سهمیه جستجوی هوشمند وب موقتاً تکمیل شده است. لطفاً ${retrySec} ثانیه دیگر دوباره تلاش کنید.`
        );
        return;
      }
      if (!res.ok || !data?.success) {
        setDiscoverError(
          data?.error || 'امکان جستجوی در وب در حال حاضر برقرار نشد. لطفاً دوباره امتحان کنید.'
        );
        return;
      }
      applyPayload(data);
    } catch {
      if (activeProductIdRef.current !== requestedProductId) return;
      setDiscoverError('خطا در برقراری ارتباط با سرویس جستجوی هوشمند وب.');
    } finally {
      if (activeProductIdRef.current === requestedProductId) {
        setIsDiscovering(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setDiscoverError('');
    fetch(`/api/products/${product.id}/videos`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        applyPayload(data);
      })
      .catch(() => {
        if (!active) return;
        applyPayload({});
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [product.id]);

  const filteredReviews = externalReviews.filter((r) =>
    regionFilter === 'ALL' ? true : r.region === regionFilter
  );

  const handleReadReviewsAudio = () => {
    const parts: string[] = [`خلاصه نقدها و ویدیوهای وب برای ${product.title}.`];
    if (overallVerdict) {
      parts.push(overallVerdict);
    }
    filteredReviews.slice(0, 3).forEach((rev) => {
      parts.push(`نظر ${rev.sourceName}: ${rev.summary}`);
    });
    if (parts.length === 1) {
      parts.push('هنوز نقدی برای این محصول ثبت نشده است. می‌توانید دکمه جستجو و به‌روزرسانی از وب را بزنید.');
    }
    speakPersianText(parts.join(' '));
  };

  if (isLoading && !isDiscovering) {
    return (
      <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)]">
        در حال بارگذاری ویدیوها و نقدهای ثبت‌شده...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top AI Discovery Controls */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[var(--text-main)]">
            <Globe className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>تحلیل کامنت‌های سایت‌های بزرگ و ویدیوهای بررسی و مقایسه</span>
          </div>
          <p className="text-[11px] sm:text-xs text-[var(--text-muted)]">
            یوتیوب (و Shorts)، آپارات، اینستاگرام، تلگرام و تحلیل بازخورد خریداران دیجی‌کالا، زومیت، دیجیاتو، آمازون و ردیت
            {discoveredAt ? ` • آخرین به‌روزرسانی: ${new Date(discoveredAt).toLocaleDateString('fa-IR')}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReadReviewsAudio}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:bg-[var(--bg-card)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>شنیدن خلاصه نقدها</span>
          </button>

          <button
            type="button"
            onClick={handleDiscoverFromWeb}
            disabled={isDiscovering || cooldownSeconds > 0}
            className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-60 text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            {isDiscovering ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isDiscovering
                ? 'در حال جستجوی وب با هوش مصنوعی...'
                : cooldownSeconds > 0
                ? `آماده تا ${cooldownSeconds} ثانیه دیگر`
                : 'جستجو و به‌روزرسانی نقدهای وب'}
            </span>
          </button>
        </div>
      </div>

      {discoverError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2.5 leading-[1.8]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{discoverError}</span>
        </div>
      )}

      {/* Overall AI Grounded Verdict */}
      {overallVerdict && (
        <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-active)] space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-primary)]">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>جمع‌بندی هوش مصنوعی از نظر کاربران ایرانی و بین‌المللی</span>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--text-main)] leading-[1.9]">{overallVerdict}</p>
        </div>
      )}

      {/* Section 1: Videos (Aparat / YouTube) */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[var(--text-main)]">
            <Video className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>ویدیوهای بررسی و آنباکسینگ ({videos.length})</span>
          </div>
        </div>

        {videos.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--text-muted)] space-y-3">
            <p>
              {isDiscovering
                ? 'هوش مصنوعی در حال جستجوی ویدیوهای بررسی این محصول در آپارات و یوتیوب است...'
                : 'ویدیویی برای این محصول ثبت نشده است. با کلیک روی دکمه زیر می‌توانید ویدیوهای بررسی را از وب پیدا و ذخیره کنید.'}
            </p>
            {!isDiscovering && (
              <button
                type="button"
                onClick={handleDiscoverFromWeb}
                disabled={cooldownSeconds > 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--accent-primary)] text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-50 text-xs font-bold cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {cooldownSeconds > 0
                    ? `در دسترس تا ${cooldownSeconds} ثانیه دیگر`
                    : 'جستجوی هوشمند ویدیو و نقدها از وب'}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {activeVideo && (
              <YouTubeStylePlayer
                src={activeVideo.externalUrl}
                embedUrl={activeVideo.embedUrl}
                title={activeVideo.title}
                channelName={activeVideo.channelName}
                platform={activeVideo.platform}
                poster={product.image}
              />
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {videos.map((vid) => {
                const isSelected = activeVideo?.id === vid.id;
                const platformBadge =
                  vid.platform === 'APARAT'
                    ? 'آپارات'
                    : vid.platform === 'YOUTUBE'
                    ? 'یوتیوب'
                    : vid.platform === 'INSTAGRAM'
                    ? 'اینستاگرام'
                    : vid.platform === 'TELEGRAM'
                    ? 'تلگرام'
                    : 'وب';
                const typeBadge =
                  vid.videoType === 'COMPARISON'
                    ? 'مقایسه'
                    : vid.videoType === 'UNBOXING'
                    ? 'آنباکسینگ'
                    : 'بررسی';
                return (
                  <div
                    key={vid.id}
                    className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]/50 border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-card)] border-[var(--border-color)]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold text-[var(--accent-primary)]">
                            {platformBadge}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] font-medium">
                            {typeBadge}
                          </span>
                        </div>
                        {vid.duration && (
                          <span className="text-[var(--text-muted)] flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {vid.duration}
                          </span>
                        )}
                      </div>
                      <h5 className="text-xs font-bold text-[var(--text-main)] leading-[1.7]">{vid.title}</h5>
                      <div className="text-[11px] text-[var(--text-muted)]">منبع: {vid.channelName}</div>
                      {vid.summaryPoints && vid.summaryPoints.length > 0 && (
                        <ul className="text-[11px] text-[var(--text-secondary)] space-y-1 pt-1 pr-3 list-disc">
                          {vid.summaryPoints.map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                      <button
                        type="button"
                        onClick={() => setActiveVideo(vid)}
                        className="text-xs font-bold text-[var(--accent-primary)] hover:underline cursor-pointer"
                      >
                        {isSelected ? 'در حال نمایش در پلیر بالا' : 'نمایش در پلیر صفحه'}
                      </button>
                      <a
                        href={vid.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[var(--text-main)] hover:text-[var(--accent-primary)] flex items-center gap-1"
                      >
                        <span>باز کردن لینک</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Grounded Iranian & International Reviews */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[var(--text-main)]">
            <Globe className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>نقدها و بازخورد خریداران در سایت‌های ایرانی و بین‌المللی ({filteredReviews.length})</span>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {[
              { id: 'ALL' as const, label: 'همه منابع' },
              { id: 'IRAN' as const, label: 'سایت‌های ایرانی' },
              { id: 'INTERNATIONAL' as const, label: 'سایت‌های بین‌المللی' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRegionFilter(tab.id)}
                className={`px-3 py-1 rounded-full font-semibold cursor-pointer border transition-colors ${
                  regionFilter === tab.id
                    ? 'bg-[var(--accent-primary)] text-[#F7F3EA] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-main)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredReviews.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--text-muted)] space-y-3">
            <p>
              {isDiscovering
                ? 'در حال بررسی نقدهای سایت‌های ایرانی و خارجی...'
                : 'هنوز نقد یا بازخوردی برای این محصول در سایت‌ها ثبت نشده است.'}
            </p>
            {!isDiscovering && (
              <button
                type="button"
                onClick={handleDiscoverFromWeb}
                disabled={cooldownSeconds > 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold cursor-pointer transition-colors shadow-sm"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {cooldownSeconds > 0
                    ? `در دسترس تا ${cooldownSeconds} ثانیه دیگر`
                    : 'جستجوی نقدهای وب و نظرات خریداران'}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredReviews.map((rev) => (
              <article
                key={rev.id}
                className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--text-main)]">{rev.sourceName}</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[10px] font-semibold text-[var(--text-muted)]">
                        {rev.region === 'IRAN' ? 'ایران' : 'بین‌المللی'}
                      </span>
                    </div>
                    {rev.rating && (
                      <span className="text-[11px] font-bold text-[var(--accent-primary)] tabular-nums">
                        {rev.rating}
                      </span>
                    )}
                  </div>

                  <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.85]">
                    {rev.summary}
                  </p>

                  {((rev.pros && rev.pros.length > 0) || (rev.cons && rev.cons.length > 0)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                      {rev.pros && rev.pros.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1">
                          <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <ThumbsUp className="w-3 h-3" aria-hidden="true" />
                            <span>نکات مثبت</span>
                          </div>
                          <ul className="space-y-0.5 text-[var(--text-main)] pr-3 list-disc">
                            {rev.pros.map((p, idx) => (
                              <li key={idx}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {rev.cons && rev.cons.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-1">
                          <div className="font-bold text-rose-500 dark:text-rose-400 flex items-center gap-1">
                            <ThumbsDown className="w-3 h-3" aria-hidden="true" />
                            <span>نکات منفی / محدودیت</span>
                          </div>
                          <ul className="space-y-0.5 text-[var(--text-main)] pr-3 list-disc">
                            {rev.cons.map((c, idx) => (
                              <li key={idx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {rev.sourceUrl && (
                  <div className="pt-2 border-t border-[var(--border-color)] flex justify-end">
                    <a
                      href={rev.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-[var(--accent-primary)] hover:underline flex items-center gap-1"
                    >
                      <span>مشاهده منبع اصلی</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Section 3: Grounded Web Sources Citations (Required for Search Grounding Transparency) */}
      {groundingSources.length > 0 && (
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-main)]">
            <Link2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>منابع مستند یافت‌شده در جستجوی گوگل:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {groundingSources.map((src, idx) => (
              <a
                key={idx}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-main)] flex items-center gap-1.5 transition-colors"
              >
                <span className="truncate max-w-[220px]">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
