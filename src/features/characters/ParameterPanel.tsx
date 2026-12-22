import {
  PARAMETER_DEFS,
  type ParameterDef,
  type ParameterGroup,
  type ParameterId,
  type ParameterPinMap,
  type ParameterValues,
} from '@vectordance/character-engine';
import { Pin, PinOff, RotateCcw } from 'lucide-react';
import { useState } from 'react';

type ParamTabId = 'face' | 'body' | 'physics' | 'optics' | 'pinned';

const TAB_CONFIG: Array<{
  id: ParamTabId;
  label: string;
  groups?: ParameterGroup[];
}> = [
  { id: 'face', label: '头脸', groups: ['head', 'eyes', 'mouth'] },
  { id: 'body', label: '肢体', groups: ['body', 'arms', 'legs'] },
  { id: 'physics', label: '物理', groups: ['physics'] },
  { id: 'optics', label: '光影', groups: ['optics'] },
  { id: 'pinned', label: '已锁' },
];

const SUBGROUP_LABELS: Record<ParameterGroup, string> = {
  head: '头部',
  eyes: '眼眉',
  mouth: '嘴型与颊彩',
  body: '躯干与重心',
  arms: '手臂',
  legs: '腿脚',
  physics: '摆锤物理随动',
  optics: '光影与拆解',
};

interface ParameterPanelProps {
  liveValues: ParameterValues;
  pins: ParameterPinMap;
  onPinParam: (id: ParameterId, value: number) => void;
  onUnpinParam: (id: ParameterId) => void;
  onResetAllPins: () => void;
}

