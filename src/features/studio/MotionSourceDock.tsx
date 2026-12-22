import {
  FileJson,
  Film,
  Layers3,
  Radio,
  Upload,
} from 'lucide-react';
import {
  STANCE_PRESETS,
  type ExpressionMood,
  type ParameterValues,
} from '@vectordance/character-engine';
import { useRef } from 'react';
import { SAMPLE_DANCE_CLIPS } from '../../data/sampleDances';
import type { CharacterRigSpec } from '../../types/character';
import type { PipelineSourceType } from '../../types/pipeline';

const MOOD_ITEMS: Array<{ id: ExpressionMood; label: string }> = [
  { id: 'serene', label: '宁静' },
  { id: 'joy', label: '喜悦' },
  { id: 'focused', label: '专注' },
  { id: 'tender', label: '温柔' },
];

interface MotionSourceDockProps {
  sourceType: PipelineSourceType;
  selectedClipId: string;
  customTitle: string | null;
  sourceDuration: number;
  uploadProgress: number | null;
  extractionStage?: string | null;
  cachedPoseKeys?: string[];
  captureHands?: boolean;
  isAnalyzingVlm: boolean;
  mood: ExpressionMood;
  availableCharacters: CharacterRigSpec[];
  activeCharacter: CharacterRigSpec;
  onSelectClip: (clipId: string) => void;
  onUploadVideo: (file: File) => void;
  onImportMotionJson: (file: File) => void;
  onSelectCharacter: (id: string) => void;
  onApplyStance: (overrides: Partial<ParameterValues>) => void;
  onChangeMood: (mood: ExpressionMood) => void;
}

