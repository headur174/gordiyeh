import { useEffect } from 'react';

type LastInput = 'unknown' | 'touch' | 'mouse' | 'pen' | 'keyboard';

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

/**
 * Observes browser-exposed environment capabilities for the whole application.
 * It deliberately does not guess physical screen size, a connected keyboard,
 * or whether a large display is being used for signage.
 */
export function useAdaptiveExperience(): void {
  useEffect(() => {
    const root = document.documentElement;
    const media = Object.fromEntries(
      Object.entries(POINTER_MEDIA).map(([key, query]) => [key, window.matchMedia(query)])
    ) as Record<keyof typeof POINTER_MEDIA, MediaQueryList>;

    let lastInput: LastInput = 'unknown';
    let frameId: number | null = null;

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
      scheduleUpdate();
    };

    const mediaLists = Object.values(media);
    mediaLists.forEach((query) => query.addEventListener?.('change', scheduleUpdate));
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('orientationchange', scheduleUpdate, { passive: true });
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
        'adaptiveOrientation',
      ].forEach((key) => delete root.dataset[key]);
      root.style.removeProperty('--gordiyeh-visual-viewport-height');
    };
  }, []);
}