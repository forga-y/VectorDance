import {
  Bookmark,
  ChevronRight,
  Download,
  FileJson,
  PanelRightClose,
  RefreshCw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { SliderField } from '../../components/ui/SliderField';
import { Tooltip } from '../../components/ui/Tooltip';
import { SAMPLE_DANCE_CLIPS } from '../../data/sampleDances';
import type { CharacterRigSpec } from '../../types/character';
import type { MotionData, MotionQualityReport } from '../../types/motion';
import type {
  AppPage,
  MotionLabTab,
  PipelineSourceType,
  PipelineStageId,
  PipelineStageStatuses,
  VideoViewportMode,
} from '../../types/pipeline';
import type { VlmDanceAnalysis } from '../../types/vlm';
import { downloadTextFile, formatTimecode } from '../../utils/formatters';

interface PipelineNodeInspectorProps {
  focusedStage: PipelineStageId;
  stageStatuses: PipelineStageStatuses;
  autoChain: boolean;
  sourceType: PipelineSourceType;
  selectedClipId: string;
  customTitle: string | null;
  videoAspectRatio: number;
  videoViewMode: VideoViewportMode;
  rawFrameCount: number;
  sourceDuration: number;
  motionData: MotionData | null;
  vlmAnalysis: VlmDanceAnalysis;
  availableCharacters: CharacterRigSpec[];
  activeCharacter: CharacterRigSpec;
  smoothing: number;
  exaggeration: number;
  preservePeaks: boolean;
  springFollow: boolean;
  captureHands: boolean;
  useVlmModulation: boolean;
  hasActiveVideo: boolean;
  qualityReport: MotionQualityReport;
  uploadProgress: number | null;
  isAnalyzingVlm: boolean;
  isSaving: boolean;
  onFocusStage: (stage: PipelineStageId) => void;
  onToggleAutoChain: () => void;
  onSelectClip: (clipId: string) => void;
  onUploadVideo: (file: File) => void;
  onChangeVideoViewMode: (mode: VideoViewportMode) => void;
  onToggleCaptureHands: (next: boolean) => void;
  onRunPoseExtract: () => void;
  onImportMotionJson: (file: File) => void;
  onRunMotionNormalize: () => void;
  onRunVlm: () => void;
  onSkipVlm: () => void;
  onToggleVlmModulation: () => void;
  onRunRetarget: () => void;
  onSelectCharacter: (id: string) => void;
  onChangeSmoothing: (v: number) => void;
  onChangeExaggeration: (v: number) => void;
  onTogglePreservePeaks: () => void;
  onToggleSpringFollow: () => void;
  onSaveProject: () => void;
  onOpenExport: () => void;
  onNavigate: (page: AppPage, tab?: MotionLabTab) => void;
  onSeek: (t: number) => void;
  /** Optional desktop collapse handler for maximizing the dual stage */
  onCollapse?: () => void;
}

type InspectorSectionId = 'source' | 'motion' | 'retarget' | 'quality';

const STAGE_TO_SECTION: Record<PipelineStageId, InspectorSectionId> = {
  video: 'source',
  pose: 'motion',
  vlm: 'motion',
  motion: 'motion',
  retarget: 'retarget',
  export: 'quality',
};

function formatAspectLabel(ratio: number): string {
  if (Math.abs(ratio - 9 / 16) < 0.08) return '9:16 竖屏';
  if (Math.abs(ratio - 16 / 9) < 0.12) return '16:9 横屏';
  if (Math.abs(ratio - 3 / 4) < 0.08) return '3:4 竖屏';
  if (Math.abs(ratio - 4 / 3) < 0.08) return '4:3 横屏';
  if (Math.abs(ratio - 1) < 0.08) return '1:1 方屏';
  return `${ratio.toFixed(2)}:1`;
}

function StudioSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-[var(--vd-accent)]' : 'bg-[var(--vd-border-strong)]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-[15px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

function InspectorSection({
  id,
  title,
  summary,
  open,
  highlighted,
  activeStatus,
  onToggle,
  sectionRef,
  children,
}: {
  id: InspectorSectionId;
  title: string;
  summary?: string;
  open: boolean;
  highlighted?: boolean;
  activeStatus?: 'running' | null;
  onToggle: (id: InspectorSectionId) => void;
  sectionRef?: (el: HTMLElement | null) => void;
  children: React.ReactNode;
}) {
  return (
    <section
      ref={sectionRef}
      data-inspector-section={id}
      className={`border-b border-[var(--vd-border)] transition-colors ${
        highlighted ? 'bg-[var(--vd-accent-soft)]/35' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        className="w-full h-10 px-4 flex items-center justify-between gap-2 text-left hover:bg-[var(--vd-surface-subtle)] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <ChevronRight
            className={`w-3.5 h-3.5 text-[var(--vd-ink-muted)] shrink-0 transition-transform duration-150 ${
              open ? 'rotate-90' : ''
            }`}
          />
          <span className="text-xs font-semibold text-[var(--vd-ink)] truncate">{title}</span>
          {activeStatus === 'running' && (
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-[var(--vd-accent)] animate-pulse shrink-0"
            />
          )}
        </span>
        {summary && (
          <span className="font-mono-tabular text-[11px] text-[var(--vd-ink-muted)] truncate shrink-0 max-w-[130px]">
            {summary}
          </span>
        )}
      </button>

      {open && <div className="px-4 pb-4 pt-1.5 space-y-3.5 min-w-0">{children}</div>}
    </section>
  );
}

export function PipelineNodeInspector({
  focusedStage,
  stageStatuses,
  autoChain,
  sourceType,
  selectedClipId,
  customTitle,
  videoAspectRatio,
  rawFrameCount,
  sourceDuration,
  motionData,
  vlmAnalysis,
  availableCharacters,
  activeCharacter,
  smoothing,
  exaggeration,
  preservePeaks,
  springFollow,
  captureHands,
  useVlmModulation,
  hasActiveVideo,
  qualityReport,
  uploadProgress,
  isAnalyzingVlm,
  isSaving,
  onToggleAutoChain,
  onToggleCaptureHands,
  onRunPoseExtract,
  onImportMotionJson,
  onRunMotionNormalize,
  onRunVlm,
  onSkipVlm,
  onToggleVlmModulation,
  onRunRetarget,
  onSelectCharacter,
  onChangeSmoothing,
  onChangeExaggeration,
  onTogglePreservePeaks,
  onToggleSpringFollow,
  onSaveProject,
  onNavigate,
  onSeek,
  onCollapse,
}: PipelineNodeInspectorProps) {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const sectionRefs = useRef<Record<InspectorSectionId, HTMLElement | null>>({
    source: null,
    motion: null,
    retarget: null,
    quality: null,
  });

  const [openSections, setOpenSections] = useState<Record<InspectorSectionId, boolean>>({
    source: true,
    motion: true,
    retarget: true,
    quality: true,
  });
  const [highlightedSection, setHighlightedSection] = useState<InspectorSectionId | null>(null);
  const [showPhases, setShowPhases] = useState(false);

  // Sync DAG node selection from the slide-down canvas to the unified inspector
  useEffect(() => {
    const target = STAGE_TO_SECTION[focusedStage];
    setOpenSections((prev) => (prev[target] ? prev : { ...prev, [target]: true }));
    setHighlightedSection(target);
    const el = sectionRefs.current[target];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const timer = window.setTimeout(() => {
      setHighlightedSection((cur) => (cur === target ? null : cur));
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [focusedStage]);

  const toggleSection = (id: InspectorSectionId) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activePresetTitle =
    SAMPLE_DANCE_CLIPS.find((c) => c.id === selectedClipId)?.title ?? '实测视频';

  const sourceDisplayName =
    sourceType === 'empty'
      ? '未载入'
      : sourceType === 'uploaded_video'
      ? customTitle || '本地视频'
      : sourceType === 'imported_json'
      ? customTitle || 'Motion JSON'
      : activePresetTitle;

  const isRunningPose = uploadProgress !== null || stageStatuses.pose === 'running';
  const isRunningMotion =
    isRunningPose || isAnalyzingVlm || stageStatuses.motion === 'running';

  return (
    <aside
      aria-label="属性检查器"
      className="h-full w-full min-w-0 flex flex-col bg-[var(--vd-surface)] overflow-hidden"
    >
      {/* Clean Single-Row Inspector Header with Global Pipeline Switch & Collapse Control */}
      <div className="h-10 px-4 border-b border-[var(--vd-border)] flex items-center justify-between gap-2 shrink-0 bg-[var(--vd-surface)] min-w-0">
        <h2 className="text-xs font-semibold text-[var(--vd-ink)] truncate">属性检查器</h2>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center gap-1.5 text-[11px] text-[var(--vd-ink-muted)]"
            title="开启后上传视频或切换样本将自动串联执行姿态提取、滤波与角色驱动；关闭后可手动逐步触发。"
          >
            <span>自动串联</span>
            <StudioSwitch
              checked={autoChain}
              onChange={() => onToggleAutoChain()}
              ariaLabel="自动串联执行整条管线"
            />
          </div>

          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="收起属性面板"
              aria-label="收起属性面板"
              className="hidden lg:inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Hidden JSON input for direct Motion Data bypass */}
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImportMotionJson(file);
          e.target.value = '';
        }}
      />

      {/* Unified Scrollable Hairline Accordion Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        {/* Section 1: Source Metadata & Protocol Asset (zero duplication with left stage controls) */}
        <InspectorSection
          id="source"
          title="输入与协议"
          summary={rawFrameCount > 0 ? `${rawFrameCount} 帧` : undefined}
          open={openSections.source}
          highlighted={highlightedSection === 'source'}
          onToggle={toggleSection}
          sectionRef={(el) => {
            sectionRefs.current.source = el;
          }}
        >
          <dl className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <dt className="text-[var(--vd-ink-muted)] shrink-0">输入源</dt>
              <dd className="font-medium text-[var(--vd-ink)] truncate text-right">
                {sourceDisplayName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 min-w-0">
              <dt className="text-[var(--vd-ink-muted)] shrink-0">时长画幅</dt>
              <dd className="font-mono-tabular text-[var(--vd-ink)] truncate text-right">
                {sourceType === 'empty'
                  ? '—'
                  : hasActiveVideo
                  ? `${sourceDuration.toFixed(1)}s · ${formatAspectLabel(videoAspectRatio)}`
                  : `${sourceDuration.toFixed(1)}s · 基准骨骼`}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 min-w-0">
              <dt className="text-[var(--vd-ink-muted)] shrink-0">协议版本</dt>
              <dd className="font-mono-tabular text-[var(--vd-ink)] truncate text-right">
                {motionData ? `Motion v${motionData.version}` : '待生成'}
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <Button
              variant="secondary"
              size="sm"
              className="w-full min-w-0 px-2"
              onClick={() => jsonInputRef.current?.click()}
              disabled={uploadProgress !== null}
            >
              <FileJson className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">导入 JSON</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="w-full min-w-0 px-2"
              disabled={!motionData}
              onClick={() => {
                if (!motionData) return;
                downloadTextFile(
                  `motion_data_${Date.now()}.json`,
                  JSON.stringify(motionData, null, 2)
                );
              }}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">导出 JSON</span>
            </Button>
          </div>
        </InspectorSection>

        {/* Section 2: Pose Extraction, Motion Filtering & VLM Semantics */}
        <InspectorSection
          id="motion"
          title="姿态与动作"
          summary={
            uploadProgress !== null
              ? `${uploadProgress}%`
              : `${Math.round(smoothing * 100)}% 平滑`
          }
          open={openSections.motion}
          highlighted={highlightedSection === 'motion'}
          activeStatus={isRunningMotion ? 'running' : null}
          onToggle={toggleSection}
          sectionRef={(el) => {
            sectionRefs.current.motion = el;
          }}
        >
          {uploadProgress !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--vd-ink-muted)]">
                <span>MediaPipe 姿态提取中</span>
                <span className="font-mono-tabular text-[var(--vd-accent)] font-medium">
                  {uploadProgress}%
                </span>
              </div>
              <div className="w-full h-1 rounded-full bg-[var(--vd-surface-muted)] overflow-hidden">
                <div
                  className="h-full bg-[var(--vd-accent)] transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1 text-[var(--vd-ink)] min-w-0">
              <span className="truncate">42 点手势精细识别</span>
              <Tooltip content="除 33 点全身+脚跟脚尖外，额外加载手部模型识别手型变化，手势舞建议开启。" />
            </span>
            <StudioSwitch
              checked={captureHands}
              onChange={onToggleCaptureHands}
              ariaLabel="切换 42 点手势精细识别"
            />
          </div>

          <SliderField
            id="inspector-smoothing-slider"
            label="时序平滑强度"
            value={smoothing}
            min={0}
            max={0.85}
            step={0.05}
            displayValue={`${Math.round(smoothing * 100)}%`}
            tooltip="由 Python 后端执行异常点修复与 OneEuro 角路径滤波，消除高频抖动。"
            onChange={onChangeSmoothing}
          />

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--vd-ink)] truncate">保留舞蹈节奏波峰</span>
            <StudioSwitch
              checked={preservePeaks}
              onChange={onTogglePreservePeaks}
              ariaLabel="切换保留舞蹈节奏波峰"
            />
          </div>

          <div className="pt-2 border-t border-[var(--vd-border)]/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-[var(--vd-ink)] min-w-0">
                <span className="truncate">VLM 语义调优</span>
                {motionData?.source?.vlm_modulated && (
                  <span className="text-[10px] font-mono-tabular text-[var(--vd-accent)] shrink-0">
                    已生效
                  </span>
                )}
              </span>
              <StudioSwitch
                checked={useVlmModulation}
                onChange={onToggleVlmModulation}
                ariaLabel="切换 VLM 语义闭环调优"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--vd-ink-muted)]">
              <span className="truncate">
                {vlmAnalysis.styleLabel} · {vlmAnalysis.tempoEstimateBpm} BPM
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isAnalyzingVlm || (rawFrameCount === 0 && !motionData)}
                  onClick={onRunVlm}
                  className="inline-flex items-center gap-0.5 text-[var(--vd-accent)] hover:underline cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isAnalyzingVlm ? '分析中' : '重跑'}</span>
                </button>
                <button
                  type="button"
                  onClick={onSkipVlm}
                  className="inline-flex items-center gap-0.5 hover:text-[var(--vd-ink)] cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>跳过</span>
                </button>
              </div>
            </div>

            {vlmAnalysis.phases.length > 0 && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setShowPhases((v) => !v)}
                  className="w-full flex items-center justify-between text-[11px] text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] cursor-pointer"
                >
                  <span>动作分段（{vlmAnalysis.phases.length}）</span>
                  <span className="text-[var(--vd-accent)]">{showPhases ? '收起' : '展开'}</span>
                </button>
                {showPhases && (
                  <div className="divide-y divide-[var(--vd-border)] border border-[var(--vd-border)] rounded-lg max-h-32 overflow-y-auto">
                    {vlmAnalysis.phases.map((p, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onSeek(p.start)}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-[var(--vd-surface-subtle)] flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                      >
                        <span className="font-medium text-[var(--vd-ink)] truncate">{p.name}</span>
                        <span className="font-mono-tabular text-[var(--vd-ink-muted)] shrink-0">
                          {formatTimecode(p.start)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                variant="secondary"
                size="sm"
                className="px-2.5"
                disabled={rawFrameCount === 0}
                onClick={onRunMotionNormalize}
              >
                <RefreshCw className="w-3 h-3 shrink-0" />
                <span>重算动作</span>
              </Button>
              {hasActiveVideo && (
                <button
                  type="button"
                  disabled={uploadProgress !== null}
                  onClick={onRunPoseExtract}
                  className="text-[11px] text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  重提骨骼
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('motion-lab', 'curves')}
              className="text-[11px] font-medium text-[var(--vd-accent)] hover:underline whitespace-nowrap cursor-pointer shrink-0"
            >
              曲线详情
            </button>
          </div>
        </InspectorSection>

        {/* Section 3: Character Selection & Retargeting */}
        <InspectorSection
          id="retarget"
          title="角色驱动"
          summary={`${exaggeration.toFixed(2)}x`}
          open={openSections.retarget}
          highlighted={highlightedSection === 'retarget'}
          onToggle={toggleSection}
          sectionRef={(el) => {
            sectionRefs.current.retarget = el;
          }}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="inspector-character-select" className="text-[var(--vd-ink-muted)]">
                当前驱动角色
              </label>
              <button
                type="button"
                onClick={() => onNavigate('characters')}
                className="text-[11px] font-medium text-[var(--vd-accent)] hover:underline cursor-pointer"
              >
                角色库 / 导入
              </button>
            </div>
            <Select
              id="inspector-character-select"
              ariaLabel="选择驱动角色模板"
              align="right"
              className="w-full"
              menuMinWidth={280}
              value={activeCharacter.id}
              onChange={onSelectCharacter}
              options={availableCharacters.map((char) => ({
                value: char.id,
                label: char.isCustom ? `${char.name} · 自定义` : char.name,
                description: char.styleTag,
              }))}
            />
          </div>

          <SliderField
            id="inspector-exaggeration-slider"
            label="肢体幅度夸张度"
            value={exaggeration}
            min={0.6}
            max={1.5}
            step={0.05}
            displayValue={`${exaggeration.toFixed(2)}x`}
            tooltip="缩放动作幅度并由角色关节极限自动钳制保护。"
            onChange={onChangeExaggeration}
          />

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1 text-[var(--vd-ink)] min-w-0">
              <span className="truncate">发丝 / 裙摆弹簧跟随</span>
              <Tooltip content="二阶阻尼弹簧模拟非骨骼饰件的惯性随动。" />
            </span>
            <StudioSwitch
              checked={springFollow}
              onChange={() => onToggleSpringFollow()}
              ariaLabel="切换发丝裙摆弹簧跟随"
            />
          </div>

          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            disabled={!motionData}
            onClick={onRunRetarget}
          >
            <RefreshCw className="w-3 h-3 shrink-0" />
            <span>重算角色重定向</span>
          </Button>
        </InspectorSection>

        {/* Section 4: Quality Metrics & Archive */}
        <InspectorSection
          id="quality"
          title="质量与归档"
          summary={`${qualityReport.pose_fidelity}%`}
          open={openSections.quality}
          highlighted={highlightedSection === 'quality'}
          onToggle={toggleSection}
          sectionRef={(el) => {
            sectionRefs.current.quality = el;
          }}
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div className="pb-2 border-b border-[var(--vd-border)]/70">
              <dt className="text-[11px] text-[var(--vd-ink-muted)]">姿态还原度</dt>
              <dd className="font-mono-tabular text-sm font-semibold text-[var(--vd-ink)] mt-0.5">
                {qualityReport.pose_fidelity}%
              </dd>
            </div>
            <div className="pb-2 border-b border-[var(--vd-border)]/70">
              <dt className="text-[11px] text-[var(--vd-ink-muted)]">运动连贯性</dt>
              <dd className="font-mono-tabular text-sm font-semibold text-[var(--vd-ink)] mt-0.5">
                {qualityReport.temporal_smoothness}%
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--vd-ink-muted)]">关键点置信度</dt>
              <dd className="font-mono-tabular text-sm font-semibold text-[var(--vd-ink)] mt-0.5">
                {qualityReport.mean_confidence}%
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--vd-ink-muted)]">关节限位触发</dt>
              <dd className="font-mono-tabular text-sm font-semibold text-[var(--vd-ink)] mt-0.5">
                {qualityReport.joint_limit_clamps} 次
              </dd>
            </div>
          </dl>

          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            disabled={!motionData || isSaving}
            onClick={onSaveProject}
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span>{isSaving ? '正在归档…' : '保存方案到历史记录'}</span>
          </Button>
        </InspectorSection>
      </div>
    </aside>
  );
}
