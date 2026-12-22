import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Tooltip } from '../../components/ui/Tooltip';
import type { JointName, MotionData } from '../../types/motion';
import type { MotionLabTab } from '../../types/pipeline';
import type { VlmDanceAnalysis } from '../../types/vlm';
import { downloadTextFile, formatAngle, formatTimecode } from '../../utils/formatters';
import { sampleMotionFrameAtTime } from '../../utils/interpolation';

interface MotionDataInspectorProps {
  activeTab: MotionLabTab;
  onChangeTab: (tab: MotionLabTab) => void;
  assetTitle: string;
  motionData: MotionData | null;
  vlmAnalysis: VlmDanceAnalysis | null;
  currentTime: number;
  onSeek: (t: number) => void;
}

const CURVE_JOINTS: Array<{ key: JointName; label: string }> = [
  { key: 'left_shoulder', label: '左肩' },
  { key: 'right_shoulder', label: '右肩' },
  { key: 'left_elbow', label: '左肘' },
  { key: 'right_elbow', label: '右肘' },
  { key: 'left_hip', label: '左髋' },
  { key: 'right_hip', label: '右髋' },
  { key: 'left_knee', label: '左膝' },
  { key: 'right_knee', label: '右膝' },
  { key: 'left_ankle', label: '左踝' },
  { key: 'right_ankle', label: '右踝' },
  { key: 'spine_tilt', label: '躯干' },
];

