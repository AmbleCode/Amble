import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { HostDistribution } from "./policy.js";

export const MAC_APP_STORE_EDITION = "mac-app-store-host";

/**
 * electron-builder names macOS helper apps from productName. Current builds use
 * "Amble"; builds before the Amble rename used "Lyre", and before the Lyre rename
 * "Lyre Studio". Newest first.
 */
export const MAC_HELPER_PRODUCT_NAMES = ["Amble", "Lyre", "Lyre Studio"] as const;

export function parseHostEditionMarker(value: unknown): void {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(",") !== "edition,localAgents,schemaVersion" ||
    (value as Record<string, unknown>).schemaVersion !== 1 ||
    (value as Record<string, unknown>).edition !== MAC_APP_STORE_EDITION ||
    (value as Record<string, unknown>).localAgents !== true
  )
    throw new Error("MAC_APP_STORE_EDITION_INVALID");
}

/** Anchor the nearest bundle to the actual executable, not an enclosing directory. */
export function appBundleForExecutable(executable: string): string | null {
  // A NUL byte can never name a real executable path.
  if (executable.includes("\0")) return null;
  const match = /^(\/[\s\S]*\.app)\/Contents\/MacOS\/([^/]+)$/.exec(executable);
  if (!match || match[0] !== executable || match[2] === "." || match[2] === "..") return null;
  return match[1]!;
}

/** Only the packaged Node Helper inherits its exact Frameworks owner's marker. */
export function appResourcesForExecutable(executable: string): string | null {
  const bundle = appBundleForExecutable(executable);
  if (!bundle) return null;
  const helperOwner =
    /^(\/[\s\S]*\.app)\/Contents\/Frameworks\/((?:Amble|Lyre(?: Studio)?) Helper(?: \(Plugin\))?)\.app$/.exec(
      bundle,
    );
  const owner =
    helperOwner && path.posix.basename(executable) === helperOwner[2] ? helperOwner[1]! : bundle;
  return path.posix.join(owner, "Contents/Resources");
}

/** Read signed bundle inputs, never an environment variable or renderer setting. */
export function resolveHostDistribution(
  input: {
    platform?: NodeJS.Platform;
    executable?: string;
    mas?: boolean;
    resourcesPath?: string;
    exists?: (file: string) => boolean;
    read?: (file: string) => string;
  } = {},
): HostDistribution {
  const platform = input.platform ?? process.platform;
  const mas = input.mas ?? (process as NodeJS.Process & { mas?: boolean }).mas === true;
  if (platform !== "darwin") {
    if (mas) throw new Error("MAC_APP_STORE_PLATFORM_INVALID");
    return { edition: "direct", resourcesPath: null };
  }
  const resources =
    input.resourcesPath ?? appResourcesForExecutable(input.executable ?? process.execPath);
  const marker = resources ? path.posix.join(resources, "amble-edition.json") : null;
  if (!marker || !(input.exists ?? existsSync)(marker)) {
    if (mas) throw new Error("MAC_APP_STORE_EDITION_MISSING");
    return { edition: "direct", resourcesPath: resources };
  }
  try {
    parseHostEditionMarker(
      JSON.parse((input.read ?? ((file) => readFileSync(file, "utf8")))(marker)),
    );
  } catch {
    throw new Error("MAC_APP_STORE_EDITION_INVALID");
  }
  // Main explicitly supplies mas:false to reject the normal Electron runtime.
  // Plain Node helpers do not expose process.mas; the containing signed marker
  // remains their edition owner.
  if (input.mas === false) throw new Error("MAC_APP_STORE_RUNTIME_REQUIRED");
  return { edition: MAC_APP_STORE_EDITION, resourcesPath: resources };
}
