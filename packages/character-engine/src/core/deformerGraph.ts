import {
  clamp,
  DEG2RAD,
  dist,
  hexToRgbNormalized,
  lerp,
  makeBoneRigidTransform,
  repairFoldedTriangles,
  rotatePointAround,
  skinPointTwoBoneSE2,
  smoothstep,
} from '../math/transform2d';
import type {
  CompiledRigAssets,
  CompiledTextureLayer,
  EvaluatedRigFrame,
  MeshGeometry,
  ParameterValues,
  Point2D,
  RigBoneSegment,
} from '../types/engine';

interface GridResult {
  positions: Float32Array;
  restPositions: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  foldedFixed: number;
}

function buildGridIndices(rows: number, cols: number): Uint16Array {
  const out = new Uint16Array(rows * cols * 6);
  let k = 0;
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i00 = r * stride + c;
      const i10 = i00 + 1;
      const i01 = i00 + stride;
      const i11 = i01 + 1;
      out[k++] = i00;
      out[k++] = i10;
      out[k++] = i11;
      out[k++] = i00;
      out[k++] = i11;
      out[k++] = i01;
    }
  }
  return out;
}

function createDeformedGrid(
  layer: CompiledTextureLayer,
  rows: number,
  cols: number,
  deform: (pt: Point2D, u: number, v: number) => Point2D,
  checkFold = true
): GridResult {
  const count = (rows + 1) * (cols + 1);
  const restPositions = new Float32Array(count * 2);
  const positions = new Float32Array(count * 2);
  const uvs = new Float32Array(count * 2);
  const indices = buildGridIndices(rows, cols);

  let k = 0;
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const ry = layer.y + v * layer.h;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const rx = layer.x + u * layer.w;
      const pt = deform({ x: rx, y: ry }, u, v);
      restPositions[k] = rx;
      restPositions[k + 1] = ry;
      positions[k] = pt.x;
      positions[k + 1] = pt.y;
      uvs[k] = u;
      uvs[k + 1] = v;
      k += 2;
    }
  }

  const foldedFixed = checkFold ? repairFoldedTriangles(restPositions, positions, indices) : 0;
  return { positions, restPositions, uvs, indices, foldedFixed };
}

function createSolidEllipseMesh(
  id: string,
  dummyLayer: CompiledTextureLayer,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: [number, number, number, number],
  zOrder: number,
  explodeZ: number,
  rotDegCW = 0,
  segments = 16
): MeshGeometry {
  const positions = new Float32Array((segments + 1) * 2);
  const uvs = new Float32Array((segments + 1) * 2);
  const indices = new Uint16Array(segments * 3);
  const rad = rotDegCW * DEG2RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  positions[0] = cx;
  positions[1] = cy;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    positions[(i + 1) * 2] = cx + lx * cos - ly * sin;
    positions[(i + 1) * 2 + 1] = cy + lx * sin + ly * cos;
    const next = i + 1 === segments ? 1 : i + 2;
    indices[i * 3] = 0;
    indices[i * 3 + 1] = i + 1;
    indices[i * 3 + 2] = next;
  }

  return {
    id,
    layer: dummyLayer,
    positions,
    uvs,
    indices,
    zOrder,
    opacity: 1,
    explodeZ,
    shadeWeight: 0,
    depthDim: 0,
    backBlend: 0,
    untextured: true,
    solidColor: color,
  };
}

function createSolidRibbonMesh(
  id: string,
  dummyLayer: CompiledTextureLayer,
  points: Point2D[],
  halfWidth: number,
  color: [number, number, number, number],
  zOrder: number,
  explodeZ: number
): MeshGeometry {
  const n = points.length;
  const positions = new Float32Array(n * 4);
  const uvs = new Float32Array(n * 4);
  const indices = new Uint16Array((n - 1) * 6);

  for (let i = 0; i < n; i++) {
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(n - 1, i + 1)];
    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const taper = i === 0 || i === n - 1 ? 0.55 : 1.0;
    const w = halfWidth * taper;
    positions[i * 4] = points[i].x + nx * w;
    positions[i * 4 + 1] = points[i].y + ny * w;
    positions[i * 4 + 2] = points[i].x - nx * w;
    positions[i * 4 + 3] = points[i].y - ny * w;
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[i * 6] = a;
    indices[i * 6 + 1] = b;
    indices[i * 6 + 2] = c;
    indices[i * 6 + 3] = b;
    indices[i * 6 + 4] = d;
    indices[i * 6 + 5] = c;
  }

  return {
    id,
    layer: dummyLayer,
    positions,
    uvs,
    indices,
    zOrder,
    opacity: 1,
    explodeZ,
    shadeWeight: 0,
    depthDim: 0,
    backBlend: 0,
    untextured: true,
    solidColor: color,
  };
}

/**
 * Evaluates a smooth, crease-free 2-bone SE(2) skinned limb mesh using
 * signed projection onto the joint angle bisector plane (`fDir - uDir`).
 * Eliminates the Voronoi `d1 <= d2` kink/zig-zag on bent rest-pose sleeves!
 */
function buildTwoBoneLimbGrid(
  layer: CompiledTextureLayer,
  restA: Point2D,
  restB: Point2D,
  restC: Point2D,
  targetA: Point2D,
  targetB: Point2D,
  targetC: Point2D,
  rows: number,
  cols: number,
  bandPx: number
): GridResult {
  const bone1 = makeBoneRigidTransform(restA, restB, targetA, targetB);
  const bone2 = makeBoneRigidTransform(restB, restC, targetB, targetC);

  const uDx = restA.x - restB.x;
  const uDy = restA.y - restB.y;
  const uLen = Math.hypot(uDx, uDy) || 1;
  const fDx = restC.x - restB.x;
  const fDy = restC.y - restB.y;
  const fLen = Math.hypot(fDx, fDy) || 1;

  // Unit vector pointing smoothly from upper limb toward lower limb across joint B
  const ax = fDx / fLen - uDx / uLen;
  const ay = fDy / fLen - uDy / uLen;
  const aLen = Math.hypot(ax, ay) || 1;
  const dirX = ax / aLen;
  const dirY = ay / aLen;

  return createDeformedGrid(
    layer,
    rows,
    cols,
    (pt) => {
      const signedAlong = (pt.x - restB.x) * dirX + (pt.y - restB.y) * dirY;
      const wB = smoothstep(-bandPx, bandPx, signedAlong);
      return skinPointTwoBoneSE2(pt, bone1, bone2, wB);
    },
    true
  );
}

/**
 * 3-Bone Weighted SE(2) Sleeve Skinning (Torso/Bodice <-> Upper Arm <-> Forearm).
 * Locks the top shoulder & feathered inner bridge cleanly to the bodice while rolling
 * the deltoid and underarm smoothly into the arm rotation without seams or volume collapse.
 */
