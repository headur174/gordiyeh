import React, { useState } from 'react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { useNetworkDiagnostics } from '../hooks/useNetworkDiagnostics';
import { NetworkResilienceMode } from '../types';
import { 
  Wifi, 
  WifiOff, 
  Globe, 
  ShieldCheck, 
  AlertTriangle, 
  Activity, 
  Server, 
  RefreshCw,
  Zap,
  CheckCircle2,
  HelpCircle
} from 'lucide-react';

interface NetworkResilienceBarProps {
  networkMode: NetworkResilienceMode;
  onNetworkModeChange: (mode: NetworkResilienceMode) => void;
  pendingManualTasksCount: number;
  onOpenManualTasks: () => void;
}

export const NetworkResilienceBar: React.FC<NetworkResilienceBarProps> = ({
  networkMode,
  onNetworkModeChange,
  pendingManualTasksCount,
  onOpenManualTasks,
}) => {
  const { latencyMs, requestFailureRate, sampleCount } = useNetworkDiagnostics();
  const [showDetails, setShowDetails] = useState<boolean>(false);
  const networkDetailsDialogRef = useModalAccessibility<HTMLDivElement>(showDetails, () => setShowDetails(false));

  const selectNetworkMode = (mode: NetworkResilienceMode) => {
    onNetworkModeChange(mode);
    setShowDetails(false);
  };
  const handleModeCardKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    mode: NetworkResilienceMode
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectNetworkMode(mode);
    }
  };

