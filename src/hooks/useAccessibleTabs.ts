import { useCallback, useId } from 'react';
import type { KeyboardEvent } from 'react';

export type AccessibleTabDirection = 'ltr' | 'rtl';

/** Returns the next tab index for horizontal WAI-ARIA tabs. */
export function getAccessibleTabIndex(
  tabCount: number,
  currentIndex: number,
  key: string,
  direction: AccessibleTabDirection = 'rtl'
): number | null {
  if (tabCount <= 0 || currentIndex < 0 || currentIndex >= tabCount) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return tabCount - 1;

  let delta = 0;
  if (direction === 'rtl') {
    if (key === 'ArrowLeft') delta = 1;
    else if (key === 'ArrowRight') delta = -1;
  } else {
    if (key === 'ArrowRight') delta = 1;
    else if (key === 'ArrowLeft') delta = -1;
  }
  if (delta === 0) return null;
  return (currentIndex + delta + tabCount) % tabCount;
}

export function useAccessibleTabs<T extends string>(
  tabs: readonly T[],
  selected: T,
  onChange: (tab: T) => void,
  idPrefix: string,
  direction: AccessibleTabDirection = 'rtl'
) {
  const reactId = useId();
  const baseId = `${idPrefix}-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const getTabProps = useCallback((tab: T) => ({
    id: `${baseId}-tab-${tab}`,
    type: 'button' as const,
    role: 'tab' as const,
    'aria-selected': selected === tab,
    // All tabs switch the same persistent panel region; this keeps aria-controls valid
    // while inactive tab content is conditionally unmounted.
    'aria-controls': `${baseId}-panel`,
    tabIndex: selected === tab ? 0 : -1,
    onClick: () => onChange(tab),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      const currentIndex = tabs.indexOf(tab);
      const nextIndex = getAccessibleTabIndex(tabs.length, currentIndex, event.key, direction);
      if (nextIndex === null) return;

      event.preventDefault();
      const nextTab = tabs[nextIndex];
      onChange(nextTab);
      document.getElementById(`${baseId}-tab-${nextTab}`)?.focus();
    },
  }), [baseId, direction, onChange, selected, tabs]);

  const getPanelProps = useCallback((tab: T) => ({
    id: `${baseId}-panel`,
    role: 'tabpanel' as const,
    'aria-labelledby': `${baseId}-tab-${tab}`,
    tabIndex: 0,
  }), [baseId]);

  return { getTabProps, getPanelProps };
}
