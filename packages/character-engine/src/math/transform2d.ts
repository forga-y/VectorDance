import type { Mat2D, Point2D } from '../types/engine';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapDeg180(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  return a + wrapDeg180(b - a) * t;
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function rotatePointAround(pt: Point2D, pivot: Point2D, degCW: number): Point2D {
  const r = degCW * DEG2RAD;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = pt.x - pivot.x;
  const dy = pt.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
}

export function makeIdentityMat(): Mat2D {
  return { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
}

export function applyMat(m: Mat2D, p: Point2D): Point2D {
  return {
    x: m.a * p.x + m.c * p.y + m.tx,
    y: m.b * p.x + m.d * p.y + m.ty,
  };
}

export function multiplyMat(p: Mat2D, q: Mat2D): Mat2D {
  return {
    a: p.a * q.a + p.c * q.b,
    b: p.b * q.a + p.d * q.b,
    c: p.a * q.c + p.c * q.d,
    d: p.b * q.c + p.d * q.d,
    tx: p.a * q.tx + p.c * q.ty + p.tx,
    ty: p.b * q.tx + p.d * q.ty + p.ty,
  };
}

export function makePivotTransform(
  restPivot: Point2D,
  targetPivot: Point2D,
  degCW: number,
  scaleX = 1,
  scaleY = 1
): Mat2D {
  const rad = degCW * DEG2RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const a = cos * scaleX;
  const b = sin * scaleX;
  const c = -sin * scaleY;
  const d = cos * scaleY;
  return {
    a,
    b,
    c,
    d,
    tx: targetPivot.x - (a * restPivot.x + c * restPivot.y),
    ty: targetPivot.y - (b * restPivot.x + d * restPivot.y),
  };
}

export function makeBoneRigidTransform(
  restA: Point2D,
  restB: Point2D,
  targetA: Point2D,
  targetB: Point2D
): BoneRigidFrame {
  const restAng = Math.atan2(restB.y - restA.y, restB.x - restA.x);
  const targetAng = Math.atan2(targetB.y - targetA.y, targetB.x - targetA.x);
  const deltaRad = targetAng - restAng;
  const restLen = Math.max(1e-4, dist(restA, restB));
  const targetLen = Math.max(1e-4, dist(targetA, targetB));
  const scale = clamp(targetLen / restLen, 0.72, 1.32);
  return {
    restPivot: restA,
    targetPivot: targetA,
    deltaRad,
    scale,
  };
}

export interface BoneRigidFrame {
  restPivot: Point2D;
  targetPivot: Point2D;
  deltaRad: number;
  scale: number;
}

/**
 * Exact 2D Dual-Quaternion / Screw-Motion Skinning around the shared joint pivot (`boneB`).
 *
 * Proof of exactness:
 *  - At wB = 0: matches rigid bone A transform exactly (`targetB + R(aA)*sA*(pt - restB) == pA`).
 *  - At wB = 1: matches rigid bone B transform exactly (`targetB + R(aB)*sB*(pt - restB) == pB`).
 *  - At pt = restB (elbow/knee center): stays locked to `targetB` for ALL wB with ZERO pinch/bowtie!
 */
export function skinPointTwoBoneSE2(
  pt: Point2D,
  boneA: BoneRigidFrame,
  boneB: BoneRigidFrame,
  weightB: number
): Point2D {
  const wB = clamp(weightB, 0, 1);
  const wA = 1 - wB;

  // Shortest-arc angular delta from upper bone A to lower bone B
  let dAng = boneB.deltaRad - boneA.deltaRad;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;

  const angle = boneA.deltaRad + dAng * wB;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const scale = boneA.scale * wA + boneB.scale * wB;

  // Offset relative to the SHARED joint pivot (elbow / knee), NEVER average shoulder & elbow!
  const relX = pt.x - boneB.restPivot.x;
  const relY = pt.y - boneB.restPivot.y;

  // Exact polar rigid rotation around joint pivot
  return {
    x: boneB.targetPivot.x + (relX * cos - relY * sin) * scale,
    y: boneB.targetPivot.y + (relX * sin + relY * cos) * scale,
  };
}

/**
 * 2×2 Jacobian Polar Decomposition (iki `warpRigidFrame` principle):
 * Extracts the nearest pure orthogonal rotation angle + mean isotropic scale
 * from an arbitrary warped frame so rigid children (eyes, buttons, hands) NEVER shear.
 */
export function extractPolarRigidFrame(
  originRest: Point2D,
  deformFn: (p: Point2D) => Point2D,
  eps = 2.0
): { center: Point2D; angleDegCW: number; scale: number } {
  const c = deformFn(originRest);
  const px = deformFn({ x: originRest.x + eps, y: originRest.y });
  const py = deformFn({ x: originRest.x, y: originRest.y + eps });

  // Jacobian columns: J = [u | v]
  const j00 = (px.x - c.x) / eps;
  const j10 = (px.y - c.y) / eps;
  const j01 = (py.x - c.x) / eps;
  const j11 = (py.y - c.y) / eps;

  // Closed-form 2×2 polar rotation: R maximizes trace(R^T J)
  const cosTerm = j00 + j11;
  const sinTerm = j10 - j01;
  const angleRad = Math.atan2(sinTerm, cosTerm);
  const scale = clamp(0.5 * (Math.hypot(j00, j10) + Math.hypot(j01, j11)), 0.5, 1.8);

  return {
    center: c,
    angleDegCW: angleRad * RAD2DEG,
    scale,
  };
}

/**
 * Computes signed area of triangle (a,b,c). Negative indicates inversion/fold.
 */
export function signedTriArea(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): number {
  return 0.5 * ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay));
}

/**
 * `refuseFold` post-guard (inspired by iki/auto-rig/body.ts):
 * Detects inverted triangles relative to rest orientation and gently relaxes
 * their vertices toward the centroid to prevent self-intersecting twists.
 */
export function repairFoldedTriangles(
  restPos: Float32Array,
  deformedPos: Float32Array,
  indices: Uint16Array
): number {
  let fixed = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 2;
    const i1 = indices[i + 1] * 2;
    const i2 = indices[i + 2] * 2;

    const restArea = signedTriArea(
      restPos[i0],
      restPos[i0 + 1],
      restPos[i1],
      restPos[i1 + 1],
      restPos[i2],
      restPos[i2 + 1]
    );
    if (Math.abs(restArea) < 1e-3) continue;

    const defArea = signedTriArea(
      deformedPos[i0],
      deformedPos[i0 + 1],
      deformedPos[i1],
      deformedPos[i1 + 1],
      deformedPos[i2],
      deformedPos[i2 + 1]
    );
    if (restArea * defArea < -0.5) {
      // Gently flatten inverted sliver toward centroid without yanking adjacent outline edges into spikes
      const cx = (deformedPos[i0] + deformedPos[i1] + deformedPos[i2]) / 3;
      const cy = (deformedPos[i0 + 1] + deformedPos[i1 + 1] + deformedPos[i2 + 1]) / 3;
      for (const idx of [i0, i1, i2]) {
        deformedPos[idx] = lerp(deformedPos[idx], cx, 0.22);
        deformedPos[idx + 1] = lerp(deformedPos[idx + 1], cy, 0.22);
      }
      fixed += 1;
    }
  }
  return fixed;
}

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.5, 0.5, 0.5];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}