function buildThreeBoneSleeveGrid(
  layer: CompiledTextureLayer,
  restShoulderCenter: Point2D,
  restA: Point2D,
  restB: Point2D,
  restC: Point2D,
  targetA: Point2D,
  targetB: Point2D,
  targetC: Point2D,
  bodyRollDeg: number,
  mapTorsoFn: (pt: Point2D) => Point2D,
  rows: number,
  cols: number,
  elbowBandPx: number
): GridResult {
  const bone1 = makeBoneRigidTransform(restA, restB, targetA, targetB);
  const bone2 = makeBoneRigidTransform(restB, restC, targetB, targetC);
  const torsoFrame = {
    restPivot: restA,
    targetPivot: targetA,
    deltaRad: bodyRollDeg * DEG2RAD,
    scale: 1,
  };

  const armDx = restB.x - restA.x;
  const armDy = restB.y - restA.y;
  const armLen = Math.hypot(armDx, armDy) || 1;
  const armDirX = armDx / armLen;
  const armDirY = armDy / armLen;

  const acrossDirX = armDirY;
  const acrossDirY = -armDirX;
  const inwardSign =
    acrossDirX * (restShoulderCenter.x - restA.x) + acrossDirY * (restShoulderCenter.y - restA.y) >= 0 ? 1 : -1;

  const uDx = restA.x - restB.x;
  const uDy = restA.y - restB.y;
  const uLen = Math.hypot(uDx, uDy) || 1;
  const fDx = restC.x - restB.x;
  const fDy = restC.y - restB.y;
  const fLen = Math.hypot(fDx, fDy) || 1;
  const bx = fDx / fLen - uDx / uLen;
  const by = fDy / fLen - uDy / uLen;
  const bLen = Math.hypot(bx, by) || 1;
  const elbowDirX = bx / bLen;
  const elbowDirY = by / bLen;

  const restSpan = Math.max(80, dist(restA, restC) + 28);
  const minAlong = -15.0;
  const maxAlong = Math.min(restSpan, dist(restA, restB) + dist(restB, restC) + 18.0);
  const minAcross = inwardSign > 0 ? -19.0 : -21.0;
  const maxAcross = inwardSign > 0 ? 21.0 : 19.0;

  const count = (rows + 1) * (cols + 1);
  const restPositions = new Float32Array(count * 2);
  const positions = new Float32Array(count * 2);
  const uvs = new Float32Array(count * 2);
  const indices = buildGridIndices(rows, cols);

  let k = 0;
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const along = lerp(minAlong, maxAlong, v);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const across = lerp(minAcross, maxAcross, u);
      const rawX = restA.x + along * armDirX + across * acrossDirX;
      const rawY = restA.y + along * armDirY + across * acrossDirY;
      const rx = clamp(rawX, layer.x, layer.x + layer.w);
      const ry = clamp(rawY, layer.y, layer.y + layer.h);
      const pt = { x: rx, y: ry };

      const dx = pt.x - restA.x;
      const dy = pt.y - restA.y;
      const alongArm = dx * armDirX + dy * armDirY;
      const inwardPx = (dx * acrossDirX + dy * acrossDirY) * inwardSign;

      const anchorTaper = 1 - smoothstep(10.0, 28.0, alongArm);
      const anchorCoord = alongArm - Math.max(0, inwardPx) * 0.18 * anchorTaper;
      const wShoulder = smoothstep(-8.0, 78.0, anchorCoord);

      let defPt: Point2D;
      if (wShoulder >= 0.999) {
        const signedElbow = (pt.x - restB.x) * elbowDirX + (pt.y - restB.y) * elbowDirY;
        const wElbow = smoothstep(-elbowBandPx, elbowBandPx, signedElbow);
        defPt = skinPointTwoBoneSE2(pt, bone1, bone2, wElbow);
      } else {
        const se2Shoulder = skinPointTwoBoneSE2(pt, torsoFrame, bone1, wShoulder);
        const torsoPt = mapTorsoFn(pt);
        const rigidTorsoAtA = rotatePointAround(pt, restA, bodyRollDeg);
        const rigidX = rigidTorsoAtA.x + (targetA.x - restA.x);
        const rigidY = rigidTorsoAtA.y + (targetA.y - restA.y);
        const fade = 1 - wShoulder;
        defPt = {
          x: se2Shoulder.x + (torsoPt.x - rigidX) * fade,
          y: se2Shoulder.y + (torsoPt.y - rigidY) * fade,
        };
      }

      restPositions[k] = rx;
      restPositions[k + 1] = ry;
      positions[k] = defPt.x;
      positions[k + 1] = defPt.y;
      uvs[k] = (rx - layer.x) / Math.max(1, layer.w);
      uvs[k + 1] = (ry - layer.y) / Math.max(1, layer.h);
      k += 2;
    }
  }

  const foldedFixed = repairFoldedTriangles(restPositions, positions, indices);
  return { positions, restPositions, uvs, indices, foldedFixed };
}

function makeRigidQuad(
  id: string,
  layer: CompiledTextureLayer,
  mapFn: (p: Point2D) => Point2D,
  zOrder: number,
  explodeZ: number,
  opts?: Partial<Pick<MeshGeometry, 'opacity' | 'shadeWeight' | 'depthDim' | 'backBlend' | 'backTint' | 'backMode' | 'stencilRole' | 'stencilRef'>>
): MeshGeometry {
  const g = createDeformedGrid(layer, 1, 1, mapFn, false);
  return {
    id,
    layer,
    positions: g.positions,
    uvs: g.uvs,
    indices: g.indices,
    zOrder,
    opacity: opts?.opacity ?? 1,
    explodeZ,
    shadeWeight: opts?.shadeWeight ?? 0.55,
    depthDim: opts?.depthDim ?? 0,
    backBlend: opts?.backBlend ?? 0,
    backTint: opts?.backTint,
    backMode: opts?.backMode ?? 'none',
    stencilRole: opts?.stencilRole ?? 'none',
    stencilRef: opts?.stencilRef ?? 0,
  };
}

/**
 * Evaluates Stage 5–7 of the unified frame pipeline:
 *   Parameter Bindings -> Deformer DAG -> SE(2) Skinning -> Seam Glue / Skirt Drape -> Face Rig
 */
