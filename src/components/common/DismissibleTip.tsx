import { Info, X } from 'lucide-react';

interface DismissibleTipProps {
  title: string;
  body: string;
  visible: boolean;
  onDismiss: () => void;
  compact?: boolean;
}

export function DismissibleTip({
  title,
  body,
  visible,
  onDismiss,
  compact = false,
}: DismissibleTipProps) {
  if (!visible) return null;

  return (
    <aside
      aria-label={title}
      className={`flex items-center justify-between gap-3 rounded-xl bg-[var(--vd-surface-subtle)] border border-[var(--vd-border)] ${
        compact ? 'px-3.5 py-2 text-xs' : 'px-4 py-2.5 text-[13px]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Info className="w-3.5 h-3.5 shrink-0 text-[var(--vd-accent)]" />
        <p className="text-[var(--vd-ink-muted)] leading-snug truncate">
          <span className="font-medium text-[var(--vd-ink)] mr-1.5">{title}</span>
          <span>{body}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="关闭提示"
        className="p-1 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </aside>
  );
}
