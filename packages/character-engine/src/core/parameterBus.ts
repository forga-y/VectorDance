import { clamp } from '../math/transform2d';
import type {
  ExpressionMood,
  ParameterDef,
  ParameterId,
  ParameterValues,
} from '../types/engine';

/**
 * Canonical Live2D-style Parameter Bus Registry.
 * Every motion source, expression preset, auto-life loop, physics chain,
 * and manual Inspector pin reads/writes through this single typed contract.
 */
export const PARAMETER_DEFS: ParameterDef[] = [
  // HEAD
  { id: 'ParamHeadYaw', label: '头部左右', group: 'head', min: -30, max: 30, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamHeadPitch', label: '头部俯仰', group: 'head', min: -25, max: 25, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamHeadRoll', label: '头部倾斜', group: 'head', min: -30, max: 30, default: 0, step: 0.5, unit: '°' },

  // EYES & BROWS
  { id: 'ParamEyeLOpen', label: '左眼开合', group: 'eyes', min: 0, max: 1, default: 1, step: 0.01 },
  { id: 'ParamEyeROpen', label: '右眼开合', group: 'eyes', min: 0, max: 1, default: 1, step: 0.01 },
  { id: 'ParamEyeBallX', label: '视线左右', group: 'eyes', min: -1, max: 1, default: 0, step: 0.02 },
  { id: 'ParamEyeBallY', label: '视线上下', group: 'eyes', min: -1, max: 1, default: 0, step: 0.02 },
  { id: 'ParamBrowLY', label: '左眉高低', group: 'eyes', min: -1, max: 1, default: 0, step: 0.02 },
  { id: 'ParamBrowRY', label: '右眉高低', group: 'eyes', min: -1, max: 1, default: 0, step: 0.02 },

  // MOUTH & FACE
  { id: 'ParamMouthOpenY', label: '嘴部开合', group: 'mouth', min: 0, max: 1, default: 0, step: 0.01 },
  { id: 'ParamMouthForm', label: '嘴角笑意', group: 'mouth', min: -1, max: 1, default: 0.15, step: 0.02 },
  { id: 'ParamBlush', label: '颊彩红晕', group: 'mouth', min: 0, max: 1, default: 0.18, step: 0.02 },

  // BODY
  { id: 'ParamBodyYaw', label: '身体转身', group: 'body', min: -180, max: 180, default: 0, step: 1, unit: '°' },
  { id: 'ParamBodyPitch', label: '身体俯仰', group: 'body', min: -18, max: 18, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamBodyRoll', label: '身体倾斜', group: 'body', min: -30, max: 30, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamBreath', label: '呼吸起伏', group: 'body', min: 0, max: 1, default: 0.5, step: 0.01 },
  { id: 'ParamHipX', label: '重心 X', group: 'body', min: -1, max: 1, default: 0, step: 0.01 },
  { id: 'ParamHipY', label: '重心 Y', group: 'body', min: -1, max: 1, default: 0, step: 0.01 },

  // ARMS
  { id: 'ParamArmLUpper', label: '左大臂', group: 'arms', min: -165, max: 165, default: 0, step: 1, unit: '°' },
  { id: 'ParamArmLFore', label: '左小臂', group: 'arms', min: -145, max: 145, default: 0, step: 1, unit: '°' },
  { id: 'ParamArmRUpper', label: '右大臂', group: 'arms', min: -165, max: 165, default: 0, step: 1, unit: '°' },
  { id: 'ParamArmRFore', label: '右小臂', group: 'arms', min: -145, max: 145, default: 0, step: 1, unit: '°' },

  // LEGS
  { id: 'ParamLegLUpper', label: '左大腿', group: 'legs', min: -115, max: 115, default: 0, step: 1, unit: '°' },
  { id: 'ParamLegLFore', label: '左小腿', group: 'legs', min: -135, max: 135, default: 0, step: 1, unit: '°' },
  { id: 'ParamFootL', label: '左脚踝', group: 'legs', min: -45, max: 45, default: 0, step: 1, unit: '°' },
  { id: 'ParamLegRUpper', label: '右大腿', group: 'legs', min: -115, max: 115, default: 0, step: 1, unit: '°' },
  { id: 'ParamLegRFore', label: '右小腿', group: 'legs', min: -135, max: 135, default: 0, step: 1, unit: '°' },
  { id: 'ParamFootR', label: '右脚踝', group: 'legs', min: -45, max: 45, default: 0, step: 1, unit: '°' },

  // PHYSICS (driven by 120Hz MultiPendulumChain solver unless pinned!)
  { id: 'ParamHairBackX', label: '后发位移', group: 'physics', min: -1, max: 1, default: 0, step: 0.01 },
  { id: 'ParamHairBackAngle', label: '后发摆角', group: 'physics', min: -25, max: 25, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamBraidL1', label: '左辫上段', group: 'physics', min: -35, max: 35, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamBraidL2', label: '左辫下段', group: 'physics', min: -45, max: 45, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamBraidR1', label: '右辫上段', group: 'physics', min: -35, max: 35, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamBraidR2', label: '右辫下段', group: 'physics', min: -45, max: 45, default: 0, step: 0.5, unit: '°' },
  { id: 'ParamSkirtSwayX', label: '裙摆飘移', group: 'physics', min: -1, max: 1, default: 0, step: 0.01 },
  { id: 'ParamSkirtFlare', label: '裙摆展开', group: 'physics', min: -0.4, max: 1, default: 0, step: 0.01 },

  // OPTICS & DEBUG
  { id: 'ParamLightAngle', label: '主光角度', group: 'optics', min: -180, max: 180, default: -35, step: 1, unit: '°' },
  { id: 'ParamKeyIntensity', label: '主光强度', group: 'optics', min: 0, max: 1.5, default: 0.85, step: 0.02 },
  { id: 'ParamRimStrength', label: '边缘轮廓光', group: 'optics', min: 0, max: 1.5, default: 0.6, step: 0.02 },
  { id: 'ParamExplode', label: '图层拆解距', group: 'optics', min: 0, max: 1, default: 0, step: 0.02 },
];

