import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Save,
  ShieldCheck,
  Server,
} from 'lucide-react';

interface AiProviderItem {
  id: string;
  name: string;
  nameFa: string;
  envVarName: string;
  models: string[];
  defaultModel: string;
  regionNote: string;
  configured: boolean;
  enabled: boolean;
  selectedModel: string;
}

interface AiRoutingConfig {
  enabledProviderIds: string[];
  priorityOrder: string[];
  selectedModels: Record<string, string>;
  taskRouting: Record<'chat' | 'content' | 'seo' | 'code_studio', string[]>;
  fallbackToLocalHeuristic: boolean;
}

const TASK_LABELS: Array<{ key: keyof AiRoutingConfig['taskRouting']; label: string }> = [
  { key: 'chat', label: 'دستیار مدیر و چت پشتیبانی' },
  { key: 'content', label: 'نگارش متن و محصول' },
  { key: 'seo', label: 'تحلیل و بهینه‌سازی سئو' },
  { key: 'code_studio', label: 'بخش‌ساز و تولید کد' },
];

export const MultiAiRouterPanel: React.FC = () => {
  const [providers, setProviders] = useState<AiProviderItem[]>([]);
  const [config, setConfig] = useState<AiRoutingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchAiProviders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/ai-providers');
      const data = await res.json();
      if (res.ok && data.config && Array.isArray(data.providers)) {
        setConfig(data.config);
        setProviders(data.providers);
      }
    } catch {
      setFeedback({ ok: false, text: 'خطا در دریافت وضعیت موتورهای هوش مصنوعی.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAiProviders();
  }, [fetchAiProviders]);

  const toggleProviderEnabled = (id: string) => {
    if (!config) return;
    const exists = config.enabledProviderIds.includes(id);
    const enabledProviderIds = exists
      ? config.enabledProviderIds.filter((item) => item !== id)
      : [...config.enabledProviderIds, id];
    setConfig({ ...config, enabledProviderIds });
    setProviders((prev) =>
      prev.map((p) => (p.id === id ? { ...p, enabled: !exists } : p))
    );
  };

  const movePriority = (index: number, dir: -1 | 1) => {
    if (!config) return;
    const target = index + dir;
    if (target < 0 || target >= config.priorityOrder.length) return;
    const nextOrder = [...config.priorityOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    setConfig({ ...config, priorityOrder: nextOrder });
    setProviders((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      return nextOrder.map((id) => byId.get(id)!).filter(Boolean);
    });
  };

  const changeModel = (id: string, model: string) => {
    if (!config) return;
    setConfig({
      ...config,
      selectedModels: { ...config.selectedModels, [id]: model },
    });
    setProviders((prev) =>
      prev.map((p) => (p.id === id ? { ...p, selectedModel: model } : p))
    );
  };

  const toggleTaskProvider = (
    task: keyof AiRoutingConfig['taskRouting'],
    providerId: string
  ) => {
    if (!config) return;
    const currentList = config.taskRouting[task] || [];
    const nextList = currentList.includes(providerId)
      ? currentList.filter((id) => id !== providerId)
      : [...currentList, providerId];
    setConfig({
      ...config,
      taskRouting: { ...config.taskRouting, [task]: nextList },
    });
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/ai-providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data?.error || 'ذخیره تنظیمات روتر هوش مصنوعی ناموفق بود.' });
        return;
      }
      if (data.config && Array.isArray(data.providers)) {
        setConfig(data.config);
        setProviders(data.providers);
      }
      setFeedback({
        ok: true,
        text: 'انتخاب چندگانه و اولویت پشتیبان موتورهای هوش مصنوعی ذخیره شد.',
      });
    } catch {
      setFeedback({ ok: false, text: 'خطا در ذخیره تنظیمات هوش مصنوعی.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4 shadow-sm text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-main)]">
              انتخاب چندگانه و اولویت موتورهای هوش مصنوعی (Multi-AI Router)
            </h3>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              امکان فعال‌سازی هم‌زمان چند سرویس‌دهنده (Gemini، GPT، Claude، OpenRouter و مدل محلی شبکه ملی) با سوییچ خودکار پشتیبان
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving || loading || !config}
          onClick={() => void handleSave()}
          className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] disabled:opacity-50 text-[#F7F3EA] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات هوش مصنوعی'}</span>
        </button>
      </div>

      {/* Security Architecture Note (why raw API keys live in server env vars) */}
      <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] leading-relaxed flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
        <div>
          <strong className="text-[var(--text-main)]">چرا کلید خام API در فرم مرورگر وارد نمی‌شود؟</strong>{' '}
          برای جلوگیری از افشای کلیدها در مرورگر، کلید سرویس‌ها (<span className="font-mono" dir="ltr">GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, OPENROUTER_API_KEY, LOCAL_AI_BASE_URL</span>) در تنظیمات محیطی سرور (Secrets / .env) نگهداری می‌شوند و از این بخش می‌توانید{' '}
          <strong className="text-[var(--text-main)]">به‌جای یک مورد، چندین موتور را هم‌زمان انتخاب کنید</strong>، مدل هر کدام را عوض کنید و ترتیب پشتیبان آن‌ها را بچینید.
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-400'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading || !config ? (
        <div className="py-8 text-center text-[var(--text-muted)]">در حال بارگذاری وضعیت موتورها...</div>
      ) : (
        <div className="space-y-5">
          {/* Provider Priority & Multi-Select Cards */}
          <div className="space-y-2.5">
            {providers.map((prov, index) => (
              <div
                key={prov.id}
                className={`p-3.5 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  prov.enabled
                    ? 'bg-[var(--bg-main)] border-[var(--border-active)]'
                    : 'bg-[var(--bg-main)]/60 border-[var(--border-color)] opacity-75'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={prov.enabled}
                    onChange={() => toggleProviderEnabled(prov.id)}
                    aria-label={`فعال‌سازی ${prov.nameFa}`}
                    className="mt-1 rounded border-[var(--border-color)] cursor-pointer"
                  />
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        اولویت #{index + 1}
                      </span>
                      <span className="font-bold text-[var(--text-main)]">{prov.nameFa}</span>
                      <span
                        className={`text-[10px] font-bold inline-flex items-center gap-1 ${
                          prov.configured
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        <Server className="w-3 h-3" />
                        <span>
                          {prov.configured
                            ? `متصل (${prov.envVarName})`
                            : `تنظیم‌نشده روی سرور (${prov.envVarName})`}
                        </span>
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{prov.regionNote}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={prov.selectedModel}
                    onChange={(e) => changeModel(prov.id, e.target.value)}
                    aria-label={`مدل پیش‌فرض ${prov.nameFa}`}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)]"
                  >
                    {prov.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => movePriority(index, -1)}
                      className="p-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] disabled:opacity-30 cursor-pointer"
                      title="افزایش اولویت"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === providers.length - 1}
                      onClick={() => movePriority(index, 1)}
                      className="p-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] disabled:opacity-30 cursor-pointer"
                      title="کاهش اولویت"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Per-Task Multi-Selection Matrix */}
          <div className="pt-3 border-t border-[var(--border-color)] space-y-3">
            <div className="font-bold text-[var(--text-main)]">
              تخصیص چندگانه موتورها به هر بخش (برای هر بخش می‌توانید بیش از یک موتور انتخاب کنید)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {TASK_LABELS.map((task) => {
                const selectedList = config.taskRouting[task.key] || [];
                return (
                  <div
                    key={task.key}
                    className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2"
                  >
                    <div className="font-bold text-[var(--text-main)]">{task.label}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {providers.map((p) => {
                        const checked = selectedList.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => toggleTaskProvider(task.key, p.id)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                              checked
                                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold'
                                : 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                            }`}
                          >
                            {p.name.split(' ')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Local Rule Heuristic Fallback Toggle */}
          <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] cursor-pointer">
            <div>
              <div className="font-bold text-[var(--text-main)]">
                پشتیبان خودکار موتور قوانین محلی (در حالت آفلاین یا قطع اینترنت بین‌الملل)
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                اگر هیچ API ابری در دسترس نباشد، سیستم با الگوریتم بومی بدون وقفه پاسخ می‌دهد.
              </div>
            </div>
            <input
              type="checkbox"
              checked={config.fallbackToLocalHeuristic}
              onChange={(e) =>
                setConfig({ ...config, fallbackToLocalHeuristic: e.target.checked })
              }
              className="rounded border-[var(--border-color)]"
            />
          </label>
        </div>
      )}
    </div>
  );
};
