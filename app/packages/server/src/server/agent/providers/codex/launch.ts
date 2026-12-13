// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Shared by agent sessions and host-owned account operations.
import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  findExecutable,
  probeExecutable,
} from "../../../../executable-resolution/executable-resolution.js";
import {
  createProviderEnv,
  checkProviderLaunchAvailable,
  defaultProviderExecutableError,
  resolveProviderLaunch,
  type ProviderRuntimeSettings,
  type ResolvedProviderLaunch,
} from "../../provider-launch-config.js";
function codexMicrosoftStorePackageRoot(): string | null {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) {
    return null;
  }
  return path.join(localAppData, "Packages");
}

export function codexMicrosoftStoreBinaryCandidates(
  packageRoot: string,
  entries: Dirent[],
): string[] {
  return entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("OpenAI.Codex_"))
    .map((entry) =>
      path.join(
        packageRoot,
        entry.name,
        "LocalCache",
        "Local",
        "OpenAI",
        "Codex",
        "bin",
        "codex.exe",
      ),
    )
    .sort();
}

export async function findCodexMicrosoftStoreBinary(probe = true): Promise<string | null> {
  if (process.platform !== "win32") {
    return null;
  }

  const packageRoot = codexMicrosoftStorePackageRoot();
  if (!packageRoot) {
    return null;
  }

  let entries: Dirent[];
  try {
    entries = await fs.readdir(packageRoot, { withFileTypes: true });
  } catch {
    return null;
  }

  for (const candidate of codexMicrosoftStoreBinaryCandidates(packageRoot, entries)) {
    if (
      probe ? await probeExecutable(candidate) : await findExecutable(candidate, { probe: false })
    ) {
      return candidate;
    }
  }

  return null;
}

export async function findDefaultCodexBinary(): Promise<string | null> {
  const pathBinary = await findExecutable("codex");
  if (pathBinary) return pathBinary;
  return await findCodexMicrosoftStoreBinary();
}

/** Inspect the effective launcher without executing Codex, including Store installs. */
export async function checkCodexInstallation(settings?: ProviderRuntimeSettings): Promise<boolean> {
  const launch = await resolveCodexLaunch(settings);
  const resolved = await findExecutable(launch.command, {
    env: createProviderEnv({ runtimeSettings: settings }),
    probe: false,
  });
  if (resolved) return true;
  return launch.source !== "override" && Boolean(await findCodexMicrosoftStoreBinary(false));
}

export async function resolveCodexLaunchPrefix(runtimeSettings?: ProviderRuntimeSettings): Promise<{
  command: string;
  args: string[];
}> {
  const launch = await resolveCodexLaunch(runtimeSettings);
  const availability = await checkCodexLaunchAvailable(launch);
  if (!availability.available) {
    if (launch.source === "override") {
      throw new Error(`Codex command '${launch.command}' not found`);
    }
    throw await defaultProviderExecutableError(
      launch.command,
      "Codex binary not found. Install the Codex CLI (https://github.com/openai/codex) and ensure it is available in your shell PATH.",
      () => findCodexMicrosoftStoreBinary(false),
    );
  }
  return {
    command:
      launch.source === "override" ? launch.command : (availability.resolvedPath ?? launch.command),
    args: launch.args,
  };
}

export async function resolveCodexLaunch(
  runtimeSettings?: ProviderRuntimeSettings,
): Promise<ResolvedProviderLaunch> {
  return resolveProviderLaunch({
    commandConfig: runtimeSettings?.command,
    defaultBinary: {
      command: "codex",
      resolvePath: findDefaultCodexBinary,
    },
  });
}

export async function checkCodexLaunchAvailable(launch: ResolvedProviderLaunch) {
  return checkProviderLaunchAvailable(launch, {
    command: "codex",
    resolvePath: findDefaultCodexBinary,
  });
}
