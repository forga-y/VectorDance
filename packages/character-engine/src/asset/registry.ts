import type { CompiledRigAssets, LayeredRigManifest } from '../types/engine';
import { compileLayeredSvgAsset } from './svgAssetCompiler';

class CharacterAssetRegistry {
  private manifestsById = new Map<string, LayeredRigManifest>();
  private manifestsByUrl = new Map<string, LayeredRigManifest>();
  private compiledPromises = new Map<string, Promise<CompiledRigAssets>>();

  public registerManifest(manifest: LayeredRigManifest): void {
    this.manifestsById.set(manifest.id, manifest);
    this.manifestsByUrl.set(manifest.svgUrl, manifest);
  }

  public getManifestById(id: string): LayeredRigManifest | undefined {
    return this.manifestsById.get(id);
  }

  public getManifestByUrl(url: string): LayeredRigManifest | undefined {
    return this.manifestsByUrl.get(url);
  }

  public listManifests(): LayeredRigManifest[] {
    return Array.from(this.manifestsById.values());
  }

  public loadCompiledAssetsByUrl(url: string): Promise<CompiledRigAssets> {
    const existing = this.compiledPromises.get(url);
    if (existing) return existing;

    const manifest = this.manifestsByUrl.get(url);
    if (!manifest) {
      return Promise.reject(new Error(`No registered LayeredRigManifest for URL "${url}"`));
    }
    const promise = compileLayeredSvgAsset(manifest).catch((err) => {
      this.compiledPromises.delete(url);
      throw err;
    });
    this.compiledPromises.set(url, promise);
    return promise;
  }

  public clearCache(): void {
    this.compiledPromises.clear();
  }
}

export const characterRegistry = new CharacterAssetRegistry();