export function MotionDataInspector({
  activeTab,
  onChangeTab,
  assetTitle,
  motionData,
  vlmAnalysis,
  currentTime,
  onSeek,
}: MotionDataInspectorProps) {
  const [selectedJoint, setSelectedJoint] = useState<JointName>('left_shoulder');

  const frames = motionData?.frames ?? [];
  const duration = Math.max(0.1, motionData?.source.duration ?? 6);
  const currentFrame = useMemo(() => sampleMotionFrameAtTime(frames, currentTime), [frames, currentTime]);

  const polylinePoints = useMemo(() => {
    if (!frames.length) return '';
    return frames
      .map((f) => {
        const x = (f.t / duration) * 760 + 20;
        const val = f.joints[selectedJoint] ?? 0;
        const y = 110 - (val / 180) * 90;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [frames, duration, selectedJoint]);

  const keyframeTicks = useMemo(() => {
    return frames
      .filter((f) => f.is_keyframe)
      .map((f) => (f.t / duration) * 760 + 20);
  }, [frames, duration]);

  const jsonPreview = useMemo(() => {
    if (!motionData) return '{}';
    return JSON.stringify(
      {
        ...motionData,
        frames: motionData.frames.slice(0, 8),
        _note: `共 ${motionData.frames.length} 帧，此处预览前 8 帧标准数据结构`,
      },
      null,
      2
    );
  }, [motionData]);

  const playheadX = Math.min(780, Math.max(20, (currentTime / duration) * 760 + 20));
  const currentJointAngle = currentFrame?.joints[selectedJoint] ?? 0;
  const currentJointConf = currentFrame?.confidence[selectedJoint];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="动作数据检验视图"
          value={activeTab}
          onChange={onChangeTab}
          options={[
            { value: 'curves', label: '关节角度曲线' },
            { value: 'vlm', label: '语义段落标注' },
            { value: 'json', label: 'Motion Data JSON' },
          ]}
        />

        <Button
          variant="secondary"
          size="sm"
          disabled={!motionData}
          onClick={() => {
            if (!motionData) return;
            const slug = assetTitle.replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
            downloadTextFile(`${slug || 'motion_data'}.json`, JSON.stringify(motionData, null, 2));
          }}
        >
          <Download className="w-3.5 h-3.5" />
          <span>导出 JSON</span>
        </Button>
      </div>

      {activeTab === 'curves' && (
        <section className="p-5 rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--vd-ink)]">
                标准化关节时序轨迹 · {assetTitle}
              </h2>
              <Tooltip content="此曲线展示引擎无关的 Motion Data v1.0 原始归一化关节角度（含肩、肘、髋、膝、踝），点击图表任意位置可定位时间轴。" />
            </div>

            <div className="font-mono-tabular text-xs text-[var(--vd-ink-muted)] flex items-center gap-3">
              <span>当前角度 {formatAngle(currentJointAngle)}</span>
              {currentJointConf !== undefined && (
                <span>置信度 {Math.round(currentJointConf * 100)}%</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {CURVE_JOINTS.map((j) => (
              <button
                key={j.key}
                type="button"
                onClick={() => setSelectedJoint(j.key)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  selectedJoint === j.key
                    ? 'bg-[var(--vd-ink)] text-[var(--vd-canvas)]'
                    : 'text-[var(--vd-ink-muted)] hover:bg-[var(--vd-surface-muted)]'
                }`}
              >
                {j.label}
              </button>
            ))}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 800 220"
              className="w-full min-w-[460px] h-52 rounded-lg bg-[var(--vd-canvas)] border border-[var(--vd-border)] cursor-pointer"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(1, (e.clientX - rect.left - 20) / (rect.width - 40)));
                onSeek(pct * duration);
              }}
            >
              <line x1="20" y1="110" x2="780" y2="110" stroke="var(--vd-border)" strokeWidth="1" />
              <line x1="20" y1="20" x2="780" y2="20" stroke="var(--vd-border)" strokeDasharray="3 4" strokeWidth="1" />
              <line x1="20" y1="200" x2="780" y2="200" stroke="var(--vd-border)" strokeDasharray="3 4" strokeWidth="1" />

              {keyframeTicks.map((x, idx) => (
                <line
                  key={idx}
                  x1={x}
                  y1="192"
                  x2={x}
                  y2="206"
                  stroke="var(--vd-ink-muted)"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                />
              ))}

              {polylinePoints && (
                <polyline
                  fill="none"
                  stroke="var(--vd-accent)"
                  strokeWidth="2.2"
                  points={polylinePoints}
                />
              )}

              <line
                x1={playheadX}
                y1="10"
                x2={playheadX}
                y2="210"
                stroke="var(--vd-ink)"
                strokeWidth="1.5"
              />
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--vd-ink-muted)] pt-1 border-t border-[var(--vd-border)]">
            <span>
              坐标系：{motionData?.skeleton?.coordinate_system ?? 'normalized_body'} · 时间基准：{motionData?.source?.timebase ?? 'seconds'} · 模型：{motionData?.source?.pose_model ?? 'mediapipe'}
            </span>
            <span className="font-mono-tabular">
              {frames.length} 帧 · {frames.filter((f) => f.is_keyframe).length} 个转折关键帧
            </span>
          </div>
        </section>
      )}

      {activeTab === 'vlm' && (
        <section className="p-5 rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] space-y-5">
          {vlmAnalysis && (vlmAnalysis.phases.length > 0 || vlmAnalysis.events.length > 0) ? (
            <>
              <div className="pb-3 border-b border-[var(--vd-border)]">
                <h2 className="text-sm font-semibold text-[var(--vd-ink)]">
                  {vlmAnalysis.styleLabel} · <span className="font-mono-tabular">{vlmAnalysis.tempoEstimateBpm} BPM</span>
                </h2>
                <p className="text-xs text-[var(--vd-ink-muted)] mt-1 leading-relaxed">{vlmAnalysis.summary}</p>
              </div>

              <div className="grid md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[var(--vd-ink-muted)]">
                    动作段落（点击跳转中性骨架时间轴）
                  </h3>
                  <div className="divide-y divide-[var(--vd-border)] border border-[var(--vd-border)] rounded-lg">
                    {vlmAnalysis.phases.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onSeek(p.start)}
                        className="w-full px-3 py-2 text-left hover:bg-[var(--vd-canvas)] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--vd-ink)]">{p.name}</span>
                          <span className="font-mono-tabular text-[var(--vd-ink-muted)]">
                            {formatTimecode(p.start)} – {formatTimecode(p.end)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--vd-ink-muted)] mt-0.5">{p.note}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-[var(--vd-ink-muted)]">重拍事件与遮挡记录</h3>
                  <ul className="space-y-1.5 text-xs text-[var(--vd-ink)]">
                    {vlmAnalysis.events.map((ev, i) => (
                      <li key={i} className="flex items-start justify-between gap-2 py-1 border-b border-[var(--vd-border)]">
                        <span>{ev.description}</span>
                        <button
                          type="button"
                          onClick={() => onSeek(ev.t)}
                          className="font-mono-tabular text-[var(--vd-accent)] hover:underline shrink-0 cursor-pointer"
                        >
                          {formatTimecode(ev.t)}
                        </button>
                      </li>
                    ))}
                    {vlmAnalysis.occlusionNotes.map((note, i) => (
                      <li key={`occ-${i}`} className="text-[var(--vd-warning)] pt-1">
                        {note}
                      </li>
                    ))}
                  </ul>
                  <div className="p-3 rounded-lg bg-[var(--vd-canvas)] border border-[var(--vd-border)] text-xs text-[var(--vd-ink-muted)]">
                    <span className="font-medium text-[var(--vd-ink)] block mb-1">重定向建议</span>
                    {vlmAnalysis.retargetingAdvice}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--vd-ink-muted)] py-6 text-center">
              该动作资产未附带 VLM 语义段落标注（纯骨骼采集或外部 JSON）。如需补充语义重拍，可载入工作台后单独运行 VLM 节点。
            </p>
          )}
        </section>
      )}

      {activeTab === 'json' && (
        <section className="p-5 rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--vd-ink-muted)]">
            <span>独立中间资产协议 Motion Data v{motionData?.version ?? '1.0'}</span>
            <span>点击右侧「载入到工作台」即可驱动任意矢量角色</span>
          </div>
          <pre className="p-4 rounded-lg bg-[#141518] text-[#EAE8E0] font-mono-tabular text-xs overflow-x-auto max-h-[380px] leading-relaxed">
            {jsonPreview}
          </pre>
        </section>
      )}
    </div>
  );
}
