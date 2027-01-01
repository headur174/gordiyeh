import React, { useState, useRef, useEffect } from 'react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import {
  Search,
  ShoppingBag,
  Menu,
  X,
  PackageCheck,
  BookOpen,
  User,
  HelpCircle,
  Scale,
  Percent,
  Sun,
  Moon,
  ChevronDown,
  Sparkles,
  Volume2,
  VolumeX,
  Gauge,
} from 'lucide-react';
import { A11yBlindIcon } from './A11yBlindIcon';
import { PLAYBACK_SPEED_OPTIONS } from '../../utils/podcastAudioMixer';
import { Currency } from '../../types';
import { formatCurrency } from '../../utils';
import { GORDIYEH_BRAND } from '../../gordiyehKit';
import { SiteConfig, INITIAL_SITE_CONFIG, pickSiteText, sanitizeSiteConfigUrl } from '../../utils/cmsStore';
import {
  getInitialTheme,
  applyTheme,
  GordiyehTheme,
  GORDIYEH_THEMES,
  isDarkTheme,
  getThemeMeta,
} from '../../utils/themeManager';
import {
  AccessibilityPrefs,
  A11yTextScale,
  A11Y_SPEECH_STATUS_EVENT,
  DEFAULT_A11Y_PREFS,
  loadAccessibilityPrefs,
  saveAccessibilityPrefs,
  applyAccessibilityPrefs,
  numberToPersianWords,
  speakPersianText,
  stopSpeaking,
  setActiveSpeechPlaybackRate,
} from '../../utils/accessibility';

export type StorefrontPage =
  | 'HOME'
  | 'CATALOG'
  | 'USER_DASHBOARD'
  | 'HELP_CENTER'
  | 'BLOG';

interface StorefrontHeaderProps {
  activeStorePage: StorefrontPage;
  onNavigateStorePage: (page: StorefrontPage) => void;
  cartCount: number;
  cartTotal: number;
  currency: Currency;
  onOpenCart: () => void;
  compareCount: number;
  onOpenCompare: () => void;
  searchTerm: string;
  onSearchChange: (query: string) => void;
  isMegaMenuOpen: boolean;
  onToggleMegaMenu: () => void;
  onSelectCategory: (category: string) => void;
  selectedCategory: string;
  storeName?: string;
  isHomeView?: boolean;
  siteConfig?: SiteConfig;
  onOpenStaticPage?: (slug: string) => void;
}

