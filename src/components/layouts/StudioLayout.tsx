import type { ReactNode } from 'react';
import { STUDIO_NAV_ITEMS } from '../../constants/navigation';
import type { AppPage } from '../../types/pipeline';
import { Button } from '../ui/Button';

interface StudioLayoutProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  onOpenExport: () => void;
  children: ReactNode;
}

export function StudioLayout({
  activePage,
  onNavigate,
  onOpenExport,
  children,
}: StudioLayoutProps) {
  const isFullBleed = activePage === 'studio' || activePage === 'characters';
  const hasPagePrimaryCta = activePage === 'characters';

  return (
    <div
      className={`flex flex-col bg-[var(--vd-canvas)] text-[var(--vd-ink)] overflow-x-hidden ${
        isFullBleed ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Strict 3-zone Top Bar Contract — sleek 48px architectural strip */}
      <header className="sticky top-0 z-30 h-12 shrink-0 bg-[var(--vd-surface)] border-b border-[var(--vd-border)]">
        <div
          className={`h-full mx-auto px-4 lg:px-6 flex items-center justify-between gap-6 ${
            isFullBleed ? 'w-full' : 'max-w-[1440px]'
          }`}
        >
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="font-display text-[16px] font-bold tracking-[-0.03em] text-[var(--vd-ink)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            VectorDance
          </button>

          <nav aria-label="主导航" className="flex items-center gap-6 sm:gap-8 h-full">
            {STUDIO_NAV_ITEMS.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative h-full inline-flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--vd-ink)]'
                      : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--vd-accent)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <Button
              variant={hasPagePrimaryCta ? 'secondary' : 'primary'}
              size="sm"
              onClick={onOpenExport}
              className="h-7 px-3 rounded-md text-xs whitespace-nowrap"
            >
              导出视频
            </Button>
          </div>
        </div>
      </header>

      {isFullBleed ? (
        <main className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
          {children}
        </main>
      ) : (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 lg:px-8 py-7">
          {children}
        </main>
      )}
    </div>
  );
}
