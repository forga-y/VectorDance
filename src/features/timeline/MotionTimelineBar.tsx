import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { MotionFrame } from '../../types/motion';
import type { VlmDanceAnalysis } from '../../types/vlm';
import { formatTimecode } from '../../utils/formatters';

interface MotionTimelineBarProps {
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  frames: MotionFrame[];
  vlmAnalysis: VlmDanceAnalysis;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onChangeSpeed: (rate: number) => void;
}

export function MotionTimelineBar({
  duration,
  currentTime,
  isPlaying,
  playbackRate,
  frames,
  vlmAnalysis,
  onTogglePlay,
  onSeek,
  onChangeSpeed,
}: MotionTimelineBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [lanesOpen, setLanesOpen] = useState(true);

  const keyframePositions = useMemo(() => {
    if (!duration) return [];
    return frames
      .filter((f) => f.is_keyframe)
      .map((f) => ({
        t: f.t,
        pct: Math.min(99.5, Math.max(0.5, (f.t / duration) * 100)),
        hasEvent: Boolean(f.events && f.events.length > 0),
      }));
  }, [frames, duration]);

  const activePhase = useMemo(() => {
    return vlmAnalysis.phases.find(
      (p) => currentTime >= p.start && currentTime <= p.end
    );
  }, [vlmAnalysis.phases, currentTime]);

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const scrubFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || duration <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  return (
    <section
      aria-label="全局同步动作时间轴"
      className="shrink-0 bg-[var(--vd-surface)] border-t border-[var(--vd-border)]"
    >
      {/* Compact Pro NLE Transport Row */}
      <div className={`h-10 px-4 flex items-center justify-between gap-3 ${lanesOpen ? 'border-b border-[var(--vd-border)]/80' : ''}`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? '暂停播放' : '开始播放'}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-[var(--vd-accent)] text-white hover:bg-[var(--vd-accent-hover)] transition-all active:scale-95 cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - 1 / 30))}
            aria-label="上一帧"
            title="上一帧 (-1/30s)"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onSeek(Math.min(duration, currentTime + 1 / 30))}
            aria-label="下一帧"
            title="下一帧 (+1/30s)"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="回到起点"
            title="回到起点"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <span className="font-mono-tabular text-xs font-medium text-[var(--vd-ink)] ml-2 whitespace-nowrap">
            {formatTimecode(currentTime)}
            <span className="font-normal text-[var(--vd-ink-muted)]"> / {formatTimecode(duration)}</span>
          </span>

          {activePhase && (
            <span className="hidden md:inline-block text-xs text-[var(--vd-ink-muted)] ml-3 pl-3 border-l border-[var(--vd-border)] truncate">
              <span className="text-[var(--vd-ink)] font-medium">{activePhase.name}</span>
              <span className="mx-1.5 opacity-40">·</span>
              <span>{activePhase.note}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--vd-surface-muted)] border border-[var(--vd-border)]/60 shrink-0">
            {[0.5, 1, 1.25].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onChangeSpeed(rate)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular font-medium transition-all cursor-pointer ${
                  playbackRate === rate
                    ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                    : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setLanesOpen((v) => !v)}
            title={lanesOpen ? '收起轨道' : '展开轨道'}
            aria-label={lanesOpen ? '收起时间轴轨道' : '展开时间轴轨道'}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer"
          >
            {lanesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Edge-to-edge Hairline Two-Lane Scrubber */}
      {lanesOpen && (
      <div className="flex bg-[var(--vd-surface-subtle)] overflow-hidden">
        <div className="w-16 shrink-0 border-r border-[var(--vd-border)] bg-[var(--vd-surface-muted)]/40 text-[10px] text-[var(--vd-ink-muted)] select-none">
          <div className="h-7 px-3 flex items-center border-b border-[var(--vd-border)] font-medium">
            语义
          </div>
          <div className="h-5 px-3 flex items-center font-medium">
            关键帧
          </div>
        </div>

        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="动作时间轴游标"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Number(currentTime.toFixed(2))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 0.1));
            if (e.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 0.1));
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            scrubFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragging) scrubFromClientX(e.clientX);
          }}
          onPointerUp={() => setDragging(false)}
          className="relative flex-1 overflow-hidden select-none cursor-ew-resize focus-visible:outline-2 focus-visible:outline-[var(--vd-accent)]"
        >
          {/* Lane 1: Semantic VLM Phases */}
          <div className="relative h-7 border-b border-[var(--vd-border)]">
            {vlmAnalysis.phases.length === 0 ? (
              <div className="h-full px-3 flex items-center text-[11px] text-[var(--vd-ink-muted)]">
                暂无语义分段（不影响角色实时驱动）
              </div>
            ) : (
              vlmAnalysis.phases.map((phase, idx) => {
                const left = (phase.start / Math.max(0.1, duration)) * 100;
                const width = ((phase.end - phase.start) / Math.max(0.1, duration)) * 100;
                const isCurrent = currentTime >= phase.start && currentTime <= phase.end;
                return (
                  <div
                    key={`${phase.name}-${idx}`}
                    style={{ left: `${left}%`, width: `${width}%` }}
                    className={`absolute top-0 bottom-0 px-2.5 flex items-center text-[11px] font-medium border-r border-[var(--vd-border)] last:border-r-0 truncate transition-colors ${
                      isCurrent
                        ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                        : 'text-[var(--vd-ink-muted)]'
                    }`}
                  >
                    {phase.name}
                  </div>
                );
              })
            )}
          </div>

          {/* Lane 2: Motion Data Keyframes */}
          <div className="relative h-5 bg-[var(--vd-surface-muted)]/35 flex items-center">
            {keyframePositions.map((kf, idx) => (
              <span
                key={idx}
                style={{ left: `${kf.pct}%` }}
                title={`关键帧 ${formatTimecode(kf.t)}`}
                className={`absolute -translate-x-1/2 rotate-45 pointer-events-none ${
                  kf.hasEvent
                    ? 'w-2 h-2 bg-[var(--vd-accent)]'
                    : 'w-1.5 h-1.5 bg-[var(--vd-border-strong)]'
                }`}
              />
            ))}
          </div>

          {/* Unified Precision Playhead */}
          <div
            style={{ left: `${progressPct}%` }}
            className="absolute top-0 bottom-0 -translate-x-1/2 w-[1.5px] bg-[var(--vd-accent)] pointer-events-none"
          >
            <span className="block w-2.5 h-2.5 -ml-[4.25px] -mt-[1px] rotate-45 rounded-[1px] bg-[var(--vd-accent)]" />
          </div>
        </div>
      </div>
      )}
    </section>
  );
}
