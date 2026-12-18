import path from "node:path";
import { projectToolDirectory } from "../../../utils/project-tool-directory.js";
import { readFile, realpath } from "node:fs/promises";
import { ProviderOverrideSchema } from "@getpaseo/protocol/provider-config";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { findExecutable } from "../../../executable-resolution/executable-resolution.js";
import { execCommand } from "../../../utils/spawn.js";
import { withTimeout } from "../../../utils/promise-timeout.js";
import type { ProviderInstallationHost } from "./types.js";
import { installedDestinationOf } from "./terminal-path-roots.js";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";

/**
 * The whole-inspection budget, not the per-probe one.
 *
 * `findExecutable` searches every PATH entry for the provider name and probes the
 * candidates one at a time, so its cost is candidates x `PROBE_TIMEOUT_MS` and grows
 * with however many PATH directories the machine happens to have. A status poll that
 * waited for the product of those two numbers was unbounded in practice, which is how
 * one recipe reached single-digit seconds. The deadline is the bound; a recipe that
 * misses it reports an unknown version, the same answer the version probe already
 * gives when a provider is missing or too old to parse.
 */
const INSPECT_DEADLINE_MS = 8000;

/** The version probe keeps its own short bound inside the inspection deadline. */
const VERSION_PROBE_TIMEOUT_MS = 2000;

/**
 * The synchronous slice of the daemon config store this feature needs: activation must read back
 * its own write in the same tick (the store's `patch` is async, `patchSync` is the sync form).
 */
export type ProviderInstallConfigStore = Pick<DaemonConfigStore, "get" | "restoreProviderIf"> & {
  patch(input: Parameters<DaemonConfigStore["patchSync"]>[0]): unknown;
};