export const PARAMETER_DEF_MAP: Record<ParameterId, ParameterDef> = PARAMETER_DEFS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<ParameterId, ParameterDef>
);

export function createDefaultParameters(): ParameterValues {
  const out = {} as ParameterValues;
  for (const def of PARAMETER_DEFS) {
    out[def.id] = def.default;
  }
  return out;
}

export function clampParameter(id: ParameterId, val: number): number {
  const def = PARAMETER_DEF_MAP[id];
  if (!def) return val;
  return clamp(val, def.min, def.max);
}

export const EXPRESSION_PRESETS: Record<ExpressionMood, Partial<ParameterValues>> = {
  serene: {
    ParamEyeLOpen: 1.0,
    ParamEyeROpen: 1.0,
    ParamBrowLY: 0.0,
    ParamBrowRY: 0.0,
    ParamMouthOpenY: 0.0,
    ParamMouthForm: 0.15,
    ParamBlush: 0.14,
  },
  joy: {
    ParamEyeLOpen: 0.86,
    ParamEyeROpen: 0.86,
    ParamBrowLY: 0.45,
    ParamBrowRY: 0.45,
    ParamMouthOpenY: 0.36,
    ParamMouthForm: 0.9,
    ParamBlush: 0.58,
  },
  focused: {
    ParamEyeLOpen: 0.92,
    ParamEyeROpen: 0.92,
    ParamBrowLY: -0.38,
    ParamBrowRY: -0.38,
    ParamMouthOpenY: 0.04,
    ParamMouthForm: -0.15,
    ParamBlush: 0.08,
  },
  tender: {
    ParamEyeLOpen: 0.82,
    ParamEyeROpen: 0.82,
    ParamBrowLY: 0.25,
    ParamBrowRY: 0.25,
    ParamMouthOpenY: 0.12,
    ParamMouthForm: 0.55,
    ParamBlush: 0.42,
  },
};

export interface StancePreset {
  id: string;
  label: string;
  overrides: Partial<ParameterValues>;
}

/**
 * Multi-parameter coordinated stance/action presets (Live2D / Kinetic2D pattern).
 * Adjusting a single action preset simultaneously drives 6–12 coupled parameters.
 */
export const STANCE_PRESETS: StancePreset[] = [
  {
    id: 'neutral',
    label: '待机呼吸',
    overrides: {
      ParamBodyYaw: 0,
      ParamBodyRoll: 0,
      ParamHeadYaw: 0,
      ParamHeadPitch: 0,
      ParamHeadRoll: 0,
      ParamArmLUpper: 0,
      ParamArmLFore: 0,
      ParamArmRUpper: 0,
      ParamArmRFore: 0,
    },
  },
  {
    id: 'profile_l',
    label: '左转 3/4',
    overrides: {
      ParamBodyYaw: -52,
      ParamBodyRoll: -4,
      ParamHeadYaw: -22,
      ParamHeadPitch: -4,
      ParamHeadRoll: -6,
      ParamEyeBallX: 0.28,
      ParamArmLUpper: -12,
      ParamArmRUpper: 18,
    },
  },
  {
    id: 'profile_r',
    label: '右转 3/4',
    overrides: {
      ParamBodyYaw: 52,
      ParamBodyRoll: 4,
      ParamHeadYaw: 22,
      ParamHeadPitch: -3,
      ParamHeadRoll: 6,
      ParamEyeBallX: -0.28,
      ParamArmLUpper: -18,
      ParamArmRUpper: 14,
    },
  },
  {
    id: 'back_turn',
    label: '回眸转身',
    overrides: {
      ParamBodyYaw: 148,
      ParamBodyRoll: 5,
      ParamHeadYaw: -26,
      ParamHeadPitch: -4,
      ParamHeadRoll: -8,
      ParamEyeBallX: -0.55,
      ParamSkirtFlare: 0.42,
    },
  },
  {
    id: 'wave',
    label: '举手致意',
    overrides: {
      ParamBodyYaw: 14,
      ParamBodyRoll: -4,
      ParamHeadYaw: -8,
      ParamHeadPitch: -5,
      ParamHeadRoll: 7,
      ParamArmRUpper: -118,
      ParamArmRFore: -38,
      ParamArmLUpper: 10,
      ParamMouthOpenY: 0.35,
      ParamMouthForm: 0.85,
      ParamBlush: 0.45,
    },
  },
  {
    id: 'bow',
    label: '轻盈施礼',
    overrides: {
      ParamBodyYaw: -8,
      ParamBodyPitch: 12,
      ParamBodyRoll: 0,
      ParamHeadYaw: 0,
      ParamHeadPitch: 14,
      ParamEyeLOpen: 0.35,
      ParamEyeROpen: 0.35,
      ParamArmLUpper: 18,
      ParamArmLFore: 40,
      ParamArmRUpper: -22,
      ParamArmRFore: -35,
      ParamSkirtFlare: 0.25,
    },
  },
];

