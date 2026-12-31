import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  User,
  ArrowRight,
  Sparkles,
  Search,
  Tag,
  Share2,
  ChevronLeft,
  ShoppingBag,
  ExternalLink,
  Plus,
  Check,
  Mail,
  Star,
  Headphones,
  FileDown,
} from 'lucide-react';
import { BlogPost, SiteConfig, INITIAL_SITE_CONFIG, pickSiteText } from '../../utils/cmsStore';
import { CanonicalProduct } from '../../types';
import { BlockRenderer } from '../cms/BlockRenderer';
import {
  GordiyehCoverFrame,
  CoverFrameVariant,
  CoverThemePreset,
} from '../cms/GordiyehCoverFrame';
import { PodcastEngine } from './PodcastEngine';
import { ContentBlock, PodcastConfig, UnifiedDocument } from '../../types/cms';
import { stopSpeaking } from '../../utils/accessibility';
import { SiteTextBlocksRenderer } from './SiteTextBlocksRenderer';

interface BlogViewProps {
  posts: BlogPost[];
  products: CanonicalProduct[];
  onSelectProduct?: (product: CanonicalProduct) => void;
  onAddToCart?: (product: CanonicalProduct) => void;
  onOpenContentStudio?: () => void;
  onBackToHome: () => void;
  siteConfig?: SiteConfig;
}

interface EnrichedArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content?: string;
  author: string;
  category: string;
  coverImage?: string;
  publishedAt: string;
  readingTimeMinutes: number;
  tags: string[];
  blocks?: ContentBlock[];
  connectedProductId?: string;
  isAIGenerated?: boolean;
  delegationMode?: 'FULL_AI' | 'HYBRID_CUSTOM' | 'MANUAL';
  podcastAudioUrl?: string;
  podcastConfig?: PodcastConfig;
  coverFrameEnabled?: boolean;
  coverFrameVariant?: CoverFrameVariant;
  coverThemePreset?: CoverThemePreset;
}

