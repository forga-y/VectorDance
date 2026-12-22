import { FilesetResolver, HandLandmarker, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { HandGesture, RawPoseFrame } from '../types/motion';

export interface ExtractedVideoResult {
  duration: number;
  fps: number;
  aspectRatio: number;
  captureHands: boolean;
  rawFrames: RawPoseFrame[];
  keyframeImages: Array<{ t: number; imageBase64: string }>;
}

const MEDIAPIPE_WASM_ROOT = '/mediapipe/wasm';
const MEDIAPIPE_POSE_MODEL = '/mediapipe/pose_landmarker_full.task';
const MEDIAPIPE_HAND_MODEL = '/mediapipe/hand_landmarker.task';

// MediaPipe Pose 33-landmark indices: body + ankles + heels (29/30) + toes (31/32) + coarse hand anchors (17..22)
const LANDMARK_MAP: Array<[string, number]> = [
  ['nose', 0],
  ['left_shoulder', 11],
  ['right_shoulder', 12],
  ['left_elbow', 13],
  ['right_elbow', 14],
  ['left_wrist', 15],
  ['right_wrist', 16],
  ['left_pinky', 17],
  ['right_pinky', 18],
  ['left_index', 19],
  ['right_index', 20],
  ['left_thumb', 21],
  ['right_thumb', 22],
  ['left_hip', 23],
  ['right_hip', 24],
  ['left_knee', 25],
  ['right_knee', 26],
  ['left_ankle', 27],
  ['right_ankle', 28],
  ['left_heel', 29],
  ['right_heel', 30],
  ['left_foot_index', 31],
  ['right_foot_index', 32],
];

export class ExtractionCancelledError extends Error {
  constructor() {
    super('Pose extraction cancelled by newer request');
    this.name = 'ExtractionCancelledError';
  }
}

export function isExtractionCancelledError(err: unknown): boolean {
  return err instanceof ExtractionCancelledError || (err instanceof Error && err.name === 'ExtractionCancelledError');
}

let poseLandmarkerPromise: Promise<PoseLandmarker> | null = null;
let handLandmarkerPromise: Promise<HandLandmarker> | null = null;
let lastPoseTimestampMs = 0;
let lastHandTimestampMs = 0;
let activeExtractionId = 0;

export function cancelActivePoseExtraction(): void {
  activeExtractionId += 1;
}

function nextPoseTimestampMs(stepMs: number): number {
  const nowMs = Math.floor(performance.now());
  lastPoseTimestampMs = Math.max(lastPoseTimestampMs + Math.max(1, stepMs), nowMs);
  return lastPoseTimestampMs;
}

function nextHandTimestampMs(stepMs: number): number {
  const nowMs = Math.floor(performance.now());
  lastHandTimestampMs = Math.max(lastHandTimestampMs + Math.max(1, stepMs), nowMs);
  return lastHandTimestampMs;
}

function resetPoseLandmarker(instance?: PoseLandmarker): void {
  try {
    instance?.close();
  } catch {
    // Ignore close errors on already-failed graphs
  }
  poseLandmarkerPromise = null;
}

function resetHandLandmarker(instance?: HandLandmarker): void {
  try {
    instance?.close();
  } catch {
    // Ignore close errors on already-failed graphs
  }
  handLandmarkerPromise = null;
}

async function getPoseLandmarker(): Promise<PoseLandmarker> {
  if (!poseLandmarkerPromise) {
    poseLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      try {
        return await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MEDIAPIPE_POSE_MODEL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.4,
          minPosePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });
      } catch {
        return await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MEDIAPIPE_POSE_MODEL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.4,
          minPosePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });
      }
    })().catch((err) => {
      poseLandmarkerPromise = null;
      throw err;
    });
  }
  return poseLandmarkerPromise;
}

