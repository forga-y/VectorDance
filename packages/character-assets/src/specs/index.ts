import type { CharacterColorTokens, CharacterRigSpec } from '@vectordance/character-engine';
import { HE_RAN_MANIFEST } from '../heRan/manifest';

/**
 * Single Canonical Character Asset Registry (no old procedural stick-figure dual stack!).
 */
const HE_RAN_COLORS: CharacterColorTokens = HE_RAN_MANIFEST.colors;

export const BUILTIN_CHARACTER_RIGS: CharacterRigSpec[] = [
  {
    id: HE_RAN_MANIFEST.id,
    schema_version: 'vd-character-rig/2.0',
    name: HE_RAN_MANIFEST.name,
    subtitle: 'WebGL2 蒙皮 · 参数总线 · 120Hz 摆锤物理 · Stencil 眼瞳',
    styleTag: 'WebGL2 原画',
    retarget_profile: 'standard',
    root_motion_scale: 1.0,
    proportions: {
      headRadius: 19.5,
      torsoHeight: 88,
      shoulderWidth: 44,
      hipWidth: 32,
      upperArmLength: 49,
      forearmLength: 46,
      thighLength: 66,
      shinLength: 62,
      limbThickness: 10.5,
    },
    palette: {
      skin: HE_RAN_COLORS.skin,
      primary: HE_RAN_COLORS.garmentPrimary,
      secondary: HE_RAN_COLORS.garmentSecondary,
      accent: HE_RAN_COLORS.garmentTrim,
      hair: HE_RAN_COLORS.hair,
      ink: HE_RAN_COLORS.inkGarment,
      footwear: HE_RAN_COLORS.footwear,
    },
    appearance: {
      garment: 'mandarin_suit',
      hairStyle: 'twin_braids',
      handScale: 1.0,
      trouserLength: 0.72,
      showFaceDetails: true,
    },
    joint_limits: {
      spine_tilt: [-45, 45],
      head_tilt: [-38, 38],
      left_shoulder: [-165, 165],
      left_elbow: [-145, 145],
      right_shoulder: [-165, 165],
      right_elbow: [-145, 145],
      left_hip: [-115, 115],
      left_knee: [-135, 135],
      left_ankle: [-45, 45],
      right_hip: [-115, 115],
      right_knee: [-135, 135],
      right_ankle: [-45, 45],
    },
    spring: {
      enabled: true,
      stiffness: 52,
      damping: 6.4,
      feature: 'skirt',
    },
    layered_svg_url: HE_RAN_MANIFEST.svgUrl,
    zOrderRules: [
      '严格 8 阶段每帧求值：动作驱动 → 自动生命 → 参数 Pin 覆盖 → 120Hz 摆锤物理 → Deformer DAG → SE(2) 蒙皮 → refuseFold 护栏 → WebGL2 渲染',
      '统一手性坐标系 + sin(BodyYaw) 连续 Z-Order 滞回切换，消除转身闪烁与纸片感',
      '原生 WebGL2 Stencil 硬件眼眶遮罩实现真实视线追踪，彻底移除 CPU 逐像素切图补丁',
    ],
    notes: '基于新一代 Parameter Bus + WebGL2 SE(2) 蒙皮引擎重构，预览与视频导出共用同一份物理状态机。',
  },
];

export const CHARACTER_COLOR_TOKENS_BY_ID: Record<string, CharacterColorTokens> = {
  [HE_RAN_MANIFEST.id]: HE_RAN_MANIFEST.colors,
};
