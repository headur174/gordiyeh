import React, { useState } from 'react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { BusinessRule, AutomationMatrix, AutomationLevel } from '../types';
import { 
  ShieldCheck, 
  Sliders, 
  Plus, 
  Check, 
  AlertOctagon, 
  SlidersHorizontal,
  Bot,
  UserCheck,
  Hand,
  Settings2,
  Trash2
} from 'lucide-react';

interface RuleEngineViewProps {
  rules: BusinessRule[];
  automationMatrix: AutomationMatrix;
  automationMatrixStatus: { state: 'idle' | 'saving' | 'saved' | 'error'; message: string };
  canEdit: boolean;
  onUpdateRuleThreshold: (ruleId: string, newThreshold: number) => Promise<boolean>;
  onToggleRule: (ruleId: string) => Promise<boolean>;
  onUpdateAutomationMatrix: (module: keyof AutomationMatrix, level: AutomationLevel) => Promise<boolean>;
  onAddNewRule: (newRule: Omit<BusinessRule, 'id'>) => Promise<boolean>;
  onDeleteRule?: (ruleId: string) => void;
}

export const RuleEngineView: React.FC<RuleEngineViewProps> = ({
  rules,
  automationMatrix,
  automationMatrixStatus,
  canEdit,
  onUpdateRuleThreshold,
  onToggleRule,
  onUpdateAutomationMatrix,
  onAddNewRule,
}) => {
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [tempThreshold, setTempThreshold] = useState<number>(0);
  const [savingActionKey, setSavingActionKey] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Add rule modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newRuleNameFa, setNewRuleNameFa] = useState('');
  const [newRuleCategory, setNewRuleCategory] = useState<BusinessRule['category']>('PRICING');
  const [newRuleDesc, setNewRuleDesc] = useState('');
  const [newRuleVal, setNewRuleVal] = useState<number>(20);
  const [newRuleUnit, setNewRuleUnit] = useState('%');
  const [newRuleAction, setNewRuleAction] = useState<BusinessRule['action']>('APPROVAL_QUEUE');
  const addRuleDialogRef = useModalAccessibility<HTMLFormElement>(isAddOpen, () => setIsAddOpen(false));

  const startEdit = (rule: BusinessRule) => {
    if (!canEdit) return;
    setEditingRuleId(rule.id);
    setTempThreshold(Number(rule.thresholdValue));
  };

  const saveEdit = async (ruleId: string) => {
    if (!canEdit || savingActionKey) return;
    if (!Number.isFinite(tempThreshold)) {
      setActionFeedback({ ok: false, text: 'مقدار آستانه معتبر نیست.' });
      return;
    }
    setSavingActionKey(ruleId);
    setActionFeedback(null);
    try {
      const saved = await onUpdateRuleThreshold(ruleId, tempThreshold);
      if (!saved) {
        setActionFeedback({ ok: false, text: 'ذخیره آستانه در سرور تأیید نشد؛ مقدار قبلی حفظ شد.' });
        return;
      }
      setEditingRuleId(null);
      setActionFeedback({ ok: true, text: 'آستانه قانون با موفقیت در سرور ذخیره شد.' });
    } catch {
      setActionFeedback({ ok: false, text: 'ذخیره آستانه با خطا روبه‌رو شد؛ مقدار قبلی حفظ شد.' });
    } finally {
      setSavingActionKey(null);
    }
  };

  const toggleRule = async (ruleId: string) => {
    if (!canEdit || savingActionKey) return;
    setSavingActionKey(ruleId);
    setActionFeedback(null);
    try {
      const saved = await onToggleRule(ruleId);
      setActionFeedback(saved
        ? { ok: true, text: 'وضعیت قانون در سرور ذخیره شد.' }
        : { ok: false, text: 'تغییر وضعیت قانون ذخیره نشد؛ وضعیت قبلی حفظ شد.' });
    } catch {
      setActionFeedback({ ok: false, text: 'تغییر وضعیت قانون ناموفق بود.' });
    } finally {
      setSavingActionKey(null);
    }
  };

  const updateAutomation = async (module: keyof AutomationMatrix, level: AutomationLevel) => {
    if (!canEdit || savingActionKey) return;
    setSavingActionKey(String(module));
    setActionFeedback(null);
    try {
      const saved = await onUpdateAutomationMatrix(module, level);
      if (!saved) setActionFeedback({ ok: false, text: 'ذخیره سطح سیاست در سرور تأیید نشد.' });
    } catch {
      setActionFeedback({ ok: false, text: 'ذخیره ماتریس سیاست‌ها ناموفق بود.' });
    } finally {
      setSavingActionKey(null);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || savingActionKey || !newRuleNameFa.trim()) return;

    setSavingActionKey('create_rule');
    setActionFeedback(null);
    try {
      const saved = await onAddNewRule({
        name: newRuleNameFa.trim(),
        nameFa: newRuleNameFa.trim(),
        category: newRuleCategory,
        conditionDescription: newRuleDesc || 'قانون سفارشی تعریف شده توسط ناظر سیستم',
        thresholdValue: newRuleVal,
        thresholdUnit: newRuleUnit,
        action: newRuleAction,
        actionFa: newRuleAction === 'AUTO_APPLY' ? 'اعمال خودکار' : 'انتقال به صف تأیید',
        isEnabled: true,
        isSystemCore: false,
      });
      if (!saved) {
        setActionFeedback({ ok: false, text: 'قانون جدید در سرور ذخیره نشد؛ هیچ قانون محلیِ موقتی ثبت نشد.' });
        return;
      }
      setIsAddOpen(false);
      setNewRuleNameFa('');
      setNewRuleDesc('');
      setActionFeedback({ ok: true, text: 'قانون جدید در سرور ذخیره شد.' });
    } catch {
      setActionFeedback({ ok: false, text: 'ثبت قانون جدید ناموفق بود.' });
    } finally {
      setSavingActionKey(null);
    }
  };

  const renderAutomationBadge = (level: AutomationLevel) => {
    switch (level) {
      case 'AUTOPILOT':
        return (
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35 flex items-center gap-1 shrink-0">
            <Bot className="w-3.5 h-3.5" />
            Auto · پیکربندی‌شده
          </span>
        );
      case 'COPILOT':
        return (
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35 flex items-center gap-1 shrink-0">
            <UserCheck className="w-3.5 h-3.5" />
            🟡 Copilot
          </span>
        );
      case 'MANUAL':
        return (
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35 flex items-center gap-1 shrink-0">
            <Hand className="w-3.5 h-3.5" />
            🔴 Manual
          </span>
        );
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[var(--accent-text)] shrink-0" />
            <h1 className="text-lg sm:text-xl font-black text-[var(--text-main)]">مدیریت پیکربندی قوانین تجاری</h1>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            تعریف و ذخیرهٔ قواعد و حدود تجاری. اجرای خودکار هر قانون فقط زمانی تضمین‌شده است که موتور ارزیابی و اجرا به آن متصل باشد.
          </p>
        </div>

        <button
          type="button"
          disabled={!canEdit || savingActionKey !== null}
          onClick={() => setIsAddOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-md transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          افزودن قانون کسب‌وکار جدید
        </button>
      </div>

      {!canEdit && <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">این بخش فقط‌خواندنی است. تغییر آستانه، وضعیت قوانین و ماتریس اتوماسیون به <code>rules.automation / EDIT</code> نیاز دارد.</div>}

      {actionFeedback && (
        <div role={actionFeedback.ok ? 'status' : 'alert'} className={`rounded-xl border p-3 text-xs ${actionFeedback.ok ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'}`}>
          {actionFeedback.text}
        </div>
      )}

      {/* Tri-Modal Automation Matrix Control (Autopilot / Copilot / Manual) */}
      <div className="p-4 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base font-bold text-[var(--text-main)]">
              ماتریس پیکربندی سطح اختیار (نه موتور اجرا)
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)]">تنظیم تفکیکی برای هر زیرسیستم</span>
        </div>

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          این گزینه‌ها فقط سطح سیاست ذخیره‌شده را مشخص می‌کنند. در نسخهٔ فعلی برای این شش ماژول، موتور زمان‌بندی/ارزیابی و اجرای خودکار به این ماتریس متصل نشده است؛ بنابراین انتخاب Auto یا Copilot به‌معنای اجرای واقعی خودکار نیست.
        </p>

        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">
          <strong>محدودیت اجرایی:</strong> ذخیره‌شدن این ماتریس فقط ثبت سیاست است و به‌تنهایی قیمت، موجودی، مسیریابی سفارش، تأمین‌کننده، کمپین یا بازپرداخت را اجرا نمی‌کند.
        </div>
        {automationMatrixStatus.message && (
          <div role={automationMatrixStatus.state === 'error' ? 'alert' : 'status'} className={`rounded-xl border p-3 text-xs leading-6 ${automationMatrixStatus.state === 'error' ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-muted)]'}`}>
            {automationMatrixStatus.message}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {[
            { key: 'pricing', title: 'قیمت‌گذاری و تخفیف‌ها', desc: 'تغییر قیمت بر اساس میانه رقبا و حاشیه سود' },
            { key: 'inventorySync', title: 'همگام‌سازی موجودی انبار', desc: 'بروزرسانی لحظه‌ای استوک تامین‌کنندگان' },
            { key: 'orderRouting', title: 'مسیریابی سفارشات عادی', desc: 'ارسال سفارشات کم‌ریسک به انبار تامین‌کننده' },
            { key: 'supplierSwitching', title: 'سوئیچ خودکار تأمین‌کننده', desc: 'تغییر به تامین‌کننده ثانویه هنگام ناموجودی' },
            { key: 'campaigns', title: 'کمپین‌ها و پروموشن‌ها', desc: 'طراحی تخفیف و بسته‌های مناسبتی' },
            { key: 'highValueRefunds', title: 'مرجوعی و استرداد وجه بزرگ', desc: 'تایید عودت وجه با مبالغ قابل توجه' },
          ].map((mod) => {
            const currentLevel = automationMatrix[mod.key as keyof AutomationMatrix];

            return (
              <div key={mod.key} className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <h3 className="text-sm font-bold text-[var(--text-main)]">{mod.title}</h3>
                    {renderAutomationBadge(currentLevel)}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{mod.desc}</p>
                </div>

                {/* Level selector buttons */}
                <div className="grid grid-cols-3 gap-1 bg-[var(--bg-main)] p-1 rounded-lg border border-[var(--border-color)] text-[11px]">
                  <button
                    type="button"
                    disabled={!canEdit || savingActionKey !== null || automationMatrixStatus.state === 'saving'}
                    onClick={() => void updateAutomation(mod.key as keyof AutomationMatrix, 'AUTOPILOT')}
                    className={`py-1 rounded font-semibold transition-colors cursor-pointer ${
                      currentLevel === 'AUTOPILOT' ? 'bg-emerald-600 text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit || savingActionKey !== null || automationMatrixStatus.state === 'saving'}
                    onClick={() => void updateAutomation(mod.key as keyof AutomationMatrix, 'COPILOT')}
                    className={`py-1 rounded font-semibold transition-colors cursor-pointer ${
                      currentLevel === 'COPILOT' ? 'bg-amber-600 text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    Copilot
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit || savingActionKey !== null || automationMatrixStatus.state === 'saving'}
                    onClick={() => void updateAutomation(mod.key as keyof AutomationMatrix, 'MANUAL')}
                    className={`py-1 rounded font-semibold transition-colors cursor-pointer ${
                      currentLevel === 'MANUAL' ? 'bg-rose-600 text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rules Table / Cards */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            فهرست قوانین و مقادیر آستانه قابل تنظیم (Configurable Rules)
          </h2>
          <span className="text-xs text-[var(--text-muted)]">{rules.length} قانون تعریف شده</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rules.map((rule) => {
            const isEditing = editingRuleId === rule.id;

            return (
              <div
                key={rule.id}
                className={`p-4 sm:p-5 rounded-2xl border transition-all ${
                  rule.isEnabled
                    ? 'bg-[var(--bg-surface)] border-[var(--border-color)] shadow-xs'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)] opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold">
                        {rule.category}
                      </span>
                      <h3 className="text-sm font-bold text-[var(--text-main)]">{rule.nameFa}</h3>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">
                      {rule.conditionDescription}
                    </p>
                  </div>

                  {/* Enable/Disable Toggle */}
                  <button
                    type="button"
                    disabled={!canEdit || savingActionKey !== null}
                    onClick={() => void toggleRule(rule.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                      rule.isEnabled
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40'
                        : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-color)]'
                    }`}
                    title={rule.isEnabled ? 'قانون فعال است' : 'قانون غیرفعال است'}
                  >
                    {rule.isEnabled ? 'فعال' : 'غیرفعال'}
                  </button>
                </div>

                {/* Threshold Configuration row */}
                <div className="pt-3 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--text-muted)]">مقدار آستانه:</span>
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={tempThreshold}
                          disabled={!canEdit}
                          onChange={(e) => setTempThreshold(Number(e.target.value))}
                          className="w-24 bg-[var(--bg-main)] border border-[var(--border-active)] rounded-lg px-2 py-1 text-xs text-[var(--text-main)] font-mono focus:outline-none"
                          autoFocus
                        />
                        <span className="text-xs text-[var(--text-muted)] font-bold">{rule.thresholdUnit}</span>
                        <button
                          type="button"
                          disabled={!canEdit || savingActionKey !== null}
                          onClick={() => void saveEdit(rule.id)}
                          className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        disabled={!canEdit}
                        onClick={() => startEdit(rule)}
                        className="group flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-color)] text-xs font-mono font-bold text-[var(--accent-text)] transition-colors cursor-pointer"
                        title="جهت ویرایش آستانه کلیک کنید"
                      >
                        <span>{rule.thresholdValue}</span>
                        <span>{rule.thresholdUnit}</span>
                        <Sliders className="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--text-main)] mr-1" />
                      </button>
                    )}
                  </div>

                  <div className="text-xs text-[var(--text-muted)] flex items-center gap-1">
                    <span>اقدام:</span>
                    <span className="font-semibold text-[var(--text-main)]">{rule.actionFa}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Custom Rule Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <form
            ref={addRuleDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="تعریف قانون جدید کسب‌وکار"
            onSubmit={handleCreateRule}
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4 text-[var(--text-main)]"
          >
            <h3 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
              <Plus className="w-5 h-5 text-[var(--accent-text)]" />
              تعریف قانون جدید کسب‌وکار
            </h3>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">عنوان قانون:</label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={newRuleNameFa}
                  onChange={(e) => setNewRuleNameFa(e.target.value)}
                  placeholder="مثال: سقف تخفیف عیدانه"
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">دسته‌بندی:</label>
                  <select
                    disabled={!canEdit}
                  value={newRuleCategory}
                    onChange={(e) => setNewRuleCategory(e.target.value as any)}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                  >
                    <option value="PRICING">قیمت‌گذاری (Pricing)</option>
                    <option value="INVENTORY">موجودی (Inventory)</option>
                    <option value="SUPPLIER">تأمین‌کننده (Supplier)</option>
                    <option value="ORDERS">سفارشات (Orders)</option>
                    <option value="RISK">ریسک (Risk)</option>
                    <option value="CAMPAIGN">کمپین (Campaign)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">نوع اقدام:</label>
                  <select
                    disabled={!canEdit}
                  value={newRuleAction}
                    onChange={(e) => setNewRuleAction(e.target.value as any)}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                  >
                    <option value="APPROVAL_QUEUE">انتقال به صف تأیید ناظر</option>
                    <option value="AUTO_APPLY">سیاست Auto (موتور اجرا متصل نیست)</option>
                    <option value="AUTO_UNPUBLISH">توقف انتشار کالا</option>
                    <option value="AUTO_FEATURE">برجسته‌سازی در ویترین</option>
                    <option value="LIMIT_SUPPLIER">محدودسازی تأمین‌کننده</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">مقدار آستانه:</label>
                  <input
                    type="number"
                    required
                    disabled={!canEdit}
                  value={newRuleVal}
                    onChange={(e) => setNewRuleVal(Number(e.target.value))}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-sm text-[var(--text-main)] font-mono focus:outline-none focus:border-[var(--border-active)]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">واحد:</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                  value={newRuleUnit}
                    onChange={(e) => setNewRuleUnit(e.target.value)}
                    placeholder="%, تومان, عدد"
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">شرح شرط و منطق اجرا:</label>
                <textarea
                  disabled={!canEdit}
                  value={newRuleDesc}
                  onChange={(e) => setNewRuleDesc(e.target.value)}
                  rows={2}
                  placeholder="اگر این شرط برقرار بود، چه تصمیمی اتخاذ گردد..."
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl p-2.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-main)] text-xs font-bold hover:bg-[var(--bg-card-hover)] cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={!canEdit || savingActionKey !== null}
                className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer"
              >
                ثبت و فعال‌سازی قانون
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