export function MotionSourceDock({
  sourceType,
  selectedClipId,
  customTitle,
  sourceDuration,
  uploadProgress,
  extractionStage,
  cachedPoseKeys = [],
  captureHands = false,
  isAnalyzingVlm,
  mood,
  availableCharacters,
  activeCharacter,
  onSelectClip,
  onUploadVideo,
  onImportMotionJson,
  onSelectCharacter,
  onApplyStance,
  onChangeMood,
}: MotionSourceDockProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const sourceKindLabel =
    sourceType === 'empty'
      ? '待命'
      : sourceType === 'uploaded_video'
      ? '本地视频'
      : sourceType === 'imported_json'
      ? 'JSON 直驱'
      : '内置动作';

  return (
    <aside
      aria-label="动作源与姿态预设"
      className="flex-1 min-h-0 h-full flex flex-col overflow-hidden bg-[var(--vd-surface)]"
    >
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadVideo(file);
          e.target.value = '';
        }}
      />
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

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--vd-border)]">
        {/* Section 1: Pluggable Motion Source Layer */}
        <section className="px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold text-[var(--vd-ink)] whitespace-nowrap">
              动作驱动源
            </h2>
            <span className="text-[10px] text-[var(--vd-ink-muted)] font-mono-tabular whitespace-nowrap">
              {sourceKindLabel}
              {sourceDuration > 0 && sourceType !== 'empty' ? ` · ${sourceDuration.toFixed(1)}s` : ''}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              disabled={uploadProgress !== null}
              className="h-8 px-2 rounded-md border border-[var(--vd-border)] bg-[var(--vd-surface-subtle)] hover:border-[var(--vd-accent)] hover:text-[var(--vd-accent)] text-[11px] font-medium text-[var(--vd-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>上传视频</span>
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="h-8 px-2 rounded-md border border-[var(--vd-border)] bg-[var(--vd-surface-subtle)] hover:border-[var(--vd-accent)] hover:text-[var(--vd-accent)] text-[11px] font-medium text-[var(--vd-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 shrink-0" />
              <span>导入 JSON</span>
            </button>
          </div>

          {(uploadProgress !== null || isAnalyzingVlm) && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--vd-ink-muted)]">
                <span className="truncate">
                  {uploadProgress !== null ? extractionStage || '姿态提取中…' : '动作语义分析中…'}
                </span>
                {uploadProgress !== null && (
                  <span className="font-mono-tabular shrink-0">{uploadProgress}%</span>
                )}
              </div>
              {uploadProgress !== null && (
                <div className="w-full h-1 rounded-full bg-[var(--vd-surface-muted)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--vd-accent)] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Motion Clips List */}
          <div className="space-y-1 pt-0.5">
            {sourceType === 'uploaded_video' && (
              <div className="px-2.5 py-2 rounded-md bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]">
                <div className="text-[11px] font-semibold truncate">
                  {customTitle || '本地上传视频'}
                </div>
                <div className="text-[10px] opacity-80 font-mono-tabular mt-0.5">
                  当前激活 · 本地视频
                </div>
              </div>
            )}

            {sourceType === 'imported_json' && (
              <div className="px-2.5 py-2 rounded-md bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]">
                <div className="text-[11px] font-semibold truncate">
                  {customTitle || '外部 Motion JSON'}
                </div>
                <div className="text-[10px] opacity-80 font-mono-tabular mt-0.5">
                  当前激活 · 标准 JSON
                </div>
              </div>
            )}

            {SAMPLE_DANCE_CLIPS.map((clip) => {
              const active = sourceType === 'preset' && selectedClipId === clip.id;
              const cacheKey = `preset_${clip.id}_${captureHands ? 'hands' : 'body'}`;
              const isCached = !clip.videoUrl || clip.rawFrames.length > 0 || cachedPoseKeys.includes(cacheKey);
              return (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() => onSelectClip(clip.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                      : 'text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[11px] font-medium truncate inline-flex items-center gap-1.5 min-w-0">
                      {clip.videoUrl ? (
                        <Film className="w-3 h-3 shrink-0 opacity-80" />
                      ) : (
                        <Layers3 className="w-3 h-3 shrink-0 opacity-60" />
                      )}
                      <span className="truncate">{clip.title}</span>
                    </span>
                  </div>
                  <div
                    className={`text-[10px] font-mono-tabular mt-0.5 pl-[18px] ${
                      active ? 'text-[var(--vd-accent)]/80' : 'text-[var(--vd-ink-muted)]'
                    }`}
                  >
                    {clip.bpm} BPM · {clip.duration.toFixed(1)}s
                    {clip.videoUrl && (
                      <span> · {isCached ? '已缓存' : '首次需提取'}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-1 flex items-center gap-1.5 text-[10px] text-[var(--vd-ink-muted)]">
            <Radio className="w-3 h-3 shrink-0 opacity-65" />
            <span className="leading-snug">实时流接口已解耦，后续可直连摄像头</span>
          </div>
        </section>

        {/* Section 2: Coordinated Multi-Param Stance Presets */}
        <section className="px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold text-[var(--vd-ink)] whitespace-nowrap">
              联合姿态
            </h2>
            <span className="text-[10px] text-[var(--vd-ink-muted)] whitespace-nowrap">
              一键驱动多关节
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {STANCE_PRESETS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onApplyStance(st.overrides)}
                className="h-8 px-2 rounded-md text-[11px] font-medium border border-[var(--vd-border)] bg-[var(--vd-surface-subtle)] text-[var(--vd-ink)] hover:border-[var(--vd-accent)] hover:text-[var(--vd-accent)] transition-colors cursor-pointer truncate whitespace-nowrap"
              >
                {st.label}
              </button>
            ))}
          </div>
        </section>

        {/* Section 3: Facial Expression Mood */}
        <section className="px-3.5 py-3 space-y-2">
          <h2 className="text-[11px] font-semibold text-[var(--vd-ink)] whitespace-nowrap">
            表情情绪
          </h2>
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--vd-surface-muted)]">
            {MOOD_ITEMS.map((item) => {
              const active = mood === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeMood(item.id)}
                  className={`h-7 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--vd-surface)] text-[var(--vd-ink)] shadow-[var(--vd-shadow-sm)]'
                      : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 4: Character Rig Switcher (only shown if multiple rigs exist) */}
        {availableCharacters.length > 1 && (
          <section className="px-3.5 py-3 space-y-2">
            <h2 className="text-[11px] font-semibold text-[var(--vd-ink)] whitespace-nowrap">
              目标角色
            </h2>
            <div className="space-y-1">
              {availableCharacters.map((rig) => {
                const active = rig.id === activeCharacter.id;
                return (
                  <button
                    key={rig.id}
                    type="button"
                    onClick={() => onSelectCharacter(rig.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer truncate ${
                      active
                        ? 'bg-[var(--vd-accent-soft)] text-[var(--vd-accent)]'
                        : 'text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]/70'
                    }`}
                  >
                    {rig.name}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