async function getHandLandmarker(): Promise<HandLandmarker> {
  if (!handLandmarkerPromise) {
    handLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      try {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MEDIAPIPE_HAND_MODEL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.38,
          minHandPresenceConfidence: 0.38,
          minTrackingConfidence: 0.38,
        });
      } catch {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MEDIAPIPE_HAND_MODEL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.38,
          minHandPresenceConfidence: 0.38,
          minTrackingConfidence: 0.38,
        });
      }
    })().catch((err) => {
      handLandmarkerPromise = null;
      throw err;
    });
  }
  return handLandmarkerPromise;
}

function classifyHandGesture(lm: NormalizedLandmark[], aspectRatio: number): HandGesture {
  if (!lm || lm.length < 21) return 'relaxed';
  const dist = (a: NormalizedLandmark, b: NormalizedLandmark) =>
    Math.hypot((a.x - b.x) * aspectRatio, a.y - b.y);

  const wrist = lm[0];
  const palmScale = Math.max(1e-4, dist(wrist, lm[9]));

  const isExtended = (mcpIdx: number, tipIdx: number) =>
    dist(wrist, lm[tipIdx]) / Math.max(1e-4, dist(wrist, lm[mcpIdx])) > 1.52;

  const idxExt = isExtended(5, 8);
  const midExt = isExtended(9, 12);
  const ringExt = isExtended(13, 16);
  const pinkyExt = isExtended(17, 20);
  const extCount = [idxExt, midExt, ringExt, pinkyExt].filter(Boolean).length;

  const thumbIndexPinch = dist(lm[4], lm[8]) / palmScale < 0.42;
  const thumbMidPinch = dist(lm[4], lm[12]) / palmScale < 0.45;

  if ((thumbIndexPinch && (midExt || ringExt)) || (thumbMidPinch && (idxExt || pinkyExt))) {
    return 'orchid';
  }
  if (idxExt && !midExt && !ringExt && !pinkyExt) {
    return 'point';
  }
  if (extCount >= 3) {
    return 'open';
  }
  if (extCount === 0) {
    return 'fist';
  }
  return 'relaxed';
}

/**
 * Extracts real 3D/2D human body + foot/toe landmarks using MediaPipe Pose Landmarker (33-pt full model),
 * and optionally attaches MediaPipe Hand Landmarker (21x2 = 42 finger landmarks) for gesture/hand dances.
 */
