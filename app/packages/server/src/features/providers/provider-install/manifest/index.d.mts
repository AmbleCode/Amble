import type { ProviderInstallRecipe } from "../recipes.js";

export interface ProviderInstallManifest {
  name?: string;
  version?: string;
  dependencies: Record<string, string>;
  private: true;
  allowScripts?: never;
  overrides?: Record<string, Record<string, string>>;
}

export function createProviderInstallManifest(
  lock: string,
  recipe: ProviderInstallRecipe,
): ProviderInstallManifest;
