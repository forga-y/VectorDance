import { Play, SkipForward } from 'lucide-react';
import {
  getStatusDisplayLabel,
  PIPELINE_GRAPH_EDGES,
  PIPELINE_GRAPH_NODES,
} from '../../constants/pipeline';
import type { CharacterRigSpec } from '../../types/character';
import type { MotionData } from '../../types/motion';
import type {
  PipelineSourceType,
  PipelineStageId,
  PipelineStageStatuses,
} from '../../types/pipeline';
import type { VlmDanceAnalysis } from '../../types/vlm';

interface PipelineNodeCanvasProps {
  focusedStage: PipelineStageId;
  stageStatuses: PipelineStageStatuses;
  sourceType: PipelineSourceType;
  sourceTitle: string;
  hasActiveVideo: boolean;
  rawFrameCount: number;
  vlmAnalysis: VlmDanceAnalysis;
  motionData: MotionData | null;
  activeCharacter: CharacterRigSpec;
  onFocusStage: (stage: PipelineStageId) => void;
  onRunPoseExtract: () => void;
  onRunMotionNormalize: () => void;
  onRunVlm: () => void;
  onSkipVlm: () => void;
  onRunRetarget: () => void;
  onOpenExport: () => void;
}

const NODE_W = 168;
const NODE_H = 74;

