import {
  FileJson,
  Film,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select, type SelectOption } from '../../components/ui/Select';
import { CHARACTER_RIGS } from '../../data/characters';
import { SAMPLE_DANCE_CLIPS } from '../../data/sampleDances';
import type { MotionFrame, RawPoseFrame } from '../../types/motion';
import type {
  AppPage,
  MotionLabTab,
  PipelineSourceType,
  VideoViewportMode,
} from '../../types/pipeline';
import type { VlmDanceAnalysis } from '../../types/vlm';
import { formatTimecode } from '../../utils/formatters';
import { sampleMotionFrameAtTime } from '../../utils/interpolation';
import { solveCharacterKinematics } from '../../utils/kinematics';

interface VideoStagePanelProps {
  selectedClipId: string;
  sourceType: PipelineSourceType;
  activeVideoSrc: string | null;
  videoAspectRatio: number;
  videoViewMode: VideoViewportMode;
  customTitle: string | null;
  rawFrames: RawPoseFrame[];
  motionFrames: MotionFrame[];
  currentTime: number;
  isPlaying: boolean;
  uploadProgress: number | null;
  isAnalyzingVlm: boolean;
  vlmAnalysis: VlmDanceAnalysis;
  onChangeVideoViewMode: (mode: VideoViewportMode) => void;
  onSelectClip: (clipId: string) => void;
  onUploadVideo: (file: File) => void;
  onImportMotionJson: (file: File) => void;
  onNavigate: (page: AppPage, tab?: MotionLabTab) => void;
  /** Optional transparent / frameless rendering used in Onion-Skin Overlay mode */
  bare?: boolean;
  /** Compact rendering inside draggable PiP reference monitor */
  compact?: boolean;
}

const BONE_PAIRS: Array<[string, string]> = [
  ['left_shoulder', 'right_shoulder'],
  ['left_shoulder', 'left_hip'],
  ['right_shoulder', 'right_hip'],
  ['left_hip', 'right_hip'],
  ['left_shoulder', 'left_elbow'],
  ['left_elbow', 'left_wrist'],
  ['left_wrist', 'left_index'],
  ['left_wrist', 'left_pinky'],
  ['right_shoulder', 'right_elbow'],
  ['right_elbow', 'right_wrist'],
  ['right_wrist', 'right_index'],
  ['right_wrist', 'right_pinky'],
  ['left_hip', 'left_knee'],
  ['left_knee', 'left_ankle'],
  ['left_ankle', 'left_heel'],
  ['left_heel', 'left_foot_index'],
  ['left_ankle', 'left_foot_index'],
  ['right_hip', 'right_knee'],
  ['right_knee', 'right_ankle'],
  ['right_ankle', 'right_heel'],
  ['right_heel', 'right_foot_index'],
  ['right_ankle', 'right_foot_index'],
];

