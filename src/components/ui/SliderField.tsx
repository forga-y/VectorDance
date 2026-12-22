import { Tooltip } from './Tooltip';

interface SliderFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  tooltip?: string;
  onChange: (value: number) => void;
}

export function SliderField({
  id,
  label,
  value,
  min,
  max,
  step,
  displayValue,
  tooltip,
  onChange,
}: SliderFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="inline-flex items-center gap-1.5 font-medium text-[var(--vd-ink)]">
          <span>{label}</span>
          {tooltip && <Tooltip content={tooltip} />}
        </label>
        <span className="font-mono-tabular text-[var(--vd-ink-muted)]">{displayValue}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-lg appearance-none bg-[var(--vd-surface-muted)] accent-[var(--vd-accent)] cursor-pointer"
      />
    </div>
  );
}
