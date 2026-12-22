import {
  characterRegistry,
  type CharacterColorTokens,
  type LayeredRigManifest,
} from '@vectordance/character-engine';
import { HE_RAN_MANIFEST } from './heRan/manifest';
import { BUILTIN_CHARACTER_RIGS, CHARACTER_COLOR_TOKENS_BY_ID } from './specs';

export const BUILTIN_CHARACTER_MANIFESTS: LayeredRigManifest[] = [HE_RAN_MANIFEST];

let initialized = false;

/** Explicitly registers all built-in character asset manifests into the engine registry. */
export function registerBuiltinCharacterAssets(): void {
  if (initialized) return;
  for (const manifest of BUILTIN_CHARACTER_MANIFESTS) {
    characterRegistry.registerManifest(manifest);
  }
  initialized = true;
}

/** Returns unified semantic color tokens for a built-in character ID if available. */
export function getCharacterColorTokens(id: string): CharacterColorTokens | undefined {
  return CHARACTER_COLOR_TOKENS_BY_ID[id];
}

export { BUILTIN_CHARACTER_RIGS, CHARACTER_COLOR_TOKENS_BY_ID, HE_RAN_MANIFEST };
