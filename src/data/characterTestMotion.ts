import type { HandGesture, MotionFrame } from '../types/motion';

export type CharacterTestClipId = 'gesture_showcase' | 'orchid_pose' | 'full_turn';

export interface CharacterTestClip {
  id: CharacterTestClipId;
  label: string;
  duration: number;
  frames: MotionFrame[];
}

function buildShowcaseFrames(): MotionFrame[] {
  const frames: MotionFrame[] = [];
  const total = 120; // 4.0s @ 30fps
  const gestures: HandGesture[] = ['open', 'orchid', 'point', 'fist', 'relaxed'];

  for (let i = 0; i <= total; i += 1) {
    const t = Number((i / 30).toFixed(3));
    const phase = (i / total) * Math.PI * 2;
    const gIdx = Math.min(gestures.length - 1, Math.floor((i / (total + 1)) * gestures.length));
    const gesture = gestures[gIdx];

    frames.push({
      t,
      is_keyframe: i % 24 === 0,
      events: i % 24 === 0 ? ['gesture_shift'] : [],
      root: {
        x: 0.5 + Math.sin(phase) * 0.04,
        y: 0.53 + Math.abs(Math.sin(phase * 2)) * 0.025,
        rotation: Number((Math.sin(phase) * 4).toFixed(2)),
        facing: 'front',
        torso_scale: 1.0,
      },
      joints: {
        spine_tilt: Math.sin(phase) * 7,
        head_tilt: -Math.sin(phase) * 5,
        left_shoulder: 55 + Math.sin(phase * 2) * 28,
        left_elbow: 58 - Math.cos(phase * 2) * 20,
        right_shoulder: -55 - Math.sin(phase * 2) * 28,
        right_elbow: -58 + Math.cos(phase * 2) * 20,
        left_hip: 6 + Math.sin(phase) * 5.5,
        left_knee: -8 - Math.max(0, Math.sin(phase)) * 12,
        left_ankle: 65 + Math.sin(phase * 2) * 14,
        right_hip: -6 - Math.sin(phase) * 5.5,
        right_knee: 8 + Math.max(0, -Math.sin(phase)) * 12,
        right_ankle: -65 - Math.sin(phase * 2) * 14,
      },
      confidence: {
        spine_tilt: 0.99,
        left_shoulder: 0.98,
        right_shoulder: 0.98,
        left_ankle: 0.96,
        right_ankle: 0.96,
      },
      hand_gestures: {
        left: gesture,
        right: gesture,
      },
      limb_depths: {
        left_arm: -0.04,
        right_arm: -0.04,
        left_leg: 0.01,
        right_leg: -0.01,
      },
    });
  }
  return frames;
}

function buildOrchidPoseFrames(): MotionFrame[] {
  const frames: MotionFrame[] = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = Number((i / 30).toFixed(3));
    const sway = Math.sin((i / 60) * Math.PI * 2);
    frames.push({
      t,
      is_keyframe: i === 0 || i === 30,
      events: [],
      root: { x: 0.5, y: 0.53 + sway * 0.01, rotation: Number((sway * 3).toFixed(2)), facing: 'front', torso_scale: 1.0 },
      joints: {
        spine_tilt: sway * 6,
        head_tilt: -sway * 5,
        left_shoulder: 72 + sway * 10,
        left_elbow: 62,
        right_shoulder: -42 - sway * 8,
        right_elbow: -88,
        left_hip: 8,
        left_knee: -10,
        left_ankle: 78,
        right_hip: -16,
        right_knee: 28,
        right_ankle: -82,
      },
      confidence: { spine_tilt: 0.99, left_shoulder: 0.99, right_shoulder: 0.99 },
      hand_gestures: { left: 'orchid', right: 'orchid' },
      limb_depths: { left_arm: -0.05, right_arm: -0.05, left_leg: 0.01, right_leg: -0.02 },
    });
  }
  return frames;
}

function buildFullTurnFrames(): MotionFrame[] {
  const frames: MotionFrame[] = [];
  const total = 90;
  for (let i = 0; i <= total; i += 1) {
    const t = Number((i / 30).toFixed(3));
    const p = (i / total) * Math.PI * 2;
    const scale = Math.cos(p);
    const sinP = Math.sin(p);
    const facing = scale > 0.35 ? 'front' : scale < -0.35 ? 'back' : sinP >= 0 ? 'right' : 'left';
    frames.push({
      t,
      is_keyframe: i % 30 === 0,
      events: [],
      root: {
        x: 0.5,
        y: 0.53 - Math.abs(sinP) * 0.012,
        rotation: 0,
        facing,
        torso_scale: Number(scale.toFixed(3)),
      },
      joints: {
        spine_tilt: sinP * 6.5,
        head_tilt: -sinP * 8.0,
        left_shoulder: 48 + sinP * 22,
        left_elbow: 46 + Math.cos(p) * 14,
        right_shoulder: -48 + sinP * 22,
        right_elbow: -46 - Math.cos(p) * 14,
        left_hip: 7 + sinP * 7,
        left_knee: -8 - Math.max(0, sinP) * 14,
        left_ankle: 68 + Math.max(0, sinP) * 16,
        right_hip: -7 + sinP * 7,
        right_knee: 8 + Math.max(0, -sinP) * 14,
        right_ankle: -68 - Math.max(0, -sinP) * 16,
      },
      confidence: { spine_tilt: 0.98 },
      hand_gestures: { left: 'open', right: 'orchid' },
      limb_depths: {
        left_arm: sinP * 0.12,
        right_arm: -sinP * 0.12,
        left_leg: sinP * 0.1,
        right_leg: -sinP * 0.1,
      },
    });
  }
  return frames;
}

export const CHARACTER_TEST_CLIPS: CharacterTestClip[] = [
  { id: 'gesture_showcase', label: '五指手势与脚尖测试循环', duration: 4.0, frames: buildShowcaseFrames() },
  { id: 'orchid_pose', label: '兰花指与身段定格', duration: 2.0, frames: buildOrchidPoseFrames() },
  { id: 'full_turn', label: '360° 转身与服装层级测试', duration: 3.0, frames: buildFullTurnFrames() },
];
