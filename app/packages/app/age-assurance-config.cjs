const policy = require("./age-assurance-policy.json");

function ageAssuranceConfig(releaseVersion) {
  if (
    policy.schemaVersion !== 1 ||
    policy.releaseVersion !== releaseVersion ||
    policy.enforcement !== "apple-regulated-regions" ||
    !Array.isArray(policy.updates) ||
    policy.updates.some(
      (update) =>
        !/^[a-z0-9-]{1,100}$/.test(update.id) ||
        !/^[1-9][0-9]{0,14}$/.test(update.introducedBuild) ||
        typeof update.description !== "string" ||
        update.description.trim().length < 20 ||
        update.description.length > 1000,
    ) ||
    new Set(policy.updates.map((update) => update.id)).size !== policy.updates.length
  ) {
    throw new Error(
      "AGE_ASSURANCE_RELEASE_POLICY_INVALID: review the Apple policy for this release.",
    );
  }
  return {
    entitlement: { "com.apple.developer.declared-age-range": true },
    infoPlist: { AmbleAgeAssurancePolicy: JSON.stringify(policy) },
  };
}

module.exports = { ageAssuranceConfig };