export async function extractMotionFromVideoSource(
  source: File | string,
  onProgress?: (pct: number) => void,
  options?: { captureHands?: boolean; onStage?: (stageLabel: string) => void }
): Promise<ExtractedVideoResult> {
  const runId = ++activeExtractionId;
  const assertActive = () => {
    if (runId !== activeExtractionId) {
      throw new ExtractionCancelledError();
    }
  };

  const captureHands = Boolean(options?.captureHands);
  const isFile = typeof source !== 'string';
  const url = isFile ? URL.createObjectURL(source) : source;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (!isFile) {
    video.crossOrigin = 'anonymous';
  }
  video.src = url;

  try {
    options?.onStage?.('读取视频信息…');
    await new Promise<void>((resolve, reject) => {
      if (video.readyState >= 1) {
        resolve();
        return;
      }
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('无法读取该视频文件格式，请尝试 MP4 或 WebM。'));
    });
    assertActive();

    const rawDuration = video.duration && Number.isFinite(video.duration) ? video.duration : 6;
    const duration = Math.min(25, Math.max(1.2, rawDuration));
    // Longer clips sample at 15fps (interpolated smoothly to 60fps at playback) for ~38% faster extraction
    const sampleFps = duration > 10 ? 15 : 24;
    const frameStepMs = Math.round(1000 / sampleFps);
    const totalSamples = Math.floor(duration * sampleFps);

    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 640;
    const aspectRatio = vw / vh;

    const maxDim = 512;
    const width = aspectRatio >= 1 ? maxDim : Math.max(128, Math.round(maxDim * aspectRatio));
    const height = aspectRatio >= 1 ? Math.max(128, Math.round(maxDim / aspectRatio)) : maxDim;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas context unavailable');

    const thumbMax = 384;
    const thumbW = aspectRatio >= 1 ? thumbMax : Math.max(128, Math.round(thumbMax * aspectRatio));
    const thumbH = aspectRatio >= 1 ? Math.max(128, Math.round(thumbMax / aspectRatio)) : thumbMax;
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');

    const keyframeIndices = new Set<number>([
      0,
      Math.floor(totalSamples * 0.18),
      Math.floor(totalSamples * 0.36),
      Math.floor(totalSamples * 0.54),
      Math.floor(totalSamples * 0.72),
      Math.floor(totalSamples * 0.92),
    ]);

    options?.onStage?.('加载姿态识别模型…');
    const poseLandmarker = await getPoseLandmarker();
    assertActive();
    if (captureHands) {
      options?.onStage?.('加载手部识别模型…');
    }
    const handLandmarker = captureHands ? await getHandLandmarker() : null;
    assertActive();
    options?.onStage?.('逐帧提取骨骼…');
    onProgress?.(6);

    const keyframeImages: Array<{ t: number; imageBase64: string }> = [];
    const rawFrames: RawPoseFrame[] = [];
    let lastValidKeypoints: RawPoseFrame['keypoints'] | null = null;
    let lastLeftGesture: HandGesture = 'relaxed';
    let lastRightGesture: HandGesture = 'relaxed';

    for (let i = 0; i <= totalSamples; i += 1) {
      assertActive();
      const t = Math.min(rawDuration - 0.01, i / sampleFps);
      await new Promise<void>((resolve) => {
        if (Math.abs(video.currentTime - t) < 0.005 && video.readyState >= 2) {
          resolve();
          return;
        }
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          video.removeEventListener('seeked', done);
          resolve();
        };
        const timer = window.setTimeout(done, 1800);
        video.addEventListener('seeked', done);
        video.currentTime = Math.max(0, t);
      });
      assertActive();

      ctx.drawImage(video, 0, 0, width, height);

      if (keyframeIndices.has(i) && thumbCtx) {
        thumbCtx.drawImage(video, 0, 0, thumbW, thumbH);
        keyframeImages.push({
          t: Number(t.toFixed(2)),
          imageBase64: thumbCanvas.toDataURL('image/jpeg', 0.75),
        });
      }

      const poseTsMs = nextPoseTimestampMs(frameStepMs);
      let poseResult;
      try {
        poseResult = poseLandmarker.detectForVideo(canvas, poseTsMs);
      } catch (err) {
        resetPoseLandmarker(poseLandmarker);
        throw err;
      }
      const landmarks = poseResult.landmarks?.[0];

      let keypoints: RawPoseFrame['keypoints'];
      if (landmarks && landmarks.length >= 33) {
        keypoints = {};
        for (const [name, idx] of LANDMARK_MAP) {
          const lm = landmarks[idx];
          keypoints[name] = {
            x: Number(lm.x.toFixed(4)),
            y: Number(lm.y.toFixed(4)),
            z: Number((lm.z ?? 0).toFixed(4)),
            visibility: Number((lm.visibility ?? 0.9).toFixed(3)),
          };
        }
        lastValidKeypoints = keypoints;
      } else if (lastValidKeypoints) {
        keypoints = Object.fromEntries(
          Object.entries(lastValidKeypoints).map(([name, pt]) => [
            name,
            { ...pt, visibility: 0.25 },
          ])
        );
      } else {
        keypoints = {
          nose: { x: 0.5, y: 0.22, z: 0, visibility: 0.25 },
          left_shoulder: { x: 0.56, y: 0.34, z: 0, visibility: 0.25 },
          right_shoulder: { x: 0.44, y: 0.34, z: 0, visibility: 0.25 },
          left_elbow: { x: 0.62, y: 0.44, z: 0, visibility: 0.25 },
          right_elbow: { x: 0.38, y: 0.44, z: 0, visibility: 0.25 },
          left_wrist: { x: 0.66, y: 0.54, z: 0, visibility: 0.25 },
          right_wrist: { x: 0.34, y: 0.54, z: 0, visibility: 0.25 },
          left_hip: { x: 0.54, y: 0.56, z: 0, visibility: 0.25 },
          right_hip: { x: 0.46, y: 0.56, z: 0, visibility: 0.25 },
          left_knee: { x: 0.54, y: 0.72, z: 0, visibility: 0.25 },
          right_knee: { x: 0.46, y: 0.72, z: 0, visibility: 0.25 },
          left_ankle: { x: 0.54, y: 0.88, z: 0, visibility: 0.25 },
          right_ankle: { x: 0.46, y: 0.88, z: 0, visibility: 0.25 },
        };
      }

      // Optional 42-pt Hand Landmarker extraction for gesture dances (matching hand wrist proximity to Pose wrists)
      let leftGesture: HandGesture = lastLeftGesture;
      let rightGesture: HandGesture = lastRightGesture;

      if (handLandmarker) {
        const handTsMs = nextHandTimestampMs(frameStepMs);
        let handRes;
        try {
          handRes = handLandmarker.detectForVideo(canvas, handTsMs);
        } catch (err) {
          resetHandLandmarker(handLandmarker);
          throw err;
        }
        const hands = handRes.landmarks ?? [];
        const lwPt = keypoints.left_wrist;
        const rwPt = keypoints.right_wrist;

        for (const hLm of hands) {
          if (!hLm || hLm.length < 21) continue;
          const gesture = classifyHandGesture(hLm, aspectRatio);
          const hw = hLm[0];
          const dLeft = lwPt ? Math.hypot((hw.x - lwPt.x) * aspectRatio, hw.y - lwPt.y) : 99;
          const dRight = rwPt ? Math.hypot((hw.x - rwPt.x) * aspectRatio, hw.y - rwPt.y) : 99;
          if (dLeft <= dRight && dLeft < 0.22) {
            leftGesture = gesture;
          } else if (dRight < 0.22) {
            rightGesture = gesture;
          }
        }
        lastLeftGesture = leftGesture;
        lastRightGesture = rightGesture;
      } else if (keypoints.left_index && keypoints.left_pinky && keypoints.left_wrist) {
        // Lightweight coarse pose-based openness hint when 42-pt hand model is off
        const spread = Math.hypot(
          (keypoints.left_index.x - keypoints.left_pinky.x) * aspectRatio,
          keypoints.left_index.y - keypoints.left_pinky.y
        );
        leftGesture = spread > 0.025 ? 'open' : 'relaxed';
        if (keypoints.right_index && keypoints.right_pinky) {
          const rSpread = Math.hypot(
            (keypoints.right_index.x - keypoints.right_pinky.x) * aspectRatio,
            keypoints.right_index.y - keypoints.right_pinky.y
          );
          rightGesture = rSpread > 0.025 ? 'open' : 'relaxed';
        }
      }

      rawFrames.push({
        t: Number((i / sampleFps).toFixed(4)),
        is_keyframe: keyframeIndices.has(i),
        events: [],
        keypoints,
        hand_gestures: { left: leftGesture, right: rightGesture },
      });

      if (i % 2 === 0 || i === totalSamples) {
        const pct = Math.min(100, Math.round(6 + ((i + 1) / (totalSamples + 1)) * 94));
        onProgress?.(pct);
      }
    }

    return {
      duration: Number(duration.toFixed(2)),
      fps: sampleFps,
      aspectRatio: Number(aspectRatio.toFixed(4)),
      captureHands,
      rawFrames,
      keyframeImages,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (isFile) {
      URL.revokeObjectURL(url);
    }
  }
}

export function extractMotionFromVideoFile(
  file: File,
  onProgress?: (pct: number) => void,
  options?: { captureHands?: boolean; onStage?: (stageLabel: string) => void }
): Promise<ExtractedVideoResult> {
  return extractMotionFromVideoSource(file, onProgress, options);
}