/** All configuration reads and writes occur inside the selected daemon. */
export function createProviderInstallationHost(
  config: ProviderInstallConfigStore,
  resolveExecutable: typeof findExecutable = findExecutable,
  managedDestination?: string,
  runVersion: typeof execCommand = execCommand,
): ProviderInstallationHost {
  const current = (provider: string) => config.get().providers?.[provider];
  const within = (root: string, candidate: string) => {
    const relative = path.relative(root, candidate);
    return (
      relative !== "" &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    );
  };
  const managed = async (provider: string, command: string[]) => {
    if (
      !managedDestination ||
      command.length < 1 ||
      command.length > 2 ||
      command.some((part) => !path.isAbsolute(part))
    )
      return false;
    // The provider's own launch file is always inside the managed root; the first element
    // may instead be a system Node.js the receipt names (checked below). The desktop app installs
    // under its own user-data directory, so the daemon's destination is not the only one.
    const anchor = command.at(-1)!;
    const destination = within(managedDestination, anchor)
      ? managedDestination
      : installedDestinationOf(command.slice(-1), process.platform, provider);
    if (!destination) return false;
    const rootName = path.relative(destination, anchor).split(path.sep)[0];
    if (!new RegExp(`^${provider}-[A-Za-z0-9]{6,}$`).test(rootName)) return false;
    const root = path.join(destination, rootName);
    try {
      const destinationReal = await realpath(destination);
      const rootReal = await realpath(root);
      if (!within(destinationReal, rootReal)) return false;
      let marker: string | null = null;
      try {
        marker = await readFile(path.join(rootReal, "managed-provider.json"), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
      }
      const record = marker === null ? null : (JSON.parse(marker) as Record<string, unknown>);
      // A receipt written for a system runtime names the exact node it ran with. Only that
      // exact, absolute path may sit outside the managed root, and only as the launcher.
      const systemRuntime =
        record !== null &&
        command.length === 2 &&
        typeof record.systemRuntime === "string" &&
        record.systemRuntime === command[0] &&
        !within(destination, command[0]!)
          ? command[0]
          : null;
      // A CLI's own updater can move its program away. With a receipt for this exact command the
      // copy is still Amble's, and reinstalling repairs it.
      let missing = false;
      for (const part of command) {
        if (part === systemRuntime) continue;
        let real: string;
        try {
          real = await realpath(part);
        } catch (error) {
          if (record === null || (error as NodeJS.ErrnoException).code !== "ENOENT") return false;
          if (!within(root, part)) return false;
          missing = true;
          continue;
        }
        if (!within(rootReal, real)) return false;
      }
      if (record !== null) {
        if (
          !(
            record.providerId === provider &&
            typeof record.version === "string" &&
            Array.isArray(record.command) &&
            JSON.stringify(record.command) === JSON.stringify(command)
          )
        )
          return false;
        return {
          missing,
          version: record.version,
          revision:
            typeof record.installationRevision === "number" &&
            Number.isSafeInteger(record.installationRevision) &&
            record.installationRevision >= 0
              ? record.installationRevision
              : null,
        };
      }
      // Older managed installs predate the marker. Their private npm lock and
      // package bin form a bounded receipt for the exact command Amble prepared.
      const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === provider);
      if (!recipe) return false;
      const tools = path.join(rootReal, projectToolDirectory(rootReal), "tools");
      const lock = JSON.parse(await readFile(path.join(tools, "package-lock.json"), "utf8")) as {
        packages?: Record<string, { version?: string; dependencies?: Record<string, string> }>;
      };
      const packageName = [
        recipe.package,
        ...("legacyPackages" in recipe ? recipe.legacyPackages : []),
      ].find((name) => {
        const version = lock.packages?.[`node_modules/${name}`]?.version;
        return version && lock.packages?.[""]?.dependencies?.[name] === version;
      });
      if (!packageName) return false;
      const lockedVersion = lock.packages![`node_modules/${packageName}`]!.version;
      const packageRoot = path.join(tools, "node_modules", packageName);
      const pkg = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8")) as {
        name?: string;
        version?: string;
        bin?: string | Record<string, string>;
      };
      if (pkg.name !== packageName || pkg.version !== lockedVersion) return false;
      const entry = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.[recipe.binary];
      if (!entry) return false;
      const bin = await realpath(path.join(packageRoot, entry));
      if (!within(rootReal, bin) || (await realpath(command.at(-1)!)) !== bin) return false;
      if (command.length === 2) {
        const runtime =
          recipe.runtime === "bun"
            ? path.join(tools, "node_modules", "bun", "bin", "bun.exe")
            : path.join(
                rootReal,
                projectToolDirectory(rootReal),
                "runtime",
                process.platform === "win32" ? "node.exe" : "bin/node",
              );
        if ((await realpath(command[0])) !== (await realpath(runtime))) return false;
      }
      return { missing: false, version: lockedVersion, revision: null };
    } catch {
      return false;
    }
  };
  const activated = new Map<string, { before: string; after: string }>();
  return {
    check: async (provider) => {
      const command =
        ProviderOverrideSchema.parse(current(provider) ?? {}).command?.[0] ?? provider;
      return Boolean(
        await (provider === "opencode"
          ? resolveExecutable(command, { probe: false })
          : resolveExecutable(command)),
      );
    },
    inspect: async (provider) => {
      const override = ProviderOverrideSchema.parse(current(provider) ?? {});
      const command = override.command;
      const installation = command ? await managed(provider, command) : false;
      let source: "managed" | "custom" | "system" = "system";
      if (command) source = installation ? "managed" : "custom";
      if (source === "custom") return { installedVersion: null, source };
      if (installation && installation.missing)
        return { installedVersion: null, source, missing: true };
      // The PATH search and the version probe both wait on child processes, so they
      // share one budget. Timing out reads as "version unknown", never as a failure:
      // the caller renders that as no update available rather than a broken tool.
      try {
        const inspection = await withTimeout(
          inspectResolved({
            provider,
            command,
            source,
            resolveExecutable,
            envOverlay: override.env,
            runVersion,
          }),
          INSPECT_DEADLINE_MS,
          `PROVIDER_INSPECT_TIMEOUT:${provider}`,
        );
        const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === provider);
        return {
          ...inspection,
          ...(installation && recipe && "installationRevision" in recipe
            ? {
                installedRevision:
                  installation.version === inspection.installedVersion
                    ? installation.revision
                    : null,
              }
            : {}),
        };
      } catch {
        return { installedVersion: null, source };
      }
    },
    configuration: async (provider) => {
      const value = current(provider);
      const command = ProviderOverrideSchema.parse(value ?? {}).command;
      if (command && !(await managed(provider, command)))
        throw new Error("PROVIDER_INSTALL_CUSTOM_COMMAND");
      return JSON.stringify(value ?? null);
    },
    activate: async (provider, expected, command, runtimePath, environmentDefaults) => {
      const value = current(provider);
      if (JSON.stringify(value ?? null) !== expected)
        throw new Error("PROVIDER_INSTALL_CONFIG_CHANGED");
      const override = ProviderOverrideSchema.parse(value ?? {});
      config.patch({
        providers: {
          [provider]: {
            command,
            env: {
              ...(!override.command && !override.env?.OPENCODE_DB
                ? environmentDefaults
                : undefined),
              ...override.env,
              PATH: [runtimePath, process.env.PATH ?? ""].join(path.delimiter),
            },
          },
        },
      });
      activated.set(provider, {
        before: expected,
        after: JSON.stringify(current(provider) ?? null),
      });
    },
    rollback: async (provider, expected) => {
      const record = activated.get(provider);
      if (
        !record ||
        record.before !== expected ||
        JSON.stringify(current(provider) ?? null) !== record.after
      )
        return false;
      if (!config.restoreProviderIf(provider, record.after, expected)) return false;
      activated.delete(provider);
      return true;
    },
    close: async () => undefined,
  };
}

type ProviderSource = "system" | "managed" | "custom";

interface ResolvedInspection {
  installedVersion: string | null;
  source: ProviderSource | "missing";
}

interface InspectResolvedOptions {
  provider: string;
  command: string[] | undefined;
  source: ProviderSource;
  resolveExecutable: typeof findExecutable;
  envOverlay: Record<string, string> | undefined;
  runVersion: typeof execCommand;
}

/**
 * The part of an inspection that waits on child processes: resolve the executable,
 * then ask it for its version. The caller owns the deadline, so a provider that is
 * absent reports `missing` and any other failure reports an unknown version.
 */
async function inspectResolved({
  provider,
  command,
  source,
  resolveExecutable,
  envOverlay,
  runVersion,
}: InspectResolvedOptions): Promise<ResolvedInspection> {
  const executable = command
    ? await realpath(command[0]).catch(() => null)
    : await resolveExecutable(provider);
  if (!executable) return { installedVersion: null, source: command ? source : "missing" };
  try {
    const args = command ? await Promise.all(command.slice(1).map((part) => realpath(part))) : [];
    const result = await runVersion(executable, [...args, "--version"], {
      timeout: VERSION_PROBE_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: 4096,
      envOverlay,
    });
    const match = `${result.stdout}\n${result.stderr}`.match(/(?:^|\D)(\d+\.\d+\.\d+)(?:\D|$)/);
    return { installedVersion: match?.[1] ?? null, source };
  } catch {
    return { installedVersion: null, source };
  }
}
