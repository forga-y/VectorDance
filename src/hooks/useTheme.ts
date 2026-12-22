import { useEffect } from 'react';
import { applyThemeToDom, useUiStore, type ThemeMode } from '../stores/useUiStore';

export type { ThemeMode };

export function useTheme() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  return { theme, setTheme, toggleTheme };
}
