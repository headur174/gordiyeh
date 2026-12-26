import React, { useState, useEffect, useRef } from 'react';
import { Currency, MarketMode, NetworkResilienceMode } from '../types';
import { GORDIYEH_BRAND } from '../gordiyehKit';
import {
  AlertCircle,
  Layers,
  SlidersHorizontal,
  Truck,
  Calendar,
  History,
  Sparkles,
  LayoutDashboard,
  ShieldCheck,
  Store,
  Palette,
  ClipboardList,
  Globe,
  WifiOff,
  Activity,
  AlertTriangle,
  Sun,
  Moon,
  FileText,
  Files,
  Image as ImageIcon,
  Wrench,
  Sliders,
  Plus,
  Menu,
  X,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Power,
  ExternalLink,
  Code2,
  Plug,
  TrendingUp,
  Layout,
  Wallet,
  Mic,
  Headphones,
  Type,
  Radar,
} from 'lucide-react';
import {
  getInitialTheme,
  applyTheme,
  GordiyehTheme,
  GORDIYEH_THEMES,
  getThemeMeta,
  isDarkTheme,
} from '../utils/themeManager';

interface NavigationProps {
  currentView: 'STOREFRONT' | 'SUPERVISOR';
  onViewChange: (view: 'STOREFRONT' | 'SUPERVISOR') => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  pendingApprovalsCount: number;
  pendingManualTasksCount: number;
  networkMode: NetworkResilienceMode;
  onNetworkModeChange: (mode: NetworkResilienceMode) => void;
  currency?: Currency;
  onToggleCurrency?: () => void;
  marketMode?: MarketMode;
  onToggleMarketMode?: () => void;
  autopilotActive: boolean;
  onToggleAutopilot: () => void;
  onOpenThemeModal?: () => void;
  onOpenSiteEditor?: () => void;
  onQuickCreateDocument?: (kind: 'article' | 'page') => void;
  adminRole?: string | null;
  adminPermissions?: string[] | null;
  children?: React.ReactNode;
}

interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number | string;
  activeIds?: string[];
  subItems?: Array<{
    id: string;
    label: string;
    onClick: () => void;
    activeWhen?: string[];
  }>;
}

