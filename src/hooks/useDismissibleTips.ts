import { useCallback } from 'react';
import { useUiStore } from '../stores/useUiStore';

export function useDismissibleTips() {
  const dismissedIds = useUiStore((s) => s.dismissedTipIds);
  const dismissTip = useUiStore((s) => s.dismissTip);
  const resetTips = useUiStore((s) => s.resetTips);

  const isVisible = useCallback(
    (id: string) => !dismissedIds.includes(id),
    [dismissedIds]
  );

  return { isVisible, dismissTip, resetTips, dismissedCount: dismissedIds.length };
}
