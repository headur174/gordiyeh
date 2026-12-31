import { useEffect } from 'react';

type LastInput = 'unknown' | 'touch' | 'mouse' | 'pen' | 'keyboard';
type ExperiencePurpose = 'commerce' | 'display' | 'kiosk';

const POINTER_MEDIA = {
  primaryCoarse: '(pointer: coarse)',
  primaryFine: '(pointer: fine)',
  anyCoarse: '(any-pointer: coarse)',
  anyFine: '(any-pointer: fine)',
  primaryHover: '(hover: hover)',
  anyHover: '(any-hover: hover)',
  standalone: '(display-mode: standalone)',
  fullscreen: '(display-mode: fullscreen)',
} as const;

const PURPOSES: ExperiencePurpose[] = ['commerce', 'display', 'kiosk'];

function readPurpose(): ExperiencePurpose {
  const value = new URLSearchParams(window.location.search).get('experience');
  return PURPOSES.includes(value as ExperiencePurpose) ? value as ExperiencePurpose : 'commerce';
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest(
    'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"]'
  ));
}

function moveRemoteFocus(key: string): boolean {
  const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selector = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  const activeDialog = current?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  const scope: ParentNode = activeDialog || document;
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter((element) => {
    if (element === current || element.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
  });
  if (!candidates.length) return false;

  const origin = current?.getBoundingClientRect();
  if (!origin || !current?.matches(selector)) {
    const first = candidates.find((element) => element.getBoundingClientRect().top >= 0) || candidates[0];
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  const ox = origin.left + origin.width / 2;
  const oy = origin.top + origin.height / 2;
  const ranked = candidates.map((element) => {
    const rect = element.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - ox;
    const dy = rect.top + rect.height / 2 - oy;
    const primary = key === 'ArrowLeft' ? -dx : key === 'ArrowRight' ? dx : key === 'ArrowUp' ? -dy : dy;
    const cross = key === 'ArrowLeft' || key === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
    return { element, primary, score: Math.max(0, primary) + cross * 2.5 };
  }).filter((item) => item.primary > 2).sort((a, b) => a.score - b.score);

  const next = ranked[0]?.element;
  if (!next) return false;
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}

/**
 * Observes browser-exposed capabilities and an explicitly selected purpose.
 * It never infers signage/kiosk intent from screen size or input hardware.
 */
export function useAdaptiveExperience(): void {
  useEffect(() => {
    const root = document.documentElement;
    const media = Object.fromEntries(
      Object.entries(POINTER_MEDIA).map(([key, query]) => [key, window.matchMedia(query)])
    ) as Record<keyof typeof POINTER_MEDIA, MediaQueryList>;

    let lastInput: LastInput = 'unknown';
    let frameId: number | null = null;
    let purpose = readPurpose();

    const readDisplayMode = (): 'fullscreen' | 'standalone' | 'browser' => {
      if (document.fullscreenElement || media.fullscreen.matches) return 'fullscreen';
      if (media.standalone.matches) return 'standalone';
      return 'browser';
    };

    const updateEnvironment = () => {
      frameId = null;
      const layoutWidth = Math.max(0, Math.round(document.documentElement.clientWidth || window.innerWidth));
      const layoutHeight = Math.max(0, Math.round(window.innerHeight));
      const visual = window.visualViewport;
      const visualWidth = Math.max(0, Math.round(visual?.width ?? layoutWidth));
      const visualHeight = Math.max(1, Math.round(visual?.height ?? layoutHeight));
      const visualScale = Math.max(0.01, Number((visual?.scale ?? 1).toFixed(3)));
      const primaryPointer = media.primaryCoarse.matches ? 'coarse' : media.primaryFine.matches ? 'fine' : 'none';
      const anyPointers = [media.anyCoarse.matches ? 'coarse' : null, media.anyFine.matches ? 'fine' : null]
        .filter(Boolean).join(' ') || 'none';
      const orientation = window.screen?.orientation?.type || (layoutWidth >= layoutHeight ? 'landscape' : 'portrait');

      root.dataset.adaptiveViewportWidth = String(layoutWidth);
      root.dataset.adaptiveViewportHeight = String(layoutHeight);
      root.dataset.adaptiveVisualWidth = String(visualWidth);
      root.dataset.adaptiveVisualHeight = String(visualHeight);
      root.dataset.adaptiveVisualScale = String(visualScale);
      root.dataset.adaptiveDevicePixelRatio = String(Number((window.devicePixelRatio || 1).toFixed(2)));
      root.dataset.adaptivePrimaryPointer = primaryPointer;
      root.dataset.adaptiveAvailablePointers = anyPointers;
      root.dataset.adaptivePrimaryHover = media.primaryHover.matches ? 'hover' : 'none';
      root.dataset.adaptiveAvailableHover = media.anyHover.matches ? 'hover' : 'none';
      root.dataset.adaptiveLastInput = lastInput;
      root.dataset.adaptiveDisplayMode = readDisplayMode();
      root.dataset.adaptiveOrientation = orientation;
      root.dataset.adaptivePurpose = purpose;
      root.style.setProperty('--gordiyeh-visual-viewport-height', String(visualHeight) + 'px');
    };

    const scheduleUpdate = () => {
      if (frameId === null) frameId = window.requestAnimationFrame(updateEnvironment);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.pointerType === 'mouse' || event.pointerType === 'pen') {
        lastInput = event.pointerType;
        scheduleUpdate();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || ['Alt', 'Control', 'Meta', 'Shift', 'CapsLock'].includes(event.key)) return;
      lastInput = 'keyboard';
      if ((purpose === 'display' || purpose === 'kiosk') &&
          ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) &&
          !isEditableTarget(event.target)) {
        if (moveRemoteFocus(event.key)) event.preventDefault();
      }
      scheduleUpdate();
    };

    const onNavigation = () => {
      purpose = readPurpose();
      scheduleUpdate();
    };

    const mediaLists = Object.values(media);
    mediaLists.forEach((query) => query.addEventListener?.('change', scheduleUpdate));
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('orientationchange', scheduleUpdate, { passive: true });
    window.addEventListener('popstate', onNavigation);
    window.addEventListener('hashchange', onNavigation);
    document.addEventListener('fullscreenchange', scheduleUpdate);
    document.addEventListener('visibilitychange', scheduleUpdate);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.visualViewport?.addEventListener('resize', scheduleUpdate, { passive: true });
    window.visualViewport?.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.screen?.orientation?.addEventListener?.('change', scheduleUpdate);

    updateEnvironment();

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      mediaLists.forEach((query) => query.removeEventListener?.('change', scheduleUpdate));
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      window.removeEventListener('popstate', onNavigation);
      window.removeEventListener('hashchange', onNavigation);
      document.removeEventListener('fullscreenchange', scheduleUpdate);
      document.removeEventListener('visibilitychange', scheduleUpdate);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
      window.screen?.orientation?.removeEventListener?.('change', scheduleUpdate);
      [
        'adaptiveViewportWidth', 'adaptiveViewportHeight', 'adaptiveVisualWidth', 'adaptiveVisualHeight',
        'adaptiveVisualScale', 'adaptiveDevicePixelRatio', 'adaptivePrimaryPointer', 'adaptiveAvailablePointers',
        'adaptivePrimaryHover', 'adaptiveAvailableHover', 'adaptiveLastInput', 'adaptiveDisplayMode',
        'adaptiveOrientation', 'adaptivePurpose',
      ].forEach((key) => delete root.dataset[key]);
      root.style.removeProperty('--gordiyeh-visual-viewport-height');
    };
  }, []);
}
