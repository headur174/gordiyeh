import { useEffect, useRef } from 'react';

// A shared stack prevents parent dialogs from fighting with nested dialogs
// when more than one modal is open at the same time.
const activeDialogStack: HTMLElement[] = [];

const FOCUSABLE_SELECTOR = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Contains keyboard focus in an open dialog and restores the page state when it closes. */
export function useModalAccessibility<T extends HTMLElement = HTMLElement>(
  open: boolean,
  onClose?: () => void
) {
  const dialogRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;

    // Push this dialog so only the top-most modal handles document focus and keys.
    const previousStackIndex = activeDialogStack.indexOf(dialog);
    if (previousStackIndex !== -1) activeDialogStack.splice(previousStackIndex, 1);
    activeDialogStack.push(dialog);
    const isTopMostDialog = () => activeDialogStack[activeDialogStack.length - 1] === dialog;
    const previousTabIndex = dialog.getAttribute('tabindex');
    const inertState: Array<{ element: HTMLElement; inert: boolean }> = [];
    const boundary = document.getElementById('root') || document.body;
    let branch: Element = dialog;

    // Make sibling branches inert, but retain the branch containing this dialog.
    while (branch.parentElement) {
      const parent = branch.parentElement;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === branch || !(sibling instanceof HTMLElement)) continue;
        if (inertState.some((item) => item.element === sibling)) continue;
        inertState.push({ element: sibling, inert: sibling.inert });
        sibling.inert = true;
      }
      if (parent === boundary) break;
      branch = parent;
    }

    document.body.style.overflow = 'hidden';
    if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');

    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      .filter((item) => {
        if (item.hidden || item.getAttribute('aria-hidden') === 'true' || item.getAttribute('disabled') !== null) return false;
        const style = window.getComputedStyle(item);
        return style.display !== 'none' && style.visibility !== 'hidden' && item.getClientRects().length > 0;
      });
    const focusFirst = () => (focusable()[0] || dialog).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopMostDialog()) return;
      if (event.key === 'Escape' && onCloseRef.current) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      const activeIndex = items.indexOf(document.activeElement as HTMLElement);

      // Focus may land on a visible widget that became hidden/disabled or is
      // otherwise absent from the current tabbable list after a state update.
      if (activeIndex === -1) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && activeIndex === 0) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeIndex === items.length - 1) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!isTopMostDialog()) return;
      if (event.target instanceof Node && !dialog.contains(event.target)) focusFirst();
    };

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    focusFirst();

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      const dialogStackIndex = activeDialogStack.lastIndexOf(dialog);
      if (dialogStackIndex !== -1) activeDialogStack.splice(dialogStackIndex, 1);
      document.body.style.overflow = previousOverflow;
      inertState.forEach(({ element, inert }) => { element.inert = inert; });
      if (previousTabIndex === null) dialog.removeAttribute('tabindex');
      else dialog.setAttribute('tabindex', previousTabIndex);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  return dialogRef;
}
