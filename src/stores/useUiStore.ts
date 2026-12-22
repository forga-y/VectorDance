import { create } from 'zustand';
import { STORAGE_KEYS } from '../constants/storage';
import type { AppPage, MotionLabTab } from '../types/pipeline';

export type ThemeMode = 'light' | 'dark';

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    return localStorage.getItem(STORAGE_KEYS.THEME) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readInitialDismissedTips(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DISMISSED_TIPS);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

interface UiState {
  activePage: AppPage;
  motionLabTab: MotionLabTab;
  exportDialogOpen: boolean;
  theme: ThemeMode;
  dismissedTipIds: string[];
  setActivePage: (page: AppPage, tab?: MotionLabTab) => void;
  setMotionLabTab: (tab: MotionLabTab) => void;
  setExportDialogOpen: (open: boolean) => void;
  setTheme: (next: ThemeMode | ((prev: ThemeMode) => ThemeMode)) => void;
  toggleTheme: () => void;
  dismissTip: (id: string) => void;
  resetTips: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  activePage: 'studio',
  motionLabTab: 'curves',
  exportDialogOpen: false,
  theme: readInitialTheme(),
  dismissedTipIds: readInitialDismissedTips(),

  setActivePage: (page, tab) =>
    set((state) => ({
      activePage: page,
      motionLabTab: tab ?? state.motionLabTab,
    })),

  setMotionLabTab: (tab) => set({ motionLabTab: tab }),

  setExportDialogOpen: (open) => set({ exportDialogOpen: open }),

  setTheme: (next) =>
    set((state) => {
      const resolved = typeof next === 'function' ? next(state.theme) : next;
      applyThemeToDom(resolved);
      try {
        localStorage.setItem(STORAGE_KEYS.THEME, resolved);
      } catch {
        // Ignore storage write errors
      }
      return { theme: resolved };
    }),

  toggleTheme: () =>
    set((state) => {
      const resolved: ThemeMode = state.theme === 'light' ? 'dark' : 'light';
      applyThemeToDom(resolved);
      try {
        localStorage.setItem(STORAGE_KEYS.THEME, resolved);
      } catch {
        // Ignore storage write errors
      }
      return { theme: resolved };
    }),

  dismissTip: (id) =>
    set((state) => {
      if (state.dismissedTipIds.includes(id)) return state;
      const next = [...state.dismissedTipIds, id];
      try {
        localStorage.setItem(STORAGE_KEYS.DISMISSED_TIPS, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return { dismissedTipIds: next };
    }),

  resetTips: () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.DISMISSED_TIPS);
    } catch {
      // Ignore storage write errors
    }
    set({ dismissedTipIds: [] });
  },
}));
