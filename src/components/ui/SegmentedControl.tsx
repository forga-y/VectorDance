interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 rounded-lg bg-[var(--vd-surface-muted)] border border-[var(--vd-border)]/60 ${
        size === 'sm' ? 'p-0.5' : 'p-1'
      }`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            disabled={opt.disabled}
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`font-medium rounded-md transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs'
            } ${
              active
                ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
