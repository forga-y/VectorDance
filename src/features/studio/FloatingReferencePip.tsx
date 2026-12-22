import { GripHorizontal, Maximize2, Minimize2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { VideoViewportMode } from '../../types/pipeline';

interface FloatingReferencePipProps {
  title: string;
  aspectRatio: number;
  hasRealVideo: boolean;
  hasRawPose: boolean;
  videoViewMode: VideoViewportMode;
  onChangeVideoViewMode: (mode: VideoViewportMode) => void;
  onClose: () => void;
  children: React.ReactNode;
}

export function FloatingReferencePip({
  title,
  aspectRatio,
  hasRealVideo,
  hasRawPose,
  videoViewMode,
  onChangeVideoViewMode,
  onClose,
  children,
}: FloatingReferencePipProps) {
  const [expanded, setExpanded] = useState(false);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(
    null
  );

  const clampedRatio = Math.max(0.55, Math.min(1.6, aspectRatio || 1));
  const width = expanded ? 288 : 208;
  const mediaHeight = Math.round(Math.max(170, Math.min(expanded ? 340 : 250, width / clampedRatio)));

  const resolvedMode: VideoViewportMode = !hasRealVideo
    ? 'skeleton'
    : videoViewMode === 'overlay' && !hasRawPose
    ? 'video'
    : videoViewMode;

  return (
    <div
      style={{
        width: `${width}px`,
        transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
      }}
      className="pointer-events-auto absolute right-3 bottom-3 z-30 rounded-xl overflow-hidden bg-[var(--vd-stage-dark)] border border-white/15 shadow-[var(--vd-shadow-lg)] flex flex-col select-none"
      aria-label="参考动作浮窗"
    >
      {/* Drag Handle Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            baseX: offset.x,
            baseY: offset.y,
          };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          setOffset({
            x: Math.max(-720, Math.min(12, dragRef.current.baseX + dx)),
            y: Math.max(-520, Math.min(12, dragRef.current.baseY + dy)),
          });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        className="h-7 px-2 flex items-center justify-between gap-1.5 bg-black/55 border-b border-white/10 text-white/85 cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className="flex items-center gap-1 min-w-0">
          <GripHorizontal className="w-3 h-3 text-white/45 shrink-0" />
          <span className="text-[10px] font-medium truncate">{title}</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? '缩小浮窗' : '放大浮窗'}
            aria-label={expanded ? '缩小浮窗' : '放大浮窗'}
            className="inline-flex items-center justify-center w-5 h-5 rounded text-white/65 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭参考浮窗"
            aria-label="关闭参考浮窗"
            className="inline-flex items-center justify-center w-5 h-5 rounded text-white/65 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Reference Monitor Body */}
      <div className="relative w-full overflow-hidden" style={{ height: `${mediaHeight}px` }}>
        {children}
      </div>

      {/* Compact View Mode Switcher Footer (only when real video exists) */}
      {hasRealVideo && (
        <div className="h-7 px-1.5 flex items-center justify-center gap-0.5 bg-black/55 border-t border-white/10 shrink-0">
          {(
            [
              { value: 'video', label: '原片', disabled: !hasRealVideo },
              { value: 'overlay', label: '叠加', disabled: !hasRealVideo || !hasRawPose },
              { value: 'skeleton', label: '骨骼', disabled: !hasRawPose },
            ] as const
          ).map((opt) => {
            const active = resolvedMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={opt.disabled}
                onClick={() => onChangeVideoViewMode(opt.value)}
                className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap ${
                  active ? 'bg-white text-[#111317]' : 'text-white/65 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