export function PipelineNodeCanvas({
  focusedStage,
  stageStatuses,
  sourceType,
  sourceTitle,
  hasActiveVideo,
  rawFrameCount,
  vlmAnalysis,
  motionData,
  activeCharacter,
  onFocusStage,
  onRunPoseExtract,
  onRunMotionNormalize,
  onRunVlm,
  onSkipVlm,
  onRunRetarget,
  onOpenExport,
}: PipelineNodeCanvasProps) {
  const nodeMap = Object.fromEntries(PIPELINE_GRAPH_NODES.map((n) => [n.id, n]));

  const summaryFor = (id: PipelineStageId): string => {
    switch (id) {
      case 'video':
        if (stageStatuses.video === 'skipped') return '已旁路 (JSON直驱)';
        if (sourceType === 'empty') return '等待上传或选样片';
        return hasActiveVideo ? sourceTitle : `${sourceTitle} (纯骨骼)`;
      case 'pose':
        if (stageStatuses.pose === 'skipped') return '已旁路 (JSON直驱)';
        if (stageStatuses.pose === 'running') return 'MediaPipe 识别中…';
        return rawFrameCount > 0 ? `${rawFrameCount} 帧关键点` : '待提取骨骼点';
      case 'vlm':
        if (stageStatuses.vlm === 'skipped') return '可选 · 已跳过';
        return vlmAnalysis.phases.length > 0
          ? `${vlmAnalysis.phases.length} 段落 · ${vlmAnalysis.tempoEstimateBpm} BPM`
          : '待分析语义节拍';
      case 'motion':
        return motionData
          ? `${motionData.frames.length} 帧${motionData.source.vlm_modulated ? ' · 闭环调优' : ''}`
          : '等待帧数据或导入 JSON';
      case 'retarget':
        return activeCharacter.name;
      case 'export':
        return stageStatuses.retarget === 'ready' ? 'MP4 / WebM 就绪' : '等待渲染数据';
    }
  };

  const quickRunFor = (id: PipelineStageId) => {
    if (id === 'pose') onRunPoseExtract();
    else if (id === 'vlm') onRunVlm();
    else if (id === 'motion') onRunMotionNormalize();
    else if (id === 'retarget') onRunRetarget();
    else if (id === 'export') onOpenExport();
  };

  return (
    <section
      aria-label="DAG 工作流节点画布"
      className="rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] overflow-x-auto"
    >
      <div className="relative min-w-[1076px] h-[222px] bg-[radial-gradient(var(--vd-border-strong)_1px,transparent_1px)] [background-size:20px_20px]">
        <svg
          viewBox="0 0 1076 222"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {PIPELINE_GRAPH_EDGES.map((edge) => {
            const src = nodeMap[edge.from];
            const dst = nodeMap[edge.to];
            if (!src || !dst) return null;

            const x1 = src.x + NODE_W;
            const y1 = src.y + NODE_H * 0.5;
            const x2 = dst.x;
            const y2 = dst.y + NODE_H * 0.5;
            const dx = Math.max(32, (x2 - x1) * 0.5);
            const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

            const activeEdge =
              stageStatuses[edge.from] === 'ready' && stageStatuses[edge.to] !== 'skipped';

            return (
              <g key={edge.id}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={activeEdge ? 'var(--vd-accent)' : 'var(--vd-border-strong)'}
                  strokeWidth={activeEdge ? '1.75' : '1.25'}
                  strokeDasharray={edge.dashed ? '4 4' : undefined}
                  opacity={stageStatuses[edge.from] === 'skipped' ? 0.3 : 0.85}
                />
                {edge.label && (
                  <text
                    x={(x1 + x2) * 0.5}
                    y={(y1 + y2) * 0.5 - 6}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--vd-ink-muted)"
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {PIPELINE_GRAPH_NODES.map((node) => {
          const st = stageStatuses[node.id];
          const isFocused = focusedStage === node.id;
          const isSkipped = st === 'skipped';

          return (
            <div
              key={node.id}
              onClick={() => onFocusStage(node.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onFocusStage(node.id);
                }
              }}
              style={{
                left: `${node.x}px`,
                top: `${node.y}px`,
                width: `${NODE_W}px`,
                height: `${NODE_H}px`,
              }}
              className={`absolute rounded-xl border px-3 py-2.5 flex flex-col justify-between transition-all duration-150 cursor-pointer select-none shadow-[var(--vd-shadow-sm)] ${
                isFocused
                  ? 'bg-[var(--vd-surface)] border-[var(--vd-accent)] ring-2 ring-[var(--vd-accent)]/15'
                  : isSkipped
                  ? 'bg-[var(--vd-surface-subtle)] border-dashed border-[var(--vd-border-strong)] opacity-75'
                  : 'bg-[var(--vd-surface)] border-[var(--vd-border)] hover:border-[var(--vd-border-strong)]'
              }`}
            >
              {node.id !== 'video' && (
                <span
                  aria-hidden="true"
                  className="absolute -left-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[var(--vd-surface)] border border-[var(--vd-border-strong)]"
                />
              )}
              {node.id !== 'export' && (
                <span
                  aria-hidden="true"
                  className="absolute -right-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[var(--vd-surface)] border border-[var(--vd-accent)]"
                />
              )}

              <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className="font-mono-tabular text-[var(--vd-ink-muted)]">
                  {node.step}
                </span>
                <span
                  className={`font-medium ${
                    st === 'ready'
                      ? 'text-[var(--vd-success)]'
                      : st === 'error'
                      ? 'text-[var(--vd-danger)]'
                      : st === 'running'
                      ? 'text-[var(--vd-accent)]'
                      : 'text-[var(--vd-ink-muted)]'
                  }`}
                >
                  {getStatusDisplayLabel(st)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-semibold text-[var(--vd-ink)] truncate">
                  {node.title}
                </p>

                <div className="flex items-center gap-0.5 shrink-0">
                  {node.id !== 'video' && (
                    <button
                      type="button"
                      title={`执行 ${node.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onFocusStage(node.id);
                        quickRunFor(node.id);
                      }}
                      className="p-1 rounded-md hover:bg-[var(--vd-surface-muted)] text-[var(--vd-ink-muted)] hover:text-[var(--vd-accent)] cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                    </button>
                  )}
                  {node.id === 'vlm' && (
                    <button
                      type="button"
                      title="跳过 VLM 节点"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSkipVlm();
                      }}
                      className="p-1 rounded-md hover:bg-[var(--vd-surface-muted)] text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] cursor-pointer"
                    >
                      <SkipForward className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[10px] text-[var(--vd-ink-muted)] truncate">
                {summaryFor(node.id)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
