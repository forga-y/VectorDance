import { Check, ChevronRight } from 'lucide-react';
import { getStatusDisplayLabel } from '../../constants/pipeline';
import type { CharacterRigSpec } from '../../types/character';
import type { MotionData } from '../../types/motion';
import type {
  PipelineSourceType,
  PipelineStageId,
  PipelineStageStatuses,
} from '../../types/pipeline';
import type { VlmDanceAnalysis } from '../../types/vlm';

interface PipelineContextStripProps {
  focusedStage: PipelineStageId;
  stageStatuses: PipelineStageStatuses;
  sourceType: PipelineSourceType;
  sourceTitle: string;
  hasActiveVideo: boolean;
  rawFrameCount?: number;
  vlmAnalysis: VlmDanceAnalysis;
  motionData: MotionData | null;
  activeCharacter: CharacterRigSpec;
  onFocusStage: (stage: PipelineStageId) => void;
}

export function PipelineContextStrip({
  focusedStage,
  stageStatuses,
  sourceType,
  sourceTitle,
  hasActiveVideo,
  rawFrameCount = 0,
  vlmAnalysis,
  motionData,
  activeCharacter,
  onFocusStage,
}: PipelineContextStripProps) {
  const frameCount = motionData?.frames.length ?? 0;
  const phaseCount = vlmAnalysis.phases.length;

  const nodes: Array<{
    id: PipelineStageId;
    step: string;
    title: string;
    hint: string;
  }> = [
    {
      id: 'video',
      step: '01',
      title: '源视频',
      hint:
        stageStatuses.video === 'skipped'
          ? '已跳过'
          : sourceType === 'empty'
          ? '待载入'
          : hasActiveVideo
          ? sourceTitle
          : '骨骼基准',
    },
    {
      id: 'pose',
      step: '02',
      title: '姿态提取',
      hint:
        stageStatuses.pose === 'skipped'
          ? '已跳过'
          : stageStatuses.pose === 'running'
          ? '提取中'
          : rawFrameCount > 0
          ? `${rawFrameCount} 帧`
          : '待提取',
    },
    {
      id: 'vlm',
      step: '03',
      title: 'VLM 语义',
      hint:
        stageStatuses.vlm === 'skipped'
          ? '已旁路'
          : stageStatuses.vlm === 'running'
          ? '分析中'
          : phaseCount > 0
          ? `${phaseCount} 段`
          : '可选',
    },
    {
      id: 'motion',
      step: '04',
      title: '标准动作',
      hint: frameCount > 0 ? `${frameCount} 帧` : '可导 JSON',
    },
    {
      id: 'retarget',
      step: '05',
      title: '角色驱动',
      hint: activeCharacter.name.split('·')[0].trim(),
    },
    {
      id: 'export',
      step: '06',
      title: '渲染导出',
      hint: stageStatuses.retarget === 'ready' ? '就绪' : '待数据',
    },
  ];

  return (
    <nav
      aria-label="工作台管线步骤"
      className="flex items-stretch overflow-x-auto rounded-xl bg-[var(--vd-surface)] border border-[var(--vd-border)] px-1.5"
    >
      {nodes.map((node, idx) => {
        const status = stageStatuses[node.id];
        const focused = focusedStage === node.id;
        const statusText = getStatusDisplayLabel(status);

        return (
          <div key={node.id} className="flex items-center flex-1 min-w-[132px]">
            <button
              type="button"
              onClick={() => onFocusStage(node.id)}
              title={`${node.title} · ${statusText} · ${node.hint}`}
              className={`relative w-full h-11 px-3 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                focused
                  ? 'text-[var(--vd-ink)] bg-[var(--vd-accent-soft)]/70'
                  : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-subtle)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`font-mono-tabular text-[11px] font-medium shrink-0 ${
                    focused ? 'text-[var(--vd-accent)]' : 'text-[var(--vd-ink-muted)]'
                  }`}
                >
                  {node.step}
                </span>
                <span
                  className={`text-xs truncate ${
                    focused ? 'font-semibold text-[var(--vd-ink)]' : 'font-medium text-[var(--vd-ink-secondary)]'
                  }`}
                >
                  {node.title}
                </span>
              </div>

              <span className="flex items-center gap-1 shrink-0 text-[11px] font-mono-tabular">
                {status === 'ready' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--vd-success)]" aria-label="已就绪" />
                ) : status === 'running' ? (
                  <span className="text-[var(--vd-accent)] font-sans font-medium">执行中</span>
                ) : status === 'error' ? (
                  <span className="text-[var(--vd-danger)] font-sans font-medium">异常</span>
                ) : status === 'skipped' ? (
                  <span className="text-[var(--vd-ink-muted)] font-sans">旁路</span>
                ) : (
                  <span className="text-[var(--vd-ink-muted)] max-w-[64px] truncate font-sans">
                    {node.hint}
                  </span>
                )}
              </span>

              {focused && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--vd-accent)]"
                />
              )}
            </button>

            {idx < nodes.length - 1 && (
              <ChevronRight
                className="w-3.5 h-3.5 text-[var(--vd-border-strong)] shrink-0 mx-0.5"
                aria-hidden="true"
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}
