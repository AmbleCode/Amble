import { readFile } from "node:fs/promises";
import { OPERATOR_FEATURE_IDS, type OperatorFeatureId } from "./catalogue.js";
import { disabledFeaturesFromPolicy } from "./policy.js";

export interface OperatorPolicySource {
  env: Record<string, string | undefined>;
  readFile?: (path: string) => Promise<string>;
}

/**
 * `AMBLE_FEATURES` holds the policy JSON; `AMBLE_FEATURES_FILE` names a file holding it. The file
 * wins when both are set. Neither set means no policy. A set value that cannot be read or parsed
 * disables everything.
 */
export async function loadDisabledFeatures(
  source: OperatorPolicySource,
): Promise<readonly OperatorFeatureId[]> {
  const file = source.env.AMBLE_FEATURES_FILE?.trim();
  const inline = source.env.AMBLE_FEATURES?.trim();
  if (!file && !inline) return [];
  try {
    const text = file ? await (source.readFile ?? defaultReadFile)(file) : (inline as string);
    return disabledFeaturesFromPolicy(JSON.parse(text));
  } catch {
    return OPERATOR_FEATURE_IDS;
  }
}

function defaultReadFile(path: string): Promise<string> {
  return readFile(path, "utf8");
}
