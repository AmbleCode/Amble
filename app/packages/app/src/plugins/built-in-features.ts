/**
 * Features that are part of Amble although the host runs them as add-ons. They are turned on and off
 * in Settings, not listed as installed plugins.
 */
export const GENERATIVE_UI_PLUGIN_ID = "genui";

const BUILT_IN_FEATURE_IDS: ReadonlySet<string> = new Set([GENERATIVE_UI_PLUGIN_ID]);

export function isBuiltInFeature(id: string): boolean {
  return BUILT_IN_FEATURE_IDS.has(id);
}

export function withoutBuiltInFeatures<T extends { id: string }>(plugins: readonly T[]): T[] {
  return plugins.filter((plugin) => !BUILT_IN_FEATURE_IDS.has(plugin.id));
}
