import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  children: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--vd-accent)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer active:scale-[0.98]';

  const sizes = {
    sm: 'px-3 py-1.5 text-xs h-8 rounded-lg',
    md: 'px-4 py-2 text-sm h-9 rounded-lg',
  };

  const variants = {
    primary:
      'bg-[var(--vd-accent)] text-white hover:bg-[var(--vd-accent-hover)] shadow-[var(--vd-shadow-sm)]',
    secondary:
      'bg-[var(--vd-surface)] text-[var(--vd-ink)] border border-[var(--vd-border)] hover:border-[var(--vd-border-strong)] hover:bg-[var(--vd-surface-subtle)]',
    ghost:
      'bg-transparent text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]',
  };

  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
