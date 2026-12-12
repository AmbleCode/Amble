import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { ProviderInstallations } from "../../../server/agent/provider-installation/provider-installations.js";
import {
  compareWithLatestRelease,
  fetchReleaseField,
} from "../../../server/agent/providers/release-check.js";
import { findExecutable } from "../../../executable-resolution/executable-resolution.js";
import type { SystemUpdatePath } from "./automatic-updates.js";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";

export type PaseoInstallations = Pick<
  ProviderInstallations,
  "inspect" | "checkForUpdates" | "update" | "getUpdate" | "observeUpdates"
>;

interface Outcome {
  status: "succeeded" | "failed";
  message?: string;
}

interface NpmChecked {
  name: string;
  packageName: string;
  binary: string;
  /**
   * The CLI replaces its own binary, or runs a newer download, and leaves the npm package's
   * `package.json` behind. Its versions then differ on an npm install too.
   */
  selfUpdates?: boolean;
}

interface ParsedVersion {
  text: string;
  major: number;
}

type Decision = Awaited<ReturnType<SystemUpdatePath["available"]>>;

/**
 * Providers whose installation has an Update command but no check. Amble checks the npm
 * package the CLI was installed from, and only accepts a newer version in the installed major.
 */
const NPM_CHECKED: Record<string, NpmChecked> = {
  opencode: { name: "OpenCode", packageName: "@opencode/cli", binary: "opencode" },
  copilot: {
    name: "Copilot",
    packageName: "@github/copilot",
    binary: "copilot",
    selfUpdates: true,
  },
};
const LOOKUP_TIMEOUT_MS = 15_000;

export interface NpmCheckDeps {
  /** The `latest` version the public npm registry publishes for the package. */
  lookupLatest(packageName: string, signal: AbortSignal): Promise<string>;
  /**
   * The version in the package's own `package.json` when the executable on PATH comes from that
   * npm package, or null when it was installed some other way.
   */
  npmPackageVersion(binary: string, packageName: string): Promise<string | null>;
}

async function readPackageVersion(file: string, packageName: string): Promise<string | null> {
  try {
    const value: unknown = JSON.parse(await readFile(file, "utf8"));
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    return record.name === packageName && typeof record.version === "string"
      ? record.version
      : null;
  } catch {
    return null;
  }
}

/** Global npm layouts: Windows shims beside `node_modules`, Unix `bin` beside `lib/node_modules`. */
async function defaultNpmPackageVersion(
  binary: string,
  packageName: string,
): Promise<string | null> {
  const executable = await findExecutable(binary);
  if (!executable) return null;
  const real = await realpath(executable).catch(() => executable);
  const segments = packageName.split("/");
  const candidates = new Set<string>();
  const marker = path.join("node_modules", ...segments) + path.sep;
  const index = real.lastIndexOf(marker);
  if (index >= 0) candidates.add(path.join(real.slice(0, index + marker.length), "package.json"));
  for (const directory of [path.dirname(executable), path.dirname(real)]) {
    candidates.add(path.join(directory, "node_modules", ...segments, "package.json"));
    candidates.add(
      path.join(path.dirname(directory), "lib", "node_modules", ...segments, "package.json"),
    );
  }
  for (const candidate of candidates) {
    const version = await readPackageVersion(candidate, packageName);
    if (version) return version;
  }
  return null;
}

const DEFAULT_NPM_DEPS: NpmCheckDeps = {
  lookupLatest: (packageName, signal) =>
    fetchReleaseField({
      url: `https://registry.npmjs.org/${packageName.replace("/", "%2F")}/latest`,
      field: "version",
      signal,
    }),
  npmPackageVersion: defaultNpmPackageVersion,
};

function versionOf(value: string | null | undefined): ParsedVersion | null {
  const match = value?.match(/\b(\d+)\.(\d+)\.(\d+)\b/);
  return match ? { text: match[0], major: Number(match[1]) } : null;
}

/**
 * Starts the provider's own core update, the one the manual Update button starts, and resolves
 * when that operation settles. Subscribing first means the final result always arrives here.
 */
