import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  CanonicalProduct, 
  Supplier, 
  BusinessRule, 
  AutomationMatrix, 
  ApprovalItem, 
  DecisionLog, 
  CalendarEvent, 
  StoreFinancialSummary,
  Currency,
  MarketMode,
  AutomationLevel,
  NetworkResilienceMode,
  ManualTask
} from './types';
import { 
  INITIAL_PRODUCTS, 
  INITIAL_SUPPLIERS, 
  INITIAL_RULES, 
  INITIAL_AUTOMATION_MATRIX, 
  INITIAL_APPROVALS, 
  INITIAL_DECISION_LOGS, 
  INITIAL_CALENDAR_EVENTS, 
  INITIAL_FINANCIAL_SUMMARY,
  INITIAL_MANUAL_TASKS
} from './mockData';
import { Navigation } from './components/Navigation';
import { StorefrontView } from './components/StorefrontView';
import { GordiyehLoader } from './components/GordiyehLoader';
import type { ThemeConfig } from './components/VisualThemeModal';
import { SiteConfig, loadSiteConfig, saveSiteConfig, mergeSiteConfig, syncSiteConfigToServer } from './utils/cmsStore';

import { AdminAccessGate } from './components/admin/AdminAccessGate';
import { useAdaptiveExperience } from './hooks/useAdaptiveExperience';
import { AdaptiveDisplayView } from './components/adaptive/AdaptiveDisplayView';
import { KioskSessionGuard } from './components/adaptive/KioskSessionGuard';

const DailyBriefing = React.lazy(() => import('./components/DailyBriefing').then(m => ({ default: m.DailyBriefing })));
const HybridOperationsView = React.lazy(() => import('./components/admin/HybridOperationsView').then(m => ({ default: m.HybridOperationsView })));
const SupportCenterView = React.lazy(() => import('./components/admin/SupportCenterView').then(m => ({ default: m.SupportCenterView })));
const SiteTextsManagerView = React.lazy(() => import('./components/admin/SiteTextsManagerView').then(m => ({ default: m.SiteTextsManagerView })));
const ManualTasksView = React.lazy(() => import('./components/ManualTasksView').then(m => ({ default: m.ManualTasksView })));
const ApprovalQueueView = React.lazy(() => import('./components/ApprovalQueueView').then(m => ({ default: m.ApprovalQueueView })));
const RuleEngineView = React.lazy(() => import('./components/RuleEngineView').then(m => ({ default: m.RuleEngineView })));
const CatalogBrainView = React.lazy(() => import('./components/CatalogBrainView').then(m => ({ default: m.CatalogBrainView })));
const WatchlistHunterView = React.lazy(() => import('./components/admin/WatchlistHunterView').then(m => ({ default: m.WatchlistHunterView })));
const VisualCmsStudio = React.lazy(() => import('./components/admin/VisualCmsStudio').then(m => ({ default: m.VisualCmsStudio })));
const WpThemesPanel = React.lazy(() => import('./components/admin/WpThemesPanel').then(m => ({ default: m.WpThemesPanel })));
const WpElementorStudio = React.lazy(() => import('./components/admin/WpElementorStudio').then(m => ({ default: m.WpElementorStudio })));
const WpPluginsPanel = React.lazy(() => import('./components/admin/WpPluginsPanel').then(m => ({ default: m.WpPluginsPanel })));
const WpRankMathPanel = React.lazy(() => import('./components/admin/WpRankMathPanel').then(m => ({ default: m.WpRankMathPanel })));
const AdminSettingsView = React.lazy(() => import('./components/AdminSettingsView').then(m => ({ default: m.AdminSettingsView })));
const FinancesAndGovernanceView = React.lazy(() => import('./components/FinancesAndGovernanceView').then(m => ({ default: m.FinancesAndGovernanceView })));
const PodcastMediaHubView = React.lazy(() => import('./components/admin/PodcastMediaHubView').then(m => ({ default: m.PodcastMediaHubView })));
const SuppliersView = React.lazy(() => import('./components/SuppliersView').then(m => ({ default: m.SuppliersView })));
const CampaignSimulatorView = React.lazy(() => import('./components/CampaignSimulatorView').then(m => ({ default: m.CampaignSimulatorView })));
const DecisionLogView = React.lazy(() => import('./components/DecisionLogView').then(m => ({ default: m.DecisionLogView })));
const AskCommerceView = React.lazy(() => import('./components/AskCommerceView').then(m => ({ default: m.AskCommerceView })));
const SecurityAndCocaView = React.lazy(() => import('./components/SecurityAndCocaView').then(m => ({ default: m.SecurityAndCocaView })));
const WpSectionCodeStudio = React.lazy(() => import('./components/admin/WpSectionCodeStudio').then(m => ({ default: m.WpSectionCodeStudio })));
const VisualThemeModal = React.lazy(() => import('./components/VisualThemeModal').then(m => ({ default: m.VisualThemeModal })));
const SiteVisualEditor = React.lazy(() => import('./components/storefront/SiteVisualEditor').then(m => ({ default: m.SiteVisualEditor })));
const ExplainabilityModal = React.lazy(() => import('./components/ExplainabilityModal').then(m => ({ default: m.ExplainabilityModal })));

const ADMIN_TAB_TITLES: Record<string, string> = {
  briefing: 'گزارش روزانه',
  hybrid_ops: 'عملیات سفارش، پرداخت و ارسال',
  support_center: 'مرکز پشتیبانی',
  manual_tasks: 'وظایف دستی',
  approvals: 'صف تأییدها',
  rules: 'قوانین کسب‌وکار',
  catalog: 'کاتالوگ محصولات',
  watchlist: 'دیده‌بان بازار',
  cms_dashboard: 'پیشخوان محتوا',
  cms_posts: 'نوشته‌ها',
  cms_pages: 'برگه‌ها',
  cms_media: 'رسانه‌ها',
  cms_appearance: 'نمای ظاهری سایت',
  cms_tools: 'ابزارهای محتوا',
  themes: 'پوسته‌ها',
  elementor: 'سازنده صفحه',
  plugins: 'افزونه‌ها',
  rank_math: 'تنظیمات سئو',
  builder: 'سازنده بخش‌ها',
  finances: 'حاکمیت مالی',
  suppliers: 'تأمین‌کنندگان',
  campaigns: 'کمپین‌ها',
  decisions: 'تصمیم‌ها',
  ask: 'دستیار بازرگانی',
  security: 'امنیت و دسترسی',
  settings: 'تنظیمات مدیریت',
  site_texts: 'متون سایت',
  podcast_hub: 'استودیوی پادکست',
};

