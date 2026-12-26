import { featureForRequest, OPERATOR_FEATURE_IDS, type OperatorFeatureId } from "./catalogue.js";
import { loadDisabledFeatures } from "./load.js";
import { disabledFeaturesFromPolicy } from "./policy.js";

export { FEATURE_CATALOGUE, OPERATOR_FEATURE_IDS, type OperatorFeatureId } from "./catalogue.js";
export { disabledFeaturesFromPolicy } from "./policy.js";
export { loadDisabledFeatures } from "./load.js";

let loaded: readonly OperatorFeatureId[] | null = null;

/** Read the policy once, before the daemon accepts connections. It changes with a restart. */
export async function initOperatorPolicy(
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  loaded = await loadDisabledFeatures({ env });
}

/**
 * Before the policy is read, a policy file means everything is off; with no file, inline JSON or no
 * policy resolves without IO. This keeps an early request from slipping past a file policy.
 */
export function getDisabledFeatures(): readonly OperatorFeatureId[] {
  if (loaded) return loaded;
  if (process.env.AMBLE_FEATURES_FILE?.trim()) return OPERATOR_FEATURE_IDS;
  return syncInlinePolicy();
}

function syncInlinePolicy(): readonly OperatorFeatureId[] {
  const inline = process.env.AMBLE_FEATURES?.trim();
  if (!inline) return [];
  try {
    return disabledFeaturesFromPolicy(JSON.parse(inline));
  } catch {
    return OPERATOR_FEATURE_IDS;
  }
}

/** The `server_info` fields for the policy: nothing at all when no control is off. */
export function operatorPolicyServerInfo(): { disabledFeatures?: string[] } {
  const disabled = getDisabledFeatures();
  return disabled.length > 0 ? { disabledFeatures: [...disabled] } : {};
}

/** The disabled feature that forbids this request type, if any. */
export function disabledFeatureForRequest(requestType: string): OperatorFeatureId | null {
  const id = featureForRequest(requestType);
  return id && getDisabledFeatures().includes(id) ? id : null;
}

export function resetOperatorPolicyForTests(): void {
  loaded = null;
}