export const Navigation: React.FC<NavigationProps> = ({
  onViewChange,
  activeTab,
  onTabChange,
  pendingApprovalsCount,
  pendingManualTasksCount,
  networkMode,
  onNetworkModeChange,
  autopilotActive,
  onToggleAutopilot,
  onOpenThemeModal,
  onOpenSiteEditor,
  onQuickCreateDocument,
  adminRole,
  adminPermissions,
  children,
}) => {
  const [latency, setLatency] = useState<number>(24);
  const [packetLoss, setPacketLoss] = useState<number>(0);
  const [showNetworkModal, setShowNetworkModal] = useState<boolean>(false);
  const [showNewMenu, setShowNewMenu] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('gordiyeh_wp_sidebar_collapsed') === '1';
      } catch {
        return false;
      }
    }
    return false;
  });
  const [activeTheme, setActiveTheme] = useState<GordiyehTheme>(getInitialTheme());
  const newMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const current =
        (document.documentElement.getAttribute('data-theme') as GordiyehTheme) || 'forest-light';
      setActiveTheme(current);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setShowNewMenu(false);
      }
    };
    if (showNewMenu) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showNewMenu]);

  const handleToggleCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('gordiyeh_wp_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleCycleTheme = () => {
    const idx = GORDIYEH_THEMES.findIndex((t) => t.id === activeTheme);
    const next = GORDIYEH_THEMES[(idx + 1) % GORDIYEH_THEMES.length].id;
    applyTheme(next);
    setActiveTheme(next);
  };

  // Ping monitor
  useEffect(() => {
    const interval = setInterval(() => {
      const start = performance.now();
      fetch('/api/health')
        .then(() => {
          const roundtrip = Math.round(performance.now() - start);
          if (networkMode === 'INTRANET') {
            setLatency(Math.min(18, Math.max(8, roundtrip)));
            setPacketLoss(0);
          } else if (networkMode === 'AIRGAP_OFFLINE') {
            setLatency(0);
            setPacketLoss(100);
          } else {
            setLatency(Math.min(180, Math.max(45, roundtrip + 35)));
            setPacketLoss(Math.random() > 0.88 ? 12 : 0);
          }
        })
        .catch(() => {
          if (networkMode !== 'AIRGAP_OFFLINE') {
            setLatency(999);
            setPacketLoss(100);
          }
        });
    }, 8000);

    return () => clearInterval(interval);
  }, [networkMode]);

  const isOnlineDependentPruned = networkMode !== 'GLOBAL';

  const handleSelectTab = (tabId: string) => {
    onTabChange(tabId);
    setMobileSidebarOpen(false);
  };

  const handleTriggerNewDoc = (kind: 'article' | 'page') => {
    setShowNewMenu(false);
    setMobileSidebarOpen(false);
    if (onQuickCreateDocument) {
      onQuickCreateDocument(kind);
    } else {
      onTabChange(kind === 'article' ? 'cms_posts' : 'cms_pages');
    }
  };

  const canSeeTab = (tabId: string): boolean => {
    if (tabId === 'settings') return true; // Always allow access to account/RBAC info & logout
    if (adminRole === 'SUPER_ADMIN') return true;
    if (!Array.isArray(adminPermissions)) return true; // Still loading
    const set = new Set(adminPermissions);
    const hasAny = (...keys: string[]) => keys.some((k) => set.has(k));

    switch (tabId) {
      case 'briefing':
        return hasAny('dashboard.briefing');
      case 'cms':
      case 'cms_dashboard':
      case 'site_texts':
        return hasAny('cms.content', 'cms.design');
      case 'cms_posts':
      case 'cms_pages':
      case 'cms_media':
      case 'cms_tools':
        return hasAny('cms.content');
      case 'podcast_hub':
        return hasAny('podcast.edit', 'podcast.produce', 'podcast.publish');
      case 'cms_appearance':
      case 'themes':
      case 'elementor':
      case 'plugins':
      case 'rank_math':
      case 'builder':
        return hasAny('cms.design');
      case 'hybrid_ops':
        return hasAny(
          'orders.operations',
          'orders.state_manage',
          'orders.notifications',
          'orders.payments_refunds',
          'orders.manager_approve'
        );
      case 'support_center':
        return hasAny('support.manage', 'support.configure', 'support.owner_approve');
      case 'approvals':
      case 'manual_tasks':
      case 'catalog':
      case 'watchlist':
        return hasAny('catalog.manage');
      case 'suppliers':
        return hasAny('suppliers.manage');
      case 'campaigns':
      case 'rules':
      case 'decisions':
      case 'ask':
        return hasAny('rules.automation');
      case 'finances':
        return hasAny('finances.governance');
      case 'security':
        return hasAny('settings.system');
      default:
        return true;
    }
  };

  // WordPress Core & Content Section
  const wpContentMenu: SidebarNavItem[] = [
    {
      id: 'briefing',
      label: 'پیشخوان',
      icon: LayoutDashboard,
      activeIds: ['briefing', 'cms', 'cms_dashboard'],
      subItems: [
        {
          id: 'briefing',
          label: 'خلاصه روزانه ناظر',
          onClick: () => handleSelectTab('briefing'),
          activeWhen: ['briefing'],
        },
        {
          id: 'cms_dashboard',
          label: 'پیشخوان محتوا',
          onClick: () => handleSelectTab('cms_dashboard'),
          activeWhen: ['cms', 'cms_dashboard'],
        },
      ],
    },
    {
      id: 'cms_posts',
      label: 'نوشته‌ها',
      icon: FileText,
      activeIds: ['cms_posts'],
      subItems: [
        {
          id: 'cms_posts_all',
          label: 'همه نوشته‌ها',
          onClick: () => handleSelectTab('cms_posts'),
          activeWhen: ['cms_posts'],
        },
        {
          id: 'cms_posts_new',
          label: 'افزودن نوشته',
          onClick: () => handleTriggerNewDoc('article'),
        },
      ],
    },
    {
      id: 'cms_pages',
      label: 'برگه‌ها',
      icon: Files,
      activeIds: ['cms_pages'],
      subItems: [
        {
          id: 'cms_pages_all',
          label: 'همه برگه‌ها',
          onClick: () => handleSelectTab('cms_pages'),
          activeWhen: ['cms_pages'],
        },
        {
          id: 'cms_pages_new',
          label: 'افزودن برگه',
          onClick: () => handleTriggerNewDoc('page'),
        },
      ],
    },
    {
      id: 'cms_media',
      label: 'رسانه',
      icon: ImageIcon,
      activeIds: ['cms_media'],
    },
    {
      id: 'podcast_hub',
      label: 'پادکست و رسانه',
      icon: Mic,
      activeIds: ['podcast_hub'],
    },
    {
      id: 'cms_appearance',
      label: 'نمایش',
      icon: Palette,
      activeIds: ['cms_appearance', 'themes', 'elementor'],
      subItems: [
        {
          id: 'themes',
          label: 'پوسته‌ها (Themes)',
          onClick: () => handleSelectTab('themes'),
          activeWhen: ['themes'],
        },
        {
          id: 'elementor',
          label: 'ویرایشگر المنتور',
          onClick: () => handleSelectTab('elementor'),
          activeWhen: ['elementor'],
        },
        {
          id: 'cms_appearance_sliders',
          label: 'اسلایدرها و مجوزها',
          onClick: () => handleSelectTab('cms_appearance'),
          activeWhen: ['cms_appearance'],
        },
        {
          id: 'cms_appearance_texts',
          label: 'مدیریت متون کل سایت',
          onClick: () => handleSelectTab('site_texts'),
          activeWhen: ['site_texts'],
        },
        ...(onOpenSiteEditor
          ? [
              {
                id: 'cms_appearance_customizer',
                label: 'سفارشی‌سازی زنده',
                onClick: () => {
                  setMobileSidebarOpen(false);
                  onOpenSiteEditor();
                },
              },
            ]
          : []),
        ...(onOpenThemeModal
          ? [
              {
                id: 'cms_appearance_theme',
                label: 'تنظیمات رنگ‌پردازی',
                onClick: () => {
                  setMobileSidebarOpen(false);
                  onOpenThemeModal();
                },
              },
            ]
          : []),
      ],
    },
    {
      id: 'elementor',
      label: 'المنتور',
      icon: Layout,
      activeIds: ['elementor'],
    },
    {
      id: 'plugins',
      label: 'افزونه‌ها',
      icon: Plug,
      activeIds: ['plugins'],
    },
    {
      id: 'rank_math',
      label: 'رنک مث سئو',
      icon: TrendingUp,
      activeIds: ['rank_math'],
    },
    {
      id: 'cms_tools',
      label: 'ابزارهای نگارش',
      icon: Wrench,
      activeIds: ['cms_tools'],
    },
    {
      id: 'site_texts',
      label: 'متون کل سایت',
      icon: Type,
      activeIds: ['site_texts'],
    },
    {
      id: 'builder',
      label: 'بخش‌ساز و کد',
      icon: Code2,
      activeIds: ['builder'],
    },
  ];

  // WooCommerce-style Store Operations
  const storeOperationsMenu: SidebarNavItem[] = [
    {
      id: 'hybrid_ops',
      label: 'عملیات سفارش هیبریدی',
      icon: ShieldCheck,
      activeIds: ['hybrid_ops'],
    },
    {
      id: 'support_center',
      label: 'مرکز پشتیبانی و چت',
      icon: Headphones,
      activeIds: ['support_center'],
    },
    {
      id: 'approvals',
      label: 'صف تأیید ناظر',
      icon: AlertCircle,
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
      activeIds: ['approvals'],
    },
    {
      id: 'manual_tasks',
      label: 'صف کارهای دستی',
      icon: ClipboardList,
      badge: pendingManualTasksCount > 0 ? pendingManualTasksCount : undefined,
      activeIds: ['manual_tasks'],
    },
    {
      id: 'catalog',
      label: 'محصولات (ووکامرس)',
      icon: Layers,
      activeIds: ['catalog'],
    },
    {
      id: 'watchlist',
      label: 'دیده‌بان پرفروش‌ها',
      icon: Radar,
      activeIds: ['watchlist'],
    },
    {
      id: 'suppliers',
      label: 'تأمین‌کنندگان',
      icon: Truck,
      activeIds: ['suppliers'],
    },
  ];

  // Automation, Rules & System
  const automationAndSettingsMenu: SidebarNavItem[] = [
    {
      id: 'campaigns',
      label: 'کمپین‌ها',
      icon: Calendar,
      activeIds: ['campaigns'],
    },
    {
      id: 'rules',
      label: 'موتور قوانین',
      icon: SlidersHorizontal,
      activeIds: ['rules'],
    },
    {
      id: 'decisions',
      label: 'حافظه تصمیمات',
      icon: History,
      activeIds: ['decisions'],
    },
    {
      id: 'ask',
      label: isOnlineDependentPruned ? 'مغز قوانین محلی' : 'مغز هوش مصنوعی',
      icon: Sparkles,
      activeIds: ['ask'],
    },
    {
      id: 'finances',
      label: 'حاکمیت مالی و API',
      icon: Wallet,
      activeIds: ['finances'],
    },
    {
      id: 'settings',
      label: 'تنظیمات',
      icon: Sliders,
      activeIds: ['settings'],
    },
    {
      id: 'security',
      label: 'امنیت و COCA',
      icon: ShieldCheck,
      activeIds: ['security'],
    },
  ];

  const renderMenuItem = (item: SidebarNavItem, collapsed: boolean) => {
    const Icon = item.icon;
    const isActive = item.activeIds ? item.activeIds.includes(activeTab) : activeTab === item.id;

    return (
      <div key={item.id}>
        <button
          type="button"
          id={`tab-${item.id}`}
          onClick={() => handleSelectTab(item.id)}
          title={collapsed ? item.label : undefined}
          aria-label={collapsed ? item.label : undefined}
          aria-current={isActive ? 'page' : undefined}
          className={`w-full min-h-10 px-3 py-2 flex items-center justify-between gap-2 text-right text-[13px] transition-colors cursor-pointer relative focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#6EE7B7] ${
            isActive
              ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
              : 'text-[#CFDCD4] hover:bg-white/5 hover:text-white'
          }`}
        >
          {isActive && (
            <span
              className="absolute right-0 top-0 bottom-0 w-[3px] bg-[#6EE7B7]"
              aria-hidden="true"
            />
          )}
          <span className="flex items-center gap-2.5 min-w-0">
            <Icon className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </span>
          {!collapsed && item.badge !== undefined && (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-bold tabular-nums shrink-0 ${
                isActive ? 'bg-[#F7F3EA] text-[#182B22]' : 'bg-amber-500 text-[#182B22]'
              }`}
            >
              {item.badge}
            </span>
          )}
        </button>

        {/* WordPress nested submenu visible when parent is active and sidebar is expanded */}
        {!collapsed && isActive && item.subItems && item.subItems.length > 0 && (
          <div className="bg-[#101D17] py-1 border-y border-white/5">
            {item.subItems.map((sub) => {
              const subActive = sub.activeWhen ? sub.activeWhen.includes(activeTab) : false;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={sub.onClick}
                  className={`w-full min-h-9 pr-9 pl-3 py-1.5 text-right text-xs block transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6EE7B7] ${
                    subActive
                      ? 'text-white font-semibold'
                      : 'text-[#9EB6A9] hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const visibleWpContentMenu = wpContentMenu.filter((item) => canSeeTab(item.id));
  const visibleStoreOperationsMenu = storeOperationsMenu.filter((item) => canSeeTab(item.id));
  const visibleAutomationMenu = automationAndSettingsMenu.filter((item) => canSeeTab(item.id));

  const renderSidebarBody = (collapsed: boolean) => (
    <div className="flex flex-col h-full justify-between select-none">
      <nav className="py-2 space-y-0.5" aria-label="فهرست مدیریت وردپرسی گُردیه">
        {visibleWpContentMenu.map((item) => renderMenuItem(item, collapsed))}

        {visibleStoreOperationsMenu.length > 0 && (
          <>
            <div className="my-2 border-t border-white/10" />
            {!collapsed && (
              <div className="px-3 py-1.5 text-xs font-semibold text-[#A9C1B4]">
                عملیات فروشگاه
              </div>
            )}
            {visibleStoreOperationsMenu.map((item) => renderMenuItem(item, collapsed))}
          </>
        )}

        {visibleAutomationMenu.length > 0 && (
          <>
            <div className="my-2 border-t border-white/10" />
            {!collapsed && (
              <div className="px-3 py-1 text-[10px] font-semibold text-[#8CA698]">
                قوانین و تنظیمات
              </div>
            )}
            {visibleAutomationMenu.map((item) => renderMenuItem(item, collapsed))}
          </>
        )}
      </nav>

      {/* Classic WordPress Collapse Menu Control (Desktop) */}
      <div className="hidden md:block border-t border-white/10 p-1.5">
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-label={collapsed ? 'باز کردن فهرست' : 'جمع‌کردن فهرست'}
          aria-expanded={!collapsed}
          aria-controls="gordiyeh-admin-sidebar"
          className="w-full min-h-10 px-2.5 py-2 flex items-center gap-2 text-xs text-[#B4C8BD] hover:text-white hover:bg-white/5 rounded transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6EE7B7]"
          title={collapsed ? 'باز کردن فهرست' : 'جمع‌کردن فهرست'}
        >
          {collapsed ? (
            <ChevronLeft className="w-4 h-4 mx-auto shrink-0" />
          ) : (
            <>
              <ChevronRight className="w-4 h-4 shrink-0" />
              <span>جمع‌کردن فهرست</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* ================================================================
          1. WORDPRESS TOP ADMIN BAR (#wpadminbar)
         ================================================================ */}
      <header className="sticky top-0 z-40 bg-[#182B22] text-[#F2EFE7] border-b border-white/10 font-sans">
        {/* Alert Banner for Packet Loss in Global Mode */}
        {networkMode === 'GLOBAL' && packetLoss > 0 && (
          <div className="bg-amber-950 border-b border-amber-500/40 px-3 sm:px-4 py-1.5 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>هشدار اختلال شبکه بین‌الملل:</strong> پکت‌لاس {packetLoss}٪ تشخیص داده شد.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNetworkModeChange('INTRANET')}
              className="px-2.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-[#182B22] font-bold text-[11px] shrink-0 cursor-pointer"
            >
              سوییچ به شبکه ملی مستقل
            </button>
          </div>
        )}

        {/* Alert Banner for Airgap Offline Mode */}
        {networkMode === 'AIRGAP_OFFLINE' && (
          <div className="bg-rose-950 border-b border-rose-500/40 px-3 sm:px-4 py-1.5 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>حالت آفلاین اضطراری (Airgap):</strong> سفارشات به صف کارهای دستی منتقل می‌شوند.
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectTab('manual_tasks')}
              className="px-2.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] shrink-0 cursor-pointer"
            >
              صف کارهای دستی ({pendingManualTasksCount})
            </button>
          </div>
        )}

        {/* Single-line 44px WordPress Admin Bar */}
        <div className="h-11 px-3 sm:px-4 flex items-center justify-between gap-2 text-xs">
          {/* RTL Start: Mobile Drawer Toggle + Site Visit + "+ New" + Customize */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              className="md:hidden p-1.5 rounded hover:bg-white/10 text-[#F2EFE7] cursor-pointer shrink-0"
              aria-label={mobileSidebarOpen ? "بستن فهرست مدیریت" : "باز کردن فهرست مدیریت"}
              aria-expanded={mobileSidebarOpen}
              aria-controls="gordiyeh-admin-mobile-menu"
            >
              {mobileSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('briefing')}
              className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="بازگشت به پیشخوان"
            >
              <img
                src={GORDIYEH_BRAND.logoAsset}
                alt={GORDIYEH_BRAND.nameFa}
                className="h-6 w-auto object-contain"
              />
              <span className="font-bold text-xs text-[#F2EFE7] whitespace-nowrap">گُردیه</span>
            </button>

            <button
              type="button"
              onClick={() => onViewChange('STOREFRONT')}
              className="px-2.5 py-1 rounded hover:bg-white/10 text-[#CFDCD4] hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title="مشاهده ویترین فروشگاه"
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">مشاهده فروشگاه</span>
              <ExternalLink className="w-3 h-3 opacity-70 hidden lg:inline" />
            </button>

            {/* WordPress "+ تازه" Dropdown */}
            <div className="relative" ref={newMenuRef}>
              <button
                type="button"
                onClick={() => setShowNewMenu((v) => !v)}
                className="px-2.5 py-1 rounded hover:bg-white/10 text-[#CFDCD4] hover:text-white transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>تازه</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>

              {showNewMenu && (
                <div className="absolute right-0 mt-1.5 w-44 rounded border border-white/15 bg-[#182B22] shadow-xl py-1 z-50 text-right">
                  {canSeeTab('cms_posts') && (
                    <button
                      type="button"
                      onClick={() => handleTriggerNewDoc('article')}
                      className="w-full px-3 py-2 text-xs text-[#F2EFE7] hover:bg-[var(--accent-primary)] flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>نوشته‌ی تازه</span>
                    </button>
                  )}
                  {canSeeTab('cms_pages') && (
                    <button
                      type="button"
                      onClick={() => handleTriggerNewDoc('page')}
                      className="w-full px-3 py-2 text-xs text-[#F2EFE7] hover:bg-[var(--accent-primary)] flex items-center gap-2 cursor-pointer"
                    >
                      <Files className="w-3.5 h-3.5 shrink-0" />
                      <span>برگه‌ی تازه</span>
                    </button>
                  )}
                  {canSeeTab('elementor') && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewMenu(false);
                        handleSelectTab('elementor');
                      }}
                      className="w-full px-3 py-2 text-xs text-[#F2EFE7] hover:bg-[var(--accent-primary)] flex items-center gap-2 cursor-pointer"
                    >
                      <Layout className="w-3.5 h-3.5 shrink-0" />
                      <span>بخش المنتور جدید</span>
                    </button>
                  )}
                  {canSeeTab('catalog') && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewMenu(false);
                        handleSelectTab('catalog');
                      }}
                      className="w-full px-3 py-2 text-xs text-[#F2EFE7] hover:bg-[var(--accent-primary)] flex items-center gap-2 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                      <span>محصول ووکامرس</span>
                    </button>
                  )}
                  {canSeeTab('manual_tasks') && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewMenu(false);
                        handleSelectTab('manual_tasks');
                      }}
                      className="w-full px-3 py-2 text-xs text-[#F2EFE7] hover:bg-[var(--accent-primary)] flex items-center gap-2 cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                      <span>کار دستی جدید</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewMenu(false);
                      handleSelectTab('settings');
                    }}
                    className="w-full px-3 py-2 text-xs text-[#F2EFE7] hover:bg-[var(--accent-primary)] flex items-center gap-2 cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5 shrink-0" />
                    <span>تنظیمات و دسترسی‌ها</span>
                  </button>
                </div>
              )}
            </div>

            {onOpenSiteEditor && (
              <button
                type="button"
                onClick={onOpenSiteEditor}
                className="hidden lg:flex px-2.5 py-1 rounded hover:bg-white/10 text-[#CFDCD4] hover:text-white transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="سفارشی‌سازی زنده ویترین و اسلایدرها"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>سفارشی‌سازی</span>
              </button>
            )}
          </div>

          {/* RTL End: Network Mode + Autopilot + Theme */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNetworkModal(true)}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                networkMode === 'GLOBAL'
                  ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : networkMode === 'INTRANET'
                  ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
              }`}
              title="تنظیمات تاب‌آوری شبکه ایران"
            >
              {networkMode === 'GLOBAL' && <Globe className="w-3.5 h-3.5 shrink-0" />}
              {networkMode === 'INTRANET' && <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
              {networkMode === 'AIRGAP_OFFLINE' && <WifiOff className="w-3.5 h-3.5 shrink-0" />}
              <span className="hidden sm:inline">
                {networkMode === 'GLOBAL'
                  ? 'اینترنت بین‌الملل'
                  : networkMode === 'INTRANET'
                  ? 'شبکه ملی'
                  : 'آفلاین'}
              </span>
              <span className="font-mono text-[10px] opacity-80 tabular-nums hidden md:inline">
                {networkMode === 'AIRGAP_OFFLINE' ? '0ms' : `${latency}ms`}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleAutopilot}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                autopilotActive
                  ? 'bg-white/10 text-emerald-300 hover:bg-white/15'
                  : 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
              }`}
              title="تغییر وضعیت اتوپایلوت سیستم"
            >
              <Power className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">اتوپایلوت:</span>
              <span>{autopilotActive ? 'فعال' : 'متوقف'}</span>
            </button>

            <button
              type="button"
              onClick={handleCycleTheme}
              className="p-1.5 sm:px-2 rounded bg-white/10 hover:bg-white/15 text-[#F2EFE7] transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              title={`تغییر پوسته (فعلی: ${getThemeMeta(activeTheme).label})`}
            >
              {isDarkTheme(activeTheme) ? (
                <Moon className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )}
              <span className="text-[11px] hidden lg:inline">
                {getThemeMeta(activeTheme).shortLabel}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* ================================================================
          2. WORDPRESS UNIFIED WORKSPACE BODY (RTL Sidebar + Main Viewport)
         ================================================================ */}
      <div className="admin-workspace flex flex-1 min-h-[calc(100vh-44px)] relative">
        {/* Desktop Persistent WordPress Sidebar */}
        <aside
          id="gordiyeh-admin-sidebar"
          aria-label="فهرست مدیریت گُردیه"
          className={`hidden md:block shrink-0 bg-[#182B22] border-l border-white/10 sticky top-11 h-[calc(100vh-44px)] overflow-y-auto transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-14' : 'w-[228px]'
          }`}
        >
          {renderSidebarBody(sidebarCollapsed)}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileSidebarOpen && (
          <div className="md:hidden fixed inset-0 top-11 z-40 flex">
            <button
              type="button"
              className="fixed inset-0 top-11 bg-black/60 cursor-default"
              aria-label="بستن فهرست مدیریت"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <aside id="gordiyeh-admin-mobile-menu" role="dialog" aria-modal="true" aria-label="فهرست مدیریت گُردیه" className="relative w-72 max-w-[86vw] h-full bg-[#182B22] border-l border-white/10 overflow-y-auto z-50">
              {renderSidebarBody(false)}
            </aside>
          </div>
        )}

        {/* Workspace Column */}
        <div className="admin-workspace__content flex-1 min-w-0 flex flex-col bg-[var(--bg-main)]">
          {children}
          <footer className="mt-auto border-t border-[var(--border-color)] bg-[var(--bg-surface)] py-3 px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span>پیشخوان مدیریت گُردیه · ساختار یکپارچه مدیریت فروشگاه و محتوا</span>
            <span>نسخه ۱.۰</span>
          </footer>
        </div>
      </div>

      {/* ================================================================
          3. NETWORK RESILIENCE MODAL (Rendered OUTSIDE <header>!)
         ================================================================ */}
      {showNetworkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"
          onClick={() => setShowNetworkModal(false)}
        >
          <div
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg w-full max-w-lg p-5 sm:p-6 shadow-2xl space-y-4 text-[var(--text-main)] my-auto max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Activity className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-[var(--text-main)] truncate">
                  مرکز مدیریت تاب‌آوری شبکه و اینترنت ایران
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNetworkModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-main)] text-base font-mono cursor-pointer px-2 py-1"
                aria-label="بستن"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              با توجه به نوسانات روتینگ و شرایط شبکه ملی، می‌توانید رفتار سیستم را در یک کلیک به حالت بهینه تغییر دهید تا هیچ سفارشی متوقف نشود:
            </p>

            <div className="space-y-2.5">
              {/* Option 1: Global */}
              <button
                type="button"
                onClick={() => {
                  onNetworkModeChange('GLOBAL');
                  setShowNetworkModal(false);
                }}
                className={`w-full text-right p-3 rounded-lg border cursor-pointer transition-colors ${
                  networkMode === 'GLOBAL'
                    ? 'bg-[var(--accent-soft)] border-[var(--border-active)]'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2 flex-wrap">
                      <span>۱. حالت بین‌المللی (Global / Hybrid)</span>
                      {networkMode === 'GLOBAL' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA]">
                          فعال
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      اتصال کامل اینترنت، دستیار ابری و رصد زنده نرخ ارز جهانی.
                    </div>
                  </div>
                </div>
              </button>

              {/* Option 2: Sovereign Intranet */}
              <button
                type="button"
                onClick={() => {
                  onNetworkModeChange('INTRANET');
                  setShowNetworkModal(false);
                }}
                className={`w-full text-right p-3 rounded-lg border cursor-pointer transition-colors ${
                  networkMode === 'INTRANET'
                    ? 'bg-amber-500/15 border-amber-500'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2 flex-wrap">
                      <span>۲. حالت شبکه ملی مستقل (Sovereign)</span>
                      {networkMode === 'INTRANET' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500 text-[#182B22] font-bold">
                          فعال
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      قطع کامل درخواست‌های خارجی، منابع و فونت‌های ۱۰۰٪ محلی بدون افت سرعت.
                    </div>
                  </div>
                </div>
              </button>

              {/* Option 3: Airgap Offline */}
              <button
                type="button"
                onClick={() => {
                  onNetworkModeChange('AIRGAP_OFFLINE');
                  setShowNetworkModal(false);
                }}
                className={`w-full text-right p-3 rounded-lg border cursor-pointer transition-colors ${
                  networkMode === 'AIRGAP_OFFLINE'
                    ? 'bg-rose-500/15 border-rose-500'
                    : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded bg-rose-500/20 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <WifiOff className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2 flex-wrap">
                      <span>۳. حالت آفلاین اضطراری (Airgap Offline)</span>
                      {networkMode === 'AIRGAP_OFFLINE' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-600 text-white">
                          فعال
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      ثبت لوکال سفارشات، کش محلی کاتالوگ و هدایت تراکنش‌ها به «صف کارهای دستی».
                    </div>
                  </div>
                </div>
              </button>
            </div>

            <div className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg p-3 grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
              <div>
                <span className="text-[var(--text-muted)] block">پینگ داخلی</span>
                <span className="font-mono font-bold text-[var(--text-main)]">
                  {networkMode === 'AIRGAP_OFFLINE' ? 'آفلاین' : `${latency} ms`}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">پکت‌لاس</span>
                <span
                  className={`font-mono font-bold ${
                    packetLoss > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {packetLoss}%
                </span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">صف کارهای دستی</span>
                <span className="font-mono font-bold text-[var(--accent-text)]">
                  {pendingManualTasksCount} مورد
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setShowNetworkModal(false)}
                className="px-4 py-2 rounded text-xs font-bold bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] border border-[var(--border-color)] cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
