import type { JointName, MotionFrame } from '../types/motion';

const JOINT_KEYS: JointName[] = [
  'spine_tilt',
  'head_tilt',
  'left_shoulder',
  'left_elbow',
  'right_shoulder',
  'right_elbow',
  'left_hip',
  'left_knee',
  'right_hip',
  'right_knee',
  'left_ankle',
  'right_ankle',
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return a + diff * t;
}

/**
 * Sample a timestamp-indexed MotionFrame sequence at arbitrary time `t` (VFR-safe).
 */
export function sampleMotionFrameAtTime(
  frames: MotionFrame[],
  t: number
): MotionFrame | null {
  if (!frames.length) return null;
  if (t <= frames[0].t) return frames[0];
  if (t >= frames[frames.length - 1].t) return frames[frames.length - 1];

  let lo = 0;
  let hi = frames.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const i0 = Math.max(0, lo - 1);
  const i1 = Math.min(frames.length - 1, i0 + 1);
  const f0 = frames[i0];
  const f1 = frames[i1];
  const span = Math.max(1e-5, f1.t - f0.t);
  const alpha = Math.max(0, Math.min(1, (t - f0.t) / span));

  const torsoScale = lerp(f0.root.torso_scale ?? 1, f1.root.torso_scale ?? 1, alpha);
  const defaultLAnkle = torsoScale >= 0 ? 65 : -65;
  const defaultRAnkle = torsoScale >= 0 ? -65 : 65;

  const joints = {} as Record<JointName, number>;
  for (const key of JOINT_KEYS) {
    const fallback =
      key === 'left_ankle' ? defaultLAnkle : key === 'right_ankle' ? defaultRAnkle : 0;
    joints[key] = lerpAngle(f0.joints[key] ?? fallback, f1.joints[key] ?? fallback, alpha);
  }

  return {
    t,
    root: {
      x: lerp(f0.root.x, f1.root.x, alpha),
      y: lerp(f0.root.y, f1.root.y, alpha),
      rotation: lerpAngle(f0.root.rotation, f1.root.rotation, alpha),
      facing: alpha < 0.5 ? f0.root.facing : f1.root.facing,
      torso_scale: torsoScale,
    },
    joints,
    confidence: f0.confidence,
    is_keyframe: f0.is_keyframe || f1.is_keyframe,
    occluded_joints: alpha < 0.5 ? f0.occluded_joints : f1.occluded_joints,
    clamped_joints: alpha < 0.5 ? f0.clamped_joints : f1.clamped_joints,
    events: alpha < 0.5 ? f0.events : f1.events,
    limb_depths: alpha < 0.5 ? f0.limb_depths : f1.limb_depths,
    hand_gestures: alpha < 0.5 ? f0.hand_gestures : f1.hand_gestures,
  };
}
