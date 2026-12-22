import { clamp, wrapDeg180 } from '../math/transform2d';
import type { MotionPoseInput, ParameterValues } from '../types/engine';

/**
 * Converts a MotionFrame (from MediaPipe Pose / Motion JSON / Preset clip)
 * into Stage-1 base Parameter Bus values.
 *
 * Chirality convention (consistent across ENTIRE engine — fixes old left/right depth bug):
 *   - Viewer-left  ("L" in rig parameters) = character's right limb when facing viewer
 *   - Viewer-right ("R" in rig parameters) = character's left limb when facing viewer
 *   - Positive BodyYaw = turns viewer-right (character's right shoulder forward)
 *   - Positive angle in joint params = clockwise rotation in screen space
 */
export function driveParametersFromMotionFrame(
  frame: MotionPoseInput,
  params: ParameterValues
): void {
  const j = frame.joints;
  const r = frame.root;

  // Root translation normalized around neutral center (0.5, 0.54)
  params.ParamHipX = clamp((r.x - 0.5) * 3.2, -1, 1);
  params.ParamHipY = clamp((r.y - 0.54) * 3.2, -1, 1);

  // Spine & head roll
  const spineDeg = clamp(j.spine_tilt ?? r.rotation ?? 0, -35, 35);
  params.ParamBodyRoll = spineDeg * 0.85;
  params.ParamHeadRoll = clamp((j.head_tilt ?? 0) - spineDeg * 0.25, -30, 30);

  // Continuous BodyYaw (-180..180): prefers explicit 3D body_yaw from upgraded tracker
  if (typeof r.body_yaw === 'number' && Number.isFinite(r.body_yaw)) {
    params.ParamBodyYaw = wrapDeg180(r.body_yaw);
  } else {
    const rawScale = clamp(r.torso_scale ?? 1, -1, 1);
    const depthL = frame.limb_depths?.right_arm ?? 0; // viewer-left arm depth
    const depthR = frame.limb_depths?.left_arm ?? 0; // viewer-right arm depth
    const sign = Math.abs(depthR - depthL) > 0.035 ? (depthR > depthL ? 1 : -1) : r.facing === 'left' ? -1 : 1;
    const yawRad = Math.acos(clamp(rawScale, -1, 1));
    params.ParamBodyYaw = wrapDeg180((yawRad * 180) / Math.PI * sign);
  }

  // Head Yaw & Pitch (supported by 3D worldLandmarks tracker; falls back gently to bodyYaw fraction)
  if (typeof frame.head_yaw === 'number' && Number.isFinite(frame.head_yaw)) {
    params.ParamHeadYaw = clamp(frame.head_yaw, -30, 30);
  } else {
    params.ParamHeadYaw = clamp(params.ParamBodyYaw * 0.25, -24, 24);
  }
  if (typeof frame.head_pitch === 'number' && Number.isFinite(frame.head_pitch)) {
    params.ParamHeadPitch = clamp(frame.head_pitch, -25, 25);
  } else {
    params.ParamHeadPitch = 0;
  }

  // Mirror anatomical angles cleanly to viewer-left (L) / viewer-right (R) rig params
  // Viewer-left arm = frame.joints.right_shoulder / right_elbow
  // Viewer-right arm = frame.joints.left_shoulder / left_elbow
  const aLUp = -(j.right_shoulder ?? 0);
  const aLFore = -(j.right_elbow ?? 0);
  const aRUp = -(j.left_shoulder ?? 0);
  const aRFore = -(j.left_elbow ?? 0);

  params.ParamArmLUpper = clamp(aLUp, -165, 165);
  params.ParamArmLFore = clamp(aLFore, -145, 145);
  params.ParamArmRUpper = clamp(aRUp, -165, 165);
  params.ParamArmRFore = clamp(aRFore, -145, 145);

  // Legs (same consistent viewer-left / viewer-right mapping)
  // Neutral standing ankle angles in Motion Data are ALWAYS -65° (viewer-left / anatomical right)
  // and +65° (viewer-right / anatomical left) regardless of torso facing/scale.
  // Subtracting that constant baseline keeps shoes flat & planted during 360° turns!
  const baseLAnkle = -65;
  const baseRAnkle = 65;
  const dFootL = j.right_ankle !== undefined ? wrapDeg180(j.right_ankle - baseLAnkle) : 0;
  const dFootR = j.left_ankle !== undefined ? wrapDeg180(j.left_ankle - baseRAnkle) : 0;

  params.ParamLegLUpper = clamp(-(j.right_hip ?? 0), -115, 115);
  params.ParamLegLFore = clamp(-(j.right_knee ?? 0), -135, 135);
  params.ParamFootL = clamp(dFootL * 0.45, -24, 24);

  params.ParamLegRUpper = clamp(-(j.left_hip ?? 0), -115, 115);
  params.ParamLegRFore = clamp(-(j.left_knee ?? 0), -135, 135);
  params.ParamFootR = clamp(dFootR * 0.45, -24, 24);
}
