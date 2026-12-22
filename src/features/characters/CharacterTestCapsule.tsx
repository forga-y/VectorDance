import { Box, Pause, Play, Sparkles } from 'lucide-react';
import type { ExpressionMood } from '@vectordance/character-engine';
import { Select } from '../../components/ui/Select';
import { CHARACTER_TEST_CLIPS, type CharacterTestClipId } from '../../data/characterTestMotion';
import { formatTimecode } from '../../utils/formatters';

export type ExpressionChoice = 'auto' | ExpressionMood;

const EXPRESSION_OPTIONS: Array<{ value: ExpressionChoice; label: string }> = [
  { value: 'auto', label: '自动随动' },
  { value: 'serene', label: '恬静' },
  { value: 'joy', label: '欢悦' },
  { value: 'focused', label: '专注' },
  { value: 'tender', label: '柔美' },
];

interface CharacterTestCapsuleProps {
  isPlaying: boolean;
  currentTime: number;
  testClipId: CharacterTestClipId;
  isLayeredAsset: boolean;
  exprChoice: ExpressionChoice;
  volume3D: boolean;
  onTogglePlay: () => void;
  onChangeClip: (id: CharacterTestClipId) => void;
  onChangeExpr: (choice: ExpressionChoice) => void;
  onToggleVolume3D: () => void;
}

export function CharacterTestCapsule({
  isPlaying,
  currentTime,
  testClipId,
  isLayeredAsset,
  exprChoice,
  volume3D,
  onTogglePlay,
  onChangeClip,
  onChangeExpr,
  onToggleVolume3D,
}: CharacterTestCapsuleProps) {
  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-[var(--vd-surface)]/88 backdrop-blur-md border border-[var(--vd-border)] shadow-[var(--vd-shadow-lg)]">
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? '暂停测试动作' : '播放测试动作'}
        className="w-7 h-7 rounded-full bg-[var(--vd-ink)] text-[var(--vd-surface)] flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer shrink-0"
      >
        {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 ml-0.5" />}
      </button>

      <span className="font-mono-tabular text-[11px] text-[var(--vd-ink-muted)] shrink-0 pr-0.5">
        {formatTimecode(currentTime)}
      </span>

      <span aria-hidden="true" className="h-4 w-px bg-[var(--vd-border)] shrink-0" />

      <Select
        ariaLabel="选择角色标准测试动作"
        variant="ghost"
        size="sm"
        align="left"
        menuMinWidth={210}
        className="min-w-0 w-[148px] sm:w-[196px]"
        value={testClipId}
        onChange={(id) => onChangeClip(id as CharacterTestClipId)}
        options={CHARACTER_TEST_CLIPS.map((clip) => ({
          value: clip.id,
          label: clip.label,
          meta: `${clip.duration.toFixed(1)}s`,
        }))}
      />

      {isLayeredAsset && (
        <>
          <span aria-hidden="true" className="h-4 w-px bg-[var(--vd-border)] shrink-0 hidden sm:inline-block" />

          <button
            type="button"
            onClick={onToggleVolume3D}
            title="切换 2.5D 立体光影与视差 / 纯 2D 平面"
            className={`hidden sm:inline-flex items-center gap-1 h-7 px-2 rounded-full text-[11px] font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              volume3D
                ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]'
            }`}
          >
            <Box className="w-3 h-3" />
            <span>{volume3D ? '2.5D' : '平面'}</span>
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-[var(--vd-border)] shrink-0 hidden md:inline-block" />

          <div className="hidden md:flex items-center gap-1 shrink-0">
            <Sparkles className="w-3 h-3 text-[var(--vd-ink-muted)] shrink-0" />
            <Select
              ariaLabel="预览角色表情情绪"
              variant="ghost"
              size="sm"
              align="right"
              menuMinWidth={128}
              className="w-[88px]"
              value={exprChoice}
              onChange={(v) => onChangeExpr(v as ExpressionChoice)}
              options={EXPRESSION_OPTIONS}
            />
          </div>
        </>
      )}
    </div>
  );
}