export function VideoStagePanel({
  selectedClipId,
  sourceType,
  activeVideoSrc,
  videoAspectRatio,
  videoViewMode,
  customTitle,
  rawFrames,
  motionFrames,
  currentTime,
  isPlaying,
  uploadProgress,
  isAnalyzingVlm,
  vlmAnalysis,
  onChangeVideoViewMode,
  onSelectClip,
  onUploadVideo,
  onImportMotionJson,
  onNavigate,
  bare = false,
  compact = false,
}: VideoStagePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSeekMsRef = useRef<number>(0);
  const [dragActive, setDragActive] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  const hasRawPose = rawFrames.length > 0;
  const hasRealVideo = Boolean(activeVideoSrc);

  const resolvedMode: VideoViewportMode = !hasRealVideo
    ? 'skeleton'
    : videoViewMode === 'overlay' && !hasRawPose
    ? 'video'
    : videoViewMode;

  useEffect(() => {
    setVideoReady(false);
  }, [activeVideoSrc]);

  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setContainerSize({
        width: Math.max(0, Math.floor(rect.width - 24)),
        height: Math.max(0, Math.floor(rect.height - 24)),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeVideoSrc) return;
    const now = performance.now();

    if (isPlaying) {
      if (vid.paused && vid.readyState >= 2) {
        vid.play().catch(() => {});
      }
      if (
        vid.readyState >= 2 &&
        !vid.seeking &&
        Math.abs(vid.currentTime - currentTime) > 0.55 &&
        now - lastSeekMsRef.current > 450
      ) {
        lastSeekMsRef.current = now;
        vid.currentTime = currentTime;
      }
    } else {
      if (!vid.paused) vid.pause();
      if (
        vid.readyState >= 2 &&
        !vid.seeking &&
        Math.abs(vid.currentTime - currentTime) > 0.05 &&
        now - lastSeekMsRef.current > 60
      ) {
        lastSeekMsRef.current = now;
        vid.currentTime = currentTime;
      }
    }
  }, [currentTime, isPlaying, activeVideoSrc, resolvedMode]);

  const currentRawFrame = useMemo(() => {
    if (!rawFrames.length) return null;
    let best = rawFrames[0];
    let minDiff = Math.abs(best.t - currentTime);
    for (let i = 1; i < rawFrames.length; i += 1) {
      const diff = Math.abs(rawFrames[i].t - currentTime);
      if (diff < minDiff) {
        minDiff = diff;
        best = rawFrames[i];
      }
    }
    return best;
  }, [rawFrames, currentTime]);

  const canonicalStickPose = useMemo(() => {
    if (sourceType !== 'imported_json' || !motionFrames.length) return null;
    const f = sampleMotionFrameAtTime(motionFrames, currentTime);
    if (!f) return null;
    return solveCharacterKinematics(f, CHARACTER_RIGS[0], 400, 440);
  }, [sourceType, motionFrames, currentTime]);

  const activePhase = useMemo(() => {
    return vlmAnalysis.phases.find(
      (p) => currentTime >= p.start && currentTime <= p.end
    );
  }, [vlmAnalysis.phases, currentTime]);

  const kp = currentRawFrame?.keypoints;
  const effectiveRatio = activeVideoSrc
    ? Math.max(0.35, Math.min(2.2, videoAspectRatio))
    : 400 / 440;
  const svgH = 440;
  const svgW = Math.round(svgH * effectiveRatio);

  const stageBox = useMemo(() => {
    const availW = containerSize.width > 40 ? containerSize.width : 340;
    const availH = containerSize.height > 40 ? containerSize.height : 340;
    let boxW = availW;
    let boxH = boxW / effectiveRatio;
    if (boxH > availH) {
      boxH = availH;
      boxW = boxH * effectiveRatio;
    }
    return {
      width: Math.max(120, Math.round(boxW)),
      height: Math.max(120, Math.round(boxH)),
    };
  }, [containerSize, effectiveRatio]);

  const sourceOptions = useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = SAMPLE_DANCE_CLIPS.map((clip) => ({
      value: clip.id,
      label: clip.title,
      description: clip.videoUrl ? '真实舞蹈视频 · 支持原片/叠加' : '内置骨骼基准样片',
      meta: `${clip.bpm} BPM`,
    }));
    if (sourceType === 'empty') {
      opts.unshift({
        value: '__empty__',
        label: '未载入动作源',
        description: '拖入视频或选择样片',
        disabled: true,
      });
    }
    if (sourceType === 'uploaded_video') {
      opts.push({
        value: '__uploaded__',
        label: customTitle || '本地视频',
        description: '当前上传的舞蹈视频',
        meta: '本地',
      });
    }
    if (sourceType === 'imported_json') {
      opts.push({
        value: '__imported__',
        label: customTitle || 'Motion JSON',
        description: '外部标准动作资产',
        meta: 'JSON',
      });
    }
    return opts;
  }, [sourceType, customTitle]);

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (!file) return;
        if (file.type.startsWith('video/')) {
          onUploadVideo(file);
        } else if (file.name.endsWith('.json')) {
          onImportMotionJson(file);
        }
      }}
      aria-label="源视频与骨骼追踪舞台"
      className={`relative h-full w-full flex flex-col overflow-hidden transition-colors ${
        bare
          ? 'bg-transparent'
          : dragActive
          ? 'bg-[var(--vd-stage-dark)] ring-2 ring-inset ring-[var(--vd-accent)]'
          : 'bg-[var(--vd-stage-dark)]'
      }`}
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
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

      {/* Precision Viewfinder / Drafting Canvas */}
      <div
        ref={viewportContainerRef}
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden ${
          compact ? 'p-1.5' : 'p-4'
        } ${
          !bare
            ? 'bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:24px_24px]'
            : ''
        }`}
      >
        {/* Subtle Leica-style Viewfinder Corner Brackets */}
        {!bare && !compact && sourceType !== 'empty' && (
          <div className="pointer-events-none absolute inset-4 opacity-25" aria-hidden="true">
            <span className="absolute top-0 left-0 w-3.5 h-3.5 border-t border-l border-white" />
            <span className="absolute top-0 right-0 w-3.5 h-3.5 border-t border-r border-white" />
            <span className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b border-l border-white" />
            <span className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b border-r border-white" />
          </div>
        )}

        {/* Floating Frosted Glass Source Control Island (Top) */}
        {!bare && !compact && (
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xl bg-black/45 backdrop-blur-md border border-white/10 max-w-[62%]">
              <Select
                id="source-clip-select"
                ariaLabel="选择输入视频或样片"
                variant="ghost"
                size="sm"
                menuMinWidth={270}
                className="!text-white/95 hover:!bg-white/10 hover:!border-transparent"
                value={
                  sourceType === 'empty'
                    ? '__empty__'
                    : sourceType === 'uploaded_video'
                    ? '__uploaded__'
                    : sourceType === 'imported_json'
                    ? '__imported__'
                    : selectedClipId
                }
                onChange={(v) => {
                  if (v !== '__empty__' && v !== '__uploaded__' && v !== '__imported__') {
                    onSelectClip(v);
                  }
                }}
                options={sourceOptions}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadProgress !== null}
                title="上传本地舞蹈视频"
                aria-label="上传本地舞蹈视频"
                className="inline-flex items-center justify-center gap-1 h-7 px-2 rounded-lg text-[11px] font-medium text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-45 shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadProgress !== null && <span className="font-mono-tabular">{uploadProgress}%</span>}
              </button>
            </div>

            {sourceType !== 'empty' && sourceType !== 'imported_json' && (
              <div className="pointer-events-auto inline-flex items-center p-0.5 rounded-xl bg-black/45 backdrop-blur-md border border-white/10 shrink-0">
                {(
                  [
                    { value: 'video', label: '原片', disabled: !hasRealVideo },
                    { value: 'overlay', label: '叠加', disabled: !hasRealVideo || !hasRawPose },
                    { value: 'skeleton', label: '骨骼', disabled: !hasRawPose },
                  ] as const
                ).map((opt) => {
                  const active = resolvedMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => onChangeVideoViewMode(opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-white text-[#111317] shadow-xs'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Non-blocking progress bar */}
        {!bare && (uploadProgress !== null || isAnalyzingVlm) && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15 flex items-center gap-2.5 text-[11px] text-white/95">
            <span>
              {uploadProgress !== null
                ? `姿态提取中 ${uploadProgress}%`
                : 'VLM 动作语义分析中'}
            </span>
            {uploadProgress !== null && (
              <div className="w-16 h-1 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-[var(--vd-accent)] transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Minimal Empty State */}
        {!bare && !compact && sourceType === 'empty' && (
          <div className="relative z-10 px-6 text-center space-y-4 max-w-xs">
            <div className="space-y-1.5">
              <p className="font-display text-base font-semibold text-white">
                拖入舞蹈视频或选择样本
              </p>
              <p className="text-xs text-white/55 leading-relaxed">
                支持 MP4 / WebM 实测提取，或直接导入 Motion JSON 跳过视频环节驱动角色
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button variant="primary" size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>上传舞蹈视频</span>
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onSelectClip('silk_solo_real')}
                  className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white/90 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>实测视频</span>
                </button>
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white/90 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  <span>导入 JSON</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Minimal Empty State for compact PiP */}
        {!bare && compact && sourceType === 'empty' && (
          <div className="text-[11px] text-white/55 text-center px-3">
            未载入参考动作
          </div>
        )}

        {sourceType === 'imported_json' && (
          <div className="relative w-full h-full flex items-center justify-center">
            {canonicalStickPose ? (
              <svg viewBox="0 0 400 440" className="w-full h-full max-h-full">
                <g stroke="rgba(255,255,255,0.08)" strokeWidth="1">
                  <line x1="40" y1="402" x2="360" y2="402" />
                  <line x1="200" y1="32" x2="200" y2="402" strokeDasharray="3 6" />
                </g>
                <polygon
                  points={`${canonicalStickPose.leftShoulder.x},${canonicalStickPose.leftShoulder.y} ${canonicalStickPose.rightShoulder.x},${canonicalStickPose.rightShoulder.y} ${canonicalStickPose.rightHip.x},${canonicalStickPose.rightHip.y} ${canonicalStickPose.leftHip.x},${canonicalStickPose.leftHip.y}`}
                  fill="rgba(82,128,255,0.12)"
                  stroke="rgba(243,245,250,0.6)"
                  strokeWidth="1.5"
                />
                {[
                  [canonicalStickPose.hipCenter, canonicalStickPose.shoulderCenter],
                  [canonicalStickPose.shoulderCenter, canonicalStickPose.headCenter],
                  [canonicalStickPose.leftShoulder, canonicalStickPose.leftElbow],
                  [canonicalStickPose.leftElbow, canonicalStickPose.leftWrist],
                  [canonicalStickPose.rightShoulder, canonicalStickPose.rightElbow],
                  [canonicalStickPose.rightElbow, canonicalStickPose.rightWrist],
                  [canonicalStickPose.leftHip, canonicalStickPose.leftKnee],
                  [canonicalStickPose.leftKnee, canonicalStickPose.leftAnkle],
                  [canonicalStickPose.rightHip, canonicalStickPose.rightKnee],
                  [canonicalStickPose.rightKnee, canonicalStickPose.rightAnkle],
                ].map(([a, b], idx) => (
                  <line
                    key={idx}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="rgba(243,245,250,0.9)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                ))}
                <circle
                  cx={canonicalStickPose.headCenter.x}
                  cy={canonicalStickPose.headCenter.y}
                  r="14"
                  fill="rgba(255,255,255,0.05)"
                  stroke="rgba(243,245,250,0.85)"
                  strokeWidth="1.8"
                />
              </svg>
            ) : (
              <p className="text-xs text-white/65">已载入标准 Motion Data JSON</p>
            )}
          </div>
        )}

        {(sourceType === 'uploaded_video' || sourceType === 'preset') && (
          <div
            className="relative flex items-center justify-center shrink-0"
            style={{
              width: `${stageBox.width}px`,
              height: `${stageBox.height}px`,
            }}
          >
            {activeVideoSrc && (
              <>
                {!videoReady && resolvedMode !== 'skeleton' && (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-white/55 pointer-events-none">
                    视频解码中…
                  </div>
                )}
                <video
                  ref={videoRef}
                  src={activeVideoSrc}
                  muted
                  playsInline
                  loop
                  preload="auto"
                  onLoadedData={(e) => {
                    setVideoReady(true);
                    const vid = e.currentTarget;
                    vid.currentTime = currentTime;
                    if (isPlaying) vid.play().catch(() => {});
                  }}
                  onCanPlay={() => setVideoReady(true)}
                  className={`w-full h-full object-fill rounded-lg transition-opacity ${
                    resolvedMode === 'skeleton' ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                />
              </>
            )}

            {(resolvedMode === 'overlay' || resolvedMode === 'skeleton') && currentRawFrame && (
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-label="提取的人体关键点与骨骼线"
              >
                {resolvedMode === 'skeleton' && !bare && (
                  <g stroke="rgba(255,255,255,0.07)" strokeWidth="1">
                    <line x1="28" y1="404" x2={svgW - 28} y2="404" />
                    <line x1="65" y1="378" x2={svgW - 65} y2="378" />
                    <line x1={svgW / 2} y1="32" x2={svgW / 2} y2="404" strokeDasharray="3 6" />
                  </g>
                )}

                {resolvedMode === 'skeleton' &&
                  kp?.left_shoulder &&
                  kp?.right_shoulder &&
                  kp?.left_hip &&
                  kp?.right_hip && (
                    <polygon
                      points={`${kp.left_shoulder.x * svgW},${kp.left_shoulder.y * svgH} ${kp.right_shoulder.x * svgW},${kp.right_shoulder.y * svgH} ${kp.right_hip.x * svgW},${kp.right_hip.y * svgH} ${kp.left_hip.x * svgW},${kp.left_hip.y * svgH}`}
                      fill={bare ? 'rgba(36,87,245,0.08)' : 'rgba(82,128,255,0.10)'}
                    />
                  )}

                {BONE_PAIRS.map(([a, b]) => {
                  const pa = currentRawFrame.keypoints[a];
                  const pb = currentRawFrame.keypoints[b];
                  if (!pa || !pb) return null;
                  const lowConf = pa.visibility < 0.5 || pb.visibility < 0.5;
                  return (
                    <line
                      key={`${a}-${b}`}
                      x1={pa.x * svgW}
                      y1={pa.y * svgH}
                      x2={pb.x * svgW}
                      y2={pb.y * svgH}
                      stroke={
                        lowConf
                          ? '#E59B3A'
                          : bare
                          ? 'rgba(36,87,245,0.72)'
                          : 'rgba(241,244,250,0.9)'
                      }
                      strokeWidth={lowConf ? 1.8 : 2.3}
                      strokeDasharray={lowConf ? '4 4' : undefined}
                      strokeLinecap="round"
                    />
                  );
                })}

                {kp?.nose && kp?.left_shoulder && kp?.right_shoulder && (
                  <>
                    <line
                      x1={(kp.left_shoulder.x + kp.right_shoulder.x) * 0.5 * svgW}
                      y1={(kp.left_shoulder.y + kp.right_shoulder.y) * 0.5 * svgH}
                      x2={kp.nose.x * svgW}
                      y2={kp.nose.y * svgH}
                      stroke={bare ? 'rgba(36,87,245,0.6)' : 'rgba(241,244,250,0.65)'}
                      strokeWidth="2"
                    />
                    <circle
                      cx={kp.nose.x * svgW}
                      cy={kp.nose.y * svgH}
                      r={activeVideoSrc ? 10 : 14}
                      fill="none"
                      stroke={bare ? 'rgba(36,87,245,0.65)' : 'rgba(241,244,250,0.85)'}
                      strokeWidth="1.6"
                    />
                  </>
                )}

                {Object.entries(currentRawFrame.keypoints).map(([name, pt]) => {
                  const occluded = pt.visibility < 0.5;
                  return (
                    <g key={name}>
                      <circle
                        cx={pt.x * svgW}
                        cy={pt.y * svgH}
                        r={occluded ? 6 : 5}
                        fill={occluded ? 'rgba(229,155,58,0.22)' : 'rgba(82,128,255,0.24)'}
                      />
                      <circle
                        cx={pt.x * svgW}
                        cy={pt.y * svgH}
                        r={occluded ? 3 : 2.5}
                        fill={occluded ? '#E59B3A' : bare ? '#2457F5' : '#6D94FF'}
                      />
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        )}

        {/* Whisper-quiet Bottom Caption & Real Video Quick-Switch */}
        {!bare && !compact && sourceType !== 'empty' && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-3">
            <div className="pointer-events-auto max-w-[70%] px-3 py-1.5 rounded-xl bg-black/48 backdrop-blur-md border border-white/10 text-[11px] text-white/90 truncate">
              {activePhase ? (
                <span>
                  <span className="font-medium text-white">{activePhase.name}</span>
                  <span className="text-white/45 mx-1.5">·</span>
                  <span className="text-white/75">{activePhase.note}</span>
                </span>
              ) : (
                <span>{vlmAnalysis.styleLabel}</span>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-2.5 shrink-0 px-2.5 py-1.5 rounded-xl bg-black/48 backdrop-blur-md border border-white/10 text-[11px]">
              <span className="font-mono-tabular text-white/60">
                {formatTimecode(currentTime)}
              </span>
              {sourceType === 'preset' && !hasRealVideo && (
                <button
                  type="button"
                  onClick={() => onSelectClip('silk_solo_real')}
                  className="inline-flex items-center gap-1 text-[#82A3FF] hover:text-white transition-colors cursor-pointer"
                >
                  <Film className="w-3 h-3" />
                  <span>实测视频</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('motion-lab', 'vlm')}
                className="text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                语义
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
