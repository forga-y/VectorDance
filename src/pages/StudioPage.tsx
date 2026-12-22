import {
  Columns2,
  GitBranch,
  History,
  Layers,
  Maximize2,
  Moon,
  PanelLeft,
  PictureInPicture2,
  Plus,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  createDefaultParameters,
  type ExpressionMood,
  type ParameterId,
  type ParameterPinMap,
  type ParameterValues,
} from '@vectordance/character-engine';
import { useCallback, useRef, useState } from 'react';
import { ParameterPanel } from '../features/characters/ParameterPanel';
import { SvgCharacterStage } from '../features/characters/SvgCharacterStage';
import { HistoryDrawer } from '../features/pipeline/HistoryDrawer';
import { PipelineNodeCanvas } from '../features/pipeline/PipelineNodeCanvas';
import { PipelineNodeInspector } from '../features/pipeline/PipelineNodeInspector';
import { VideoStagePanel } from '../features/pipeline/VideoStagePanel';
import { FloatingReferencePip } from '../features/studio/FloatingReferencePip';
import { MotionSourceDock } from '../features/studio/MotionSourceDock';
import { MotionTimelineBar } from '../features/timeline/MotionTimelineBar';
import type { useDismissibleTips } from '../hooks/useDismissibleTips';
import type { useMotionPipeline } from '../hooks/useMotionPipeline';
import { useTheme } from '../hooks/useTheme';
import type { useTimelinePlayback } from '../hooks/useTimelinePlayback';
import type { AppPage, MotionLabTab } from '../types/pipeline';

interface StudioPageProps {
  pipeline: ReturnType<typeof useMotionPipeline>;
  playback: ReturnType<typeof useTimelinePlayback>;
  tips: ReturnType<typeof useDismissibleTips>;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onNavigate: (page: AppPage, tab?: MotionLabTab) => void;
  onOpenExport: () => void;
}

type StageReferenceMode = 'none' | 'pip' | 'overlay' | 'split';

const REF_MODE_ITEMS: Array<{
  id: StageReferenceMode;
  label: string;
  title: string;
  Icon: typeof Maximize2;
}> = [
  { id: 'none', label: '纯净', title: '全幅角色舞台', Icon: Maximize2 },
  { id: 'pip', label: '浮窗', title: '右下角可拖拽参考小窗', Icon: PictureInPicture2 },
  { id: 'overlay', label: '叠影', title: '卷帘 / 透视骨架对齐', Icon: Layers },
  { id: 'split', label: '分屏', title: '左右分屏精校参考', Icon: Columns2 },
];

