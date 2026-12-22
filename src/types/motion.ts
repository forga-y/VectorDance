export type JointName =
  | 'spine_tilt'
  | 'head_tilt'
  | 'left_shoulder'
  | 'left_elbow'
  | 'right_shoulder'
  | 'right_elbow'
  | 'left_hip'
  | 'left_knee'
  | 'right_hip'
  | 'right_knee'
  | 'left_ankle'
  | 'right_ankle';

export type BodyFacing = 'front' | 'left' | 'right' | 'back';

export type HandGesture = 'relaxed' | 'open' | 'orchid' | 'point' | 'fist';

export interface Keypoint2D {
  name: string;
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface RawPoseFrame {
  t: number;
  keypoints: Record<string, Omit<Keypoint2D, 'name'>>;
  is_keyframe?: boolean;
  events?: string[];
  hand_gestures?: {
    left: HandGesture;
    right: HandGesture;
  };
}

export interface MotionRoot {
  x: number;
  y: number;
  rotation: number;
  facing: BodyFacing;
  torso_scale?: number;
  body_yaw?: number;
}

export interface MotionFrame {
  t: number;
  root: MotionRoot;
  joints: Record<JointName, number>;
  head_yaw?: number;
  head_pitch?: number;
  confidence: Partial<Record<JointName, number>>;
  is_keyframe: boolean;
  occluded_joints?: string[];
  events?: string[];
  clamped_joints?: string[];
  limb_depths?: Partial<Record<'left_arm' | 'right_arm' | 'left_leg' | 'right_leg', number>>;
  hand_gestures?: {
    left: HandGesture;
    right: HandGesture;
  };
}

export interface MotionSourceMeta {
  duration: number;
  fps: number;
  timebase: 'seconds';
  variable_frame_rate: boolean;
  pose_model: string;
  title: string;
  aspect_ratio?: number;
  vlm_modulated?: boolean;
}

export interface MotionData {
  version: string;
  source: MotionSourceMeta;
  skeleton: {
    type: 'humanoid';
    coordinate_system: 'normalized_body';
    version: string;
  };
  frames: MotionFrame[];
}

export interface MotionQualityReport {
  pose_fidelity: number;
  temporal_smoothness: number;
  joint_limit_clamps: number;
  mean_confidence: number;
  keyframe_ratio: number;
}

export interface RetargetedResult {
  rig_id: string;
  profile: string;
  exaggeration: number;
  frames: MotionFrame[];
  quality_report: MotionQualityReport;
}
