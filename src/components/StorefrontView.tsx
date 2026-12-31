import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { CanonicalProduct, Currency, NetworkResilienceMode } from '../types';
import { StorefrontHeader, StorefrontPage } from './storefront/StorefrontHeader';
import { CategoryMegaMenu } from './storefront/CategoryMegaMenu';
import { ProductFilterSidebar, FilterState } from './storefront/ProductFilterSidebar';
import { ProductSortBar, SortOption } from './storefront/ProductSortBar';
import { ProductCard } from './storefront/ProductCard';
import { LiveSupportWidget } from './storefront/LiveSupportWidget';
import { CookieConsentBanner } from './storefront/CookieConsentBanner';
import { openCookieConsentModal } from '../utils/cookieConsent';
import { PieceErrorBoundary } from '../core/shell/PieceErrorBoundary';
import { HOMEPAGE_MEDIA } from '../assets/homepageMedia';
import { GordiyehLoader } from './GordiyehLoader';
import { GordiyehCoverFrame } from './cms/GordiyehCoverFrame';
import type { UnifiedDocument } from '../types/cms';
import type { CartItem } from './storefront/CartAndCheckoutModal';
import { SiteTextBlocksRenderer } from './storefront/SiteTextBlocksRenderer';

const ProductDetailPage = React.lazy(() => import('./storefront/ProductDetailPage').then(m => ({ default: m.ProductDetailPage })));
const ProductCompareModal = React.lazy(() => import('./storefront/ProductCompareModal').then(m => ({ default: m.ProductCompareModal })));
const CartAndCheckoutModal = React.lazy(() => import('./storefront/CartAndCheckoutModal').then(m => ({ default: m.CartAndCheckoutModal })));
const BlogView = React.lazy(() => import('./storefront/BlogView').then(m => ({ default: m.BlogView })));
const StaticPageView = React.lazy(() => import('./storefront/StaticPagesModal').then(m => ({ default: m.StaticPageView })));
const CustomerMemoryHubTile = React.lazy(() => import('../pieces/customer-memory/ui/CustomerMemoryHubTile').then(m => ({ default: m.CustomerMemoryHubTile })));
const UserDashboardPage = React.lazy(() => import('./storefront/pages/UserDashboardPage').then(m => ({ default: m.UserDashboardPage })));
const HelpCenterPage = React.lazy(() => import('./storefront/pages/HelpCenterPage').then(m => ({ default: m.HelpCenterPage })));
const SiteVisualEditor = React.lazy(() => import('./storefront/SiteVisualEditor').then(m => ({ default: m.SiteVisualEditor })));
import { getSavedSupportPhone } from '../utils/supportChatStore';

import {
  SiteConfig,
  BlogPost,
  StaticPage,
  CategoryDetail,
  INITIAL_SITE_CONFIG,
  INITIAL_BLOG_POSTS,
  INITIAL_STATIC_PAGES,
  INITIAL_CATEGORIES,
  SITE_CONFIG_STORAGE_KEY,
  SITE_CONFIG_UPDATED_EVENT,
  loadSiteConfig,
  fetchRemoteSiteConfig,
  pickSiteText,
  sanitizeSiteConfigUrl,
} from '../utils/cmsStore';
import { GORDIYEH_BRAND, toCanonicalProductUrl } from '../gordiyehKit';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock,
  Truck,
  ShieldCheck,
  Headphones,
  BookOpen,
  Filter,
  Laptop,
  Home,
  Tent,
  Leaf,
  Dumbbell,
  Briefcase,
  Car,
  BedDouble,
  Gamepad2,
  Grid,
  HelpCircle,
  Mail,
  Bell,
  Zap,
  Send,
  Instagram,
  Youtube,
  Phone,
  CheckCircle2,
  RotateCcw,
  MessageSquareText,
  Award,
  CreditCard,
  Landmark,
  MapPin,
  ShoppingBag,
  X,
  Sparkles,
  Edit3,
} from 'lucide-react';
import { formatCurrency } from '../utils';
import {
  applyAccessibilityPrefs,
  loadAccessibilityPrefs,
  speakPersianText,
  A11Y_UPDATED_EVENT,
} from '../utils/accessibility';

