import React, { useEffect, useState } from "react";
import type { AdaptiveExperienceConfig } from "../../types/adaptiveExperience";
import { clearKioskCustomerContext } from "../../utils/supportChatStore";
interface Props { enabled: boolean; config: AdaptiveExperienceConfig["kiosk"]; children: React.ReactNode; }
function isProtectedCustomerFlow(): boolean {
  if (document.visibilityState !== "visible") return true;
  if (/\/(checkout|payment|callback|verify)(\/|$)/i.test(window.location.pathname)) return true;
  if (document.querySelector('[data-kiosk-protected="true"], [data-checkout-active="true"]')) return true;
  const active = document.activeElement;
  return active instanceof HTMLElement && Boolean(active.closest('[role="dialog"], [role="alertdialog"]:not([data-kiosk-warning]), [aria-modal="true"]:not([data-kiosk-warning])'));
}
export const KioskSessionGuard: React.FC<Props> = ({ enabled, config, children }) => {
  const [warningVisible, setWarningVisible] = useState(false), [secondsRemaining, setSecondsRemaining] = useState(config.warningSeconds);
  useEffect(() => {
    if (!enabled || !config.resetOnIdle) { setWarningVisible(false); return; }
    let idleTimer: number | undefined, warningTimer: number | undefined, countdownTimer: number | undefined;
    const clearTimers = () => {
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      if (warningTimer !== undefined) window.clearTimeout(warningTimer);
      if (countdownTimer !== undefined) window.clearInterval(countdownTimer);
      idleTimer = warningTimer = countdownTimer = undefined;
    };
    const resetSession = () => {
      clearTimers(); clearKioskCustomerContext();
      try {
        sessionStorage.removeItem("gordiyeh_checkout_idem_v2");
        // Remove order-scoped payment verification credentials from the previous kiosk visitor.
        for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
          const key = sessionStorage.key(index);
          if (key?.startsWith("gordiyeh_pay_verify_")) sessionStorage.removeItem(key);
        }
      } catch {}
      window.location.replace("/?experience=kiosk");
    };
    const scheduleIdle = (delaySeconds = config.inactivityTimeoutSeconds - config.warningSeconds) => {
      clearTimers(); setWarningVisible(false); setSecondsRemaining(config.warningSeconds);
      idleTimer = window.setTimeout(() => {
        if (isProtectedCustomerFlow()) { scheduleIdle(15); return; }
        setWarningVisible(true);
        const deadline = Date.now() + config.warningSeconds * 1000;
        countdownTimer = window.setInterval(() => setSecondsRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
        warningTimer = window.setTimeout(() => { if (isProtectedCustomerFlow()) scheduleIdle(15); else resetSession(); }, config.warningSeconds * 1000);
      }, Math.max(1, delaySeconds) * 1000);
    };
    const onActivity = (event?: Event) => {
      const target = event?.target;
      if (target instanceof Element && target.closest('[data-kiosk-warning]')) return;
      scheduleIdle();
    };
    const onVisibility = () => { if (document.visibilityState === "visible") scheduleIdle(); else { clearTimers(); setWarningVisible(false); } };
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    events.forEach((name) => window.addEventListener(name, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility); document.addEventListener("focusin", onActivity); scheduleIdle();
    return () => {
      clearTimers(); events.forEach((name) => window.removeEventListener(name, onActivity));
      document.removeEventListener("visibilitychange", onVisibility); document.removeEventListener("focusin", onActivity);
    };
  }, [enabled, config.inactivityTimeoutSeconds, config.warningSeconds, config.resetOnIdle]);
  return <>{children}{warningVisible && enabled && <div data-kiosk-warning="true" className="fixed inset-0 z-[12000] flex items-center justify-center bg-black/75 p-5" role="alertdialog" aria-modal="true" aria-labelledby="kiosk-idle-title">
    <div className="w-full max-w-lg space-y-5 rounded-2xl border border-white/15 bg-[#102018] p-6 text-center text-white shadow-2xl">
      <h2 id="kiosk-idle-title" className="text-xl font-black">برای حفظ حریم خصوصی، نشست کیوسک در حال بازنشانی است</h2>
      <p className="text-sm leading-8 text-white/75">در صورت ادامه استفاده، دکمه زیر را بزنید. در غیر این صورت صفحه به ابتدای فروشگاه برمی‌گردد و اطلاعات موقت مشتری از این مرورگر پاک می‌شود.</p>
      <div className="text-3xl font-black tabular-nums">{secondsRemaining}</div>
      <button type="button" autoFocus onClick={() => { setWarningVisible(false); window.dispatchEvent(new Event("pointerdown")); }} className="w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white hover:bg-emerald-500">ادامه استفاده</button>
    </div>
  </div>}</>;
};