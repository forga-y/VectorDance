import { ArrowRight, FileJson, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui/Button';
import { DismissibleTip } from '../components/common/DismissibleTip';
import { GUIDE_TIPS } from '../data/guideTips';
import { CanonicalSkeletonPreview } from '../features/motion-data/CanonicalSkeletonPreview';
import { MotionDataInspector } from '../features/motion-data/MotionDataInspector';
import { MotionTimelineBar } from '../features/timeline/MotionTimelineBar';
import type { useDismissibleTips } from '../hooks/useDismissibleTips';
import { EMPTY_VLM_ANALYSIS, type useMotionPipeline } from '../hooks/useMotionPipeline';
import { useTimelinePlayback } from '../hooks/useTimelinePlayback';
import type { MotionData } from '../types/motion';
import type { AppPage, MotionLabTab, PipelineSourceType } from '../types/pipeline';
import type { VlmDanceAnalysis } from '../types/vlm';
import { downloadTextFile } from '../utils/formatters';

interface MotionLabPageProps {
  pipeline: ReturnType<typeof useMotionPipeline>;
  tips: ReturnType<typeof useDismissibleTips>;
  activeTab: MotionLabTab;
  onChangeTab: (tab: MotionLabTab) => void;
  onNavigate: (page: AppPage, tab?: MotionLabTab) => void;
}

interface MotionAssetItem {
  id: string;
  title: string;
  subtitle: string;
  motionData: MotionData;
  vlmAnalysis: VlmDanceAnalysis | null;
  sourceType: PipelineSourceType;
  characterId?: string;
  isArchive: boolean;
}

export function MotionLabPage({
  pipeline,
  tips,
  activeTab,
  onChangeTab,
  onNavigate,
}: MotionLabPageProps) {
  const tip = GUIDE_TIPS.motion_vfr;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string>('studio_buffer');
  const [importError, setImportError] = useState<string | null>(null);

  const assetItems = useMemo<MotionAssetItem[]>(() => {
    const items: MotionAssetItem[] = [];
    if (pipeline.motionData) {
      items.push({
        id: 'studio_buffer',
        title: pipeline.customTitle || pipeline.activePreset.title,
        subtitle: '工作台当前生成',
        motionData: pipeline.motionData,
        vlmAnalysis: pipeline.vlmAnalysis,
        sourceType: pipeline.sourceType,
        isArchive: false,
      });
    }
    for (const rec of pipeline.savedProjects) {
      if (!rec.motion_data) continue;
      items.push({
        id: rec.id,
        title: rec.name,
        subtitle: rec.source_type === 'imported_json' ? '导入 JSON 资产' : '历史归档资产',
        motionData: rec.motion_data,
        vlmAnalysis: rec.vlm_analysis,
        sourceType: rec.source_type ?? 'imported_json',
        characterId: rec.character_id,
        isArchive: true,
      });
    }
    return items;
  }, [
    pipeline.motionData,
    pipeline.customTitle,
    pipeline.activePreset.title,
    pipeline.vlmAnalysis,
    pipeline.sourceType,
    pipeline.savedProjects,
  ]);

  const activeAsset = useMemo(
    () => assetItems.find((item) => item.id === selectedAssetId) ?? assetItems[0] ?? null,
    [assetItems, selectedAssetId]
  );

  const assetDuration = activeAsset?.motionData.source.duration ?? 6;
  const labPlayback = useTimelinePlayback(assetDuration);

  useEffect(() => {
    labPlayback.seek(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAsset?.id]);

  const handleImportAssetFile = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as MotionData;
      if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length === 0) {
        throw new Error('无效的 Motion Data JSON：缺少 frames 数组');
      }
      const title = parsed.source?.title || file.name.replace(/\.json$/i, '');
      const saved = await pipeline.saveMotionAsset(parsed, title, null);
      setSelectedAssetId(saved.id);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入 Motion JSON 失败');
    }
  };

  const handleSendToStudio = async () => {
    if (!activeAsset) return;
    await pipeline.loadMotionAssetIntoStudio(activeAsset.motionData, {
      title: activeAsset.title,
      vlm: activeAsset.vlmAnalysis,
      sourceType: activeAsset.sourceType === 'empty' ? 'imported_json' : activeAsset.sourceType,
    });
    onNavigate('studio');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vd-ink)]">
            动作数据资产库
          </h1>
          <p className="text-sm text-[var(--vd-ink-muted)] mt-1">
            独立管理与检视标准化 Motion Data v1.0 资产，解耦视频提取与矢量角色驱动
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportAssetFile(file);
              e.target.value = '';
            }}
          />
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" />
            <span>导入 Motion JSON</span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigate('studio')}>
            前往工作台
          </Button>
        </div>
      </div>

      <DismissibleTip
        title={tip.title}
        body={tip.body}
        compact
        visible={tips.isVisible(tip.id)}
        onDismiss={() => tips.dismissTip(tip.id)}
      />

      {importError && (
        <div
          role="alert"
          className="px-4 py-2 rounded-xl bg-[var(--vd-danger-soft)] border border-[var(--vd-danger)]/25 text-xs text-[var(--vd-danger)] flex items-center justify-between gap-4"
        >
          <span>{importError}</span>
          <button type="button" onClick={() => setImportError(null)} className="underline cursor-pointer">
            关闭
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_320px] gap-5 items-start">
        {/* Left: Clean Hairline Asset Catalog */}
        <aside className="rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] overflow-hidden">
          <div className="h-11 px-4 border-b border-[var(--vd-border)] flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[var(--vd-ink)]">动作资产目录</h2>
            <span className="font-mono-tabular text-[11px] text-[var(--vd-ink-muted)]">
              {assetItems.length} 项
            </span>
          </div>

          {assetItems.length === 0 ? (
            <div className="p-5 text-center space-y-2.5">
              <FileJson className="w-6 h-6 mx-auto text-[var(--vd-ink-muted)]" />
              <p className="text-xs text-[var(--vd-ink-muted)]">
                暂无已归档动作资产，可上传外部 Motion JSON 或先在工作台生成动作数据。
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--vd-border)] max-h-[520px] overflow-y-auto">
              {assetItems.map((item) => {
                const selected = activeAsset?.id === item.id;
                const dur = item.motionData.source.duration ?? 0;
                const frameCount = item.motionData.frames.length;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedAssetId(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedAssetId(item.id);
                      }
                    }}
                    className={`px-3.5 py-2.5 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[var(--vd-accent-soft)]'
                        : 'hover:bg-[var(--vd-canvas)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--vd-ink)] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[var(--vd-ink-muted)] mt-0.5 truncate">
                        {item.subtitle} · <span className="font-mono-tabular">{dur.toFixed(1)}s · {frameCount} 帧</span>
                      </p>
                    </div>

                    {item.isArchive && (
                      <button
                        type="button"
                        aria-label={`删除动作资产 ${item.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          pipeline.removeProject(item.id);
                        }}
                        className="p-1 text-[var(--vd-ink-muted)] hover:text-[var(--vd-danger)] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Center: Pure Joint Curves / VLM Annotation / JSON Inspector */}
        <div className="min-w-0">
          <MotionDataInspector
            activeTab={activeTab}
            onChangeTab={onChangeTab}
            assetTitle={activeAsset?.title ?? '未选择资产'}
            motionData={activeAsset?.motionData ?? null}
            vlmAnalysis={activeAsset?.vlmAnalysis ?? null}
            currentTime={labPlayback.currentTime}
            onSeek={labPlayback.seek}
          />
        </div>

        {/* Right: Engine-Neutral Canonical Skeleton Preview + Send to Studio CTA */}
        <div className="space-y-4 min-w-0">
          <CanonicalSkeletonPreview
            motionData={activeAsset?.motionData ?? null}
            currentTime={labPlayback.currentTime}
          />

          <section className="p-4 rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-[var(--vd-ink)]">发送到工作台驱动角色</h3>
              <p className="text-[11px] text-[var(--vd-ink-muted)] mt-1 leading-relaxed">
                将此标准化 Motion Data 作为输入节点送入工作台，无需重跑视频与姿态提取即可直接驱动任意角色模板。
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={!activeAsset}
                onClick={handleSendToStudio}
              >
                <span>载入工作台驱动</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!activeAsset}
                onClick={() => {
                  if (!activeAsset) return;
                  downloadTextFile(
                    `${activeAsset.title.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}.motion.json`,
                    JSON.stringify(activeAsset.motionData, null, 2)
                  );
                }}
              >
                下载 Motion JSON
              </Button>
            </div>
          </section>
        </div>
      </div>

      <MotionTimelineBar
        duration={assetDuration}
        currentTime={labPlayback.currentTime}
        isPlaying={labPlayback.isPlaying}
        playbackRate={labPlayback.playbackRate}
        frames={activeAsset?.motionData.frames ?? []}
        vlmAnalysis={activeAsset?.vlmAnalysis ?? EMPTY_VLM_ANALYSIS}
        onTogglePlay={labPlayback.togglePlay}
        onSeek={labPlayback.seek}
        onChangeSpeed={labPlayback.setPlaybackRate}
      />
    </div>
  );
}