export function evaluateRigDeformers(
  assets: CompiledRigAssets,
  params: ParameterValues
): EvaluatedRigFrame {
  const { manifest } = assets;
  const { rest, colors, expression, skirt } = manifest;

  const yawRad = params.ParamBodyYaw * DEG2RAD;
  const cosYaw = Math.cos(yawRad); // +1 front, 0 profile, -1 back
  const sinYaw = Math.sin(yawRad); // +1 right turn, -1 left turn
  const absTurn = Math.abs(sinYaw);
  const backBlend = smoothstep(0.05, -0.45, cosYaw);
  const bodyRoll = params.ParamBodyRoll;
  const breath = params.ParamBreath;
  const headYawNorm = clamp(params.ParamHeadYaw / 30, -1, 1);
  const headPitchNorm = clamp(params.ParamHeadPitch / 25, -1, 1);
  const headRoll = params.ParamHeadRoll;

  // Torso width narrows smoothly down to true profile floor (0.42 instead of cardboard 0.68!)
  const torsoWidthScale = 0.42 + 0.58 * Math.abs(cosYaw);
  const bodyPitchNorm = clamp(params.ParamBodyPitch / 18, -1, 1);
  const bodyPitchScaleY = 1 - Math.abs(bodyPitchNorm) * 0.14;
  const bodyPitchLeanY = Math.max(0, bodyPitchNorm) * 14.0;
  const chestLift = (breath - 0.5) * 3.4;

  // Root hip anchor scaled relative to manifest SVG dimensions (no hardcoded magic viewport px!)
  const hipX = rest.hipCenter.x + params.ParamHipX * (manifest.svgW * 0.14);
  const hipY = rest.hipCenter.y + params.ParamHipY * (manifest.svgH * 0.08);
  const hipTarget: Point2D = { x: hipX, y: hipY };

  // Scapulohumeral Rhythm: raising an arm above horizontal smoothly elevates its clavicle & shoulder corner
  const armRaiseL = clamp((params.ParamArmLUpper - 20) / 145, 0, 1);
  const armRaiseR = clamp((-params.ParamArmRUpper - 20) / 145, 0, 1);
  const shrugOffsetL = { x: armRaiseL * 2.4, y: -armRaiseL * 7.2 };
  const shrugOffsetR = { x: -armRaiseR * 2.4, y: -armRaiseR * 7.2 };

  // Helper to transform torso-space point through roll, pitch bow, yaw foreshortening, clavicle shrug & underarm gusset pull
  const mapTorso = (p: Point2D, localScaleX = torsoWidthScale, applyShrug = true): Point2D => {
    const sx = rest.hipCenter.x + (p.x - rest.hipCenter.x) * localScaleX;
    const upperWeight = p.y < rest.hipCenter.y ? smoothstep(rest.hipCenter.y, rest.shoulderCenter.y, p.y) : 0;
    const sideL = applyShrug ? smoothstep(rest.hipCenter.x, rest.vLeftShoulder.x, p.x) * upperWeight : 0;
    const sideR = applyShrug ? smoothstep(rest.hipCenter.x, rest.vRightShoulder.x, p.x) * upperWeight : 0;
    const armpitBand =
      applyShrug && p.y < rest.hipCenter.y
        ? smoothstep(245, 192, p.y) * smoothstep(144, 186, p.y)
        : 0;
    const armpitL = armpitBand > 0 ? smoothstep(144, 122, p.x) * armpitBand : 0;
    const armpitR = armpitBand > 0 ? smoothstep(176, 198, p.x) * armpitBand : 0;
    const syBase =
      p.y < rest.hipCenter.y
        ? rest.hipCenter.y + (p.y - rest.hipCenter.y) * bodyPitchScaleY + bodyPitchLeanY * upperWeight
        : p.y;
    const sy =
      syBase -
      chestLift * upperWeight +
      shrugOffsetL.y * sideL +
      shrugOffsetR.y * sideR -
      armRaiseL * 6.8 * armpitL -
      armRaiseR * 6.8 * armpitR;
    const shifted = {
      x:
        sx +
        (hipTarget.x - rest.hipCenter.x) +
        shrugOffsetL.x * sideL +
        shrugOffsetR.x * sideR +
        (-armRaiseL * 3.6 * armpitL + armRaiseR * 3.6 * armpitR) * localScaleX,
      y: sy + (hipTarget.y - rest.hipCenter.y),
    };
    return rotatePointAround(shifted, hipTarget, bodyRoll);
  };

  // Compute exact shoulder/neck pivots (shoulders smoothly follow clavicle shrug!)
  const neckTarget = mapTorso(rest.neckPivot, 0.88 + 0.12 * Math.abs(cosYaw), false);
  const vLeftShoulderBase = mapTorso(rest.vLeftShoulder, torsoWidthScale, true);
  const vRightShoulderBase = mapTorso(rest.vRightShoulder, torsoWidthScale, true);
  const vLeftShoulder: Point2D = { x: vLeftShoulderBase.x, y: vLeftShoulderBase.y };
  const vRightShoulder: Point2D = { x: vRightShoulderBase.x, y: vRightShoulderBase.y };

  // Arms driven by forward kinematics relative to rest pose bone vectors
  const armLenLU = dist(rest.vLeftShoulder, rest.vLeftElbow);
  const armLenLF = dist(rest.vLeftElbow, rest.vLeftWrist);
  const restAngLU = Math.atan2(rest.vLeftElbow.y - rest.vLeftShoulder.y, rest.vLeftElbow.x - rest.vLeftShoulder.x);
  const restAngLF = Math.atan2(rest.vLeftWrist.y - rest.vLeftElbow.y, rest.vLeftWrist.x - rest.vLeftElbow.x);
  const targetAngLU = restAngLU + (bodyRoll + params.ParamArmLUpper) * DEG2RAD;
  const targetAngLF = restAngLF + (bodyRoll + params.ParamArmLUpper + params.ParamArmLFore) * DEG2RAD;
  const vLeftElbow: Point2D = {
    x: vLeftShoulder.x + Math.cos(targetAngLU) * armLenLU,
    y: vLeftShoulder.y + Math.sin(targetAngLU) * armLenLU,
  };
  const vLeftWrist: Point2D = {
    x: vLeftElbow.x + Math.cos(targetAngLF) * armLenLF,
    y: vLeftElbow.y + Math.sin(targetAngLF) * armLenLF,
  };

  const armLenRU = dist(rest.vRightShoulder, rest.vRightElbow);
  const armLenRF = dist(rest.vRightElbow, rest.vRightWrist);
  const restAngRU = Math.atan2(rest.vRightElbow.y - rest.vRightShoulder.y, rest.vRightElbow.x - rest.vRightShoulder.x);
  const restAngRF = Math.atan2(rest.vRightWrist.y - rest.vRightElbow.y, rest.vRightWrist.x - rest.vRightElbow.x);
  const targetAngRU = restAngRU + (bodyRoll + params.ParamArmRUpper) * DEG2RAD;
  const targetAngRF = restAngRF + (bodyRoll + params.ParamArmRUpper + params.ParamArmRFore) * DEG2RAD;
  const vRightElbow: Point2D = {
    x: vRightShoulder.x + Math.cos(targetAngRU) * armLenRU,
    y: vRightShoulder.y + Math.sin(targetAngRU) * armLenRU,
  };
  const vRightWrist: Point2D = {
    x: vRightElbow.x + Math.cos(targetAngRF) * armLenRF,
    y: vRightElbow.y + Math.sin(targetAngRF) * armLenRF,
  };

  // Legs with ground locking calculated dynamically from lowest ankle + foot height
  const legScaleX = 0.65 + 0.35 * Math.abs(cosYaw);
  const vLeftHip = mapTorso(rest.vLeftHip, legScaleX);
  const vRightHip = mapTorso(rest.vRightHip, legScaleX);
  const legLenLU = dist(rest.vLeftHip, rest.vLeftKnee);
  const legLenLF = dist(rest.vLeftKnee, rest.vLeftAnkle);
  const legLenRU = dist(rest.vRightHip, rest.vRightKnee);
  const legLenRF = dist(rest.vRightKnee, rest.vRightAnkle);

  const restLegLU = Math.atan2(rest.vLeftKnee.y - rest.vLeftHip.y, rest.vLeftKnee.x - rest.vLeftHip.x);
  const restLegLF = Math.atan2(rest.vLeftAnkle.y - rest.vLeftKnee.y, rest.vLeftAnkle.x - rest.vLeftKnee.x);
  const targetLegLU = restLegLU + (bodyRoll * 0.2 + params.ParamLegLUpper) * DEG2RAD;
  const targetLegLF = restLegLF + (bodyRoll * 0.2 + params.ParamLegLUpper + params.ParamLegLFore) * DEG2RAD;
  const vLeftKneeRaw: Point2D = {
    x: vLeftHip.x + Math.cos(targetLegLU) * legLenLU,
    y: vLeftHip.y + Math.sin(targetLegLU) * legLenLU,
  };
  const vLeftAnkleRaw: Point2D = {
    x: vLeftKneeRaw.x + Math.cos(targetLegLF) * legLenLF,
    y: vLeftKneeRaw.y + Math.sin(targetLegLF) * legLenLF,
  };

  const restLegRU = Math.atan2(rest.vRightKnee.y - rest.vRightHip.y, rest.vRightKnee.x - rest.vRightHip.x);
  const restLegRF = Math.atan2(rest.vRightAnkle.y - rest.vRightKnee.y, rest.vRightAnkle.x - rest.vRightKnee.x);
  const targetLegRU = restLegRU + (bodyRoll * 0.2 + params.ParamLegRUpper) * DEG2RAD;
  const targetLegRF = restLegRF + (bodyRoll * 0.2 + params.ParamLegRUpper + params.ParamLegRFore) * DEG2RAD;
  const vRightKneeRaw: Point2D = {
    x: vRightHip.x + Math.cos(targetLegRU) * legLenRU,
    y: vRightHip.y + Math.sin(targetLegRU) * legLenRU,
  };
  const vRightAnkleRaw: Point2D = {
    x: vRightKneeRaw.x + Math.cos(targetLegRF) * legLenRF,
    y: vRightKneeRaw.y + Math.sin(targetLegRF) * legLenRF,
  };

  // Floor contact grounding lock using actual compiled shoe height bounds
  const shoeLeftBottomOffset = Math.max(12, assets.shoeLeft.y + assets.shoeLeft.h - rest.vLeftAnkle.y);
  const shoeRightBottomOffset = Math.max(12, assets.shoeRight.y + assets.shoeRight.h - rest.vRightAnkle.y);
  const lowestFootY = Math.max(
    vLeftAnkleRaw.y + shoeLeftBottomOffset,
    vRightAnkleRaw.y + shoeRightBottomOffset
  );
  const liftOffset = params.ParamHipY < -0.25 ? Math.max(0, (-0.25 - params.ParamHipY) * 65) : 0;
  const floorDeltaY = rest.floorY - liftOffset - lowestFootY;

  const shiftGround = (p: Point2D): Point2D => ({ x: p.x, y: p.y + floorDeltaY });
  const gHip = shiftGround(hipTarget);
  const gNeck = shiftGround(neckTarget);
  const gLShoulder = shiftGround(vLeftShoulder);
  const gLElbow = shiftGround(vLeftElbow);
  const gLWrist = shiftGround(vLeftWrist);
  const gRShoulder = shiftGround(vRightShoulder);
  const gRElbow = shiftGround(vRightElbow);
  const gRWrist = shiftGround(vRightWrist);
  const gLHip = shiftGround(vLeftHip);
  const gLKnee = shiftGround(vLeftKneeRaw);
  const gLAnkle = shiftGround(vLeftAnkleRaw);
  const gRHip = shiftGround(vRightHip);
  const gRKnee = shiftGround(vRightKneeRaw);
  const gRAnkle = shiftGround(vRightAnkleRaw);

  const mapTorsoG = (p: Point2D, sx = torsoWidthScale): Point2D => shiftGround(mapTorso(p, sx));

  // Un-bake SVG head pre-transform cleanly so head rotates around true upright neck pivot
  const unbakeHead = (p: Point2D): Point2D =>
    rotatePointAround(
      { x: p.x - expression.bakedTranslateX, y: p.y },
      expression.bakedPivot,
      -expression.bakedDegCW
    );

  const totalHeadRoll = bodyRoll * 0.35 + headRoll;
  const headShiftX = sinYaw * 3.0 + headYawNorm * 2.5;
  const headShiftY = -absTurn * 1.4 + headPitchNorm * 2.6 - breath * 1.2;
  const mapHeadRigid = (p: Point2D, parallaxX = 0, parallaxY = 0, scaleX = 1): Point2D => {
    const up = unbakeHead(p);
    const sx = expression.bakedPivot.x + (up.x - expression.bakedPivot.x) * scaleX + parallaxX + headShiftX;
    const sy = up.y + parallaxY + headShiftY;
    const atNeck = {
      x: gNeck.x + (sx - expression.bakedPivot.x),
      y: gNeck.y + (sy - expression.bakedPivot.y),
    };
    return rotatePointAround(atNeck, gNeck, totalHeadRoll);
  };

  // Multi-segment angular pendulum deformation for braids (strictly preserves segment length!)
  const buildBraidGrid = (
    layer: CompiledTextureLayer,
    restRoot: Point2D,
    ang1Deg: number,
    ang2Deg: number,
    sideSign: number
  ): GridResult => {
    const upRoot = unbakeHead(restRoot);
    // In back view, braids originate cleanly from the occipital nape gathers behind the ears
    // rather than floating beside the cheeks like front chest braids.
    const backTuckFactor = smoothstep(0.35, 0.85, backBlend);
    const rootTarget = mapHeadRigid(
      restRoot,
      headYawNorm * 1.6 + sideSign * absTurn * 1.2 - sideSign * backTuckFactor * 5.2,
      backTuckFactor * 9.0
    );
    const totalLen = Math.max(40, layer.h);
    const halfLen = totalLen * 0.5;
    const a1 = (totalHeadRoll + ang1Deg) * DEG2RAD;
    const a2 = (totalHeadRoll + ang1Deg + ang2Deg * 0.85) * DEG2RAD;

    const midTarget: Point2D = {
      x: rootTarget.x - Math.sin(a1) * halfLen,
      y: rootTarget.y + Math.cos(a1) * halfLen,
    };
    const endTarget: Point2D = {
      x: midTarget.x - Math.sin(a2) * halfLen,
      y: midTarget.y + Math.cos(a2) * halfLen,
    };

    const upMid: Point2D = { x: upRoot.x, y: upRoot.y + halfLen };
    const upEnd: Point2D = { x: upRoot.x, y: upRoot.y + totalLen };

    const bone1 = makeBoneRigidTransform(upRoot, upMid, rootTarget, midTarget);
    const bone2 = makeBoneRigidTransform(upMid, upEnd, midTarget, endTarget);

    return createDeformedGrid(layer, 8, 2, (pt) => {
      const upPt = unbakeHead(pt);
      const t = clamp((upPt.y - upRoot.y) / totalLen, 0, 1);
      const wB = smoothstep(0.32, 0.72, t);
      return skinPointTwoBoneSE2(upPt, bone1, bone2, wB);
    });
  };

  // Multi-row skirt drape mesh tracking ACTUAL painted fabric edges (not padded bbox u=0..1!)
  const buildSkirtGrid = (
    layer: CompiledTextureLayer,
    rows: number,
    cols: number,
    isBack: boolean
  ): GridResult => {
    const waistH = Math.max(10, skirt.hemBottomY - skirt.waistY);
    const swayPx = params.ParamSkirtSwayX * 18 * skirt.swayFactor;
    const flare = params.ParamSkirtFlare;
    const kneeRatio = clamp((gLKnee.y - skirt.waistY) / waistH, 0.25, 0.92);

    // Smoothly curved outer leg silhouette X at height tv (ensures bent squat knees never poke through!)
    const sampleOuterLegX = (tv: number, side: 'left' | 'right'): number => {
      const hipPt = side === 'left' ? gLHip : gRHip;
      const kneePt = side === 'left' ? gLKnee : gRKnee;
      const anklePt = side === 'left' ? gLAnkle : gRAnkle;
      const pad = side === 'left' ? -(22 + tv * 14) : 22 + tv * 14;
      const t = clamp(tv, 0, 1);
      const ctrl = lerp(hipPt.x, kneePt.x, 0.5 / Math.max(0.2, kneeRatio));
      const p0 = hipPt.x;
      const p1 = lerp(ctrl, kneePt.x, 0.58);
      const p2 = lerp(kneePt.x, anklePt.x, 0.72);
      const inv = 1 - t;
      const bez = inv * inv * p0 + 2 * inv * t * p1 + t * t * p2;
      const linearKnee =
        t <= kneeRatio
          ? lerp(hipPt.x, kneePt.x, t / Math.max(0.05, kneeRatio))
          : lerp(kneePt.x, anklePt.x, ((t - kneeRatio) / Math.max(0.05, 1 - kneeRatio)) * 0.72);
      const envelopeX =
        side === 'left' ? Math.min(bez, linearKnee) : Math.max(bez, linearKnee);
      const rawX = lerp(bez, envelopeX, 0.72);
      return rawX + pad;
    };

    const restWaistL = mapTorsoG({ x: skirt.restWaistLeftX, y: skirt.waistY }).x;
    const restWaistR = mapTorsoG({ x: skirt.restWaistRightX, y: skirt.waistY }).x;
    const restHemL = mapTorsoG({ x: skirt.restHemLeftX, y: skirt.hemBottomY }).x;
    const restHemR = mapTorsoG({ x: skirt.restHemRightX, y: skirt.hemBottomY }).x;

    return createDeformedGrid(layer, rows, cols, (pt, u) => {
      const tv = clamp((pt.y - skirt.waistY) / waistH, 0, 1);
      const basePos = mapTorsoG(pt, isBack ? torsoWidthScale * 0.96 : torsoWidthScale);

      // Wave propagates downward from waist with increasing inertia at hem
      const wave = tv * tv;
      const flutter = Math.sin(tv * Math.PI * 1.35 + u * Math.PI * 2) * flare * 3.8 * tv;

      // Compute normalized position relative to ACTUAL painted fabric edges at height tv
      const fabricL = lerp(restWaistL, restHemL, tv);
      const fabricR = lerp(restWaistR, restHemR, tv);
      const legL = sampleOuterLegX(tv, 'left');
      const legR = sampleOuterLegX(tv, 'right');

      const wrapWeight = smoothstep(0.02, 0.24, tv);
      const expandL = Math.min(0, legL - fabricL) * wrapWeight;
      const expandR = Math.max(0, legR - fabricR) * wrapWeight;
      const sFabric = clamp((basePos.x - fabricL) / Math.max(12, fabricR - fabricL), 0, 1);
      const wrappedX = basePos.x + lerp(expandL, expandR, sFabric);

      // Flare outward symmetrically around fabric center
      const centerNorm = (sFabric - 0.5) * 2;
      const flareOut = centerNorm * flare * 18 * wave;
      const yawHemShift = (isBack ? -sinYaw : sinYaw) * 7.5 * wave;

      return {
        x: wrappedX + swayPx * wave + flareOut + yawHemShift + flutter,
        y: basePos.y + Math.abs(swayPx) * 0.08 * wave - flare * 4.0 * wave * Math.abs(centerNorm),
      };
    });
  };

  // Continuous Z-Order computed cleanly from sin(BodyYaw) (smooth hysteresis, zero single-frame pop!)
  const leftArmBehind = sinYaw > 0.12 || backBlend > 0.55;
  const rightArmBehind = sinYaw < -0.12 || backBlend > 0.55;
  const backTintHair = hexToRgbNormalized(colors.hair);
  const backTintGarment = hexToRgbNormalized(colors.garmentSecondary);

  const meshes: MeshGeometry[] = [];
  let foldedTrianglesFixed = 0;

  // 1. Hair back (real full sculpted cranium & nape dome; cleanly encloses head/ears in back view!)
  meshes.push(
    makeRigidQuad(
      'hair-back',
      assets.hairBack,
      (p) =>
        rotatePointAround(
          mapHeadRigid(
            p,
            params.ParamHairBackX * 2.2 - headYawNorm * 1.4,
            0,
            backBlend > 0.5 ? lerp(0.98, 1.04, backBlend) : 0.96 + 0.04 * Math.abs(cosYaw)
          ),
          gNeck,
          params.ParamHairBackAngle * 0.12
        ),
      backBlend > 0.5 ? 85 : 10,
      -52,
      { shadeWeight: 0.45, depthDim: backBlend > 0.5 ? 0 : 0.08 }
    )
  );

  // 2. Back skirt (ALWAYS stays below bodice z=56 so waist seam never gets cut across!)
  const sbGrid = buildSkirtGrid(assets.skirtBack, skirt.rowsBack, skirt.colsBack, true);
  foldedTrianglesFixed += sbGrid.foldedFixed;
  meshes.push({
    id: 'skirt-back',
    layer: assets.skirtBack,
    positions: sbGrid.positions,
    uvs: sbGrid.uvs,
    indices: sbGrid.indices,
    zOrder: backBlend > 0.55 ? 48 : 20,
    opacity: 1,
    explodeZ: -38,
    shadeWeight: 0.72,
    depthDim: backBlend > 0.55 ? 0.04 : 0.12,
    backBlend: backBlend * 0.45,
    backMode: 'garment-simple',
    backTint: hexToRgbNormalized(colors.garmentPrimary),
  });

  // 3. Legs (continuous 2-bone SE(2) skinned meshes + polar rigid shoes!)
  const pushLeg = (
    id: string,
    skinLayer: CompiledTextureLayer,
    shoeLayer: CompiledTextureLayer,
    restH: Point2D,
    restK: Point2D,
    restA: Point2D,
    tH: Point2D,
    tK: Point2D,
    tA: Point2D,
    footDeg: number,
    zBase: number,
    explodeZ: number,
    dim: number
  ) => {
    const legGrid = buildTwoBoneLimbGrid(skinLayer, restH, restK, restA, tH, tK, tA, 18, 4, 24);
    foldedTrianglesFixed += legGrid.foldedFixed;
    meshes.push({
      id: `${id}-skin`,
      layer: skinLayer,
      positions: legGrid.positions,
      uvs: legGrid.uvs,
      indices: legGrid.indices,
      zOrder: zBase,
      opacity: 1,
      explodeZ,
      shadeWeight: 0.65,
      depthDim: dim,
      backBlend: 0,
    });
    const shinDelta =
      ((Math.atan2(tA.y - tK.y, tA.x - tK.x) - Math.atan2(restA.y - restK.y, restA.x - restK.x)) * 180) /
      Math.PI;
    meshes.push(
      makeRigidQuad(
        `${id}-shoe`,
        shoeLayer,
        (p) => {
          const rot = rotatePointAround(p, restA, shinDelta * 0.92 + footDeg);
          return { x: rot.x + (tA.x - restA.x), y: rot.y + (tA.y - restA.y) };
        },
        zBase + 1,
        explodeZ + 6,
        { shadeWeight: 0.5, depthDim: dim }
      )
    );
  };

  pushLeg(
    'leg-left',
    assets.legLeftSkin,
    assets.shoeLeft,
    rest.vLeftHip,
    rest.vLeftKnee,
    rest.vLeftAnkle,
    gLHip,
    gLKnee,
    gLAnkle,
    params.ParamFootL,
    sinYaw > 0 ? 28 : 34,
    sinYaw > 0 ? -24 : -14,
    sinYaw > 0 ? 0.1 : 0
  );
  pushLeg(
    'leg-right',
    assets.legRightSkin,
    assets.shoeRight,
    rest.vRightHip,
    rest.vRightKnee,
    rest.vRightAnkle,
    gRHip,
    gRKnee,
    gRAnkle,
    params.ParamFootR,
    sinYaw > 0 ? 34 : 28,
    sinYaw > 0 ? -14 : -24,
    sinYaw > 0 ? 0 : 0.1
  );

  // 4. Pelvis & Neck/Collar
  meshes.push(
    makeRigidQuad('pelvis', assets.pelvis, (p) => mapTorsoG(p, legScaleX), 38, -8, {
      shadeWeight: 0.55,
    })
  );
  meshes.push(
    makeRigidQuad('neck-collar', assets.neckCollar, (p) => mapTorsoG(p, torsoWidthScale * 0.92 + 0.08), 44, 0, {
      shadeWeight: 0.5,
      backBlend: backBlend * 0.65,
      backMode: 'garment-simple',
      backTint: backTintGarment,
    })
  );

  // 5. Front skirt (ALWAYS below bodice z=56!)
  const sfGrid = buildSkirtGrid(assets.skirtFront, skirt.rowsFront, skirt.colsFront, false);
  foldedTrianglesFixed += sfGrid.foldedFixed;
  meshes.push({
    id: 'skirt-front',
    layer: assets.skirtFront,
    positions: sfGrid.positions,
    uvs: sfGrid.uvs,
    indices: sfGrid.indices,
    zOrder: backBlend > 0.55 ? 20 : 48,
    opacity: 1,
    explodeZ: 14,
    shadeWeight: 0.78,
    depthDim: backBlend > 0.55 ? 0.12 : 0,
    backBlend: backBlend * 0.45,
    backMode: 'garment-simple',
    backTint: hexToRgbNormalized(colors.garmentPrimary),
  });

  // 6. Symmetrical bodice shell (8x8 grid tracks underarm gusset elasticity & harmonizes sleeve shading)
  const bodiceGrid = createDeformedGrid(assets.bodice, 8, 8, (p) => mapTorsoG(p, torsoWidthScale), false);
  meshes.push({
    id: 'bodice',
    layer: assets.bodice,
    positions: bodiceGrid.positions,
    uvs: bodiceGrid.uvs,
    indices: bodiceGrid.indices,
    zOrder: 56,
    opacity: 1,
    explodeZ: 22,
    shadeWeight: 0.28,
    depthDim: 0,
    backBlend: 0,
  });

  // 6b. Real front-only diagonal placket & bamboo frog buttons (fades cleanly out when turning away!)
  if (assets.bodiceFront && backBlend < 0.78) {
    const frontAlpha = 1 - smoothstep(0.18, 0.72, backBlend);
    const bfGrid = createDeformedGrid(assets.bodiceFront, 8, 8, (p) => mapTorsoG(p, torsoWidthScale), false);
    meshes.push({
      id: 'bodice-front',
      layer: assets.bodiceFront,
      positions: bfGrid.positions,
      uvs: bfGrid.uvs,
      indices: bfGrid.indices,
      zOrder: 57,
      opacity: frontAlpha,
      explodeZ: 26,
      shadeWeight: 0.22,
      depthDim: 0,
      backBlend: 0,
    });
  }

  // 6c. Real dedicated back tailoring (yoke seam + center-back seam + princess darts)
  if (assets.bodiceBack && backBlend > 0.22) {
    const backAlpha = smoothstep(0.26, 0.78, backBlend);
    const bbGrid = createDeformedGrid(assets.bodiceBack, 8, 8, (p) => mapTorsoG(p, torsoWidthScale), false);
    meshes.push({
      id: 'bodice-back',
      layer: assets.bodiceBack,
      positions: bbGrid.positions,
      uvs: bbGrid.uvs,
      indices: bbGrid.indices,
      zOrder: 57,
      opacity: backAlpha,
      explodeZ: 26,
      shadeWeight: 0.2,
      depthDim: 0,
      backBlend: 0,
    });
  }

  // 7. Seamless 3-bone weighted A-pose arms (torso shoulder bridge + upper arm + forearm + dorsal hand swap!)
  const pushArm = (
    id: string,
    sleeveLayer: CompiledTextureLayer,
    handFrontLayer: CompiledTextureLayer,
    handBackLayer: CompiledTextureLayer | null,
    restS: Point2D,
    restE: Point2D,
    restW: Point2D,
    tS: Point2D,
    tE: Point2D,
    tW: Point2D,
    behind: boolean,
    explodeZ: number
  ) => {
    const zBase = backBlend > 0.5 ? 62 : behind ? 14 : 66;
    const dim = backBlend > 0.5 ? 0 : behind ? 0.12 : 0;
    const armGrid = buildThreeBoneSleeveGrid(
      sleeveLayer,
      rest.shoulderCenter,
      restS,
      restE,
      restW,
      tS,
      tE,
      tW,
      bodyRoll,
      (pt) => mapTorsoG(pt, torsoWidthScale),
      24,
      8,
      22
    );
    foldedTrianglesFixed += armGrid.foldedFixed;
    meshes.push({
      id: `${id}-sleeve`,
      layer: sleeveLayer,
      positions: armGrid.positions,
      uvs: armGrid.uvs,
      indices: armGrid.indices,
      zOrder: zBase,
      opacity: 1,
      explodeZ,
      shadeWeight: 0.22,
      depthDim: dim,
      backBlend: 0,
    });

    const foreDelta =
      ((Math.atan2(tW.y - tE.y, tW.x - tE.x) - Math.atan2(restW.y - restE.y, restW.x - restE.x)) * 180) /
      Math.PI;
    const activeHand = backBlend > 0.5 && handBackLayer ? handBackLayer : handFrontLayer;
    // Lock hand strictly around exact rest wrist pivot
    meshes.push(
      makeRigidQuad(
        `${id}-hand`,
        activeHand,
        (p) => {
          const rot = rotatePointAround(p, restW, foreDelta);
          return { x: rot.x + (tW.x - restW.x), y: rot.y + (tW.y - restW.y) };
        },
        zBase + 1,
        explodeZ + 8,
        { shadeWeight: 0.4, depthDim: dim }
      )
    );
  };

  pushArm(
    'arm-left',
    assets.armLeftSleeve,
    assets.handLeft,
    assets.handLeftBack,
    rest.vLeftShoulder,
    rest.vLeftElbow,
    rest.vLeftWrist,
    gLShoulder,
    gLElbow,
    gLWrist,
    leftArmBehind,
    leftArmBehind ? -44 : 34
  );
  pushArm(
    'arm-right',
    assets.armRightSleeve,
    assets.handRight,
    assets.handRightBack,
    rest.vRightShoulder,
    rest.vRightElbow,
    rest.vRightWrist,
    gRShoulder,
    gRElbow,
    gRWrist,
    rightArmBehind,
    rightArmBehind ? -46 : 36
  );

  // 8. Head base & face & gaze-tracked iris (Stencil masked inside eye sclera!) & REAL extracted brows/mouth
  const faceShiftX = headYawNorm * 3.0 + sinYaw * 1.6;
  const faceShiftY = headPitchNorm * 2.2;
  const headBaseBackTuck = lerp(1.0, 0.89, smoothstep(0.42, 0.9, backBlend));
  meshes.push(
    makeRigidQuad('head-base', assets.headBase, (p) => mapHeadRigid(p, 0, 0, headBaseBackTuck), 74, 42, {
      shadeWeight: 0.6,
      backBlend,
      backMode: 'hair',
      backTint: backTintHair,
    })
  );

  if (backBlend < 0.85) {
    const faceAlpha = 1 - smoothstep(0.45, 0.85, backBlend);
    meshes.push(
      makeRigidQuad('head-face', assets.headFace, (p) => mapHeadRigid(p, faceShiftX * 0.82, faceShiftY * 0.72), 76, 48, {
        shadeWeight: 0.35,
        opacity: faceAlpha,
      })
    );

    // Hardware Stencil eye mask + gaze-tracking irises!
    if (assets.headEyesSclera) {
      meshes.push(
        makeRigidQuad(
          'eyes-sclera-mask',
          assets.headEyesSclera,
          (p) => mapHeadRigid(p, faceShiftX, faceShiftY),
          77,
          50,
          { shadeWeight: 0.0, opacity: faceAlpha, stencilRole: 'write', stencilRef: 1 }
        )
      );
    }

    const gazeX = params.ParamEyeBallX * 1.9;
    const gazeY = params.ParamEyeBallY * 1.2;
    if (assets.headIrisLeft && params.ParamEyeLOpen > 0.25) {
      meshes.push(
        makeRigidQuad(
          'iris-left',
          assets.headIrisLeft,
          (p) => mapHeadRigid(p, faceShiftX + gazeX, faceShiftY + gazeY),
          78,
          52,
          {
            shadeWeight: 0,
            opacity: faceAlpha * smoothstep(0.25, 0.55, params.ParamEyeLOpen),
            stencilRole: assets.headEyesSclera ? 'test' : 'none',
            stencilRef: 1,
          }
        )
      );
    }
    if (assets.headIrisRight && params.ParamEyeROpen > 0.25) {
      meshes.push(
        makeRigidQuad(
          'iris-right',
          assets.headIrisRight,
          (p) => mapHeadRigid(p, faceShiftX + gazeX, faceShiftY + gazeY),
          78,
          52,
          {
            shadeWeight: 0,
            opacity: faceAlpha * smoothstep(0.25, 0.55, params.ParamEyeROpen),
            stencilRole: assets.headEyesSclera ? 'test' : 'none',
            stencilRef: 1,
          }
        )
      );
    }

    // Animated Blush
    const skinRgb = hexToRgbNormalized(colors.skin);
    const blushRgb = hexToRgbNormalized(colors.cheekBlush);
    const inkRgb = hexToRgbNormalized(colors.inkGarment);
    const lipRgb = hexToRgbNormalized(colors.lip);

    if (params.ParamBlush > 0.03) {
      const lCheek = mapHeadRigid(expression.leftCheek, faceShiftX, faceShiftY);
      const rCheek = mapHeadRigid(expression.rightCheek, faceShiftX, faceShiftY);
      meshes.push(
        createSolidEllipseMesh('blush-left', assets.headBase, lCheek.x, lCheek.y, 7.2, 3.6, [...blushRgb, params.ParamBlush * 0.36 * faceAlpha], 79, 53, totalHeadRoll)
      );
      meshes.push(
        createSolidEllipseMesh('blush-right', assets.headBase, rCheek.x, rCheek.y, 7.2, 3.6, [...blushRgb, params.ParamBlush * 0.36 * faceAlpha], 79, 53, totalHeadRoll)
      );
    }

    // Real animated Eyelid shutter covering full horizontal eye span (zero white corner slivers!)
    const drawEyelid = (
      side: 'left' | 'right',
      restEye: Point2D,
      openAmount: number
    ) => {
      const close = clamp(1 - openAmount, 0, 1);
      if (close < 0.08) return;
      const ePt = mapHeadRigid(restEye, faceShiftX, faceShiftY);
      const lidAlpha = smoothstep(0.08, 0.42, close) * faceAlpha;
      // Wide skin shutter cleanly covers sclera & static lash corners from top-down
      meshes.push(
        createSolidEllipseMesh(
          `eyelid-${side}`,
          assets.headBase,
          ePt.x,
          ePt.y - (1 - close) * 1.9,
          expression.eyeRx + 1.6,
          expression.eyeRy * (0.45 + close * 1.05),
          [...skinRgb, lidAlpha],
          80,
          54,
          totalHeadRoll
        )
      );
      // Closed lash arc rendered cleanly along lower lid edge
      const curveDir = params.ParamMouthForm > 0.5 ? -1 : 1;
      const arcPts: Point2D[] = [];
      for (let i = 0; i <= 6; i++) {
        const u = i / 6;
        const lx = (u - 0.5) * (expression.eyeRx + 0.6) * 2.0;
        const ly = Math.sin(u * Math.PI) * (expression.eyeRy * 0.72 * close * curveDir);
        arcPts.push(
          rotatePointAround({ x: ePt.x + lx, y: ePt.y + ly + 0.4 * close }, ePt, totalHeadRoll)
        );
      }
      meshes.push(
        createSolidRibbonMesh(
          `lash-${side}`,
          assets.headBase,
          arcPts,
          0.95,
          [...inkRgb, smoothstep(0.18, 0.55, close) * faceAlpha],
          81,
          55
        )
      );
    };
    drawEyelid('left', expression.leftEyeCenter, params.ParamEyeLOpen);
    drawEyelid('right', expression.rightEyeCenter, params.ParamEyeROpen);

    // Real extracted SVG Eyebrows (ZERO duplicate ribbons!)
    if (assets.headBrowLeft) {
      meshes.push(
        makeRigidQuad(
          'brow-left',
          assets.headBrowLeft,
          (p) => mapHeadRigid(p, faceShiftX, faceShiftY - params.ParamBrowLY * 2.8),
          81.5,
          56,
          { shadeWeight: 0, opacity: faceAlpha }
        )
      );
    }
    if (assets.headBrowRight) {
      meshes.push(
        makeRigidQuad(
          'brow-right',
          assets.headBrowRight,
          (p) => mapHeadRigid(p, faceShiftX, faceShiftY - params.ParamBrowRY * 2.8),
          81.5,
          56,
          { shadeWeight: 0, opacity: faceAlpha }
        )
      );
    }

    // Real extracted SVG Mouth (smoothly scales vertically around mouthCenter — ZERO duplicate mouth!)
    if (assets.headMouth) {
      const mCenter = expression.mouthCenter;
      const mouthScaleY = 0.55 + clamp(params.ParamMouthOpenY * 0.9, 0, 1.0);
      meshes.push(
        makeRigidQuad(
          'mouth-svg',
          assets.headMouth,
          (p) => {
            const sy = mCenter.y + (p.y - mCenter.y) * mouthScaleY;
            const smileOffset = -params.ParamMouthForm * 0.8;
            return mapHeadRigid({ x: p.x, y: sy + smileOffset }, faceShiftX, faceShiftY);
          },
          81,
          55,
          { shadeWeight: 0, opacity: faceAlpha }
        )
      );
    } else if (params.ParamMouthOpenY > 0.08) {
      const mPt = mapHeadRigid(expression.mouthCenter, faceShiftX, faceShiftY);
      meshes.push(
        createSolidEllipseMesh(
          'mouth-cavity',
          assets.headBase,
          mPt.x,
          mPt.y + 0.5,
          4.6 + params.ParamMouthForm * 1.6,
          0.6 + params.ParamMouthOpenY * 3.8,
          [...lipRgb, 0.86 * faceAlpha],
          80.5,
          54,
          totalHeadRoll
        )
      );
    }
  }

  // 9. Front hair crown (synced tightly over forehead; fades smoothly out when viewed from behind)
  if (backBlend < 0.88) {
    const frontHairAlpha = 1 - smoothstep(0.38, 0.88, backBlend);
    meshes.push(
      makeRigidQuad(
        'head-front-hair',
        assets.headFrontHair,
        (p) => mapHeadRigid(p, faceShiftX * 0.45, faceShiftY * 0.25),
        84,
        62,
        { shadeWeight: 0.55, opacity: frontHairAlpha, backBlend: backBlend * 0.4, backMode: 'hair', backTint: backTintHair }
      )
    );
  }

  // 10. Multi-segment pendulum twin braids (rigid arc preservation!)
  const bLGrid = buildBraidGrid(assets.braidLeft, rest.braidLeftPre, params.ParamBraidL1, params.ParamBraidL2, -1);
  const bRGrid = buildBraidGrid(assets.braidRight, rest.braidRightPre, params.ParamBraidR1, params.ParamBraidR2, 1);
  foldedTrianglesFixed += bLGrid.foldedFixed + bRGrid.foldedFixed;
  meshes.push({
    id: 'braid-left',
    layer: assets.braidLeft,
    positions: bLGrid.positions,
    uvs: bLGrid.uvs,
    indices: bLGrid.indices,
    zOrder: backBlend > 0.55 ? 68 : 86,
    opacity: 1,
    explodeZ: 68,
    shadeWeight: 0.4,
    depthDim: 0,
    backBlend: 0,
  });
  meshes.push({
    id: 'braid-right',
    layer: assets.braidRight,
    positions: bRGrid.positions,
    uvs: bRGrid.uvs,
    indices: bRGrid.indices,
    zOrder: backBlend > 0.55 ? 68 : 86,
    opacity: 1,
    explodeZ: 72,
    shadeWeight: 0.4,
    depthDim: 0,
    backBlend: 0,
  });

  meshes.sort((a, b) => a.zOrder - b.zOrder);

  // Bone overlay segments (for Bones debug mode)
  const headTip = mapHeadRigid({ x: expression.bakedPivot.x, y: expression.bakedPivot.y - 44 });
  const bones: RigBoneSegment[] = [
    { id: 'spine', from: gHip, to: gNeck, color: '#5280FF' },
    { id: 'head', from: gNeck, to: headTip, color: '#7AA2FF' },
    { id: 'sh-l', from: gNeck, to: gLShoulder, color: '#38BDF8' },
    { id: 'sh-r', from: gNeck, to: gRShoulder, color: '#38BDF8' },
    { id: 'arm-lu', from: gLShoulder, to: gLElbow, color: '#F59E0B' },
    { id: 'arm-lf', from: gLElbow, to: gLWrist, color: '#FBBF24' },
    { id: 'arm-ru', from: gRShoulder, to: gRElbow, color: '#F59E0B' },
    { id: 'arm-rf', from: gRElbow, to: gRWrist, color: '#FBBF24' },
    { id: 'hip-l', from: gHip, to: gLHip, color: '#10B981' },
    { id: 'hip-r', from: gHip, to: gRHip, color: '#10B981' },
    { id: 'leg-lu', from: gLHip, to: gLKnee, color: '#34D399' },
    { id: 'leg-lf', from: gLKnee, to: gLAnkle, color: '#6EE7B7' },
    { id: 'leg-ru', from: gRHip, to: gRKnee, color: '#34D399' },
    { id: 'leg-rf', from: gRKnee, to: gRAnkle, color: '#6EE7B7' },
  ];

  // Aggregate mesh telemetry
  let vertexCount = 0;
  let triangleCount = 0;
  for (const m of meshes) {
    vertexCount += m.positions.length / 2;
    triangleCount += m.indices.length / 3;
  }

  return {
    params: { ...params },
    meshes,
    bones,
    groundShadow: {
      cx: (gLAnkle.x + gRAnkle.x) * 0.5,
      cy: rest.floorY + 2,
      rx: Math.max(38, Math.abs(gRAnkle.x - gLAnkle.x) * 0.65 + 26) * (1 - liftOffset * 0.005),
      ry: 10.5 * (1 - liftOffset * 0.004),
      alpha: clamp(0.24 - liftOffset * 0.0025, 0.06, 0.28),
    },
    vertexCount,
    triangleCount,
    foldedTrianglesFixed,
    layerCount: meshes.length,
  };
}
