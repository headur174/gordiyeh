import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Radar,
  Plus,
  RefreshCw,
  Trash2,
  Sparkles,
  PackageCheck,
  Clock,
  Layers,
  Globe,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Search,
  Edit3,
  Upload,
  Download,
  Bell,
  X,
  Play,
  ShieldCheck,
  ArrowUpRight,
  Link2,
  Send,
  Lightbulb,
} from 'lucide-react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import { WATCHLIST_STARTER_SOURCES } from '../../data/watchlistStarterSources';
import {
  WatchlistFinding,
  WatchlistRewrittenContent,
  WatchlistRunRecord,
  WatchlistTarget,
  WatchlistSourceType,
} from '../../types';

interface StockAlertRow {
  id: string;
  productId: string;
  productTitle: string;
  contact: string;
  note: string;
  status: string;
  createdAt: string;
}

interface WatchlistSummary {
  targetsCount: number;
  activeTargetsCount: number;
  totalFindings: number;
  exactSupplierCount: number;
  similarSupplierCount: number;
  noSupplierCount: number;
  importedInStockCount: number;
  importedComingSoonCount: number;
  stockAlertsWaitingCount: number;
}

interface WatchlistHunterViewProps {
  onCatalogUpdated?: () => void;
  onNavigateTab?: (tab: string) => void;
}

type ActiveListTab = 'EXACT_SUPPLIER' | 'NO_SUPPLIER' | 'SIMILAR_SUPPLIER' | 'RUNS_AND_ALERTS';

const SCHEDULE_PRESETS = [
  { minutes: 15, label: 'هر ۱۵ دقیقه' },
  { minutes: 60, label: 'هر ۱ ساعت' },
  { minutes: 360, label: 'هر ۶ ساعت' },
  { minutes: 720, label: 'هر ۱۲ ساعت' },
  { minutes: 1440, label: 'روزانه (۲۴ ساعت)' },
  { minutes: 10080, label: 'هفتگی' },
];

const formatToman = (value: number): string => {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num <= 0) return '—';
  return `${Math.round(num).toLocaleString('fa-IR')} تومان`;
};

const formatSourcePrice = (value: number, currency?: string): string => {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num <= 0) return '—';
  const code = String(currency || 'UNKNOWN').toUpperCase();
  const faAmount = num.toLocaleString('fa-IR', { maximumFractionDigits: 2 });
  const enAmount = num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (code === 'TOMAN') return `${faAmount} تومان`;
  if (code === 'IRR') return `${faAmount} ریال`;
  if (code === 'USD') return `${enAmount} USD`;
  if (code === 'EUR') return `€${enAmount}`;
  if (code === 'GBP') return `£${enAmount}`;
  if (code === 'CNY') return `¥${enAmount}`;
  if (code === 'AED') return `${faAmount} درهم`;
  if (/^[A-Z]{3}$/.test(code)) return `${enAmount} ${code}`;
  return `${faAmount} · واحد پول نامشخص`;
};

