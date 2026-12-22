import type { CharacterRigSpec } from '../types/character';
import type { MotionFrame } from '../types/motion';

export interface Point2D {
  x: number;
  y: number;
}

export interface SolvedCharacterPose {
  hipCenter: Point2D;
  shoulderCenter: Point2D;
  headCenter: Point2D;
  leftShoulder: Point2D;
  leftElbow: Point2D;
  leftWrist: Point2D;
  rightShoulder: Point2D;
  rightElbow: Point2D;
  rightWrist: Point2D;
  leftHip: Point2D;
  leftKnee: Point2D;
  leftAnkle: Point2D;
  leftFootTip: Point2D;
  rightHip: Point2D;
  rightKnee: Point2D;
  rightAnkle: Point2D;
  rightFootTip: Point2D;
  torsoScale: number;
}

const DEG2RAD = Math.PI / 180;

function stepFrom(origin: Point2D, angleDeg: number, length: number): Point2D {
  const rad = angleDeg * DEG2RAD;
  return {
    x: origin.x + Math.sin(rad) * length,
    y: origin.y + Math.cos(rad) * length,
  };
}

/**
 * Pure canonical neutral-skeleton FK solver used ONLY for Motion Data preview
 * and video skeleton-overlay comparison (NOT character rendering).
 */
export function solveCharacterKinematics(
  frame: MotionFrame,
  rig: CharacterRigSpec,
  canvasWidth = 400,
  canvasHeight = 440
): SolvedCharacterPose {
  const p = rig.proportions;
  const j = frame.joints;
  const scale = Math.min(canvasWidth / 400, canvasHeight / 440);
  const torsoScale = Math.max(-1, Math.min(1, frame.root.torso_scale ?? 1));
  const widthFactor = 0.42 + 0.58 * Math.abs(torsoScale);

  const hipX = canvasWidth * 0.5 + (frame.root.x - 0.5) * canvasWidth * 0.46;
  const hipY = canvasHeight * 0.56 + (frame.root.y - 0.54) * canvasHeight * 0.42;
  const hipCenter: Point2D = { x: hipX, y: hipY };

  const spineDeg = j.spine_tilt ?? frame.root.rotation ?? 0;
  const shoulderCenter: Point2D = {
    x: hipCenter.x + Math.sin(spineDeg * DEG2RAD) * p.torsoHeight * scale,
    y: hipCenter.y - Math.cos(spineDeg * DEG2RAD) * p.torsoHeight * scale,
  };

  const headDeg = spineDeg + (j.head_tilt ?? 0);
  const headCenter: Point2D = {
    x: shoulderCenter.x + Math.sin(headDeg * DEG2RAD) * (p.headRadius * 1.65) * scale,
    y: shoulderCenter.y - Math.cos(headDeg * DEG2RAD) * (p.headRadius * 1.65) * scale,
  };

  const cosS = Math.cos(spineDeg * DEG2RAD);
  const sinS = Math.sin(spineDeg * DEG2RAD);
  const shHalf = p.shoulderWidth * 0.5 * widthFactor * scale;
  const hpHalf = p.hipWidth * 0.5 * (0.65 + 0.35 * Math.abs(torsoScale)) * scale;

  const leftShoulder: Point2D = { x: shoulderCenter.x + cosS * shHalf, y: shoulderCenter.y + sinS * shHalf };
  const rightShoulder: Point2D = { x: shoulderCenter.x - cosS * shHalf, y: shoulderCenter.y - sinS * shHalf };
  const leftHip: Point2D = { x: hipCenter.x + cosS * hpHalf, y: hipCenter.y + sinS * hpHalf };
  const rightHip: Point2D = { x: hipCenter.x - cosS * hpHalf, y: hipCenter.y - sinS * hpHalf };

  const lSh = j.left_shoulder ?? 0;
  const rSh = j.right_shoulder ?? 0;
  const leftElbow = stepFrom(leftShoulder, lSh, p.upperArmLength * scale);
  const leftWrist = stepFrom(leftElbow, lSh + (j.left_elbow ?? 0), p.forearmLength * scale);
  const rightElbow = stepFrom(rightShoulder, rSh, p.upperArmLength * scale);
  const rightWrist = stepFrom(rightElbow, rSh + (j.right_elbow ?? 0), p.forearmLength * scale);

  const lHp = j.left_hip ?? 0;
  const rHp = j.right_hip ?? 0;
  const leftKnee = stepFrom(leftHip, lHp, p.thighLength * scale);
  const leftAnkle = stepFrom(leftKnee, lHp + (j.left_knee ?? 0), p.shinLength * scale);
  const rightKnee = stepFrom(rightHip, rHp, p.thighLength * scale);
  const rightAnkle = stepFrom(rightKnee, rHp + (j.right_knee ?? 0), p.shinLength * scale);

  const leftFootTip = stepFrom(leftAnkle, j.left_ankle ?? 65, 18 * scale);
  const rightFootTip = stepFrom(rightAnkle, j.right_ankle ?? -65, 18 * scale);

  return {
    hipCenter,
    shoulderCenter,
    headCenter,
    leftShoulder,
    leftElbow,
    leftWrist,
    rightShoulder,
    rightElbow,
    rightWrist,
    leftHip,
    leftKnee,
    leftAnkle,
    leftFootTip,
    rightHip,
    rightKnee,
    rightAnkle,
    rightFootTip,
    torsoScale,
  };
}