function runProviderUpdate(installations: PaseoInstallations, provider: string): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    let operationId: string | undefined;
    let detach: (() => void) | undefined;
    const settle = (outcome: Outcome) => {
      detach?.();
      detach = undefined;
      resolve(outcome);
    };
    const outcomeOf = (operation: { status: string; message?: string }): Outcome => ({
      status: operation.status === "succeeded" ? "succeeded" : "failed",
      ...(operation.message !== undefined ? { message: operation.message } : {}),
    });
    detach = installations.observeUpdates(provider, (event) => {
      if (event.type !== "provider.installation.update.progress") return;
      const operation = event.payload.operation;
      if (operation.status === "running") {
        operationId = operation.id;
        return;
      }
      // A failed update from an earlier operation is not this one.
      if (operationId === operation.id) settle(outcomeOf(operation));
    });
    try {
      const started = installations.update(provider);
      operationId ??= started.operation.id;
      if (started.operation.status !== "running") settle(outcomeOf(started.operation));
    } catch (error) {
      detach?.();
      detach = undefined;
      reject(error);
    }
  });
}

/** Adapts the provider installation contract to the automatic updater. */
export function createPaseoSystemUpdates(
  installations: PaseoInstallations,
  deps: NpmCheckDeps = DEFAULT_NPM_DEPS,
): SystemUpdatePath {
  /** The installed version an npm-checked update started from, verified afterwards. */
  const started = new Map<string, ParsedVersion>();

  async function installedVersion(provider: string): Promise<ParsedVersion | null> {
    const installation = await installations.inspect(provider, { refresh: true });
    const inspection = installation?.inspection;
    return inspection?.status === "installed" ? versionOf(inspection.version) : null;
  }

  async function checkNpm(provider: string, npm: NpmChecked): Promise<Decision> {
    const installed = await installedVersion(provider);
    if (!installed)
      return { blocked: `${npm.name} was not updated: its installed version cannot be read.` };
    // OpenCode v1 keeps its fixed legacy recipe and is never moved to v2 here.
    if (provider === "opencode" && installed.major < 2) return "none";
    const fromPackage = versionOf(await deps.npmPackageVersion(npm.binary, npm.packageName));
    if (!fromPackage || (!npm.selfUpdates && fromPackage.text !== installed.text))
      return {
        blocked: `${npm.name} left unchanged: Amble only updates copies installed from the npm package ${npm.packageName}. Keep this one current with the tool that installed it.`,
      };
    const latestText = await deps
      .lookupLatest(npm.packageName, AbortSignal.timeout(LOOKUP_TIMEOUT_MS))
      .catch(() => null);
    const latest = versionOf(latestText);
    if (!latest)
      return {
        blocked: `${npm.name} was not updated: the latest ${npm.packageName} version cannot be read. Amble tries again at the next check.`,
      };
    const order = compareWithLatestRelease({ installed: installed.text, latest: latest.text });
    if (order.status !== "available") return "none";
    if (latest.major !== installed.major)
      return {
        blocked: `${npm.name} ${latest.text} is a new major version, so Amble did not install it. Update ${npm.name} yourself when you are ready.`,
      };
    started.set(provider, installed);
    return "available";
  }

  async function verifyNpmUpdate(npm: NpmChecked, provider: string, before: ParsedVersion) {
    const after = await installedVersion(provider);
    if (!after || after.text === before.text)
      return {
        status: "failed" as const,
        message: `${npm.name} reported an update, but its version is still ${before.text}.`,
      };
    if (after.major !== before.major)
      return {
        status: "failed" as const,
        message: `${npm.name} moved from ${before.text} to ${after.text}, a different major version.`,
      };
    return null;
  }

  return {
    async available(provider) {
      const installation = await installations.inspect(provider);
      if (installation?.canUpdate !== true) return "none";
      const npm = NPM_CHECKED[provider];
      if (npm) return checkNpm(provider, npm);
      const result = await installations.checkForUpdates(provider, { refresh: true });
      return result?.status === "available" ? "available" : "none";
    },
    async update(provider) {
      const before = started.get(provider);
      started.delete(provider);
      const outcome = await runProviderUpdate(installations, provider);
      const npm = NPM_CHECKED[provider];
      if (!npm || !before || outcome.status !== "succeeded") return outcome;
      return (await verifyNpmUpdate(npm, provider, before)) ?? outcome;
    },
    busy: () =>
      PROVIDER_INSTALL_RECIPES.some(
        (recipe) => installations.getUpdate(recipe.id)?.operation.status === "running",
      ),
  };
}
