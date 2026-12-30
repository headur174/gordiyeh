import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  KeyRound, 
  Cpu, 
  Layers, 
  Database, 
  CheckCircle2, 
  AlertTriangle, 
  EyeOff, 
  Eye, 
  FileCode, 
  RefreshCw,
  Zap,
  Terminal
} from 'lucide-react';
import { Kernel } from '../core/kernel';
import { ZeroTrustBus } from '../core/zeroTrustBus';
import { CustomerMemoryHubTile } from '../pieces/customer-memory/ui/CustomerMemoryHubTile';
import { PieceErrorBoundary } from '../core/shell/PieceErrorBoundary';

interface VaultStatus {
  success: boolean;
  encryption: {
    algorithm: string;
    keyLength: number;
    blindIndexing: string;
    zeroPlaintextGuaranteed: boolean;
    protectedFields: string[];
  };
}

export const SecurityAndCocaView: React.FC = () => {
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const simulationRunIdRef = useRef(0);
  const [activeSubTab, setActiveSubTab] = useState<'ENCRYPTION' | 'COCA_PIECES' | 'EVENT_BUS' | 'LIVE_TEST'>('ENCRYPTION');

  const [samplePlaintext, setSamplePlaintext] = useState('دادهٔ آزمایشی فروشگاه؛ کاربر نمونه؛ سفارش ۱۲۳');
  const [simulatedCiphertext, setSimulatedCiphertext] = useState<string>('');
  const [simulatedBlindIndex, setSimulatedBlindIndex] = useState<string>('');
  const [showDecrypted, setShowDecrypted] = useState(false);

  const registeredPieces = Kernel.getAllPieces();
  const registeredEvents = ZeroTrustBus.getRegisteredEvents();

  useEffect(() => {
    void fetchVaultStatus();
    void runLiveCryptoSimulation(samplePlaintext);
  }, []);

  const fetchVaultStatus = async () => {
    setIsLoading(true);
    setVaultError(null);
    setVaultStatus(null);
    try {
      const res = await fetch('/api/security/vault-status', {
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.encryption) {
        throw new Error(data?.error || `دریافت وضعیت از سرور ناموفق بود (HTTP ${res.status}).`);
      }
      setVaultStatus(data);
    } catch (error) {
      setVaultStatus(null);
      setVaultError(error instanceof Error ? error.message : 'وضعیت رمزنگاری از سرور قابل دریافت نیست.');
    } finally {
      setIsLoading(false);
    }
  };

  const bytesToHex = (value: ArrayBuffer | Uint8Array): string => {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };

  const runLiveCryptoSimulation = async (text: string) => {
    const runId = ++simulationRunIdRef.current;
    setSimulationError(null);
    if (!text) {
      setSimulatedCiphertext('');
      setSimulatedBlindIndex('');
      setIsSimulating(false);
      return;
    }
    if (!window.crypto?.subtle) {
      setSimulatedCiphertext('');
      setSimulatedBlindIndex('');
      setSimulationError('Web Crypto در این مرورگر یا مبدأ امن در دسترس نیست.');
      setIsSimulating(false);
      return;
    }

    setIsSimulating(true);
    try {
      const plainBytes = new TextEncoder().encode(text);
      const aesKey = await window.crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt']
      );
      const hmacKey = await window.crypto.subtle.generateKey(
        { name: 'HMAC', hash: 'SHA-256', length: 256 },
        false,
        ['sign']
      );
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const [ciphertext, blindIndex] = await Promise.all([
        window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plainBytes),
        window.crypto.subtle.sign('HMAC', hmacKey, plainBytes),
      ]);
      if (runId !== simulationRunIdRef.current) return;
      setSimulatedCiphertext(`${bytesToHex(iv)}:${bytesToHex(ciphertext)}`);
      setSimulatedBlindIndex(`bidx_${bytesToHex(blindIndex)}`);
    } catch (error) {
      if (runId !== simulationRunIdRef.current) return;
      setSimulatedCiphertext('');
      setSimulatedBlindIndex('');
      setSimulationError(error instanceof Error ? error.message : 'اجرای نمونه‌سازی رمزنگاری ناموفق بود.');
    } finally {
      if (runId === simulationRunIdRef.current) setIsSimulating(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 font-sans text-right">
      {/* 1. Header Banner */}
      <div className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-active)] shadow-sm relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 relative z-10">
          <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
              <ShieldCheck className="w-7 h-7 sm:w-8 sm:h-8" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black text-[var(--text-main)]">مرکز امنیت و معماری تفکیک‌شده (COCA + Zero-Plaintext)</h1>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border flex items-center gap-1 ${vaultStatus ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/35' : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/35'}`}>
                  <Lock className="w-3 h-3" />
                  {isLoading ? 'در حال دریافت وضعیت' : vaultStatus ? 'پیکربندی سرور دریافت شد' : 'وضعیت تأیید نشد'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-2xl leading-relaxed">
                این صفحه اطلاعات پیکربندی رمزنگاری گزارش‌شده از سرور را نشان می‌دهد؛ دریافت موفق این گزارش به‌تنهایی اثبات نمی‌کند تمام ستون‌ها، نسخه‌های پشتیبان، لاگ‌ها و مسیرهای ذخیره‌سازی ممیزی شده‌اند. پوشش واقعی داده و ایزولاسیون باید با آزمون و ممیزی دیتابیس تأیید شود.
              </p>
            </div>
          </div>

          <button
            onClick={fetchVaultStatus}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] text-xs font-bold flex items-center gap-2 transition-colors border border-[var(--border-color)] shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>بررسی وضعیت امنیتی</span>
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center gap-2 mt-6 pt-4 border-t border-[var(--border-color)]">
          <button
            onClick={() => setActiveSubTab('ENCRYPTION')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
              activeSubTab === 'ENCRYPTION'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>رمزنگاری پایگاه‌داده (Zero-Plaintext)</span>
          </button>

          <button
            onClick={() => setActiveSubTab('COCA_PIECES')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
              activeSubTab === 'COCA_PIECES'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>ماژول‌های معماری COCA ({registeredPieces.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('EVENT_BUS')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
              activeSubTab === 'EVENT_BUS'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>گذرگاه رویداد امن (ZeroTrustBus)</span>
          </button>

          <button
            onClick={() => setActiveSubTab('LIVE_TEST')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
              activeSubTab === 'LIVE_TEST'
                ? 'bg-[var(--accent-primary)] text-[#F7F3EA] shadow-sm'
                : 'bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>تست زنده حریم خصوصی و حافظه</span>
          </button>
        </div>
      </div>

      {/* 2. TAB 1: Encryption & Zero-Plaintext at Rest */}
      {activeSubTab === 'ENCRYPTION' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Encryption Details */}
          <div className="lg:col-span-2 space-y-6">
            <div className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
              <h2 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
                <Database className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>گزارش پیکربندی رمزنگاری (نه ممیزی کامل دیتابیس)</span>
              </h2>

              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                مقادیر زیر از endpoint تنظیمات امنیتی سرور خوانده می‌شوند. این endpoint متادیتای پیکربندی را گزارش می‌کند و خودش اسکن تمام داده‌های ذخیره‌شده یا اثبات نبود متن خام نیست.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-1">
                  <div className="text-[11px] text-[var(--text-muted)]">الگوریتم رمزنگاری</div>
                  <div className="text-xs font-bold text-[var(--accent-text)] font-mono">{vaultStatus?.encryption.algorithm || 'نامشخص / دریافت نشده'}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">حفاظت از محرمانگی + اصالت داده (Auth Tag)</div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-1">
                  <div className="text-[11px] text-[var(--text-muted)]">جستجوی بدون افشای داده</div>
                  <div className="text-xs font-bold text-[var(--accent-text)] font-mono">{vaultStatus?.encryption.blindIndexing || 'نامشخص / دریافت نشده'}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">جستجوی سفارش بر اساس موبایل بدون افشای شماره</div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-1">
                  <div className="text-[11px] text-[var(--text-muted)]">مدیریت کلید مستر</div>
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300 font-mono">DB_ENCRYPTION_KEY</div>
                  <div className="text-[10px] text-[var(--text-muted)]">کلید جداگانه در متغیر محیطی / والت حفاظت‌شده</div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-1">
                  <div className="text-[11px] text-[var(--text-muted)]">ایمنی در برابر حملات فیزیکی دیتابیس</div>
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300">تضمین‌نشده تا پایان ممیزی</div>
                  <div className="text-[10px] text-[var(--text-muted)]">امنیت به پوشش تمام مسیرهای ذخیره‌سازی، مدیریت کلید و نسخه‌های پشتیبان وابسته است.</div>
                </div>
              </div>

              {vaultError && <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-6 text-amber-800 dark:text-amber-200">وضعیت رمزنگاری قابل تأیید نیست: {vaultError} هیچ fallback موفق یا دادهٔ ساختگی نمایش داده نمی‌شود.</div>}
              {vaultStatus && <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-3 text-xs leading-6 text-sky-800 dark:text-sky-200">دامنه گزارش: پیکربندی اعلام‌شده از سرور. {vaultStatus.encryption.zeroPlaintextGuaranteed ? 'فلگ تضمین در پیکربندی سرور فعال گزارش شده است؛ این فلگ هنوز جایگزین تست دیتابیس نیست.' : 'سرور تضمین Zero-Plaintext را تأیید نکرده است.'}</div>}
              {/* Protected Columns */}
              <div className="pt-4 border-t border-[var(--border-color)] space-y-2">
                <div className="text-xs font-bold text-[var(--text-main)]">فیلدهای تحت پوشش رمزنگاری در پایگاه داده:</div>
                <div className="flex flex-wrap gap-2">
                  {vaultStatus?.encryption.protectedFields.map((field, i) => (
                    <span key={i} className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-mono">
                      🔒 {field}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Interactive Crypto Sandbox */}
            <div className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
              <h3 className="text-sm font-bold text-[var(--text-main)] flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span>نمونه‌سازی رمزنگاری در مرورگر</span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">کلید موقت و مستقل از سرور</span>
              </h3>

              <div className="space-y-2">
                <label className="text-xs text-[var(--text-muted)]">متن آزمایشی غیرواقعی؛ این نمونه به دیتابیس ارسال نمی‌شود:</label>
                <input
                  type="text"
                  value={samplePlaintext}
                  onChange={(e) => {
                    setSamplePlaintext(e.target.value);
                    void runLiveCryptoSimulation(e.target.value);
                  }}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-color)] rounded-xl px-4 py-2.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--border-active)]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {/* Simulated SQLite Storage */}
                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-rose-500/35 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-rose-700 dark:text-rose-300">آنچه هکر در فایل دیتابیس می‌بیند (Ciphertext):</span>
                    <EyeOff className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[10px] text-rose-700 dark:text-rose-400 break-all leading-relaxed max-h-24 overflow-y-auto">
                    {isSimulating ? 'در حال رمزنگاری نمونه…' : simulatedCiphertext || 'داده‌ای وارد نشده'}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    خروجی AES-GCM مرورگر (IV + ciphertext و authentication tag پیوست‌شده)؛ کلید فقط در حافظه همین صفحه است.
                  </div>
                </div>

                {/* Blind Index */}
                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-active)] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--accent-text)]">شاخص نابینای جستجو (Blind Index):</span>
                    <KeyRound className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono text-[10px] text-[var(--accent-text)] break-all leading-relaxed max-h-24 overflow-y-auto">
                    {simulatedBlindIndex || '---'}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    امضای HMAC-SHA256 با کلید تصادفی موقت مرورگر؛ این مقدار blind index واقعی دیتابیس گُردیه نیست.
                  </div>
                </div>
              </div>
              {simulationError && <p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{simulationError}</p>}
              <p className="text-[11px] leading-5 text-[var(--text-muted)]">این نمونه فقط الگوریتم‌های مرورگر را نشان می‌دهد؛ از DB_ENCRYPTION_KEY یا سرویس CryptoVault استفاده نمی‌کند و هیچ اثباتی دربارهٔ داده‌های واقعی SQLite ارائه نمی‌دهد.</p>
            </div>
          </div>

          {/* Side Status & Security Checklist */}
          <div className="space-y-6">
            <div className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
              <h3 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>چک‌لیست تطابق با اصول امنیتی ایران</span>
              </h3>

              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[var(--text-main)]">عدم نشت داده‌های مالی شاپرک:</span>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">هیچ شماره کارت، رمز دوم یا تراکنش حساسی به صورت متن ذخیره نمی‌شود.</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[var(--text-main)]">حق پاک‌سازی داده (GDPR / قانون حمایت از داده):</span>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">کاربران با یک کلیک می‌توانند حافظه هوش مصنوعی را به طور کامل امحا کنند.</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[var(--text-main)]">عدم استفاده از سرورهای خارجی ناامن:</span>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">رمزنگاری تماماً در لایه محلی سرور و با موتور رمزنگاری داخلی انجام می‌شود.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. TAB 2: COCA Pieces Registry */}
      {activeSubTab === 'COCA_PIECES' && (
        <div className="space-y-6">
          <div className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[var(--accent-text)]" />
                  <span>رجیستری ماژول‌های مستقل (COCA Pieces Registry)</span>
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  طبق الگوی معماری COCA، هر ماژول دارای شناسه یکتا، مانیفست اختصاصی (manifest.json)، قرارداد رویدادها، و ایزولاسیون کامل ضد کرش است.
                </p>
              </div>
              <span className="px-3 py-1 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-active)] text-[var(--accent-text)] text-xs font-mono font-bold">
                تعداد ماژول‌های فعال: {registeredPieces.length}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-3">
              {registeredPieces.map((piece) => (
                <div key={piece.manifest.id} className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-active)] transition-all space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-active)]">
                      {piece.manifest.id}
                    </span>
                    <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      آماده خدمت
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-main)]">{piece.manifest.name}</h3>
                    <p className="text-xs text-[var(--text-muted)] mt-1 line-clamp-2 leading-relaxed">{piece.manifest.description}</p>
                  </div>

                  <div className="pt-2 border-t border-[var(--border-color)] text-[11px] text-[var(--text-muted)] space-y-1">
                    <div className="flex items-center justify-between">
                      <span>نسخه:</span>
                      <span className="font-mono text-[var(--text-main)]">{piece.manifest.version}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>حالت ایزولاسیون:</span>
                      <span className="text-[var(--accent-text)] font-mono">PieceErrorBoundary</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. TAB 3: Event Bus Registry */}
      {activeSubTab === 'EVENT_BUS' && (
        <div className="p-4 sm:p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <span>گذرگاه امن رویدادها (ZeroTrustBus - Manifest Validated)</span>
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                ارتباط بین ماژول‌ها صرفاً از طریق رویدادهای تایپ‌سیف و مجاز اعلام‌شده در مانیفست مجاز است. هیچ ماژولی به حافظه مستقیم ماژول دیگر دسترسی ندارد.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-3">
            {registeredEvents.map((ev, i) => (
              <div key={i} className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300 break-all">{ev.event}</div>
                  <div className="text-xs text-[var(--text-muted)]">{ev.description}</div>
                </div>
                <div className="text-left text-[11px] font-mono text-[var(--accent-text)] bg-[var(--bg-surface)] px-3 py-1.5 rounded-xl border border-[var(--border-color)] shrink-0 self-start sm:self-center">
                  {ev.payloadType}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. TAB 4: Live Test of Customer Memory Tile */}
      {activeSubTab === 'LIVE_TEST' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-main)]">
            این پنجره، تایل رسمی ماژول <code className="text-[var(--accent-text)] font-mono font-bold">customer-memory</code> است که مستقیماً به بک‌اند امن SQLite با رمزنگاری AES-256-GCM متصل بوده و ایزوله در پوسته <code className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">PieceErrorBoundary</code> اجرا می‌شود:
          </div>
          <PieceErrorBoundary pieceId="piece_customer_memory" pieceName="مرکز حریم خصوصی و حافظه مشتری">
            <CustomerMemoryHubTile customerId="cust_admin_preview" />
          </PieceErrorBoundary>
        </div>
      )}
    </div>
  );
};
