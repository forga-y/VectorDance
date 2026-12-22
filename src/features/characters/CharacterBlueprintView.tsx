import {
  createDefaultParameters,
  STANCE_PRESETS,
  type ParameterId,
  type ParameterPinMap,
  type ParameterValues,
} from '@vectordance/character-engine';
import { Moon, SlidersHorizontal, Sun, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { CHARACTER_TEST_CLIPS, type CharacterTestClipId } from '../../data/characterTestMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTimelinePlayback } from '../../hooks/useTimelinePlayback';
import type { CharacterRigSpec } from '../../types/character';
import type { AppPage, MotionLabTab, StageBackgroundMode } from '../../types/pipeline';
import { CharacterImportPanel } from './CharacterImportPanel';
import { CharacterInspectorPanel } from './CharacterInspectorPanel';
import { CharacterRosterRail } from './CharacterRosterRail';
import { CharacterTestCapsule, type ExpressionChoice } from './CharacterTestCapsule';
import { ParameterPanel } from './ParameterPanel';
import { SvgCharacterStage } from './SvgCharacterStage';

interface CharacterBlueprintViewProps {
  characters: CharacterRigSpec[];
  selectedCharacterId: string;
  onSelectAndUse: (id: string) => void;
  onSaveCustomCharacter: (rig: CharacterRigSpec) => Promise<CharacterRigSpec>;
  onDeleteCustomCharacter: (id: string) => Promise<void>;
  onNavigate: (page: AppPage, tab?: MotionLabTab) => void;
}

export function CharacterBlueprintView({
  characters,
  selectedCharacterId,
  onSelectAndUse,
  onSaveCustomCharacter,
  onDeleteCustomCharacter,
  onNavigate,
}: CharacterBlueprintViewProps) {
  const { theme, toggleTheme } = useTheme();
  const [stageBg, setStageBg] = useState<StageBackgroundMode>('paper');
  const [testClipId, setTestClipId] = useState<CharacterTestClipId>('gesture_showcase');
  const [exprChoice, setExprChoice] = useState<ExpressionChoice>('auto');
  const [volume3D, setVolume3D] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<'params' | 'asset'>('params');
  const [desktopInspectorOpen, setDesktopInspectorOpen] = useState(true);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [importDrawerOpen, setImportDrawerOpen] = useState(false);

  const [pins, setPins] = useState<ParameterPinMap>({});
  const [liveValues, setLiveValues] = useState<ParameterValues>(() => createDefaultParameters());

  const activeTestClip =
    CHARACTER_TEST_CLIPS.find((c) => c.id === testClipId) ?? CHARACTER_TEST_CLIPS[0];
  const testPlayback = useTimelinePlayback(activeTestClip.duration);

  useEffect(() => {
    testPlayback.seek(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTestClip.id]);

  const activeRig = characters.find((c) => c.id === selectedCharacterId) ?? characters[0];
  const isLayeredAsset = Boolean(activeRig.layered_svg_url);

  useEffect(() => {
    setExprChoice('auto');
    setPins({});
  }, [activeRig.id]);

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

  const handleResetAllPins = useCallback(() => {
    setPins({});
  }, []);

  const handleApplyStance = useCallback((overrides: Partial<ParameterValues>) => {
    setPins((prev) => ({ ...prev, ...overrides }));
  }, []);

  const inspectorNode = (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="grid grid-cols-2 border-b border-[var(--vd-border)] bg-[var(--vd-canvas)] shrink-0">
        <button
          type="button"
          onClick={() => setInspectorTab('params')}
          className={`h-8 text-[11px] font-semibold cursor-pointer transition-colors ${
            inspectorTab === 'params'
              ? 'bg-[var(--vd-surface)] text-[var(--vd-accent)] border-b-2 border-[var(--vd-accent)]'
              : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
          }`}
        >
          参数总线
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab('asset')}
          className={`h-8 text-[11px] font-semibold cursor-pointer transition-colors ${
            inspectorTab === 'asset'
              ? 'bg-[var(--vd-surface)] text-[var(--vd-accent)] border-b-2 border-[var(--vd-accent)]'
              : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
          }`}
        >
          资产信息
        </button>
      </div>
      {inspectorTab === 'params' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--vd-surface)]">
          <div className="px-3 py-2 border-b border-[var(--vd-border)] shrink-0">
            <div className="text-[10px] font-semibold text-[var(--vd-ink-muted)] mb-1.5">
              联合姿态预设
            </div>
            <div className="grid grid-cols-3 gap-1">
              {STANCE_PRESETS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleApplyStance(st.overrides)}
                  className="h-7 px-1 rounded-md text-[10px] font-medium border border-[var(--vd-border)] bg-[var(--vd-surface-subtle)] text-[var(--vd-ink)] hover:border-[var(--vd-accent)] hover:text-[var(--vd-accent)] transition-colors cursor-pointer truncate whitespace-nowrap"
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
          <ParameterPanel
            liveValues={liveValues}
            pins={pins}
            onPinParam={handlePinParam}
            onUnpinParam={handleUnpinParam}
            onResetAllPins={handleResetAllPins}
          />
        </div>
      ) : (
        <CharacterInspectorPanel
          activeRig={activeRig}
          onSaveCustomCharacter={onSaveCustomCharacter}
          onOpenImport={() => setImportDrawerOpen(true)}
        />
      )}
    </div>
  );

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden bg-[var(--vd-canvas)]">
      {/* Slim Full-Bleed Action Bar (40px) */}
      <div className="h-10 shrink-0 px-4 border-b border-[var(--vd-border)] bg-[var(--vd-surface)] flex items-center justify-between gap-3 overflow-hidden">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-[var(--vd-ink)] whitespace-nowrap shrink-0">
            角色绑定工作室
          </span>
          <span aria-hidden="true" className="text-[var(--vd-border-strong)] shrink-0">
            /
          </span>
          <span className="text-xs text-[var(--vd-ink-muted)] truncate">
            {activeRig.name} · {activeRig.styleTag}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="md:hidden">
            <Select
              ariaLabel="切换角色"
              align="right"
              menuMinWidth={190}
              value={activeRig.id}
              onChange={onSelectAndUse}
              options={characters.map((c) => ({ value: c.id, label: c.name, meta: c.styleTag }))}
            />
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? '切换深色主题' : '切换浅色主题'}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setDesktopInspectorOpen((v) => !v)}
            aria-label={desktopInspectorOpen ? '收起检查器' : '展开检查器'}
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
            aria-label="打开检查器"
            className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-[var(--vd-border)] mx-0.5 hidden sm:inline-block" />

          <Button
            variant="primary"
            size="sm"
            onClick={() => onNavigate('studio')}
            className="h-7 px-3 rounded-md text-xs whitespace-nowrap"
          >
            应用到工作台
          </Button>
        </div>
      </div>

      {/* Main Seamless 3-Pane Rigging Workstation */}
      <div className="flex-1 min-h-0 flex w-full overflow-hidden relative">
        <CharacterRosterRail
          characters={characters}
          activeRigId={activeRig.id}
          onSelect={onSelectAndUse}
          onDeleteCustom={onDeleteCustomCharacter}
          onOpenImport={() => setImportDrawerOpen(true)}
        />

        <div className="flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden">
          <SvgCharacterStage
            bare
            rig={activeRig}
            frames={activeTestClip.frames}
            currentTime={testPlayback.currentTime}
            springFollow={true}
            stageBg={stageBg}
            onChangeStageBg={setStageBg}
            enableVolume3D={volume3D}
            expressionOverride={exprChoice === 'auto' ? undefined : exprChoice}
            pins={pins}
            onLiveParams={setLiveValues}
          />

          <CharacterTestCapsule
            isPlaying={testPlayback.isPlaying}
            currentTime={testPlayback.currentTime}
            testClipId={testClipId}
            isLayeredAsset={isLayeredAsset}
            exprChoice={exprChoice}
            volume3D={volume3D}
            onTogglePlay={testPlayback.togglePlay}
            onChangeClip={setTestClipId}
            onChangeExpr={setExprChoice}
            onToggleVolume3D={() => setVolume3D((v) => !v)}
          />
        </div>

        {desktopInspectorOpen && (
          <aside
            aria-label="绑定参数与资产检查器"
            className="hidden lg:flex w-[310px] xl:w-[330px] min-w-0 shrink-0 h-full border-l border-[var(--vd-border)] bg-[var(--vd-surface)] flex-col overflow-hidden"
          >
            <div className="h-9 px-4 border-b border-[var(--vd-border)] flex items-center justify-between shrink-0">
              <span className="text-[11px] font-semibold text-[var(--vd-ink-muted)] tracking-wide">
                绑定参数检查器
              </span>
              <button
                type="button"
                onClick={() => setDesktopInspectorOpen(false)}
                aria-label="收起属性检查器"
                className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {inspectorNode}
          </aside>
        )}

        {mobileInspectorOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs">
            <div className="w-[320px] max-w-[92vw] h-full bg-[var(--vd-surface)] border-l border-[var(--vd-border)] flex flex-col shadow-[var(--vd-shadow-lg)]">
              <div className="h-10 px-4 border-b border-[var(--vd-border)] flex items-center justify-between shrink-0">
                <span className="text-xs font-semibold text-[var(--vd-ink)]">绑定参数检查器</span>
                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(false)}
                  aria-label="关闭属性检查器"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {inspectorNode}
            </div>
          </div>
        )}

        {importDrawerOpen && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs"
            onClick={() => setImportDrawerOpen(false)}
          >
            <div
              className="w-[460px] max-w-[94vw] h-full bg-[var(--vd-surface)] border-l border-[var(--vd-border)] flex flex-col shadow-[var(--vd-shadow-lg)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="h-11 px-5 border-b border-[var(--vd-border)] flex items-center justify-between shrink-0">
                <span className="text-xs font-semibold text-[var(--vd-ink)]">
                  导入自定义角色资产（JSON / 分层 SVG）
                </span>
                <button
                  type="button"
                  onClick={() => setImportDrawerOpen(false)}
                  aria-label="关闭导入抽屉"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-5">
                <CharacterImportPanel
                  activeRig={activeRig}
                  onImportComplete={async (rig) => {
                    const saved = await onSaveCustomCharacter(rig);
                    setImportDrawerOpen(false);
                    return saved;
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
