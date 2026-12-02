import path from "node:path";
import { statfs, access } from "node:fs/promises";
import { constants } from "node:fs";
import { satisfies, validRange } from "semver";
import { readExplorerFileBytes } from "../../../server/file-explorer/index.js";
import {
  runNativeCommand,
  NativeCommandError,
} from "../../app-development/native-app-preview/index.js";
import type {
  NativeBuildReadinessInspectors,
  NativeBuildStorageReadinessPort,
  NativeBuildReadinessInspector,
  ResolvedNativeBuildReadinessContext,
} from "./types.js";
import { readinessRequirement, sameReadinessPeer } from "./checks.js";

export type ReadinessProjectFile =
  | { kind: "file"; text: string }
  | { kind: "missing" | "unknown" | "excluded" };
export interface SystemNativeBuildReadinessOptions {
  environment: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  run?: typeof runNativeCommand;
  readProjectFile?(
    context: ResolvedNativeBuildReadinessContext,
    relativePath: string,
    maxBytes: number,
  ): Promise<ReadinessProjectFile>;
  verifySource?: NativeBuildReadinessInspector;
  storage?: NativeBuildStorageReadinessPort;
  /** Exact existing build/temp/cache owners; paths are host-only. */
  localStorageRoots?(context: ResolvedNativeBuildReadinessContext): Promise<readonly string[]>;
  minimumFreeBytes?: number;
  inspectExport?: NativeBuildReadinessInspector;
  inspectFlutter?: NativeBuildReadinessInspector;
  inspectDesktopSession?: NativeBuildReadinessInspector;
  /** Reuse the existing native driver's exact inventory; no fabricated target IDs. */
  inspectTargets?: NativeBuildReadinessInspector;
}
async function admitted(context: ResolvedNativeBuildReadinessContext): Promise<void> {
  if (
    context.signal.aborted ||
    !context.current() ||
    !(await context.authorize()) ||
    context.signal.aborted ||
    !context.current()
  )
    throw new Error("NATIVE_BUILD_READINESS_DENIED");
}
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function json(text: string): Record<string, unknown> | null {
  try {
    return record(JSON.parse(text));
  } catch {
    return null;
  }
}
type CheckStatus = "ready" | "missing" | "unknown";
function dependencyRange(name: string, range: unknown): range is string {
  return (
    /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/iu.test(name) &&
    name.length <= 160 &&
    !/secret|credential|password|private[-_.]?key/iu.test(name) &&
    typeof range === "string" &&
    validRange(range) !== null
  );
}
function mergeDependencyStatus(previous: CheckStatus, next: CheckStatus): CheckStatus {
  if (previous === "missing" || next === "missing") return "missing";
  if (previous === "unknown" || next === "unknown") return "unknown";
  return "ready";
}
function podsStatus(
  lock: ReadinessProjectFile,
  installed: ReadinessProjectFile,
  project: ReadinessProjectFile,
): CheckStatus {
  if ([lock, installed, project].some((file) => file.kind === "missing")) return "missing";
  if (lock.kind !== "file" || installed.kind !== "file" || project.kind !== "file")
    return "unknown";
  return lock.text.trim() === installed.text.trim() && lock.text.trim().length > 0
    ? "ready"
    : "missing";
}
function selectedRuntimeStatus(
  context: ResolvedNativeBuildReadinessContext,
  result: { status: CheckStatus; stdout: string },
): CheckStatus {
  if (result.status !== "ready") return result.status;
  const entries = json(result.stdout)?.runtimes;
  if (!context.selection.runtimeId || !Array.isArray(entries) || entries.length > 128)
    return "unknown";
  const runtime = entries
    .map(record)
    .find((entry) => entry?.identifier === context.selection.runtimeId);
  if (runtime?.isAvailable !== true) return "missing";
  if (!context.selection.deviceTypeId) return "ready";
  const types = runtime.supportedDeviceTypes;
  if (!Array.isArray(types)) return "unknown";
  return types.some((entry) => record(entry)?.identifier === context.selection.deviceTypeId)
    ? "ready"
    : "missing";
}
export function createSystemNativeBuildReadinessInspectors(
  options: SystemNativeBuildReadinessOptions,
): NativeBuildReadinessInspectors {
  const platform = options.platform ?? process.platform;
  const run = options.run ?? runNativeCommand;
  const environment = { ...options.environment };
  // Version-only probes must not inherit executable injection options from tool environments.
  for (const key of [
    "NODE_OPTIONS",
    "RUBYOPT",
    "BUNDLE_GEMFILE",
    "PYTHONSTARTUP",
    "DYLD_INSERT_LIBRARIES",
  ])
    delete environment[key];
  async function read(
    context: ResolvedNativeBuildReadinessContext,
    relativePath: string,
    maxBytes = 256 * 1024,
  ): Promise<ReadinessProjectFile> {
    await admitted(context);
    let result: ReadinessProjectFile;
    try {
      if (options.readProjectFile)
        result = await options.readProjectFile(context, relativePath, maxBytes);
      else {
        const file = await readExplorerFileBytes({
          root: context.workspace.root,
          relativePath,
          maxBytes,
        });
        result =
          file.encoding === "utf-8"
            ? { kind: "file", text: new TextDecoder("utf-8", { fatal: true }).decode(file.bytes) }
            : { kind: "unknown" };
      }
    } catch (error) {
      result = { kind: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unknown" };
    }
    await admitted(context);
    if (result.kind === "file" && Buffer.byteLength(result.text) > maxBytes)
      return { kind: "unknown" };
    return result;
  }
  async function probe(
    context: ResolvedNativeBuildReadinessContext,
    command: string,
    args: readonly string[],
  ) {
    await admitted(context);
    try {
      const output = await run(command, args, {
        cwd: context.workspace.root,
        env: environment,
        signal: context.signal,
        timeoutMs: 5000,
        maxOutputBytes: 256 * 1024,
      });
      await admitted(context);
      return {
        status: output.exitCode === 0 ? ("ready" as const) : ("missing" as const),
        stdout: output.stdout,
      };
    } catch (error) {
      await admitted(context);
      // A timeout/spawn failure is not evidence that a tool is absent.
      return {
        status: "unknown" as const,
        stdout: "",
        timeout: error instanceof NativeCommandError && error.code === "NATIVE_COMMAND_TIMEOUT",
      };
    }
  }
  async function inspectDependency(
    context: ResolvedNativeBuildReadinessContext,
    name: string,
    range: unknown,
  ): Promise<CheckStatus> {
    if (!dependencyRange(name, range)) return "unknown";
    const installed = await read(context, `node_modules/${name}/package.json`);
    if (installed.kind === "missing") return "missing";
    const data = installed.kind === "file" ? json(installed.text) : null;
    if (!data || data.name !== name || typeof data.version !== "string") return "unknown";
    try {
      return satisfies(data.version, range, { includePrerelease: true }) ? "ready" : "missing";
    } catch {
      return "unknown";
    }
  }
  async function dependencies(context: ResolvedNativeBuildReadinessContext) {
    if (context.selection.framework === "flutter") return [];
    const manifest = await read(context, "package.json");
    if (manifest.kind === "missing" && context.selection.framework === "native")
      return [
        readinessRequirement("configuration", "ready"),
        readinessRequirement("project-dependencies", "not-required", null, false),
      ];
    if (manifest.kind !== "file")
      return [
        readinessRequirement("configuration", "unknown", "open-project-setup"),
        readinessRequirement("project-dependencies", "unknown", "open-project-setup"),
      ];
    const parsed = json(manifest.text);
    if (!parsed)
      return [
        readinessRequirement("configuration", "unknown", "open-project-setup"),
        readinessRequirement("project-dependencies", "unknown", "open-project-setup"),
      ];
    const requirements = { ...record(parsed.dependencies), ...record(parsed.devDependencies) };
    const names = Object.keys(requirements);
    let status: CheckStatus = names.length > 512 ? "unknown" : "ready";
    for (const name of names.slice(0, 512)) {
      status = mergeDependencyStatus(
        status,
        await inspectDependency(context, name, requirements[name]),
      );
    }
    // Presence of executable configuration never grants permission to evaluate it.
    const dynamic = await Promise.all(
      ["app.config.js", "app.config.ts", "app.config.mjs", "app.config.cjs"].map((name) =>
        read(context, name, 1),
      ),
    );
    const executableConfig =
      context.selection.framework === "expo" && dynamic.some((file) => file.kind !== "missing");
    return [
      readinessRequirement(
        "configuration",
        executableConfig ? "unknown" : "ready",
        executableConfig ? "open-project-setup" : null,
      ),
      readinessRequirement(
        "project-dependencies",
        status,
        status === "ready" ? null : "open-project-setup",
      ),
    ];
  }
  async function pods(context: ResolvedNativeBuildReadinessContext) {
    if (context.selection.platform !== "ios" || context.selection.framework === "flutter")
      return [];
    const candidates = ["ios/Podfile", "Podfile"];
    let selected: string | null = null;
    for (const candidate of candidates) {
      const file = await read(context, candidate);
      if (file.kind === "file") {
        selected = path.posix.dirname(candidate);
        break;
      }
      if (file.kind !== "missing")
        return [readinessRequirement("cocoapods", "unknown", "open-project-setup")];
    }
    if (selected === null) return [readinessRequirement("cocoapods", "not-required", null, false)];
    const lock = await read(context, path.posix.join(selected, "Podfile.lock"));
    const installed = await read(context, path.posix.join(selected, "Pods/Manifest.lock"));
    const project = await read(
      context,
      path.posix.join(selected, "Pods/Pods.xcodeproj/project.pbxproj"),
      1024 * 1024,
    );
    const status = podsStatus(lock, installed, project);
    return [
      readinessRequirement("cocoapods", status, status === "ready" ? null : "open-project-setup"),
    ];
  }
  return {
    async inspectNative(context) {
      await admitted(context);
      const rows = options.inspectTargets
        ? await options.inspectTargets(context)
        : [readinessRequirement("native-target", "ready")];
      if (context.selection.platform !== "ios") return rows;
      rows.push(
        readinessRequirement(
          "macos",
          platform === "darwin" ? "ready" : "unsupported",
          platform === "darwin" ? null : "select-supported-host",
        ),
      );
      if (platform !== "darwin") return rows;
      const xcode = await probe(context, "xcodebuild", ["-version"]);
      rows.push(
        readinessRequirement(
          "xcode",
          xcode.status,
          xcode.status === "ready" ? null : "show-mac-toolchain-setup",
        ),
      );
      const launch =
        xcode.status === "ready"
          ? await probe(context, "xcodebuild", ["-checkFirstLaunchStatus"])
          : { status: "unknown" as const };
      rows.push(
        readinessRequirement(
          "xcode-first-launch",
          launch.status,
          launch.status === "ready" ? null : "show-mac-toolchain-setup",
        ),
      );
      // Exact runtime/destination availability belongs to the resolved target owner.
      if (
        context.selection.requiresSimulator &&
        !rows.some((row) => row.id === "simulator-runtime")
      ) {
        const runtimes = await probe(context, "xcrun", ["simctl", "list", "runtimes", "--json"]);
        const status = selectedRuntimeStatus(context, runtimes);
        rows.push(
          readinessRequirement(
            "simulator-runtime",
            status,
            status === "ready" ? null : "open-native-preview",
          ),
        );
      }
      return rows;
    },
    async inspectProject(context) {
      await admitted(context);
      const rows = [...(await dependencies(context)), ...(await pods(context))];
      await admitted(context);
      return rows;
    },
    async inspectSource(context) {
      await admitted(context);
      if (
        sameReadinessPeer(context.binding.source, context.binding.target) &&
        context.binding.sourceDigest === null
      )
        return [readinessRequirement("source", "ready")];
      return options.verifySource
        ? options.verifySource(context)
        : [readinessRequirement("source", "unknown", "check-source-sync")];
    },
    async inspectStorage(context) {
      await admitted(context);
      if (options.storage) {
        const result = await options.storage.inspect(context);
        await admitted(context);
        return result;
      }
      if (
        context.binding.intent.kind === "ios-signed-export" &&
        options.inspectExport &&
        !options.localStorageRoots
      )
        return [];
      if (!options.localStorageRoots)
        return [readinessRequirement("storage", "unknown", "check-build-storage")];
      const roots = await options.localStorageRoots(context);
      await admitted(context);
      if (!roots.length || roots.length > 16)
        return [readinessRequirement("storage", "unknown", "check-build-storage")];
      const floor = options.minimumFreeBytes ?? 1;
      if (!Number.isSafeInteger(floor) || floor < 1)
        return [readinessRequirement("storage", "unknown", "check-build-storage")];
      try {
        for (const root of roots) {
          if (!path.isAbsolute(root)) throw new Error();
          await access(root, constants.W_OK);
          await admitted(context);
          const space = await statfs(root, { bigint: true });
          await admitted(context);
          if (space.bavail * space.bsize < BigInt(floor))
            return [readinessRequirement("storage", "missing", "check-build-storage")];
        }
        return [readinessRequirement("storage", "ready")];
      } catch {
        await admitted(context);
        return [readinessRequirement("storage", "unknown", "check-build-storage")];
      }
    },
    ...(options.inspectExport ? { inspectExport: options.inspectExport } : {}),
    ...(options.inspectFlutter ? { inspectFlutter: options.inspectFlutter } : {}),
    ...(options.inspectDesktopSession
      ? { inspectDesktopSession: options.inspectDesktopSession }
      : {}),
  };
}
