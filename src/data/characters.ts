import { BUILTIN_CHARACTER_RIGS } from '@vectordance/character-assets';
import type { CharacterRigSpec } from '../types/character';

/**
 * Single source of truth re-exported from @vectordance/character-assets.
 * All built-in character rigs, proportions, and semantic color tokens live in packages/.
 */
export const CHARACTER_RIGS: CharacterRigSpec[] = BUILTIN_CHARACTER_RIGS;
