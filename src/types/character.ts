import type { CharacterRigSpec, CharacterSlotName } from '@vectordance/character-engine';

export type {
  CharacterAppearance,
  CharacterColorTokens,
  CharacterPalette,
  CharacterProportions,
  CharacterRigExtensions,
  CharacterRigSpec,
  CharacterSlotName,
  GarmentStyle,
  HairStyle,
  RetargetProfile,
  SecondarySpringConfig,
  SvgSlotPart,
  SvgSlotPathPrimitive,
} from '@vectordance/character-engine';

export interface RigValidationIssue {
  level: 'error' | 'warning';
  field: string;
  message: string;
}

export interface RigValidationResult {
  valid: boolean;
  issues: RigValidationIssue[];
  rig?: CharacterRigSpec;
  detectedSlots: CharacterSlotName[];
}