export const StorefrontHeader: React.FC<StorefrontHeaderProps> = ({
  activeStorePage,
  onNavigateStorePage,
  cartCount,
  cartTotal,
  currency,
  onOpenCart,
  compareCount,
  onOpenCompare,
  searchTerm,
  onSearchChange,
  isMegaMenuOpen,
  onToggleMegaMenu,
  onSelectCategory,
  selectedCategory,
  storeName = 'فروشگاه اینترنتی گُردیه',
  isHomeView = false,
  siteConfig,
  onOpenStaticPage,
}) => {
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showA11yMenu, setShowA11yMenu] = useState(false);
  const [a11yPrefs, setA11yPrefs] = useState<AccessibilityPrefs>(() => loadAccessibilityPrefs());
  const [speechState, setSpeechState] = useState<{ status: 'idle' | 'loading' | 'speaking' | 'error'; message?: string }>({ status: 'idle' });
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const mobileNavDialogRef = useModalAccessibility<HTMLDivElement>(isMobileDrawerOpen, () => setIsMobileDrawerOpen(false));
  const [currentTheme, setCurrentTheme] = useState<GordiyehTheme>(getInitialTheme());
  const userMenuRef = useRef<HTMLDivElement>(null);
  const a11yMenuRef = useRef<HTMLDivElement>(null);
  const searchPanelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    applyAccessibilityPrefs(a11yPrefs);
  }, [a11yPrefs]);

  useEffect(() => {
    const onSpeechStatus = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.status) {
        setSpeechState(detail);
      }
    };
    window.addEventListener(A11Y_SPEECH_STATUS_EVENT, onSpeechStatus);
    return () => window.removeEventListener(A11Y_SPEECH_STATUS_EVENT, onSpeechStatus);
  }, []);

  const handleReadCurrentPage = () => {
    const mainEl = document.getElementById('main-content');
    const h1 = mainEl?.querySelector('h1')?.textContent?.trim() || storeName;
    const leadP = mainEl?.querySelector('p')?.textContent?.trim() || '';
    const cartCountWords = numberToPersianWords(cartCount);
    const cartTotalWords = cartCount > 0 ? `، به مبلغ ${numberToPersianWords(cartTotal)} تومان` : '';
    const cartSentence =
      cartCount === 0
        ? 'سبد خرید شما در حال حاضر خالی است'
        : `تعداد اقلام سبد خرید: ${cartCountWords} کالا${cartTotalWords}`;
    const summaryText = `شما در ${storeName} هستید. بخش فعلی: ${h1}. ${leadP ? leadP.slice(0, 140) + '. ' : ''}${cartSentence}.`;
    speakPersianText(summaryText, a11yPrefs.speechRate);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'a' || e.key === 'A' || e.key === 'ش')) {
        e.preventDefault();
        setShowA11yMenu((v) => !v);
      } else if (e.altKey && (e.key === 'r' || e.key === 'R' || e.key === 'ق')) {
        e.preventDefault();
        handleReadCurrentPage();
      } else if (e.altKey && (e.key === 's' || e.key === 'S' || e.key === 'س')) {
        e.preventDefault();
        stopSpeaking();
      } else if (e.altKey && (e.key === 'k' || e.key === 'K' || e.key === 'ن')) {
        e.preventDefault();
        setA11yPrefs((prev) => {
          const next = { ...prev, highContrast: !prev.highContrast };
          saveAccessibilityPrefs(next);
          return next;
        });
      } else if (e.key === 'Escape') {
        setShowA11yMenu(false);
        setShowUserDropdown(false);
        setIsSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [storeName, cartCount, cartTotal]);

  const updateA11yPref = (key: 'highContrast' | 'reduceMotion' | 'voiceReadout' | 'highlightLinks' | 'readableSpacing') => {
    const next: AccessibilityPrefs = { ...a11yPrefs, [key]: !a11yPrefs[key] };
    setA11yPrefs(next);
    saveAccessibilityPrefs(next);
    if (key === 'voiceReadout') {
      if (next.voiceReadout) {
        speakPersianText('خوانش صوتی فروشگاه گُردیه فعال شد.');
      } else {
        stopSpeaking();
      }
    }
  };

  const updateTextScale = (scale: A11yTextScale) => {
    const next: AccessibilityPrefs = {
      ...a11yPrefs,
      textScale: scale,
      largeText: scale !== 'normal',
    };
    setA11yPrefs(next);
    saveAccessibilityPrefs(next);
  };

  const resetA11yPrefs = () => {
    stopSpeaking();
    setA11yPrefs(DEFAULT_A11Y_PREFS);
    saveAccessibilityPrefs(DEFAULT_A11Y_PREFS);
  };

  const updateSpeechRate = (rate: number) => {
    const next: AccessibilityPrefs = { ...a11yPrefs, speechRate: rate };
    setA11yPrefs(next);
    saveAccessibilityPrefs(next);
    setActiveSpeechPlaybackRate(rate);
  };

  const handleSelectTheme = (themeId: GordiyehTheme) => {
    setCurrentTheme(themeId);
    applyTheme(themeId);
  };

  const handleToggleForestTheme = () => {
    const next: GordiyehTheme = currentTheme === 'forest-dark' ? 'forest-light' : 'forest-dark';
    handleSelectTheme(next);
  };

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const attr = document.documentElement.getAttribute('data-theme') as GordiyehTheme | null;
      if (attr) setCurrentTheme(attr);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const headerCfg = siteConfig?.headerTexts;
  const headerDefaults = INITIAL_SITE_CONFIG.headerTexts!;
  const brandEnLabel = pickSiteText(headerCfg?.brandEnLabel, headerDefaults.brandEnLabel);
  const homeNavLabel = pickSiteText(headerCfg?.homeNavLabel, headerDefaults.homeNavLabel);
  const blogNavLabel = pickSiteText(headerCfg?.blogNavLabel, headerDefaults.blogNavLabel);
  const searchPlaceholderText = pickSiteText(headerCfg?.searchPlaceholder, headerDefaults.searchPlaceholder);
  const trendingTitleText = pickSiteText(headerCfg?.trendingTitle, headerDefaults.trendingTitle);
  const mobileMenuTitleText = pickSiteText(headerCfg?.mobileMenuTitle, headerDefaults.mobileMenuTitle);
  const allProductsMenuText = pickSiteText(headerCfg?.allProductsMenuLabel, headerDefaults.allProductsMenuLabel);
  const blogMenuText = pickSiteText(headerCfg?.blogMenuLabel, headerDefaults.blogMenuLabel);
  const helpMenuText = pickSiteText(headerCfg?.helpMenuLabel, headerDefaults.helpMenuLabel);
  const ordersMenuText = pickSiteText(headerCfg?.ordersMenuLabel, headerDefaults.ordersMenuLabel);

  const trendingSearches =
    headerCfg?.trendingSearches !== undefined
      ? headerCfg.trendingSearches.filter((s) => typeof s === 'string' && s.trim() !== '')
      : headerDefaults.trendingSearches;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserDropdown(false);
      }
      if (a11yMenuRef.current && !a11yMenuRef.current.contains(e.target as Node)) {
        setShowA11yMenu(false);
      }
      if (searchPanelRef.current && !searchPanelRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isSearchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [isSearchOpen]);

  const navLinks = (headerCfg?.navLinks !== undefined ? headerCfg.navLinks : headerDefaults.navLinks).filter(
    (item) => item && item.enabled !== false && item.label.trim() !== ''
  );

  const handleNavItemClick = (item: (typeof navLinks)[number]) => {
    if (item.targetType === 'CATEGORY') {
      onSelectCategory(item.targetValue || 'ALL');
    } else if (
      item.targetType === 'HOME' ||
      item.targetType === 'CATALOG' ||
      item.targetType === 'BLOG' ||
      item.targetType === 'HELP_CENTER' ||
      item.targetType === 'USER_DASHBOARD'
    ) {
      onNavigateStorePage(item.targetType as StorefrontPage);
    } else if (item.targetType === 'STATIC_PAGE' && item.targetValue) {
      onOpenStaticPage?.(item.targetValue);
    } else if (item.targetType === 'URL' && item.targetValue) {
      const safe = sanitizeSiteConfigUrl(item.targetValue);
      if (safe) window.location.assign(safe);
    }
  };

  const handleSelectTrending = (text: string) => {
    onSearchChange(text);
    setIsSearchOpen(false);
  };

  return (
    <>
      <header className="w-full gordiyeh-sticky-header border-b border-[var(--border-color)] sticky top-0 z-30 font-sans text-right select-none transition-colors duration-200">
      {/* Single-Row Clean Header (Brand Lockup — Nav Links — Icon Actions) */}
      <div className="gordiyeh-adaptive-container px-2.5 sm:px-6 h-16 sm:h-[70px] flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Zone 1: Brand Lockup & Mobile Menu Trigger */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsMobileDrawerOpen(true)}
            className="lg:hidden p-1.5 sm:p-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)] transition-colors min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center"
            aria-label="منوی دسته‌بندی و صفحات"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateStorePage('HOME')}
            className="flex items-end gap-1.5 sm:gap-2.5 cursor-pointer group shrink-0 text-center"
          >
            <img
              src={GORDIYEH_BRAND.logoAsset}
              alt={GORDIYEH_BRAND.nameFa}
              width={48}
              height={48}
              fetchPriority="high"
              decoding="async"
              className="h-9 sm:h-12 w-auto object-contain gordiyeh-adaptive-logo transition-transform group-hover:scale-105"
            />
            <div className="flex flex-col items-center text-center leading-none pb-0.5 sm:pb-1">
              {storeName && (
                <span className="text-base sm:text-xl font-bold text-[var(--accent-text)] tracking-tight whitespace-nowrap text-center">
                  {storeName}
                </span>
              )}
              {brandEnLabel && (
                <span
                  dir="ltr"
                  className="hidden sm:block text-[10px] font-mono tracking-[0.22em] pl-[0.22em] text-[var(--text-muted)] mt-0.5 whitespace-nowrap text-center"
                >
                  {brandEnLabel}
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 xl:gap-7 text-[13px] xl:text-sm font-medium leading-[1.8] text-[var(--text-main)]" aria-label="ناوبری اصلی">
          {!isHomeView && homeNavLabel && (
            <button
              type="button"
              onClick={() => onNavigateStorePage('HOME')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeStorePage === 'HOME'
                  ? 'border-[var(--accent-text)] text-[var(--accent-text)] font-bold'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
              }`}
            >
              {homeNavLabel}
            </button>
          )}

          {navLinks.map((item) => {
            const isActive =
              item.targetType === 'CATEGORY' &&
              activeStorePage === 'CATALOG' &&
              selectedCategory === (item.targetValue || 'ALL');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavItemClick(item)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  isActive
                    ? 'border-[var(--accent-text)] text-[var(--accent-text)] font-bold'
                    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          {blogNavLabel && (
            <button
              type="button"
              onClick={() => onNavigateStorePage('BLOG')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeStorePage === 'BLOG'
                  ? 'border-[var(--accent-text)] text-[var(--accent-text)] font-bold'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
              }`}
            >
              {blogNavLabel}
            </button>
          )}
        </nav>

        {/* Zone 3: Minimal Utility & Cart Icons */}
        <div className="flex items-center gap-0.5 sm:gap-2 shrink-0" ref={searchPanelRef}>
          {/* Search Trigger */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(!isSearchOpen)}
            className={`p-1.5 sm:p-2 rounded-full transition-colors min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center cursor-pointer ${
              isSearchOpen || searchTerm
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'text-[var(--text-main)] hover:bg-[var(--bg-card)]'
            }`}
            title="جستجو در محصولات"
            aria-label="جستجو در محصولات"
          >
            <Search className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} />
          </button>

          {/* Compare Trigger (when items selected) */}
          {compareCount > 0 && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="relative p-1.5 sm:p-2 rounded-full text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center cursor-pointer"
              title="مقایسه محصول‌ها"
              aria-label="مقایسه محصول‌ها"
            >
              <Scale className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} />
              <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {compareCount}
              </span>
            </button>
          )}

          {/* Direct 1-Click Forest Day / Night Switcher (compact single icon <sm, dual pill sm+) */}
          <button
            type="button"
            onClick={handleToggleForestTheme}
            data-theme-toggle="forest"
            className="group p-1 rounded-full bg-[var(--bg-card)]/85 hover:bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-all inline-flex items-center gap-0.5 cursor-pointer shrink-0"
            title={`تغییر حالت نمایش (فعلی: ${getThemeMeta(currentTheme).label})`}
            aria-label="تغییر حالت روشن یا تیره فراست"
          >
            <span
              aria-hidden="true"
              className={`w-7 h-7 rounded-full items-center justify-center transition-all ${
                !isDarkTheme(currentTheme)
                  ? 'hidden sm:flex bg-[var(--accent-primary)] text-[#F7F3EA] shadow-xs'
                  : 'flex sm:flex text-[var(--text-muted)] group-hover:text-[var(--text-main)]'
              } ${isDarkTheme(currentTheme) ? 'flex' : ''}`}
            >
              <Sun className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
            </span>
            <span
              aria-hidden="true"
              className={`w-7 h-7 rounded-full items-center justify-center transition-all ${
                isDarkTheme(currentTheme)
                  ? 'hidden sm:flex bg-[var(--accent-primary)] text-[#F7F3EA] shadow-xs'
                  : 'flex sm:flex text-[var(--text-muted)] group-hover:text-[var(--text-main)]'
              } ${!isDarkTheme(currentTheme) ? 'flex' : ''}`}
            >
              <Moon className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
            </span>
          </button>

          {/* Accessibility & Blind/Low-Vision Menu (Alt + A) */}
          <div ref={a11yMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowA11yMenu((v) => !v)}
              aria-expanded={showA11yMenu}
              aria-label="تنظیمات دسترس‌پذیری ویژه نابینایان و کم‌بینایان (کلید میانبر Alt+A)"
              title="دسترس‌پذیری و خوانش صوتی (Alt+A)"
              className={`p-1.5 sm:p-2 rounded-full transition-colors min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center cursor-pointer ${
                a11yPrefs.highContrast || a11yPrefs.largeText || a11yPrefs.voiceReadout
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-active)]'
                  : 'text-[var(--text-main)] hover:bg-[var(--bg-card)]'
              }`}
            >
              <A11yBlindIcon className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} />
            </button>

            {showA11yMenu && (
              <div
                role="dialog"
                aria-label="تنظیمات دسترس‌پذیری نابینایان و کم‌بینایان"
                className="absolute left-0 mt-2.5 w-[300px] sm:w-[330px] max-h-[82vh] overflow-y-auto bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 shadow-xl z-50 space-y-3.5 text-right"
              >
                {/* Clean Header */}
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-color)]/60">
                  <span className="text-xs font-bold text-[var(--text-main)]">دسترس‌پذیری</span>
                  <button
                    type="button"
                    onClick={resetA11yPrefs}
                    className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-text)] transition-colors cursor-pointer"
                  >
                    بازنشانی
                  </button>
                </div>

                {/* Minimal Audio Reader Row */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]/70">
                    <button
                      type="button"
                      onClick={() =>
                        speechState.status === 'speaking' ? stopSpeaking() : handleReadCurrentPage()
                      }
                      disabled={speechState.status === 'loading'}
                      className="flex-1 py-2 px-3 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-60 text-[#F7F3EA] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {speechState.status === 'speaking' ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>توقف خوانش</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {speechState.status === 'loading'
                              ? 'در حال آماده‌سازی...'
                              : 'خوانش صوتی صفحه'}
                          </span>
                        </>
                      )}
                    </button>

                    <div
                      className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-[var(--bg-surface)] transition-colors"
                      title="سرعت خوانش صوتی"
                    >
                      <Gauge className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      <select
                        aria-label="سرعت خوانش صوتی"
                        value={a11yPrefs.speechRate || 1}
                        onChange={(e) => updateSpeechRate(Number(e.target.value))}
                        dir="ltr"
                        className="bg-transparent text-xs font-semibold tabular-nums text-[var(--text-main)] focus:outline-none cursor-pointer"
                      >
                        {PLAYBACK_SPEED_OPTIONS.map((spd) => (
                          <option
                            key={spd}
                            value={spd}
                            className="bg-[var(--bg-surface)] text-[var(--text-main)]"
                          >
                            {spd}x
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {speechState.message && speechState.status !== 'idle' && (
                    <div className="text-[11px] text-[var(--accent-text)] font-medium px-1">
                      {speechState.message}
                    </div>
                  )}
                </div>

                {/* Minimal Segmented Font Size Control */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">اندازه نوشته</div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]/60 text-xs">
                    {[
                      { id: 'normal' as const, label: 'عادی' },
                      { id: 'large' as const, label: 'بزرگ' },
                      { id: 'xlarge' as const, label: 'درشت' },
                    ].map((s) => {
                      const active = a11yPrefs.textScale === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => updateTextScale(s.id)}
                          className={`py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Clean Borderless Toggle Rows */}
                <div className="divide-y divide-[var(--border-color)]/45">
                  {[
                    { key: 'voiceReadout' as const, label: 'اعلام صوتی سبد خرید' },
                    { key: 'highContrast' as const, label: 'کنتراست بالا' },
                    { key: 'highlightLinks' as const, label: 'برجسته‌سازی لینک‌ها' },
                    { key: 'readableSpacing' as const, label: 'فاصله‌گذاری خواناتر متن' },
                    { key: 'reduceMotion' as const, label: 'کاهش انیمیشن‌ها' },
                  ].map((opt) => {
                    const enabled = a11yPrefs[opt.key];
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => updateA11yPref(opt.key)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-xs text-[var(--text-main)] hover:text-[var(--accent-text)] transition-colors cursor-pointer text-right"
                      >
                        <span className="font-medium">{opt.label}</span>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
                            enabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--border-color)]'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                              enabled ? '-translate-x-4.5' : '-translate-x-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Subtle Single-Line Keyboard Shortcuts Hint */}
                <div className="pt-2 border-t border-[var(--border-color)]/50 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                  <span>میانبرهای سریع</span>
                  <span dir="ltr" className="font-mono tracking-tight">
                    Alt+A · Alt+R · Alt+S · Alt+K
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* User Account Dropdown */}
          <div ref={userMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowUserDropdown(!showUserDropdown)}
              className="p-1.5 sm:p-2 rounded-full text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center cursor-pointer"
              title="حساب کاربری"
              aria-label="حساب کاربری"
            >
              <User className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} />
            </button>

            {showUserDropdown && (
              <div className="absolute left-0 mt-2 w-52 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-2 shadow-xl z-50 space-y-1">
                <div className="px-3 py-2 border-b border-[var(--border-color)]">
                  <div className="text-xs font-bold text-[var(--text-main)]">حساب خریدار</div>
                  <div className="text-[11px] text-[var(--text-muted)]">پیگیری سفارش و راهنما</div>
                </div>
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('USER_DASHBOARD'); setShowUserDropdown(false); }}
                  className="w-full px-3 py-2 rounded-xl text-right text-xs text-[var(--text-main)] hover:bg-[var(--bg-card)] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <PackageCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>سفارش‌ها و تاریخچه چت‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('HELP_CENTER'); setShowUserDropdown(false); }}
                  className="w-full px-3 py-2 rounded-xl text-right text-xs text-[var(--text-main)] hover:bg-[var(--bg-card)] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 text-[var(--text-muted)]" />
                  <span>راهنما و پشتیبانی</span>
                </button>
              </div>
            )}
          </div>

          {/* Shopping Bag */}
          <button
            type="button"
            onClick={onOpenCart}
            className="relative p-1.5 sm:px-3 sm:py-2 rounded-full text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer"
            title={cartCount > 0 ? `سبد خرید (${formatCurrency(cartTotal, currency)})` : 'سبد خرید'}
            aria-label={cartCount > 0 ? `سبد خرید، ${cartCount} کالا، مجموع ${formatCurrency(cartTotal, currency)}` : 'سبد خرید، خالی'}
          >
            <ShoppingBag className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} aria-hidden="true" />
            {cartCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </button>

          {/* Expandable Search Omnibox Popover */}
          {isSearchOpen && (
            <div className="absolute left-4 right-4 sm:left-6 sm:right-auto sm:w-[460px] top-[calc(100%+8px)] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 shadow-2xl z-50 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute right-3.5 top-3" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder={searchPlaceholderText}
                  value={searchTerm}
                  onChange={(e) => onSearchChange(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl pr-10 pl-9 py-2.5 text-xs sm:text-[13px] text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-all"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="absolute left-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    aria-label="پاک کردن جستجو"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {trendingSearches.length > 0 && (
                <div className="space-y-2">
                  {trendingTitleText && (
                    <div className="text-[11px] font-bold text-[var(--text-muted)]">{trendingTitleText}</div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {trendingSearches.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectTrending(item)}
                        className="px-3 py-1 rounded-full bg-[var(--bg-card)] hover:bg-[var(--accent-soft)] border border-[var(--border-color)] text-xs text-[var(--text-main)] transition-colors cursor-pointer"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>

      {/* Mobile Slide-Over Drawer */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setIsMobileDrawerOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
          />

          <div
            ref={mobileNavDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="منوی موبایل فروشگاه گوردیه"
            className="relative mr-auto w-4/5 max-w-xs h-full bg-[var(--bg-surface)] border-l border-[var(--border-color)] shadow-2xl flex flex-col z-10 overflow-y-auto p-4 space-y-4 text-[var(--text-main)]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <img
                  src={GORDIYEH_BRAND.logoAsset}
                  alt={GORDIYEH_BRAND.nameFa}
                  width={32}
                  height={32}
                  decoding="async"
                  className="h-8 w-auto object-contain gordiyeh-adaptive-logo"
                />
                <span className="text-sm font-bold text-[var(--text-main)]">{storeName}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                className="p-1.5 rounded-xl bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1 text-xs">
              {mobileMenuTitleText && (
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('HOME'); setIsMobileDrawerOpen(false); }}
                  className={`w-full p-2.5 rounded-xl text-right flex items-center gap-2.5 font-semibold transition-colors ${
                    activeStorePage === 'HOME' ? 'bg-[var(--accent-primary)] text-[#F7F3EA]' : 'text-[var(--text-main)] hover:bg-[var(--bg-card)]'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{mobileMenuTitleText}</span>
                </button>
              )}

              {navLinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { handleNavItemClick(item); setIsMobileDrawerOpen(false); }}
                  className="w-full p-2.5 rounded-xl text-right font-semibold text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors"
                >
                  {item.label}
                </button>
              ))}

              {allProductsMenuText && (
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('CATALOG'); setIsMobileDrawerOpen(false); }}
                  className="w-full p-2.5 rounded-xl text-right flex items-center gap-2.5 font-semibold text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors"
                >
                  <Percent className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>{allProductsMenuText}</span>
                </button>
              )}

              {blogMenuText && (
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('BLOG'); setIsMobileDrawerOpen(false); }}
                  className={`w-full p-2.5 rounded-xl text-right flex items-center gap-2.5 font-semibold transition-colors ${
                    activeStorePage === 'BLOG' ? 'bg-[var(--accent-primary)] text-[#F7F3EA]' : 'text-[var(--text-main)] hover:bg-[var(--bg-card)]'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{blogMenuText}</span>
                </button>
              )}

              {helpMenuText && (
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('HELP_CENTER'); setIsMobileDrawerOpen(false); }}
                  className={`w-full p-2.5 rounded-xl text-right flex items-center gap-2.5 font-semibold transition-colors ${
                    activeStorePage === 'HELP_CENTER' ? 'bg-[var(--accent-primary)] text-[#F7F3EA]' : 'text-[var(--text-main)] hover:bg-[var(--bg-card)]'
                  }`}
                >
                  <HelpCircle className="w-4 h-4" />
                  <span>{helpMenuText}</span>
                </button>
              )}

              {ordersMenuText && (
                <button
                  type="button"
                  onClick={() => { onNavigateStorePage('USER_DASHBOARD'); setIsMobileDrawerOpen(false); }}
                  className="w-full p-2.5 rounded-xl text-right flex items-center justify-between font-semibold text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors border-t border-[var(--border-color)] pt-3 mt-2"
                >
                  <span className="flex items-center gap-2"><User className="w-4 h-4" /> {ordersMenuText}</span>
                  <ChevronDown className="w-4 h-4 rotate-90" />
                </button>
              )}

              {/* Mobile Forest Light / Dark Switcher */}
              <div className="pt-3 mt-2 border-t border-[var(--border-color)] space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-muted)] px-1 flex items-center gap-1.5">
                  {isDarkTheme(currentTheme) ? (
                    <Moon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  )}
                  <span>حالت نمایش فراست</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {GORDIYEH_THEMES.map((themeOption) => {
                    const active = currentTheme === themeOption.id;
                    return (
                      <button
                        key={themeOption.id}
                        type="button"
                        data-theme-option={themeOption.id}
                        onClick={() => handleSelectTheme(themeOption.id)}
                        className={`p-2 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-soft)] border-[var(--border-active)] text-[var(--accent-text)] font-bold'
                            : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-main)]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-[var(--border-active)] shrink-0"
                          style={{ backgroundColor: themeOption.accentSwatch }}
                        />
                        <span className="truncate">{themeOption.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact Sticky Mobile Bottom Bar */}
      <div data-testid="mobile-bottom-nav" className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-color)] py-1.5 px-3 flex items-center justify-around shadow-xl text-[var(--text-main)]">
        <button
          type="button"
          onClick={() => { onNavigateStorePage('HOME'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          className={`flex flex-col items-center gap-0.5 p-1 text-[10px] font-semibold ${
            activeStorePage === 'HOME' ? 'text-[var(--accent-primary)] font-bold' : 'text-[var(--text-muted)]'
          }`}
        >
          <Sparkles className="w-5 h-5" />
          <span>خانه</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleMegaMenu()}
          className={`flex flex-col items-center gap-0.5 p-1 text-[10px] font-semibold ${
            isMegaMenuOpen ? 'text-[var(--accent-primary)] font-bold' : 'text-[var(--text-muted)]'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>دسته‌ها</span>
        </button>

        <button
          type="button"
          onClick={onOpenCart}
          className="flex flex-col items-center gap-0.5 p-1 text-[10px] font-semibold text-[var(--text-muted)] relative"
        >
          <ShoppingBag className="w-5 h-5" />
          <span>سبد خرید</span>
          {cartCount > 0 && (
            <span className="absolute -top-0.5 right-2 w-4 h-4 rounded-full bg-[var(--accent-primary)] text-[#F7F3EA] text-[9px] font-bold flex items-center justify-center tabular-nums">
              {cartCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => { onNavigateStorePage('USER_DASHBOARD'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          className={`flex flex-col items-center gap-0.5 p-1 text-[10px] font-semibold ${
            activeStorePage === 'USER_DASHBOARD' ? 'text-[var(--accent-primary)] font-bold' : 'text-[var(--text-muted)]'
          }`}
        >
          <User className="w-5 h-5" />
          <span>حساب من</span>
        </button>
      </div>
    </>
  );
};
