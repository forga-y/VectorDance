import type { CharacterRigSpec } from '../types/character';
import type { MotionData, RawPoseFrame, RetargetedResult } from '../types/motion';
import type { BackendCapabilities, StudioProjectRecord } from '../types/pipeline';
import type { VlmDanceAnalysis } from '../types/vlm';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';
  const maxAttempts = isIdempotent ? 3 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
        ...init,
      });
      if (
        isIdempotent &&
        (res.status === 502 || res.status === 503 || res.status === 504) &&
        attempt < maxAttempts - 1
      ) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    } catch (err) {
      lastError = err;
      const isNetworkErr = err instanceof TypeError;
      if (isIdempotent && isNetworkErr && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

export const apiClient = {
  getPythonHealth(): Promise<BackendCapabilities> {
    return requestJson<BackendCapabilities>('/api/py/health');
  },

  processRawPoseSequence(params: {
    rawFrames: RawPoseFrame[];
    sourceMeta: {
      duration: number;
      fps: number;
      title: string;
      aspect_ratio?: number;
      pose_model?: string;
      variable_frame_rate?: boolean;
    };
    smoothing: number;
    preservePeaks: boolean;
    vlmContext?: {
      phases?: Array<{ name: string; start: number; end: number; intensity: string }>;
      events?: Array<{ t: number; type: string }>;
    } | null;
  }): Promise<{ motion_data: MotionData }> {
    return requestJson('/api/py/motion/process', {
      method: 'POST',
      body: JSON.stringify({
        raw_frames: params.rawFrames,
        source_meta: params.sourceMeta,
        smoothing: params.smoothing,
        preserve_peaks: params.preservePeaks,
        vlm_context: params.vlmContext ?? null,
      }),
    });
  },

  retargetMotion(params: {
    motionData: MotionData;
    rigSpec: CharacterRigSpec;
    exaggeration: number;
  }): Promise<RetargetedResult> {
    return requestJson('/api/py/motion/retarget', {
      method: 'POST',
      body: JSON.stringify({
        motion_data: params.motionData,
        rig_spec: params.rigSpec,
        exaggeration: params.exaggeration,
      }),
    });
  },

  analyzeDanceWithVlm(params: {
    title: string;
    duration: number;
    keyframes: Array<{ t: number; imageBase64?: string }>;
    motionSummary: string;
  }): Promise<{ analysis: VlmDanceAnalysis }> {
    return requestJson('/api/vlm/analyze-dance', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  transcodeVideoWithFfmpeg(params: {
    videoBase64: string;
    format: 'mp4' | 'webm';
    fps: number;
    transparent: boolean;
  }): Promise<{
    format: string;
    mime_type: string;
    data_base64: string;
    transcoded_with_ffmpeg: boolean;
    note?: string;
  }> {
    return requestJson('/api/py/render/transcode', {
      method: 'POST',
      body: JSON.stringify({
        video_base64: params.videoBase64,
        format: params.format,
        fps: params.fps,
        transparent: params.transparent,
      }),
    });
  },

  listProjects(): Promise<{ projects: StudioProjectRecord[] }> {
    return requestJson('/api/py/projects');
  },

  saveProject(
    payload: Omit<StudioProjectRecord, 'id' | 'updated_at'> & { id?: string }
  ): Promise<{ project: StudioProjectRecord }> {
    return requestJson('/api/py/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteProject(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/py/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  listCharacters(): Promise<{ characters: CharacterRigSpec[] }> {
    return requestJson('/api/py/characters');
  },

  validateCharacterRig(rig: CharacterRigSpec): Promise<{
    valid: boolean;
    schema_version: string;
    issues: Array<{ level: 'error' | 'warning'; field: string; message: string }>;
    detected_slots: string[];
  }> {
    return requestJson('/api/py/characters/validate', {
      method: 'POST',
      body: JSON.stringify(rig),
    });
  },

  saveCharacter(rig: CharacterRigSpec): Promise<{ character: CharacterRigSpec }> {
    return requestJson('/api/py/characters', {
      method: 'POST',
      body: JSON.stringify(rig),
    });
  },

  deleteCharacter(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/py/characters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async uploadVideoFile(file: File): Promise<{ video_url: string; hash: string; size: number }> {
    const res = await fetch('/api/videos/upload', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'video/mp4',
        'x-filename': encodeURIComponent(file.name),
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Video upload failed (${res.status})`);
    }
    return data as { video_url: string; hash: string; size: number };
  },

  getPoseCache(cacheKey: string): Promise<{
    found: boolean;
    entry: {
      key: string;
      duration: number;
      fps: number;
      aspect_ratio: number;
      capture_hands: boolean;
      video_url?: string | null;
      raw_frames: RawPoseFrame[];
      keyframe_images: Array<{ t: number; imageBase64: string }>;
    } | null;
  }> {
    return requestJson(`/api/py/pose-cache/${encodeURIComponent(cacheKey)}`);
  },

  savePoseCache(
    cacheKey: string,
    payload: {
      duration: number;
      fps: number;
      aspect_ratio: number;
      capture_hands: boolean;
      video_url?: string | null;
      raw_frames: RawPoseFrame[];
      keyframe_images: Array<{ t: number; imageBase64: string }>;
    }
  ): Promise<{ entry: unknown }> {
    return requestJson(`/api/py/pose-cache/${encodeURIComponent(cacheKey)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
