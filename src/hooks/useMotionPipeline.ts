import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTER_RIGS } from '../data/characters';
import { SAMPLE_DANCE_CLIPS } from '../data/sampleDances';
import { apiClient } from '../lib/apiClient';
import {
  cancelActivePoseExtraction,
  extractMotionFromVideoFile,
  extractMotionFromVideoSource,
  isExtractionCancelledError,
  type ExtractedVideoResult,
} from '../lib/poseExtractor';
import {
  getLocalPoseCache,
  listLocalPoseCacheKeys,
  saveLocalPoseCache,
} from '../lib/poseCacheDb';
import type { CharacterRigSpec } from '../types/character';
import type {
  MotionData,
  MotionFrame,
  MotionQualityReport,
  RawPoseFrame,
  RetargetedResult,
} from '../types/motion';
import type {
  BackendCapabilities,
  DanceClipPreset,
  PipelineSourceType,
  PipelineStageId,
  PipelineStageStatuses,
  StageBackgroundMode,
  StudioProjectRecord,
  VideoViewportMode,
} from '../types/pipeline';
import type { VlmDanceAnalysis } from '../types/vlm';

function probeVideoMetadata(url: string): Promise<{ duration: number; aspectRatio: number }> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => {
      const dur = v.duration && Number.isFinite(v.duration) ? Math.min(25, Math.max(1.2, v.duration)) : 6;
      const ar = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 1.0;
      resolve({ duration: Number(dur.toFixed(2)), aspectRatio: Number(ar.toFixed(4)) });
    };
    v.onerror = () => resolve({ duration: 6, aspectRatio: 1.0 });
    v.src = url;
  });
}

const EMPTY_FRAMES: MotionFrame[] = [];

export const EMPTY_VLM_ANALYSIS: VlmDanceAnalysis = {
  styleLabel: '尚未运行 VLM 语义理解',
  tempoEstimateBpm: 120,
  summary: 'VLM 为可选并行环节：未分析时仍可直接由标准 Motion Data 驱动角色引擎。',
  phases: [],
  events: [],
  occlusionNotes: [],
  retargetingAdvice: '可在环节 ② 单独执行 VLM 语义理解，或直接跳过。',
};

const IDLE_STATUSES: PipelineStageStatuses = {
  video: 'idle',
  pose: 'idle',
  vlm: 'idle',
  motion: 'idle',
  retarget: 'idle',
  export: 'idle',
};