interface StorefrontViewProps {
  products: CanonicalProduct[];
  currency: Currency;
  onOrderCreated: (orderData: any) => void;
  onSwitchToSupervisor?: () => void;
  onSwitchSupplierOffer?: (productId: string, offerId: string) => void;
  networkMode?: NetworkResilienceMode;
  onNetworkModeChange?: (mode: NetworkResilienceMode) => void;
  pendingApprovalsCount?: number;
  pendingManualTasksCount?: number;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  products,
  currency,
  onOrderCreated,
  onSwitchToSupervisor,
}) => {
  // Navigation: Active Page in Storefront
  const [activeStorePage, setActiveStorePage] = useState<StorefrontPage>('HOME');

  // Search & Navigation
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isMegaMenuOpen, setIsMegaMenuOpen] = useState<boolean>(false);

  // Cart state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [cartToast, setCartToast] = useState<{ title: string } | null>(null);
  const cartToastTimerRef = useRef<number | null>(null);

  // Compare state
  const [compareList, setCompareList] = useState<CanonicalProduct[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState<boolean>(false);

  // PDP (Product Detail Page)
  const [selectedProduct, setSelectedProduct] = useState<CanonicalProduct | null>(null);

  // Payment Gateway Callback Return Verification Banner
  const [paymentReturnBanner, setPaymentReturnBanner] = useState<{
    status: 'verifying' | 'success' | 'error';
    message: string;
    orderNumber?: string;
    refId?: string;
  } | null>(null);

  // Hero carousel active slide (Desktop auto-rotate every 6s paused on hover; disabled < 768px)
  const [heroSlide, setHeroSlide] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);

  // Footer newsletter state
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  useEffect(() => {
    applyAccessibilityPrefs(loadAccessibilityPrefs());
    const syncA11y = () => applyAccessibilityPrefs(loadAccessibilityPrefs());
    window.addEventListener(A11Y_UPDATED_EVENT, syncA11y);
    return () => window.removeEventListener(A11Y_UPDATED_EVENT, syncA11y);
  }, []);

  const announceForScreenReader = (msg: string) => {
    setLiveAnnouncement(msg);
    if (loadAccessibilityPrefs().voiceReadout) {
      speakPersianText(msg);
    }
  };
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterFeedback, setNewsletterFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Horizontal product slider tracks
  const sliderRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scrollSlider = (sliderKey: string, direction: 'next' | 'prev') => {
    const track = sliderRefs.current[sliderKey];
    if (!track) return;
    track.scrollBy({
      left: direction === 'next' ? -300 : 300,
      behavior: 'smooth',
    });
  };

  // Interactive FAQ Accordion state
  const [openHomeFaqId, setOpenHomeFaqId] = useState<string | null>('faq-shipping');
  const [canQuickEditTexts, setCanQuickEditTexts] = useState(false);
  const [isQuickEditorOpen, setIsQuickEditorOpen] = useState(false);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newsletterEmail.trim();
    if (!trimmed || !trimmed.includes('@')) return;
    setNewsletterSubmitting(true);
    setNewsletterFeedback(null);
    try {
      const res = await fetch('/api/v1/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNewsletterFeedback({ ok: false, text: json?.error || 'نشانی ایمیل معتبر نیست.' });
        return;
      }
      setNewsletterSubscribed(true);
      setNewsletterFeedback({ ok: true, text: json?.message || 'ایمیل شما با موفقیت ثبت شد.' });
      setNewsletterEmail('');
      window.setTimeout(() => {
        setNewsletterSubscribed(false);
        setNewsletterFeedback(null);
      }, 6000);
    } catch {
      setNewsletterFeedback({ ok: false, text: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setNewsletterSubmitting(false);
    }
  };

  // Site Config State (Live-synced with SQLite & Admin SiteTextsManager)
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(() => loadSiteConfig());

  const heroSlideCount = useMemo(() => {
    const slides = (siteConfig.heroSlides && siteConfig.heroSlides.length > 0
      ? siteConfig.heroSlides
      : INITIAL_SITE_CONFIG.heroSlides || []
    ).filter((s) => s.enabled !== false);
    return Math.max(1, slides.length);
  }, [siteConfig.heroSlides]);

  useEffect(() => {
    if (typeof window === 'undefined' || activeStorePage !== 'HOME' || selectedProduct || heroSlideCount <= 1) return;
    const desktopMq = window.matchMedia('(min-width: 768px)');
    if (!desktopMq.matches || isHeroPaused) return;
    const timer = window.setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % heroSlideCount);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activeStorePage, selectedProduct, isHeroPaused, heroSlideCount]);

  useEffect(() => {
    let active = true;
    fetchRemoteSiteConfig().then((remote) => {
      if (active && remote) setSiteConfig(remote);
    });
    fetch('/api/v1/admin/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const perms: string[] = Array.isArray(data.permissions) ? data.permissions : [];
        if (data.isSuperAdmin || perms.includes('cms.content') || perms.includes('cms.design')) {
          setCanQuickEditTexts(true);
        }
      })
      .catch(() => {});

    const syncSiteConfig = () => setSiteConfig(loadSiteConfig());
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === SITE_CONFIG_STORAGE_KEY) {
        syncSiteConfig();
      }
    };
    window.addEventListener(SITE_CONFIG_UPDATED_EVENT, syncSiteConfig);
    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      window.removeEventListener(SITE_CONFIG_UPDATED_EVENT, syncSiteConfig);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_callback') !== '1') return;

    const authority = params.get('Authority') || params.get('trackId') || params.get('id') || '';
    const status = params.get('Status') || params.get('status') || '';
    const success = params.get('success') ?? undefined;
    const orderId = params.get('orderId') || undefined;
    const txId = params.get('txId') || undefined;

    window.history.replaceState({}, '', window.location.pathname);
    setPaymentReturnBanner({
      status: 'verifying',
      message: 'در حال استعلام و تایید نهایی تراکنش از درگاه بانکی...',
    });

    let paymentVerifyToken: string | undefined;
    if (orderId) {
      try {
        paymentVerifyToken = sessionStorage.getItem(`gordiyeh_pay_verify_${orderId}`) || undefined;
      } catch {}
    }

    fetch('/api/v1/payment/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authority,
        status,
        success,
        orderId,
        txId,
        ...(paymentVerifyToken ? { paymentVerifyToken } : {}),
      }),
    })
      .then((res) => res.json().catch(() => ({})))
      .then((data) => {
        if (orderId) {
          try {
            sessionStorage.removeItem(`gordiyeh_pay_verify_${orderId}`);
          } catch {}
        }
        const targetId = data?.orderNumber || data?.orderId || orderId;
        const isPaid = Boolean(data?.success === true && data?.orderStatus === 'PAID');
        const nextStatus = data?.orderStatus || (isPaid ? 'PAID' : 'CANCELLED');
        try {
          const existing = JSON.parse(localStorage.getItem('commerce_os_orders') || '[]');
          if (Array.isArray(existing) && targetId) {
            const next = existing.map((o: any) =>
              o.id === targetId || o.orderNumber === targetId
                ? { ...o, status: nextStatus, trackingNumber: data?.refId || o.trackingNumber }
                : o
            );
            localStorage.setItem('commerce_os_orders', JSON.stringify(next));
          }
        } catch {}

        if (isPaid) {
          setCart([]);
          setPaymentReturnBanner({
            status: 'success',
            orderNumber: targetId,
            refId: data?.refId,
            message: `پرداخت با موفقیت تایید شد${data?.refId ? ` (کد پیگیری بانکی: ${data.refId})` : ''}.`,
          });
        } else {
          setPaymentReturnBanner({
            status: 'error',
            orderNumber: targetId,
            message: data?.message || data?.error || 'پرداخت بانکی لغو شد یا تایید نگردید.',
          });
        }
      })
      .catch(() => {
        setPaymentReturnBanner({
          status: 'error',
          message: 'خطا در استعلام وضعیت پرداخت از سرور. لطفاً از پنل کاربری وضعیت سفارش را بررسی کنید.',
        });
      });
  }, []);

  const [blogPosts, setBlogPosts] = useState<BlogPost[]>(INITIAL_BLOG_POSTS);
  const [staticPages] = useState<StaticPage[]>(INITIAL_STATIC_PAGES);
  const [categoriesList] = useState<CategoryDetail[]>(INITIAL_CATEGORIES);

  useEffect(() => {
    let active = true;
    fetch('/api/documents?kind=article')
      .then((res) => res.json())
      .then((res) => {
        if (!active || !res?.success || !Array.isArray(res.data)) return;
        const remoteDocs = res.data as UnifiedDocument[];
        const seenSlugs = new Set<string>();
        const merged: BlogPost[] = [];

        for (const doc of remoteDocs) {
          seenSlugs.add(doc.slug);
          merged.push({
            id: doc.id,
            slug: doc.slug,
            title: doc.title,
            excerpt: doc.seoDescription || doc.derivedPlainText?.slice(0, 160) || '',
            content: doc.derivedPlainText || '',
            author: doc.author || 'گُردیه',
            category: 'راهنمای خرید',
            coverImage: doc.coverImage || HOMEPAGE_MEDIA.heroProjector,
            publishedAt: doc.publishedAt
              ? new Date(doc.publishedAt).toLocaleDateString('fa-IR')
              : '۱۴۰۴',
            readingTimeMinutes: Math.max(2, Math.ceil((doc.derivedPlainText?.length || 500) / 450)),
            tags: ['تکنولوژی', 'گُردیه'],
            isAIGenerated: false,
            delegationMode: 'MANUAL',
            podcastAudioUrl: doc.podcastAudioUrl,
            podcastConfig: doc.podcastConfig,
            coverFrameEnabled: doc.coverFrameEnabled ?? true,
            coverFrameVariant: doc.coverFrameVariant || 'editorial',
            coverThemePreset: doc.coverThemePreset || 'botanical-dark',
          });
        }

        for (const seed of INITIAL_BLOG_POSTS) {
          if (!seenSlugs.has(seed.slug)) {
            seenSlugs.add(seed.slug);
            merged.push(seed);
          }
        }

        if (merged.length > 0) {
          setBlogPosts(merged);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Modals state
  const [isCustomerMemoryOpen, setIsCustomerMemoryOpen] = useState(false);
  const [activeStaticPageSlug, setActiveStaticPageSlug] = useState<string | null>(null);
  const [aiSupportTrigger, setAiSupportTrigger] = useState<{
    product: CanonicalProduct;
    nonce: number;
  } | null>(null);

  // Sort State
  const [sortOption, setSortOption] = useState<SortOption>('relevant');

  // Max catalog price calculation
  const maxCatalogPrice = useMemo(() => {
    return Math.max(...products.map(p => p.retailPrice), 50000000);
  }, [products]);

  // Filter State with LocalStorage persistence
  const STOREFRONT_FILTER_KEY = 'commerce_storefront_filters';
  const [filters, setFilters] = useState<FilterState>(() => {
    try {
      const saved = localStorage.getItem(STOREFRONT_FILTER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          searchWithin: parsed.searchWithin || '',
          selectedCategory: parsed.selectedCategory || 'ALL',
          selectedSubCategory: parsed.selectedSubCategory,
          selectedBrands: Array.isArray(parsed.selectedBrands) ? parsed.selectedBrands : [],
          inStockOnly: !!parsed.inStockOnly,
          expressDeliveryOnly: !!parsed.expressDeliveryOnly,
          originalOnly: !!parsed.originalOnly,
          discountOnly: !!parsed.discountOnly,
          minPrice: typeof parsed.minPrice === 'number' ? parsed.minPrice : 0,
          maxPrice: typeof parsed.maxPrice === 'number' ? parsed.maxPrice : maxCatalogPrice,
        };
      }
    } catch {
      // ignore
    }
    return {
      searchWithin: '',
      selectedCategory: 'ALL',
      selectedSubCategory: undefined,
      selectedBrands: [],
      inStockOnly: false,
      expressDeliveryOnly: false,
      originalOnly: false,
      discountOnly: false,
      minPrice: 0,
      maxPrice: maxCatalogPrice,
    };
  });

  // Mobile Filter Drawer State
  const [isMobileFilterDrawerOpen, setIsMobileFilterDrawerOpen] = useState(false);
  const customerMemoryDialogRef = useModalAccessibility<HTMLDivElement>(isCustomerMemoryOpen, () => setIsCustomerMemoryOpen(false));
  const mobileFilterDialogRef = useModalAccessibility<HTMLDivElement>(isMobileFilterDrawerOpen, () => setIsMobileFilterDrawerOpen(false));
  const [dashboardInitialTab, setDashboardInitialTab] = useState<'overview' | 'orders' | 'chats' | 'addresses' | 'profile' | 'privacy'>('overview');

  const slugify = (text: string) => {
    return text
      .toString()
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^\w\u0600-\u06FF-]+/g, '')
      .replace(/--+/g, '-')
      .replace(/^-+/, '')
      .replace(/-+$/, '');
  };

  const handleOpenProduct = (p: CanonicalProduct, replaceUrl: boolean = false) => {
    setSelectedProduct(p);
    const targetPath = toCanonicalProductUrl(p.id);
    if (window.location.pathname !== targetPath) {
      if (replaceUrl) {
        window.history.replaceState({ productId: p.id }, '', targetPath);
      } else {
        window.history.pushState({ productId: p.id }, '', targetPath);
      }
    }
    scrollToTop();
  };

  const handleCloseProduct = () => {
    setSelectedProduct(null);
    if (window.location.pathname.startsWith('/product/')) {
      window.history.pushState(null, '', '/');
    }
    scrollToTop();
  };

  const openStaticPage = (slug: string) => {
    setSelectedProduct(null);
    setActiveStaticPageSlug(slug);
    const target = `/page/${slug}`;
    if (window.location.pathname !== target) {
      window.history.pushState(null, '', target);
    }
    scrollToTop();
  };

  const closeStaticPage = () => {
    setActiveStaticPageSlug(null);
    if (window.location.pathname.startsWith('/page/')) {
      window.history.pushState(null, '', '/');
    }
  };

  const navigatePage = (page: StorefrontPage, customPath?: string) => {
    setSelectedProduct(null);
    setActiveStaticPageSlug(null);
    setActiveStorePage(page);
    let path = customPath || '/';
    if (!customPath) {
      if (page === 'BLOG') path = '/blog';
      else if (page === 'HELP_CENTER') path = '/help';
      else if (page === 'USER_DASHBOARD') path = '/account';
      else if (page === 'CATALOG') path = '/catalog';
    }

    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    scrollToTop();
  };

  // URL Deep-Linking & History Synchronizer
  useEffect(() => {
    const syncRouteFromLocation = () => {
      try {
        const path = decodeURIComponent(window.location.pathname);

        // Static page route: /page/:slug
        const pageMatch = path.match(/^\/page\/([a-zA-Z0-9_-]+)/);
        if (pageMatch) {
          const slug = pageMatch[1].toLowerCase();
          setActiveStaticPageSlug(slug);
          setSelectedProduct(null);
          return;
        } else if (path === '/terms' || path === '/privacy' || path === '/cookies') {
          setActiveStaticPageSlug(path.slice(1));
          setSelectedProduct(null);
          return;
        } else {
          setActiveStaticPageSlug(null);
        }

        // Product detail route: /product/:slug or legacy /product/:id...
        const prodMatch = path.match(/^\/product\/([a-zA-Z0-9_-]+)/);
        if (prodMatch) {
          const param = prodMatch[1].toLowerCase();
          const prod = products.find(p => {
            const canonPath = toCanonicalProductUrl(p.id).toLowerCase();
            const canonSlug = canonPath.replace('/product/', '');
            return p.slug === param || canonSlug === param || p.id.toLowerCase() === param || param.startsWith(p.id.toLowerCase());
          });
          if (prod) {
            setSelectedProduct(prod);
            return;
          }
        } else {
          // Direct legacy product routes like /pro-beam, /g-lamp, /auto-shaker, /massage-gun
          const directProd = products.find(p => {
            const canonPath = toCanonicalProductUrl(p.id).toLowerCase();
            return path === canonPath || (p.slug && path === `/${p.slug}`);
          });
          if (directProd) {
            setSelectedProduct(directProd);
            return;
          }
          setSelectedProduct(null);
        }

        // Category route: /category/:slug
        const catMatch = path.match(/^\/category\/([a-zA-Z0-9_-]+)/);
        if (catMatch) {
          const slug = catMatch[1];
          const categoryMap: Record<string, string> = {
            'digital': 'کالای دیجیتال',
            'smart-home': 'لوازم خانگی هوشمند',
            'travel-camping': 'سفر و کمپینگ',
            'beauty-health': 'زیبایی و سلامت'
          };
          const catName = categoryMap[slug];
          if (catName) {
            setFilters(prev => ({ ...prev, selectedCategory: catName, selectedSubCategory: undefined }));
            setActiveStorePage('CATALOG');
            return;
          }
        }

        if (path.startsWith('/blog')) {
          setActiveStorePage('BLOG');
        } else if (path.startsWith('/help') || path.startsWith('/faq')) {
          setActiveStorePage('HELP_CENTER');
        } else if (
          path.startsWith('/account') ||
          path.startsWith('/dashboard') ||
          path.startsWith('/profile') ||
          path.startsWith('/login') ||
          path.startsWith('/orders')
        ) {
          setActiveStorePage('USER_DASHBOARD');
        } else if (path === '/catalog' || path === '/search') {
          setActiveStorePage('CATALOG');
        } else if (path === '/' || path === '') {
          setActiveStorePage('HOME');
        }
      } catch (err) {
        console.error('Failed to sync route from location:', err);
      }
    };

    syncRouteFromLocation();
    window.addEventListener('popstate', syncRouteFromLocation);
    return () => window.removeEventListener('popstate', syncRouteFromLocation);
  }, [products]);

  // Active filters count for mobile badge
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.selectedCategory !== 'ALL') count++;
    if (filters.selectedSubCategory) count++;
    if (filters.selectedBrands.length > 0) count += filters.selectedBrands.length;
    if (filters.inStockOnly) count++;
    if (filters.expressDeliveryOnly) count++;
    if (filters.originalOnly) count++;
    if (filters.discountOnly) count++;
    if (filters.searchWithin) count++;
    if (filters.minPrice > 0 || (filters.maxPrice < maxCatalogPrice && filters.maxPrice > 0)) count++;
    return count;
  }, [filters, maxCatalogPrice]);

  // Save storefront filters to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem(STOREFRONT_FILTER_KEY, JSON.stringify(filters));
    } catch {
      // ignore
    }
  }, [filters]);

  // Pagination for category listing (Layout Spec T2: 24 products per page)
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 24;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filters, sortOption]);

  // Cart operations
  const handleAddToCart = (product: CanonicalProduct, quantity: number = 1, selectedColor?: string) => {
    setCart(prevCart => {
      const existingIndex = prevCart.findIndex(
        item => item.product.id === product.id && item.selectedColor === selectedColor
      );

      if (existingIndex > -1) {
        const newCart = [...prevCart];
        newCart[existingIndex].quantity += quantity;
        return newCart;
      } else {
        return [
          ...prevCart,
          {
            product,
            quantity,
            selectedColor: selectedColor || (product.colors && product.colors[0]?.name),
            unitPrice: product.retailPrice,
          }
        ];
      }
    });
    announceForScreenReader(`محصول ${product.title} به سبد خرید اضافه شد.`);
    setCartToast({ title: product.title });
    if (cartToastTimerRef.current) {
      window.clearTimeout(cartToastTimerRef.current);
    }
    cartToastTimerRef.current = window.setTimeout(() => {
      setCartToast(null);
    }, 4000);
  };

  const handleUpdateCartQuantity = (productId: string, delta: number, selectedColor?: string) => {
    setCart(prevCart => {
      return prevCart
        .map(item => {
          if (item.product.id === productId && item.selectedColor === selectedColor) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const handleRemoveCartItem = (productId: string, selectedColor?: string) => {
    setCart(prevCart => prevCart.filter(item => !(item.product.id === productId && item.selectedColor === selectedColor)));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const cartTotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
  }, [cart]);

  const cartCount = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  // Compare handlers
  const handleToggleCompare = (product: CanonicalProduct) => {
    setCompareList(prev => {
      const exists = prev.some(p => p.id === product.id);
      if (exists) {
        return prev.filter(p => p.id !== product.id);
      } else {
        if (prev.length >= 4) {
          return prev;
        }
        return [...prev, product];
      }
    });
  };

  const handleRemoveFromCompare = (productId: string) => {
    setCompareList(prev => prev.filter(p => p.id !== productId));
  };

  // Categories list extraction
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  // Filtering & Sorting Products
  const filteredProducts = useMemo(() => {
    return products.filter(product => {
      // 1. Search Query
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesTitle = product.title.toLowerCase().includes(query);
        const matchesBrand = product.brand.toLowerCase().includes(query) || (product.brandFa && product.brandFa.includes(query));
        const matchesCat = product.category.toLowerCase().includes(query) || (product.subCategory && product.subCategory.toLowerCase().includes(query));
        const matchesSKU = product.sku.toLowerCase().includes(query);
        if (!matchesTitle && !matchesBrand && !matchesCat && !matchesSKU) {
          return false;
        }
      }

      // 2. Search Within results
      if (filters.searchWithin.trim()) {
        const q = filters.searchWithin.toLowerCase();
        if (!product.title.toLowerCase().includes(q)) return false;
      }

      // 3. Category Filter
      if (filters.selectedCategory !== 'ALL' && product.category !== filters.selectedCategory) {
        return false;
      }

      // 4. SubCategory Filter
      if (filters.selectedSubCategory && product.subCategory !== filters.selectedSubCategory) {
        return false;
      }

      // 5. Brand Filter
      if (filters.selectedBrands.length > 0) {
        const brandMatch = 
          filters.selectedBrands.includes(product.brand) || 
          (product.brandFa && filters.selectedBrands.includes(product.brandFa));
        if (!brandMatch) {
          return false;
        }
      }

      // 6. In Stock Only
      const activeOffer = product.supplierOffers.find(o => o.id === product.selectedOfferId) || product.supplierOffers[0];
      if (filters.inStockOnly && (!activeOffer || activeOffer.stock <= 0)) {
        return false;
      }

      // 7. Express Delivery
      if (filters.expressDeliveryOnly && (activeOffer?.dispatchTimeHours || 24) > 6) {
        return false;
      }

      // 8. Discounted Only
      if (filters.discountOnly) {
        const hasDiscount = (product.discountPercent && product.discountPercent > 0) || 
                            (product.originalPrice && product.originalPrice > product.retailPrice);
        if (!hasDiscount) return false;
      }

      // 9. Price Range
      if (product.retailPrice < filters.minPrice) return false;
      if (product.retailPrice > filters.maxPrice) return false;

      return true;
    }).sort((a, b) => {
      if (sortOption === 'price_asc') return a.retailPrice - b.retailPrice;
      if (sortOption === 'price_desc') return b.retailPrice - a.retailPrice;
      if (sortOption === 'bestseller') return (b.winnerScore || 0) - (a.winnerScore || 0);
      if (sortOption === 'views') return (b.ratingCount || 0) - (a.ratingCount || 0);
      if (sortOption === 'discount') {
        const discA = a.discountPercent || 0;
        const discB = b.discountPercent || 0;
        return discB - discA;
      }
      if (sortOption === 'newest') return (b.winnerScore || 0) - (a.winnerScore || 0);
      return 0; // 'relevant'
    });
  }, [products, searchTerm, filters, sortOption]);

  // Paginated products
  const paginatedProducts = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredProducts.slice(startIndex, startIndex + pageSize);
  }, [filteredProducts, currentPage]);

  const totalPages = Math.ceil(filteredProducts.length / pageSize) || 1;

  // Homepage Sliders Config (Visibility + Auto Deduplicate vs Manual Mode)
  const sliderVisibility = siteConfig?.homepageSliders ?? {
    showDiscounts: true,
    showNewest: true,
    showBestsellers: false,
    deduplicateMode: 'auto' as const,
    discountProductIds: [],
    newestProductIds: [],
    bestsellerProductIds: [],
  };

  const { discountedProducts, newestProducts, bestSellerProducts } = useMemo(() => {
    const isManual = sliderVisibility.deduplicateMode === 'manual';

    if (isManual) {
      const pickByIds = (ids: string[] | undefined, fallback: CanonicalProduct[]) => {
        if (Array.isArray(ids) && ids.length > 0) {
          const picked = ids
            .map((id) => products.find((p) => p.id === id))
            .filter((p): p is CanonicalProduct => Boolean(p));
          if (picked.length > 0) return picked;
        }
        return fallback;
      };

      const naturalDiscounted = products
        .filter((p) => (p.discountPercent && p.discountPercent > 0) || (p.originalPrice && p.originalPrice > p.retailPrice))
        .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));

      const naturalNewest = [...products].reverse().slice(0, 8);
      const naturalBestsellers = [...products]
        .sort((a, b) => (b.totalSold30d || 0) - (a.totalSold30d || 0))
        .slice(0, 8);

      return {
        discountedProducts: pickByIds(sliderVisibility.discountProductIds, naturalDiscounted),
        newestProducts: pickByIds(sliderVisibility.newestProductIds, naturalNewest),
        bestSellerProducts: pickByIds(sliderVisibility.bestsellerProductIds, naturalBestsellers),
      };
    }

    const usedIds = new Set<string>();

    const discounted = products
      .filter((p) => (p.discountPercent && p.discountPercent > 0) || (p.originalPrice && p.originalPrice > p.retailPrice))
      .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));

    if (sliderVisibility.showDiscounts) {
      discounted.forEach((p) => usedIds.add(p.id));
    }

    const newestPool = products.filter((p) => !usedIds.has(p.id));
    const newest = (newestPool.length >= 3 ? newestPool : [...products].reverse()).slice(0, 8);
    if (sliderVisibility.showNewest) {
      newest.forEach((p) => usedIds.add(p.id));
    }

    const bestSellerPool = products.filter((p) => !usedIds.has(p.id));
    const bestsellers = (bestSellerPool.length >= 3 ? [...bestSellerPool] : [...products])
      .sort((a, b) => (b.totalSold30d || 0) - (a.totalSold30d || 0))
      .slice(0, 8);

    return {
      discountedProducts: discounted,
      newestProducts: newest,
      bestSellerProducts: bestsellers,
    };
  }, [
    products,
    sliderVisibility.showDiscounts,
    sliderVisibility.showNewest,
    sliderVisibility.deduplicateMode,
    sliderVisibility.discountProductIds,
    sliderVisibility.newestProductIds,
    sliderVisibility.bestsellerProductIds,
  ]);

  const handleSelectCategory = (categoryName: string, subCategoryName?: string) => {
    setSelectedProduct(null);
    setFilters(prev => ({
      ...prev,
      selectedCategory: categoryName,
      selectedSubCategory: subCategoryName
    }));
    setIsMegaMenuOpen(false);
    setActiveStorePage('CATALOG');
    const catSlug = categoryTiles.find(c => c.name === categoryName)?.slug;
    const path = catSlug ? `/category/${catSlug}` : '/catalog';
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    scrollToTop();
  };

  const handleResetFilters = () => {
    setFilters({
      searchWithin: '',
      selectedCategory: 'ALL',
      selectedSubCategory: undefined,
      selectedBrands: [],
      inStockOnly: false,
      expressDeliveryOnly: false,
      originalOnly: false,
      discountOnly: false,
      minPrice: 0,
      maxPrice: maxCatalogPrice,
    });
    setSearchTerm('');
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Dynamic SiteConfig-driven Homepage & Global Sections
  const homeSectionsCfg = siteConfig?.homeSections || INITIAL_SITE_CONFIG.homeSections!;
  const defHomeSections = INITIAL_SITE_CONFIG.homeSections!;
  const hs = {
    heroSecondaryCtaLabel: pickSiteText(homeSectionsCfg.heroSecondaryCtaLabel, defHomeSections.heroSecondaryCtaLabel),
    discountsTitle: pickSiteText(homeSectionsCfg.discountsTitle, defHomeSections.discountsTitle),
    discountsSubtitle: pickSiteText(homeSectionsCfg.discountsSubtitle, defHomeSections.discountsSubtitle),
    discountsCtaLabel: pickSiteText(homeSectionsCfg.discountsCtaLabel, defHomeSections.discountsCtaLabel),
    categoriesSectionTitle: pickSiteText(homeSectionsCfg.categoriesSectionTitle, defHomeSections.categoriesSectionTitle),
    categoryViewCtaLabel: pickSiteText(homeSectionsCfg.categoryViewCtaLabel, defHomeSections.categoryViewCtaLabel),
    newestTitle: pickSiteText(homeSectionsCfg.newestTitle, defHomeSections.newestTitle),
    newestSubtitleAuto: pickSiteText(homeSectionsCfg.newestSubtitleAuto, defHomeSections.newestSubtitleAuto),
    newestSubtitleManual: pickSiteText(homeSectionsCfg.newestSubtitleManual, defHomeSections.newestSubtitleManual),
    newestCtaLabel: pickSiteText(homeSectionsCfg.newestCtaLabel, defHomeSections.newestCtaLabel),
    situationsSectionTitle: pickSiteText(homeSectionsCfg.situationsSectionTitle, defHomeSections.situationsSectionTitle),
    bestsellersTitle: pickSiteText(homeSectionsCfg.bestsellersTitle, defHomeSections.bestsellersTitle),
    bestsellersSubtitle: pickSiteText(homeSectionsCfg.bestsellersSubtitle, defHomeSections.bestsellersSubtitle),
    bestsellersCtaLabel: pickSiteText(homeSectionsCfg.bestsellersCtaLabel, defHomeSections.bestsellersCtaLabel),
    blogSectionTitle: pickSiteText(homeSectionsCfg.blogSectionTitle, defHomeSections.blogSectionTitle),
    blogSectionCtaLabel: pickSiteText(homeSectionsCfg.blogSectionCtaLabel, defHomeSections.blogSectionCtaLabel),
    blogCardReadLabel: pickSiteText(homeSectionsCfg.blogCardReadLabel, defHomeSections.blogCardReadLabel),
    faqEyebrow: pickSiteText(homeSectionsCfg.faqEyebrow, defHomeSections.faqEyebrow),
    faqTitle: pickSiteText(homeSectionsCfg.faqTitle, defHomeSections.faqTitle),
    faqSubtitle: pickSiteText(homeSectionsCfg.faqSubtitle, defHomeSections.faqSubtitle),
    faqCtaLabel: pickSiteText(homeSectionsCfg.faqCtaLabel, defHomeSections.faqCtaLabel),
    consultationEnabled: homeSectionsCfg.consultationEnabled !== false,
    consultationTitle: pickSiteText(homeSectionsCfg.consultationTitle, defHomeSections.consultationTitle),
    consultationSubtitle: pickSiteText(homeSectionsCfg.consultationSubtitle, defHomeSections.consultationSubtitle),
    consultationCtaLabel: pickSiteText(homeSectionsCfg.consultationCtaLabel, defHomeSections.consultationCtaLabel),
  };

  const catCfg = siteConfig?.catalogTexts || INITIAL_SITE_CONFIG.catalogTexts!;
  const defCatCfg = INITIAL_SITE_CONFIG.catalogTexts!;
  const catTexts = {
    breadcrumbHome: pickSiteText(catCfg.breadcrumbHome, defCatCfg.breadcrumbHome),
    allProductsBreadcrumb: pickSiteText(catCfg.allProductsBreadcrumb, defCatCfg.allProductsBreadcrumb),
    allProductsTitle: pickSiteText(catCfg.allProductsTitle, defCatCfg.allProductsTitle),
    countSuffix: pickSiteText(catCfg.countSuffix, defCatCfg.countSuffix),
    allSubcategoriesLabel: pickSiteText(catCfg.allSubcategoriesLabel, defCatCfg.allSubcategoriesLabel),
    emptyTitle: pickSiteText(catCfg.emptyTitle, defCatCfg.emptyTitle),
    emptySubtitle: pickSiteText(catCfg.emptySubtitle, defCatCfg.emptySubtitle),
    emptyResetLabel: pickSiteText(catCfg.emptyResetLabel, defCatCfg.emptyResetLabel),
    guideHeadingPrefix: pickSiteText(catCfg.guideHeadingPrefix, defCatCfg.guideHeadingPrefix),
    criteriaHeading: pickSiteText(catCfg.criteriaHeading, defCatCfg.criteriaHeading),
  };

  const fCfg = siteConfig?.footerTexts || INITIAL_SITE_CONFIG.footerTexts!;
  const defFCfg = INITIAL_SITE_CONFIG.footerTexts!;
  const ft = {
    newsletterHeading: pickSiteText(fCfg.newsletterHeading, defFCfg.newsletterHeading),
    newsletterSubtitle: pickSiteText(fCfg.newsletterSubtitle, defFCfg.newsletterSubtitle),
    newsletterPlaceholder: pickSiteText(fCfg.newsletterPlaceholder, defFCfg.newsletterPlaceholder),
    newsletterButton: pickSiteText(fCfg.newsletterButton, defFCfg.newsletterButton),
    quickLinksTitle: pickSiteText(fCfg.quickLinksTitle, defFCfg.quickLinksTitle),
    guideLinksTitle: pickSiteText(fCfg.guideLinksTitle, defFCfg.guideLinksTitle),
    socialTitle: pickSiteText(fCfg.socialTitle, defFCfg.socialTitle),
    socialBadgePrefix: pickSiteText(fCfg.socialBadgePrefix, defFCfg.socialBadgePrefix),
    safePurchaseTitle: pickSiteText(fCfg.safePurchaseTitle, defFCfg.safePurchaseTitle),
    safePurchaseSubtitle: pickSiteText(fCfg.safePurchaseSubtitle, defFCfg.safePurchaseSubtitle),
    copyrightText: pickSiteText(fCfg.copyrightText, defFCfg.copyrightText),
    quickLinks: (Array.isArray(fCfg.quickLinks) ? fCfg.quickLinks : defFCfg.quickLinks).filter((l) => l.enabled !== false),
    guideLinks: (Array.isArray(fCfg.guideLinks) ? fCfg.guideLinks : defFCfg.guideLinks).filter((l) => l.enabled !== false),
    trustTiles: (Array.isArray(fCfg.trustTiles) ? fCfg.trustTiles : defFCfg.trustTiles).filter((t) => t.enabled !== false),
  };

  const DEFAULT_TILE_MEDIA_BY_ID: Record<string, string> = {
    hero_slide_1: HOMEPAGE_MEDIA.heroProjector,
    hero_slide_2: HOMEPAGE_MEDIA.spotlightGlamp,
    hero_slide_3: HOMEPAGE_MEDIA.spotlightShaker,
    spot_1: HOMEPAGE_MEDIA.heroProjector,
    spot_2: HOMEPAGE_MEDIA.spotlightGlamp,
    spot_3: HOMEPAGE_MEDIA.spotlightShaker,
    cat_tile_digital: HOMEPAGE_MEDIA.categories.digital,
    cat_tile_smart_home: HOMEPAGE_MEDIA.categories.smartHome,
    cat_tile_travel: HOMEPAGE_MEDIA.categories.travelCamping,
    cat_tile_beauty: HOMEPAGE_MEDIA.categories.beautyHealth,
    sit_gym: HOMEPAGE_MEDIA.situations.afterGym,
    sit_desk: HOMEPAGE_MEDIA.situations.workDesk,
    sit_road: HOMEPAGE_MEDIA.situations.roadTrip,
    sit_bedroom: HOMEPAGE_MEDIA.situations.bedroomStars,
    sit_game: HOMEPAGE_MEDIA.situations.gamepadTv,
    sit_clean: HOMEPAGE_MEDIA.situations.robotVacuum,
  };

  const heroSlides = useMemo(() => {
    const rawSlides = (
      Array.isArray(siteConfig?.heroSlides)
        ? siteConfig.heroSlides
        : INITIAL_SITE_CONFIG.heroSlides || []
    ).filter((s) => s.enabled !== false);
    const activeSlides = rawSlides.length > 0 ? rawSlides : INITIAL_SITE_CONFIG.heroSlides || [];
    return activeSlides.map((s, idx) => ({
      id: s.id,
      badge: idx === 0 ? pickSiteText(siteConfig?.heroBadge, s.badge) : s.badge,
      title: idx === 0 ? pickSiteText(siteConfig?.heroHeadline, s.title) : s.title,
      subtitle: idx === 0 ? pickSiteText(siteConfig?.heroSubheadline, s.subtitle) : s.subtitle,
      cta: s.ctaLabel,
      cat: s.category || 'ALL',
      targetProductId: s.targetProductId,
      ctaUrl: s.ctaUrl,
      image:
        (idx === 0 && siteConfig?.heroBannerUrl ? siteConfig.heroBannerUrl : s.imageUrl) ||
        DEFAULT_TILE_MEDIA_BY_ID[s.id] ||
        HOMEPAGE_MEDIA.heroProjector,
      alt: s.alt || s.title,
    }));
  }, [siteConfig?.heroSlides, siteConfig?.heroBadge, siteConfig?.heroHeadline, siteConfig?.heroSubheadline, siteConfig?.heroBannerUrl]);

  const activeHeroSlide = heroSlides[heroSlide % Math.max(1, heroSlides.length)] || heroSlides[0];

  const spotlightCards = useMemo(() => {
    const rawCards = (
      Array.isArray(siteConfig?.spotlightCards)
        ? siteConfig.spotlightCards
        : INITIAL_SITE_CONFIG.spotlightCards || []
    ).filter((c) => c.enabled !== false);
    return rawCards.map((c) => ({
      id: c.id,
      tag: c.tag,
      title: c.title,
      cta: c.ctaLabel,
      image: c.imageUrl || DEFAULT_TILE_MEDIA_BY_ID[c.id] || HOMEPAGE_MEDIA.heroProjector,
      alt: c.alt || c.title,
      action: () => {
        if (c.targetProductId) {
          const prod = products.find((p) => p.id === c.targetProductId);
          if (prod) { handleOpenProduct(prod); return; }
        }
        if (c.ctaUrl) {
          const safe = sanitizeSiteConfigUrl(c.ctaUrl);
          if (safe.startsWith('/')) { window.history.pushState(null, '', safe); window.dispatchEvent(new PopStateEvent('popstate')); return; }
          if (safe) { window.location.assign(safe); return; }
        }
        handleSelectCategory(c.category || 'ALL');
      },
    }));
  }, [siteConfig?.spotlightCards, products]);

  const categoryIconMap = {
    laptop: Laptop,
    home: Home,
    tent: Tent,
    leaf: Leaf,
    sparkles: Sparkles,
  };

  const categoryTiles = useMemo(() => {
    const rawCats = (
      Array.isArray(siteConfig?.categoryTiles)
        ? siteConfig.categoryTiles
        : INITIAL_SITE_CONFIG.categoryTiles || []
    ).filter((c) => c.enabled !== false);
    return rawCats.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      icon: categoryIconMap[c.iconKey || 'sparkles'] || Sparkles,
      image: c.imageUrl || DEFAULT_TILE_MEDIA_BY_ID[c.id] || HOMEPAGE_MEDIA.categories.digital,
      focusLabel: c.focusLabel,
      shortDesc: c.shortDesc,
      ctaLabel: pickSiteText(c.ctaLabel, hs.categoryViewCtaLabel),
    }));
  }, [siteConfig?.categoryTiles, hs.categoryViewCtaLabel]);

  const situationIconMap = {
    dumbbell: Dumbbell,
    briefcase: Briefcase,
    car: Car,
    bed: BedDouble,
    gamepad: Gamepad2,
    home: Home,
    sparkles: Sparkles,
  };

  const situationalTiles = useMemo(() => {
    const rawSit = (
      Array.isArray(siteConfig?.situationalTiles)
        ? siteConfig.situationalTiles
        : INITIAL_SITE_CONFIG.situationalTiles || []
    ).filter((t) => t.enabled !== false);
    return rawSit.map((t) => ({
      id: t.id,
      title: t.title,
      tag: t.tag,
      cta: t.ctaLabel,
      icon: situationIconMap[t.iconKey || 'sparkles'] || Sparkles,
      image: t.imageUrl || DEFAULT_TILE_MEDIA_BY_ID[t.id] || HOMEPAGE_MEDIA.situations.afterGym,
      action: () => {
        if (t.targetProductId) {
          const prod = products.find((p) => p.id === t.targetProductId);
          if (prod) { handleOpenProduct(prod); return; }
        }
        if (t.ctaUrl) {
          const safe = sanitizeSiteConfigUrl(t.ctaUrl);
          if (safe.startsWith('/')) { window.history.pushState(null, '', safe); window.dispatchEvent(new PopStateEvent('popstate')); return; }
          if (safe) { window.location.assign(safe); return; }
        }
        handleSelectCategory(t.category || 'ALL');
      },
    }));
  }, [siteConfig?.situationalTiles, products]);

  const homeFaqs = useMemo(() => {
    const rawFaqs = (
      Array.isArray(siteConfig?.homeFaqs)
        ? siteConfig.homeFaqs
        : INITIAL_SITE_CONFIG.homeFaqs || []
    ).filter((f) => f.enabled !== false);
    return rawFaqs.map((f) => ({
      ...f,
      onAction: () => {
        if (f.actionType === 'BLOG') navigatePage('BLOG');
        else if (f.actionType === 'HELP_CENTER') navigatePage('HELP_CENTER');
        else if (f.actionType === 'CATALOG') navigatePage('CATALOG');
        else if (f.actionType === 'CATEGORY') handleSelectCategory(f.actionTarget || 'ALL');
        else if (f.actionType === 'URL' && f.actionTarget) {
          const safe = sanitizeSiteConfigUrl(f.actionTarget);
          if (safe.startsWith('/')) { window.history.pushState(null, '', safe); window.dispatchEvent(new PopStateEvent('popstate')); }
          else if (safe) window.location.assign(safe);
        } else {
          openStaticPage(f.actionTarget || 'faq');
        }
      },
    }));
  }, [siteConfig?.homeFaqs]);

  const activeTrustPillars = useMemo(() => {
    const rawPillars = Array.isArray(siteConfig?.trustPillars)
      ? siteConfig.trustPillars
      : INITIAL_SITE_CONFIG.trustPillars || [];
    const icons = [Truck, RotateCcw, MessageSquareText, ShieldCheck];
    return rawPillars
      .filter((p) => p.enabled !== false)
      .map((p, idx) => ({
        num: String(idx + 1).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]),
        title: p.title,
        desc: p.text,
        tag: p.tag || '',
        icon: icons[idx % icons.length],
      }));
  }, [siteConfig?.trustPillars]);

  const runFooterAction = (actionType: string, actionTarget?: string) => {
    if (actionType === 'PAGE') {
      if (actionTarget === 'BLOG') navigatePage('BLOG');
      else if (actionTarget === 'HELP_CENTER') navigatePage('HELP_CENTER');
      else if (actionTarget === 'USER_DASHBOARD') navigatePage('USER_DASHBOARD');
      else if (actionTarget === 'CATALOG') navigatePage('CATALOG');
      else {
        navigatePage('HOME');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (actionType === 'CATEGORY') {
      if (actionTarget === 'DISCOUNTS') {
        setFilters((prev) => ({ ...prev, selectedCategory: 'ALL', discountOnly: true }));
        setActiveStorePage('CATALOG');
        setSelectedProduct(null);
      } else {
        handleSelectCategory(actionTarget || 'ALL');
      }
    } else if (actionType === 'COMPARE') {
      setIsCompareOpen(true);
    } else if (actionType === 'COOKIE_SETTINGS') {
      openCookieConsentModal();
    } else if (actionType === 'URL' && actionTarget) {
      const safe = sanitizeSiteConfigUrl(actionTarget);
      if (safe.startsWith('/')) { window.history.pushState(null, '', safe); window.dispatchEvent(new PopStateEvent('popstate')); }
      else if (safe) window.location.assign(safe);
    } else {
      openStaticPage(actionTarget || 'faq');
    }
  };

  // Current category details for SEO descriptive text
  const currentCategoryDetail = useMemo(() => {
    if (filters.selectedCategory === 'ALL') return null;
    return categoriesList.find(c => c.name === filters.selectedCategory) || null;
  }, [filters.selectedCategory, categoriesList]);

  const announcementVisibleText = pickSiteText(siteConfig?.announcementText, INITIAL_SITE_CONFIG.announcementText);
  const displayPhone = pickSiteText(siteConfig?.supportPhone ?? siteConfig?.contactPhone, INITIAL_SITE_CONFIG.contactPhone);
  const displayAddress = pickSiteText(siteConfig?.contactAddress, INITIAL_SITE_CONFIG.contactAddress);
  const displayFooterAbout = pickSiteText(siteConfig?.footerAbout, INITIAL_SITE_CONFIG.footerAbout);
  const displaySlogan = pickSiteText(siteConfig?.siteSlogan, INITIAL_SITE_CONFIG.siteSlogan);
  const displayStoreName = pickSiteText(siteConfig?.storeName, INITIAL_SITE_CONFIG.storeName || 'گُردیه');

  return (
    <div className="min-h-screen bg-[var(--bg-main)] gordiyeh-dark-bg text-[var(--text-main)] flex flex-col font-sans transition-colors" dir="rtl">
      <div className="sr-only focus-within:not-sr-only">
        <a href="#main-content" className="gordiyeh-skip-link">
          پرش به محتوای اصلی (Alt+R برای خوانش صوتی)
        </a>
        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="gordiyeh-skip-link"
          style={{ right: '260px' }}
        >
          باز کردن سریع سبد خرید
        </button>
      </div>
      <div id="gordiyeh-a11y-live-region" role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* 0. TOP ANNOUNCEMENT BANNER */}
      {siteConfig?.announcementEnabled !== false && announcementVisibleText.trim() !== '' && (
        <div className="gordiyeh-announcement-bar px-4 py-2 text-center text-xs font-medium leading-[1.6] flex items-center justify-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 opacity-90" aria-hidden="true" />
          <span>{announcementVisibleText}</span>
        </div>
      )}

      {/* 1. STOREFRONT HEADER */}
      <StorefrontHeader
        activeStorePage={activeStorePage}
        onNavigateStorePage={navigatePage}
        cartCount={cartCount}
        cartTotal={cartTotal}
        currency={currency}
        onOpenCart={() => setIsCartOpen(true)}
        compareCount={compareList.length}
        onOpenCompare={() => setIsCompareOpen(true)}
        searchTerm={searchTerm}
        onSearchChange={(q) => {
          setSearchTerm(q);
          if (q.trim()) setActiveStorePage('CATALOG');
        }}
        isMegaMenuOpen={isMegaMenuOpen}
        onToggleMegaMenu={() => setIsMegaMenuOpen(!isMegaMenuOpen)}
        onSelectCategory={(cat) => {
          handleSelectCategory(cat);
        }}
        selectedCategory={filters.selectedCategory}
        storeName={displayStoreName || 'فروشگاه گُردیه'}
        isHomeView={activeStorePage === 'HOME' && !selectedProduct && !activeStaticPageSlug}
        siteConfig={siteConfig}
        onOpenStaticPage={openStaticPage}
      />

      {/* Mega Menu Popover */}
      <CategoryMegaMenu
        isOpen={isMegaMenuOpen}
        onClose={() => setIsMegaMenuOpen(false)}
        onSelectCategory={(cat, subCat) => {
          handleSelectCategory(cat, subCat);
        }}
      />

      {/* 2. MAIN CONTENT AREA */}
      <main id="main-content" tabIndex={-1} className="gordiyeh-adaptive-container w-full px-4 sm:px-6 py-6 flex-1 focus:outline-none">
        <SiteTextBlocksRenderer config={siteConfig} slot="TOP_BAR" className="mb-5" />
        {paymentReturnBanner && (
          <div
            className={`mb-5 rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm ${
              paymentReturnBanner.status === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : paymentReturnBanner.status === 'error'
                ? 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
                : 'bg-[var(--bg-card)] border-[var(--border-active)] text-[var(--text-main)]'
            }`}
          >
            <div className="flex items-center gap-2.5 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <div>
                <span>{paymentReturnBanner.message}</span>
                {paymentReturnBanner.orderNumber && (
                  <span className="mr-2 font-mono font-bold">({paymentReturnBanner.orderNumber})</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPaymentReturnBanner(null)}
              className="px-3 py-1 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] font-bold hover:opacity-80 cursor-pointer"
            >
              بستن
            </button>
          </div>
        )}
        {selectedProduct ? (
          <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری صفحه محصول..." />}>
            <ProductDetailPage
              product={selectedProduct}
              currency={currency}
              isPage={true}
              onClose={handleCloseProduct}
              onAddToCart={(product, qty, color) => {
                handleAddToCart(product, qty, color);
              }}
              isInCompare={compareList.some(cp => cp.id === selectedProduct.id)}
              onToggleCompare={handleToggleCompare}
              relatedProducts={products.filter(p => p.id !== selectedProduct.id && p.category === selectedProduct.category)}
              onSelectProduct={handleOpenProduct}
              onOpenAiSupport={(prod) => setAiSupportTrigger({ product: prod, nonce: Date.now() })}
              siteConfig={siteConfig}
            />
          </React.Suspense>
        ) : activeStaticPageSlug ? (
          <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری برگه..." />}>
            <StaticPageView
              isOpen={true}
              pageSlug={activeStaticPageSlug}
              pages={staticPages}
              onSelectPage={(slug) => openStaticPage(slug)}
              onClose={closeStaticPage}
              trustLicenses={siteConfig.trustLicenses}
              siteConfig={siteConfig}
            />
          </React.Suspense>
        ) : (
          <>
            {/* VIEW A: USER DASHBOARD (Layout Spec T6) */}
            {activeStorePage === 'USER_DASHBOARD' && (
              <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری پنل کاربری..." />}>
                <UserDashboardPage
                  products={products}
                  currency={currency}
                  onSelectProduct={handleOpenProduct}
                  onAddToCart={(p) => handleAddToCart(p, 1)}
                  onBackToHome={() => navigatePage('HOME')}
                  initialTab={dashboardInitialTab}
                  siteConfig={siteConfig}
                />
              </React.Suspense>
            )}

            {/* VIEW B: HELP CENTER (Layout Spec T8) */}
            {activeStorePage === 'HELP_CENTER' && (
              <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری مرکز راهنما..." />}>
                <HelpCenterPage
                  onBackToHome={() => navigatePage('HOME')}
                  siteConfig={siteConfig}
                />
              </React.Suspense>
            )}

            {/* VIEW C: BLOG (Layout Spec T7) */}
            {activeStorePage === 'BLOG' && (
              <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری مجله گُردیه..." />}>
                <BlogView
                  posts={blogPosts}
                  products={products}
                  onBackToHome={() => navigatePage('HOME')}
                  onSelectProduct={handleOpenProduct}
                  siteConfig={siteConfig}
                />
              </React.Suspense>
            )}

        {/* VIEW D: CATEGORY LISTING / CATALOG */}
        {activeStorePage === 'CATALOG' && (
          <div className="space-y-6">
            <SiteTextBlocksRenderer config={siteConfig} slot="CATALOG_TOP" />
            {/* Archive Hero Identity Banner */}
            <header className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <nav className="text-xs text-[var(--text-muted)] flex items-center gap-1.5" aria-label="Breadcrumb">
                    <button type="button" onClick={() => navigatePage('HOME')} className="hover:text-[var(--text-main)] cursor-pointer">
                      {catTexts.breadcrumbHome}
                    </button>
                    <span>/</span>
                    <span className="text-[var(--text-main)] font-semibold">
                      {filters.selectedCategory === 'ALL' ? catTexts.allProductsBreadcrumb : filters.selectedCategory}
                    </span>
                    {filters.selectedSubCategory && (
                      <>
                        <span>/</span>
                        <span className="text-[var(--accent-primary)] font-semibold">{filters.selectedSubCategory}</span>
                      </>
                    )}
                  </nav>
                  <h1 className="text-[19px] sm:text-2xl font-bold text-[var(--text-main)] leading-[1.45]">
                    {filters.selectedCategory === 'ALL' ? catTexts.allProductsTitle : filters.selectedCategory}
                  </h1>
                  {currentCategoryDetail?.introText && (
                    <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] max-w-3xl leading-[1.8] line-clamp-2">
                      {currentCategoryDetail.introText}
                    </p>
                  )}
                </div>

                {catTexts.countSuffix && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-3.5 py-1.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-active)]/30 text-[var(--accent-primary)] text-xs font-bold tabular-nums">
                      {filteredProducts.length} {catTexts.countSuffix}
                    </span>
                  </div>
                )}
              </div>

              {/* Subcategory Quick Selector Strip */}
              {currentCategoryDetail && currentCategoryDetail.subcategories.length > 0 && (
                <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-color)] overflow-x-auto scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setFilters(prev => ({ ...prev, selectedSubCategory: undefined }))}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                      !filters.selectedSubCategory
                        ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                        : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {catTexts.allSubcategoriesLabel}
                  </button>
                  {currentCategoryDetail.subcategories.map((sub, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setFilters(prev => ({
                          ...prev,
                          selectedSubCategory: prev.selectedSubCategory === sub ? undefined : sub,
                        }))
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                        filters.selectedSubCategory === sub
                          ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:border-[var(--border-active)]'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              )}
            </header>

            {/* Sort Bar (Single-Row Filter Button + Dropdown Sort on Mobile) */}
            <ProductSortBar
              currentSort={sortOption}
              onSortChange={setSortOption}
              totalCount={filteredProducts.length}
              onOpenMobileFilters={() => setIsMobileFilterDrawerOpen(true)}
              activeFiltersCount={activeFiltersCount}
            />

            {/* 12-Column Grid: 3 cols Sidebar (right), 9 cols Product Grid (left) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Desktop Filters Sidebar (3 cols) */}
              <div className="hidden lg:block lg:col-span-3">
                <ProductFilterSidebar
                  products={products}
                  filters={filters}
                  onFilterChange={setFilters}
                  onResetFilters={handleResetFilters}
                  categories={categories}
                  maxCatalogPrice={maxCatalogPrice}
                />
              </div>

              {/* Product Grid (9 cols) */}
              <div className="lg:col-span-9 space-y-6">
                {paginatedProducts.length === 0 ? (
                  <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl p-12 text-center space-y-4">
                    <Grid className="w-12 h-12 text-[var(--text-muted)] mx-auto" />
                    {catTexts.emptyTitle && (
                      <h3 className="text-sm font-bold text-[var(--text-main)]">{catTexts.emptyTitle}</h3>
                    )}
                    {catTexts.emptySubtitle && (
                      <p className="text-xs text-[var(--text-muted)]">{catTexts.emptySubtitle}</p>
                    )}
                    <button
                      onClick={handleResetFilters}
                      className="px-6 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-xs font-bold text-[#F7F3EA] transition-colors cursor-pointer"
                    >
                      {catTexts.emptyResetLabel || 'پاک کردن فیلترها'}
                    </button>
                  </div>
                ) : (
                  <div className="gordiyeh-adaptive-product-grid grid gap-4">
                    {paginatedProducts.map(product => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        currency={currency}
                        onSelectProduct={handleOpenProduct}
                        onAddToCart={(p) => handleAddToCart(p, 1)}
                        isInCompare={compareList.some(cp => cp.id === product.id)}
                        onToggleCompare={handleToggleCompare}
                      />
                    ))}
                  </div>
                )}

                {/* Numbered Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 pt-6 border-t border-[var(--border-color)]">
                    <button
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      className="p-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    {Array.from({ length: totalPages }).map((_, idx) => {
                      const pageNum = idx + 1;
                      return (
                        <button
                          key={pageNum}
                          onClick={() => setCurrentPage(pageNum)}
                          className={`w-9 h-9 rounded-xl text-xs font-bold tabular-nums transition-all ${
                            currentPage === pageNum
                              ? 'bg-[var(--accent-primary)] text-white shadow'
                              : 'bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}
                    <button
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      className="p-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Category Descriptive Guide & 3 Selection Criteria */}
                {currentCategoryDetail && (
                  <div className="p-6 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-4 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.8]">
                    <h2 className="font-bold text-[var(--text-main)] text-base leading-[1.5]">
                      {catTexts.guideHeadingPrefix} {currentCategoryDetail.name}
                    </h2>
                    <p className="text-[var(--text-secondary)] leading-[1.85]">{currentCategoryDetail.introText}</p>
                    {currentCategoryDetail.selectionCriteria && currentCategoryDetail.selectionCriteria.length > 0 && (
                      <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                        {catTexts.criteriaHeading && (
                          <h3 className="font-bold text-[var(--text-main)] text-xs">{catTexts.criteriaHeading}</h3>
                        )}
                        <ol className="list-decimal list-inside space-y-1">
                          {currentCategoryDetail.selectionCriteria.map((criterion, idx) => (
                            <li key={idx}>
                              <strong className="text-[var(--text-main)]">{criterion.title}:</strong> {criterion.question}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {currentCategoryDetail.subcategories.length > 0 && (
                      <div className="pt-2 text-[11px] text-[var(--text-muted)]">
                        زیرشاخه‌ها: {currentCategoryDetail.subcategories.join(' • ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW E: HOME PAGE */}
        {activeStorePage === 'HOME' && (
          <div className="space-y-12 animate-in fade-in duration-150">
            {/* 1. HERO SPLIT BANNER & 2. THREE SPOTLIGHT CARDS */}
            {activeHeroSlide && (
              <div className="space-y-5">
                <section
                  className="gordiyeh-hero-section gordiyeh-adaptive-hero relative rounded-[28px] overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] shadow-sm min-h-[380px] lg:min-h-[430px] flex items-end justify-between"
                  onMouseEnter={() => setIsHeroPaused(true)}
                  onMouseLeave={() => setIsHeroPaused(false)}
                >
                  <img
                    src={activeHeroSlide.image}
                    alt={activeHeroSlide.alt}
                    width={1200}
                    height={675}
                    fetchPriority="high"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="gordiyeh-hero-photo-bg absolute inset-0 w-full h-full object-cover object-left transition-all duration-500"
                  />
                  <div className="hero-scrim-rtl absolute inset-0 pointer-events-none" />

                  <div className="relative z-10 w-full lg:w-[54%] p-6 sm:p-10 lg:p-12 pb-16 sm:pb-10 lg:pb-11 space-y-3.5 text-right self-end banner-hover-legible">
                    {activeHeroSlide.badge && (
                      <span className="inline-block px-3.5 py-1.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-active)]/30 text-[var(--accent-text)] text-xs font-medium leading-[1.4]">
                        {activeHeroSlide.badge}
                      </span>
                    )}

                    {activeHeroSlide.title && (
                      <h1 className="gordiyeh-type-display text-[22px] sm:text-[28px] lg:text-[32px] font-bold text-[var(--text-main)] leading-[1.42] text-balance">
                        {activeHeroSlide.title}
                      </h1>
                    )}

                    {activeHeroSlide.subtitle && (
                      <p className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.85] max-w-lg">
                        {activeHeroSlide.subtitle}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-5 pt-2">
                      {activeHeroSlide.cta && (
                        <button
                          type="button"
                          onClick={() => {
                            if (activeHeroSlide.targetProductId) {
                              const prod = products.find((p) => p.id === activeHeroSlide.targetProductId);
                              if (prod) { handleOpenProduct(prod); return; }
                            }
                            if (activeHeroSlide.ctaUrl) {
                              const safe = sanitizeSiteConfigUrl(activeHeroSlide.ctaUrl);
                              if (safe.startsWith('/')) { window.history.pushState(null, '', safe); window.dispatchEvent(new PopStateEvent('popstate')); return; }
                              if (safe) { window.location.assign(safe); return; }
                            }
                            if (activeHeroSlide.cat === 'ALL') {
                              setFilters(prev => ({ ...prev, selectedCategory: 'ALL', discountOnly: false }));
                              navigatePage('CATALOG');
                            } else {
                              handleSelectCategory(activeHeroSlide.cat);
                            }
                          }}
                          className="px-6 py-3 min-h-[42px] rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-white font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-[var(--shadow-glow)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{activeHeroSlide.cta}</span>
                        </button>
                      )}

                      {hs.heroSecondaryCtaLabel && (
                        <button
                          type="button"
                          onClick={() => navigatePage('BLOG')}
                          className="text-xs sm:text-sm font-bold text-[var(--text-main)] underline underline-offset-8 hover:text-[var(--accent-text)] transition-colors cursor-pointer py-2"
                        >
                          {hs.heroSecondaryCtaLabel}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Slide Controls */}
                  {heroSlides.length > 1 && (
                    <div className="absolute bottom-4 left-5 z-10 flex items-center gap-2">
                      <div className="flex items-center gap-1.5 bg-[var(--bg-glass)] backdrop-blur-sm px-2.5 py-1.5 rounded-full border border-[var(--border-color)]">
                        {heroSlides.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setHeroSlide(idx)}
                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                              heroSlide % heroSlides.length === idx
                                ? 'w-5 bg-[var(--accent-primary)]'
                                : 'w-1.5 bg-[var(--text-main)]/25 hover:bg-[var(--text-main)]/55'
                            }`}
                            aria-label={`اسلاید ${idx + 1}`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setHeroSlide((heroSlide - 1 + heroSlides.length) % heroSlides.length)}
                        className="w-8 h-8 rounded-full bg-[var(--bg-glass)] backdrop-blur-sm border border-[var(--border-color)] text-[var(--text-main)] hover:bg-[var(--bg-surface)] flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="اسلاید قبلی"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeroSlide((heroSlide + 1) % heroSlides.length)}
                        className="w-8 h-8 rounded-full bg-[var(--bg-glass)] backdrop-blur-sm border border-[var(--border-color)] text-[var(--text-main)] hover:bg-[var(--bg-surface)] flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="اسلاید بعدی"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </section>

                {/* Feature Spotlight Cards Row */}
                {spotlightCards.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {spotlightCards.map((card, idx) => (
                      <button
                        type="button"
                        key={card.id || idx}
                        aria-label={card.cta ? `${card.title || 'پیشنهاد ویژه'}، ${card.cta}` : (card.title || 'مشاهده پیشنهاد ویژه')}
                        onClick={card.action}
                        className="relative w-full rounded-2xl overflow-hidden min-h-[195px] sm:min-h-[205px] bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] shadow-sm hover:-translate-y-0.5 transition-all flex items-end justify-between gap-3 p-5 text-right group cursor-pointer"
                      >
                        <img
                          src={card.image}
                          alt={card.alt}
                          width={600}
                          height={400}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-left group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="spotlight-scrim-rtl absolute inset-0 pointer-events-none" />

                        <div className="relative z-10 max-w-[58%] space-y-2 flex flex-col items-start self-end banner-hover-legible">
                          {card.tag && (
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-medium">
                              {card.tag}
                            </span>
                          )}
                          {card.title && (
                            <h2 className="text-[15px] sm:text-base font-bold text-[var(--text-main)] leading-[1.55]">
                              {card.title}
                            </h2>
                          )}
                        </div>

                        {card.cta && (
                          <span className="relative z-10 px-3.5 py-1.5 rounded-full bg-[var(--accent-primary)] group-hover:bg-[var(--accent-secondary)] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors shadow-md whitespace-nowrap shrink-0">
                            <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{card.cta}</span>
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <SiteTextBlocksRenderer config={siteConfig} slot="HERO_BELOW" />

            {/* Dual Promo Banners from SiteConfig when enabled */}
            {(siteConfig.promoBanner1?.enabled !== false || siteConfig.promoBanner2?.enabled !== false || (siteConfig.extraPromoBanners || []).some(b => b.enabled !== false)) && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[siteConfig.promoBanner1, siteConfig.promoBanner2, ...(siteConfig.extraPromoBanners || [])]
                  .filter((b) => b && b.enabled !== false && (b.title || b.subtitle))
                  .map((banner, bIdx) => (
                    <a
                      key={`promo-${bIdx}`}
                      href={sanitizeSiteConfigUrl(banner.linkUrl) || '/catalog'}
                      onClick={(e) => {
                        const safe = sanitizeSiteConfigUrl(banner.linkUrl);
                        if (!safe || safe.startsWith('/')) {
                          e.preventDefault();
                          window.history.pushState(null, '', safe || '/catalog');
                          window.dispatchEvent(new PopStateEvent('popstate'));
                        }
                      }}
                      className="relative rounded-2xl overflow-hidden min-h-[160px] bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] p-5 flex items-end justify-between gap-4 group transition-all shadow-sm"
                    >
                      {banner.imageUrl && (
                        <img
                          src={banner.imageUrl}
                          alt={banner.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-left group-hover:scale-105 transition-transform duration-300"
                        />
                      )}
                      <div className="spotlight-scrim-rtl absolute inset-0 pointer-events-none" />
                      <div className="relative z-10 max-w-[68%] space-y-1.5 text-right banner-hover-legible">
                        {banner.badge && (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-medium">
                            {banner.badge}
                          </span>
                        )}
                        {banner.title && (
                          <h3 className="text-sm sm:text-base font-bold text-[var(--text-main)] leading-[1.5]">
                            {banner.title}
                          </h3>
                        )}
                        {banner.subtitle && (
                          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-[1.7]">
                            {banner.subtitle}
                          </p>
                        )}
                      </div>
                      <span className="relative z-10 w-8 h-8 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
                        <ChevronLeft className="w-4 h-4" />
                      </span>
                    </a>
                  ))}
              </section>
            )}

            {/* 2. SLIDER 1: کالاهای دارای تخفیف */}
            {sliderVisibility.showDiscounts && discountedProducts.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-0.5">
                    {hs.discountsTitle && (
                      <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5]">
                        {hs.discountsTitle}
                      </h2>
                    )}
                    {hs.discountsSubtitle && (
                      <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">{hs.discountsSubtitle}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mr-auto">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollSlider('discounts', 'prev')}
                        aria-label="قبلی در کالاهای دارای تخفیف"
                        className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollSlider('discounts', 'next')}
                        aria-label="بعدی در کالاهای دارای تخفیف"
                        className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    {hs.discountsCtaLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          setSortOption('discount');
                          setFilters((prev) => ({ ...prev, discountOnly: true, selectedCategory: 'ALL' }));
                          navigatePage('CATALOG');
                        }}
                        className="text-xs font-bold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] pr-2"
                      >
                        <span>{hs.discountsCtaLabel}</span>
                        <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div
                  ref={(el) => {
                    sliderRefs.current.discounts = el;
                  }}
                  className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none"
                >
                  {discountedProducts.map((product) => (
                    <div key={`discounts-${product.id}`} className="w-[262px] sm:w-[276px] lg:w-[290px] shrink-0 snap-start">
                      <ProductCard
                        product={product}
                        currency={currency}
                        onSelectProduct={handleOpenProduct}
                        onAddToCart={(p) => handleAddToCart(p, 1)}
                        isInCompare={compareList.some(cp => cp.id === product.id)}
                        onToggleCompare={handleToggleCompare}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. CATEGORY TILES */}
            {categoryTiles.length > 0 && (
              <section className="space-y-6">
                {hs.categoriesSectionTitle && (
                  <div className="flex items-center gap-4">
                    <div className="h-px flex-1 bg-[var(--border-color)]" />
                    <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5] shrink-0 text-center">
                      {hs.categoriesSectionTitle}
                    </h2>
                    <div className="h-px flex-1 bg-[var(--border-color)]" />
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {categoryTiles.map((cat, idx) => {
                    const IconComp = cat.icon;
                    return (
                      <button
                        key={cat.id || idx}
                        type="button"
                        onClick={() => handleSelectCategory(cat.name)}
                        className="relative rounded-2xl overflow-hidden min-h-[195px] sm:min-h-[210px] bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] shadow-sm hover:-translate-y-0.5 transition-all flex items-end justify-between gap-4 p-5 sm:p-6 text-right group cursor-pointer"
                      >
                        <img
                          src={cat.image}
                          alt={cat.name}
                          width={640}
                          height={420}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-left group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="spotlight-scrim-rtl absolute inset-0 pointer-events-none" />

                        <div className="relative z-10 max-w-[54%] space-y-2 flex flex-col items-start self-end banner-hover-legible">
                          {cat.focusLabel && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-medium">
                              <IconComp className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                              <span>{cat.focusLabel}</span>
                            </span>
                          )}
                          <h3 className="text-base sm:text-[18px] font-bold text-[var(--text-main)] leading-[1.5]">
                            {cat.name}
                          </h3>
                          {cat.shortDesc && (
                            <p className="text-xs font-normal text-[var(--text-secondary)] line-clamp-2 leading-[1.8]">
                              {cat.shortDesc}
                            </p>
                          )}
                        </div>

                        {cat.ctaLabel && (
                          <span className="relative z-10 px-4 py-1.5 rounded-full bg-[var(--accent-primary)] group-hover:bg-[var(--accent-secondary)] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-md whitespace-nowrap shrink-0">
                            <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{cat.ctaLabel}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. SLIDER 2: تازه‌ترین‌ها */}
            {sliderVisibility.showNewest && newestProducts.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-0.5">
                    {hs.newestTitle && (
                      <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5]">
                        {hs.newestTitle}
                      </h2>
                    )}
                    <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                      {sliderVisibility.deduplicateMode === 'manual'
                        ? hs.newestSubtitleManual
                        : hs.newestSubtitleAuto}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 mr-auto">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollSlider('newest', 'prev')}
                        aria-label="قبلی در تازه‌ترین‌ها"
                        className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollSlider('newest', 'next')}
                        aria-label="بعدی در تازه‌ترین‌ها"
                        className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    {hs.newestCtaLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          setSortOption('newest');
                          setFilters((prev) => ({ ...prev, discountOnly: false, selectedCategory: 'ALL' }));
                          navigatePage('CATALOG');
                        }}
                        className="text-xs font-bold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] pr-2"
                      >
                        <span>{hs.newestCtaLabel}</span>
                        <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div
                  ref={(el) => {
                    sliderRefs.current.newest = el;
                  }}
                  className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none"
                >
                  {newestProducts.map((product) => (
                    <div key={`newest-${product.id}`} className="w-[262px] sm:w-[276px] lg:w-[290px] shrink-0 snap-start">
                      <ProductCard
                        product={product}
                        currency={currency}
                        onSelectProduct={handleOpenProduct}
                        onAddToCart={(p) => handleAddToCart(p, 1)}
                        isInCompare={compareList.some(cp => cp.id === product.id)}
                        onToggleCompare={handleToggleCompare}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. SHOP BY SITUATION */}
            {situationalTiles.length > 0 && (
              <section className="space-y-6">
                {hs.situationsSectionTitle && (
                  <div className="flex items-center gap-4">
                    <div className="h-px flex-1 bg-[var(--border-color)]" />
                    <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5] shrink-0 text-center">
                      {hs.situationsSectionTitle}
                    </h2>
                    <div className="h-px flex-1 bg-[var(--border-color)]" />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {situationalTiles.map((tile, idx) => {
                    const IconComp = tile.icon;
                    return (
                      <button
                        key={tile.id || idx}
                        type="button"
                        onClick={tile.action}
                        className="relative rounded-2xl overflow-hidden min-h-[168px] sm:min-h-[180px] bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] shadow-sm hover:-translate-y-0.5 transition-all flex items-end justify-between gap-3 p-5 text-right group cursor-pointer"
                      >
                        <img
                          src={tile.image}
                          alt={tile.title}
                          width={540}
                          height={360}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-left group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="spotlight-scrim-rtl absolute inset-0 pointer-events-none" />

                        <div className="relative z-10 max-w-[56%] space-y-2 flex flex-col items-start self-end banner-hover-legible">
                          {tile.tag && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-medium">
                              <IconComp className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                              <span>{tile.tag}</span>
                            </span>
                          )}
                          <h3 className="text-[15px] sm:text-base font-bold text-[var(--text-main)] leading-[1.55]">
                            {tile.title}
                          </h3>
                        </div>

                        {tile.cta && (
                          <span className="relative z-10 px-3 py-1.5 rounded-full bg-[var(--accent-primary)] group-hover:bg-[var(--accent-secondary)] text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors shadow-md whitespace-nowrap shrink-0">
                            <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{tile.cta}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <SiteTextBlocksRenderer config={siteConfig} slot="HOME_SECTIONS" />

            {/* 6. OPTIONAL SLIDER 3: پرفروش‌ترین‌ها */}
            {sliderVisibility.showBestsellers && bestSellerProducts.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-0.5">
                    {hs.bestsellersTitle && (
                      <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5]">
                        {hs.bestsellersTitle}
                      </h2>
                    )}
                    {hs.bestsellersSubtitle && (
                      <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">{hs.bestsellersSubtitle}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mr-auto">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollSlider('bestsellers', 'prev')}
                        aria-label="قبلی در پرفروش‌ترین‌ها"
                        className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollSlider('bestsellers', 'next')}
                        aria-label="بعدی در پرفروش‌ترین‌ها"
                        className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    {hs.bestsellersCtaLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          setSortOption('bestseller');
                          setFilters((prev) => ({ ...prev, discountOnly: false, selectedCategory: 'ALL' }));
                          navigatePage('CATALOG');
                        }}
                        className="text-xs font-bold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] pr-2"
                      >
                        <span>{hs.bestsellersCtaLabel}</span>
                        <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div
                  ref={(el) => {
                    sliderRefs.current.bestsellers = el;
                  }}
                  className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none"
                >
                  {bestSellerProducts.map((product) => (
                    <div key={`bestsellers-${product.id}`} className="w-[262px] sm:w-[276px] lg:w-[290px] shrink-0 snap-start">
                      <ProductCard
                        product={product}
                        currency={currency}
                        onSelectProduct={handleOpenProduct}
                        onAddToCart={(p) => handleAddToCart(p, 1)}
                        isInCompare={compareList.some(cp => cp.id === product.id)}
                        onToggleCompare={handleToggleCompare}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 7. BLOG SELECTION GUIDES */}
            <section className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 flex-1">
                  {hs.blogSectionTitle && (
                    <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5] shrink-0">
                      {hs.blogSectionTitle}
                    </h2>
                  )}
                  <div className="h-px flex-1 bg-[var(--border-color)]" />
                </div>
                {hs.blogSectionCtaLabel && (
                  <button
                    type="button"
                    onClick={() => navigatePage('BLOG')}
                    className="text-xs font-bold text-[var(--accent-text)] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                  >
                    <span>{hs.blogSectionCtaLabel}</span>
                    <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {blogPosts.slice(0, 3).map((post, idx) => {
                  const fallbackCover =
                    idx === 0
                      ? HOMEPAGE_MEDIA.heroProjector
                      : idx === 1
                      ? HOMEPAGE_MEDIA.spotlightGlamp
                      : HOMEPAGE_MEDIA.spotlightShaker;
                  return (
                    <a
                      key={post.id}
                      href={`/blog/${post.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigatePage('BLOG', `/blog/${post.slug}`);
                      }}
                      className="rounded-2xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between group cursor-pointer"
                    >
                      <div>
                        <GordiyehCoverFrame
                          imageUrl={post.coverImage || fallbackCover}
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
                            <span className="pointer-events-none absolute bottom-4 right-4 z-20 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0E1E17]/80 backdrop-blur-sm text-[#F7F3EA] text-[10px] font-bold">
                              <Headphones className="w-3 h-3 text-[#6EE7B7]" aria-hidden="true" />
                              <span>پادکست</span>
                            </span>
                          )}
                          <span className="pointer-events-none absolute top-4 left-4 z-20 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white text-[10px] font-medium tabular-nums">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            <span>{post.readingTimeMinutes || 4} دقیقه</span>
                          </span>
                        </GordiyehCoverFrame>

                        <div className="p-5 pb-3 space-y-2">
                          <h3 className="text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors line-clamp-2 leading-[1.7]">
                            {post.title}
                          </h3>
                          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-[1.8]">
                            {post.excerpt}
                          </p>
                        </div>
                      </div>

                      <div className="mx-5 px-0 pb-5 pt-3 flex items-center justify-between border-t border-[var(--border-color)]/60">
                        <span className="text-[11px] font-bold text-[var(--accent-text)] inline-flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{hs.blogCardReadLabel || 'خواندن راهنما'}</span>
                        </span>
                        <ChevronLeft className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-text)] group-hover:-translate-x-0.5 transition-all" aria-hidden="true" />
                      </div>
                    </a>
                  );
                })}
              </div>
            </section>

            {/* 7B. DYNAMIC ADMIN-ADDED CUSTOM SECTIONS */}
            {(siteConfig?.customSections || [])
              .filter((sec) => sec.enabled)
              .map((sec) => (
                <section
                  key={sec.id}
                  aria-label={sec.title}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-6 sm:p-7 space-y-5 shadow-sm"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 text-right">
                      <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5]">
                        {sec.title}
                      </h2>
                      {sec.subtitle && (
                        <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.8]">
                          {sec.subtitle}
                        </p>
                      )}
                    </div>
                    {sec.ctaLabel && (
                      <button
                        type="button"
                        onClick={() => navigatePage('CATALOG')}
                        className="px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shrink-0"
                      >
                        <span>{sec.ctaLabel}</span>
                        <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {sec.items && sec.items.length > 0 && (
                    <div
                      className={
                        sec.kind === 'cards'
                          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
                          : 'space-y-2.5'
                      }
                    >
                      {sec.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1 text-right"
                        >
                          <div className="text-xs sm:text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
                            {sec.kind === 'checklist' && (
                              <CheckCircle2
                                className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>{item.title}</span>
                          </div>
                          {item.text && (
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                              {item.text}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))}

            {/* 8. TRUST PILLARS */}
            {activeTrustPillars.length > 0 && (
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {activeTrustPillars.map((pillar) => {
                  const IconComp = pillar.icon;
                  return (
                    <div
                      key={pillar.num}
                      className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] p-5 flex flex-col items-center justify-between gap-4 text-center shadow-sm transition-all"
                    >
                      <div className="w-full flex flex-col items-center justify-center gap-2 pb-3 border-b border-[var(--border-color)]">
                        <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-active)]/35 flex items-center justify-center text-[var(--accent-text)] shrink-0">
                          <IconComp className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
                        </div>
                        {pillar.tag && (
                          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                            <span className="font-bold text-[var(--accent-text)]/70 tabular-nums">
                              {pillar.num}.
                            </span>
                            <span>{pillar.tag}</span>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5 text-center">
                        <h3 className="text-sm font-bold text-[var(--text-main)] leading-[1.6] text-center">{pillar.title}</h3>
                        {pillar.desc && (
                          <p className="text-xs text-[var(--text-secondary)] leading-[1.8] text-center">
                            {pillar.desc}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {/* 9. COMPACT ASYMMETRIC 2-COLUMN FAQ ACCORDION */}
            {(homeFaqs.length > 0 || hs.consultationEnabled) && (
              <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-color)] p-6 sm:p-8 shadow-sm">
                {homeFaqs.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
                    <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24 text-right">
                      {hs.faqEyebrow && (
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--border-active)]/30 text-[var(--accent-text)] text-xs font-medium">
                          <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{hs.faqEyebrow}</span>
                        </div>
                      )}
                      {hs.faqTitle && (
                        <h2 className="text-[18px] sm:text-xl font-bold text-[var(--text-main)] leading-[1.5]">
                          {hs.faqTitle}
                        </h2>
                      )}
                      {hs.faqSubtitle && (
                        <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-[1.85]">
                          {hs.faqSubtitle}
                        </p>
                      )}
                      {hs.faqCtaLabel && (
                        <div className="pt-1 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => navigatePage('HELP_CENTER')}
                            className="px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                          >
                            <span>{hs.faqCtaLabel}</span>
                            <ChevronLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-8 space-y-2.5">
                      {homeFaqs.map((faq, idx) => {
                        const isOpen = openHomeFaqId === faq.id;
                        const persianIndex = String(idx + 1).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
                        return (
                          <div
                            key={faq.id}
                            className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                              isOpen
                                ? 'bg-[var(--bg-surface)] border-[var(--border-active)] shadow-md'
                                : 'bg-[var(--bg-surface)]/75 border-[var(--border-color)] hover:border-[var(--border-active)]/75'
                            }`}
                          >
                            <button
                              type="button"
                              id={`home-faq-btn-${faq.id}`}
                              aria-expanded={isOpen}
                              aria-controls={`home-faq-panel-${faq.id}`}
                              onClick={() => setOpenHomeFaqId(isOpen ? null : faq.id)}
                              className={`w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-right cursor-pointer min-h-[52px] transition-colors ${
                                isOpen
                                  ? 'bg-[var(--accent-soft)]/75 border-b border-[var(--border-active)]/35'
                                  : 'hover:bg-[var(--bg-card-hover)]/45'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-xl text-xs font-bold tabular-nums flex items-center justify-center shrink-0 transition-colors ${
                                    isOpen
                                      ? 'bg-[var(--accent-primary)] text-white'
                                      : 'bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-color)]'
                                  }`}
                                >
                                  {persianIndex}
                                </span>
                                <span
                                  className={`text-[13px] sm:text-sm font-bold leading-[1.6] ${
                                    isOpen ? 'text-[var(--accent-text)]' : 'text-[var(--text-main)]'
                                  }`}
                                >
                                  {faq.question}
                                </span>
                              </div>

                              <ChevronDown
                                className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                                  isOpen ? 'rotate-180 text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                                }`}
                                aria-hidden="true"
                              />
                            </button>

                            {isOpen && (
                              <div
                                id={`home-faq-panel-${faq.id}`}
                                role="region"
                                aria-labelledby={`home-faq-btn-${faq.id}`}
                                className="px-4 sm:px-5 pb-4 pt-3 pr-14 bg-[var(--bg-surface)] space-y-3 text-xs sm:text-[13px]"
                              >
                                <p className="text-[var(--text-secondary)] leading-[1.85] whitespace-pre-line">
                                  {faq.answer}
                                </p>
                                {faq.actionLabel && (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={faq.onAction}
                                      className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                                    >
                                      <span>{faq.actionLabel}</span>
                                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {hs.consultationEnabled && (
                  <div className="hidden lg:flex items-center justify-between gap-6 mt-6 pt-6 border-t border-[var(--border-color)]">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)]/40 flex items-center justify-center text-[var(--accent-text)] shrink-0">
                        <Headphones className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="space-y-0.5 text-right">
                        {hs.consultationTitle && (
                          <h3 className="text-sm font-bold text-[var(--text-main)] leading-[1.6]">
                            {hs.consultationTitle}
                          </h3>
                        )}
                        {hs.consultationSubtitle && (
                          <p className="text-xs text-[var(--text-secondary)] leading-[1.8]">
                            {hs.consultationSubtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {displayPhone && (
                        <a
                          href={`tel:${displayPhone.replace(/[^\d+]/g, '')}`}
                          className="px-4 py-2.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-[var(--text-main)] text-xs font-bold inline-flex items-center gap-2 transition-colors tabular-nums"
                        >
                          <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                          <span>{displayPhone}</span>
                        </a>
                      )}
                      {hs.consultationCtaLabel && (
                        <button
                          type="button"
                          onClick={() => navigatePage('HELP_CENTER')}
                          className="px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                        >
                          <span>{hs.consultationCtaLabel}</span>
                          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )}

            <SiteTextBlocksRenderer config={siteConfig} slot="FAQ_AFTER" />
          </div>
        )}
          </>
        )}
      </main>

      {/* 3. GORDIYEH FOOTER */}
      <footer className="border-t border-[var(--border-color)] bg-[var(--bg-card)] mt-14 pt-10 pb-16 md:pb-5 text-[var(--text-muted)] text-xs transition-colors">
        <div className="gordiyeh-adaptive-container px-4 sm:px-6 space-y-10">
          <SiteTextBlocksRenderer config={siteConfig} slot="FOOTER_TOP" />

          {/* Top Newsletter / Offers Banner */}
          {(ft.newsletterHeading || ft.newsletterSubtitle) && (
            <div className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] px-5 py-4 sm:px-7 sm:py-5 flex flex-col lg:flex-row items-center justify-center gap-4 lg:gap-10 shadow-sm">
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 min-w-0 w-full lg:w-auto text-center">
                <div className="relative w-11 h-11 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                  <Mail className="w-5 h-5" />
                  <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] flex items-center justify-center shadow-xs">
                    <Bell className="w-2.5 h-2.5" />
                  </span>
                </div>
                <div className="min-w-0 text-center">
                  {ft.newsletterHeading && (
                    <h4 className="text-sm sm:text-base font-bold text-[var(--text-main)] leading-[1.5] text-center">
                      {ft.newsletterHeading}
                    </h4>
                  )}
                  {ft.newsletterSubtitle && (
                    <p className="text-xs text-[var(--text-secondary)] leading-[1.8] text-center">
                      {ft.newsletterSubtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="w-full max-w-[390px] lg:w-[380px] shrink-0 space-y-1.5">
                {newsletterSubscribed ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[var(--accent-soft)] border border-[var(--border-active)] text-[var(--accent-text)] text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{newsletterFeedback?.text || 'ایمیل شما با موفقیت ثبت شد.'}</span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleNewsletterSubmit}
                    className="flex items-center gap-1.5 p-1 rounded-full bg-[var(--bg-main)] border border-[var(--border-color)] focus-within:border-[var(--accent-primary)] transition-colors"
                  >
                    <div className="flex items-center gap-1.5 flex-1 min-w-0 pr-2.5 pl-1">
                      <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                      <input
                        type="email"
                        required
                        dir="auto"
                        value={newsletterEmail}
                        onChange={(e) => setNewsletterEmail(e.target.value)}
                        placeholder={ft.newsletterPlaceholder || 'ایمیل شما...'}
                        aria-label="ایمیل شما برای عضویت در خبرنامه"
                        className="w-full min-w-0 bg-transparent text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none text-right py-1.5"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={newsletterSubmitting}
                      className="px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      {newsletterSubmitting ? 'در حال ثبت...' : (ft.newsletterButton || 'عضویت')}
                    </button>
                  </form>
                )}
                {newsletterFeedback && !newsletterFeedback.ok && (
                  <div className="text-[11px] text-rose-500 font-bold text-center px-2">
                    {newsletterFeedback.text}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Main 4-Column Structural Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-0 lg:divide-x lg:divide-x-reverse lg:divide-[var(--border-color)] items-start">
            {/* Col 1: Brand Identity */}
            <div className="lg:pl-7 space-y-5">
              <div className="w-full flex items-end justify-center gap-3.5">
                <img
                  src={GORDIYEH_BRAND.logoAsset}
                  alt={GORDIYEH_BRAND.nameFa}
                  width={80}
                  height={80}
                  loading="lazy"
                  decoding="async"
                  className="h-16 sm:h-20 max-w-full w-auto object-contain gordiyeh-footer-logo shrink-0"
                />
                <div className="flex flex-col items-center text-center leading-none pb-1">
                  <span className="text-xl font-bold text-[var(--text-main)] block leading-[1.2] text-center">
                    {displayStoreName}
                  </span>
                  <span
                    dir="ltr"
                    className="text-[11px] tracking-[0.26em] pl-[0.26em] text-[var(--text-muted)] font-mono block mt-1 text-center"
                  >
                    {pickSiteText(siteConfig?.headerTexts?.brandEnLabel, 'GORDIYEH')}
                  </span>
                </div>
              </div>

              {(displaySlogan || displayFooterAbout) && (
                <div className="space-y-2 pt-2.5 border-t border-[var(--border-color)]/60 text-center flex flex-col items-center">
                  {displaySlogan && (
                    <div className="text-[13px] font-bold text-[var(--text-main)] leading-[1.7] text-center">
                      {displaySlogan}
                    </div>
                  )}
                  {displayFooterAbout && (
                    <p className="text-xs text-[var(--text-secondary)] leading-[1.8] text-center">
                      {displayFooterAbout}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Col 2: Quick Links */}
            <div className="lg:px-7 space-y-3.5">
              {ft.quickLinksTitle && (
                <h5 className="font-bold text-sm text-[var(--text-main)] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>{ft.quickLinksTitle}</span>
                </h5>
              )}
              <ul className="space-y-2.5 text-xs">
                {ft.quickLinks.map((lnk) => (
                  <li key={lnk.id}>
                    <a
                      href={lnk.actionType === 'URL' ? (sanitizeSiteConfigUrl(lnk.actionTarget) || '#') : '#'}
                      onClick={(e) => {
                        e.preventDefault();
                        runFooterAction(lnk.actionType, lnk.actionTarget);
                      }}
                      className="inline-flex items-center gap-1.5 hover:text-[var(--accent-text)] transition-colors"
                    >
                      <ChevronLeft className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      <span>{lnk.label}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 3: Shopping Guide Links */}
            <div className="lg:px-7 space-y-3.5">
              {ft.guideLinksTitle && (
                <h5 className="font-bold text-sm text-[var(--text-main)] flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>{ft.guideLinksTitle}</span>
                </h5>
              )}
              <ul className="space-y-2.5 text-xs">
                {ft.guideLinks.map((lnk) => (
                  <li key={lnk.id}>
                    {lnk.actionType === 'COOKIE_SETTINGS' ? (
                      <button
                        type="button"
                        onClick={() => runFooterAction(lnk.actionType, lnk.actionTarget)}
                        className="inline-flex items-center gap-1.5 hover:text-[var(--accent-text)] transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>{lnk.label}</span>
                      </button>
                    ) : (
                      <a
                        href={lnk.actionType === 'URL' ? (sanitizeSiteConfigUrl(lnk.actionTarget) || '#') : '#'}
                        onClick={(e) => {
                          e.preventDefault();
                          runFooterAction(lnk.actionType, lnk.actionTarget);
                        }}
                        className="inline-flex items-center gap-1.5 hover:text-[var(--accent-text)] transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>{lnk.label}</span>
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 4: Contact + Social + Safe Purchase */}
            <div className="lg:pr-7 space-y-4 flex flex-col items-center text-center">
              <div className="space-y-1.5 text-center">
                {ft.socialTitle && (
                  <h5 className="font-bold text-sm text-[var(--text-main)]">{ft.socialTitle}</h5>
                )}
                {ft.socialBadgePrefix && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {ft.socialBadgePrefix}{' '}
                    <span className="font-bold text-[var(--accent-text)]">
                      {siteConfig?.instagramHandle || 'به‌زودی (Coming Soon)'}
                    </span>
                  </p>
                )}
                {displayAddress && (
                  <p className="text-[11px] text-[var(--text-secondary)] leading-[1.7]">
                    {displayAddress}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-center gap-2.5">
                {displayPhone && (
                  <a
                    href={`tel:${displayPhone.replace(/[^\d+]/g, '')}`}
                    aria-label={`تماس تلفنی: ${displayPhone}`}
                    title={`تماس تلفنی: ${displayPhone}`}
                    className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-text)] transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                <a
                  href="/blog"
                  onClick={(e) => {
                    e.preventDefault();
                    navigatePage('BLOG');
                  }}
                  aria-label="ویدیوها و بررسی‌ها"
                  title="بررسی‌های ویدیویی گُردیه"
                  className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-text)] transition-colors"
                >
                  <Youtube className="w-4 h-4" />
                </a>
                <a
                  href="https://instagram.com/gordiyeh_gadgets"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="اینستاگرام گُردیه"
                  title={siteConfig?.instagramHandle || 'اینستاگرام گُردیه'}
                  className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-text)] transition-colors relative"
                >
                  <Instagram className="w-4 h-4" />
                </a>
                <a
                  href="https://t.me/gordiyeh_gadgets"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="تلگرام گُردیه"
                  title={siteConfig?.telegramHandle || 'تلگرام گُردیه'}
                  className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-text)] transition-colors"
                >
                  <Send className="w-4 h-4" />
                </a>
              </div>

              {(ft.safePurchaseTitle || ft.safePurchaseSubtitle) && (
                <button
                  type="button"
                  onClick={() => setIsCustomerMemoryOpen(true)}
                  className="w-full max-w-[280px] mx-auto text-center p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] flex items-center justify-center gap-3 transition-colors cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="text-center">
                    {ft.safePurchaseTitle && (
                      <div className="text-xs font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors text-center">
                        {ft.safePurchaseTitle}
                      </div>
                    )}
                    {ft.safePurchaseSubtitle && (
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5 text-center">
                        {ft.safePurchaseSubtitle}
                      </div>
                    )}
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Bottom Bar: Trust Tiles & Copyright */}
          <div className="pt-7 border-t border-[var(--border-color)] flex flex-col gap-4 text-[11px] text-[var(--text-muted)]">
            {ft.trustTiles.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 w-full">
                {ft.trustTiles.map((tile, idx) => {
                  const icons = [Award, ShieldCheck, CreditCard, Landmark];
                  const TileIcon = icons[idx % icons.length];
                  return (
                    <a
                      key={tile.id}
                      href={tile.actionType === 'URL' ? (sanitizeSiteConfigUrl(tile.actionTarget) || '#') : `/page/${tile.actionTarget || 'licenses'}`}
                      target={tile.actionType === 'URL' ? '_blank' : undefined}
                      rel={tile.actionType === 'URL' ? 'noopener noreferrer' : 'nofollow'}
                      onClick={(e) => {
                        if (tile.actionType !== 'URL') {
                          e.preventDefault();
                          openStaticPage(tile.actionTarget || 'licenses');
                        }
                      }}
                      className="flex items-center justify-center text-center gap-2.5 sm:gap-3 px-3.5 py-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent-primary)] hover:-translate-y-0.5 hover:shadow-md transition-all shadow-xs group min-w-0"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                        <TileIcon className="w-[18px] h-[18px]" />
                      </div>
                      <div className="min-w-0 text-center">
                        <div className="text-xs font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate leading-snug">
                          {tile.title}
                        </div>
                        {tile.subtitle && (
                          <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                            {tile.subtitle}
                          </div>
                        )}
                      </div>
                    </a>
                  );
                })}
              </div>
            )}

            <div
              data-gordiyeh-footer-contact-bar
              className="pt-4 border-t border-[var(--border-color)]/60 flex flex-col md:flex-row items-center justify-between gap-2.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-1.5 tabular-nums">
                {displayPhone && (
                  <a
                    href={`tel:${displayPhone.replace(/[^\d+]/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-main)] hover:text-[var(--accent-text)] transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    <span>تلفن: {displayPhone}</span>
                  </a>
                )}
                {displayPhone && displayAddress && <span className="hidden sm:inline opacity-35">•</span>}
                {displayAddress && (
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    <span>{displayAddress}</span>
                  </span>
                )}
              </div>

              {ft.copyrightText && (
                <span className="text-[var(--text-muted)] text-center md:text-left">
                  {ft.copyrightText}
                </span>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* 4. MODALS & OVERLAYS */}

      {/* Cart & 3-Step Checkout Drawer */}
      {isCartOpen && (
        <React.Suspense fallback={null}>
          <CartAndCheckoutModal
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            cart={cart}
            currency={currency}
            onUpdateQuantity={handleUpdateCartQuantity}
            onRemoveItem={handleRemoveCartItem}
            onClearCart={handleClearCart}
            onOrderCompleted={(order) => {
              onOrderCreated(order);
            }}
            siteConfig={siteConfig}
          />
        </React.Suspense>
      )}

      {/* Compare Modal */}
      {isCompareOpen && (
        <React.Suspense fallback={null}>
          <ProductCompareModal
            isOpen={isCompareOpen}
            onClose={() => setIsCompareOpen(false)}
            products={products}
            compareList={compareList}
            onRemoveFromCompare={handleRemoveFromCompare}
            onAddToCompare={(p) => {
              if (compareList.length < 4) {
                setCompareList(prev => [...prev, p]);
              }
            }}
            onSelectProductForDetails={handleOpenProduct}
            currency={currency}
          />
        </React.Suspense>
      )}

      {/* Customer Memory & Privacy Hub */}
      {isCustomerMemoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div ref={customerMemoryDialogRef} role="dialog" aria-modal="true" aria-label="مرکز کنترل حریم خصوصی و حافظه مشتری" className="relative max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <PieceErrorBoundary pieceId="piece_customer_memory" pieceName="مرکز کنترل حریم خصوصی و حافظه مشتری">
              <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری مرکز حریم خصوصی..." />}>
                <CustomerMemoryHubTile
                  customerId={getSavedSupportPhone() ? `cust_${getSavedSupportPhone()}` : 'cust_guest_me'}
                  onClose={() => setIsCustomerMemoryOpen(false)}
                />
              </React.Suspense>
            </PieceErrorBoundary>
          </div>
        </div>
      )}

      {/* Mobile Filter Slide-Over Drawer */}
      {isMobileFilterDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden animate-in fade-in duration-200">
          <div 
            className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
            onClick={() => setIsMobileFilterDrawerOpen(false)}
          />
          <div ref={mobileFilterDialogRef}
             role="dialog"
             aria-modal="true"
             aria-labelledby="mobile-product-filter-title"
             className="relative w-full max-w-sm h-full bg-[var(--bg-card)] border-r border-[var(--border-color)] shadow-2xl flex flex-col z-10 text-[var(--text-main)]">
            <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-main)] shrink-0">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-[var(--accent-text)]" />
                <h3 id="mobile-product-filter-title" className="font-bold text-[var(--text-main)] text-sm">فیلترهای محصول</h3>
                {activeFiltersCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--accent-primary)] text-white text-xs font-bold tabular-nums">
                    {activeFiltersCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {activeFiltersCount > 0 && (
                  <button
                    onClick={handleResetFilters}
                    className="text-xs text-[var(--text-muted)] hover:text-rose-500 font-medium px-2 py-1 rounded-lg hover:bg-[var(--bg-card-hover)] transition-colors"
                  >
                    حذف فیلترها
                  </button>
                )}
                <button
                  onClick={() => setIsMobileFilterDrawerOpen(false)}
                  className="p-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] border border-[var(--border-color)] transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[var(--bg-card)]">
              <ProductFilterSidebar
                products={products}
                filters={filters}
                onFilterChange={setFilters}
                onResetFilters={handleResetFilters}
                categories={categories}
                maxCatalogPrice={maxCatalogPrice}
              />
            </div>

            <div className="p-4 border-t border-[var(--border-color)] bg-[var(--bg-main)] shrink-0">
              <button
                onClick={() => setIsMobileFilterDrawerOpen(false)}
                className="w-full py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>دیدن نتیجه‌ها ({filteredProducts.length} محصول)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cart Confirmation Toast */}
      {cartToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:w-[360px] z-50 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-active)] shadow-2xl p-3.5 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--text-main)]">به سبد خرید اضافه شد</div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">{cartToast.title}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCartToast(null);
                setIsCartOpen(true);
              }}
              className="px-3 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>مشاهده سبد خرید</span>
            </button>
            <button
              type="button"
              onClick={() => setCartToast(null)}
              aria-label="بستن پیام سبد خرید"
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Live Support Widget */}
      <LiveSupportWidget
        products={products}
        currency={currency}
        focusedProductRequest={aiSupportTrigger}
        onSelectProduct={handleOpenProduct}
        onAddToCart={(p) => {
          handleAddToCart(p);
          setIsCartOpen(true);
        }}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenCustomerChats={() => {
          setDashboardInitialTab('chats');
          navigatePage('USER_DASHBOARD');
        }}
      />

      <CookieConsentBanner
        onOpenPolicyPage={(slug) => openStaticPage(slug)}
      />

      {canQuickEditTexts && (
        <button
          type="button"
          onClick={() => setIsQuickEditorOpen(true)}
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-full bg-[var(--bg-surface)] border border-[var(--accent-primary)] text-[var(--accent-primary)] hover:bg-[var(--accent-primary)] hover:text-[#F7F3EA] text-xs font-bold shadow-lg flex items-center gap-2 transition-all cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>ویرایش زنده متون سایت</span>
        </button>
      )}

      {isQuickEditorOpen && (
        <React.Suspense fallback={null}>
          <SiteVisualEditor
            isOpen={isQuickEditorOpen}
            onClose={() => setIsQuickEditorOpen(false)}
            config={siteConfig}
            onSaveConfig={(nextCfg) => setSiteConfig(nextCfg)}
            products={products}
            onOpenFullTextsManager={onSwitchToSupervisor}
          />
        </React.Suspense>
      )}
    </div>
  );
};