export function StudioPage({
  pipeline,
  playback,
  svgRef,
  onNavigate,
  onOpenExport,
}: StudioPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [desktopLeftOpen, setDesktopLeftOpen] = useState(true);
  const [desktopInspectorOpen, setDesktopInspectorOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [refMode, setRefMode] = useState<StageReferenceMode>('none');
  const [overlaySubMode, setOverlaySubMode] = useState<'wipe' | 'blend'>('wipe');
  const [wipePct, setWipePct] = useState(50);
  const [blendOpacity, setBlendOpacity] = useState(45);
  const [inspectorTab, setInspectorTab] = useState<'params' | 'pipeline'>('params');
  const [pins, setPins] = useState<ParameterPinMap>({});
  const [liveValues, setLiveValues] = useState<ParameterValues>(() => createDefaultParameters());
  const [mood, setMood] = useState<ExpressionMood>('serene');
  const overlayStageRef = useRef<HTMLDivElement | null>(null);
  const wipingRef = useRef(false);

  const handlePinParam = useCallback((id: ParameterId, value: number) => {
    setPins((prev) => ({ ...prev, [id]: value }));
  }, []);
  const handleUnpinParam = useCallback((id: ParameterId) => {
    setPins((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);
  const handleResetAllPins = useCallback(() => setPins({}), []);
  const handleApplyStance = useCallback((overrides: Partial<ParameterValues>) => {
    setPins((prev) => ({ ...prev, ...overrides }));
  }, []);

  const activeFrames = pipeline.activeFrames;

  const sourceTitle =
    pipeline.sourceType === 'empty'
      ? '未载入动作源'
      : pipeline.customTitle || pipeline.activePreset.title;

  const modeLabel =
    pipeline.sourceType === 'empty'
      ? '待命'
      : pipeline.sourceType === 'imported_json'
      ? 'JSON 直驱'
      : pipeline.sourceType === 'uploaded_video'
      ? '本地视频'
      : '内置动作';

  const updateWipeFromClientX = (clientX: number) => {
    const el = overlayStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    setWipePct(pct);
  };

  const leftDockNode = (
    <MotionSourceDock
      sourceType={pipeline.sourceType}
      selectedClipId={pipeline.selectedClipId}
      customTitle={pipeline.customTitle}
      sourceDuration={pipeline.sourceDuration}
      uploadProgress={pipeline.uploadProgress}
      extractionStage={pipeline.extractionStage}
      cachedPoseKeys={pipeline.cachedPoseKeys}
      captureHands={pipeline.captureHands}
      isAnalyzingVlm={pipeline.isAnalyzingVlm}
      mood={mood}
      availableCharacters={pipeline.availableCharacters}
      activeCharacter={pipeline.activeCharacter}
      onSelectClip={pipeline.selectPresetClip}
      onUploadVideo={pipeline.uploadDanceVideo}
      onImportMotionJson={pipeline.importMotionJson}
      onSelectCharacter={pipeline.setSelectedCharacterId}
      onApplyStance={handleApplyStance}
      onChangeMood={setMood}
    />
  );

  const inspectorNode = (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--vd-surface)]">
      <div className="grid grid-cols-2 border-b border-[var(--vd-border)] bg-[var(--vd-canvas)] shrink-0">
        <button
          type="button"
          onClick={() => setInspectorTab('params')}
          className={`h-8 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            inspectorTab === 'params'
              ? 'bg-[var(--vd-surface)] text-[var(--vd-accent)] border-b-2 border-[var(--vd-accent)]'
              : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
          }`}
        >
          参数总线
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab('pipeline')}
          className={`h-8 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            inspectorTab === 'pipeline'
              ? 'bg-[var(--vd-surface)] text-[var(--vd-accent)] border-b-2 border-[var(--vd-accent)]'
              : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
          }`}
        >
          管线节点
        </button>
      </div>
      {inspectorTab === 'params' ? (
        <ParameterPanel
          liveValues={liveValues}
          pins={pins}
          onPinParam={handlePinParam}
          onUnpinParam={handleUnpinParam}
          onResetAllPins={handleResetAllPins}
        />
      ) : (
        <PipelineNodeInspector
          focusedStage={pipeline.focusedStage}
          stageStatuses={pipeline.stageStatuses}
          autoChain={pipeline.autoChain}
          sourceType={pipeline.sourceType}
          selectedClipId={pipeline.selectedClipId}
          customTitle={pipeline.customTitle}
          videoAspectRatio={pipeline.sourceAspectRatio}
          videoViewMode={pipeline.videoViewMode}
          rawFrameCount={pipeline.rawFrames.length}
          sourceDuration={pipeline.sourceDuration}
          motionData={pipeline.motionData}
          vlmAnalysis={pipeline.vlmAnalysis}
          availableCharacters={pipeline.availableCharacters}
          activeCharacter={pipeline.activeCharacter}
          smoothing={pipeline.smoothing}
          exaggeration={pipeline.exaggeration}
          preservePeaks={pipeline.preservePeaks}
          springFollow={pipeline.springFollow}
          captureHands={pipeline.captureHands}
          useVlmModulation={pipeline.useVlmModulation}
          hasActiveVideo={Boolean(pipeline.activeVideoSrc)}
          qualityReport={pipeline.qualityReport}
          uploadProgress={pipeline.uploadProgress}
          isAnalyzingVlm={pipeline.isAnalyzingVlm}
          isSaving={pipeline.isSaving}
          onFocusStage={pipeline.setFocusedStage}
          onToggleAutoChain={() => pipeline.setAutoChain((v) => !v)}
          onSelectClip={pipeline.selectPresetClip}
          onUploadVideo={pipeline.uploadDanceVideo}
          onChangeVideoViewMode={pipeline.setVideoViewMode}
          onToggleCaptureHands={(next) => {
            pipeline.setCaptureHands(next);
            if (pipeline.activeVideoSrc) {
              pipeline.runPoseExtractionStage(next);
            }
          }}
          onRunPoseExtract={() => pipeline.runPoseExtractionStage()}
          onImportMotionJson={pipeline.importMotionJson}
          onRunMotionNormalize={() => pipeline.runMotionNormalizeStage()}
          onRunVlm={() => pipeline.runVlmStage()}
          onSkipVlm={pipeline.skipVlmStage}
          onToggleVlmModulation={pipeline.setUseVlmModulation}
          onRunRetarget={() => pipeline.runRetargetStage()}
          onSelectCharacter={pipeline.setSelectedCharacterId}
          onChangeSmoothing={pipeline.setSmoothing}
          onChangeExaggeration={pipeline.setExaggeration}
          onTogglePreservePeaks={pipeline.setPreservePeaks}
          onToggleSpringFollow={() => pipeline.setSpringFollow((v) => !v)}
          onSaveProject={pipeline.saveCurrentProject}
          onOpenExport={onOpenExport}
          onNavigate={onNavigate}
          onSeek={playback.seek}
          onCollapse={() => setDesktopInspectorOpen(false)}
        />
      )}
    </div>
  );

  const renderVideoPanel = (opts?: { bare?: boolean; compact?: boolean; forceSkeleton?: boolean }) => (
    <VideoStagePanel
      bare={opts?.bare}
      compact={opts?.compact}
      selectedClipId={pipeline.selectedClipId}
      sourceType={pipeline.sourceType}
      activeVideoSrc={pipeline.activeVideoSrc}
      videoAspectRatio={pipeline.sourceAspectRatio}
      videoViewMode={opts?.forceSkeleton ? 'skeleton' : pipeline.videoViewMode}
      customTitle={pipeline.customTitle}
      rawFrames={pipeline.rawFrames}
      motionFrames={activeFrames}
      currentTime={playback.currentTime}
      isPlaying={playback.isPlaying}
      uploadProgress={pipeline.uploadProgress}
      isAnalyzingVlm={pipeline.isAnalyzingVlm}
      vlmAnalysis={pipeline.vlmAnalysis}
      onChangeVideoViewMode={pipeline.setVideoViewMode}
      onSelectClip={pipeline.selectPresetClip}
      onUploadVideo={pipeline.uploadDanceVideo}
      onImportMotionJson={pipeline.importMotionJson}
      onNavigate={onNavigate}
    />
  );

  const renderCharacterStage = () => (
    <SvgCharacterStage
      bare
      rig={pipeline.activeCharacter}
      frames={activeFrames}
      currentTime={playback.currentTime}
      springFollow={pipeline.springFollow}
      stageBg={pipeline.stageBg}
      onChangeStageBg={pipeline.setStageBg}
      svgRef={svgRef}
      expressionOverride={mood}
      pins={pins}
      onLiveParams={setLiveValues}
    />
  );

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden bg-[var(--vd-canvas)]">
      {/* Slim Full-Bleed Studio Toolbar (40px) */}
      <div className="h-10 shrink-0 px-3 border-b border-[var(--vd-border)] bg-[var(--vd-surface)] flex items-center justify-between gap-3 overflow-hidden">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setDesktopLeftOpen((v) => !v)}
            aria-label={desktopLeftOpen ? '收起动作源栏' : '展开动作源栏'}
            title={desktopLeftOpen ? '收起动作源栏' : '展开动作源栏'}
            className={`hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer shrink-0 ${
              desktopLeftOpen
                ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setMobileLeftOpen(true)}
            aria-label="打开动作源栏"
            className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <span className="text-xs font-semibold text-[var(--vd-ink)] whitespace-nowrap shrink-0">
            动作编排工作台
          </span>
          <span aria-hidden="true" className="text-[var(--vd-border-strong)] shrink-0 hidden sm:inline">
            /
          </span>
          <span className="text-xs text-[var(--vd-ink-muted)] truncate hidden sm:inline">
            {modeLabel} · {sourceTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Reference Display Mode Switch: Decoupled from Motion Source */}
          <div
            role="tablist"
            aria-label="参考显示形态"
            className="inline-flex items-center p-0.5 rounded-lg bg-[var(--vd-surface-muted)] border border-[var(--vd-border)]/70"
          >
            {REF_MODE_ITEMS.map(({ id, label, title, Icon }) => {
              const active = refMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={title}
                  onClick={() => setRefMode(id)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                      : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <span aria-hidden="true" className="h-4 w-px bg-[var(--vd-border)] mx-0.5" />

          <button
            type="button"
            onClick={() => setCanvasOpen((v) => !v)}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              canvasOpen
                ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">节点画布</span>
          </button>

          <button
            type="button"
            onClick={pipeline.startBlankWorkspace}
            title="新建空白工作区"
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">新建</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            title="历史记录"
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono-tabular">{pipeline.savedProjects.length}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? '切换深色主题' : '切换浅色主题'}
            title={theme === 'light' ? '切换深色主题' : '切换浅色主题'}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setDesktopInspectorOpen((v) => !v)}
            aria-label={desktopInspectorOpen ? '收起参数面板' : '展开参数面板'}
            title={desktopInspectorOpen ? '收起参数面板' : '展开参数面板'}
            className={`hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer shrink-0 ${
              desktopInspectorOpen
                ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setMobileInspectorOpen(true)}
            aria-label="打开参数面板"
            className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Error Alert Banner */}
      {pipeline.errorMsg && (
        <div
          role="alert"
          className="shrink-0 px-4 py-1.5 bg-[var(--vd-danger-soft)] border-b border-[var(--vd-danger)]/20 text-xs text-[var(--vd-danger)] flex items-center justify-between gap-4"
        >
          <span className="truncate">{pipeline.errorMsg}</span>
          <button
            type="button"
            onClick={() => pipeline.setErrorMsg(null)}
            className="underline shrink-0 cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      {/* 3-Column Decoupled Studio Workspace: Left Source Dock | Hero Stage | Right Tabbed Inspector */}
      <div className="flex-1 min-h-0 flex w-full overflow-hidden relative">
        {/* Desktop Collapsible Left Dock (Motion Sources, Stances, Mood) */}
        {desktopLeftOpen && (
          <div className="hidden lg:flex w-[228px] xl:w-[244px] min-w-0 shrink-0 h-full border-r border-[var(--vd-border)] overflow-hidden">
            {leftDockNode}
          </div>
        )}

        {/* Center Hero Character Stage */}
        <div className="flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden">
          {refMode === 'split' ? (
            <div className="flex-1 min-h-0 w-full grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--vd-border)]">
              <div className="min-w-0 min-h-0 h-full">{renderVideoPanel()}</div>
              <div className="min-w-0 min-h-0 h-full">{renderCharacterStage()}</div>
            </div>
          ) : refMode === 'overlay' ? (
            <div
              ref={overlayStageRef}
              onPointerMove={(e) => {
                if (wipingRef.current && overlaySubMode === 'wipe') {
                  updateWipeFromClientX(e.clientX);
                }
              }}
              onPointerUp={() => {
                wipingRef.current = false;
              }}
              onPointerCancel={() => {
                wipingRef.current = false;
              }}
              className="relative flex-1 min-h-0 w-full overflow-hidden select-none"
            >
              <div className="absolute inset-0">{renderCharacterStage()}</div>

              <div
                className="absolute inset-0 pointer-events-none"
                style={
                  overlaySubMode === 'wipe'
                    ? { clipPath: `inset(0 ${100 - wipePct}% 0 0)` }
                    : { opacity: blendOpacity / 100 }
                }
              >
                {renderVideoPanel({ bare: true, forceSkeleton: true })}
              </div>

              {overlaySubMode === 'wipe' && (
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="左右拖动对比骨架与矢量角色"
                  aria-valuemin={4}
                  aria-valuemax={96}
                  aria-valuenow={Math.round(wipePct)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') setWipePct((v) => Math.max(4, v - 3));
                    if (e.key === 'ArrowRight') setWipePct((v) => Math.min(96, v + 3));
                  }}
                  onPointerDown={(e) => {
                    wipingRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateWipeFromClientX(e.clientX);
                  }}
                  style={{ left: `${wipePct}%` }}
                  className="absolute inset-y-0 w-px -translate-x-1/2 bg-[var(--vd-accent)] cursor-ew-resize z-30 flex items-center justify-center"
                >
                  <span className="w-7 h-7 rounded-full bg-[var(--vd-accent)] text-white shadow-[var(--vd-shadow-lg)] flex items-center justify-center text-[10px] font-bold tracking-tighter">
                    ⋮
                  </span>
                </div>
              )}

              <div className="pointer-events-auto absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-3.5 py-2 rounded-full bg-[var(--vd-surface)]/88 backdrop-blur-md border border-[var(--vd-border)] shadow-[var(--vd-shadow-lg)] text-[11px]">
                <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--vd-surface-muted)]">
                  <button
                    type="button"
                    onClick={() => setOverlaySubMode('wipe')}
                    className={`px-2.5 py-0.5 rounded-full font-medium transition-all cursor-pointer whitespace-nowrap ${
                      overlaySubMode === 'wipe'
                        ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                        : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                    }`}
                  >
                    卷帘
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverlaySubMode('blend')}
                    className={`px-2.5 py-0.5 rounded-full font-medium transition-all cursor-pointer whitespace-nowrap ${
                      overlaySubMode === 'blend'
                        ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                        : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                    }`}
                  >
                    透视
                  </button>
                </div>

                {overlaySubMode === 'wipe' ? (
                  <span className="font-mono-tabular text-[var(--vd-ink-muted)] whitespace-nowrap">
                    骨架 {Math.round(wipePct)}% · 角色 {Math.round(100 - wipePct)}%
                  </span>
                ) : (
                  <label className="flex items-center gap-2 text-[var(--vd-ink-muted)] whitespace-nowrap">
                    <span>骨架透明度</span>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={blendOpacity}
                      onChange={(e) => setBlendOpacity(Number(e.target.value))}
                      className="w-24 accent-[var(--vd-accent)] cursor-pointer"
                    />
                    <span className="font-mono-tabular text-[var(--vd-ink)] w-8 text-right">
                      {blendOpacity}%
                    </span>
                  </label>
                )}
              </div>
            </div>
          ) : (
            /* Pure Hero Stage (default) + optional Floating Reference PiP */
            <div className="relative flex-1 min-h-0 w-full overflow-hidden">
              {renderCharacterStage()}

              {refMode === 'pip' && (
                <FloatingReferencePip
                  title={sourceTitle}
                  aspectRatio={pipeline.sourceAspectRatio}
                  hasRealVideo={Boolean(pipeline.activeVideoSrc)}
                  hasRawPose={pipeline.rawFrames.length > 0}
                  videoViewMode={pipeline.videoViewMode}
                  onChangeVideoViewMode={pipeline.setVideoViewMode}
                  onClose={() => setRefMode('none')}
                >
                  {renderVideoPanel({ compact: true })}
                </FloatingReferencePip>
              )}
            </div>
          )}

          {/* Optional Slide-Down DAG Node Canvas Overlay */}
          {canvasOpen && (
            <div className="absolute inset-x-0 top-0 z-40 bg-[var(--vd-surface)]/95 backdrop-blur-md border-b border-[var(--vd-border)] shadow-[var(--vd-shadow-lg)] p-4">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-[var(--vd-ink)]">
                  动作生成管线 · 点击节点切换右侧检查器
                </span>
                <button
                  type="button"
                  onClick={() => setCanvasOpen(false)}
                  aria-label="收起节点画布"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto pb-1">
                <PipelineNodeCanvas
                  focusedStage={pipeline.focusedStage}
                  stageStatuses={pipeline.stageStatuses}
                  sourceType={pipeline.sourceType}
                  sourceTitle={sourceTitle}
                  hasActiveVideo={Boolean(pipeline.activeVideoSrc)}
                  rawFrameCount={pipeline.rawFrames.length}
                  vlmAnalysis={pipeline.vlmAnalysis}
                  motionData={pipeline.motionData}
                  activeCharacter={pipeline.activeCharacter}
                  onFocusStage={(stage) => {
                    pipeline.setFocusedStage(stage);
                    setInspectorTab('pipeline');
                    setDesktopInspectorOpen(true);
                  }}
                  onRunPoseExtract={() => pipeline.runPoseExtractionStage()}
                  onRunMotionNormalize={() => pipeline.runMotionNormalizeStage()}
                  onRunVlm={() => pipeline.runVlmStage()}
                  onSkipVlm={pipeline.skipVlmStage}
                  onRunRetarget={() => pipeline.runRetargetStage()}
                  onOpenExport={onOpenExport}
                />
              </div>
            </div>
          )}
        </div>

        {/* Desktop Collapsible Right Inspector (Tabbed Parameters & Pipeline Nodes) */}
        {desktopInspectorOpen && (
          <div className="hidden lg:flex w-[300px] xl:w-[324px] min-w-0 shrink-0 h-full border-l border-[var(--vd-border)] overflow-hidden">
            {inspectorNode}
          </div>
        )}

        {/* Mobile Slide-Over Left Dock */}
        {mobileLeftOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-start bg-black/35 backdrop-blur-xs">
            <div className="w-[272px] max-w-[86vw] h-full bg-[var(--vd-surface)] border-r border-[var(--vd-border)] flex flex-col shadow-[var(--vd-shadow-lg)]">
              <div className="h-10 px-3 border-b border-[var(--vd-border)] flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--vd-ink)]">动作源与姿态</span>
                <button
                  type="button"
                  onClick={() => setMobileLeftOpen(false)}
                  aria-label="关闭动作源栏"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{leftDockNode}</div>
            </div>
          </div>
        )}

        {/* Mobile Slide-Over Right Inspector */}
        {mobileInspectorOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs">
            <div className="w-[320px] max-w-[92vw] h-full bg-[var(--vd-surface)] border-l border-[var(--vd-border)] flex flex-col shadow-[var(--vd-shadow-lg)]">
              <div className="h-10 px-3 border-b border-[var(--vd-border)] flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--vd-ink)]">参数与管线</span>
                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(false)}
                  aria-label="关闭参数面板"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{inspectorNode}</div>
            </div>
          </div>
        )}
      </div>

      {/* Full-Bleed Docked Bottom Synchronized Timeline (with collapsible track lanes) */}
      <MotionTimelineBar
        duration={pipeline.sourceDuration}
        currentTime={playback.currentTime}
        isPlaying={playback.isPlaying}
        playbackRate={playback.playbackRate}
        frames={activeFrames}
        vlmAnalysis={pipeline.vlmAnalysis}
        onTogglePlay={playback.togglePlay}
        onSeek={playback.seek}
        onChangeSpeed={playback.setPlaybackRate}
      />

      <HistoryDrawer
        open={historyOpen}
        records={pipeline.savedProjects}
        onClose={() => setHistoryOpen(false)}
        onLoadRecord={pipeline.loadProject}
        onDeleteRecord={pipeline.removeProject}
        onStartNewBlank={pipeline.startBlankWorkspace}
      />
    </div>
  );
}