export function useMotionPipeline() {
  const [selectedClipId, setSelectedClipId] = useState<string>(SAMPLE_DANCE_CLIPS[0].id);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(CHARACTER_RIGS[0].id);
  const [sourceType, setSourceType] = useState<PipelineSourceType>('preset');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [rawFrames, setRawFrames] = useState<RawPoseFrame[]>(SAMPLE_DANCE_CLIPS[0].rawFrames);
  const [sourceDuration, setSourceDuration] = useState<number>(SAMPLE_DANCE_CLIPS[0].duration);
  const [sourceFps, setSourceFps] = useState<number>(SAMPLE_DANCE_CLIPS[0].fps);
  const [sourceAspectRatio, setSourceAspectRatio] = useState<number>(
    SAMPLE_DANCE_CLIPS[0].aspectRatio ?? 1.0
  );

  // Pipeline orchestration state
  const [focusedStage, setFocusedStage] = useState<PipelineStageId>('video');
  const [autoChain, setAutoChain] = useState<boolean>(true);
  const [stageStatuses, setStageStatuses] = useState<PipelineStageStatuses>({
    video: 'ready',
    pose: 'ready',
    vlm: 'ready',
    motion: 'idle',
    retarget: 'idle',
    export: 'idle',
  });
  const [videoViewMode, setVideoViewMode] = useState<VideoViewportMode>('skeleton');

  // Tuning parameters
  const [smoothing, setSmoothing] = useState<number>(0.35);
  const [exaggeration, setExaggeration] = useState<number>(1.0);
  const [preservePeaks, setPreservePeaks] = useState<boolean>(true);
  const [springFollow, setSpringFollow] = useState<boolean>(true);
  const [captureHands, setCaptureHands] = useState<boolean>(false);
  const [useVlmModulation, setUseVlmModulation] = useState<boolean>(true);
  const [stageBg, setStageBg] = useState<StageBackgroundMode>('paper');

  // Stage outputs
  const [motionData, setMotionData] = useState<MotionData | null>(null);
  const [retargeted, setRetargeted] = useState<RetargetedResult | null>(null);
  const [vlmAnalysis, setVlmAnalysis] = useState<VlmDanceAnalysis>(
    SAMPLE_DANCE_CLIPS[0].defaultVlmAnalysis
  );
  const [backendHealth, setBackendHealth] = useState<BackendCapabilities | null>(null);
  const [savedProjects, setSavedProjects] = useState<StudioProjectRecord[]>([]);
  const [customCharacters, setCustomCharacters] = useState<CharacterRigSpec[]>([]);

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [extractionStage, setExtractionStage] = useState<string | null>(null);
  const [cachedPoseKeys, setCachedPoseKeys] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [runVersion, setRunVersion] = useState<number>(0);

  const presetVideoCacheRef = useRef<Record<string, ExtractedVideoResult>>({});

  useEffect(() => {
    listLocalPoseCacheKeys().then((keys) => {
      if (keys.length > 0) {
        setCachedPoseKeys((prev) => Array.from(new Set([...prev, ...keys])));
      }
    });
  }, []);
  const uploadedFileRef = useRef<File | null>(null);
  const activeCacheKeyRef = useRef<string | null>(null);
  const persistedVideoUrlRef = useRef<string | null>(null);
  const lastKeyframesRef = useRef<Array<{ t: number; imageBase64: string }>>([]);
  const initTriggeredRef = useRef(false);

  const availableCharacters = useMemo<CharacterRigSpec[]>(
    () => [...CHARACTER_RIGS, ...customCharacters],
    [customCharacters]
  );

  const activeCharacter: CharacterRigSpec =
    availableCharacters.find((c) => c.id === selectedCharacterId) ?? CHARACTER_RIGS[0];

  const activePreset: DanceClipPreset =
    SAMPLE_DANCE_CLIPS.find((d) => d.id === selectedClipId) ?? SAMPLE_DANCE_CLIPS[0];

  const activeVideoSrc: string | null =
    sourceType === 'uploaded_video'
      ? uploadedVideoUrl
      : sourceType === 'preset'
      ? activePreset.videoUrl ?? null
      : null;

  const vlmStatus =
    stageStatuses.vlm === 'running'
      ? 'analyzing'
      : stageStatuses.vlm === 'error'
      ? 'error'
      : stageStatuses.vlm === 'ready'
      ? 'ready'
      : 'idle';

  const isProcessingPose = uploadProgress !== null || stageStatuses.pose === 'running' || stageStatuses.motion === 'running';
  const isAnalyzingVlm = stageStatuses.vlm === 'running';

  // Fetch backend capabilities & history on boot
  useEffect(() => {
    apiClient
      .getPythonHealth()
      .then(setBackendHealth)
      .catch(() => setBackendHealth(null));

    apiClient
      .listProjects()
      .then((res) => setSavedProjects(res.projects))
      .catch(() => setSavedProjects([]));

    apiClient
      .listCharacters()
      .then((res) => setCustomCharacters(res.characters || []))
      .catch(() => setCustomCharacters([]));
  }, []);

  const persistRunRecord = useCallback(
    async (opts: {
      title: string;
      srcType: PipelineSourceType;
      charSpec: CharacterRigSpec;
      danceId: string;
      dur: number;
      aspect: number;
      mData: MotionData | null;
      vlm: VlmDanceAnalysis;
      settings: { smoothing: number; exaggeration: number; preservePeaks: boolean; springFollow: boolean };
      videoUrl?: string | null;
      poseCacheKey?: string | null;
    }) => {
      if (!opts.mData) return;
      try {
        const res = await apiClient.saveProject({
          name: `${opts.title} → ${opts.charSpec.name}`,
          character_id: opts.charSpec.id,
          dance_id: opts.danceId,
          source_type: opts.srcType,
          video_url: opts.videoUrl ?? persistedVideoUrlRef.current ?? null,
          pose_cache_key: opts.poseCacheKey ?? activeCacheKeyRef.current ?? null,
          aspect_ratio: opts.aspect,
          source_duration: opts.dur,
          frame_count: opts.mData.frames.length,
          settings: opts.settings,
          motion_data: opts.mData,
          vlm_analysis: opts.vlm,
        });
        setSavedProjects((prev) => [res.project, ...prev.filter((p) => p.id !== res.project.id)]);
      } catch {
        // Non-blocking history save
      }
    },
    []
  );

  // Stage 4: Retarget MotionData -> SVG Character Animation
  const runRetargetStage = useCallback(
    async (overrideMotion?: MotionData, overrideRig?: CharacterRigSpec, overrideExag?: number) => {
      const mData = overrideMotion ?? motionData;
      const rig = overrideRig ?? activeCharacter;
      const exag = overrideExag ?? exaggeration;
      if (!mData) return null;

      setStageStatuses((prev) => ({ ...prev, retarget: 'running' }));
      setErrorMsg(null);
      try {
        const res = await apiClient.retargetMotion({
          motionData: mData,
          rigSpec: rig,
          exaggeration: exag,
        });
        setRetargeted(res);
        setStageStatuses((prev) => ({ ...prev, retarget: 'ready', export: 'ready' }));
        return res;
      } catch (err) {
        setStageStatuses((prev) => ({ ...prev, retarget: 'error' }));
        setErrorMsg(err instanceof Error ? err.message : '角色重定向计算失败');
        return null;
      }
    },
    [motionData, activeCharacter, exaggeration]
  );

  // Stage 3: Normalize RawPoseFrame[] -> Motion Data v1.0
  const runMotionNormalizeStage = useCallback(
    async (opts?: {
      frames?: RawPoseFrame[];
      duration?: number;
      fps?: number;
      title?: string;
      aspectRatio?: number;
      poseModel?: string;
      smoothingVal?: number;
      preservePeaksVal?: boolean;
      useVlmModVal?: boolean;
      vlmAnalysisOverride?: VlmDanceAnalysis | null;
      chainRetarget?: boolean;
    }): Promise<MotionData | null> => {
      const framesToUse = opts?.frames ?? rawFrames;
      if (!framesToUse || framesToUse.length === 0) {
        setErrorMsg('暂无原始骨骼关键点，请先在环节 ① 提取视频姿态或直接导入 Motion JSON。');
        return null;
      }
      const dur = opts?.duration ?? sourceDuration;
      const fpsVal = opts?.fps ?? sourceFps;
      const titleVal = opts?.title ?? (customTitle || activePreset.title);
      const ratio = opts?.aspectRatio ?? sourceAspectRatio;
      const sm = opts?.smoothingVal ?? smoothing;
      const pk = opts?.preservePeaksVal ?? preservePeaks;
      const shouldUseVlm = opts?.useVlmModVal ?? useVlmModulation;
      const vlmSource =
        opts?.vlmAnalysisOverride !== undefined
          ? opts.vlmAnalysisOverride
          : stageStatuses.vlm === 'ready'
          ? vlmAnalysis
          : null;
      const vlmContext =
        shouldUseVlm &&
        vlmSource &&
        (vlmSource.phases.length > 0 || vlmSource.events.length > 0)
          ? {
              phases: vlmSource.phases.map((p) => ({
                name: p.name,
                start: p.start,
                end: p.end,
                intensity: p.intensity,
              })),
              events: vlmSource.events.map((e) => ({
                t: e.t,
                type: e.type,
              })),
            }
          : null;
      const shouldChain = opts?.chainRetarget ?? autoChain;

      setStageStatuses((prev) => ({ ...prev, motion: 'running' }));
      setErrorMsg(null);

      try {
        const res = await apiClient.processRawPoseSequence({
          rawFrames: framesToUse,
          sourceMeta: {
            duration: dur,
            fps: fpsVal,
            title: titleVal,
            aspect_ratio: ratio,
            pose_model:
              opts?.poseModel ??
              (activeVideoSrc
                ? captureHands
                  ? 'mediapipe_pose_33+hand_42'
                  : 'mediapipe_pose_landmarker_full'
                : 'mediapipe_pose_landmarker'),
            variable_frame_rate: true,
          },
          smoothing: sm,
          preservePeaks: pk,
          vlmContext,
        });
        setMotionData(res.motion_data);
        setStageStatuses((prev) => ({ ...prev, motion: 'ready' }));

        if (shouldChain) {
          await runRetargetStage(res.motion_data);
        }
        return res.motion_data;
      } catch (err) {
        setStageStatuses((prev) => ({ ...prev, motion: 'error' }));
        setErrorMsg(err instanceof Error ? err.message : '姿态归一化失败');
        return null;
      }
    },
    [
      rawFrames,
      sourceDuration,
      sourceFps,
      customTitle,
      activePreset.title,
      sourceAspectRatio,
      smoothing,
      preservePeaks,
      useVlmModulation,
      stageStatuses.vlm,
      vlmAnalysis,
      captureHands,
      autoChain,
      activeVideoSrc,
      runRetargetStage,
    ]
  );

  // Stage 2: VLM Dance Understanding (Optional / Independent, closes loop with Stage 3 when enabled)
  const runVlmStage = useCallback(
    async (opts?: {
      title?: string;
      duration?: number;
      keyframes?: Array<{ t: number; imageBase64?: string }>;
      summaryText?: string;
      framesForModulation?: RawPoseFrame[];
      aspectRatioForModulation?: number;
      fpsForModulation?: number;
    }): Promise<VlmDanceAnalysis | null> => {
      const kf = opts?.keyframes ?? lastKeyframesRef.current;
      const dur = opts?.duration ?? sourceDuration;
      const titleVal = opts?.title ?? (customTitle || activePreset.title);
      const framesRef = opts?.framesForModulation ?? rawFrames;
      const summary =
        opts?.summaryText ??
        (motionData
          ? `Sequence duration ${motionData.source.duration}s, ${motionData.frames.length} frames, ${
              motionData.frames.filter((f) => f.is_keyframe).length
            } detected keyframes.`
          : `Raw pose frames: ${framesRef.length} at ${opts?.fpsForModulation ?? sourceFps} fps.`);

      setStageStatuses((prev) => ({ ...prev, vlm: 'running' }));
      setErrorMsg(null);
      try {
        const res = await apiClient.analyzeDanceWithVlm({
          title: titleVal,
          duration: dur,
          keyframes: kf,
          motionSummary: summary,
        });
        setVlmAnalysis(res.analysis);
        setStageStatuses((prev) => ({ ...prev, vlm: 'ready' }));

        // Close the semantic loop: refine OneEuro filtering & beat-hit keyframes using newly arrived VLM phases/events
        if (useVlmModulation && framesRef.length > 0 && (autoChain || stageStatuses.motion === 'ready')) {
          await runMotionNormalizeStage({
            frames: framesRef,
            duration: dur,
            fps: opts?.fpsForModulation ?? sourceFps,
            title: titleVal,
            aspectRatio: opts?.aspectRatioForModulation ?? sourceAspectRatio,
            useVlmModVal: true,
            vlmAnalysisOverride: res.analysis,
            chainRetarget: autoChain,
          });
        }
        return res.analysis;
      } catch (err) {
        setStageStatuses((prev) => ({ ...prev, vlm: 'error' }));
        setErrorMsg(err instanceof Error ? `VLM 语义理解未完成：${err.message}` : 'VLM 分析失败');
        return null;
      }
    },
    [
      sourceDuration,
      customTitle,
      activePreset.title,
      motionData,
      rawFrames,
      sourceFps,
      sourceAspectRatio,
      useVlmModulation,
      autoChain,
      stageStatuses.motion,
      runMotionNormalizeStage,
    ]
  );

  const skipVlmStage = useCallback(() => {
    setStageStatuses((prev) => ({ ...prev, vlm: 'skipped' }));
    setVlmAnalysis({
      ...EMPTY_VLM_ANALYSIS,
      styleLabel: '已跳过 VLM 语义理解',
      summary: '当前管线已跳过 VLM 节点，直接使用骨骼姿态数据驱动角色引擎。',
    });
    if (autoChain && rawFrames.length > 0 && motionData?.source?.vlm_modulated) {
      runMotionNormalizeStage({
        useVlmModVal: false,
        vlmAnalysisOverride: null,
        chainRetarget: true,
      });
    }
  }, [autoChain, rawFrames.length, motionData?.source?.vlm_modulated, runMotionNormalizeStage]);

  // Initial boot run on first preset (applies default VLM closed-loop context right away)
  useEffect(() => {
    if (initTriggeredRef.current) return;
    initTriggeredRef.current = true;
    runMotionNormalizeStage({
      frames: SAMPLE_DANCE_CLIPS[0].rawFrames,
      duration: SAMPLE_DANCE_CLIPS[0].duration,
      fps: SAMPLE_DANCE_CLIPS[0].fps,
      title: SAMPLE_DANCE_CLIPS[0].title,
      aspectRatio: SAMPLE_DANCE_CLIPS[0].aspectRatio ?? 1.0,
      useVlmModVal: true,
      vlmAnalysisOverride: SAMPLE_DANCE_CLIPS[0].defaultVlmAnalysis,
      chainRetarget: true,
    });
  }, [runMotionNormalizeStage]);

  // Live-update Stage 3 & 4 when user drags smoothing/exaggeration or switches character (only if already ready & autoChain)
  useEffect(() => {
    if (!initTriggeredRef.current) return;
    if (autoChain && motionData && stageStatuses.retarget === 'ready') {
      runRetargetStage(motionData, activeCharacter, exaggeration);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCharacter, exaggeration]);

  const handleSmoothingChange = useCallback(
    (val: number) => {
      setSmoothing(val);
      if (autoChain && rawFrames.length > 0 && stageStatuses.motion === 'ready') {
        runMotionNormalizeStage({ smoothingVal: val, chainRetarget: true });
      }
    },
    [autoChain, rawFrames.length, stageStatuses.motion, runMotionNormalizeStage]
  );

  const handlePreservePeaksToggle = useCallback(() => {
    setPreservePeaks((prev) => {
      const next = !prev;
      if (autoChain && rawFrames.length > 0 && stageStatuses.motion === 'ready') {
        runMotionNormalizeStage({ preservePeaksVal: next, chainRetarget: true });
      }
      return next;
    });
  }, [autoChain, rawFrames.length, stageStatuses.motion, runMotionNormalizeStage]);

  const handleToggleVlmModulation = useCallback(() => {
    setUseVlmModulation((prev) => {
      const next = !prev;
      if (autoChain && rawFrames.length > 0 && stageStatuses.motion === 'ready') {
        runMotionNormalizeStage({
          useVlmModVal: next,
          chainRetarget: true,
        });
      }
      return next;
    });
  }, [autoChain, rawFrames.length, stageStatuses.motion, runMotionNormalizeStage]);

  // Clean slate helper: clears stale intermediate outputs and resets form tuning on new upload / new run
  const resetForFreshRun = useCallback((nextSourceType: PipelineSourceType) => {
    cancelActivePoseExtraction();
    setUploadedVideoUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return null;
    });
    uploadedFileRef.current = null;
    activeCacheKeyRef.current = null;
    persistedVideoUrlRef.current = null;
    lastKeyframesRef.current = [];
    setSourceType(nextSourceType);
    setRawFrames([]);
    setMotionData(null);
    setRetargeted(null);
    setVlmAnalysis(EMPTY_VLM_ANALYSIS);
    setSmoothing(0.35);
    setExaggeration(1.0);
    setPreservePeaks(true);
    setSpringFollow(true);
    setErrorMsg(null);
    setUploadProgress(null);
    setExtractionStage(null);
    setStageStatuses({ ...IDLE_STATUSES });
    setRunVersion((v) => v + 1);
  }, []);

  const startBlankWorkspace = useCallback(() => {
    resetForFreshRun('empty');
    setCustomTitle(null);
    setSourceDuration(6.0);
    setSourceFps(24);
    setSourceAspectRatio(1.0);
    setVideoViewMode('skeleton');
    setFocusedStage('video');
  }, [resetForFreshRun]);

  const selectPresetClip = useCallback(
    async (clipId: string) => {
      const clip = SAMPLE_DANCE_CLIPS.find((c) => c.id === clipId);
      if (!clip) return;

      // Avoid cancelling and restarting an extraction that is already running for this exact clip
      if (clip.videoUrl) {
        const incomingKey = `preset_${clip.id}_${captureHands ? 'hands' : 'body'}`;
        if (stageStatuses.pose === 'running' && activeCacheKeyRef.current === incomingKey) {
          return;
        }
      }

      resetForFreshRun('preset');
      setCustomTitle(null);
      setSelectedClipId(clip.id);
      setSourceDuration(clip.duration);
      setSourceFps(clip.fps);
      setSourceAspectRatio(clip.aspectRatio ?? 1.0);
      setVlmAnalysis(clip.defaultVlmAnalysis);

      if (clip.videoUrl) {
        setVideoViewMode('video');
        persistedVideoUrlRef.current = clip.videoUrl;
        const cacheKey = `preset_${clip.id}_${captureHands ? 'hands' : 'body'}`;
        activeCacheKeyRef.current = cacheKey;

        // 1. Check in-memory cache -> persistent IndexedDB -> backend pose_cache.json
        let cached: ExtractedVideoResult | undefined = presetVideoCacheRef.current[cacheKey];
        if (!cached) {
          const local = await getLocalPoseCache(cacheKey);
          if (local) {
            cached = {
              duration: local.duration,
              fps: local.fps,
              aspectRatio: local.aspectRatio,
              captureHands: local.captureHands,
              rawFrames: local.rawFrames,
              keyframeImages: local.keyframeImages || [],
            };
            presetVideoCacheRef.current[cacheKey] = cached;
            setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
          }
        }
        if (!cached) {
          try {
            const remote = await apiClient.getPoseCache(cacheKey);
            if (remote.found && remote.entry && remote.entry.raw_frames.length > 0) {
              cached = {
                duration: remote.entry.duration,
                fps: remote.entry.fps,
                aspectRatio: remote.entry.aspect_ratio,
                captureHands: remote.entry.capture_hands,
                rawFrames: remote.entry.raw_frames,
                keyframeImages: remote.entry.keyframe_images || [],
              };
              presetVideoCacheRef.current[cacheKey] = cached;
              saveLocalPoseCache(cacheKey, cached, clip.videoUrl).catch(() => {});
              setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
            }
          } catch {
            // Fall through to live MediaPipe extraction
          }
        }

        if (cached) {
          lastKeyframesRef.current = cached.keyframeImages;
          setRawFrames(cached.rawFrames);
          setSourceDuration(cached.duration);
          setSourceFps(cached.fps);
          setSourceAspectRatio(cached.aspectRatio);
          setStageStatuses({
            video: 'ready',
            pose: 'ready',
            vlm: 'ready',
            motion: 'idle',
            retarget: 'idle',
            export: 'idle',
          });
          setVideoViewMode('overlay');
          if (autoChain) {
            await runMotionNormalizeStage({
              frames: cached.rawFrames,
              duration: cached.duration,
              fps: cached.fps,
              title: clip.title,
              aspectRatio: cached.aspectRatio,
              poseModel: captureHands ? 'mediapipe_pose_33+hand_42' : 'mediapipe_pose_landmarker_full',
              smoothingVal: 0.35,
              preservePeaksVal: true,
              vlmAnalysisOverride: clip.defaultVlmAnalysis,
              chainRetarget: true,
            });
          }
          return;
        }

        if (!autoChain) {
          setStageStatuses({
            video: 'ready',
            pose: 'idle',
            vlm: 'ready',
            motion: 'idle',
            retarget: 'idle',
            export: 'idle',
          });
          setFocusedStage('video');
          return;
        }

        setFocusedStage('pose');
        setStageStatuses((prev) => ({ ...prev, video: 'ready', pose: 'running', vlm: 'ready' }));
        setExtractionStage('准备视频与姿态模型…');
        setUploadProgress(2);
        try {
          const extracted = await extractMotionFromVideoSource(
            clip.videoUrl,
            (pct) => {
              setUploadProgress(pct);
            },
            {
              captureHands,
              onStage: (label) => setExtractionStage(label),
            }
          );
          presetVideoCacheRef.current[cacheKey] = extracted;
          lastKeyframesRef.current = extracted.keyframeImages;
          setRawFrames(extracted.rawFrames);
          setSourceDuration(extracted.duration);
          setSourceFps(extracted.fps);
          setSourceAspectRatio(extracted.aspectRatio);
          setUploadProgress(null);
          setExtractionStage(null);
          setStageStatuses((prev) => ({ ...prev, pose: 'ready' }));
          setVideoViewMode('overlay');

          // Persist to BOTH browser IndexedDB (survives reloads & restarts) and backend cache
          saveLocalPoseCache(cacheKey, extracted, clip.videoUrl).catch(() => {});
          setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
          apiClient
            .savePoseCache(cacheKey, {
              duration: extracted.duration,
              fps: extracted.fps,
              aspect_ratio: extracted.aspectRatio,
              capture_hands: captureHands,
              video_url: clip.videoUrl,
              raw_frames: extracted.rawFrames,
              keyframe_images: extracted.keyframeImages,
            })
            .catch(() => {});

          const mData = await runMotionNormalizeStage({
            frames: extracted.rawFrames,
            duration: extracted.duration,
            fps: extracted.fps,
            title: clip.title,
            aspectRatio: extracted.aspectRatio,
            poseModel: captureHands ? 'mediapipe_pose_33+hand_42' : 'mediapipe_pose_landmarker_full',
            smoothingVal: 0.35,
            preservePeaksVal: true,
            vlmAnalysisOverride: clip.defaultVlmAnalysis,
            chainRetarget: true,
          });
          if (mData) {
            await persistRunRecord({
              title: clip.title,
              srcType: 'preset',
              charSpec: activeCharacter,
              danceId: clip.id,
              dur: extracted.duration,
              aspect: extracted.aspectRatio,
              mData,
              vlm: clip.defaultVlmAnalysis,
              settings: {
                smoothing: 0.35,
                exaggeration: 1.0,
                preservePeaks: true,
                springFollow: true,
              },
              videoUrl: clip.videoUrl,
              poseCacheKey: cacheKey,
            });
          }
        } catch (err) {
          if (isExtractionCancelledError(err)) return;
          setUploadProgress(null);
          setExtractionStage(null);
          setStageStatuses((prev) => ({ ...prev, pose: 'error' }));
          setErrorMsg(err instanceof Error ? err.message : '预设实测视频姿态提取失败');
        }
      } else {
        setVideoViewMode('skeleton');
        setRawFrames(clip.rawFrames);
        setStageStatuses({
          video: 'ready',
          pose: 'ready',
          vlm: 'ready',
          motion: 'idle',
          retarget: 'idle',
          export: 'idle',
        });
        if (autoChain) {
          await runMotionNormalizeStage({
            frames: clip.rawFrames,
            duration: clip.duration,
            fps: clip.fps,
            title: clip.title,
            aspectRatio: clip.aspectRatio ?? 1.0,
            poseModel: 'mediapipe_pose_landmarker',
            smoothingVal: 0.35,
            preservePeaksVal: true,
            vlmAnalysisOverride: clip.defaultVlmAnalysis,
            chainRetarget: true,
          });
        }
      }
    },
    [resetForFreshRun, captureHands, autoChain, stageStatuses.pose, runMotionNormalizeStage, persistRunRecord, activeCharacter]
  );

  // Stage 2: Extract (or re-extract) raw MediaPipe landmarks from the currently loaded Stage 1 video
  const runPoseExtractionStage = useCallback(
    async (overrideCaptureHands?: boolean) => {
      const useHands = overrideCaptureHands ?? captureHands;
      const file = uploadedFileRef.current;
      const presetVideoUrl = sourceType === 'preset' ? activePreset.videoUrl : undefined;
      if (!file && !presetVideoUrl) return null;

      setStageStatuses((prev) => ({ ...prev, video: 'ready', pose: 'running' }));
      setExtractionStage('准备视频与姿态模型…');
      setUploadProgress(2);
      setErrorMsg(null);
      try {
        const extracted = file
          ? await extractMotionFromVideoFile(file, (pct) => setUploadProgress(pct), {
              captureHands: useHands,
              onStage: (label) => setExtractionStage(label),
            })
          : await extractMotionFromVideoSource(presetVideoUrl!, (pct) => setUploadProgress(pct), {
              captureHands: useHands,
              onStage: (label) => setExtractionStage(label),
            });

        const cacheKey = file
          ? `file_${file.name.replace(/[^\w.-]/g, '_')}_${file.size}_${file.lastModified}_${useHands ? 'hands' : 'body'}`
          : `preset_${activePreset.id}_${useHands ? 'hands' : 'body'}`;
        activeCacheKeyRef.current = cacheKey;
        presetVideoCacheRef.current[cacheKey] = extracted;

        saveLocalPoseCache(cacheKey, extracted, persistedVideoUrlRef.current ?? presetVideoUrl ?? null).catch(() => {});
        setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
        apiClient
          .savePoseCache(cacheKey, {
            duration: extracted.duration,
            fps: extracted.fps,
            aspect_ratio: extracted.aspectRatio,
            capture_hands: useHands,
            video_url: persistedVideoUrlRef.current ?? presetVideoUrl ?? null,
            raw_frames: extracted.rawFrames,
            keyframe_images: extracted.keyframeImages,
          })
          .catch(() => {});

        lastKeyframesRef.current = extracted.keyframeImages;
        setRawFrames(extracted.rawFrames);
        setSourceDuration(extracted.duration);
        setSourceFps(extracted.fps);
        setSourceAspectRatio(extracted.aspectRatio);
        setUploadProgress(null);
        setExtractionStage(null);
        setStageStatuses((prev) => ({ ...prev, pose: 'ready' }));
        setVideoViewMode('overlay');

        if (autoChain) {
          await runMotionNormalizeStage({
            frames: extracted.rawFrames,
            duration: extracted.duration,
            fps: extracted.fps,
            title: customTitle || activePreset.title,
            aspectRatio: extracted.aspectRatio,
            poseModel: useHands ? 'mediapipe_pose_33+hand_42' : 'mediapipe_pose_landmarker_full',
            chainRetarget: true,
          });
        }
        return extracted;
      } catch (err) {
        if (isExtractionCancelledError(err)) return null;
        setUploadProgress(null);
        setExtractionStage(null);
        setStageStatuses((prev) => ({ ...prev, pose: 'error' }));
        setErrorMsg(err instanceof Error ? err.message : '视频骨骼提取失败');
        return null;
      }
    },
    [captureHands, sourceType, activePreset.id, activePreset.videoUrl, activePreset.title, customTitle, autoChain, runMotionNormalizeStage]
  );

  // Stage 1 Entry: Upload new video -> stores permanent video + mounts raw video immediately + hits pose cache if already parsed
  const uploadDanceVideo = useCallback(
    async (file: File) => {
      resetForFreshRun('uploaded_video');
      uploadedFileRef.current = file;
      const localUrl = URL.createObjectURL(file);
      setUploadedVideoUrl(localUrl);
      const cleanTitle = file.name.replace(/\.[^.]+$/, '');
      setCustomTitle(cleanTitle);
      setVideoViewMode('video');

      const cacheKey = `file_${file.name.replace(/[^\w.-]/g, '_')}_${file.size}_${file.lastModified}_${captureHands ? 'hands' : 'body'}`;
      activeCacheKeyRef.current = cacheKey;

      // Upload binary video in parallel so History records keep playable original video across sessions
      const uploadPromise = apiClient
        .uploadVideoFile(file)
        .then((res) => {
          persistedVideoUrlRef.current = res.video_url;
          return res.video_url;
        })
        .catch(() => null);

      const meta = await probeVideoMetadata(localUrl);
      setSourceDuration(meta.duration);
      setSourceAspectRatio(meta.aspectRatio);

      if (!autoChain) {
        setFocusedStage('video');
        setStageStatuses({
          video: 'ready',
          pose: 'idle',
          vlm: 'idle',
          motion: 'idle',
          retarget: 'idle',
          export: 'idle',
        });
        await uploadPromise;
        return;
      }

      // Check local IndexedDB cache first, then backend pose cache so re-uploading skips extraction
      const localCached = await getLocalPoseCache(cacheKey);
      if (localCached) {
        lastKeyframesRef.current = localCached.keyframeImages || [];
        setRawFrames(localCached.rawFrames);
        setSourceDuration(localCached.duration);
        setSourceFps(localCached.fps);
        setSourceAspectRatio(localCached.aspectRatio);
        setStageStatuses((prev) => ({ ...prev, video: 'ready', pose: 'ready' }));
        setVideoViewMode('overlay');
        setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
        const [storedUrl, mData, vlmRes] = await Promise.all([
          uploadPromise,
          runMotionNormalizeStage({
            frames: localCached.rawFrames,
            duration: localCached.duration,
            fps: localCached.fps,
            title: cleanTitle,
            aspectRatio: localCached.aspectRatio,
            poseModel: captureHands ? 'mediapipe_pose_33+hand_42' : 'mediapipe_pose_landmarker_full',
            smoothingVal: 0.35,
            preservePeaksVal: true,
            vlmAnalysisOverride: null,
            chainRetarget: true,
          }),
          runVlmStage({
            title: cleanTitle,
            duration: localCached.duration,
            keyframes: localCached.keyframeImages || [],
            framesForModulation: localCached.rawFrames,
            aspectRatioForModulation: localCached.aspectRatio,
            fpsForModulation: localCached.fps,
            summaryText: `Restored ${localCached.rawFrames.length} locally cached MediaPipe pose frames at ${localCached.fps} fps.`,
          }),
        ]);
        if (mData) {
          await persistRunRecord({
            title: cleanTitle,
            srcType: 'uploaded_video',
            charSpec: activeCharacter,
            danceId: 'uploaded',
            dur: localCached.duration,
            aspect: localCached.aspectRatio,
            mData,
            vlm: vlmRes ?? EMPTY_VLM_ANALYSIS,
            settings: { smoothing: 0.35, exaggeration: 1.0, preservePeaks: true, springFollow: true },
            videoUrl: storedUrl ?? localCached.videoUrl ?? null,
            poseCacheKey: cacheKey,
          });
        }
        return;
      }

      try {
        const remote = await apiClient.getPoseCache(cacheKey);
        if (remote.found && remote.entry && remote.entry.raw_frames.length > 0) {
          const cached = remote.entry;
          saveLocalPoseCache(
            cacheKey,
            {
              duration: cached.duration,
              fps: cached.fps,
              aspectRatio: cached.aspect_ratio,
              captureHands: cached.capture_hands,
              rawFrames: cached.raw_frames,
              keyframeImages: cached.keyframe_images || [],
            },
            cached.video_url ?? null
          ).catch(() => {});
          setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
          lastKeyframesRef.current = cached.keyframe_images || [];
          setRawFrames(cached.raw_frames);
          setSourceDuration(cached.duration);
          setSourceFps(cached.fps);
          setSourceAspectRatio(cached.aspect_ratio);
          setStageStatuses((prev) => ({ ...prev, video: 'ready', pose: 'ready' }));
          setVideoViewMode('overlay');
          const [storedUrl, mData, vlmRes] = await Promise.all([
            uploadPromise,
            runMotionNormalizeStage({
              frames: cached.raw_frames,
              duration: cached.duration,
              fps: cached.fps,
              title: cleanTitle,
              aspectRatio: cached.aspect_ratio,
              poseModel: captureHands ? 'mediapipe_pose_33+hand_42' : 'mediapipe_pose_landmarker_full',
              smoothingVal: 0.35,
              preservePeaksVal: true,
              vlmAnalysisOverride: null,
              chainRetarget: true,
            }),
            runVlmStage({
              title: cleanTitle,
              duration: cached.duration,
              keyframes: cached.keyframe_images || [],
              framesForModulation: cached.raw_frames,
              aspectRatioForModulation: cached.aspect_ratio,
              fpsForModulation: cached.fps,
              summaryText: `Restored ${cached.raw_frames.length} cached MediaPipe pose frames at ${cached.fps} fps.`,
            }),
          ]);
          if (mData) {
            await persistRunRecord({
              title: cleanTitle,
              srcType: 'uploaded_video',
              charSpec: activeCharacter,
              danceId: 'uploaded',
              dur: cached.duration,
              aspect: cached.aspect_ratio,
              mData,
              vlm: vlmRes ?? EMPTY_VLM_ANALYSIS,
              settings: { smoothing: 0.35, exaggeration: 1.0, preservePeaks: true, springFollow: true },
              videoUrl: storedUrl ?? cached.video_url ?? null,
              poseCacheKey: cacheKey,
            });
          }
          return;
        }
      } catch {
        // Proceed to fresh extraction
      }

      setFocusedStage('pose');
      setStageStatuses({
        video: 'ready',
        pose: 'running',
        vlm: 'idle',
        motion: 'idle',
        retarget: 'idle',
        export: 'idle',
      });
      setExtractionStage('准备视频与姿态模型…');
      setUploadProgress(2);

      try {
        const extracted = await extractMotionFromVideoFile(
          file,
          (pct) => {
            setUploadProgress(pct);
          },
          {
            captureHands,
            onStage: (label) => setExtractionStage(label),
          }
        );
        const storedUrl = await uploadPromise;
        lastKeyframesRef.current = extracted.keyframeImages;
        setRawFrames(extracted.rawFrames);
        setSourceDuration(extracted.duration);
        setSourceFps(extracted.fps);
        setSourceAspectRatio(extracted.aspectRatio);
        setUploadProgress(null);
        setExtractionStage(null);
        setStageStatuses((prev) => ({ ...prev, pose: 'ready' }));
        setVideoViewMode('overlay');

        saveLocalPoseCache(cacheKey, extracted, storedUrl).catch(() => {});
        setCachedPoseKeys((prev) => (prev.includes(cacheKey) ? prev : [...prev, cacheKey]));
        apiClient
          .savePoseCache(cacheKey, {
            duration: extracted.duration,
            fps: extracted.fps,
            aspect_ratio: extracted.aspectRatio,
            capture_hands: captureHands,
            video_url: storedUrl,
            raw_frames: extracted.rawFrames,
            keyframe_images: extracted.keyframeImages,
          })
          .catch(() => {});

        const [mData, vlmRes] = await Promise.all([
          runMotionNormalizeStage({
            frames: extracted.rawFrames,
            duration: extracted.duration,
            fps: extracted.fps,
            title: cleanTitle,
            aspectRatio: extracted.aspectRatio,
            poseModel: captureHands ? 'mediapipe_pose_33+hand_42' : 'mediapipe_pose_landmarker_full',
            smoothingVal: 0.35,
            preservePeaksVal: true,
            vlmAnalysisOverride: null,
            chainRetarget: true,
          }),
          runVlmStage({
            title: cleanTitle,
            duration: extracted.duration,
            keyframes: extracted.keyframeImages,
            framesForModulation: extracted.rawFrames,
            aspectRatioForModulation: extracted.aspectRatio,
            fpsForModulation: extracted.fps,
            summaryText: `Extracted ${extracted.rawFrames.length} timestamped MediaPipe pose frames (${captureHands ? '33 body + 42 hand' : '33 body+foot'}) at ${extracted.fps} fps.`,
          }),
        ]);

        if (mData) {
          await persistRunRecord({
            title: cleanTitle,
            srcType: 'uploaded_video',
            charSpec: activeCharacter,
            danceId: 'uploaded',
            dur: extracted.duration,
            aspect: extracted.aspectRatio,
            mData,
            vlm: vlmRes ?? EMPTY_VLM_ANALYSIS,
            settings: {
              smoothing: 0.35,
              exaggeration: 1.0,
              preservePeaks: true,
              springFollow: true,
            },
            videoUrl: storedUrl,
            poseCacheKey: cacheKey,
          });
        }
      } catch (err) {
        if (isExtractionCancelledError(err)) return;
        setUploadProgress(null);
        setStageStatuses((prev) => ({ ...prev, pose: 'error' }));
        setErrorMsg(err instanceof Error ? err.message : '视频姿态提取失败');
      }
    },
    [
      resetForFreshRun,
      captureHands,
      autoChain,
      runMotionNormalizeStage,
      runVlmStage,
      persistRunRecord,
      activeCharacter,
    ]
  );

  // Load an existing MotionData asset (from Motion Asset Library or local JSON) into Studio without touching Pose/VLM stages
  const loadMotionAssetIntoStudio = useCallback(
    async (
      mData: MotionData,
      options?: {
        title?: string;
        vlm?: VlmDanceAnalysis | null;
        characterId?: string;
        sourceType?: PipelineSourceType;
      }
    ) => {
      resetForFreshRun(options?.sourceType ?? 'imported_json');
      const title = options?.title || mData.source?.title || '标准动作资产';
      const duration = mData.source?.duration || mData.frames[mData.frames.length - 1]?.t || 5;
      const fps = mData.source?.fps || 30;
      const targetRig =
        (options?.characterId
          ? availableCharacters.find((c) => c.id === options.characterId)
          : undefined) ?? activeCharacter;

      if (options?.characterId) {
        setSelectedCharacterId(targetRig.id);
      }

      setCustomTitle(title);
      setSourceDuration(duration);
      setSourceFps(fps);
      setSourceAspectRatio(mData.source?.aspect_ratio ?? 1.0);
      setMotionData(mData);

      const hasVlm = Boolean(options?.vlm && (options.vlm.phases.length > 0 || options.vlm.events.length > 0));
      const vlmToUse: VlmDanceAnalysis =
        options?.vlm && hasVlm
          ? options.vlm
          : {
              styleLabel: `Motion Data 直驱 · ${title}`,
              tempoEstimateBpm: 120,
              summary: `直接加载标准 Motion Data v${mData.version || '1.0'}（共 ${mData.frames.length} 帧），已跳过视频与 VLM 环节直接驱动角色引擎。`,
              phases: [
                {
                  name: '动作资产全段',
                  start: 0,
                  end: duration,
                  intensity: 'medium',
                  note: '由动作资产库载入；如需节奏语义增强，可在节点 ② 单独运行 VLM。',
                },
              ],
              events: [],
              occlusionNotes: ['当前入口为标准 Motion Data 资产（环节 ③），上游环节 ①② 已旁路。'],
              retargetingAdvice: '可直接切换任意角色模板或导出矢量动画视频。',
            };

      setVlmAnalysis(vlmToUse);
      setStageStatuses({
        video: 'skipped',
        pose: 'skipped',
        vlm: hasVlm ? 'ready' : 'skipped',
        motion: 'ready',
        retarget: 'idle',
        export: 'idle',
      });
      setFocusedStage('retarget');

      await runRetargetStage(mData, targetRig, 1.0);
      return vlmToUse;
    },
    [availableCharacters, activeCharacter, resetForFreshRun, runRetargetStage]
  );

  // Save a standalone Motion Data JSON asset to backend history library
  const saveMotionAsset = useCallback(
    async (mData: MotionData, title: string, vlm?: VlmDanceAnalysis | null) => {
      const duration = mData.source?.duration || mData.frames[mData.frames.length - 1]?.t || 5;
      const res = await apiClient.saveProject({
        name: title,
        character_id: activeCharacter.id,
        dance_id: 'imported_json',
        source_type: 'imported_json',
        aspect_ratio: mData.source?.aspect_ratio ?? 1.0,
        source_duration: duration,
        frame_count: mData.frames.length,
        settings: {
          smoothing: 0.35,
          exaggeration: 1.0,
          preservePeaks: true,
          springFollow: true,
        },
        motion_data: mData,
        vlm_analysis: vlm ?? null,
      });
      setSavedProjects((prev) => [res.project, ...prev.filter((p) => p.id !== res.project.id)]);
      return res.project;
    },
    [activeCharacter.id]
  );

  // Direct Motion JSON import: explicitly bypasses Stage 1 (Video) & Stage 2 (VLM) -> drives Character Engine directly!
  const importMotionJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as MotionData;
        if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length === 0) {
          throw new Error('无效的 Motion Data JSON：缺少 frames 数组');
        }
        const title = parsed.source?.title || file.name.replace(/\.json$/i, '');
        const vlmUsed = await loadMotionAssetIntoStudio(parsed, {
          title,
          sourceType: 'imported_json',
        });
        await saveMotionAsset(parsed, `${title} → ${activeCharacter.name}`, vlmUsed);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '导入 Motion Data JSON 失败');
      }
    },
    [loadMotionAssetIntoStudio, saveMotionAsset, activeCharacter.name]
  );

  const saveCurrentProject = useCallback(async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const titleVal = customTitle || activePreset.title;
      const res = await apiClient.saveProject({
        name: `${titleVal} → ${activeCharacter.name}`,
        character_id: activeCharacter.id,
        dance_id: uploadedVideoUrl ? 'uploaded' : sourceType === 'imported_json' ? 'imported_json' : activePreset.id,
        source_type: sourceType,
        video_url: persistedVideoUrlRef.current ?? activeVideoSrc ?? null,
        pose_cache_key: activeCacheKeyRef.current ?? null,
        aspect_ratio: sourceAspectRatio,
        source_duration: sourceDuration,
        frame_count: motionData?.frames.length ?? rawFrames.length,
        settings: { smoothing, exaggeration, preservePeaks, springFollow },
        motion_data: motionData,
        vlm_analysis: vlmAnalysis,
      });
      setSavedProjects((prev) => [res.project, ...prev.filter((p) => p.id !== res.project.id)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存历史记录失败');
    } finally {
      setIsSaving(false);
    }
  }, [
    customTitle,
    activePreset,
    activeCharacter,
    uploadedVideoUrl,
    activeVideoSrc,
    sourceType,
    sourceAspectRatio,
    sourceDuration,
    motionData,
    rawFrames.length,
    smoothing,
    exaggeration,
    preservePeaks,
    springFollow,
    vlmAnalysis,
  ]);

  const loadProject = useCallback(
    async (proj: StudioProjectRecord) => {
      resetForFreshRun(proj.source_type || 'imported_json');
      const targetRig =
        availableCharacters.find((c) => c.id === proj.character_id) ?? CHARACTER_RIGS[0];
      setSelectedCharacterId(targetRig.id);
      if (proj.dance_id && proj.dance_id !== 'uploaded' && proj.dance_id !== 'imported_json') {
        setSelectedClipId(proj.dance_id);
      }
      const sm = proj.settings?.smoothing ?? 0.35;
      const ex = proj.settings?.exaggeration ?? 1.0;
      const pk = proj.settings?.preservePeaks ?? true;
      const sp = proj.settings?.springFollow ?? true;
      setSmoothing(sm);
      setExaggeration(ex);
      setPreservePeaks(pk);
      setSpringFollow(sp);
      setCustomTitle(proj.name);

      let restoredVideo = false;
      if (proj.video_url) {
        persistedVideoUrlRef.current = proj.video_url;
        if (proj.source_type === 'uploaded_video') {
          setUploadedVideoUrl(proj.video_url);
        }
        setVideoViewMode('overlay');
        restoredVideo = true;
      }

      let restoredPose = false;
      if (proj.pose_cache_key) {
        activeCacheKeyRef.current = proj.pose_cache_key;
        try {
          const remote = await apiClient.getPoseCache(proj.pose_cache_key);
          if (remote.found && remote.entry && remote.entry.raw_frames.length > 0) {
            setRawFrames(remote.entry.raw_frames);
            lastKeyframesRef.current = remote.entry.keyframe_images || [];
            restoredPose = true;
          }
        } catch {
          // Non-blocking pose cache restore
        }
      }

      if (proj.motion_data) {
        const dur = proj.motion_data.source?.duration || proj.source_duration || 6;
        const fpsVal = proj.motion_data.source?.fps || 24;
        setSourceDuration(dur);
        setSourceFps(fpsVal);
        setSourceAspectRatio(proj.aspect_ratio || 1.0);
        setMotionData(proj.motion_data);
        setStageStatuses({
          video: restoredVideo ? 'ready' : 'skipped',
          pose: restoredPose ? 'ready' : 'skipped',
          vlm: proj.vlm_analysis && proj.vlm_analysis.phases.length > 0 ? 'ready' : 'skipped',
          motion: 'ready',
          retarget: 'idle',
          export: 'idle',
        });
        setFocusedStage(restoredVideo ? 'video' : 'retarget');
        await runRetargetStage(proj.motion_data, targetRig, ex);
      }

      if (proj.vlm_analysis) {
        setVlmAnalysis(proj.vlm_analysis);
      }
    },
    [availableCharacters, resetForFreshRun, runRetargetStage]
  );

  const removeProject = useCallback(async (id: string) => {
    await apiClient.deleteProject(id);
    setSavedProjects((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const saveCustomCharacter = useCallback(async (rig: CharacterRigSpec): Promise<CharacterRigSpec> => {
    const res = await apiClient.saveCharacter(rig);
    const saved = res.character;
    setCustomCharacters((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
    setSelectedCharacterId(saved.id);
    return saved;
  }, []);

  const deleteCustomCharacter = useCallback(
    async (id: string) => {
      await apiClient.deleteCharacter(id);
      setCustomCharacters((prev) => prev.filter((c) => c.id !== id));
      if (selectedCharacterId === id) {
        setSelectedCharacterId(CHARACTER_RIGS[0].id);
      }
    },
    [selectedCharacterId]
  );

  const activeFrames = useMemo(
    () => retargeted?.frames ?? motionData?.frames ?? EMPTY_FRAMES,
    [retargeted?.frames, motionData?.frames]
  );

  const qualityReport: MotionQualityReport = useMemo(() => {
    if (retargeted?.quality_report) return retargeted.quality_report;
    if (!motionData || motionData.frames.length === 0) {
      return {
        pose_fidelity: 0,
        temporal_smoothness: 0,
        joint_limit_clamps: 0,
        mean_confidence: 0,
        keyframe_ratio: 0,
      };
    }
    let confSum = 0;
    let confCount = 0;
    let keyCount = 0;
    for (const f of motionData.frames) {
      if (f.is_keyframe) keyCount += 1;
      for (const v of Object.values(f.confidence)) {
        if (typeof v === 'number') {
          confSum += v;
          confCount += 1;
        }
      }
    }
    return {
      pose_fidelity: 0,
      temporal_smoothness: 0,
      joint_limit_clamps: 0,
      mean_confidence: confCount > 0 ? Math.round((confSum / confCount) * 1000) / 10 : 0,
      keyframe_ratio: Math.round((keyCount / motionData.frames.length) * 1000) / 10,
    };
  }, [retargeted?.quality_report, motionData]);

  return {
    selectedClipId,
    selectedCharacterId,
    setSelectedCharacterId,
    availableCharacters,
    customCharacters,
    activeCharacter,
    activePreset,
    sourceType,
    uploadedVideoUrl,
    activeVideoSrc,
    sourceAspectRatio,
    customTitle,
    rawFrames,
    sourceDuration,
    sourceFps,
    focusedStage,
    setFocusedStage,
    autoChain,
    setAutoChain,
    stageStatuses,
    runVersion,
    smoothing,
    setSmoothing: handleSmoothingChange,
    exaggeration,
    setExaggeration,
    preservePeaks,
    setPreservePeaks: handlePreservePeaksToggle,
    springFollow,
    setSpringFollow,
    captureHands,
    setCaptureHands,
    useVlmModulation,
    setUseVlmModulation: handleToggleVlmModulation,
    videoViewMode,
    setVideoViewMode,
    stageBg,
    setStageBg,
    motionData,
    retargeted,
    activeFrames,
    vlmAnalysis,
    vlmStatus,
    qualityReport,
    backendHealth,
    savedProjects,
    isProcessingPose,
    uploadProgress,
    extractionStage,
    cachedPoseKeys,
    isAnalyzingVlm,
    isSaving,
    errorMsg,
    setErrorMsg,
    startBlankWorkspace,
    selectPresetClip,
    uploadDanceVideo,
    runPoseExtractionStage,
    importMotionJson,
    loadMotionAssetIntoStudio,
    saveMotionAsset,
    runMotionNormalizeStage,
    runVlmStage,
    skipVlmStage,
    runRetargetStage,
    runVlmReanalysis: () => runVlmStage(),
    saveCurrentProject,
    loadProject,
    removeProject,
    saveCustomCharacter,
    deleteCustomCharacter,
  };
}
