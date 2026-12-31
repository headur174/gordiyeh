import React, { useState } from 'react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { motion, AnimatePresence } from 'framer-motion';
import { ApprovalItem } from '../types';
import { 
  CheckCircle2, 
  XCircle, 
  Edit3, 
  BookmarkPlus, 
  AlertTriangle, 
  ShieldAlert, 
  Clock, 
  Info
} from 'lucide-react';

interface ApprovalQueueViewProps {
  approvals: ApprovalItem[];
  canApprove: boolean;
  canRememberRules: boolean;
  onApprove: (id: string) => Promise<boolean>;
  onReject: (id: string) => Promise<boolean>;
  onEditAndApprove: (
    id: string,
    values: { proposedRetailPrice: number; proposedAdBudgetDaily: number }
  ) => Promise<boolean>;
  onApproveAndRememberRule: (
    approval: ApprovalItem,
    newRuleName: string,
    newThreshold: number
  ) => Promise<boolean>;
}

export const ApprovalQueueView: React.FC<ApprovalQueueViewProps> = ({
  approvals,
  canApprove,
  canRememberRules,
  onApprove,
  onReject,
  onEditAndApprove,
  onApproveAndRememberRule,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'RECOMMENDED'>('ALL');

  const [editingItem, setEditingItem] = useState<ApprovalItem | null>(null);
  const [editRetailPrice, setEditRetailPrice] = useState<number>(0);
  const [editAdBudgetDaily, setEditAdBudgetDaily] = useState<number>(0);

  const [rememberRuleItem, setRememberRuleItem] = useState<ApprovalItem | null>(null);
  const [newRuleName, setNewRuleName] = useState<string>('');
  const [newRuleThreshold, setNewRuleThreshold] = useState<number>(25);

  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const editApprovalDialogRef = useModalAccessibility<HTMLDivElement>(Boolean(editingItem), () => setEditingItem(null));
  const rememberRuleDialogRef = useModalAccessibility<HTMLDivElement>(Boolean(rememberRuleItem), () => setRememberRuleItem(null));

  const filteredApprovals = approvals.filter((item) => {
    if (filter === 'ALL') return true;
    return item.priority === filter;
  });

  const runApprovalAction = async (
    id: string,
    action: () => Promise<boolean>,
    successMessage: string
  ): Promise<boolean> => {
    setActionBusyId(id);
    setActionFeedback(null);
    try {
      const saved = await action();
      if (!saved) {
        setActionFeedback({ ok: false, text: 'سرور انجام عملیات را تأیید نکرد؛ مورد از صف حذف نشده است.' });
        return false;
      }
      setActionFeedback({ ok: true, text: successMessage });
      return true;
    } catch {
      setActionFeedback({ ok: false, text: 'عملیات با خطای ارتباطی روبه‌رو شد؛ وضعیت نهایی را دوباره بررسی کنید.' });
      return false;
    } finally {
      setActionBusyId(null);
    }
  };

  const handleOpenEdit = (item: ApprovalItem) => {
    if (!canApprove || item.payload?.kind !== 'PRICE_AND_AD_SURGE') return;
    setEditingItem(item);
    setEditRetailPrice(Number(item.payload.proposedRetailPrice));
    setEditAdBudgetDaily(Number(item.payload.proposedAdBudgetDaily));
    setActionFeedback(null);
  };

  const handleOpenRememberRule = (item: ApprovalItem) => {
    if (!canRememberRules) return;
    setRememberRuleItem(item);
    setNewRuleName('سیاست بررسی دستی برای ' + item.productTitle.slice(0, 35));
    setNewRuleThreshold(item.category === 'ORDERS' ? 10000000 : 25);
    setActionFeedback(null);
  };

  const submitEdit = async () => {
    if (!editingItem || actionBusyId) return;
    if (
      !Number.isFinite(editRetailPrice) ||
      editRetailPrice < 10000 ||
      !Number.isFinite(editAdBudgetDaily) ||
      editAdBudgetDaily < 0
    ) {
      setActionFeedback({ ok: false, text: 'قیمت باید حداقل ۱۰٬۰۰۰ تومان و بودجه تبلیغات باید عددی نامنفی باشد.' });
      return;
    }
    const saved = await runApprovalAction(
      editingItem.id,
      () => onEditAndApprove(editingItem.id, {
        proposedRetailPrice: editRetailPrice,
        proposedAdBudgetDaily: editAdBudgetDaily,
      }),
      'قیمت و بودجه پیشنهادی پس از تأیید سرور ذخیره شدند.'
    );
    if (saved) setEditingItem(null);
  };

  const submitRememberRule = async () => {
    if (!rememberRuleItem || actionBusyId) return;
    if (!newRuleName.trim() || !Number.isFinite(newRuleThreshold) || newRuleThreshold < 0) {
      setActionFeedback({ ok: false, text: 'نام سیاست و آستانه معتبر وارد کنید.' });
      return;
    }
    const saved = await runApprovalAction(
      rememberRuleItem.id,
      () => onApproveAndRememberRule(rememberRuleItem, newRuleName.trim(), newRuleThreshold),
      'مورد فعلی تأیید شد و پیش‌نویس غیرفعال سیاست در سرور ذخیره شد.'
    );
    if (saved) setRememberRuleItem(null);
  };

  return (
    <div className="space-y-6">
      {/* Header and Filter Controls */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-[var(--bg-surface)] p-4 sm:p-5 rounded-2xl border border-[var(--border-color)] shadow-xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <h1 className="text-lg sm:text-xl font-black text-[var(--text-main)]">صف تأیید ناظر (Approval Queue)</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
              {approvals.filter(a => a.status === 'PENDING').length} مورد در انتظار
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            در این صف، پیشنهادهایی قرار می‌گیرند که پیش از هر اقدام نیازمند تصمیم صریح اپراتور مجاز هستند. ثبت تصمیم فقط پس از تأیید سرور قطعی می‌شود.
          </p>
        </div>

        {/* Priority Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--bg-card)] rounded-xl border border-[var(--border-color)] text-xs w-full lg:w-auto">
          <button
            id="filter-all"
            onClick={() => setFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              filter === 'ALL' ? 'bg-[var(--accent-primary)] text-[#F7F3EA] font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            همه موارد ({approvals.length})
          </button>
          <button
            id="filter-high"
            onClick={() => setFilter('HIGH')}
            className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              filter === 'HIGH' ? 'bg-rose-600 text-white font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            🔴 فوری / پرریسک
          </button>
          <button
            id="filter-medium"
            onClick={() => setFilter('MEDIUM')}
            className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              filter === 'MEDIUM' ? 'bg-amber-600 text-white font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            🟠 بررسی تصمیم
          </button>
          <button
            id="filter-recommended"
            onClick={() => setFilter('RECOMMENDED')}
            className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              filter === 'RECOMMENDED' ? 'bg-emerald-600 text-white font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            🟢 پیشنهادی
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div role={actionFeedback.ok ? 'status' : 'alert'} className={`rounded-xl border p-3 text-xs leading-6 ${actionFeedback.ok ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'}`}>
          {actionFeedback.text}
        </div>
      )}
      {!canApprove && (
        <div role="status" className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">
          این صف برای شما فقط‌خواندنی است. تأیید و رد به <code>catalog.manage / APPROVE</code> یا <code>orders.manager_approve / APPROVE</code> نیاز دارد.
        </div>
      )}

      {/* Approvals List with Framer Motion Entry / Exit & Layout Reflow */}
      <AnimatePresence mode="wait" initial={false}>
        {filteredApprovals.length === 0 ? (
          <motion.div
            key="empty-approval-queue"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.985 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="text-center py-16 px-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)]"
          >
            <CheckCircle2 className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto mb-3 opacity-80" />
            <h3 className="text-base font-bold text-[var(--text-main)]">صف تأیید خالی است</h3>
            <p className="text-xs text-[var(--text-muted)] mt-1 max-w-md mx-auto">
              در حال حاضر موردی برای تأیید انسانی ثبت نشده است. این وضعیت به‌معنای فعال‌بودن اجرای خودکار نیست؛ وضعیت موتور اجرا در بخش قوانین مشخص شده است.
            </p>
          </motion.div>
        ) : (
          <motion.div key="approval-queue-grid" className="grid grid-cols-1 gap-5" layout>
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredApprovals.map((item, idx) => {
                const isHigh = item.priority === 'HIGH';
                const isMedium = item.priority === 'MEDIUM';

                return (
                  <motion.div
                    key={item.id}
                    id={`approval-card-${item.id}`}
                    layout="position"
                    initial={{ opacity: 0, y: 18, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -48, scale: 0.96, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } }}
                    transition={{
                      duration: 0.26,
                      delay: Math.min(idx * 0.04, 0.16),
                      ease: [0.16, 1, 0.3, 1],
                      layout: { duration: 0.26, ease: [0.16, 1, 0.3, 1] },
                    }}
                    className={`rounded-2xl border transition-colors duration-200 overflow-hidden bg-[var(--bg-surface)] shadow-md ${
                      isHigh
                        ? 'border-rose-600/45'
                        : isMedium
                        ? 'border-amber-600/45'
                        : 'border-emerald-600/40'
                    }`}
                  >
                {/* Card Top Banner */}
                <div className={`px-4 sm:px-6 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                  isHigh
                    ? 'bg-rose-500/10 border-rose-500/30'
                    : isMedium
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : 'bg-emerald-500/10 border-emerald-500/30'
                }`}>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-black flex items-center gap-1.5 ${
                      isHigh
                        ? 'bg-rose-600 text-white'
                        : isMedium
                        ? 'bg-amber-500 text-[#182B22]'
                        : 'bg-emerald-600 text-white'
                    }`}>
                      {isHigh ? '🔴 High Priority' : isMedium ? '🟠 Needs Review' : '🟢 Recommended'}
                    </span>
                    <span className="text-xs text-[var(--text-main)] font-semibold">{item.actionType}</span>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {item.createdAt}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md font-mono font-bold ${
                      item.riskScore > 60
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)]'
                    }`}>
                      ریسک: {item.riskScore} / ۱۰۰
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-6 space-y-4">
                  {/* Product & Action Details */}
                  <div>
                    <span className="text-xs text-[var(--text-muted)] block mb-1">موضوع / کالا / سفارش:</span>
                    <h3 className="text-base sm:text-lg font-bold text-[var(--text-main)]">{item.productTitle}</h3>
                  </div>

                  {/* Reason */}
                  <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-400 block mb-1 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      علت ارجاع برای بررسی و تصمیم انسانی:
                    </span>
                    <p className="text-sm text-[var(--text-main)] leading-relaxed">{item.reason}</p>
                  </div>

                  {/* Current vs Proposed Values */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                      <span className="text-xs text-[var(--text-muted)] block mb-1">مقدار فعلی / وضعیت کنونی:</span>
                      <div className="text-sm font-semibold text-[var(--text-main)]">{item.currentValue}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-active)]">
                      <span className="text-xs text-[var(--accent-text)] font-bold block mb-1">مقدار پیشنهادی الگوریتم (Proposed):</span>
                      <div className="text-sm font-bold text-[var(--text-main)]">{item.proposedValue}</div>
                    </div>
                  </div>

                  {/* Evidence Breakdown */}
                  <div>
                    <span className="text-xs font-bold text-[var(--text-main)] block mb-2">
                      شواهد و دلایل ارزیابی (Evidence):
                    </span>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[var(--text-main)]">
                      {item.evidence.map((ev, idx) => (
                        <li key={idx} className="flex items-start gap-2 p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-color)]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] mt-1.5 flex-shrink-0" />
                          <span>{ev}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Expected Impact */}
                  <div className="flex items-start gap-2 text-xs text-[var(--text-main)] bg-teal-500/10 p-3 rounded-xl border border-teal-500/30">
                    <Info className="w-4 h-4 text-teal-700 dark:text-teal-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-teal-800 dark:text-teal-300 ml-1">تأثیر قابل انتظار (Expected Impact):</span>
                      {item.expectedImpact}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-3 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Approve Button */}
                      <motion.button
                        id={`btn-approve-${item.id}`}
                        whileTap={{ scale: 0.97 }}
                        disabled={!canApprove || actionBusyId === item.id}
                        onClick={() => void runApprovalAction(item.id, () => onApprove(item.id), 'تصمیم تأیید در سرور ثبت شد.')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {actionBusyId === item.id ? 'در حال ثبت…' : 'تأیید (Approve)'}
                      </motion.button>

                      {/* Reject Button */}
                      <motion.button
                        id={`btn-reject-${item.id}`}
                        whileTap={{ scale: 0.97 }}
                        disabled={!canApprove || actionBusyId === item.id}
                        onClick={() => void runApprovalAction(item.id, () => onReject(item.id), 'رد اقدام در سرور ثبت شد.')}
                        className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-600 border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        رد کردن (Reject)
                      </motion.button>

                      {/* Edit Button */}
                      {canApprove && item.payload?.kind === 'PRICE_AND_AD_SURGE' && <motion.button
                        id={`btn-edit-${item.id}`}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => handleOpenEdit(item)}
                        disabled={actionBusyId === item.id}
                        className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] font-medium text-xs sm:text-sm flex items-center gap-1.5 border border-[var(--border-color)] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Edit3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        ویرایش قیمت و بودجه
                      </motion.button>}
                    </div>

                    {/* Approve & Remember This Rule Button */}
                    {canRememberRules && <motion.button
                      id={`btn-remember-rule-${item.id}`}
                      whileTap={{ scale: 0.98 }}
                      disabled={actionBusyId === item.id}
                      onClick={() => handleOpenRememberRule(item)}
                      className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-md transition-all border border-[var(--border-active)] cursor-pointer"
                      title="ثبت یک سیاست ذخیره‌شده که همچنان به بررسی و تأیید انسانی نیاز دارد"
                    >
                      <BookmarkPlus className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>ثبت پیش‌نویس سیاست و تأیید مورد فعلی</span>
                    </motion.button>}
                  </div>
                </div>
              </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Modal */}
      <AnimatePresence>
      {editingItem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            ref={editApprovalDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="ویرایش پارامترهای قیمت و بودجه پیش از تأیید"
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-lg p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              ویرایش پارامتر قبل از صدور تأیید
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              این فرم فقط برای پیشنهادهای قیمت و بودجه‌ای که payload ساختاریافته دارند فعال است. هر دو مقدار به سرور ارسال و در دیتابیس اعمال می‌شوند.
            </p>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[var(--text-main)] block">مقدار نهایی اجرایی:</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs font-semibold text-[var(--text-main)]">قیمت نهایی (تومان)</span>
                  <input type="number" min={10000} step={1000} value={editRetailPrice} onChange={(e) => setEditRetailPrice(Number(e.target.value))} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl p-3 text-sm font-mono" />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-semibold text-[var(--text-main)]">بودجه تبلیغات روزانه (تومان)</span>
                  <input type="number" min={0} step={1000} value={editAdBudgetDaily} onChange={(e) => setEditAdBudgetDaily(Number(e.target.value))} className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl p-3 text-sm font-mono" />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-main)] text-xs font-bold hover:bg-[var(--bg-card-hover)] cursor-pointer"
              >
                انصراف
              </button>
              <button
                disabled={actionBusyId === editingItem.id}
                onClick={() => void submitEdit()}
                className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold cursor-pointer"
              >
                ثبت و تأیید مقادیر جدید
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Remember Rule Modal */}
      <AnimatePresence>
      {rememberRuleItem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            ref={rememberRuleDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="تأیید مورد و ثبت پیش‌نویس سیاست غیرفعال"
            className="bg-[var(--bg-surface)] border border-[var(--border-active)] rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5 text-[var(--text-main)]"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-active)] shrink-0">
                <BookmarkPlus className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--text-main)]">
                  تأیید مورد و ثبت پیش‌نویس سیاست غیرفعال
                </h3>
                <p className="text-xs text-[var(--accent-text)]">Approve & Remember This Rule</p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-xs space-y-1">
              <p className="font-bold text-[var(--text-main)]">مورد انتخابی: {rememberRuleItem.productTitle}</p>
              <p className="text-[var(--text-muted)]">این مورد فقط به‌صورت پیش‌نویس غیرفعال در فهرست قوانین ذخیره می‌شود. چون موتور اجرای قوانین به آن متصل نیست، فعلاً هیچ اثری بر رفتار آینده سیستم ندارد. تصمیم مربوط به این مورد جاری جداگانه با تأیید انسانی ثبت می‌شود.</p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">
                  نام قانون جدید:
                </label>
                <input
                  type="text"
                  value={newRuleName}
                  onChange={(e) => setNewRuleName(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-main)] block mb-1">
                  آستانه ثبت‌شده در پیش‌نویس (بدون اثر اجرایی):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={newRuleThreshold}
                    onChange={(e) => setNewRuleThreshold(Number(e.target.value))}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 text-sm text-[var(--text-main)] font-mono focus:outline-none focus:border-[var(--border-active)]"
                  />
                  <span className="text-xs text-[var(--text-muted)] font-bold px-3 py-2 bg-[var(--bg-card)] rounded-xl border border-[var(--border-color)] shrink-0">
                    {rememberRuleItem.category === 'ORDERS' ? 'تومان' : 'درصد (%)'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-[var(--border-color)]">
              <button
                onClick={() => setRememberRuleItem(null)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-main)] text-xs font-bold hover:bg-[var(--bg-card-hover)] cursor-pointer"
              >
                انصراف
              </button>
              <button
                disabled={actionBusyId === rememberRuleItem.id || !newRuleName.trim()}
                onClick={() => void submitRememberRule()}
                className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] text-xs font-bold shadow-md cursor-pointer"
              >
                ثبت پیش‌نویس غیرفعال و تأیید مورد فعلی
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