export type ParameterPinMap = Partial<Record<ParameterId, number>>;

export interface AutoLifeState {
  blinkTimer: number;
  nextBlinkAt: number;
  blinkPhase: number;
  gazeTargetX: number;
  gazeTargetY: number;
  gazeX: number;
  gazeY: number;
}

export function createAutoLifeState(): AutoLifeState {
  return {
    blinkTimer: 0,
    nextBlinkAt: 3.1,
    blinkPhase: -1,
    gazeTargetX: 0,
    gazeTargetY: 0,
    gazeX: 0,
    gazeY: 0,
  };
}

/**
 * Deterministic auto-life step (breath wave + natural blink + smooth gaze follow).
 */
export function stepAutoLife(
  params: ParameterValues,
  state: AutoLifeState,
  elapsedSec: number,
  dt: number,
  opts: { autoBreath: boolean; autoBlink: boolean; gazeFollow: boolean; mood?: ExpressionMood }
): void {
  // Smooth mood defaults as gentle base expression
  if (opts.mood) {
    const preset = EXPRESSION_PRESETS[opts.mood];
    for (const key of Object.keys(preset) as ParameterId[]) {
      const target = preset[key];
      if (target !== undefined) {
        params[key] = target;
      }
    }
  }

  // Breath cycle (~0.27 Hz editorial calm breathing)
  if (opts.autoBreath) {
    const breathWave = 0.5 + 0.5 * Math.sin(elapsedSec * 1.72);
    params.ParamBreath = clamp(breathWave, 0, 1);
    params.ParamHeadPitch += (breathWave - 0.5) * 1.8;
    params.ParamBodyRoll += Math.sin(elapsedSec * 0.86) * 0.9;
  }

  // Natural blink with randomized inter-blink interval
  if (opts.autoBlink) {
    state.blinkTimer += dt;
    if (state.blinkPhase < 0 && state.blinkTimer >= state.nextBlinkAt) {
      state.blinkPhase = 0;
      state.blinkTimer = 0;
      // Deterministic pseudo-variation avoiding jittery Math.random inside headless exports
      const pseudo = Math.abs(Math.sin(elapsedSec * 12.9898) * 43758.5453) % 1;
      state.nextBlinkAt = 2.6 + pseudo * 2.4;
    }
    let blinkMul = 1.0;
    if (state.blinkPhase >= 0) {
      state.blinkPhase += dt / 0.17;
      if (state.blinkPhase >= 1) {
        state.blinkPhase = -1;
      } else {
        // Fast close (0..0.42), slower soft open (0.42..1.0)
        blinkMul =
          state.blinkPhase < 0.42
            ? 1 - state.blinkPhase / 0.42
            : (state.blinkPhase - 0.42) / 0.58;
        blinkMul = clamp(blinkMul * blinkMul * (3 - 2 * blinkMul), 0, 1);
      }
    }
    params.ParamEyeLOpen = clamp(params.ParamEyeLOpen * blinkMul, 0, 1);
    params.ParamEyeROpen = clamp(params.ParamEyeROpen * blinkMul, 0, 1);
  }

  // Smooth exponential gaze follow toward pointer target
  const followRate = 1 - Math.exp(-dt * 11);
  state.gazeX += (state.gazeTargetX - state.gazeX) * followRate;
  state.gazeY += (state.gazeTargetY - state.gazeY) * followRate;
  if (opts.gazeFollow) {
    params.ParamEyeBallX = clamp(state.gazeX, -1, 1);
    params.ParamEyeBallY = clamp(state.gazeY, -1, 1);
    params.ParamHeadYaw += state.gazeX * 7.5;
    params.ParamHeadPitch += -state.gazeY * 4.5;
  }
}

/**
 * Applies user pin overrides onto the parameter bus (Stage 3 of frame evaluation).
 */
export function applyParameterPins(params: ParameterValues, pins: ParameterPinMap): void {
  for (const key of Object.keys(pins) as ParameterId[]) {
    const val = pins[key];
    if (val !== undefined && Number.isFinite(val)) {
      params[key] = clampParameter(key, val);
    }
  }
}
