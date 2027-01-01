import { useEffect, useRef, useState } from "react";
import type { AdaptiveExperienceConfig, ExperiencePurpose } from "../types/adaptiveExperience";
import { DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG, normalizeAdaptiveExperienceConfig, resolveAdaptivePurpose } from "../utils/adaptiveExperience";
type LastInput = "unknown" | "touch" | "mouse" | "pen" | "keyboard";
const MEDIA = { primaryCoarse: "(pointer: coarse)", primaryFine: "(pointer: fine)", anyCoarse: "(any-pointer: coarse)", anyFine: "(any-pointer: fine)", primaryHover: "(hover: hover)", anyHover: "(any-hover: hover)", standalone: "(display-mode: standalone)", fullscreen: "(display-mode: fullscreen)" } as const;
function isEditableTarget(target: EventTarget | null): boolean { return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"]')); }
function moveRemoteFocus(key: string): boolean {
  const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selector = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  const dialog = current?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  const scope: ParentNode = dialog || document;
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el === current || el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    const style = window.getComputedStyle(el), rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  });
  if (!candidates.length) return false;
  const origin = current?.getBoundingClientRect();
  if (!origin || !current?.matches(selector)) { const first = candidates.find((el) => el.getBoundingClientRect().top >= 0) || candidates[0]; first.focus({ preventScroll: true }); first.scrollIntoView({ block: "nearest" }); return true; }
  const x = origin.left + origin.width / 2, y = origin.top + origin.height / 2;
  const ranked = candidates.map((el) => {
    const rect = el.getBoundingClientRect(), dx = rect.left + rect.width / 2 - x, dy = rect.top + rect.height / 2 - y;
    const primary = key === "ArrowLeft" ? -dx : key === "ArrowRight" ? dx : key === "ArrowUp" ? -dy : dy;
    const cross = key === "ArrowLeft" || key === "ArrowRight" ? Math.abs(dy) : Math.abs(dx);
    return { el, primary, score: Math.max(0, primary) + cross * 2.5 };
  }).filter((item) => item.primary > 2).sort((a,b) => a.score-b.score);
  const next = ranked[0]?.el; if (!next) return false; next.focus({ preventScroll: true }); next.scrollIntoView({ block: "nearest" }); return true;
}
export function useAdaptiveExperience(): { purpose: ExperiencePurpose; config: AdaptiveExperienceConfig } {
  const [config, setConfig] = useState<AdaptiveExperienceConfig>(DEFAULT_ADAPTIVE_EXPERIENCE_CONFIG);
  const [purpose, setPurpose] = useState<ExperiencePurpose>("commerce");
  const configRef = useRef<AdaptiveExperienceConfig>(config);
  useEffect(() => {
    const root = document.documentElement;
    const media = Object.fromEntries(Object.entries(MEDIA).map(([key, query]) => [key, window.matchMedia(query)])) as Record<keyof typeof MEDIA, MediaQueryList>;
    let input: LastInput = "unknown", frame: number | null = null, mounted = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/v1/adaptive-experience", { cache: "no-store", headers: { Accept: "application/json" } });
        if (!response.ok) return;
        const data = await response.json().catch(() => null);
        if (!mounted || !data?.success || !data?.config) return;
        const next = normalizeAdaptiveExperienceConfig(data.config); configRef.current = next; setConfig(next); setPurpose(resolveAdaptivePurpose(next, window.location.search));
      } catch { /* Fail closed to commerce. */ }
    };
    const update = () => {
      frame = null;
      const width = Math.max(0, Math.round(root.clientWidth || window.innerWidth)), height = Math.max(0, Math.round(window.innerHeight));
      const visual = window.visualViewport, visualWidth = Math.max(0, Math.round(visual?.width ?? width)), visualHeight = Math.max(1, Math.round(visual?.height ?? height));
      root.dataset.adaptiveViewportWidth = String(width); root.dataset.adaptiveViewportHeight = String(height);
      root.dataset.adaptiveVisualWidth = String(visualWidth); root.dataset.adaptiveVisualHeight = String(visualHeight);
      root.dataset.adaptiveVisualScale = String(Math.max(.01, Number((visual?.scale ?? 1).toFixed(3))));
      root.dataset.adaptiveDevicePixelRatio = String(Number((window.devicePixelRatio || 1).toFixed(2)));
      root.dataset.adaptivePrimaryPointer = media.primaryCoarse.matches ? "coarse" : media.primaryFine.matches ? "fine" : "none";
      root.dataset.adaptiveAvailablePointers = [media.anyCoarse.matches ? "coarse" : null, media.anyFine.matches ? "fine" : null].filter(Boolean).join(" ") || "none";
      root.dataset.adaptivePrimaryHover = media.primaryHover.matches ? "hover" : "none";
      root.dataset.adaptiveAvailableHover = media.anyHover.matches ? "hover" : "none";
      root.dataset.adaptiveLastInput = input;
      root.dataset.adaptiveDisplayMode = document.fullscreenElement || media.fullscreen.matches ? "fullscreen" : media.standalone.matches ? "standalone" : "browser";
      root.dataset.adaptiveOrientation = window.screen?.orientation?.type || (width >= height ? "landscape" : "portrait");
      root.dataset.adaptivePurpose = purpose;
      root.style.setProperty("--gordiyeh-visual-viewport-height", visualHeight + "px");
    };
    const schedule = () => { if (frame === null) frame = window.requestAnimationFrame(update); };
    const pointer = (event: PointerEvent) => { if (["touch","mouse","pen"].includes(event.pointerType)) { input = event.pointerType as LastInput; schedule(); } };
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || ["Alt","Control","Meta","Shift","CapsLock"].includes(event.key)) return;
      input = "keyboard"; const profile = root.dataset.adaptivePurpose;
      if ((profile === "display" || profile === "kiosk") && !isEditableTarget(event.target)) {
        const remoteBack = ["BrowserBack", "GoBack", "Backspace"].includes(event.key) ||
          ["BrowserBack", "GoBack"].includes(event.code);
        if (remoteBack) {
          event.preventDefault();
          if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
          }
          schedule();
          return;
        }
        if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key) && moveRemoteFocus(event.key)) event.preventDefault();
      }
      schedule();
    };
    const navigation = () => setPurpose(resolveAdaptivePurpose(configRef.current, window.location.search));
    const visibility = () => { schedule(); if (document.visibilityState === "visible") void refresh(); };
    const lists = Object.values(media); lists.forEach((mq) => mq.addEventListener?.("change", schedule));
    window.addEventListener("resize", schedule, { passive: true }); window.addEventListener("orientationchange", schedule, { passive: true });
    window.addEventListener("popstate", navigation); window.addEventListener("hashchange", navigation); window.addEventListener("pageshow", refresh);
    document.addEventListener("fullscreenchange", schedule); document.addEventListener("visibilitychange", visibility);
    document.addEventListener("pointerdown", pointer, true); document.addEventListener("keydown", key, true);
    window.visualViewport?.addEventListener("resize", schedule, { passive: true }); window.visualViewport?.addEventListener("scroll", schedule, { passive: true });
    window.screen?.orientation?.addEventListener?.("change", schedule);
    const poll = window.setInterval(() => void refresh(), 60000); void refresh(); update();
    return () => {
      mounted = false; window.clearInterval(poll); if (frame !== null) window.cancelAnimationFrame(frame);
      lists.forEach((mq) => mq.removeEventListener?.("change", schedule));
      window.removeEventListener("resize", schedule); window.removeEventListener("orientationchange", schedule);
      window.removeEventListener("popstate", navigation); window.removeEventListener("hashchange", navigation); window.removeEventListener("pageshow", refresh);
      document.removeEventListener("fullscreenchange", schedule); document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("pointerdown", pointer, true); document.removeEventListener("keydown", key, true);
      window.visualViewport?.removeEventListener("resize", schedule); window.visualViewport?.removeEventListener("scroll", schedule);
      window.screen?.orientation?.removeEventListener?.("change", schedule);
      ["adaptiveViewportWidth","adaptiveViewportHeight","adaptiveVisualWidth","adaptiveVisualHeight","adaptiveVisualScale","adaptiveDevicePixelRatio","adaptivePrimaryPointer","adaptiveAvailablePointers","adaptivePrimaryHover","adaptiveAvailableHover","adaptiveLastInput","adaptiveDisplayMode","adaptiveOrientation","adaptivePurpose"].forEach((name) => delete root.dataset[name]);
      root.style.removeProperty("--gordiyeh-visual-viewport-height");
    };
  }, []);
  useEffect(() => { document.documentElement.dataset.adaptivePurpose = purpose; }, [purpose]);
  return { purpose, config };
}