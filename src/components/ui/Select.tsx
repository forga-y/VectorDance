import { Check, ChevronDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  meta?: string;
  disabled?: boolean;
}

interface SelectProps<T extends string = string> {
  id?: string;
  ariaLabel?: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  variant?: 'default' | 'ghost';
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  disabled?: boolean;
  className?: string;
  menuMinWidth?: number;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  openUp: boolean;
}

export function Select<T extends string = string>({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = '请选择…',
  variant = 'default',
  size = 'md',
  align = 'left',
  disabled = false,
  className = '',
  menuMinWidth = 220,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const estimatedHeight = Math.min(320, options.length * 46 + 12);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, Math.min(menuMinWidth, window.innerWidth - 24));

    let left = align === 'right' ? rect.right - width : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));

    setCoords({
      top: openUp ? rect.top - gap : rect.bottom + gap,
      left,
      width,
      openUp,
    });
  }, [align, menuMinWidth, options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(idx >= 0 ? idx : options.findIndex((o) => !o.disabled));
  }, [open, options, updatePosition, value]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleViewportChange = () => updatePosition();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updatePosition]);

  const moveHighlight = (dir: 1 | -1) => {
    if (!options.length) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i += 1) {
      next = (next + dir + options.length) % options.length;
      if (!options[next].disabled) {
        setActiveIndex(next);
        break;
      }
    }
  };

  const commitOption = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveHighlight(1);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveHighlight(-1);
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (activeIndex >= 0 && options[activeIndex]) {
        commitOption(options[activeIndex]);
      }
    }
  };

  const sizeClass =
    size === 'sm' ? 'h-7 px-2 text-xs gap-1.5' : 'h-9 px-3 text-xs gap-2';

  const variantClass =
    variant === 'ghost'
      ? open
        ? 'bg-[var(--vd-surface-subtle)] border-[var(--vd-border-strong)] text-[var(--vd-ink)]'
        : 'bg-transparent border-transparent text-[var(--vd-ink)] hover:bg-[var(--vd-surface-subtle)] hover:border-[var(--vd-border)]'
      : open
      ? 'bg-[var(--vd-surface)] border-[var(--vd-accent)] ring-2 ring-[var(--vd-accent)]/12 text-[var(--vd-ink)]'
      : 'bg-[var(--vd-surface-subtle)] border-[var(--vd-border)] text-[var(--vd-ink)] hover:border-[var(--vd-border-strong)] hover:bg-[var(--vd-surface)]';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between rounded-lg border font-medium transition-all duration-150 cursor-pointer select-none min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--vd-accent)] disabled:opacity-45 disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
      >
        <span className={`truncate ${selectedOption ? '' : 'text-[var(--vd-ink-muted)] font-normal'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[var(--vd-ink-muted)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--vd-ink)]' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              transform: coords.openUp ? 'translateY(-100%)' : undefined,
              transformOrigin: coords.openUp ? 'bottom center' : 'top center',
            }}
            className="fixed z-50 p-1 rounded-xl bg-[var(--vd-surface)] border border-[var(--vd-border)] shadow-[var(--vd-shadow-lg)] max-h-72 overflow-y-auto vd-popover-in"
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value;
              const highlighted = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIndex(idx);
                  }}
                  onClick={() => commitOption(opt)}
                  className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    selected
                      ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-ink)]'
                      : highlighted
                      ? 'bg-[var(--vd-surface-subtle)] text-[var(--vd-ink)]'
                      : 'text-[var(--vd-ink-secondary)] hover:bg-[var(--vd-surface-subtle)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          selected ? 'font-semibold text-[var(--vd-accent)]' : 'font-medium text-[var(--vd-ink)]'
                        }`}
                      >
                        {opt.label}
                      </span>
                      {opt.meta && (
                        <span className="font-mono-tabular text-[10px] text-[var(--vd-ink-muted)] shrink-0">
                          {opt.meta}
                        </span>
                      )}
                    </div>
                    {opt.description && (
                      <p className="text-[11px] text-[var(--vd-ink-muted)] truncate mt-0.5 leading-snug">
                        {opt.description}
                      </p>
                    )}
                  </div>

                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    {selected && <Check className="w-3.5 h-3.5 text-[var(--vd-accent)]" />}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
