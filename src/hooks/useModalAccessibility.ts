import { useEffect, useRef } from 'react';

// A shared stack prevents parent dialogs from fighting with nested dialogs.
const activeDialogStack: HTMLElement[] = [];

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Contains keyboard focus in an open dialog and restores the page state when it closes. */
export function useModalAccessibility<T extends HTMLElement = HTMLElement>(
  open: boolean,
  onClose?: () => void
) {
  const dialogRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;

    // Only the top-most open dialog handles focus and keyboard events.
    const previousStackIndex = activeDialogStack.indexOf(dialog);
    if (previousStackIndex !== -1) activeDialogStack.splice(previousStackIndex, 1);
    activeDialogStack.push(dialog);
    const isTopMostDialog = () => activeDialogStack[activeDialogStack.length - 1] === dialog;

    const previousTabIndex = dialog.getAttribute('tabindex');
    const inertState: Array<{ element: HTMLElement; inert: boolean }> = [];
    const boundary = document.getElementById('root') || document.body;
    let branch: Element = dialog;

    // Make sibling branches inert, while keeping the branch containing this dialog active.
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

    const focusable = () => Array.from(
      dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ).filter((item) => {
      if (
        item.tabIndex < 0 ||
        item.hidden ||
        item.matches(':disabled') ||
        item.closest('[inert], [aria-hidden="true"]')
      ) return false;

      const style = window.getComputedStyle(item);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.visibility !== 'collapse' &&
        item.getClientRects().length > 0
      );
    });

    const focusFirst = () => {
      const first = focusable()[0];
      (first || dialog).focus();
    };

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
      event.preventDefault();

      if (items.length === 0) {
        dialog.focus();
        return;
      }

      // Cycle explicitly rather than relying on the browser's native tab order.
      // This also recovers when a control was hidden or disabled after receiving focus.
      const activeIndex = items.indexOf(document.activeElement as HTMLElement);
      let nextIndex: number;
      if (activeIndex < 0) {
        nextIndex = event.shiftKey ? items.length - 1 : 0;
      } else if (event.shiftKey) {
        nextIndex = activeIndex === 0 ? items.length - 1 : activeIndex - 1;
      } else {
        nextIndex = activeIndex === items.length - 1 ? 0 : activeIndex + 1;
      }

      items[nextIndex].focus();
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

      const stackIndex = activeDialogStack.lastIndexOf(dialog);
      if (stackIndex !== -1) activeDialogStack.splice(stackIndex, 1);

      document.body.style.overflow = previousOverflow;
      inertState.forEach(({ element, inert }) => { element.inert = inert; });

      if (previousTabIndex === null) dialog.removeAttribute('tabindex');
      else dialog.setAttribute('tabindex', previousTabIndex);

      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  return dialogRef;
}