export default function App() {
  // Observe the real browser environment once for both storefront and admin.
  const { purpose: adaptivePurpose, config: adaptiveConfig } = useAdaptiveExperience();
  // Read initial view & active tab from URL or LocalStorage
  // Read initial view & active tab from URL pathname or params
  const getInitialNavigation = () => {
    let initialView: 'STOREFRONT' | 'SUPERVISOR' = 'STOREFRONT';
    let initialTab = 'briefing';

    if (typeof window !== 'undefined') {
      const pathname = window.location.pathname;
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');

      // Admin / Supervisor is ONLY accessible via /admin path
      if (pathname.startsWith('/admin')) {
        initialView = 'SUPERVISOR';
      } else {
        initialView = 'STOREFRONT';
      }

      if (tabParam) {
        initialTab = tabParam;
      } else {
        const savedTab = localStorage.getItem('commerce_os_supervisor_tab');
        if (savedTab) initialTab = savedTab;
      }
    }

    return { initialView, initialTab };
  };

  const navInit = getInitialNavigation();

  // Global Commerce View Switcher: Storefront vs Supervisor (Admin)
  const [currentView, setCurrentView] = useState<'STOREFRONT' | 'SUPERVISOR'>(navInit.initialView);

  // Supervisor Tab State & RBAC Session Info
  const [activeTab, setActiveTab] = useState<string>(navInit.initialTab);
  const previousAdminNavigation = useRef({ currentView, activeTab });

  useEffect(() => {
    const previous = previousAdminNavigation.current;
    previousAdminNavigation.current = { currentView, activeTab };

    const tabChangedWithinAdmin =
      previous.currentView === 'SUPERVISOR' &&
      currentView === 'SUPERVISOR' &&
      previous.activeTab !== activeTab;
    if (!tabChangedWithinAdmin) return;

    // Do not steal focus from an open confirmation/dialog surface.
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && activeElement.closest('[role="dialog"], [role="alertdialog"]')) return;

    const main = document.getElementById('admin-main-content');
    if (main instanceof HTMLElement) {
      main.focus({ preventScroll: true });
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      main.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [currentView, activeTab]);

  useEffect(() => {
    const handleLocationChange = () => {
      const url = new URL(window.location.href);
      const isAdminRoute = url.pathname.startsWith('/admin');
      setCurrentView(isAdminRoute ? 'SUPERVISOR' : 'STOREFRONT');
      if (isAdminRoute) {
        const tabFromUrl = url.searchParams.get('tab');
        const tabFromHistoryState = window.history.state?.gordiyehAdminTab;
        setActiveTab(
          tabFromUrl ||
          (typeof tabFromHistoryState === 'string' ? tabFromHistoryState : navInit.initialTab)
        );
      }
    };
    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);
  type AdminAuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated' | 'error';
  const [adminMe, setAdminMe] = useState<{
    actor: { username: string; displayName: string; role: string };
    isSuperAdmin: boolean;
    permissions: string[];
    permissionDetails: Record<string, { level: string; actions: string[] }>;
  } | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus>(
    navInit.initialView === 'SUPERVISOR' ? 'loading' : 'idle'
  );
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);

  const refreshAdminSession = useCallback(async (): Promise<boolean> => {
    setAdminAuthStatus('loading');
    setAdminAuthError(null);
    setAdminMe(null);
    try {
      const response = await fetch('/api/v1/admin/me', {
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (response.status === 401 || response.status === 403) {
        setAdminAuthStatus('unauthenticated');
        return false;
      }
      if (!response.ok) {
        throw new Error(`وضعیت سرور: ${response.status}`);
      }
      const data = await response.json();
      if (!data?.actor || !Array.isArray(data.permissions)) {
        throw new Error('پاسخ هویت مدیریتی ناقص یا نامعتبر است.');
      }
      setAdminMe({
        actor: data.actor,
        isSuperAdmin: Boolean(data.isSuperAdmin || data.actor.role === 'SUPER_ADMIN'),
        permissions: data.permissions,
        permissionDetails: data.permissionDetails && typeof data.permissionDetails === 'object' ? data.permissionDetails : {},
      });
      setAdminAuthStatus('authenticated');
      return true;
    } catch (error) {
      setAdminMe(null);
      setAdminAuthStatus('error');
      setAdminAuthError(
        error instanceof Error
          ? `دریافت هویت مدیر از سرور ناموفق بود: ${error.message}`
          : 'دریافت هویت مدیر از سرور ناموفق بود.'
      );
      return false;
    }
  }, []);

  useEffect(() => {
    if (currentView === 'SUPERVISOR') {
      void refreshAdminSession();
    } else {
      setAdminMe(null);
      setAdminAuthError(null);
      setAdminAuthStatus('idle');
    }
  }, [currentView, refreshAdminSession]);

  const canAccessAdminTab = useCallback(
    (tabId: string): boolean => {
      if (adminAuthStatus !== 'authenticated' || !adminMe) return false;
      if (tabId === 'settings') return true;
      if (adminMe.isSuperAdmin || adminMe.actor?.role === 'SUPER_ADMIN') return true;
      const permissions = new Set(adminMe.permissions);
      const hasAny = (...keys: string[]) => keys.some((key) => permissions.has(key));
      switch (tabId) {
        case 'briefing':
          return hasAny('dashboard.briefing');
        case 'cms':
        case 'cms_dashboard':
          return hasAny('cms.content', 'cms.design');
        case 'site_texts':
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
            'orders.manager_approve',
            'catalog.manage'
          );
        case 'support_center':
          return hasAny('support.manage', 'support.configure', 'support.owner_approve');
        case 'approvals':
          return ['catalog.manage', 'orders.manager_approve'].some((key) => {
            const grant = adminMe.permissionDetails?.[key];
            return Boolean(grant && grant.level !== 'NONE' && Array.isArray(grant.actions) && grant.actions.includes('APPROVE'));
          });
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
          return false;
      }
    },
    [adminAuthStatus, adminMe]
  );

  useEffect(() => {
    if (adminAuthStatus !== 'authenticated' || !adminMe) return;
    if (activeTab === 'briefing' && !canAccessAdminTab('briefing')) {
      const candidateTabs = [
        'support_center',
        'hybrid_ops',
        'cms_posts',
        'cms_pages',
        'podcast_hub',
        'catalog',
        'watchlist',
        'suppliers',
        'rules',
        'finances',
        'themes',
        'settings',
      ];
      const next = candidateTabs.find((t) => canAccessAdminTab(t)) || 'settings';
      setActiveTab(next);
    }
  }, [adminAuthStatus, adminMe, activeTab, canAccessAdminTab]);

  const [cmsCreateTrigger, setCmsCreateTrigger] = useState<{ kind: 'article' | 'page'; seq: number }>({
    kind: 'article',
    seq: 0,
  });
  const [cmsNavResetSeq, setCmsNavResetSeq] = useState<number>(0);

  const handleSupervisorTabChange = (nextTab: string) => {
    const nextUrl = new URL(window.location.href);
    nextUrl.pathname = '/admin';
    nextUrl.searchParams.set('view', 'SUPERVISOR');
    nextUrl.searchParams.set('tab', nextTab);

    const currentUrl = new URL(window.location.href);
    const sameDestination =
      currentUrl.pathname.startsWith('/admin') &&
      currentUrl.searchParams.get('tab') === nextTab;
    if (!sameDestination) {
      window.history.pushState(
        { ...(window.history.state || {}), gordiyehAdminTab: nextTab },
        '',
        nextUrl.toString()
      );
    }

    setCurrentView('SUPERVISOR');
    setActiveTab(nextTab);
    setCmsNavResetSeq((s) => s + 1);
  };

  const handleQuickCreateDocument = (kind: 'article' | 'page') => {
    handleSupervisorTabChange(kind === 'article' ? 'cms_posts' : 'cms_pages');
    setCmsCreateTrigger((prev) => ({ kind, seq: prev.seq + 1 }));
  };

  const getCmsSectionFromTab = (
    tab: string
  ): 'dashboard' | 'posts' | 'pages' | 'media' | 'appearance' | 'tools' | null => {
    if (tab === 'cms' || tab === 'cms_dashboard') return 'dashboard';
    if (tab === 'cms_posts') return 'posts';
    if (tab === 'cms_pages') return 'pages';
    if (tab === 'cms_media') return 'media';
    if (tab === 'cms_appearance') return 'appearance';
    if (tab === 'cms_tools') return 'tools';
    return null;
  };

  const [currency, setCurrency] = useState<Currency>('TOMAN');
  const [marketMode, setMarketMode] = useState<MarketMode>('IRAN');
  // Iran Network Resilience Mode: 'GLOBAL' | 'INTRANET' | 'AIRGAP_OFFLINE'
  const [networkMode, setNetworkMode] = useState<NetworkResilienceMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('commerce_os_network_mode');
      if (saved === 'GLOBAL' || saved === 'INTRANET' || saved === 'AIRGAP_OFFLINE') {
        return saved;
      }
    }
    return 'INTRANET'; // Defaulting to sovereign resilient mode for Iran
  });

  const handleNetworkModeChange = (mode: NetworkResilienceMode) => {
    setNetworkMode(mode);
    try {
      localStorage.setItem('commerce_os_network_mode', mode);
    } catch {}
    if (mode !== 'GLOBAL') {
      setCurrency('TOMAN'); // Sovereign intranet mode enforces Toman strictly
    }
  };

  // Manual Tasks Queue State (Iran Resilience Operations)
  const [manualTasks, setManualTasks] = useState<ManualTask[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('commerce_os_manual_tasks');
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return INITIAL_MANUAL_TASKS;
  });

  const handleCompleteManualTask = (id: string, note?: string) => {
    setManualTasks(prev => {
      const updated = prev.map(t => t.id === id ? { 
        ...t, 
        status: 'COMPLETED' as const, 
        completedAt: 'هم‌اکنون', 
        completionNote: note || 'تکمیل دستی توسط ناظر سیستم' 
      } : t);
      try {
        localStorage.setItem('commerce_os_manual_tasks', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (networkMode !== 'AIRGAP_OFFLINE') {
      fetch(`/api/manual-tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'COMPLETED', note: note || 'تکمیل دستی توسط ناظر سیستم' })
      }).catch(() => {});
    }

    // Log to decision memory
    const task = manualTasks.find(t => t.id === id);
    if (task) {
      const newLog: DecisionLog = {
        id: `log_task_${Date.now()}`,
        timestamp: 'هم‌اکنون',
        eventTrigger: `تکمیل کار دستی: ${task.title}`,
        decisionTaken: 'اقدام تایید و در سیستم اعمال شد.',
        reason: task.description,
        evidence: [
          `دسته‌بندی: ${task.category}`,
          `مشتری / طرف حساب: ${task.customerName || 'نامشخص'} (${task.customerPhone || '-'})`,
          `مبلغ: ${task.amount ? task.amount.toLocaleString() + ' تومان' : 'ندارد'}`,
          `وضعیت شبکه در لحظه: ${networkMode}`
        ],
        ruleMatched: 'Rule: Manual Fallback Operations Audit',
        status: 'APPROVED_BY_OPERATOR',
        outcome: `کار با موفقیت بسته شد. ${note || ''}`,
      };
      setDecisionLogs(prev => [newLog, ...prev]);
    }
  };

  const handleCancelManualTask = (id: string) => {
    setManualTasks(prev => {
      const updated = prev.map(t => t.id === id ? { ...t, status: 'CANCELLED' as const } : t);
      try {
        localStorage.setItem('commerce_os_manual_tasks', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (networkMode !== 'AIRGAP_OFFLINE') {
      fetch(`/api/manual-tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED', note: 'لغو توسط اپراتور' })
      }).catch(() => {});
    }
  };

  const handleAddManualTask = (taskData: Omit<ManualTask, 'id' | 'createdAt' | 'status'>) => {
    const newTask: ManualTask = {
      ...taskData,
      id: `task_${Date.now()}`,
      status: 'PENDING',
      createdAt: 'هم‌اکنون'
    };

    setManualTasks(prev => {
      const updated = [newTask, ...prev];
      try {
        localStorage.setItem('commerce_os_manual_tasks', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (networkMode !== 'AIRGAP_OFFLINE') {
      fetch('/api/manual-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTask)
      }).catch(() => {});
    }
  };

  // Visual Theme & Presentation Personalization
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [isSiteEditorOpen, setIsSiteEditorOpen] = useState(false);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(() => loadSiteConfig());
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('commerce_os_visual_theme_config');
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            ...parsed,
            accent: parsed.accent === 'indigo' ? 'forest' : (parsed.accent || 'forest'),
          };
        }
      } catch {}
    }
    return {
      accent: 'forest',
      density: 'spacious',
      cyberGrid: true,
      warRoomMode: false,
    };
  });

  const handleSaveThemeConfig = (newConfig: ThemeConfig) => {
    setThemeConfig(newConfig);
    try {
      localStorage.setItem('commerce_os_visual_theme_config', JSON.stringify(newConfig));
    } catch {}
  };

  const handleSaveSiteConfig = (newConfig: SiteConfig) => {
    const normalized = mergeSiteConfig(newConfig);
    setSiteConfig(normalized);
    void syncSiteConfigToServer(normalized);
  };

  // Sync currentView and activeTab to URL and LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem('commerce_os_active_view', currentView);
      localStorage.setItem('commerce_os_supervisor_tab', activeTab);
    } catch {
      // ignore
    }

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (currentView === 'SUPERVISOR') {
        url.searchParams.set('view', 'SUPERVISOR');
        url.searchParams.set('tab', activeTab);
      } else {
        url.searchParams.delete('view');
        url.searchParams.delete('tab');
      }
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, [currentView, activeTab]);

  useEffect(() => {
    if (currentView !== 'SUPERVISOR') return;
    const previousTitle = document.title;
    const label = ADMIN_TAB_TITLES[activeTab] || activeTab.replace(/_/g, ' ');
    document.title = `${label} | پنل مدیریت گُردیه`;
    return () => {
      document.title = previousTitle;
    };
  }, [currentView, activeTab]);

  // Entities & Core State - Initialized from mockData as instant cache, then hydrated from SQLite
  const [products, setProducts] = useState<CanonicalProduct[]>(INITIAL_PRODUCTS);
  const [suppliers, setSuppliers] = useState<Supplier[]>(INITIAL_SUPPLIERS);
  const [rules, setRules] = useState<BusinessRule[]>(INITIAL_RULES);
  const [automationMatrix, setAutomationMatrix] = useState<AutomationMatrix>(INITIAL_AUTOMATION_MATRIX);
  const [automationMatrixStatus, setAutomationMatrixStatus] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; message: string }>({ state: 'idle', message: '' });
  const [approvals, setApprovals] = useState<ApprovalItem[]>(INITIAL_APPROVALS);
  const [decisionLogs, setDecisionLogs] = useState<DecisionLog[]>(INITIAL_DECISION_LOGS);
  const [approvalActionFeedback, setApprovalActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>(INITIAL_CALENDAR_EVENTS);
  const [summary, setSummary] = useState<StoreFinancialSummary>(INITIAL_FINANCIAL_SUMMARY);

  const [isInitialBootLoading, setIsInitialBootLoading] = useState<boolean>(true);
  const [isLoaderPreview, setIsLoaderPreview] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('preview_loader') === '1';
  });

  const handleCloseLoaderPreview = useCallback(() => {
    setIsLoaderPreview(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('preview_loader')) {
        url.searchParams.delete('preview_loader');
        const nextHistoryState = currentView === 'SUPERVISOR'
        ? { ...(window.history.state || {}), gordiyehAdminTab: activeTab }
        : window.history.state;
      window.history.replaceState(nextHistoryState, '', url.toString());
      }
    }
  }, []);

  const dismissPreBootLoader = useCallback(() => {
    setIsInitialBootLoading(false);
    if (typeof document !== 'undefined') {
      const bootEl = document.getElementById('gordiyeh-boot-loader');
      if (bootEl) {
        bootEl.classList.add('is-ready');
        window.setTimeout(() => {
          bootEl.remove();
        }, 320);
      }
    }
  }, []);

  // Hydrate persistent state from SQLite backend
  const refreshBootstrapData = useCallback(() => {
    fetch('/api/bootstrap')
      .then(res => res.json())
      .then(res => {
        if (res.success && res.data) {
          const d = res.data;
          if (Array.isArray(d.products) && d.products.length > 0) setProducts(d.products);
          if (Array.isArray(d.suppliers) && d.suppliers.length > 0) setSuppliers(d.suppliers);
          if (Array.isArray(d.rules) && d.rules.length > 0) setRules(d.rules);
          if (d.automationMatrix) setAutomationMatrix(d.automationMatrix);
          if (Array.isArray(d.approvals)) setApprovals(d.approvals);
          if (Array.isArray(d.decisionLogs)) setDecisionLogs(d.decisionLogs);
          const evs = d.calendarEvents || d.events;
          if (Array.isArray(evs) && evs.length > 0) setEvents(evs);
          if (d.financialSummary || d.summary) setSummary(d.financialSummary || d.summary);
          if (d.siteConfig) {
            const mergedCfg = mergeSiteConfig(d.siteConfig);
            setSiteConfig(mergedCfg);
            saveSiteConfig(mergedCfg);
          }
          if (Array.isArray(d.manualTasks) && d.manualTasks.length > 0) {
            setManualTasks(d.manualTasks);
            try {
              localStorage.setItem('commerce_os_manual_tasks', JSON.stringify(d.manualTasks));
            } catch {}
          }
        }
      })
      .catch(err => {
        console.warn('Backend bootstrap offline, using local cache:', err);
      })
      .finally(() => {
        dismissPreBootLoader();
      });
  }, [dismissPreBootLoader]);

  useEffect(() => {
    const capTimer = window.setTimeout(dismissPreBootLoader, 650);
    refreshBootstrapData();
    return () => window.clearTimeout(capTimer);
  }, [refreshBootstrapData, dismissPreBootLoader]);

  // Modal for Explainability
  const [explainingProduct, setExplainingProduct] = useState<CanonicalProduct | null>(null);

  // Order Flow: Connecting Customer Storefront directly to Commerce OS Core!
  const handleOrderCreated = (order: any) => {
    // 1. Live stock deduction from active supplier offers
    setProducts(prevProducts => prevProducts.map(prod => {
      const itemInOrder = order.items?.find((i: any) => i.id === prod.id || i.sku === prod.sku);
      if (itemInOrder) {
        return {
          ...prod,
          supplierOffers: prod.supplierOffers.map(off => {
            if (off.id === prod.selectedOfferId) {
              return { ...off, stock: Math.max(0, off.stock - itemInOrder.quantity) };
            }
            return off;
          }),
        };
      }
      return prod;
    }));

    // 2. Refresh server-authoritative financial metrics (revenue only increments once PAID is confirmed)
    refreshBootstrapData();

    // 3. Rule Engine & Risk Evaluation
    if (order.requireApproval || order.status === 'HIGH_RISK_HOLD') {
      const approvalItem: ApprovalItem = {
        id: `appr_${Date.now()}`,
        priority: 'HIGH',
        productTitle: `سفارش جدید مشتری: ${order.orderNumber} (مبلغ: ${order.totalAmount.toLocaleString()} تومان)`,
        category: 'ORDERS',
        actionType: 'تأیید سفارش مبلغ بالا و اعتبارسنجی ارسال',
        reason: order.approvalReason || `ارزش سفارش (${order.totalAmount.toLocaleString()} تومان) بالاتر از سقف مجاز خودکار ۵M تومان است.`,
        evidence: [
          `مبلغ کل: ${order.totalAmount.toLocaleString()} تومان`,
          `خریدار: ${order.customerName} (${order.city || 'تهران'})`,
          `تعداد اقلام: ${order.items?.length || 1} عدد`,
          `درگاه پرداخت: شاپرک / اینترنتی`,
          `کد رهگیری شتاب: ${order.trackingCode}`,
        ],
        expectedImpact: `در صورت تأیید: ارسال فوری و سود خالص +${((order.contributionProfit || Math.round(order.totalAmount * 0.28))).toLocaleString()} تومان`,
        riskScore: order.riskScore || 72,
        currentValue: 'وضعیت: در صف تایید ناظر (Hold)',
        proposedValue: 'اقدام: تایید نهایی و صدور حواله انبار تأمین‌کننده',
        status: 'PENDING',
        createdAt: 'هم‌اکنون',
        ruleRefId: 'rule_high_val_order',
      };
      setApprovals(prev => [approvalItem, ...prev]);

      // Decision Log
      const newLog: DecisionLog = {
        id: `log_${Date.now()}`,
        timestamp: 'هم‌اکنون',
        eventTrigger: `ثبت سفارش مبلغ بالا: ${order.orderNumber}`,
        decisionTaken: 'توقف در صف تأیید ناظر طبق Rule Engine',
        reason: 'سفارشات بالاتر از ۵ میلیون تومان نیازمند تایید دستی ناظر سیستم هستند.',
        evidence: approvalItem.evidence,
        ruleMatched: 'Rule: High Value Order > 5,000,000 Toman',
        status: 'APPROVED_BY_OPERATOR',
        outcome: 'سفارش در صف تایید قرار گرفت و تا صدور مجوز ارسال نمی‌گردد.',
      };
      setDecisionLogs(prev => [newLog, ...prev]);
    } else {
      // Normal Low-Risk Order: Autopilot Routes automatically
      const newLog: DecisionLog = {
        id: `log_${Date.now()}`,
        timestamp: 'هم‌اکنون',
        eventTrigger: `ثبت سفارش عادی مشتری: ${order.orderNumber}`,
        decisionTaken: 'مسیریابی و ارسال خودکار به انبار تأمین‌کننده (Autopilot)',
        reason: 'مبلغ و پارامترهای ریسک سفارش در محدوده مجاز قوانین کسب‌وکار بود.',
        evidence: [
          `مبلغ سفارش: ${order.totalAmount.toLocaleString()} تومان`,
          `کد رهگیری: ${order.trackingCode}`,
          `تأمین‌کننده منتخب: ${order.routingSupplier || 'انبار مرکزی تهران'}`,
        ],
        ruleMatched: 'Rule: Standard Low-Risk Order Routing',
        status: 'AUTO_APPLIED',
        outcome: 'سفارش تایید شد و بلافاصله حواله انبار صادر شد.',
      };
      setDecisionLogs(prev => [newLog, ...prev]);
    }

    // 4. Automatic Manual Task generation for Card-to-Card or Airgap Offline orders
    if (order.paymentMethod === 'CARD_TO_CARD' || networkMode === 'AIRGAP_OFFLINE') {
      handleAddManualTask({
        title: `تایید فیش کارت‌به‌کارت سفارش #${order.orderNumber} (${(order.totalAmount || 0).toLocaleString()} تومان)`,
        category: 'CARD_TO_CARD',
        priority: 'CRITICAL',
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerPhone: order.customerPhone || order.phone,
        amount: order.totalAmount,
        description: `سفارش در وضعیت ${networkMode === 'AIRGAP_OFFLINE' ? 'آفلاین اضطراری' : 'کارت‌به‌کارت'} ثبت شد و نیازمند تطبیق رسید بانکی و تایید ارسال است.`,
        actionRequired: 'تطبیق شماره پیگیری با همراه بانک و تایید خروج از انبار',
        templateText: `سلام جناب/سرکار ${order.customerName || 'مشتری گرامی'}، واریزی سفارش ${order.orderNumber} در سامانه Commerce OS ثبت شد و پس از بررسی فیش، جهت ارسال تحویل خواهد شد.`,
        metadata: {
          platform: 'BALE',
          trackingCode: order.trackingCode
        }
      });
    }
  };

  const hasGrantAction = (keys: string[], action: 'VIEW' | 'EDIT' | 'APPROVE'): boolean => {
    if (!adminMe) return false;
    if (adminMe.isSuperAdmin || adminMe.actor.role === 'SUPER_ADMIN') return true;
    return keys.some((key) => {
      const grant = adminMe.permissionDetails?.[key];
      return Boolean(grant && grant.level !== 'NONE' && Array.isArray(grant.actions) && grant.actions.includes(action));
    });
  };
  const canApproveApprovals = hasGrantAction(['catalog.manage', 'orders.manager_approve'], 'APPROVE');
  const canEditRules = hasGrantAction(['rules.automation'], 'EDIT');
  const canRememberApprovalRules = canApproveApprovals && canEditRules;

  const reportApprovalError = (message: string) => {
    setApprovalActionFeedback({ ok: false, text: message });
  };

  // Approval actions only update the UI after the protected API confirms persistence.
  const handleApprove = async (id: string): Promise<boolean> => {
    setApprovalActionFeedback(null);
    if (!canApproveApprovals) {
      reportApprovalError('برای تأیید یا رد، مجوز catalog.manage یا orders.manager_approve با سطح APPROVE لازم است.');
      return false;
    }
    const item = approvals.find((approval) => approval.id === id);
    if (!item) return false;
    try {
      const response = await fetch(`/api/approvals/${encodeURIComponent(id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'APPROVED', reason: item.reason }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success !== true || !result?.item) {
        reportApprovalError(result?.error || 'سرور تأیید این اقدام را ثبت نکرد؛ مورد در صف باقی ماند.');
        return false;
      }
      if (result.updatedProduct) {
        setProducts((previous) => previous.map((product) =>
          product.id === result.updatedProduct.id ? result.updatedProduct : product
        ));
      }
      setApprovals((previous) => previous.filter((approval) => approval.id !== id));
      refreshBootstrapData();
      return true;
    } catch {
      reportApprovalError('ارتباط با سرور برای تأیید اقدام برقرار نشد؛ مورد در صف باقی ماند.');
      return false;
    }
  };

  const handleReject = async (id: string): Promise<boolean> => {
    setApprovalActionFeedback(null);
    if (!canApproveApprovals) {
      reportApprovalError('برای تأیید یا رد، مجوز catalog.manage یا orders.manager_approve با سطح APPROVE لازم است.');
      return false;
    }
    const item = approvals.find((approval) => approval.id === id);
    if (!item) return false;
    try {
      const response = await fetch(`/api/approvals/${encodeURIComponent(id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED', reason: 'رد شده توسط ناظر' }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success !== true || !result?.item) {
        reportApprovalError(result?.error || 'سرور رد این اقدام را ثبت نکرد؛ مورد در صف باقی ماند.');
        return false;
      }
      setApprovals((previous) => previous.filter((approval) => approval.id !== id));
      refreshBootstrapData();
      return true;
    } catch {
      reportApprovalError('ارتباط با سرور برای رد اقدام برقرار نشد؛ مورد در صف باقی ماند.');
      return false;
    }
  };

  const handleEditAndApprove = async (
    id: string,
    values: { proposedRetailPrice: number; proposedAdBudgetDaily: number }
  ): Promise<boolean> => {
    setApprovalActionFeedback(null);
    if (!canApproveApprovals) return false;
    const item = approvals.find((approval) => approval.id === id);
    if (!item?.payload || item.payload.kind !== 'PRICE_AND_AD_SURGE') {
      reportApprovalError('ویرایش ساختاریافته فقط برای پیشنهادهای قیمت و بودجه تبلیغاتی پشتیبانی می‌شود.');
      return false;
    }
    if (
      !Number.isFinite(values.proposedRetailPrice) ||
      values.proposedRetailPrice < 10000 ||
      !Number.isFinite(values.proposedAdBudgetDaily) ||
      values.proposedAdBudgetDaily < 0
    ) {
      reportApprovalError('قیمت باید حداقل ۱۰٬۰۰۰ تومان و بودجه تبلیغات باید عددی نامنفی باشد.');
      return false;
    }
    try {
      const response = await fetch(`/api/approvals/${encodeURIComponent(id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'APPROVED',
          reason: 'مقادیر قیمت و بودجه پس از ویرایش ناظر تأیید شد.',
          payloadOverride: {
            proposedRetailPrice: values.proposedRetailPrice,
            proposedAdBudgetDaily: values.proposedAdBudgetDaily,
          },
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success !== true || !result?.item) {
        reportApprovalError(result?.error || 'ویرایش و تأیید در سرور ثبت نشد؛ مورد در صف باقی ماند.');
        return false;
      }
      if (result.updatedProduct) {
        setProducts((previous) => previous.map((product) =>
          product.id === result.updatedProduct.id ? result.updatedProduct : product
        ));
      }
      setApprovals((previous) => previous.filter((approval) => approval.id !== id));
      refreshBootstrapData();
      return true;
    } catch {
      reportApprovalError('ارتباط با سرور برای ویرایش و تأیید اقدام برقرار نشد؛ مورد در صف باقی ماند.');
      return false;
    }
  };

  const handleApproveAndRememberRule = async (
    approvalItem: ApprovalItem,
    newRuleName: string,
    newThreshold: number
  ): Promise<boolean> => {
    setApprovalActionFeedback(null);
    if (!canRememberApprovalRules) {
      reportApprovalError('برای ذخیره سیاست، علاوه بر APPROVE به مجوز rules.automation / EDIT نیز نیاز است.');
      return false;
    }
    if (!newRuleName.trim() || !Number.isFinite(newThreshold) || newThreshold < 0) {
      reportApprovalError('نام و آستانه سیاست معتبر نیست.');
      return false;
    }
    const ruleId = `rule_review_${approvalItem.id}`;
    const newRule: BusinessRule = {
      id: ruleId,
      name: newRuleName.trim(),
      nameFa: newRuleName.trim(),
      category: approvalItem.category === 'AI_STRATEGY' ? 'RISK' : approvalItem.category,
      conditionDescription: `پیش‌نویس غیرفعال برای «${approvalItem.productTitle}». موتور اجرای قوانین به این سیاست متصل نیست؛ این رکورد فعلاً هیچ تغییری در رفتار آینده سیستم ایجاد نمی‌کند.`,
      thresholdValue: newThreshold,
      thresholdUnit: approvalItem.category === 'ORDERS' ? 'تومان' : '%',
      action: 'APPROVAL_QUEUE',
      actionFa: 'پیش‌نویس سیاست ارجاع انسانی (غیرفعال)',
      isEnabled: false,
      isSystemCore: false,
    };
    // Stable ID makes a retry idempotent and avoids duplicate rules.
    const updatedRules = [newRule, ...rules.filter((rule) => rule.id !== ruleId)];
    let persistedRules: BusinessRule[] | null = null;

    try {
      const rulesResponse = await fetch('/api/rules', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: updatedRules }),
      });
      const rulesResult = await rulesResponse.json().catch(() => ({}));
      if (!rulesResponse.ok || rulesResult?.success !== true || !Array.isArray(rulesResult.rules)) {
        reportApprovalError(rulesResult?.error || 'ذخیره سیاست جدید در سرور تأیید نشد؛ مورد اصلی تأیید نشده باقی ماند.');
        return false;
      }
      persistedRules = rulesResult.rules as BusinessRule[];
      setRules(persistedRules);

      const approvalResponse = await fetch(`/api/approvals/${encodeURIComponent(approvalItem.id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'APPROVED',
          reason: `پیش‌نویس غیرفعال سیاست «${newRuleName.trim()}» ذخیره شد؛ تصمیم فعلی نیز برای تأیید ارسال شد.`,
        }),
      });
      const approvalResult = await approvalResponse.json().catch(() => ({}));
      if (!approvalResponse.ok || approvalResult?.success !== true || !approvalResult?.item) {
        // Keep the safe, human-review policy. Never overwrite the full rules
        // collection with a stale snapshot to "roll back" a partial success.
        reportApprovalError('پیش‌نویس غیرفعال سیاست ذخیره شد، اما تعیین تکلیف مورد جاری از سرور تأیید نشد. پیش‌نویس باقی مانده و وضعیت صف تازه‌سازی شد.');
        refreshBootstrapData();
        return false;
      }

      setApprovals((previous) => previous.filter((approval) => approval.id !== approvalItem.id));
      refreshBootstrapData();
      return true;
    } catch {
      if (persistedRules) setRules(persistedRules);
      reportApprovalError('ارتباط با سرور هنگام ذخیره سیاست یا تأیید مورد قطع شد؛ وضعیت نهایی از سرور تازه‌سازی می‌شود.');
      refreshBootstrapData();
      return false;
    }
  };

  // Rule Engine Handlers with SQLite Persistence
  const handleUpdateRuleThreshold = async (ruleId: string, newThreshold: number): Promise<boolean> => {
    if (!canEditRules) return false;
    const targetRule = rules.find((rule) => rule.id === ruleId);
    if (!targetRule || !Number.isFinite(newThreshold)) return false;
    try {
      const response = await fetch(`/api/rules/${encodeURIComponent(ruleId)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ thresholdValue: newThreshold }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success !== true) return false;
      setRules((previous) =>
        previous.map((rule) => rule.id === ruleId ? { ...rule, thresholdValue: newThreshold } : rule)
      );
      const newLog: DecisionLog = {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        eventTrigger: `تغییر آستانه قانون: ${targetRule.nameFa}`,
        decisionTaken: `تغییر آستانه از ${targetRule.thresholdValue} به ${newThreshold}`,
        reason: 'تعدیل پیکربندی عملیاتی توسط ناظر سیستم',
        evidence: ['درخواست مستقیم از پنل قوانین'],
        ruleMatched: targetRule.nameFa,
        status: 'RULE_CREATED',
        outcome: 'مقدار جدید در پیکربندی سرور ذخیره شد؛ اجرای خودکار این قانون در نسخه فعلی متصل نیست.',
      };
      setDecisionLogs((previous) => [newLog, ...previous]);
      return true;
    } catch {
      return false;
    }
  };

  const handleToggleRule = async (ruleId: string): Promise<boolean> => {
    if (!canEditRules) return false;
    const target = rules.find((rule) => rule.id === ruleId);
    if (!target) return false;
    const newStatus = !target.isEnabled;
    try {
      const response = await fetch(`/api/rules/${encodeURIComponent(ruleId)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isEnabled: newStatus }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success !== true) return false;
      setRules((previous) =>
        previous.map((rule) => rule.id === ruleId ? { ...rule, isEnabled: newStatus } : rule)
      );
      return true;
    } catch {
      return false;
    }
  };

  const handleUpdateAutomationMatrix = async (
    module: keyof AutomationMatrix,
    level: AutomationLevel
  ): Promise<boolean> => {
    if (!canEditRules) return false;
    const updated = { ...automationMatrix, [module]: level };
    setAutomationMatrixStatus({ state: 'saving', message: 'در حال ذخیره سیاست در سرور…' });
    try {
      const response = await fetch('/api/automation-matrix', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success !== true) {
        throw new Error(data?.error || 'ذخیره ماتریس سیاست‌ها ناموفق بود.');
      }
      setAutomationMatrix(data.matrix || updated);
      setAutomationMatrixStatus({ state: 'saved', message: 'پیکربندی با موفقیت در سرور ذخیره شد؛ این نسخه موتور اجرایی خودکار متصل ندارد.' });
      return true;
    } catch (error) {
      setAutomationMatrixStatus({
        state: 'error',
        message: error instanceof Error ? error.message : 'ذخیره ماتریس ناموفق بود.',
      });
      return false;
    }
  };

  const handleAddNewRule = async (newRuleData: Omit<BusinessRule, 'id'>): Promise<boolean> => {
    if (!canEditRules) return false;
    const created: BusinessRule = {
      ...newRuleData,
      id: `rule_custom_${Date.now()}`,
    };
    const updated = [created, ...rules];
    try {
      const response = await fetch('/api/rules', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: updated }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success !== true) return false;
      setRules(Array.isArray(data.rules) ? data.rules : updated);
      return true;
    } catch {
      return false;
    }
  };

  // Catalog & Supplier Switching Handlers with SQLite Persistence
  const handleSwitchSupplierOffer = (productId: string, offerId: string) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    const offer = product.supplierOffers.find(o => o.id === offerId);
    if (!offer) return;

    const updatedProduct = {
      ...product,
      selectedOfferId: offerId,
      baseCost: offer.offerPrice,
      dna: {
        ...product.dna,
        supplierReliability: offer.reliabilityScore,
        currentMarginPercent: ((product.retailPrice - offer.offerPrice) / product.retailPrice) * 100,
      },
    };

    setProducts(prev => prev.map(p => p.id === productId ? updatedProduct : p));
    fetch(`/api/products/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedProduct)
    }).catch(() => {});

    const newLog: DecisionLog = {
      id: `log_${Date.now()}`,
      timestamp: 'هم‌اکنون',
      eventTrigger: `سوئیچ آفر تأمین‌کننده برای کالا: ${product.title}`,
      decisionTaken: `تغییر تأمین‌کننده فعال به: ${offer.supplierName}`,
      reason: `بهینه‌سازی زنجیره تأمین و استفاده از موجودی ${offer.stock} عدد با نرخ تعهد ${offer.fulfillmentRate}٪`,
      evidence: [
        `قیمت خرید جدید: ${offer.offerPrice.toLocaleString()} تومان`,
        `موجودی جدید: ${offer.stock} عدد`,
        `زمان دیسپچ: ${offer.dispatchTimeHours} ساعت`,
      ],
      ruleMatched: 'Rule: Supplier Offer Optimization & Zero Stock Fallback',
      status: 'APPROVED_BY_OPERATOR',
      outcome: `تأمین‌کننده با موفقیت سوئیچ شد؛ ریسک ناموجودی برطرف شد.`,
    };

    setDecisionLogs(prev => [newLog, ...prev]);
  };

  const handleToggleKillList = (productId: string) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    const isCurrentlyKill = product.status === 'KILL_LIST';
    const newStatus = isCurrentlyKill ? 'PUBLISHED' : 'KILL_LIST';
    const updatedProduct = { ...product, status: newStatus as any };

    setProducts(prev => prev.map(p => p.id === productId ? updatedProduct : p));
    fetch(`/api/products/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedProduct)
    }).catch(() => {});

    const newLog: DecisionLog = {
      id: `log_${Date.now()}`,
      timestamp: 'هم‌اکنون',
      eventTrigger: `${isCurrentlyKill ? 'خروج از' : 'انتقال به'} لیست سیاه (Kill List): ${product.title}`,
      decisionTaken: isCurrentlyKill ? 'فعال‌سازی و انتشار مجدد کالا در ویترین فروشگاه' : 'توقف آنی فروش و حذف از ویترین',
      reason: isCurrentlyKill ? 'بررسی مجدد و تایید سلامت کالا' : 'پیشگیری از ضرر و خسارت ناشی از مرجوعی یا تامین‌کننده معیوب',
      evidence: product.evidence,
      ruleMatched: 'Rule: Kill List & Quarantine Engine',
      status: 'APPROVED_BY_OPERATOR',
      outcome: isCurrentlyKill ? 'کالا به ویترین بازگشت.' : 'فروش کالا متوقف شد و سفارش جدید ثبت نمی‌شود.',
    };

    setDecisionLogs(prev => [newLog, ...prev]);
  };

  const handleRepriceProduct = (productId: string, newPrice: number) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    const margin = ((newPrice - product.baseCost) / newPrice) * 100;
    const updatedProduct = {
      ...product,
      retailPrice: newPrice,
      dna: { ...product.dna, currentMarginPercent: margin },
    };

    setProducts(prev => prev.map(p => p.id === productId ? updatedProduct : p));
    fetch(`/api/products/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedProduct)
    }).catch(() => {});
  };

  const handleAddProduct = (newProduct: CanonicalProduct) => {
    setProducts(prev => [newProduct, ...prev]);
    fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newProduct),
    }).catch(() => {});
  };

  const handleUpdateProduct = (updatedProduct: CanonicalProduct) => {
    setProducts(prev => prev.map(p => (p.id === updatedProduct.id ? updatedProduct : p)));
    fetch(`/api/products/${updatedProduct.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedProduct),
    }).catch(() => {});
  };

  const handleApproveProductPublication = async (productId: string, reviewNote: string): Promise<boolean> => {
    try {
      const response = await fetch(`/api/v1/admin/products/${encodeURIComponent(productId)}/approve-publication`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmReview: true, reviewNote }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.product) return false;
      setProducts(prev => prev.map(product => product.id === productId ? data.product : product));
      return true;
    } catch {
      return false;
    }
  };

  const handleBulkImportProducts = (importedProducts: CanonicalProduct[]) => {
    if (!Array.isArray(importedProducts) || importedProducts.length === 0) return;
    setProducts(prev => {
      const map = new Map(prev.map(p => [p.id, p]));
      for (const imp of importedProducts) {
        map.set(imp.id, imp);
      }
      return Array.from(map.values());
    });
  };

  // Supplier Status & Creation Handlers
  const handleToggleSupplierStatus = (supplierId: string, newStatus: Supplier['status']) => {
    setSuppliers(prev => prev.map(s => s.id === supplierId ? { ...s, status: newStatus } : s));
    fetch(`/api/admin/suppliers/${supplierId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    }).catch(() => {});
  };

  const handleAddSupplier = async (newSupplier: Supplier) => {
    setSuppliers(prev => [newSupplier, ...prev]);
    await fetch('/api/admin/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSupplier),
    }).catch(() => {});
  };

  const handleAddCampaignEvent = async (newEvent: CalendarEvent) => {
    setEvents(prev => [newEvent, ...prev]);
    await fetch('/api/admin/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newEvent),
    }).catch(() => {});
  };

  // Campaign to Approval Queue
  const handleSendCampaignToApproval = (
    campaignTitle: string,
    discount: number,
    expectedProfit: number
  ) => {
    const newApproval: ApprovalItem = {
      id: `appr_${Date.now()}`,
      priority: discount > 20 ? 'HIGH' : 'MEDIUM',
      productTitle: campaignTitle,
      category: 'CAMPAIGN',
      actionType: `اعمال تخفیف ${discount}٪ کمپین`,
      reason: `کمپین نیازمند تایید ناظر برای خروج احتمالی از سقف تخفیف عادی اتوپایلوت است.`,
      evidence: [
        `درصد تخفیف: ${discount}٪`,
        `سود سهم‌آور پیش‌بینی شده: ${expectedProfit.toLocaleString()} تومان`,
        `ارزیابی در شبیه‌ساز کمپین انجام شده است.`,
      ],
      expectedImpact: `پیش‌بینی سود خالص: ${expectedProfit.toLocaleString()} تومان`,
      riskScore: discount > 20 ? 65 : 35,
      currentValue: 'تخفیف عادی: ۰٪',
      proposedValue: `تخفیف کمپین: ${discount}٪`,
      status: 'PENDING',
      createdAt: 'هم‌اکنون',
      ruleRefId: 'rule_max_auto_discount',
    };

    setApprovals(prev => [newApproval, ...prev]);
    handleSupervisorTabChange('approvals');
  };

  const handleSendActionToApproval = (actionTitle: string, profitImpact: number) => {
    const newApproval: ApprovalItem = {
      id: `appr_ai_${Date.now()}`,
      priority: 'HIGH',
      productTitle: 'پیشنهاد راهبردی مغز هوش مصنوعی',
      category: 'AI_STRATEGY',
      actionType: actionTitle.slice(0, 50),
      reason: `اقدام اصلاحی از سوی هوش مصنوعی برای مدیریت ریسک بازار و حفظ سودآوری.`,
      evidence: [
        `اقدام: ${actionTitle}`,
        `اثر مالی مورد انتظار: ${profitImpact.toLocaleString()} تومان`,
        `تحلیل مدل: Gemini 3.8 Flash + Policy Guardrails`,
      ],
      expectedImpact: `بهینه‌سازی سود سهم‌آور به میزان ${profitImpact.toLocaleString()} تومان`,
      riskScore: 45,
      currentValue: 'وضعیت فعلی',
      proposedValue: actionTitle,
      status: 'PENDING',
      createdAt: 'هم‌اکنون',
      ruleRefId: 'rule_ai_recommendation',
    };

    setApprovals(prev => [newApproval, ...prev]);
    handleSupervisorTabChange('approvals');
  };

  const pendingApprovalsCount = approvals.filter(a => a.status === 'PENDING').length;
  const pendingManualTasksCount = manualTasks.filter(t => t.status === 'PENDING').length;

  return (
    <div className={`min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] gordiyeh-dark-bg flex flex-col font-sans transition-colors ${
      themeConfig.accent === 'emerald' ? 'selection:bg-emerald-600 selection:text-white' :
      themeConfig.accent === 'amber' ? 'selection:bg-amber-600 selection:text-white' :
      themeConfig.accent === 'rose' ? 'selection:bg-rose-600 selection:text-white' :
      'selection:bg-[var(--accent-primary)] selection:text-[#F7F3EA]'
    }`}>
      {/* Pure Smooth Backdrop without dot pattern */}

      {/* War Room Alert Banner */}
      {themeConfig.warRoomMode && (
        <div className="relative z-50 bg-gradient-to-r from-[#1E4635] via-[#2D6A4F] to-amber-700 text-[#F7F3EA] px-4 py-1.5 text-center text-xs font-bold flex items-center justify-center gap-2 shadow-lg">
          <span>حالت اتاق جنگ بازرگانی (War Room Presentation Active) • پایش اضطراری حاشیه سود و سیگنال‌های زنده رقبا</span>
        </div>
      )}

      {/* Supervisor Navigation Header & WordPress Admin Shell vs Full Storefront */}
      {currentView === 'SUPERVISOR' ? (
        adminAuthStatus === 'authenticated' && adminMe ? (
        <Navigation
          currentView={currentView}
          onViewChange={setCurrentView}
          activeTab={activeTab}
          onTabChange={handleSupervisorTabChange}
          pendingApprovalsCount={pendingApprovalsCount}
          pendingManualTasksCount={pendingManualTasksCount}
          networkMode={networkMode}
          onNetworkModeChange={handleNetworkModeChange}
          currency={currency}
          onToggleCurrency={() => setCurrency(prev => prev === 'TOMAN' ? 'USD' : 'TOMAN')}
          marketMode={marketMode}
          onToggleMarketMode={() => setMarketMode(prev => prev === 'IRAN' ? 'GLOBAL' : 'IRAN')}
          onOpenThemeModal={() => setIsThemeModalOpen(true)}
          onOpenSiteEditor={() => {
            setSiteConfig(loadSiteConfig());
            setIsSiteEditorOpen(true);
          }}
          onQuickCreateDocument={handleQuickCreateDocument}
          adminRole={adminMe?.actor?.role || null}
          adminPermissions={adminMe?.permissions || null}
          adminPermissionDetails={adminMe?.permissionDetails || {}}
        >
          <main
            id="admin-main-content"
            tabIndex={-1}
            aria-label="محتوای اصلی پنل مدیریت"
            className="admin-workspace gordiyeh-adaptive-container gordiyeh-adaptive-container--admin flex-1 w-full p-4 sm:p-6"
          >
            {!canAccessAdminTab(activeTab) ? (
              <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-amber-500/35 text-right space-y-3">
                <div className="text-sm font-black text-amber-700 dark:text-amber-300">
                  دسترسی شما به این بخش محدود شده است
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  مطابق تنظیمات سطوح دسترسی (RBAC)، حساب «{adminMe.actor.displayName}» مجوز ورود به این بخش را ندارد. در صورت نیاز از مدیر کل درخواست دسترسی کنید یا به بخش دسترسی‌های خود بروید.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSupervisorTabChange('settings')}
                    className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold cursor-pointer"
                  >
                    مشاهده دسترسی‌های من / تغییر حساب
                  </button>
                </div>
              </div>
            ) : (
            <React.Suspense fallback={<GordiyehLoader variant="inline" label="در حال بارگذاری ماژول مدیریت..." />}>
              {activeTab === 'briefing' && (
                <DailyBriefing
                  summary={summary}
                  pendingApprovals={approvals}
                  onNavigateToTab={handleSupervisorTabChange}
                  onQuickApproveFirst={() => {
                    if (approvals[0]) handleApprove(approvals[0].id);
                  }}
                />
              )}

              {activeTab === 'hybrid_ops' && (
                <HybridOperationsView />
              )}

              {activeTab === 'support_center' && (
                <SupportCenterView />
              )}

              {activeTab === 'manual_tasks' && (
                <ManualTasksView
                  tasks={manualTasks}
                  onCompleteTask={handleCompleteManualTask}
                  onCancelTask={handleCancelManualTask}
                  onAddTask={handleAddManualTask}
                />
              )}

              {activeTab === 'approvals' && (
                <>
                {approvalActionFeedback && <div role={approvalActionFeedback.ok ? 'status' : 'alert'} className={`mb-3 rounded-xl border p-3 text-xs ${approvalActionFeedback.ok ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800' : 'border-rose-500/35 bg-rose-500/10 text-rose-700'}`}>{approvalActionFeedback.text}</div>}
                <ApprovalQueueView
                  approvals={approvals}
                  canApprove={canApproveApprovals}
                  canRememberRules={canRememberApprovalRules}
                  onApprove={handleApprove}
                  onReject={handleReject}
                  onEditAndApprove={handleEditAndApprove}
                  onApproveAndRememberRule={handleApproveAndRememberRule}
                />
                </>
              )}

              {activeTab === 'rules' && (
                <RuleEngineView
                  rules={rules}
                  automationMatrix={automationMatrix}
                  automationMatrixStatus={automationMatrixStatus}
                  canEdit={canEditRules}
                  onUpdateRuleThreshold={handleUpdateRuleThreshold}
                  onToggleRule={handleToggleRule}
                  onUpdateAutomationMatrix={handleUpdateAutomationMatrix}
                  onAddNewRule={handleAddNewRule}
                />
              )}

              {activeTab === 'catalog' && (
                <CatalogBrainView
                  products={products}
                  currency={currency}
                  onExplainProduct={setExplainingProduct}
                  onSwitchSupplierOffer={handleSwitchSupplierOffer}
                  onToggleKillList={handleToggleKillList}
                  onRepriceProduct={handleRepriceProduct}
                  onAddProduct={handleAddProduct}
                  onUpdateProduct={handleUpdateProduct}
                  onApproveProduct={handleApproveProductPublication}
                  onBulkImportProducts={handleBulkImportProducts}
                  onRefreshState={refreshBootstrapData}
                />
              )}

              {activeTab === 'watchlist' && (
                <WatchlistHunterView
                  onCatalogUpdated={refreshBootstrapData}
                  onNavigateTab={handleSupervisorTabChange}
                />
              )}

              {getCmsSectionFromTab(activeTab) && (
                <VisualCmsStudio
                  products={products}
                  onUpdateProduct={handleUpdateProduct}
                  headlessShell
                  activeSection={getCmsSectionFromTab(activeTab) || 'dashboard'}
                  onSectionChange={(sec) => {
                    const map: Record<string, string> = {
                      dashboard: 'cms_dashboard',
                      posts: 'cms_posts',
                      pages: 'cms_pages',
                      media: 'cms_media',
                      appearance: 'cms_appearance',
                      tools: 'cms_tools',
                    };
                    handleSupervisorTabChange(map[sec] || 'cms_dashboard');
                  }}
                  createTrigger={cmsCreateTrigger}
                  navResetSeq={cmsNavResetSeq}
                />
              )}

              {activeTab === 'themes' && (
                <WpThemesPanel
                  onOpenCustomizer={() => {
                    setSiteConfig(loadSiteConfig());
                    setIsSiteEditorOpen(true);
                  }}
                  onOpenElementor={() => handleSupervisorTabChange('elementor')}
                  onOpenThemeModal={() => setIsThemeModalOpen(true)}
                />
              )}

              {activeTab === 'elementor' && (
                <WpElementorStudio onOpenStorefront={() => setCurrentView('STOREFRONT')} />
              )}

              {activeTab === 'plugins' && (
                <WpPluginsPanel onNavigateTab={handleSupervisorTabChange} />
              )}

              {activeTab === 'rank_math' && (
                <WpRankMathPanel products={products} onNavigateTab={handleSupervisorTabChange} />
              )}

              {activeTab === 'settings' && (
                <AdminSettingsView onPreviewLoader={() => setIsLoaderPreview(true)} />
              )}

              {activeTab === 'finances' && (
                <FinancesAndGovernanceView />
              )}

              {activeTab === 'podcast_hub' && (
                <PodcastMediaHubView onNavigateTab={handleSupervisorTabChange} />
              )}

              {activeTab === 'suppliers' && (
                <SuppliersView
                  suppliers={suppliers}
                  onToggleSupplierStatus={handleToggleSupplierStatus}
                  onAddSupplier={handleAddSupplier}
                />
              )}

              {activeTab === 'campaigns' && (
                <CampaignSimulatorView
                  events={events}
                  products={products}
                  currency={currency}
                  onSendCampaignToApproval={handleSendCampaignToApproval}
                  onAddEvent={handleAddCampaignEvent}
                />
              )}

              {activeTab === 'decisions' && (
                <DecisionLogView
                  logs={decisionLogs}
                />
              )}

              {activeTab === 'ask' && (
                <AskCommerceView
                  summary={summary}
                  networkMode={networkMode}
                  onSendActionToApproval={handleSendActionToApproval}
                />
              )}

              {activeTab === 'security' && (
                <SecurityAndCocaView />
              )}

              {activeTab === 'site_texts' && (
                <SiteTextsManagerView
                  onOpenStorefront={() => setCurrentView('STOREFRONT')}
                  onSiteConfigSynced={(cfg) => setSiteConfig(cfg)}
                />
              )}

              {activeTab === 'builder' && (
                <WpSectionCodeStudio />
              )}
            </React.Suspense>
            )}
          </main>
        </Navigation>
        ) : (
          <AdminAccessGate
            status={adminAuthStatus}
            message={adminAuthError}
            onRetry={() => void refreshAdminSession()}
            onAuthenticated={refreshAdminSession}
          />
        )
      ) : (
        adaptivePurpose === 'display' ? (
          <AdaptiveDisplayView config={adaptiveConfig} />
        ) : (
          <KioskSessionGuard enabled={adaptivePurpose === 'kiosk' && adaptiveConfig.kiosk.enabled} config={adaptiveConfig.kiosk}>
            <main className="flex-1 w-full p-0 max-w-full">
              <StorefrontView
            products={products}
            currency={currency}
            onOrderCreated={handleOrderCreated}
            onSwitchToSupervisor={() => {
              setCurrentView('SUPERVISOR');
              handleSupervisorTabChange('approvals');
            }}
            onSwitchSupplierOffer={handleSwitchSupplierOffer}
            networkMode={networkMode}
            onNetworkModeChange={handleNetworkModeChange}
            pendingApprovalsCount={pendingApprovalsCount}
            pendingManualTasksCount={pendingManualTasksCount}
          />
            </main>
          </KioskSessionGuard>
        )
      )}

      {/* Branded Initial Transition Loader (smoothly fades as soon as bootstrap settles, or stays open in preview mode) */}
      {((isInitialBootLoading && currentView !== 'SUPERVISOR') || isLoaderPreview) && (
        <>
          <GordiyehLoader variant="fullscreen" />
          {isLoaderPreview && (
            <button
              type="button"
              onClick={handleCloseLoaderPreview}
              className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[120] px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold shadow-2xl cursor-pointer transition-colors"
            >
              بستن پیش‌نمایش لودینگ گُردیه
            </button>
          )}
        </>
      )}

      {/* Visual Personalization & Theme Modal */}
      {isThemeModalOpen && (
        <React.Suspense fallback={null}>
          <VisualThemeModal
            isOpen={isThemeModalOpen}
            onClose={() => setIsThemeModalOpen(false)}
            config={themeConfig}
            onChangeConfig={handleSaveThemeConfig}
          />
        </React.Suspense>
      )}

      {/* Storefront Visual & Sliders Editor Drawer */}
      {isSiteEditorOpen && (
        <React.Suspense fallback={null}>
          <SiteVisualEditor
            isOpen={isSiteEditorOpen}
            onClose={() => setIsSiteEditorOpen(false)}
            config={siteConfig}
            onSaveConfig={handleSaveSiteConfig}
            products={products}
          />
        </React.Suspense>
      )}

      {/* Explainability "Why?" Modal */}
      {explainingProduct && (
        <React.Suspense fallback={null}>
          <ExplainabilityModal
            product={explainingProduct}
            onClose={() => setExplainingProduct(null)}
          />
        </React.Suspense>
      )}
    </div>
  );
}
