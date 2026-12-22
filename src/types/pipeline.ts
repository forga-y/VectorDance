import type { MotionData, RawPoseFrame } from './motion';
import type { VlmDanceAnalysis } from './vlm';

export type AppPage = 'studio' | 'motion-lab' | 'characters' | 'architecture';

export type MotionLabTab = 'curves' | 'vlm' | 'json';

export type PipelineSourceType = 'empty' | 'preset' | 'uploaded_video' | 'imported_json';

export type PipelineStageId = 'video' | 'pose' | 'vlm' | 'motion' | 'retarget' | 'export';

export type StageRunStatus = 'idle' | 'running' | 'ready' | 'skipped' | 'error';

export type PipelineStageStatuses = Record<PipelineStageId, StageRunStatus>;

export type VideoViewportMode = 'video' | 'overlay' | 'skeleton';

export type StageBackgroundMode = 'paper' | 'transparent' | 'obsidian';

export interface DanceClipPreset {
  id: string;
  title: string;
  style: string;
  bpm: number;
  duration: number;
  fps: number;
  description: string;
  videoUrl?: string;
  aspectRatio?: number;
  rawFrames: RawPoseFrame[];
  defaultVlmAnalysis: VlmDanceAnalysis;
}

export interface StudioProjectRecord {
  id: string;
  name: string;
  character_id: string;
  dance_id: string;
  source_type?: PipelineSourceType;
  video_url?: string | null;
  pose_cache_key?: string | null;
  aspect_ratio?: number;
  source_duration?: number;
  frame_count?: number;
  updated_at: number;
  settings: {
    smoothing: number;
    exaggeration: number;
    preservePeaks: boolean;
    springFollow: boolean;
  };
  motion_data: MotionData | null;
  vlm_analysis: VlmDanceAnalysis | null;
}

export interface BackendCapabilities {
  status: string;
  runtime: string;
  renderer: {
    ffmpeg_available: boolean;
    ffmpeg_path: string | null;
    supported_formats: string[];
  };
}
