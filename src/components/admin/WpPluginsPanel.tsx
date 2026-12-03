import React, { useState, useEffect, useCallback } from 'react';
import {
  Plug,
  Power,
  Search,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

export interface WpPluginItem {
  id: string;
  name: string;
  nameFa: string;
  category: 'STORE' | 'BUILDER' | 'SEO' | 'AI' | 'MARKETPLACE' | 'ACCESSIBILITY' | 'OPERATIONS';
  version: string;
  author: string;
  descriptionFa: string;
  enabled: boolean;
  requiredEnvVars?: string[];
  envConfigured?: boolean;
  settingsTab?: string;
}

interface WpPluginsPanelProps {
  onNavigateTab?: (tabId: string) => void;
  onPluginsUpdated?: (plugins: WpPluginItem[]) => void;
}

const CATEGORY_LABELS: Record<WpPluginItem['category'], string> = {
  STORE: 'فروشگاه و ووکامرس',
  BUILDER: 'طراحی و صفحه‌ساز',
  SEO: 'سئو و اسکیما',
  AI: 'هوش مصنوعی',
  MARKETPLACE: 'مارکت‌پلیس و شبکه اجتماعی',
  ACCESSIBILITY: 'دسترس‌پذیری',
  OPERATIONS: 'عملیات و اتوماسیون',
};

export const WpPluginsPanel: React.FC<WpPluginsPanelProps> = ({
  onNavigateTab,
  onPluginsUpdated,
}) => {
  const [plugins, setPlugins] = useState<WpPluginItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'NEEDS_ENV'>('ALL');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadPlugins = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/plugins');
      const data = await res.json();
      if (res.ok && Array.isArray(data.plugins)) {
        setPlugins(data.plugins);
        onPluginsUpdated?.(data.plugins);
      }
    } catch {
      setNotice({ ok: false, text: 'خطا در دریافت فهرست افزونه‌ها از سرور.' });
    } finally {
      setLoading(false);
    }
  }, [onPluginsUpdated]);

  useEffect(() => {
    void loadPlugins();
  }, [loadPlugins]);

  const handleTogglePlugin = async (plugin: WpPluginItem) => {
    setSavingId(plugin.id);
    setNotice(null);
    const nextEnabled = !plugin.enabled;
    try {
      const res = await fetch('/api/admin/plugins', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: plugin.id, enabled: nextEnabled }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'تغییر وضعیت افزونه انجام نشد.' });
        return;
      }
      if (Array.isArray(data.plugins)) {
        setPlugins(data.plugins);
        onPluginsUpdated?.(data.plugins);
      }
      setNotice({
        ok: true,
        text: `افزونه‌ی «${plugin.nameFa}» ${nextEnabled ? 'فعال' : 'غیرفعال'} شد.`,
      });
    } catch {
      setNotice({ ok: false, text: 'خطا در ذخیره وضعیت افزونه.' });
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkToggle = async (enableAll: boolean) => {
    setSavingId('__bulk__');
    try {
      const res = await fetch('/api/admin/plugins', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plugins: plugins.map((p) => ({
            id: p.id,
            enabled: p.id === 'woocommerce-core' ? true : enableAll,
          })),
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.plugins)) {
        setPlugins(data.plugins);
        onPluginsUpdated?.(data.plugins);
        setNotice({
          ok: true,
          text: enableAll
            ? 'تمام افزونه‌ها فعال شدند.'
            : 'تمام افزونه‌های جانبی (به‌جز هسته فروشگاه) غیرفعال شدند.',
        });
      }
    } finally {
      setSavingId(null);
    }
  };

  const filtered = plugins.filter((p) => {
    if (filter === 'ACTIVE' && !p.enabled) return false;
    if (filter === 'INACTIVE' && p.enabled) return false;
    if (filter === 'NEEDS_ENV' && p.envConfigured !== false) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.nameFa.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.descriptionFa.toLowerCase().includes(q)
    );
  });

  const activeCount = plugins.filter((p) => p.enabled).length;
  const inactiveCount = plugins.filter((p) => !p.enabled).length;
  const needsEnvCount = plugins.filter((p) => p.envConfigured === false).length;

  return (
    <div className="space-y-4 text-right font-sans">
      {/* WordPress Plugins Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-bold text-[var(--text-main)]">افزونه‌ها</h1>
          <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
            ({plugins.length} افزونه نصب‌شده)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingId === '__bulk__' || loading}
            onClick={() => void handleBulkToggle(true)}
            className="px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-main)] cursor-pointer whitespace-nowrap"
          >
            فعال‌سازی همه
          </button>
          <button
            type="button"
            disabled={savingId === '__bulk__' || loading}
            onClick={() => void handleBulkToggle(false)}
            className="px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer whitespace-nowrap"
          >
            غیرفعال کردن افزونه‌های جانبی
          </button>
          <button
            type="button"
            onClick={() => void loadPlugins()}
            className="px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] text-xs text-[var(--text-main)] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>بروزرسانی</span>
          </button>
        </div>
      </div>

      {/* Autopilot explanation callout */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] px-4 py-3 text-xs text-[var(--text-secondary)] leading-relaxed flex flex-wrap items-center justify-between gap-3">
        <div>
          <strong className="text-[var(--text-main)]">راهنمای سریع اتوپایلوت و افزونه‌ها:</strong>{' '}
          «اتوپایلوت» یعنی کارهای روتین و کم‌ریسک (مثل ارجاع سفارش عادی به انبار، یا تغییر قیمت تا سقف قانون مصوب) بدون معطلی خودکار انجام شوند؛ اما موارد پرریسک (مثل افت سود به زیر ۱۸٪ یا سفارش بالای ۵ میلیون) حتماً برای تایید شما در «صف تأیید ناظر» متوقف می‌شوند. هر افزونه را می‌توانید در جدول زیر روشن یا خاموش کنید.
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            notice.ok
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-400'
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* WordPress Status Tabs + Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1 text-[var(--text-muted)]">
          {[
            { id: 'ALL' as const, label: 'همه', count: plugins.length },
            { id: 'ACTIVE' as const, label: 'فعال', count: activeCount },
            { id: 'INACTIVE' as const, label: 'غیرفعال', count: inactiveCount },
            { id: 'NEEDS_ENV' as const, label: 'نیازمند تنظیم کلید در سرور', count: needsEnvCount },
          ].map((tab, i) => (
            <React.Fragment key={tab.id}>
              {i > 0 && <span className="text-[var(--border-color)]">|</span>}
              <button
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2 py-1 rounded cursor-pointer transition-colors ${
                  filter === tab.id
                    ? 'font-bold text-[var(--text-main)]'
                    : 'hover:text-[var(--text-main)]'
                }`}
              >
                {tab.label} <span className="font-mono tabular-nums">({tab.count})</span>
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در افزونه‌های نصب‌شده..."
            className="w-full pr-9 pl-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]"
          />
        </div>
      </div>

      {/* WordPress Classic Plugins Table */}
      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-right text-xs">
            <thead>
              <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[var(--text-muted)]">
                <th className="py-3 px-4 font-bold w-64">افزونه</th>
                <th className="py-3 px-4 font-bold">توضیحات و کارکرد</th>
                <th className="py-3 px-4 font-bold w-44">وضعیت اتصال</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {loading ? (
                <tr>
                  <td colSpan={3} className="py-10 text-center text-[var(--text-muted)]">
                    در حال بارگذاری افزونه‌ها...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-10 text-center text-[var(--text-muted)]">
                    افزونه‌ای با این فیلتر یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((plugin) => (
                  <tr
                    key={plugin.id}
                    className={`transition-colors ${
                      plugin.enabled
                        ? 'bg-[var(--accent-soft)]/25 hover:bg-[var(--accent-soft)]/40'
                        : 'hover:bg-[var(--bg-main)]'
                    }`}
                  >
                    {/* Plugin Title & WordPress Row Actions */}
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-start gap-2">
                        <Plug
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            plugin.enabled ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <div className="space-y-1.5">
                          <div className="font-bold text-[var(--text-main)]">{plugin.nameFa}</div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)]">{plugin.name}</div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                            <button
                              type="button"
                              disabled={savingId === plugin.id}
                              onClick={() => void handleTogglePlugin(plugin)}
                              className={`font-bold cursor-pointer hover:underline ${
                                plugin.enabled
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {savingId === plugin.id
                                ? 'در حال اعمال...'
                                : plugin.enabled
                                ? 'غیرفعال‌سازی'
                                : 'فعال‌سازی'}
                            </button>
                            {plugin.settingsTab && onNavigateTab && (
                              <>
                                <span className="text-[var(--border-color)]">|</span>
                                <button
                                  type="button"
                                  onClick={() => onNavigateTab(plugin.settingsTab!)}
                                  className="text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Sliders className="w-3 h-3" />
                                  <span>تنظیمات</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Description & Meta */}
                    <td className="py-3.5 px-4 align-top space-y-1.5">
                      <p className="text-[var(--text-secondary)] leading-relaxed">{plugin.descriptionFa}</p>
                      <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-2">
                        <span>نسخه {plugin.version}</span>
                        <span aria-hidden="true">·</span>
                        <span>توسعه‌دهنده: {plugin.author}</span>
                        <span aria-hidden="true">·</span>
                        <span>دسته: {CATEGORY_LABELS[plugin.category]}</span>
                      </div>
                    </td>

                    {/* Operational Status + Switch Button */}
                    <td className="py-3.5 px-4 align-top space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold ${
                            plugin.enabled
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {plugin.enabled ? 'روشن و فعال' : 'خاموش'}
                        </span>
                        <button
                          type="button"
                          disabled={savingId === plugin.id}
                          onClick={() => void handleTogglePlugin(plugin)}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                            plugin.enabled
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-[var(--bg-main)] border border-[var(--border-color)] text-[var(--text-main)] hover:border-[var(--border-active)]'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{plugin.enabled ? 'روشن' : 'خاموش'}</span>
                        </button>
                      </div>

                      {plugin.requiredEnvVars && plugin.requiredEnvVars.length > 0 && (
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          {plugin.envConfigured
                            ? `متغیر سرور آماده (${plugin.requiredEnvVars[0]})`
                            : `نیازمند تنظیم ${plugin.requiredEnvVars[0]} روی سرور`}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