export function ParameterPanel({
  liveValues,
  pins,
  onPinParam,
  onUnpinParam,
  onResetAllPins,
}: ParameterPanelProps) {
  const [activeTab, setActiveTab] = useState<ParamTabId>('face');
  const pinnedDefs = PARAMETER_DEFS.filter((d) => pins[d.id] !== undefined);
  const pinnedCount = pinnedDefs.length;

  const formatVal = (def: ParameterDef, val: number) => {
    const fixed = def.step >= 1 ? val.toFixed(0) : def.step >= 0.1 ? val.toFixed(1) : val.toFixed(2);
    return `${fixed}${def.unit ?? ''}`;
  };

  const renderSliderItem = (def: ParameterDef, compact = true) => {
    const isPinned = pins[def.id] !== undefined;
    const value = isPinned ? (pins[def.id] as number) : liveValues[def.id] ?? def.default;

    return (
      <div
        key={def.id}
        className={`rounded-md px-2 py-1.5 transition-colors ${
          isPinned ? 'bg-pink-500/8' : 'hover:bg-[var(--vd-surface-muted)]/55'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <button
            type="button"
            onClick={() => (isPinned ? onUnpinParam(def.id) : onPinParam(def.id, value))}
            title={isPinned ? '点击解除锁定并恢复自动驱动' : '点击锁定当前参数'}
            className={`inline-flex items-center gap-1 min-w-0 font-medium cursor-pointer transition-colors ${
              compact ? 'text-[10.5px]' : 'text-[11px]'
            } ${
              isPinned
                ? 'text-pink-500'
                : 'text-[var(--vd-ink)] hover:text-[var(--vd-accent)]'
            }`}
          >
            {isPinned ? (
              <Pin className="w-2.5 h-2.5 shrink-0" />
            ) : (
              <PinOff className="w-2.5 h-2.5 opacity-30 shrink-0" />
            )}
            <span className="truncate">{def.label}</span>
          </button>
          <span
            className={`font-mono-tabular text-[10px] shrink-0 ${
              isPinned ? 'text-pink-500 font-semibold' : 'text-[var(--vd-ink-muted)]'
            }`}
          >
            {formatVal(def, value)}
          </span>
        </div>
        <input
          type="range"
          min={def.min}
          max={def.max}
          step={def.step}
          value={value}
          onChange={(e) => onPinParam(def.id, Number(e.target.value))}
          onDoubleClick={() => onUnpinParam(def.id)}
          className={`w-full h-1.5 rounded-full cursor-pointer block ${
            isPinned ? 'accent-pink-500' : 'accent-[var(--vd-accent)]'
          }`}
        />
      </div>
    );
  };

  const currentTabConfig = TAB_CONFIG.find((t) => t.id === activeTab) ?? TAB_CONFIG[0];

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--vd-surface)]">
      {/* Header with pin count + reset all */}
      <div className="px-3 py-2 border-b border-[var(--vd-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[var(--vd-ink)]">
            参数总线
          </div>
          <div className="text-[10px] text-[var(--vd-ink-muted)] truncate">
            拖动锁定覆盖 · 双击滑块归零
          </div>
        </div>
        <button
          type="button"
          onClick={onResetAllPins}
          disabled={pinnedCount === 0}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[10px] font-medium border border-[var(--vd-border)] text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] disabled:opacity-40 cursor-pointer shrink-0 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>归零{pinnedCount > 0 ? ` ${pinnedCount}` : ''}</span>
        </button>
      </div>

      {/* Horizontal Category Tab Strip (eliminates long vertical scroll) */}
      <div
        role="tablist"
        aria-label="参数分类"
        className="px-2 py-1.5 border-b border-[var(--vd-border)] bg-[var(--vd-surface-subtle)] shrink-0"
      >
        <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-lg bg-[var(--vd-surface-muted)]">
          {TAB_CONFIG.map((tab) => {
            const active = activeTab === tab.id;
            const tabPinCount =
              tab.id === 'pinned'
                ? pinnedCount
                : (tab.groups ?? []).reduce(
                    (sum, g) =>
                      sum + PARAMETER_DEFS.filter((d) => d.group === g && pins[d.id] !== undefined).length,
                    0
                  );
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`h-7 px-1 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-0.5 ${
                  active
                    ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                    : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                }`}
              >
                <span>{tab.label}</span>
                {tabPinCount > 0 && (
                  <span
                    className={`font-mono-tabular text-[9.5px] ${
                      tab.id === 'pinned' || !active ? 'text-pink-500' : 'text-[var(--vd-accent)]'
                    }`}
                  >
                    {tabPinCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Content — fits cleanly above the fold with compact 2-col layout */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-3">
        {activeTab === 'pinned' ? (
          pinnedDefs.length === 0 ? (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-4 space-y-2.5">
              <p className="text-xs font-medium text-[var(--vd-ink)]">暂无已锁定参数</p>
              <p className="text-[11px] text-[var(--vd-ink-muted)] leading-relaxed">
                在任意分组拖动滑块或点击左侧联合姿态，锁定后的参数会汇总在这里
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('face')}
                className="h-7 px-3 rounded-md text-[11px] font-medium bg-[var(--vd-accent-soft)] text-[var(--vd-accent)] hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                去调节头脸
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-1">
              {pinnedDefs.map((def) => renderSliderItem(def, false))}
            </div>
          )
        ) : (
          (currentTabConfig.groups ?? []).map((group) => {
            const defs = PARAMETER_DEFS.filter((d) => d.group === group);
            const useTwoCols = activeTab === 'face' || activeTab === 'body';
            const groupPinCount = defs.filter((d) => pins[d.id] !== undefined).length;
            return (
              <section key={group} className="space-y-1">
                <div className="px-1.5 pb-1 border-b border-[var(--vd-border)]/70 flex items-center justify-between gap-2">
                  <h3 className="text-[10.5px] font-semibold text-[var(--vd-ink-muted)]">
                    {SUBGROUP_LABELS[group]}
                  </h3>
                  {groupPinCount > 0 && (
                    <span className="font-mono-tabular text-[10px] text-pink-500">
                      {groupPinCount} 已锁
                    </span>
                  )}
                </div>
                <div className={useTwoCols ? 'grid grid-cols-2 gap-1 pt-0.5' : 'grid grid-cols-1 gap-1 pt-0.5'}>
                  {defs.map((def) => renderSliderItem(def, useTwoCols))}
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
