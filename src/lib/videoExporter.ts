import {
  characterRegistry,
  CharacterRigRuntime,
  WebGL2RigRenderer,
  type ExpressionMood,
  type ParameterPinMap,
} from '@vectordance/character-engine';
import type { CharacterRigSpec } from '../types/character';
import type { MotionFrame } from '../types/motion';
import { sampleMotionFrameAtTime } from '../utils/interpolation';
import { downloadBase64File } from '../utils/formatters';
import { apiClient } from './apiClient';

export interface ExportVideoParams {
  frames: MotionFrame[];
  duration: number;
  rig: CharacterRigSpec;
  fps: number;
  format: 'mp4' | 'webm';
  transparent: boolean;
  pins?: ParameterPinMap;
  mood?: ExpressionMood;
  autoBreath?: boolean;
  autoBlink?: boolean;
  volume3D?: boolean;
  onProgress?: (pct: number) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve(result.split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('Failed to read rendered video buffer'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Deterministic WebGL2 Video Exporter.
 * Uses the EXACT SAME CharacterRigRuntime + 120Hz SecondaryPhysicsSolver + WebGL2RigRenderer
 * as the live viewport so live preview === exported video 100%.
 */
export async function exportCharacterDanceVideo(
  params: ExportVideoParams
): Promise<{ filename: string; usedFfmpeg: boolean }> {
  const {
    frames,
    duration,
    rig,
    fps,
    format,
    transparent,
    pins = {},
    mood,
    autoBreath = true,
    autoBlink = true,
    volume3D = true,
    onProgress,
  } = params;

  const svgUrl = rig.layered_svg_url;
  if (!svgUrl) {
    throw new Error('当前角色未关联分层 SVG 资产，无法通过 WebGL2 渲染导出');
  }

  const assets = await characterRegistry.loadCompiledAssetsByUrl(svgUrl);
  const aspect = assets.manifest.svgW / assets.manifest.svgH;
  const height = 1080;
  const width = Math.round((height * aspect) / 2) * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const renderer = new WebGL2RigRenderer(canvas);
  const runtime = new CharacterRigRuntime();
  const bgColor: [number, number, number, number] = transparent
    ? [0, 0, 0, 0]
    : [0.965, 0.961, 0.941, 1];

  try {
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const stream = canvas.captureStream(0);
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const recordingDone = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });

    recorder.start(100);
    const totalFrames = Math.max(1, Math.floor(duration * fps));
    const dt = 1 / fps;

    // Pre-warm physics with frame 0
    if (frames[0]) {
      runtime.evaluateFrame(assets, {
        dt: 0,
        motionFrame: frames[0],
        pins,
        mood,
        autoBreath,
        autoBlink,
        gazeFollow: false,
        physicsEnabled: rig.spring.enabled,
      });
    }

    for (let i = 0; i <= totalFrames; i += 1) {
      const t = Math.min(duration, i * dt);
      const motionFrame = sampleMotionFrameAtTime(frames, t);
      const evaluated = runtime.evaluateFrame(assets, {
        dt,
        motionFrame,
        pins,
        mood,
        autoBreath,
        autoBlink,
        gazeFollow: false,
        physicsEnabled: rig.spring.enabled,
      });

      renderer.render(
        evaluated,
        assets,
        null,
        {
          wireframe: false,
          showBones: false,
          exploded: false,
          volume3D,
          autoLife: autoBreath || autoBlink,
          autoBreath,
          autoBlink,
          gazeFollow: false,
          stageBg: transparent ? 'transparent' : 'paper',
        },
        bgColor
      );

      track.requestFrame?.();
      onProgress?.(Math.min(85, Math.round((i / totalFrames) * 85)));
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    }

    recorder.stop();
    const webmBlob = await recordingDone;
    onProgress?.(90);

    const base64Webm = await blobToBase64(webmBlob);
    let finalFormat = 'webm';
    let finalMime = 'video/webm';
    let finalBase64 = base64Webm;
    let usedFfmpeg = false;

    if (format === 'mp4' && !transparent) {
      const transcoded = await apiClient.transcodeVideoWithFfmpeg({
        videoBase64: base64Webm,
        format: 'mp4',
        fps,
        transparent,
      });
      finalFormat = transcoded.format;
      finalMime = transcoded.mime_type;
      finalBase64 = transcoded.data_base64;
      usedFfmpeg = transcoded.transcoded_with_ffmpeg;
    }

    onProgress?.(100);
    const filename = `vectordance_${rig.id}_${Date.now()}.${finalFormat}`;
    downloadBase64File(filename, finalBase64, finalMime);
    return { filename, usedFfmpeg };
  } finally {
    renderer.dispose();
  }
}
