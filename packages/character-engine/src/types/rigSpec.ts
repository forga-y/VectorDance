/* Canonical Character Rig Descriptor Contracts (shared by assets & app). */

export type RigJointName =
  | 'spine_tilt'
  | 'head_tilt'
  | 'left_shoulder'
  | 'left_elbow'
  | 'right_shoulder'
  | 'right_elbow'
  | 'left_hip'
  | 'left_knee'
  | 'right_hip'
  | 'right_knee'
  | 'left_ankle'
  | 'right_ankle';

export type RigHandGesture = 'relaxed' | 'open' | 'orchid' | 'point' | 'fist';

export type RetargetProfile = 'standard' | 'chibi' | 'mecha';

export type GarmentStyle =
  | 'cropped_studio'
  | 'street_jacket'
  | 'silk_hanfu'
  | 'mandarin_suit'
  | 'chibi_tunic'
  | 'mecha_chassis';

export type HairStyle =
  | 'high_ponytail'
  | 'short_layered'
  | 'classic_bun'
  | 'bob_bangs'
  | 'twin_braids'
  | 'mecha_crest';

export type CharacterSlotName =
  | 'head'
  | 'torso'
  | 'upper_arm'
  | 'forearm'
  | 'thigh'
  | 'shin'
  | 'shoe'
  | 'accessory'
  | 'hand_relaxed'
  | 'hand_open'
  | 'hand_orchid'
  | 'hand_point'
  | 'hand_fist';

export interface SvgSlotPathPrimitive {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
}

export interface SvgSlotPart {
  viewBox: [number, number];
  pivot: [number, number];
  scale?: number;
  paths: SvgSlotPathPrimitive[];
}

export interface CharacterAppearance {
  garment: GarmentStyle;
  hairStyle: HairStyle;
  handScale?: number;
  trouserLength?: number;
  showFaceDetails?: boolean;
}

export interface CharacterProportions {
  headRadius: number;
  torsoHeight: number;
  shoulderWidth: number;
  hipWidth: number;
  upperArmLength: number;
  forearmLength: number;
  thighLength: number;
  shinLength: number;
  limbThickness: number;
}

export interface CharacterPalette {
  skin: string;
  primary: string;
  secondary: string;
  accent: string;
  hair: string;
  ink: string;
  footwear: string;
}

export interface SecondarySpringConfig {
  enabled: boolean;
  stiffness: number;
  damping: number;
  feature: 'ponytail' | 'skirt' | 'scarf' | 'antenna';
}

export interface CharacterRigExtensions {
  joint_gain?: Partial<Record<RigJointName, number>>;
  gesture_fallback?: Partial<Record<RigHandGesture, RigHandGesture>>;
  strategy_plugin?: string;
}

export interface CharacterRigSpec {
  id: string;
  schema_version?: string;
  isCustom?: boolean;
  name: string;
  subtitle: string;
  styleTag: string;
  retarget_profile: RetargetProfile;
  root_motion_scale: number;
  proportions: CharacterProportions;
  palette: CharacterPalette;
  appearance?: CharacterAppearance;
  joint_limits: Record<RigJointName, [number, number]>;
  spring: SecondarySpringConfig;
  custom_slots?: Partial<Record<CharacterSlotName, SvgSlotPart>>;
  layered_svg_url?: string;
  extensions?: CharacterRigExtensions;
  zOrderRules: string[];
  notes: string;
}
