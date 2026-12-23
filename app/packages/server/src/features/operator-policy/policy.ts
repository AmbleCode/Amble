import { OPERATOR_FEATURE_IDS, type OperatorFeatureId } from "./catalogue.js";

/**
 * A policy is `{ version: 1, disabled?: string[] }`. Anything else, including an unknown key or an
 * unknown id, disables every catalogued control: a policy nobody can read is treated as the
 * strictest one, not as no policy.
 */
export function disabledFeaturesFromPolicy(policy: unknown): readonly OperatorFeatureId[] {
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) return OPERATOR_FEATURE_IDS;
  const record = policy as Record<string, unknown>;
  if (record.version !== 1) return OPERATOR_FEATURE_IDS;
  if (Object.keys(record).some((key) => key !== "version" && key !== "disabled")) {
    return OPERATOR_FEATURE_IDS;
  }
  const disabled = record.disabled ?? [];
  if (!Array.isArray(disabled)) return OPERATOR_FEATURE_IDS;
  const known = new Set<string>(OPERATOR_FEATURE_IDS);
  if (!disabled.every((id) => typeof id === "string" && known.has(id))) {
    return OPERATOR_FEATURE_IDS;
  }
  return OPERATOR_FEATURE_IDS.filter((id) => disabled.includes(id));
}
