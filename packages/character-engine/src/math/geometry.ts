import type { Point2D } from '../types';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 > edge1) {
    return 1 - smoothstep(edge1, edge0, x);
  }
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function polarDownPt(origin: Point2D, length: number, angleDeg: number): Point2D {
  const rad = angleDeg * DEG2RAD;
  return {
    x: origin.x + Math.sin(rad) * length,
    y: origin.y + Math.cos(rad) * length,
  };
}

export function rotatePointAround(p: Point2D, pivot: Point2D, degCW: number): Point2D {
  const rad = degCW * DEG2RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return {
    x: pivot.x + dx * c - dy * s,
    y: pivot.y + dx * s + dy * c,
  };
}

export interface BoneTransform2D {
  pivot: Point2D;
  target: Point2D;
  deltaRad: number;
}

export function makeBoneTransform(
  restA: Point2D,
  restB: Point2D,
  targetA: Point2D,
  targetB: Point2D
): BoneTransform2D {
  const restAng = Math.atan2(restB.y - restA.y, restB.x - restA.x);
  const tgtAng = Math.atan2(targetB.y - targetA.y, targetB.x - targetA.x);
  const deltaRad = normalizeDeg((tgtAng - restAng) * RAD2DEG) * DEG2RAD;
  return { pivot: restA, target: targetA, deltaRad };
}

export function applyRigidBone(p: Point2D, b: BoneTransform2D): Point2D {
  const dx = p.x - b.pivot.x;
  const dy = p.y - b.pivot.y;
  const c = Math.cos(b.deltaRad);
  const s = Math.sin(b.deltaRad);
  return {
    x: b.target.x + dx * c - dy * s,
    y: b.target.y + dx * s + dy * c,
  };
}

/**
 * 2D Dual-Quaternion / Rigid-Blend Skinning (DQS) around joint B pivot.
 * Preserves limb cross-section volume on deep 90-140 deg elbow/knee bends.
 */
export function skinPointTwoBoneDQS(
  p: Point2D,
  boneA: BoneTransform2D,
  boneB: BoneTransform2D,
  weightB: number
): Point2D {
  const wB = clamp(weightB, 0, 1);
  const wA = 1 - wB;
  if (wB <= 0.001) return applyRigidBone(p, boneA);
  if (wB >= 0.999) return applyRigidBone(p, boneB);

  const pA = applyRigidBone(p, boneA);
  const pB = applyRigidBone(p, boneB);

  const dAngle = normalizeDeg((boneB.deltaRad - boneA.deltaRad) * RAD2DEG) * DEG2RAD;
  const blendedRad = boneA.deltaRad + dAngle * wB;
  const restToP = { x: p.x - boneB.pivot.x, y: p.y - boneB.pivot.y };
  const c = Math.cos(blendedRad);
  const s = Math.sin(blendedRad);
  const volumePreserved = {
    x: boneB.target.x + restToP.x * c - restToP.y * s,
    y: boneB.target.y + restToP.x * s + restToP.y * c,
  };

  const jointFactor = 4 * wA * wB;
  const linX = pA.x * wA + pB.x * wB;
  const linY = pA.y * wA + pB.y * wB;
  return {
    x: linX * (1 - jointFactor * 0.74) + volumePreserved.x * (jointFactor * 0.74),
    y: linY * (1 - jointFactor * 0.74) + volumePreserved.y * (jointFactor * 0.74),
  };
}
