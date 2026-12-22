import { HelpCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface TooltipProps {
  content: string;
  children?: ReactNode;
}

export function Tooltip({ content, children }: TooltipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={content}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] focus-visible:outline-2 focus-visible:outline-[var(--vd-accent)] rounded cursor-help"
      >
        {children ?? <HelpCircle className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 p-2.5 rounded-lg bg-[var(--vd-ink)] text-[var(--vd-canvas)] text-xs leading-relaxed shadow-lg z-40 pointer-events-none"
        >
          {content}
        </span>
      )}
    </span>
  );
}
