/* Canonical Parameter-Driven WebGL2 2.5D Rig Engine Contracts. */

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Mat2D {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

export interface CharacterColorTokens {
  skin: string;
  skinShadow: string;
  cheekBlush: string;
  sclera: string;
  iris: string;
  lip: string;
  hair: string;
  hairHighlight: string;
  hairRibbon: string;
  garmentPrimary: string;
  garmentSecondary: string;
  garmentTrim: string;
  inkSkin: string;
  inkGarment: string;
  footwear: string;
}

export type ExpressionMood = 'serene' | 'joy' | 'focused' | 'tender';

export type ParameterGroup =
  | 'head'
  | 'eyes'
  | 'mouth'
  | 'body'
  | 'arms'
  | 'legs'
  | 'physics'
  | 'optics';

export interface ParameterDef {
  id: ParameterId;
  label: string;
  group: ParameterGroup;
  min: number;
  max: number;
  default: number;
  step: number;
  unit?: string;
}

export type ParameterId =
  | 'ParamBodyYaw'
  | 'ParamBodyPitch'
  | 'ParamBodyRoll'
  | 'ParamBreath'
  | 'ParamHipX'
  | 'ParamHipY'
  | 'ParamHeadYaw'
  | 'ParamHeadPitch'
  | 'ParamHeadRoll'
  | 'ParamEyeLOpen'
  | 'ParamEyeROpen'
  | 'ParamEyeBallX'
  | 'ParamEyeBallY'
  | 'ParamBrowLY'
  | 'ParamBrowRY'
  | 'ParamMouthOpenY'
  | 'ParamMouthForm'
  | 'ParamBlush'
  | 'ParamArmLUpper'
  | 'ParamArmLFore'
  | 'ParamArmRUpper'
  | 'ParamArmRFore'
  | 'ParamLegLUpper'
  | 'ParamLegLFore'
  | 'ParamFootL'
  | 'ParamLegRUpper'
  | 'ParamLegRFore'
  | 'ParamFootR'
  | 'ParamHairBackX'
  | 'ParamHairBackAngle'
  | 'ParamBraidL1'
  | 'ParamBraidL2'
  | 'ParamBraidR1'
  | 'ParamBraidR2'
  | 'ParamSkirtSwayX'
  | 'ParamSkirtFlare'
  | 'ParamLightAngle'
  | 'ParamKeyIntensity'
  | 'ParamRimStrength'
  | 'ParamExplode';

export type ParameterValues = Record<ParameterId, number>;

export interface MotionPoseInput {
  t: number;
  root: {
    x: number;
    y: number;
    rotation: number;
    facing: 'front' | 'left' | 'right' | 'back';
    torso_scale?: number;
    body_yaw?: number;
  };
  joints: Record<string, number>;
  head_yaw?: number;
  head_pitch?: number;
  events?: string[];
  limb_depths?: Partial<Record<'left_arm' | 'right_arm' | 'left_leg' | 'right_leg', number>>;
  hand_gestures?: { left: string; right: string };
}

export interface LayeredRigRestPose {
  hipCenter: Point2D;
  shoulderCenter: Point2D;
  neckPivot: Point2D;
  bakedHeadDegCW: number;
  floorY: number;
  vLeftShoulder: Point2D;
  vLeftElbow: Point2D;
  vLeftWrist: Point2D;
  vLeftHandOrigin: Point2D;
  vRightShoulder: Point2D;
  vRightElbow: Point2D;
  vRightWrist: Point2D;
  vRightHandOrigin: Point2D;
  vLeftHip: Point2D;
  vLeftKnee: Point2D;
  vLeftAnkle: Point2D;
  vRightHip: Point2D;
  vRightKnee: Point2D;
  vRightAnkle: Point2D;
  braidLeftPre: Point2D;
  braidRightPre: Point2D;
  braidLength: number;
  shoulderSocketRadius: number;
}

export interface LayeredRigSelectors {
  hairBack: string;
  skirtBack: string;
  skirtFront: string;
  collarBack: string;
  neckShoulders: string;
  bodice: string;
  accents: string;
  bodiceBack?: string;
  wristStubLeft: string;
  sleeveLeft: string;
  handLeft: string;
  handLeftBack?: string;
  wristStubRight: string;
  sleeveRight: string;
  handRight: string;
  handRightBack?: string;
  legLeft: string;
  legRight: string;
  shoeLeft: string;
  shoeRight: string;
  pelvisContainer: string;
  braidContainer: string;
  braidLeft: string;
  braidRight: string;
  head: string;
}

export interface LayeredRigBounds {
  hairBack: Rect2D;
  pelvis: Rect2D;
  neckCollar: Rect2D;
  bodice: Rect2D;
  head: Rect2D;
  handLeft: Rect2D;
  handRight: Rect2D;
  shoeLeft: Rect2D;
  shoeRight: Rect2D;
  armLeftSleeve: Rect2D;
  armRightSleeve: Rect2D;
  legLeftSkin: Rect2D;
  legRightSkin: Rect2D;
  skirtBack: Rect2D;
  skirtFront: Rect2D;
  braidLeft: Rect2D;
  braidRight: Rect2D;
}

export interface SkirtConfig {
  waistY: number;
  hemBottomY: number;
  restWaistLeftX: number;
  restWaistRightX: number;
  restHemLeftX: number;
  restHemRightX: number;
  thighPad: number;
  hemPad: number;
  swayFactor: number;
  rowsFront: number;
  colsFront: number;
  rowsBack: number;
  colsBack: number;
}

export interface ExpressionConfig {
  leftEyeCenter: Point2D;
  rightEyeCenter: Point2D;
  eyeRx: number;
  eyeRy: number;
  leftCheek: Point2D;
  rightCheek: Point2D;
  mouthCenter: Point2D;
  bakedPivot: Point2D;
  bakedTranslateX: number;
  bakedDegCW: number;
  blinkPeriodSec: number;
}

export interface LayeredRigManifest {
  id: string;
  name: string;
  svgUrl: string;
  svgW: number;
  svgH: number;
  texScale: number;
  colors: CharacterColorTokens;
  rest: LayeredRigRestPose;
  selectors: LayeredRigSelectors;
  bounds: LayeredRigBounds;
  skirt: SkirtConfig;
  expression: ExpressionConfig;
}

export interface CompiledTextureLayer {
  id: string;
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  texW: number;
  texH: number;
}

export interface CompiledRigAssets {
  manifest: LayeredRigManifest;
  hairBack: CompiledTextureLayer;
  pelvis: CompiledTextureLayer;
  neckCollar: CompiledTextureLayer;
  bodice: CompiledTextureLayer;
  bodiceFront: CompiledTextureLayer | null;
  bodiceBack: CompiledTextureLayer | null;
  headBase: CompiledTextureLayer;
  headFace: CompiledTextureLayer;
  headFrontHair: CompiledTextureLayer;
  headEyesSclera: CompiledTextureLayer | null;
  headIrisLeft: CompiledTextureLayer | null;
  headIrisRight: CompiledTextureLayer | null;
  headBrowLeft: CompiledTextureLayer | null;
  headBrowRight: CompiledTextureLayer | null;
  headMouth: CompiledTextureLayer | null;
  handLeft: CompiledTextureLayer;
  handLeftBack: CompiledTextureLayer | null;
  handRight: CompiledTextureLayer;
  handRightBack: CompiledTextureLayer | null;
  shoeLeft: CompiledTextureLayer;
  shoeRight: CompiledTextureLayer;
  armLeftSleeve: CompiledTextureLayer;
  armRightSleeve: CompiledTextureLayer;
  legLeftSkin: CompiledTextureLayer;
  legRightSkin: CompiledTextureLayer;
  skirtBack: CompiledTextureLayer;
  skirtFront: CompiledTextureLayer;
  braidLeft: CompiledTextureLayer;
  braidRight: CompiledTextureLayer;
}

export interface MeshGeometry {
  id: string;
  layer: CompiledTextureLayer;
  /** Interleaved rest/deformed positions in SVG coordinate space [x0, y0, x1, y1, ...] */
  positions: Float32Array;
  /** Normalized texture UVs [u0, v0, u1, v1, ...] */
  uvs: Float32Array;
  indices: Uint16Array;
  zOrder: number;
  opacity: number;
  explodeZ: number;
  shadeWeight: number;
  depthDim: number;
  backBlend: number;
  backTint?: [number, number, number];
  /** Stylized back-surface shader mode: 'hair' adds crown part & satin sheen, 'garment' preserves outlines + tailoring seam/darts, 'garment-simple' preserves outlines + vertical shading without torso darts */
  backMode?: 'none' | 'garment' | 'garment-simple' | 'hair';
  /** Optional additive mask texture layer ID (e.g. eye sclera clips iris) */
  clipRect?: [number, number, number, number];
  /** Optional highlight overlay color [r,g,b,a] used for blush / eyelids */
  solidColor?: [number, number, number, number];
  /** Draw as pure color geometry without texture */
  untextured?: boolean;
  /** True when draw order places it inside WebGL stencil mask */
  stencilRole?: 'none' | 'write' | 'test';
  stencilRef?: number;
}

export interface RigBoneSegment {
  id: string;
  from: Point2D;
  to: Point2D;
  color: string;
}

export interface EvaluatedRigFrame {
  params: ParameterValues;
  meshes: MeshGeometry[];
  bones: RigBoneSegment[];
  groundShadow: { cx: number; cy: number; rx: number; ry: number; alpha: number };
  vertexCount: number;
  triangleCount: number;
  foldedTrianglesFixed: number;
  layerCount: number;
}

export interface ViewportDebugOptions {
  wireframe: boolean;
  showBones: boolean;
  exploded: boolean;
  volume3D: boolean;
  autoLife: boolean;
  autoBreath: boolean;
  autoBlink: boolean;
  gazeFollow: boolean;
  stageBg: 'paper' | 'obsidian' | 'transparent';
}

export interface RenderTelemetry {
  backend: 'webgl2';
  fps: number;
  vertices: number;
  triangles: number;
  layers: number;
  foldedFixed: number;
}