const formatRelativeDate = (iso?: string | null): string => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export const WatchlistHunterView: React.FC<WatchlistHunterViewProps> = ({
  onCatalogUpdated,
  onNavigateTab,
}) => {
  const [loading, setLoading] = useState(true);
  const [targets, setTargets] = useState<WatchlistTarget[]>([]);
  const [findings, setFindings] = useState<WatchlistFinding[]>([]);
  const [runs, setRuns] = useState<WatchlistRunRecord[]>([]);
  const [stockAlerts, setStockAlerts] = useState<StockAlertRow[]>([]);
  const [summary, setSummary] = useState<WatchlistSummary>({
    targetsCount: 0,
    activeTargetsCount: 0,
    totalFindings: 0,
    exactSupplierCount: 0,
    similarSupplierCount: 0,
    noSupplierCount: 0,
    importedInStockCount: 0,
    importedComingSoonCount: 0,
    stockAlertsWaitingCount: 0,
  });

  const [activeTab, setActiveTab] = useState<ActiveListTab>('EXACT_SUPPLIER');
  const [filterTargetId, setFilterTargetId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Target Add/Edit Form Modal State
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [targetName, setTargetName] = useState('');
  const [targetSiteUrl, setTargetSiteUrl] = useState('');
  const [targetSourceType, setTargetSourceType] = useState<WatchlistSourceType>('SPECIALTY_STORE');
  const [targetScope, setTargetScope] = useState<'FULL_SITE' | 'CATEGORIES'>('CATEGORIES');
  const [targetScheduleMinutes, setTargetScheduleMinutes] = useState<number>(360);
  const [targetMaxItems, setTargetMaxItems] = useState<number>(15);
  const [targetEnabled, setTargetEnabled] = useState<boolean>(true);
  const [targetCategoryRows, setTargetCategoryRows] = useState<Array<{ id: string; label: string; url: string }>>([
    { id: 'cat_1', label: 'پرفروش‌ترین‌ها', url: '' },
  ]);
  const [savingTarget, setSavingTarget] = useState(false);

  // Workbook / CSV bulk source import state.
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [bulkImportRows, setBulkImportRows] = useState<Array<Record<string, unknown>>>([]);
  const [bulkImportFilename, setBulkImportFilename] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [marketAnalytics, setMarketAnalytics] = useState<any>(null);

  // Manual Paste Ingest Modal State
  const [ingestTarget, setIngestTarget] = useState<WatchlistTarget | null>(null);
  const [ingestRawText, setIngestRawText] = useState('');
  const [ingestDefaultCategory, setIngestDefaultCategory] = useState('لوازم جانبی دیجیتال');
  const [ingesting, setIngesting] = useState(false);

  // Rewrite & Import Drawer State
  const [editingFinding, setEditingFinding] = useState<WatchlistFinding | null>(null);
  const [draftState, setDraftState] = useState<WatchlistRewrittenContent>({
    title: '',
    titleEn: '',
    slug: '',
    category: 'کالای دیجیتال',
    description: '',
    keyFeatures: [],
    notSuitableFor: '',
    seoTitle: '',
    seoDescription: '',
    suggestedRetailPrice: 0,
    generatedBy: 'MANUAL',
    updatedAt: '',
  });
  const [keyFeaturesText, setKeyFeaturesText] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [scanningTargetId, setScanningTargetId] = useState<string | null>(null);
  const [rematching, setRematching] = useState(false);

  // Direct Single-Product URL Importer Modal State
  const [urlImportModalOpen, setUrlImportModalOpen] = useState(false);
  const [directUrl, setDirectUrl] = useState('');
  const [directTitle, setDirectTitle] = useState('');
  const [directPrice, setDirectPrice] = useState('');
  const [directCategory, setDirectCategory] = useState('لوازم جانبی دیجیتال');
  const [directAutoRewrite, setDirectAutoRewrite] = useState(true);
  const [urlImporting, setUrlImporting] = useState(false);
  const [urlBlockedHint, setUrlBlockedHint] = useState(false);
  const [sourcingRequestingId, setSourcingRequestingId] = useState<string | null>(null);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/v1/admin/watchlist/overview', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'خطا در دریافت اطلاعات دیده‌بان.' });
        return;
      }
      setTargets(Array.isArray(data.targets) ? data.targets : []);
      setFindings(Array.isArray(data.findings) ? data.findings : []);
      setRuns(Array.isArray(data.runs) ? data.runs : []);
      setStockAlerts(Array.isArray(data.stockAlerts) ? data.stockAlerts : []);
      if (data.summary) setSummary(data.summary);
      setMarketAnalytics(data.marketAnalytics || null);
    } catch {
      setBanner({ kind: 'error', text: 'خطا در ارتباط با سرور برای دریافت لیست دیده‌بان.' });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const openCreateTargetModal = () => {
    setEditingTargetId(null);
    setTargetName('');
    setTargetSiteUrl('');
    setTargetSourceType('SPECIALTY_STORE');
    setTargetScope('CATEGORIES');
    setTargetScheduleMinutes(360);
    setTargetMaxItems(15);
    setTargetEnabled(true);
    setTargetCategoryRows([{ id: `cat_${Date.now()}`, label: 'دسته پرفروش اول', url: '' }]);
    setTargetModalOpen(true);
  };

  const openEditTargetModal = (t: WatchlistTarget) => {
    setEditingTargetId(t.id);
    setTargetName(t.name);
    setTargetSiteUrl(t.siteUrl);
    setTargetSourceType(t.sourceType || 'GENERAL_STORE');
    setTargetScope(t.scope);
    setTargetScheduleMinutes(t.scheduleMinutes);
    setTargetMaxItems(t.maxItemsPerScan || 15);
    setTargetEnabled(t.enabled);
    setTargetCategoryRows(
      t.categoryUrls?.length > 0
        ? t.categoryUrls.map((c) => ({ ...c }))
        : [{ id: `cat_${Date.now()}`, label: 'دسته مرجع', url: t.siteUrl }]
    );
    setTargetModalOpen(true);
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTarget) return;
    setSavingTarget(true);
    setBanner(null);
    try {
      const cleanedCategories = targetCategoryRows
        .map((r) => ({ id: r.id, label: r.label.trim() || 'دسته‌بندی', url: r.url.trim() }))
        .filter((r) => r.url.length > 0);

      const res = await fetch('/api/v1/admin/watchlist/targets', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingTargetId || undefined,
          name: targetName.trim(),
          siteUrl: targetSiteUrl.trim(),
          sourceType: targetSourceType,
          scope: targetScope,
          categoryUrls: targetScope === 'CATEGORIES' ? cleanedCategories : [],
          scheduleMinutes: Number(targetScheduleMinutes || 360),
          maxItemsPerScan: Number(targetMaxItems || 15),
          enabled: targetEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'ذخیره هدف دیده‌بان ناموفق بود.' });
        return;
      }
      setTargetModalOpen(false);
      setBanner({
        kind: 'success',
        text: `سایت «${data.target?.name || targetName}» ذخیره شد و زمان‌بندی خودکار فعال است.`,
      });
      await loadOverview(true);
    } catch {
      setBanner({ kind: 'error', text: 'خطا در ارتباط با سرور هنگام ذخیره سایت دیده‌بان.' });
    } finally {
      setSavingTarget(false);
    }
  };

  const normalizeImportHeader = (value: unknown): string =>
    String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "").replace(/[آأإ]/g, "ا");

  const handleBulkFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (!picked) return;
    setBulkImportFilename(picked.name);
    setBanner(null);
    try {
      if (picked.size > 2 * 1024 * 1024) throw new Error("حجم فایل باید حداکثر ۲ مگابایت باشد.");
      const workbook = XLSX.read(await picked.arrayBuffer(), { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error("فایل شیت قابل خواندن ندارد.");
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
      const aliases: Record<string, string[]> = {
        name: ["name", "sitename", "نامسایت", "ناممنبع", "منبع"],
        siteUrl: ["siteurl", "url", "website", "آدرسسایت", "لینکسایت", "آدرساصلی"],
        sourceType: ["sourcetype", "نوعمنبع", "نوع"],
        scope: ["scope", "نوعپایش", "محدودهپایش"],
        categoryLabel: ["categorylabel", "category", "نامدسته", "عنواندسته", "دسته"],
        categoryUrl: ["categoryurl", "categorylink", "لینکدسته", "آدرسدسته"],
        scheduleMinutes: ["scheduleminutes", "intervalminutes", "فاصلهاسکن", "دقیقه"],
        maxItemsPerScan: ["maxitemsperscan", "سقفمحصول", "حداکثرمحصول"],
        enabled: ["enabled", "active", "فعال"],
      };
      const normalized = rawRows.map((row) => {
        const mapped: Record<string, unknown> = {};
        const source = new Map(Object.entries(row).map(([key, value]) => [normalizeImportHeader(key), value]));
        for (const [field, keys] of Object.entries(aliases)) {
          const hit = keys.find((key) => source.has(normalizeImportHeader(key)));
          if (hit) mapped[field] = source.get(normalizeImportHeader(hit));
        }
        return mapped;
      }).filter((row) => String(row.name || "").trim() && String(row.siteUrl || "").trim());
      if (!normalized.length) throw new Error("هیچ ردیف معتبری با ستون‌های name و siteUrl پیدا نشد.");
      setBulkImportRows(normalized.slice(0, 300));
      if (normalized.length > 300) setBanner({ kind: "info", text: "فقط ۳۰۰ ردیف اول پیش‌نمایش و قابل ورود هستند." });
    } catch (error: any) {
      setBulkImportRows([]);
      setBanner({ kind: "error", text: error?.message || "خواندن فایل ناموفق بود." });
    } finally {
      event.target.value = "";
    }
  };

  const downloadWatchlistTemplate = () => {
    const starterRows = WATCHLIST_STARTER_SOURCES.map((source) => [
      source.name, source.siteUrl, source.sourceType, source.scope, source.categoryLabel,
      source.categoryUrl, source.scheduleMinutes, source.maxItemsPerScan, source.enabled ? "TRUE" : "FALSE",
    ]);
    const workbook = XLSX.utils.book_new();
    const sourcesSheet = XLSX.utils.aoa_to_sheet([
      ["name", "siteUrl", "sourceType", "scope", "categoryLabel", "categoryUrl", "scheduleMinutes", "maxItemsPerScan", "enabled"],
      ...starterRows,
    ]);
    sourcesSheet["!cols"] = [{ wch: 24 }, { wch: 48 }, { wch: 22 }, { wch: 16 }, { wch: 28 }, { wch: 48 }, { wch: 18 }, { wch: 18 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(workbook, sourcesSheet, "Sources");
    const guideSheet = XLSX.utils.aoa_to_sheet([
      ["راهنمای فایل دیده‌بان گوردیه"],
      ["name", "نام نمایشی منبع"],
      ["siteUrl", "آدرس اصلی یا صفحه پرفروش‌های همان دامنه"],
      ["sourceType", "MARKETPLACE / SPECIALTY_STORE / PRICE_COMPARISON / OFFICIAL_BRAND / GENERAL_STORE"],
      ["scope", "FULL_SITE یا CATEGORIES"],
      ["categoryLabel", "عنوان صفحه یا دسته"],
      ["categoryUrl", "اختیاری؛ باید روی همان دامنه باشد"],
      ["scheduleMinutes", "حداقل ۵ دقیقه؛ برای منابع جدید روزانه پیشنهاد می‌شود"],
      ["maxItemsPerScan", "بین ۱ تا ۴۰"],
      ["enabled", "TRUE یا FALSE؛ منابع پیش‌فرض غیرفعال هستند"],
    ]);
    guideSheet["!cols"] = [{ wch: 24 }, { wch: 95 }];
    XLSX.utils.book_append_sheet(workbook, guideSheet, "Guide");
    XLSX.writeFile(workbook, "gordiyeh-market-watch-import.xlsx");
  };

  const submitBulkSources = async (sources: Array<Record<string, unknown>>) => {
    if (bulkImporting || !sources.length) return;
    setBulkImporting(true);
    setBanner(null);
    try {
      const response = await fetch("/api/v1/admin/watchlist/import-targets", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sources }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setBanner({ kind: "error", text: data?.error || "ورود گروهی منابع ناموفق بود." });
        return;
      }
      setBulkImportOpen(false);
      setBulkImportRows([]);
      setBanner({
        kind: data.rejectedRows > 0 ? "info" : "success",
        text: `ورود منابع پایان یافت: ${data.createdCount || 0} منبع جدید، ${data.updatedCount || 0} منبع ادغام‌شده، ${data.rejectedRows || 0} ردیف ردشده. منابع جدید غیرفعال باقی می‌مانند تا دسترسی و کیفیت استخراجشان بررسی شود.`,
      });
      await loadOverview(true);
    } catch {
      setBanner({ kind: "error", text: "خطا در ارتباط با سرور هنگام ورود منابع." });
    } finally {
      setBulkImporting(false);
    }
  };

  const handleUseStarterSources = () => {
    setBulkImportFilename("فهرست منتخب ایران و جهان");
    setBulkImportRows(WATCHLIST_STARTER_SOURCES.map((source) => ({ ...source })));
  };

  const handleImportPreview = async () => {
    if (bulkImportRows.length) await submitBulkSources(bulkImportRows);
  };

  const exportWatchlistReport = () => {
    const workbook = XLSX.utils.book_new();
    const productsSheet = XLSX.utils.json_to_sheet(findings.map((finding) => ({
      title: finding.sourceTitle,
      category: finding.sourceCategory,
      source: finding.targetName,
      sourceUrl: finding.sourceUrl,
      sourcePrice: finding.sourcePrice,
      sourceCurrency: finding.sourceCurrency || "UNKNOWN",
      sourceRank: finding.sourceRank,
      matchStatus: finding.matchStatus,
      supplierCount: finding.supplierCount,
      bestSupplierCostToman: finding.bestSupplierCost,
      sourceSalesBadge: finding.sourceSalesBadge,
      observedAt: finding.updatedAt,
    })));
    const trendsSheet = XLSX.utils.json_to_sheet((marketAnalytics?.risingProducts || []).map((product: any) => ({
      title: product.title,
      category: product.category,
      sourcesCount: product.sourcesCount,
      observations: product.observations,
      rankImprovements: product.rankImprovements,
      averagePriceChangePercent: product.averagePriceChangePercent,
      currencies: Object.keys(product.latestPricesByCurrency || {}).join(", "),
    })));
    const sourcesSheet = XLSX.utils.json_to_sheet(targets.map((target) => ({
      name: target.name,
      siteUrl: target.siteUrl,
      sourceType: target.sourceType,
      scope: target.scope,
      enabled: target.enabled,
      scheduleMinutes: target.scheduleMinutes,
      lastStatus: target.lastStatus,
      lastRunAt: target.lastRunAt || "",
    })));
    XLSX.utils.book_append_sheet(workbook, productsSheet, "Products");
    XLSX.utils.book_append_sheet(workbook, trendsSheet, "Rising Trends");
    XLSX.utils.book_append_sheet(workbook, sourcesSheet, "Sources");
    XLSX.writeFile(workbook, "gordiyeh-market-watch-report.xlsx");
  };

  const handleDeleteTarget = async (target: WatchlistTarget) => {
    setBanner(null);
    try {
      const res = await fetch(`/api/v1/admin/watchlist/targets/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setBanner({ kind: 'error', text: data?.error || 'حذف هدف انجام نشد.' });
        return;
      }
      setBanner({ kind: 'info', text: `سایت «${target.name}» از لیست دیده‌بان حذف شد.` });
      await loadOverview(true);
    } catch {
      setBanner({ kind: 'error', text: 'خطا در حذف هدف دیده‌بان.' });
    }
  };

  const handleScanTarget = async (target: WatchlistTarget) => {
    if (scanningTargetId) return;
    setScanningTargetId(target.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/v1/admin/watchlist/targets/${encodeURIComponent(target.id)}/scan`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'اسکن سایت هدف ناموفق بود.' });
        return;
      }
      const foundCount = Array.isArray(data.findings) ? data.findings.length : 0;
      if (data.run?.status === 'ERROR' || (foundCount === 0 && data.run?.errorMessage)) {
        setBanner({
          kind: 'info',
          text: `${data.run?.errorMessage || 'موردی استخراج نشد.'} می‌توانید از دکمه «ثبت دستی لیست» برای همین سایت استفاده کنید.`,
        });
      } else {
        setBanner({
          kind: 'success',
          text: `اسکن «${target.name}» کامل شد: ${foundCount} محصول استخراج و با تأمین‌کنندگان تطبیق داده شد.`,
        });
      }
      await loadOverview(true);
    } catch {
      setBanner({ kind: 'error', text: 'خطا در اجرای اسکن سایت هدف.' });
    } finally {
      setScanningTargetId(null);
    }
  };

  const handleSubmitManualIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestTarget || ingesting) return;
    setIngesting(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/v1/admin/watchlist/targets/${encodeURIComponent(ingestTarget.id)}/ingest`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: ingestRawText,
          defaultCategory: ingestDefaultCategory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'ثبت لیست دستی ناموفق بود.' });
        return;
      }
      setIngestTarget(null);
      setIngestRawText('');
      setBanner({
        kind: 'success',
        text: `${data.count || 0} محصول در لیست «${ingestTarget.name}» ثبت و با تأمین‌کنندگان مقایسه شدند.`,
      });
      await loadOverview(true);
    } catch {
      setBanner({ kind: 'error', text: 'خطا در ارسال لیست دستی.' });
    } finally {
      setIngesting(false);
    }
  };

  const handleRematchAll = async () => {
    if (rematching) return;
    setRematching(true);
    setBanner(null);
    try {
      const res = await fetch('/api/v1/admin/watchlist/rematch', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'تطبیق مجدد ناموفق بود.' });
        return;
      }
      const s = data.stats || {};
      setBanner({
        kind: 'success',
        text: `تطبیق مجدد انجام شد: ${s.exact || 0} مورد دقیق، ${s.similar || 0} مورد مشابه، ${s.none || 0} مورد بدون تأمین‌کننده.`,
      });
      await loadOverview(true);
    } catch {
      setBanner({ kind: 'error', text: 'خطا در تطبیق مجدد با تأمین‌کنندگان.' });
    } finally {
      setRematching(false);
    }
  };

  const openFindingEditor = (f: WatchlistFinding) => {
    setEditingFinding(f);
    const existing = f.rewrittenDraft;
    const baseDraft: WatchlistRewrittenContent = existing
      ? { ...existing }
      : {
          title: '',
          titleEn: '',
          slug: '',
          category: f.sourceCategory || 'کالای دیجیتال',
          description: '',
          keyFeatures: f.sourceSpecs || [],
          notSuitableFor: '',
          seoTitle: '',
          seoDescription: '',
          suggestedRetailPrice: f.sourceCurrency === 'TOMAN'
            ? f.sourcePrice
            : (f.bestSupplierCost > 0 ? Math.round(f.bestSupplierCost * 1.24) : 0),
          generatedBy: 'MANUAL',
          updatedAt: '',
        };
    setDraftState(baseDraft);
    setKeyFeaturesText((baseDraft.keyFeatures || []).join('\n'));
    setSelectedSupplierId(f.matchedSuppliers?.[0]?.supplierId || '');
  };

  const handleRewriteFinding = async (finding: WatchlistFinding, openDrawer = true) => {
    if (rewritingId) return;
    setRewritingId(finding.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/v1/admin/watchlist/findings/${encodeURIComponent(finding.id)}/rewrite`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          kind: 'error',
          text: data?.error || 'بازتولید هوشمند ناموفق بود. می‌توانید پیش‌نویس اختصاصی را دستی وارد کنید.',
        });
        if (openDrawer) openFindingEditor(finding);
        return;
      }
      const updatedFinding: WatchlistFinding = data.finding;
      const draft: WatchlistRewrittenContent = data.draft;
      setFindings((prev) => prev.map((x) => (x.id === updatedFinding.id ? updatedFinding : x)));
      if (openDrawer) {
        setEditingFinding(updatedFinding);
        setDraftState(draft);
        setKeyFeaturesText((draft.keyFeatures || []).join('\n'));
        setSelectedSupplierId(updatedFinding.matchedSuppliers?.[0]?.supplierId || '');
      }
      setBanner({
        kind: 'success',
        text: 'محتوای محصول با لحن اختصاصی و صادقانه گُردیه بازتولید شد (بدون کپی از متن منبع).',
      });
    } catch {
      setBanner({ kind: 'error', text: 'خطا در برقراری ارتباط با سرویس بازتولید محتوا.' });
    } finally {
      setRewritingId(null);
    }
  };

  const buildDraftPayload = (): WatchlistRewrittenContent => ({
    ...draftState,
    keyFeatures: keyFeaturesText
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 6),
  });

  const handleSaveDraft = async () => {
    if (!editingFinding) return;
    setBanner(null);
    try {
      const payload = buildDraftPayload();
      const res = await fetch(`/api/v1/admin/watchlist/findings/${encodeURIComponent(editingFinding.id)}/draft`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft: payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'ذخیره پیش‌نویس ناموفق بود.' });
        return;
      }
      setEditingFinding(data.finding);
      setFindings((prev) => prev.map((x) => (x.id === data.finding.id ? data.finding : x)));
      setBanner({ kind: 'success', text: 'پیش‌نویس بازنویسی‌شده ذخیره شد.' });
    } catch {
      setBanner({ kind: 'error', text: 'خطا در ذخیره پیش‌نویس.' });
    }
  };

  const handleImportFinding = async (
    finding: WatchlistFinding,
    mode: 'IN_STOCK' | 'COMING_SOON',
    overrideDraft?: WatchlistRewrittenContent,
    supplierOverride?: string
  ) => {
    if (importingId) return;
    setImportingId(finding.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/v1/admin/watchlist/findings/${encodeURIComponent(finding.id)}/import`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          draftOverride: overrideDraft,
          retailPrice: overrideDraft?.suggestedRetailPrice || undefined,
          selectedSupplierId: supplierOverride || finding.matchedSuppliers?.[0]?.supplierId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'ایمپورت محصول ناموفق بود.' });
        // If user tried importing without rewriting first, open the editor drawer
        if (res.status === 400 && !editingFinding) {
          openFindingEditor(finding);
        }
        return;
      }
      setEditingFinding(null);
      setBanner({
        kind: 'success',
        text:
          mode === 'IN_STOCK'
            ? `پیش‌نویس «${data.product?.title || finding.sourceTitle}» در کاتالوگ ذخیره شد؛ تا تأیید دستی مدیر در سایت نمایش داده نمی‌شود.`
            : `پیش‌نویس «${data.product?.title || finding.sourceTitle}» با وضعیت «به‌زودی» ذخیره شد؛ انتشار آن نیازمند تأیید دستی مدیر است.`,
      });
      await loadOverview(true);
      onCatalogUpdated?.();
    } catch {
      setBanner({ kind: 'error', text: 'خطا در ایمپورت محصول به کاتالوگ.' });
    } finally {
      setImportingId(null);
    }
  };

  const handleDismissFinding = async (finding: WatchlistFinding) => {
    try {
      const nextStatus = finding.importStatus === 'DISMISSED' ? 'PENDING' : 'DISMISSED';
      const res = await fetch(`/api/v1/admin/watchlist/findings/${encodeURIComponent(finding.id)}/draft`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ importStatus: nextStatus }),
      });
      if (res.ok) {
        const data = await res.json();
        setFindings((prev) => prev.map((x) => (x.id === finding.id ? data.finding : x)));
      }
    } catch {}
  };

  const handleImportByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (urlImporting || !directUrl.trim()) return;
    setUrlImporting(true);
    setBanner(null);
    try {
      const res = await fetch('/api/v1/admin/watchlist/import-url', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productUrl: directUrl.trim(),
          overrideTitle: directTitle.trim() || undefined,
          overridePrice: directPrice
            ? Number(
                directPrice
                  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
                  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
                  .replace(/[,٬\s]/g, '')
                  .replace(/[^0-9.]/g, '')
              )
            : undefined,
          categoryHint: directCategory.trim() || undefined,
          autoRewrite: directAutoRewrite,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.blockedByAntiBot) setUrlBlockedHint(true);
        setBanner({ kind: 'error', text: data?.error || 'استخراج لینک محصول ناموفق بود.' });
        return;
      }
      const importedFinding: WatchlistFinding = data.finding;
      setUrlImportModalOpen(false);
      setUrlBlockedHint(false);
      setDirectUrl('');
      setDirectTitle('');
      setDirectPrice('');
      await loadOverview(true);
      setActiveTab(importedFinding.matchStatus);
      openFindingEditor(importedFinding);
      setBanner({
        kind: 'success',
        text: `محصول «${importedFinding.sourceTitle}» از لینک استخراج و در دسته «${
          importedFinding.matchStatus === 'EXACT_SUPPLIER'
            ? 'لیست ۱: دارای تأمین‌کننده دقیق'
            : importedFinding.matchStatus === 'SIMILAR_SUPPLIER'
            ? 'مشابه در تأمین‌کنندگان جهت بررسی'
            : 'لیست ۲: بدون تأمین‌کننده / به‌زودی'
        }» قرار گرفت.`,
      });
    } catch {
      setBanner({ kind: 'error', text: 'خطا در برقراری ارتباط برای استخراج لینک محصول.' });
    } finally {
      setUrlImporting(false);
    }
  };

  const handleRequestSimilarSourcing = async (finding: WatchlistFinding, supplierId?: string) => {
    if (sourcingRequestingId) return;
    setSourcingRequestingId(finding.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/v1/admin/watchlist/findings/${encodeURIComponent(finding.id)}/request-sourcing`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supplierId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ kind: 'error', text: data?.error || 'ثبت درخواست استعلام تأمین‌کننده ناموفق بود.' });
        return;
      }
      setBanner({
        kind: 'success',
        text: `استعلام مدل دقیق به تأمین‌کننده «${data.supplier?.supplierName || ''}» در صف کارهای پیگیری ثبت شد.`,
      });
    } catch {
      setBanner({ kind: 'error', text: 'خطا در ثبت استعلام تأمین‌کننده.' });
    } finally {
      setSourcingRequestingId(null);
    }
  };

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return findings.filter((f) => {
      if (filterTargetId !== 'ALL' && f.targetId !== filterTargetId) return false;
      if (activeTab !== 'RUNS_AND_ALERTS' && f.matchStatus !== activeTab) return false;
      if (!q) return true;
      return (
        f.sourceTitle.toLowerCase().includes(q) ||
        f.sourceCategory.toLowerCase().includes(q) ||
        f.targetName.toLowerCase().includes(q) ||
        (f.rewrittenDraft?.title || '').toLowerCase().includes(q)
      );
    });
  }, [findings, filterTargetId, activeTab, searchQuery]);

  const urlImportDialogRef = useModalAccessibility<HTMLFormElement>(urlImportModalOpen, () => setUrlImportModalOpen(false));
  const bulkImportDialogRef = useModalAccessibility<HTMLDivElement>(bulkImportOpen, () => setBulkImportOpen(false));
  const targetDialogRef = useModalAccessibility<HTMLFormElement>(targetModalOpen, () => setTargetModalOpen(false));
  const ingestDialogRef = useModalAccessibility<HTMLFormElement>(Boolean(ingestTarget), () => setIngestTarget(null));
  const rewriteDialogRef = useModalAccessibility<HTMLDivElement>(Boolean(editingFinding), () => setEditingFinding(null));

  return (
    <div className="space-y-6 text-[var(--text-main)] pb-12" dir="rtl">
      {/* Header */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Radar className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[var(--text-main)]">
                دیده‌بان هوشمند پرفروش‌ها و ایمپورتر دو‌لیستی
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                پایش دوره‌ای سایت‌های مرجع (کل سایت یا دسته‌های انتخابی)، تطبیق خودکار با تأمین‌کنندگان، بازتولید محتوای غیرتکراری گُردیه و انتشار موجود یا «به‌زودی»
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setUrlBlockedHint(false);
              setUrlImportModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-active)]/45 bg-[var(--accent-soft)] hover:opacity-90 text-xs font-bold text-[var(--accent-primary)] flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>ایمپورت تکی با لینک محصول</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRematchAll()}
            disabled={rematching}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rematching ? 'animate-spin' : ''}`} />
            <span>تطبیق مجدد با تأمین‌کنندگان</span>
          </button>

          <button
            type="button"
            onClick={exportWatchlistReport}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی گزارش Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setBulkImportOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import گروهی</span>
          </button>

          <button
            type="button"
            onClick={openCreateTargetModal}
            className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>افزودن سایت / دسته دیده‌بان</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.kind === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              : banner.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-1 hover:opacity-75 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">سایت‌های دیده‌بان</div>
          <div className="text-xl font-bold tabular-nums">
            {summary.activeTargetsCount} <span className="text-xs font-normal text-[var(--text-muted)]">از {summary.targetsCount}</span>
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-emerald-500/30 space-y-1">
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">لیست ۱: دارای تأمین‌کننده دقیق</div>
          <div className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.exactSupplierCount}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-amber-500/30 space-y-1">
          <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">محصولات مشابه (بررسی)</div>
          <div className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {summary.similarSupplierCount}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] font-semibold">لیست ۲: بدون تأمین‌کننده</div>
          <div className="text-xl font-bold tabular-nums">{summary.noSupplierCount}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">ایمپورت‌شده (موجود / به‌زودی)</div>
          <div className="text-xl font-bold tabular-nums">
            {summary.importedInStockCount} <span className="text-xs text-[var(--text-muted)]">/ {summary.importedComingSoonCount}</span>
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">مشتریان منتظر «به‌زودی»</div>
          <div className="text-xl font-bold tabular-nums text-[var(--accent-primary)]">
            {summary.stockAlertsWaitingCount}
          </div>
        </div>
      </div>

      {/* Watchlist Targets Strip */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>منابع و زمان‌بندی دیده‌بان ({targets.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className="text-xs text-[var(--accent-primary)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>بروزرسانی</span>
          </button>
        </div>

        {targets.length === 0 ? (
          <div className="p-6 rounded-xl bg-[var(--bg-card)] border border-dashed border-[var(--border-color)] text-center space-y-2">
            <p className="text-xs text-[var(--text-secondary)]">
              هنوز سایت یا دسته‌بندی هدف برای رصد پرفروش‌ها تعریف نشده است.
            </p>
            <button
              type="button"
              onClick={openCreateTargetModal}
              className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>تعریف اولین سایت دیده‌بان</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {targets.map((t) => (
              <div
                key={t.id}
                className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            t.enabled ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span className="truncate">{t.name}</span>
                      </div>
                      <a
                        href={t.siteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-primary)] flex items-center gap-1 truncate mt-0.5"
                        dir="ltr"
                      >
                        <span className="truncate">{t.siteUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                        t.scope === 'FULL_SITE'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {t.scope === 'FULL_SITE' ? 'کل سایت' : `${t.categoryUrls?.length || 1} دسته`}
                    </span>
                  </div>

                  {t.scope === 'CATEGORIES' && t.categoryUrls?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {t.categoryUrls.slice(0, 4).map((c) => (
                        <span
                          key={c.id}
                          className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[10px] text-[var(--text-secondary)]"
                        >
                          {c.label}
                        </span>
                      ))}
                      {t.categoryUrls.length > 4 && (
                        <span className="text-[10px] text-[var(--text-muted)]">+{t.categoryUrls.length - 4}</span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-secondary)] pt-1">
                    <div className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>بازه: هر {t.scheduleMinutes >= 60 ? `${Math.round(t.scheduleMinutes / 60)} ساعت` : `${t.scheduleMinutes} دقیقه`}</span>
                    </div>
                    <div className="text-left text-[var(--text-muted)] tabular-nums">
                      اجرای بعدی: {formatRelativeDate(t.nextRunAt)}
                    </div>
                  </div>

                  {t.lastError && (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5 leading-relaxed">
                      {t.lastError}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border-color)]">
                  <button
                    type="button"
                    onClick={() => void handleScanTarget(t)}
                    disabled={scanningTargetId === t.id}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <Play className="w-3 h-3" />
                    <span>{scanningTargetId === t.id ? 'در حال اسکن...' : 'اسکن فوری'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIngestTarget(t);
                      setIngestRawText('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="اگر سایت هدف ضدربات داشت، لیست عناوین/لینک‌ها را دستی وارد کنید"
                  >
                    <Upload className="w-3 h-3" />
                    <span>ثبت دستی</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditTargetModal(t)}
                    className="p-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-[var(--text-secondary)] cursor-pointer"
                    title="ویرایش تنظیمات و بازه زمانی"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTarget(t)}
                    className="p-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-rose-500/10 border border-[var(--border-color)] text-rose-500 cursor-pointer"
                    title="حذف سایت دیده‌بان"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Observed market trends from repeat snapshots */}
      {marketAnalytics && (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-[var(--text-main)]">روندهای مشاهده‌شده بازار</h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">مقایسه برداشت‌های تکراری ۳۰ روز اخیر؛ رتبه و قیمت فقط با داده‌های ثبت‌شده منبع مقایسه می‌شوند.</p>
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">{marketAnalytics.snapshotCount || 0} برداشت تاریخی</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <div className="rounded-xl bg-[var(--bg-card)] p-3"><div className="text-[10px] text-[var(--text-muted)]">مشاهده تکراری</div><strong className="text-lg tabular-nums">{marketAnalytics.repeatObservedCount || 0}</strong></div>
            <div className="rounded-xl bg-[var(--bg-card)] p-3"><div className="text-[10px] text-[var(--text-muted)]">بهبود رتبه در منبع</div><strong className="text-lg tabular-nums">{marketAnalytics.rankingImprovedCount || 0}</strong></div>
            <div className="rounded-xl bg-[var(--bg-card)] p-3"><div className="text-[10px] text-[var(--text-muted)]">تاریخچه قیمت</div><strong className="text-lg tabular-nums">{marketAnalytics.productsWithPriceHistory || 0}</strong></div>
            <div className="rounded-xl bg-[var(--bg-card)] p-3"><div className="text-[10px] text-[var(--text-muted)]">محصولات رصدشده</div><strong className="text-lg tabular-nums">{marketAnalytics.trackedProductsCount || 0}</strong></div>
          </div>
          {(marketAnalytics.risingProducts || []).length ? (
            <div className="space-y-2">
              <strong className="text-xs">محصولات با بهبود رتبه در حداقل یک منبع</strong>
              {(marketAnalytics.risingProducts || []).map((product: any) => (
                <div key={product.productKey} className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2 text-xs">
                  <div className="min-w-0"><div className="font-bold truncate">{product.title}</div><div className="text-[10px] text-[var(--text-muted)]">{product.sourcesCount} منبع · {product.observations} برداشت</div></div>
                  <div className="text-left text-[11px] text-emerald-700 dark:text-emerald-400">بهبود رتبه در {product.rankImprovements} منبع</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">برای نمایش روند، هر محصول باید حداقل در دو نوبت اسکن شود. هنوز تاریخچه کافی وجود ندارد.</p>
          )}
        </section>
      )}

      {/* Tabs + Filters */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('EXACT_SUPPLIER')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeTab === 'EXACT_SUPPLIER'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
              }`}
            >
              <PackageCheck className="w-4 h-4" />
              <span>لیست ۱: دارای تأمین‌کننده ({summary.exactSupplierCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('NO_SUPPLIER')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeTab === 'NO_SUPPLIER'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>لیست ۲: بدون تأمین‌کننده / به‌زودی ({summary.noSupplierCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('SIMILAR_SUPPLIER')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeTab === 'SIMILAR_SUPPLIER'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>مشابه در تأمین‌کنندگان جهت بررسی ({summary.similarSupplierCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('RUNS_AND_ALERTS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeTab === 'RUNS_AND_ALERTS'
                  ? 'bg-[var(--text-main)] text-[var(--bg-main)] shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>گزارش اجرا و لیست انتظار مشتریان ({stockAlerts.length})</span>
            </button>
          </div>

          {activeTab !== 'RUNS_AND_ALERTS' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="جستجو در نتایج دیده‌بان"
                       value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجو در عنوان یا دسته..."
                  className="pr-8 pl-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs w-48 focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <select
                aria-label="فیلتر نتایج براساس سایت دیده‌بان"
                       value={filterTargetId}
                onChange={(e) => setFilterTargetId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="ALL">همه سایت‌های دیده‌بان</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Tab Body */}
        {activeTab === 'RUNS_AND_ALERTS' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Stock Alerts Waiting Customers */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>درخواست‌های «خبرم کن» برای کالاهای به‌زودی ({stockAlerts.length})</span>
              </h3>
              {stockAlerts.length === 0 ? (
                <div className="p-5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-muted)]">
                  هنوز درخواستی از طرف مشتریان روی کالاهای «به‌زودی» ثبت نشده است.
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {stockAlerts.map((al) => (
                    <div
                      key={al.id}
                      className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{al.productTitle}</div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          تماس: <span className="font-mono text-[var(--text-main)]">{al.contact}</span>
                          {al.note ? ` · ${al.note}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-primary)] font-bold shrink-0">
                        {formatRelativeDate(al.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Execution History */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>تاریخچه پایش‌های خودکار و دستی ({runs.length})</span>
              </h3>
              {runs.length === 0 ? (
                <div className="p-5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-muted)]">
                  هنوز اجرایی ثبت نشده است.
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {runs.map((run) => (
                    <div
                      key={run.id}
                      className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{run.targetName}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            run.status === 'SUCCESS'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : run.status === 'PARTIAL'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {run.triggerType === 'SCHEDULED'
                            ? 'زمان‌بندی خودکار'
                            : run.triggerType === 'PASTE_IMPORT'
                            ? 'ثبت دستی'
                            : 'اسکن دستی'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap gap-3 tabular-nums">
                        <span>یافت‌شده: {run.foundCount}</span>
                        <span className="text-emerald-600 dark:text-emerald-400">دقیق: {run.exactMatchCount}</span>
                        <span className="text-amber-600 dark:text-amber-400">مشابه: {run.similarMatchCount}</span>
                        <span>بدون تأمین: {run.noSupplierCount}</span>
                        <span className="mr-auto text-[var(--text-muted)]">{formatRelativeDate(run.finishedAt)}</span>
                      </div>
                      {run.errorMessage && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400">{run.errorMessage}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : filteredFindings.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-2">
            <p className="text-xs text-[var(--text-secondary)]">
              {activeTab === 'EXACT_SUPPLIER'
                ? 'در حال حاضر محصول پرفروشی که عیناً در لیست تأمین‌کنندگان باشد در این فیلتر یافت نشد.'
                : activeTab === 'SIMILAR_SUPPLIER'
                ? 'محصول مشابهی برای بررسی دستی در این فیلتر یافت نشد.'
                : 'محصول بدون تأمین‌کننده‌ای در این فیلتر یافت نشد.'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              یک سایت هدف اضافه کنید و «اسکن فوری» را بزنید یا از «ثبت دستی» فهرست پرفروش‌ها را وارد کنید.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFindings.map((finding) => {
              const hasDraft = Boolean(finding.rewrittenDraft?.title && finding.rewrittenDraft?.description);
              const isImported = [
                'IMPORTED_IN_STOCK',
                'IMPORTED_COMING_SOON',
                'PUBLISHED_IN_STOCK',
                'PUBLISHED_COMING_SOON',
              ].includes(finding.importStatus);
              const isPublished = finding.importStatus === 'PUBLISHED_IN_STOCK' || finding.importStatus === 'PUBLISHED_COMING_SOON';
              const comparableSourcePriceToman = finding.sourceCurrency === 'TOMAN' ? finding.sourcePrice : 0;
              const estMarginPercent =
                comparableSourcePriceToman > 0 && finding.bestSupplierCost > 0
                  ? Math.round(((comparableSourcePriceToman - finding.bestSupplierCost) / comparableSourcePriceToman) * 100)
                  : null;

              return (
                <div
                  key={finding.id}
                  className={`p-4 rounded-2xl border transition-all space-y-3 ${
                    finding.importStatus === 'DISMISSED'
                      ? 'opacity-55 bg-[var(--bg-card)] border-[var(--border-color)]'
                      : 'bg-[var(--bg-card)] border-[var(--border-color)]'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    {/* Left Info */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <img
                        src={finding.sourceImage || '/assets/logo.png'}
                        alt={finding.sourceTitle}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-xl object-cover border border-[var(--border-color)] shrink-0 bg-[var(--bg-surface)]"
                      />
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold">
                            رتبه #{finding.sourceRank} · {finding.targetName}
                          </span>
                          <span className="text-[var(--text-muted)]">{finding.sourceCategory}</span>
                          {(finding.importStatus === 'IMPORTED_IN_STOCK' || finding.importStatus === 'PUBLISHED_IN_STOCK') && (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              {isPublished ? 'منتشرشده در فروشگاه' : 'پیش‌نویس موجودی‌دار · در انتظار تأیید مدیر'}
                            </span>
                          )}
                          {(finding.importStatus === 'IMPORTED_COMING_SOON' || finding.importStatus === 'PUBLISHED_COMING_SOON') && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {finding.importStatus === 'PUBLISHED_COMING_SOON' ? 'منتشرشده · به‌زودی' : 'پیش‌نویس به‌زودی · در انتظار تأیید مدیر'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-[var(--text-main)] leading-snug">
                            {finding.sourceTitle}
                          </h3>
                          {finding.sourceUrl.startsWith('http') && (
                            <a
                              href={finding.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--accent-primary)] hover:opacity-80 shrink-0"
                              title="مشاهده در سایت منبع"
                            >
                              <ArrowUpRight className="w-4 h-4" />
                            </a>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                          <span>
                            قیمت سایت مرجع: <strong className="text-[var(--text-main)]">{formatSourcePrice(finding.sourcePrice, finding.sourceCurrency)}</strong>
                          </span>

                          {finding.supplierCount > 0 && (
                            <>
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                تعداد تأمین‌کننده: {finding.supplierCount}
                              </span>
                              <span>
                                مجموع موجودی: <strong>{finding.totalSupplierStock} عدد</strong>
                              </span>
                              <span>
                                کمترین هزینه خرید: <strong className="text-[var(--accent-primary)]">{formatToman(finding.bestSupplierCost)}</strong>
                              </span>
                              {estMarginPercent !== null && (
                                <span
                                  className={`font-bold ${
                                    estMarginPercent >= 12
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  حاشیه تقریبی: {estMarginPercent}٪
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        {hasDraft && finding.rewrittenDraft && (
                          <div className="p-2.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs space-y-1 mt-1">
                            <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>عنوان بازنویسی‌شده گُردیه: {finding.rewrittenDraft.title}</span>
                            </div>
                            <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                              {finding.rewrittenDraft.description}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 lg:w-56">
                      <button
                        type="button"
                        onClick={() => void handleRewriteFinding(finding, true)}
                        disabled={rewritingId === finding.id}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-active)]/40 text-[var(--accent-primary)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {rewritingId === finding.id
                            ? 'در حال بازتولید...'
                            : hasDraft
                            ? 'بازتولید مجدد / ویرایش متن'
                            : 'بازتولید محتوا (AI)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openFindingEditor(finding)}
                        className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>ویرایشگر پیش‌نویس گُردیه</span>
                      </button>

                      {(finding.matchStatus === 'EXACT_SUPPLIER' || finding.matchStatus === 'SIMILAR_SUPPLIER') && (
                        <button
                          type="button"
                          onClick={() =>
                            hasDraft
                              ? void handleImportFinding(finding, 'IN_STOCK')
                              : openFindingEditor(finding)
                          }
                          disabled={importingId === finding.id || isImported}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>
                            {finding.matchStatus === 'SIMILAR_SUPPLIER'
                              ? 'ساخت پیش‌نویس مشابه'
                              : 'ساخت پیش‌نویس موجودی‌دار'}
                          </span>
                        </button>
                      )}

                      {(finding.matchStatus === 'NO_SUPPLIER' || finding.matchStatus === 'SIMILAR_SUPPLIER') && (
                        <button
                          type="button"
                          onClick={() =>
                            hasDraft
                              ? void handleImportFinding(finding, 'COMING_SOON')
                              : openFindingEditor(finding)
                          }
                          disabled={importingId === finding.id || isImported}
                          className="px-3 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>ساخت پیش‌نویس «به‌زودی»</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDismissFinding(finding)}
                        className="px-3 py-1 rounded-lg text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                      >
                        {finding.importStatus === 'DISMISSED' ? 'بازگردانی به لیست' : 'نادیده گرفتن'}
                      </button>
                    </div>
                  </div>

                  {/* Matched Suppliers Breakdown */}
                  {finding.matchedSuppliers && finding.matchedSuppliers.length > 0 && (
                    <div className="pt-2.5 border-t border-[var(--border-color)] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                          {finding.matchStatus === 'EXACT_SUPPLIER'
                            ? 'تأمین‌کنندگان هم‌نام / دقیق:'
                            : 'تأمین‌کنندگان با کالای مشابه (برای بررسی و تصمیم‌گیری):'}
                        </div>
                        {finding.matchStatus === 'SIMILAR_SUPPLIER' && (
                          <button
                            type="button"
                            onClick={() => void handleRequestSimilarSourcing(finding, finding.matchedSuppliers[0]?.supplierId)}
                            disabled={sourcingRequestingId === finding.id}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Send className="w-3 h-3" />
                            <span>
                              {sourcingRequestingId === finding.id
                                ? 'در حال ثبت...'
                                : 'استعلام مدل دقیق از همین تأمین‌کننده'}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                        {finding.matchedSuppliers.slice(0, 6).map((sup, idx) => (
                          <div
                            key={`${sup.supplierId}-${idx}`}
                            className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[var(--text-main)] truncate">{sup.supplierName}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 tabular-nums ${
                                  sup.matchType === 'EXACT'
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                شباهت {sup.similarityScore <= 1 ? Math.round(sup.similarityScore * 100) : Math.round(sup.similarityScore)}٪
                              </span>
                            </div>
                            <div className="text-[var(--text-secondary)] truncate">{sup.productName}</div>
                            <div className="flex items-center justify-between text-[var(--text-muted)] tabular-nums">
                              <span>خرید: {formatToman(sup.purchasePrice)}</span>
                              <span>موجودی: {sup.estimatedStock} عدد</span>
                              <span>ارسال: {sup.leadTimeHours}س</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Smart Actionable Strategy Advisor for Similar Products */}
                      {finding.matchStatus === 'SIMILAR_SUPPLIER' &&
                        finding.similarStrategyAdvice &&
                        finding.similarStrategyAdvice.length > 0 && (
                          <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-2">
                            <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                              <Lightbulb className="w-3.5 h-3.5" />
                              <span>پیشنهاد تصمیم‌گیری گُردیه برای این کالای مشابه:</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                              {finding.similarStrategyAdvice.map((adv) => (
                                <div
                                  key={adv.strategyCode}
                                  className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1 text-[11px]"
                                >
                                  <div className="font-bold text-[var(--text-main)]">{adv.headlineFa}</div>
                                  <p className="text-[var(--text-secondary)] leading-relaxed">{adv.explanationFa}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  {finding.matchStatus === 'NO_SUPPLIER' && onNavigateTab && (
                    <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>در لیست تأمین‌کنندگان فعلی کالایی با این عنوان پیدا نشد.</span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('suppliers')}
                        className="text-[var(--accent-primary)] font-bold hover:underline cursor-pointer"
                      >
                        افزودن یا بررسی تأمین‌کننده جدید ←
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Direct Single-Product URL Import Modal */}
      {urlImportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            ref={urlImportDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="ایمپورت مستقیم یک محصول با لینک"
            onSubmit={(e) => void handleImportByUrl(e)}
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3 className="text-sm font-bold">ایمپورت مستقیم یک محصول با لینک</h3>
              </div>
              <button type="button" onClick={() => setUrlImportModalOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              لینک مستقیم صفحه کالا را وارد کنید تا مشخصات استخراج، با تأمین‌کنندگان تطبیق داده شود و بلافاصله امکان بازتولید متن گُردیه و ایمپورت (موجود یا به‌زودی) برایتان باز شود.
            </p>

            <div className="space-y-1">
              <label className="text-xs font-bold block">لینک صفحه محصول</label>
              <input
                type="url"
                required
                dir="ltr"
                aria-label="لینک مستقیم صفحه محصول"
                       value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://example.com/product/..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold block">دسته‌بندی پیشنهادی</label>
                <input
                  type="text"
                  aria-label="دسته‌بندی پیشنهادی محصول"
                       value={directCategory}
                  onChange={(e) => setDirectCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">
                  قیمت مرجع دلخواه (واحد بر اساس سایت مرجع)
                </label>
                <p className="text-[10px] text-[var(--text-muted)]">سایت ایرانی: تومان؛ سایت خارجی: دلار؛ ارز صریح صفحه در اولویت است.</p>
                <input
                  type="text"
                  dir="ltr"
                  aria-label="قیمت مرجع دلخواه محصول با واحد ارز سایت مرجع"
                       value={directPrice}
                  onChange={(e) => setDirectPrice(e.target.value)}
                  placeholder="مثلاً 3500000 یا 49.99"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold block">
                {urlBlockedHint
                  ? 'عنوان محصول (به‌خاطر محدودیت ربات سایت مقصد، عنوان را وارد کنید)'
                  : 'عنوان جایگزین یا کمکی (اختیاری - اگر سایت ضدربات بود وارد کنید)'}
              </label>
              <input
                type="text"
                required={urlBlockedHint}
                aria-label="عنوان جایگزین یا کمکی محصول"
                       value={directTitle}
                onChange={(e) => setDirectTitle(e.target.value)}
                placeholder="مثلاً: اسپیکر بلوتوثی قابل حمل انکر Soundcore 3"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={directAutoRewrite}
                onChange={(e) => setDirectAutoRewrite(e.target.checked)}
              />
              <span>اگر هوش مصنوعی فعال است، بلافاصله متن غیرتکراری گُردیه هم تولید شود</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setUrlImportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={urlImporting}
                className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {urlImporting ? 'در حال استخراج و تطبیق...' : 'بررسی لینک و ورود'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Source Import Modal */}
      {bulkImportOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div ref={bulkImportDialogRef} role="dialog" aria-modal="true" aria-label="ورود گروهی منابع دیده‌بان" className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-4xl p-4 sm:p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">ورود گروهی منابع بازار</h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">فایل XLSX یا CSV را انتخاب کن؛ پیش‌نمایش قبل از ثبت نمایش داده می‌شود.</p>
              </div>
              <button type="button" onClick={() => setBulkImportOpen(false)} aria-label="بستن" className="p-2 rounded-lg hover:bg-[var(--bg-card)]"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={downloadWatchlistTemplate} className="px-3 py-2 rounded-lg border border-[var(--border-color)] text-xs font-bold inline-flex items-center gap-2">
                <Download className="w-3.5 h-3.5" /> دانلود قالب Excel و فهرست منتخب
              </button>
              <button type="button" onClick={() => void handleUseStarterSources()} disabled={bulkImporting} className="px-3 py-2 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60">
                <Plus className="w-3.5 h-3.5" /> افزودن منابع منتخب ایران و جهان
              </button>
            </div>
            <label className="block rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-card)] p-4 text-center cursor-pointer">
              <Upload className="w-5 h-5 mx-auto mb-2 text-[var(--accent-text)]" />
              <span className="block text-xs font-bold">انتخاب فایل XLSX یا CSV</span>
              <span className="block mt-1 text-[11px] text-[var(--text-muted)]">حداکثر ۳۰۰ ردیف؛ ستون‌های name و siteUrl الزامی‌اند.</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void handleBulkFileChange(e)} className="sr-only" />
            </label>
            {bulkImportFilename && <p className="text-[11px] text-[var(--text-muted)]">فایل انتخاب‌شده: {bulkImportFilename}</p>}
            {bulkImportRows.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <strong>{bulkImportRows.length} ردیف برای بررسی</strong>
                  <span className="text-[var(--text-muted)]">ردیف‌های تکراری با دامنه و نوع منبع ادغام می‌شوند.</span>
                </div>
                <div className="max-h-64 overflow-auto rounded-lg border border-[var(--border-color)]">
                  <table className="w-full text-[11px] text-right">
                    <thead className="sticky top-0 bg-[var(--bg-card)]">
                      <tr><th className="p-2">منبع</th><th className="p-2">نوع</th><th className="p-2">آدرس</th><th className="p-2">دسته</th><th className="p-2">فعال</th></tr>
                    </thead>
                    <tbody>
                      {bulkImportRows.slice(0, 12).map((row, index) => (
                        <tr key={index} className="border-t border-[var(--border-color)]">
                          <td className="p-2">{String(row.name || "—")}</td>
                          <td className="p-2">{String(row.sourceType || "GENERAL_STORE")}</td>
                          <td className="p-2 max-w-[210px] truncate" dir="ltr">{String(row.siteUrl || "")}</td>
                          <td className="p-2">{String(row.categoryLabel || "—")}</td>
                          <td className="p-2">{String(row.enabled || "FALSE")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {bulkImportRows.length > 12 && <p className="text-[10px] text-[var(--text-muted)]">۱۲ ردیف نخست از {bulkImportRows.length} ردیف نمایش داده شده است.</p>}
              </div>
            )}
            <div className="rounded-lg bg-[var(--bg-card)] p-3 text-[11px] text-[var(--text-muted)] leading-6">
              منابع پیش‌فرض غیرفعال وارد می‌شوند. قبل از فعال‌سازی، دسترسی و کیفیت استخراج هر سایت را بررسی کن.
            </div>
            <div className="flex justify-end gap-2 border-t border-[var(--border-color)] pt-3">
              <button type="button" onClick={() => setBulkImportOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-bold">بستن</button>
              <button type="button" onClick={() => void handleImportPreview()} disabled={!bulkImportRows.length || bulkImporting} className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold disabled:opacity-50">
                {bulkImporting ? "در حال اعتبارسنجی و ثبت..." : "تأیید و ثبت منابع"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Target Modal */}
      {targetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            ref={targetDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={editingTargetId ? 'ویرایش سایت دیده‌بان' : 'افزودن سایت یا دسته‌بندی به دیده‌بان'}
            onSubmit={(e) => void handleSaveTarget(e)}
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold">
                {editingTargetId ? 'ویرایش سایت دیده‌بان' : 'افزودن سایت / دسته‌بندی به دیده‌بان'}
              </h3>
              <button type="button" onClick={() => setTargetModalOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold block">نام سایت / منبع</label>
                <input
                  type="text"
                  required
                  aria-label="نام سایت یا منبع دیده‌بان"
                       value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  placeholder="مثلاً: دیجی‌کالا — پرفروش دیجیتال"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">دامنه یا لینک اصلی سایت</label>
                <input
                  type="url"
                  required
                  dir="ltr"
                  aria-label="نشانی وب‌سایت دیده‌بان"
                       value={targetSiteUrl}
                  onChange={(e) => setTargetSiteUrl(e.target.value)}
                  placeholder="https://example.com/bestsellers"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold block">نوع منبع</label>
                <select
                  aria-label="نوع منبع دیده‌بان"
                  value={targetSourceType}
                  onChange={(e) => setTargetSourceType(e.target.value as WatchlistSourceType)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                >
                  <option value="MARKETPLACE">مارکت‌پلیس</option>
                  <option value="SPECIALTY_STORE">فروشگاه تخصصی</option>
                  <option value="PRICE_COMPARISON">مقایسه قیمت</option>
                  <option value="OFFICIAL_BRAND">برند رسمی</option>
                  <option value="GENERAL_STORE">فروشگاه عمومی</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold block">محدوده پایش</label>
                <select
                  aria-label="دامنه پایش سایت دیده‌بان"
                       value={targetScope}
                  onChange={(e) => setTargetScope(e.target.value === 'FULL_SITE' ? 'FULL_SITE' : 'CATEGORIES')}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                >
                  <option value="CATEGORIES">دسته‌بندی یا صفحات خاص</option>
                  <option value="FULL_SITE">کل سایت</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">بازه زمانی اجرای خودکار</label>
                <select
                  aria-label={"بازه زمانی اجرای خودکار دیده‌بان"}
                  value={SCHEDULE_PRESETS.some((p) => p.minutes === targetScheduleMinutes) ? targetScheduleMinutes : 'custom'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'custom') setTargetScheduleMinutes(Number(val));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                >
                  {SCHEDULE_PRESETS.map((p) => (
                    <option key={p.minutes} value={p.minutes}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">سفارشی (دقیقه)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">دقیقه سفارشی / سقف استخراج</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={5}
                    max={43200}
                    aria-label="فاصله زمانی اجرای پایش"
                       value={targetScheduleMinutes}
                    onChange={(e) => setTargetScheduleMinutes(Number(e.target.value || 60))}
                    title="بازه به دقیقه"
                    className="w-1/2 px-2.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    min={1}
                    max={40}
                    aria-label="حداکثر تعداد محصول برای استخراج"
                       value={targetMaxItems}
                    onChange={(e) => setTargetMaxItems(Number(e.target.value || 15))}
                    title="سقف محصول در هر اسکن"
                    className="w-1/2 px-2.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs tabular-nums"
                  />
                </div>
              </div>
            </div>

            {targetScope === 'CATEGORIES' && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold">لینک دسته‌بندی‌ها (می‌توانید چند دسته وارد کنید)</label>
                  <button
                    type="button"
                    onClick={() =>
                      setTargetCategoryRows((prev) => [
                        ...prev,
                        { id: `cat_${Date.now()}_${prev.length}`, label: `دسته ${prev.length + 1}`, url: '' },
                      ])
                    }
                    className="text-xs text-[var(--accent-primary)] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>افزودن دسته</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {targetCategoryRows.map((row, idx) => (
                    <div key={row.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`عنوان دسته هدف ${idx + 1}`}
                       value={row.label}
                        onChange={(e) =>
                          setTargetCategoryRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                          )
                        }
                        placeholder="نام دسته"
                        className="w-1/3 px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                      />
                      <input
                        type="url"
                        dir="ltr"
                        aria-label={`نشانی دسته هدف ${idx + 1}`}
                       value={row.url}
                        onChange={(e) =>
                          setTargetCategoryRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, url: e.target.value } : r))
                          )
                        }
                        placeholder="https://example.com/category/..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                      />
                      {targetCategoryRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTargetCategoryRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={targetEnabled}
                onChange={(e) => setTargetEnabled(e.target.checked)}
              />
              <span>پایش خودکار طبق زمان‌بندی فعال باشد</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setTargetModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={savingTarget}
                className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingTarget ? 'در حال ذخیره...' : 'ذخیره سایت دیده‌بان'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Paste / Link Ingest Modal */}
      {ingestTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            ref={ingestDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`ثبت دستی فهرست پرفروش‌های ${ingestTarget?.name || ''}`}
            onSubmit={(e) => void handleSubmitManualIngest(e)}
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <h3 className="text-sm font-bold">ثبت دستی لیست پرفروش‌ها — {ingestTarget.name}</h3>
              <button type="button" onClick={() => setIngestTarget(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              اگر سایت مرجع محدودیت ضدربات دارد یا فهرست پرفروش‌ها را آماده دارید، هر محصول را در یک خط با قالب{' '}
              <span className="font-mono text-[var(--accent-primary)]">عنوان | قیمت با واحد منبع | لینک | دسته</span>{' '}
              وارد کنید. قیمت سایت ایرانی را به تومان و قیمت سایت خارجی را به دلار وارد کنید؛ برای شفافیت می‌توانید واحد را هم بنویسید، مثل{' '}
              <span className="font-mono">1,850,000 تومان</span> یا <span className="font-mono">49.99 USD</span>.
            </p>

            <input
              type="text"
              aria-label="دسته‌بندی پیش‌فرض فهرست دستی"
                       value={ingestDefaultCategory}
              onChange={(e) => setIngestDefaultCategory(e.target.value)}
              placeholder="دسته‌بندی پیش‌فرض"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
            />

            <textarea
              required
              rows={6}
              aria-label="فهرست دستی محصولات، هر محصول در یک خط"
                       value={ingestRawText}
              onChange={(e) => setIngestRawText(e.target.value)}
              placeholder={'پاوربانک انکر ۲۰۰۰۰ میلی‌آمپر | 2850000 تومان | https://shop.ir/p1 | پاوربانک\nUSB-C Travel Hub | 49.99 USD | https://store.example.com/p2 | گجت'}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs leading-relaxed"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIngestTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={ingesting}
                className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {ingesting ? 'در حال ثبت...' : 'ثبت و تطبیق با تأمین‌کنندگان'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Editorial Rewrite & Import Drawer */}
      {editingFinding && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div ref={rewriteDialogRef} role="dialog" aria-modal="true" aria-label="بازنویسی اختصاصی گُردیه و آماده‌سازی پیش‌نویس برای تأیید مدیر" className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-2xl p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>بازنویسی اختصاصی گُردیه و آماده‌سازی پیش‌نویس برای تأیید مدیر</span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  منبع مرجع: {editingFinding.sourceTitle}
                </p>
              </div>
              <button type="button" onClick={() => setEditingFinding(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>عنوان و توضیحات نباید عیناً کپی سایت مرجع باشد؛ پیش از ایمپورت با AI یا دستی بازنویسی کنید.</span>
              </div>
              <button
                type="button"
                onClick={() => void handleRewriteFinding(editingFinding, true)}
                disabled={rewritingId === editingFinding.id}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] font-bold text-[11px] shrink-0 flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{rewritingId === editingFinding.id ? 'در حال تولید...' : 'بازتولید با AI'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold block">عنوان اختصاصی گُردیه</label>
                <input
                  type="text"
                  aria-label="عنوان فارسی محصول برای انتشار"
                       value={draftState.title}
                  onChange={(e) => setDraftState((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="مثلاً: پاوربانک ۲۰۰۰۰ انکر — بررسی و تست‌شده در گُردیه"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">نام انگلیسی / مدل</label>
                <input
                  type="text"
                  dir="ltr"
                  aria-label="عنوان انگلیسی محصول"
                       value={draftState.titleEn}
                  onChange={(e) => setDraftState((prev) => ({ ...prev, titleEn: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">دسته‌بندی فروشگاه</label>
                <input
                  type="text"
                  aria-label="دسته‌بندی نهایی محصول"
                       value={draftState.category}
                  onChange={(e) => setDraftState((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">قیمت فروش پیشنهادی (تومان)</label>
                <input
                  type="number"
                  min={0}
                  aria-label="قیمت پیشنهادی فروش محصول به تومان"
                       value={draftState.suggestedRetailPrice || 0}
                  onChange={(e) =>
                    setDraftState((prev) => ({ ...prev, suggestedRetailPrice: Number(e.target.value || 0) }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold block">توضیحات بازتولید‌شده (لحن صادقانه و کاربردی گُردیه)</label>
              <textarea
                rows={4}
                aria-label="توضیحات اختصاصی محصول"
                       value={draftState.description}
                onChange={(e) => setDraftState((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="توضیح کاربردی درباره کیفیت ساخت، کاربرد واقعی و ارزش خرید محصول بنویسید..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold block">ویژگی‌های کلیدی (هر خط یک مورد)</label>
                <textarea
                  rows={3}
                  aria-label="ویژگی‌های کلیدی محصول، هر ویژگی در یک خط"
                       value={keyFeaturesText}
                  onChange={(e) => setKeyFeaturesText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold block">محدودیت / برای چه کسی مناسب نیست؟</label>
                <textarea
                  rows={3}
                  aria-label="موارد نامناسب برای استفاده از محصول"
                       value={draftState.notSuitableFor}
                  onChange={(e) => setDraftState((prev) => ({ ...prev, notSuitableFor: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                />
              </div>
            </div>

            {editingFinding.matchedSuppliers && editingFinding.matchedSuppliers.length > 0 && (
              <div className="space-y-1">
                <label className="text-xs font-bold block">تأمین‌کننده منتخب برای ایمپورت موجود</label>
                <select
                  aria-label="تأمین‌کننده انتخاب‌شده برای محصول"
                       value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs"
                >
                  {editingFinding.matchedSuppliers.map((sup, i) => (
                    <option key={`${sup.supplierId}-${i}`} value={sup.supplierId}>
                      {sup.supplierName} — {sup.productName} | خرید: {formatToman(sup.purchasePrice)} | موجودی:{' '}
                      {sup.estimatedStock} عدد
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                className="px-4 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-xs font-bold cursor-pointer"
              >
                ذخیره پیش‌نویس
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleImportFinding(
                      editingFinding,
                      'COMING_SOON',
                      buildDraftPayload(),
                      selectedSupplierId
                    )
                  }
                  disabled={importingId === editingFinding.id}
                  className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>ساخت پیش‌نویس «به‌زودی»</span>
                </button>

                {editingFinding.matchedSuppliers && editingFinding.matchedSuppliers.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleImportFinding(
                        editingFinding,
                        'IN_STOCK',
                        buildDraftPayload(),
                        selectedSupplierId
                      )
                    }
                    disabled={importingId === editingFinding.id}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>ذخیره پیش‌نویس موجودی‌دار</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