const getModeInfo = () => {
    switch (networkMode) {
      case 'GLOBAL':
        return {
          title: 'حالت جهانی (Global)',
          desc: 'اتصال کامل به اینترنت بین‌الملل، مدل‌های ابری هوش مصنوعی و نرخ ارز جهانی',
          badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          dotColor: 'bg-emerald-400',
          icon: Globe,
        };
      case 'INTRANET':
        return {
          title: 'حالت شبکه ملی (Sovereign Intranet)',
          desc: 'حالت انتخابی شبکه داخلی؛ وضعیت واقعی منابع خارجی باید مستقل بررسی شود.',
          badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
          dotColor: 'bg-amber-400',
          icon: ShieldCheck,
        };
      case 'AIRGAP_OFFLINE':
        return {
          title: 'حالت آفلاین اضطراری (Airgap Offline)',
          desc: 'قطعی سراسری شبکه، کش محلی کاتالوگ، هدایت کلیه تراکنش‌ها به صف کارهای دستی',
          badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
          dotColor: 'bg-rose-500',
          icon: WifiOff,
        };
    }
  };

  const modeInfo = getModeInfo();
  const ModeIcon = modeInfo.icon;

  return (
    <>
      {/* Network Alert Notification for Packet Loss / Intranet recommendation */}
      {requestFailureRate !== null && requestFailureRate > 0 && sampleCount >= 3 && (
        <div className="bg-amber-950/90 border-b border-amber-500/40 px-4 py-2 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
            <span>
              <strong>هشدار سلامت API:</strong> {requestFailureRate}٪ از {sampleCount} درخواست اخیر به سلامت همین سرور ناموفق بوده است؛ این عدد Packet Loss نیست.
            </span>
          </div>
          <button
            onClick={() => onNetworkModeChange('INTRANET')}
            className="px-3 py-1 rounded-lg bg-amber-500 text-[#182B22] font-bold hover:bg-amber-400 transition-all shrink-0 shadow-sm cursor-pointer"
          >
            سوییچ فوری به «شبکه ملی مستقل» 🇮🇷
          </button>
        </div>
      )}

      {/* Sovereign Intranet Active Notice */}
      {networkMode === 'INTRANET' && (
        <div className="bg-gradient-to-r from-[#111E18] via-amber-950/75 to-[#111E18] border-b border-amber-500/35 px-4 py-1.5 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>حالت شبکه ملی مستقل فعال است:</strong> حالت شبکه داخلی انتخاب شده است؛ این انتخاب به‌تنهایی قطع ارتباطات خارجی یا محلی‌بودن تمام سرویس‌ها را اثبات نمی‌کند.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenManualTasks}
              className="text-emerald-300 hover:text-white underline text-[11px] cursor-pointer"
            >
              صف کارهای دستی ({pendingManualTasksCount} مورد معلق)
            </button>
            <button
              onClick={() => onNetworkModeChange('GLOBAL')}
              className="px-2.5 py-0.5 rounded-lg bg-[#182A22] text-[#F2EFE7] hover:opacity-90 border border-emerald-500/30 text-[11px] cursor-pointer"
            >
              بازگشت به حالت جهانی
            </button>
          </div>
        </div>
      )}

      {/* Emergency Offline Banner */}
      {networkMode === 'AIRGAP_OFFLINE' && (
        <div className="bg-rose-950/95 border-b border-rose-500/40 px-4 py-2 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-rose-400 shrink-0 animate-ping" />
            <span>
              <strong>حالت آفلاین اضطراری (Airgap Mode):</strong> اینترنت قطع است. کاتالوگ از حافظه محلی لود شده و سفارشات جدید به صف کارهای دستی منتقل می‌شوند.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenManualTasks}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-500 transition-all shrink-0 shadow-md cursor-pointer"
            >
              مدیریت صف کارهای دستی ({pendingManualTasksCount})
            </button>
            <button
              onClick={() => onNetworkModeChange('INTRANET')}
              className="px-2.5 py-1 rounded-lg bg-[#111E18] text-[#F2EFE7] hover:opacity-90 border border-rose-500/30 text-[11px] cursor-pointer"
            >
              وصل به شبکه ملی
            </button>
          </div>
        </div>
      )}

      {/* Network Switcher Modal */}
      {showDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div
            ref={networkDetailsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="network-resilience-dialog-title"
            className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-[var(--accent-text)]" />
                <h3 id="network-resilience-dialog-title" className="text-base font-black text-[var(--text-main)]">مرکز مدیریت تاب‌آوری شبکه و اینترنت ایران</h3>
              </div>
              <button
                onClick={() => setShowDetails(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-main)] text-lg font-mono cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              این گزینه حالت عملیاتی انتخاب‌شده را تغییر می‌دهد. سنجه‌های پایین فقط درخواست HTTP به API همین سرور را اندازه می‌گیرند و وضعیت مسیر اینترنت بین‌الملل یا packet loss شبکه را اندازه‌گیری نمی‌کنند:
            </p>

            {/* Mode Selection Cards */}
            <div className="space-y-2.5">
              {/* Option 1: Global */}
              <div
                role="button"
                tabIndex={0}
                aria-pressed={networkMode === 'GLOBAL'}
                onClick={() => selectNetworkMode('GLOBAL')}
                onKeyDown={(event) => handleModeCardKeyDown(event, 'GLOBAL')}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-active)] ${
                  networkMode === 'GLOBAL'
                    ? 'bg-[var(--accent-soft)] border-[var(--border-active)] shadow-md'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Globe className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[var(--text-main)] flex flex-wrap items-center gap-2">
                        <span>۱. حالت بین‌المللی (Global / Hybrid)</span>
                        {networkMode === 'GLOBAL' && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--accent-primary)] text-[#F7F3EA] font-mono">فعال</span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        هوش مصنوعی ابری، رصد زنده نرخ دلار آزاد و کراولر رقبا فعال هستند.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Option 2: Sovereign Intranet */}
              <div
                role="button"
                tabIndex={0}
                aria-pressed={networkMode === 'INTRANET'}
                onClick={() => selectNetworkMode('INTRANET')}
                onKeyDown={(event) => handleModeCardKeyDown(event, 'INTRANET')}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-active)] ${
                  networkMode === 'INTRANET'
                    ? 'bg-amber-500/15 border-amber-500 shadow-md'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[var(--text-main)] flex flex-wrap items-center gap-2">
                        <span>۲. حالت اینترانت / شبکه ملی مستقل (Sovereign)</span>
                        {networkMode === 'INTRANET' && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500 text-[#182B22] font-bold font-mono">فعال</span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        درخواست‌های مرتبط با منابع خارجی باید جداگانه پیکربندی و آزموده شوند؛ این گزینه به‌تنهایی قطع آن‌ها را تضمین نمی‌کند.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Option 3: Airgap Offline */}
              <div
                role="button"
                tabIndex={0}
                aria-pressed={networkMode === 'AIRGAP_OFFLINE'}
                onClick={() => selectNetworkMode('AIRGAP_OFFLINE')}
                onKeyDown={(event) => handleModeCardKeyDown(event, 'AIRGAP_OFFLINE')}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-active)] ${
                  networkMode === 'AIRGAP_OFFLINE'
                    ? 'bg-rose-500/15 border-rose-500 shadow-md'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-[var(--border-active)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                      <WifiOff className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[var(--text-main)] flex flex-wrap items-center gap-2">
                        <span>۳. حالت آفلاین اضطراری (Airgap Offline)</span>
                        {networkMode === 'AIRGAP_OFFLINE' && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-rose-600 text-white font-mono">فعال</span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        حالت آفلاین انتخابی؛ انتقال واقعی سفارش‌ها به صف نیازمند پشتیبانی و آزمون مسیر سمت سرور است.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Diagnostic Stats */}
            <div className="bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl p-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <span className="text-[var(--text-muted)] block">زمان پاسخ API:</span>
                <span className="font-mono font-bold text-[var(--text-main)]">{latencyMs === null ? 'ناموجود' : `${latencyMs} ms`}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">نرخ درخواست ناموفق:</span>
                <span className={`font-mono font-bold ${requestFailureRate === null || requestFailureRate > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {requestFailureRate === null ? 'داده کافی نیست' : `${requestFailureRate}% · ${sampleCount} نمونه`}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">صف کارهای دستی:</span>
                <span className="font-mono font-bold text-[var(--accent-text)]">{pendingManualTasksCount} مورد</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
              <button
                onClick={() => setShowDetails(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--bg-card)] border border-[var(--border-color)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] cursor-pointer"
              >
                بستن پنجره
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
