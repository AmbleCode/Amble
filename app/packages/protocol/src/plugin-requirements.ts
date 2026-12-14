// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: distinguish runtime compatibility from the product version.
import type { PluginRequirements } from "./messages.js";
import parse from "semver/functions/parse.js";
import validRange from "semver/ranges/valid.js";
import satisfies from "semver/functions/satisfies.js";

export function validatePluginRequirements(requirements: PluginRequirements | undefined): void {
  if (
    requirements?.lyre !== undefined &&
    (!requirements.lyre.trim() || validRange(requirements.lyre) === null)
  ) {
    throw new Error(
      "PLUGIN_PRODUCT_REQUIREMENTS_INVALID: requirements.lyre must be an npm semver range.",
    );
  }
  for (const key of ["paseo", "amble", "app"] as const) {
    const range = requirements?.[key];
    if (range !== undefined && (!range.trim() || validRange(range) === null)) {
      throw new Error(
        `Invalid requirements.${key}: ${JSON.stringify(range)}. Use an npm semver range such as ">=0.8.0". Help: https://www.amblecode.com/docs/troubleshooting.html#plugin-compatibility`,
      );
    }
  }
}

/** The foundation runtime range a plugin declares: `amble` (new spelling) wins over `paseo`. */
function declaredRuntimeRange(requirements: PluginRequirements | undefined): string | undefined {
  return requirements?.amble ?? requirements?.paseo;
}

interface PluginCompatibilityInput {
  id: string;
  requirements?: PluginRequirements;
  version: string | null;
  runtime: "daemon" | "app";
  productVersion?: string | null;
  capabilities?: readonly string[];
}

export function assertPluginCompatibility(input: PluginCompatibilityInput): void {
  validatePluginRequirements(input.requirements);
  assertPluginProductCompatibility(input);
  // `requirements.app` splits the plugin's requirements: `paseo` then applies to the daemon only.
  const appRange = input.runtime === "app" ? input.requirements?.app : undefined;
  // COMPAT(plugin-requirements): added in v0.8.0-beta.1; remove after 2027-03-07 once pre-0.8 plugins and catalogs are unsupported. The legacy range excludes 0.8 prereleases and their stable core.
  const declared = appRange ?? declaredRuntimeRange(input.requirements);
  const range = declared ?? "<0.8.0";
  const version = input.version ? parse(input.version) : null;
  if (!version) {
    throw new Error(
      `Cannot check plugin "${input.id}" requirements: ${input.runtime} version is unknown. Update the ${input.runtime}. Help: https://www.amblecode.com/docs/troubleshooting.html#plugin-compatibility`,
    );
  }
  const stableCore = `${version.major}.${version.minor}.${version.patch}`;
  if (satisfies(version, range) || satisfies(stableCore, range)) return;
  const action =
    declared === undefined
      ? "This plugin has no requirements.paseo and targets the foundation before 0.8. Ask its author to migrate it and declare a compatible requirements.paseo range."
      : `Use a compatible plugin version or update the ${input.runtime}.`;
  const displayVersion = input.productVersion?.trim() || input.version;
  throw new Error(
    `Plugin "${input.id}" requires ${appRange === undefined ? "runtime" : "app runtime"} ${range}. Your ${input.runtime} is ${displayVersion}. ${action} Help: https://www.amblecode.com/docs/troubleshooting.html#plugin-compatibility`,
  );
}

/**
 * `includePrerelease` alone would admit `0.3.0-test` for `<0.3.0` (it sorts below 0.3.0), so a
 * prerelease must either match the range exactly as written or have a stable core inside it.
 */
function productInRange(version: string, range: string): boolean {
  if (satisfies(version, range)) return true;
  if (!satisfies(version, range, { includePrerelease: true })) return false;
  const parsed = parse(version);
  return parsed !== null && satisfies(`${parsed.major}.${parsed.minor}.${parsed.patch}`, range);
}

/**
 * Product gates never use the foundation's stable-core prerelease fallback. A prerelease build
 * (for example `0.1.11-test`) still satisfies a range it sits inside; one below the minimum
 * (`0.1.7-beta.1` against `>=0.1.7`) does not.
 */
export function assertPluginProductCompatibility(
  input: Pick<PluginCompatibilityInput, "id" | "requirements" | "productVersion" | "capabilities">,
): void {
  const range = input.requirements?.lyre;
  if (
    range !== undefined &&
    (!input.productVersion || !productInRange(input.productVersion, range))
  ) {
    throw new Error(`PLUGIN_PRODUCT_INCOMPATIBLE: Plugin "${input.id}" requires Amble ${range}.`);
  }
  if (
    input.requirements?.capabilities?.some(
      (capability) => !input.capabilities?.includes(capability),
    )
  ) {
    throw new Error(
      `PLUGIN_CAPABILITY_UNAVAILABLE: Plugin "${input.id}" requires unsupported host capabilities.`,
    );
  }
}

export function compatiblePluginCatalog<
  T extends { id: string; requirements?: PluginRequirements },
>(catalog: T[], productVersion: string | null, capabilities: readonly string[] = []): T[] {
  return catalog.filter((entry) => {
    try {
      assertPluginProductCompatibility({ ...entry, productVersion, capabilities });
      return true;
    } catch {
      return false;
    }
  });
}
