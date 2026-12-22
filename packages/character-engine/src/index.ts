export { characterRegistry } from './asset/registry';
export { compileLayeredSvgAsset } from './asset/svgAssetCompiler';
export { evaluateRigDeformers } from './core/deformerGraph';
export { driveParametersFromMotionFrame } from './core/motionDriver';
export {
  applyParameterPins,
  clampParameter,
  createAutoLifeState,
  createDefaultParameters,
  EXPRESSION_PRESETS,
  PARAMETER_DEF_MAP,
  PARAMETER_DEFS,
  STANCE_PRESETS,
  stepAutoLife,
  type AutoLifeState,
  type ParameterPinMap,
  type StancePreset,
} from './core/parameterBus';
export { SecondaryPhysicsSolver } from './core/physicsSolver';
export {
  clamp,
  DEG2RAD,
  dist,
  extractPolarRigidFrame,
  hexToRgbNormalized,
  lerp,
  lerpAngleDeg,
  RAD2DEG,
  repairFoldedTriangles,
  rotatePointAround,
  skinPointTwoBoneSE2,
  smoothstep,
  wrapDeg180,
} from './math/transform2d';
export { CharacterRigRuntime, WebGL2RigRenderer } from './render/webgl2Renderer';
export * from './types';
