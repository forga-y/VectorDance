import { useEffect, type ReactNode } from 'react';
import { applyThemeToDom, useUiStore } from '../stores/useUiStore';

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const theme = useUiStore((s) => s.theme);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  return <>{children}</>;
}