export const BlogView: React.FC<BlogViewProps> = ({
  posts,
  products,
  onSelectProduct,
  onAddToCart,
  onOpenContentStudio,
  onBackToHome,
  siteConfig
}) => {
  const [selectedPost, setSelectedPost] = useState<EnrichedArticle | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [remoteArticles, setRemoteArticles] = useState<UnifiedDocument[]>([]);
  const [, setIsLoadingArticle] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [officialEpisode, setOfficialEpisode] = useState<{
    id: string;
    episodeNumber: number;
    seasonNumber: number;
    version: number;
    title: string;
    description?: string;
    audioUrl: string;
    durationSeconds: number;
    transcriptText?: string;
    srtContent?: string;
    coverImageUrl?: string;
  } | null>(null);
  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false);

  // Sidebar Newsletter State
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterFeedback, setNewsletterFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Products lookup map for dynamic product_card resolution
  const productsMap = useMemo(() => {
    const map: Record<string, CanonicalProduct> = {};
    for (const p of products) {
      map[p.id] = p;
      if (p.slug) map[p.slug] = p;
    }
    return map;
  }, [products]);

  // Fetch published official podcast episode when viewing an article
  useEffect(() => {
    setOfficialEpisode(null);
    setShowTranscriptDrawer(false);
    if (!selectedPost?.slug) return;
    fetch(`/api/v1/podcast/public/${encodeURIComponent(selectedPost.slug)}`)
      .then((res) => res.json())
      .then((res) => {
        if (res?.success && res.storefrontPlayerEnabled && res.episode?.audioUrl) {
          setOfficialEpisode(res.episode);
        }
      })
      .catch(() => {});
  }, [selectedPost?.slug]);

  // Fetch published articles from CMS API
  useEffect(() => {
    fetch('/api/documents?kind=article')
      .then(res => res.json())
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setRemoteArticles(res.data);
        }
      })
      .catch(() => {});
  }, []);

  // Merge local posts with remote CMS documents
  const allArticles: EnrichedArticle[] = useMemo(() => {
    const merged: EnrichedArticle[] = [];
    const seenSlugs = new Set<string>();

    // Remote CMS articles have highest priority
    for (const doc of remoteArticles) {
      seenSlugs.add(doc.slug);
      merged.push({
        id: doc.id,
        slug: doc.slug,
        title: doc.title,
        excerpt: doc.seoDescription || doc.derivedPlainText?.slice(0, 160) || '',
        author: doc.author || 'گُردیه',
        category: 'راهنمای خرید',
        coverImage: doc.coverImage,
        publishedAt: doc.publishedAt ? new Date(doc.publishedAt).toLocaleDateString('fa-IR') : '۱۴۰۴',
        readingTimeMinutes: Math.max(2, Math.ceil((doc.derivedPlainText?.length || 500) / 450)),
        tags: ['تکنولوژی', 'گُردیه', 'راهنما'],
        blocks: doc.blocks,
        podcastAudioUrl: doc.podcastAudioUrl,
        podcastConfig: doc.podcastConfig,
        coverFrameEnabled: doc.coverFrameEnabled ?? true,
        coverFrameVariant: doc.coverFrameVariant || 'editorial',
        coverThemePreset: doc.coverThemePreset || 'botanical-dark',
      });
    }

    // Append seed posts if not overwritten
    for (const p of posts) {
      if (!seenSlugs.has(p.slug)) {
        seenSlugs.add(p.slug);
        merged.push({
          id: p.id,
          slug: p.slug,
          title: p.title,
          excerpt: p.excerpt,
          content: p.content,
          author: p.author,
          category: p.category,
          coverImage: p.coverImage,
          publishedAt: p.publishedAt,
          readingTimeMinutes: p.readingTimeMinutes,
          tags: p.tags,
          connectedProductId: p.connectedProductId,
          isAIGenerated: p.isAIGenerated,
          delegationMode: p.delegationMode,
          podcastAudioUrl: p.podcastAudioUrl,
          podcastConfig: p.podcastConfig,
          coverFrameEnabled: p.coverFrameEnabled ?? true,
          coverFrameVariant: p.coverFrameVariant || 'editorial',
          coverThemePreset: p.coverThemePreset || 'botanical-dark',
        });
      }
    }

    return merged;
  }, [remoteArticles, posts]);

  // Check URL pathname for deep link: /blog/:slug or preview token (also on popstate)
  useEffect(() => {
    const syncFromPath = () => {
      try {
        const path = decodeURIComponent(window.location.pathname);
        const match = path.match(/^\/blog\/([a-zA-Z0-9_-]+)/);
        if (match) {
          const slug = match[1];
          const post = allArticles.find(p => p.slug === slug || p.id === slug);
          if (post) {
            setSelectedPost(post);
          } else {
            const urlParams = new URLSearchParams(window.location.search);
            const token = urlParams.get('token');
            const fetchUrl = token ? `/api/documents/${slug}?token=${token}` : `/api/documents/${slug}`;
            setIsLoadingArticle(true);
            fetch(fetchUrl)
              .then(res => res.json())
              .then(res => {
                if (res.success && res.data) {
                  const doc: UnifiedDocument = res.data;
                  setSelectedPost({
                    id: doc.id,
                    slug: doc.slug,
                    title: doc.title,
                    excerpt: doc.seoDescription || doc.derivedPlainText?.slice(0, 160) || '',
                    author: doc.author || 'گُردیه',
                    category: 'راهنمای خرید',
                    coverImage: doc.coverImage,
                    publishedAt: doc.publishedAt ? new Date(doc.publishedAt).toLocaleDateString('fa-IR') : 'پیش‌نویس',
                    readingTimeMinutes: Math.max(2, Math.ceil((doc.derivedPlainText?.length || 500) / 450)),
                    tags: ['گُردیه'],
                    blocks: doc.blocks,
                    podcastAudioUrl: doc.podcastAudioUrl,
                    podcastConfig: doc.podcastConfig,
                    coverFrameEnabled: doc.coverFrameEnabled ?? true,
                    coverFrameVariant: doc.coverFrameVariant || 'editorial',
                    coverThemePreset: doc.coverThemePreset || 'botanical-dark',
                  });
                }
              })
              .catch(() => {})
              .finally(() => setIsLoadingArticle(false));
          }
        } else if (path === '/blog' || path === '/blog/') {
          setSelectedPost(null);
        }
      } catch {}
    };

    syncFromPath();
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, [allArticles]);

  const handleOpenPost = (post: EnrichedArticle) => {
    setSelectedPost(post);
    if (window.location.pathname !== `/blog/${post.slug}`) {
      window.history.pushState(null, '', `/blog/${post.slug}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClosePost = () => {
    stopSpeaking();
    setSelectedPost(null);
    if (window.location.pathname !== '/blog') {
      window.history.pushState(null, '', '/blog');
    }
  };

  const handleSharePost = async (post: EnrichedArticle) => {
    const shareUrl = `${window.location.origin}/blog/${post.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, text: post.excerpt, url: shareUrl });
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2200);
    } catch {}
  };

  const handleSubscribeNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newsletterSubmitting || !newsletterEmail.trim()) return;
    setNewsletterSubmitting(true);
    setNewsletterFeedback(null);
    try {
      const res = await fetch('/api/v1/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNewsletterFeedback({ ok: false, text: json?.error || 'ثبت ایمیل ناموفق بود.' });
        return;
      }
      setNewsletterFeedback({ ok: true, text: json?.message || 'ایمیل شما در خبرنامه گُردیه ثبت شد.' });
      setNewsletterEmail('');
    } catch {
      setNewsletterFeedback({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setNewsletterSubmitting(false);
    }
  };

  const categories = ['ALL', 'راهنمای خرید', 'بررسی تکنولوژی', 'آموزشی و کاربردی'];

  const filteredPosts = allArticles.filter(p => {
    const matchesSearch = p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          p.excerpt.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          p.tags.some(t => t.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCat = selectedCategory === 'ALL' || p.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  // Find connected product if article is opened
  const connectedProduct = selectedPost?.connectedProductId
    ? products.find(p => p.id === selectedPost.connectedProductId)
    : undefined;

  const spotlightProduct = connectedProduct || products.find(p => p.isFeatured) || products[0];

  const recentArticles = selectedPost
    ? allArticles.filter(a => a.id !== selectedPost.id).slice(0, 5)
    : [];

  const googleFavoritesUrl = `https://www.google.com/preferences/favorites?q=${encodeURIComponent(
    typeof window !== 'undefined' ? window.location.origin : 'https://gordiyeh.ir'
  )}`;

  const btCfg = siteConfig?.blogTexts;
  const btDef = INITIAL_SITE_CONFIG.blogTexts!;
  const bt = (k: keyof typeof btDef) => pickSiteText(btCfg?.[k], btDef[k]);

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] p-4 sm:p-6 lg:p-8 font-sans text-right max-w-7xl mx-auto transition-colors duration-300">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          {bt('breadcrumbHome') && (
            <>
              <button type="button" onClick={onBackToHome} className="hover:text-[var(--text-main)] transition-colors cursor-pointer">
                {bt('breadcrumbHome')}
              </button>
              <span>/</span>
            </>
          )}
          <button type="button" onClick={handleClosePost} className="hover:text-[var(--text-main)] transition-colors cursor-pointer font-medium">
            {bt('breadcrumbBlog')}
          </button>
          {selectedPost && (
            <>
              <span>/</span>
              <span className="text-[var(--text-main)] font-semibold truncate max-w-[200px] sm:max-w-xs">{selectedPost.title}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {onOpenContentStudio && (
            <button
              type="button"
              onClick={onOpenContentStudio}
              className="px-4 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[var(--text-main)] text-xs font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>استودیوی محتوا</span>
            </button>
          )}

          {bt('backToStoreLabel') && (
            <button
              type="button"
              onClick={onBackToHome}
              className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] text-xs flex items-center gap-1.5 border border-[var(--border-color)] transition-colors cursor-pointer"
            >
              <span>{bt('backToStoreLabel')}</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <SiteTextBlocksRenderer config={siteConfig} slot="BLOG_TOP" className="mb-6" />

      {/* SINGLE POST VIEW (Digiato-Inspired 2-Col Editorial Structure in Gordiyeh Theme) */}
      {selectedPost ? (
        <div className="space-y-6 animate-in fade-in duration-200">
          {bt('backToBlogLabel') && (
            <button
              type="button"
              onClick={handleClosePost}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1.5 transition-colors cursor-pointer font-bold"
            >
              <ArrowRight className="w-4 h-4" />
              <span>{bt('backToBlogLabel')}</span>
            </button>
          )}

          {/* Editorial Article Header */}
          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--border-active)]/30">
                {selectedPost.category}
              </span>
              <span className="text-xs text-[var(--text-muted)] flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>زمان خواندن: {selectedPost.readingTimeMinutes} دقیقه</span>
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-[var(--text-main)] leading-[1.45]">
              {selectedPost.title}
            </h1>

            {selectedPost.excerpt && (
              <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-[1.85] max-w-4xl">
                {selectedPost.excerpt}
              </p>
            )}

            {/* Meta Bar + Share + Google Preferred Sources CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-[var(--border-color)] text-xs text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--text-main)]">
                  <User className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>{selectedPost.author}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>{selectedPost.publishedAt}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={googleFavoritesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-active)]/40 bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent-primary)] text-xs font-bold inline-flex items-center gap-1.5 transition-all"
                  title="افزودن گُردیه به منابع برگزیده جستجوی گوگل"
                >
                  <Star className="w-3.5 h-3.5" />
                  <span>گُردیه را در گوگل بیشتر ببینید</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>

                <button
                  type="button"
                  onClick={async () => {
                    if (pdfExporting) return;
                    setPdfExporting(true);
                    try {
                      const { exportArticleToPdf } = await import('../../utils/pdfExport');
                      await exportArticleToPdf({ ...selectedPost, products: productsMap });
                    } finally {
                      setPdfExporting(false);
                    }
                  }}
                  disabled={pdfExporting}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] disabled:opacity-60 text-[var(--text-main)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  title="دریافت نسخه PDF مقاله"
                >
                  <FileDown className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{pdfExporting ? 'در حال ساخت PDF...' : 'دانلود PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSharePost(selectedPost)}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {shareCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      <span>لینک کپی شد</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                      <span>اشتراک‌گذاری</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </header>

          {/* 2-Column Article + Sticky Sidebar Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            {/* Main Column (8 cols) */}
            <div className="lg:col-span-8 space-y-6">
              {/* Official Published Gordiyeh Podcast Episode (Strictly separated from browser TTS reader) */}
              {officialEpisode && (
                <section
                  dir="rtl"
                  aria-label="پادکست رسمی گُردیه"
                  className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-active)] shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center shrink-0">
                        <Headphones className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="text-xs font-black text-[var(--text-main)] flex items-center gap-2 flex-wrap">
                          <span>پادکست رسمی گُردیه</span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--badge-bg)] border border-[var(--border-color)] text-[10px] font-bold tabular-nums">
                            فصل {officialEpisode.seasonNumber.toLocaleString('fa-IR')} · قسمت {officialEpisode.episodeNumber.toLocaleString('fa-IR')} (v{officialEpisode.version.toLocaleString('fa-IR')})
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {officialEpisode.title}
                        </div>
                      </div>
                    </div>

                    {(officialEpisode.transcriptText || officialEpisode.srtContent) && (
                      <button
                        type="button"
                        onClick={() => setShowTranscriptDrawer((v) => !v)}
                        className="px-3 py-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--border-active)] text-[11px] font-bold cursor-pointer"
                      >
                        {showTranscriptDrawer ? 'بستن متن کامل پادکست' : 'متن کامل و زیرنویس اپیزود'}
                      </button>
                    )}
                  </div>

                  <audio controls src={officialEpisode.audioUrl} className="w-full h-10" preload="metadata" />

                  {showTranscriptDrawer && (
                    <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2 text-xs leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap text-[var(--text-secondary)]">
                      {officialEpisode.transcriptText || officialEpisode.srtContent}
                    </div>
                  )}
                </section>
              )}

              {/* Accessibility Browser Audio Reader (Separate from official Studio Podcast) */}
              <PodcastEngine
                articleId={selectedPost.id}
                title={selectedPost.title}
                contentText={
                  Array.isArray(selectedPost.blocks) && selectedPost.blocks.length > 0
                    ? selectedPost.blocks
                        .map((b: any) => {
                          if (b?.type === 'heading' || b?.type === 'callout') return b.text || b.title || '';
                          if (b?.type === 'paragraph' && b.html) return String(b.html).replace(/<[^>]+>/g, ' ');
                          if (b?.type === 'list' && Array.isArray(b.items)) return b.items.join('؛ ');
                          return '';
                        })
                        .filter(Boolean)
                        .join('. ')
                    : selectedPost.content || selectedPost.excerpt
                }
                podcastAudioUrl={officialEpisode ? undefined : selectedPost.podcastAudioUrl}
                podcastConfig={selectedPost.podcastConfig}
              />

              {/* Gordiyeh Signature Cover Frame */}
              {selectedPost.coverImage && (
                <GordiyehCoverFrame
                  imageUrl={selectedPost.coverImage}
                  alt={selectedPost.title}
                  category={selectedPost.category}
                  title={selectedPost.title}
                  enabled={selectedPost.coverFrameEnabled ?? true}
                  variant={selectedPost.coverFrameVariant || 'editorial'}
                  themePreset={selectedPost.coverThemePreset || 'emerald-studio'}
                  className="shadow-sm"
                />
              )}

              {/* Article Body: BlockRenderer or plain text */}
              <div className="bg-[var(--bg-surface)] p-6 sm:p-8 rounded-3xl border border-[var(--border-color)] leading-[1.9] text-sm text-[var(--text-main)] space-y-5 font-sans shadow-sm">
                {selectedPost.blocks && selectedPost.blocks.length > 0 ? (
                  <BlockRenderer
                    blocks={selectedPost.blocks}
                    products={productsMap}
                    onAddToCart={onAddToCart}
                    onOpenProduct={onSelectProduct}
                  />
                ) : (
                  <div className="whitespace-pre-line leading-[1.9] text-[var(--text-secondary)]">
                    {selectedPost.content}
                  </div>
                )}
              </div>

              {/* Tags */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Tag className="w-4 h-4 text-[var(--text-muted)]" />
                {selectedPost.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg text-xs bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>

              {/* Author Bio Box */}
              <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)]/30 flex items-center justify-center text-[var(--accent-primary)] shrink-0">
                  <User className="w-6 h-6" />
                </div>
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-[var(--text-main)] text-sm">
                    {bt('authorBoxPrefix')} {selectedPost.author}
                  </div>
                  {bt('authorBioText') && (
                    <p className="text-[var(--text-secondary)] leading-[1.8]">
                      {bt('authorBioText')}
                    </p>
                  )}
                </div>
              </div>

              {/* Connected Product Conversion Box */}
              {connectedProduct && (
                <div className="p-6 bg-[var(--bg-surface)] rounded-3xl border border-[var(--border-color)] shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6">
                  <div className="flex items-center gap-4">
                    <img
                      src={connectedProduct.image}
                      alt={connectedProduct.title}
                      width={80}
                      height={80}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 object-cover rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] shrink-0"
                    />
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        محصول مرتبط با این راهنما
                      </span>
                      <h3 className="text-sm font-bold text-[var(--text-main)] line-clamp-1">{connectedProduct.title}</h3>
                      <p className="text-[13px] text-[var(--accent-primary)] tabular-nums font-bold">
                        قیمت: {(connectedProduct.retailPrice || (connectedProduct as any).sellPrice || 0).toLocaleString()} تومان
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onAddToCart && (
                      <button
                        type="button"
                        onClick={() => onAddToCart(connectedProduct)}
                        className="px-4 py-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-active)] hover:border-[var(--accent-primary)] text-[var(--text-main)] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
                        <span>افزودن به سبد</span>
                      </button>
                    )}
                    {onSelectProduct && (
                      <button
                        type="button"
                        onClick={() => onSelectProduct(connectedProduct)}
                        className="px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>مشاهده محصول و شرایط تست</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Editorial Left Sidebar (4 cols) */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
              {/* Newsletter Box */}
              <div className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3.5 shadow-sm">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-main)]">{bt('newsletterTitle')}</h3>
                    {bt('newsletterSubtitle') && (
                      <p className="text-[11px] text-[var(--text-muted)]">{bt('newsletterSubtitle')}</p>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSubscribeNewsletter} className="space-y-2.5 text-xs">
                  <input
                    type="email"
                    dir="ltr"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] focus:border-[var(--accent-primary)] text-[var(--text-main)] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={newsletterSubmitting}
                    className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold cursor-pointer transition-colors"
                  >
                    {newsletterSubmitting ? 'در حال ثبت...' : bt('newsletterButton')}
                  </button>
                </form>

                {newsletterFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-[11px] font-bold border ${
                      newsletterFeedback.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                    }`}
                  >
                    {newsletterFeedback.text}
                  </div>
                )}
              </div>

              {/* Recent Articles List */}
              {recentArticles.length > 0 && (
                <div className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3.5 shadow-sm">
                  <h3 className="text-sm font-bold text-[var(--text-main)] pb-2 border-b border-[var(--border-color)]">
                    {bt('recentTitle')}
                  </h3>
                  <div className="space-y-3">
                    {recentArticles.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => handleOpenPost(art)}
                        className="w-full flex items-center gap-3 text-right group cursor-pointer hover:bg-[var(--bg-card)] p-2 -mx-2 rounded-2xl transition-colors"
                      >
                        <img
                          src={art.coverImage || '/assets/gordiyeh-logo.jpg'}
                          alt={art.title}
                          width={64}
                          height={56}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-16 h-14 rounded-xl object-cover bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-bold text-[var(--text-main)] group-hover:text-[var(--accent-primary)] line-clamp-2 leading-[1.6]">
                            {art.title}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] tabular-nums flex items-center gap-1.5">
                            <span>{art.category}</span>
                            <span>•</span>
                            <span>{art.readingTimeMinutes} دقیقه</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Product Spotlight Card */}
              {spotlightProduct && (
                <div className="p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-3 shadow-sm">
                  {bt('spotlightLabel') && (
                    <div className="text-[11px] font-bold text-[var(--accent-primary)]">{bt('spotlightLabel')}</div>
                  )}
                  <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)]">
                    <img
                      src={spotlightProduct.image}
                      alt={spotlightProduct.title}
                      width={400}
                      height={300}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-[var(--text-main)] line-clamp-2 leading-[1.65]">
                      {spotlightProduct.title}
                    </h4>
                    <div className="text-xs font-bold text-[var(--accent-primary)] tabular-nums">
                      {(spotlightProduct.retailPrice || 0).toLocaleString()} تومان
                    </div>
                  </div>
                  {onSelectProduct && (
                    <button
                      type="button"
                      onClick={() => onSelectProduct(spotlightProduct)}
                      className="w-full py-2.5 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] cursor-pointer transition-colors"
                    >
                      مشاهده مشخصات و شرایط تست
                    </button>
                  )}
                </div>
              )}
            </aside>
          </div>
        </div>
      ) : (
        /* BLOG ARCHIVE LIST */
        <div className="space-y-8">
          {/* Clean Botanical Hero Banner */}
          <div className="relative rounded-[28px] overflow-hidden min-h-[200px] sm:min-h-[220px] p-6 sm:p-10 flex items-end border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm">
            <div className="relative z-10 max-w-2xl space-y-3 text-right">
              {bt('eyebrow') && (
                <span className="inline-block px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs font-medium">
                  {bt('eyebrow')}
                </span>
              )}
              {bt('heroTitle') && (
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] leading-[1.45]">
                  {bt('heroTitle')}
                </h1>
              )}
              {bt('heroSubtitle') && (
                <p className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.85]">
                  {bt('heroSubtitle')}
                </p>
              )}
            </div>
          </div>

          {/* Search & Category Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="relative w-full sm:w-80">
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={bt('searchPlaceholder')}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl pr-10 pl-4 py-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <Search className="absolute right-3 top-3 w-4 h-4 text-[var(--text-muted)]" />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
              {categories.map((cat, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-full text-xs font-medium transition-all shrink-0 cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold shadow-sm'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
                  }`}
                >
                  {cat === 'ALL' ? bt('allFilterLabel') : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Posts Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPosts.map(post => (
              <button
                type="button"
                key={post.id}
                onClick={() => handleOpenPost(post)}
                aria-label={`خواندن مقاله ${post.title}`}
                className="w-full text-right group rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] overflow-hidden shadow-sm hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between"
              >
                {/* Branded Signature Cover Frame */}
                <GordiyehCoverFrame
                  imageUrl={post.coverImage || '/assets/gordiyeh-logo.jpg'}
                  alt={post.title}
                  category={post.category}
                  title={post.title}
                  enabled={post.coverFrameEnabled ?? true}
                  variant={post.coverFrameVariant || 'editorial'}
                  themePreset={post.coverThemePreset || 'emerald-studio'}
                  compact
                  showTitleOverlay={false}
                  aspectClassName="aspect-[16/9]"
                  className="rounded-none"
                >
                  {(post.podcastAudioUrl || post.podcastConfig) && (
                    <div className="pointer-events-none absolute bottom-4 right-4 z-20 rounded-full bg-[#0E1E17]/80 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-bold text-[#F7F3EA] flex items-center gap-1">
                      <Headphones className="w-3 h-3 text-[#6EE7B7]" />
                      <span>پادکست</span>
                    </div>
                  )}
                </GordiyehCoverFrame>

                {/* Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent-primary)] transition-colors line-clamp-2 leading-[1.7]">
                      {post.title}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-3 leading-[1.8]">
                      {post.excerpt}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <div className="flex items-center gap-2 tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>{post.readingTimeMinutes} دقیقه</span>
                    </div>
                    <span className="text-[var(--accent-primary)] group-hover:translate-x-[-4px] transition-transform flex items-center gap-1 font-bold">
                      {bt('readArticleLabel')}
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
