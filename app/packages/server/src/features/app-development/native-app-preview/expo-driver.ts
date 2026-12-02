import path from "node:path";
import { createHash } from "node:crypto";
import { createNativeMetadataGateway } from "./filesystem.js";
import { inspectNativeProjectStructure } from "./discovery.js";
import { runNativeCommand } from "./command.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";
import { startExpoMetro } from "./expo-metro.js";

const IDS = { android: "expo_android", ios: "expo_ios" } as const;
const EXPO_TARGET_IDS = new Set<string>(Object.values(IDS));

function selectExpoTarget(
  inventory: Awaited<ReturnType<NativeWorkspaceDriver["inspect"]>>,
  platform: "ios" | "android",
  selectedMode: boolean,
) {
  const candidates = inventory.targets.filter((target) => target.platform === platform);
  // The standard Android project uses executable autolinking; its adapter validates :app output.
  if (platform === "ios") {
    if (!selectedMode && (candidates.length !== 1 || inventory.setupRequired))
      throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    const buildSelections = new Set(
      candidates.map((target) => target.buildSelectionKey ?? target.id),
    );
    const missing = inventory.requirements.some(
      (requirement) =>
        (!requirement.platform || requirement.platform === platform) &&
        requirement.status !== "ready",
    );
    if (!candidates.length || buildSelections.size !== 1 || missing)
      throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  }
  return candidates[0]?.id ?? "android_expo_app";
}

function developmentClientUrl(config: string) {
  let slug: unknown;
  try {
    slug = JSON.parse(config).slug;
  } catch {
    throw new Error("NATIVE_PREVIEW_FAILED");
  }
  if (typeof slug !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/u.test(slug))
    throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  return `exp+${slug}://expo-development-client/?url=${encodeURIComponent("http://127.0.0.1:8081")}`;
}
type Input = Parameters<NativeWorkspaceDriver["inspect"]>[0];
type LaunchInput = Parameters<NativeWorkspaceDriver["launch"]>[0];
function updateSelection(input: LaunchInput, platform: "ios" | "android") {
  const bundleJavaScript = input.updateMode ? input.updateMode === "bundled" : platform === "ios";
  return { bundleJavaScript, useMetro: !bundleJavaScript || input.updateMode === undefined };
}
function allowed(input: Input) {
  if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
}

/** Passive inspection reads bounded project metadata and never evaluates Expo config. */
export async function inspectExpoProject(input: Input) {
  allowed(input);
  const fs = createNativeMetadataGateway(input.root, input.authorize);
  const manifestPath = path.join(input.root, "package.json");
  if (!(await fs.realpath(manifestPath))) return null;
  let metadata: {
    dependencies?: Record<string, unknown>;
    devDependencies?: Record<string, unknown>;
  };
  try {
    metadata = JSON.parse(await fs.readFile(manifestPath, 256 * 1024));
  } catch {
    throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  }
  const dependencies = {
    ...metadata.devDependencies,
    ...metadata.dependencies,
  };
  if (typeof dependencies.expo !== "string") return null;
  const cli = await fs.realpath(path.join(input.root, "node_modules", "expo", "bin", "cli"));
  allowed(input);
  return {
    cli,
    developmentClient: typeof dependencies["expo-dev-client"] === "string",
  };
}

export function createExpoPreviewDriver(options: {
  native: NativeWorkspaceDriver;
  environment: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  inspect?: typeof inspectExpoProject;
  structure?: typeof inspectNativeProjectStructure;
  run?: typeof runNativeCommand;
  metro?: typeof startExpoMetro;
}): NativeWorkspaceDriver {
  const inspect = options.inspect ?? inspectExpoProject;
  const run = options.run ?? runNativeCommand;
  const platform = options.platform ?? process.platform;
  const environment = {
    ...options.environment,
    CI: "1",
    EXPO_NO_TELEMETRY: "1",
    ELECTRON_RUN_AS_NODE: "1",
  };
  const startPackager = async (input: LaunchInput, cli: string, useMetro: boolean) => {
    input.observations?.step({
      step: "packager",
      phase: useMetro ? "started" : "skipped",
      ...(useMetro ? {} : { reason: "bundled-mode" as const }),
    });
    const metro = useMetro
      ? await (options.metro ?? startExpoMetro)({ ...input, cli, environment })
      : undefined;
    if (metro) input.observations?.step({ step: "packager", phase: "succeeded" });
    return metro;
  };
  const ensureNativeProject = async (
    input: LaunchInput,
    targetPlatform: "ios" | "android",
    command: (args: string[]) => ReturnType<typeof runNativeCommand>,
  ) => {
    const structure = await (options.structure ?? inspectNativeProjectStructure)(input.root);
    // Never regenerate an existing native project, and never use --clean or install packages.
    if (structure.targets.some((target) => target.platform === targetPlatform)) {
      input.observations?.step({ step: "prepare", phase: "skipped", reason: "already-ready" });
      return;
    }
    // New update modes keep dependency installation in explicit project preparation.
    if (input.updateMode) throw new Error("NATIVE_PREVIEW_PREPARATION_REQUIRED");
    // COMPAT(native-preview-update-mode): added in v0.1.9, retain through 2027-10-23 and the supported-peer floor.
    input.observations?.step({ step: "prepare", phase: "started" });
    await command(["prebuild", "--platform", targetPlatform, "--no-install"]);
    input.observations?.step({ step: "prepare", phase: "succeeded" });
    if (targetPlatform !== "ios") return;
    allowed(input);
    const fs = createNativeMetadataGateway(input.root, input.authorize);
    const ios = path.join(input.root, "ios");
    if ((await fs.realpath(ios)) !== path.resolve(ios)) throw new Error("NATIVE_TARGET_DENIED");
    input.observations?.step({ step: "dependencies", phase: "started" });
    const pods = await run("pod", ["install"], {
      cwd: ios,
      env: environment,
      signal: input.signal,
      timeoutMs: 30 * 60_000,
      maxOutputBytes: 4 * 1024 * 1024,
    });
    allowed(input);
    if (pods.exitCode !== 0) throw new Error("NATIVE_PREVIEW_FAILED");
    input.observations?.step({ step: "dependencies", phase: "succeeded" });
  };
  return {
    supportsWatchos: options.native.supportsWatchos === true,
    supportsRuntimeConsole: options.native.supportsRuntimeConsole === true,
    supportsBuildTimeline: options.native.supportsBuildTimeline === true,
    supportsWearos: options.native.supportsWearos === true,
    classifyChange: options.native.classifyChange?.bind(options.native),
    async inspectBuildTarget(input) {
      if (!EXPO_TARGET_IDS.has(input.targetId))
        return options.native.inspectBuildTarget?.(input) ?? null;
      if (!(await inspect(input))) return null;
      const targetPlatform = input.targetId === IDS.ios ? "ios" : "android";
      const inventory = await options.native.inspect(input);
      const targetId = selectExpoTarget(inventory, targetPlatform, true);
      const selection = await options.native.inspectBuildTarget?.({ ...input, targetId });
      allowed(input);
      if (!selection) return null;
      return {
        ...selection,
        targetId: input.targetId,
        framework: "expo",
        targetSelectionRevision: createHash("sha256")
          .update(`${input.targetId}:${selection.targetSelectionRevision}`)
          .digest("hex"),
      };
    },
    async inspect(input) {
      allowed(input);
      const expo = await inspect(input);
      if (!expo) return options.native.inspect(input);
      const watch =
        input.includeWatchos || input.includeWearos
          ? await options.native.inspect(input)
          : undefined;
      const watchTargets =
        watch?.targets.filter(
          (target) => target.platform === "watchos" || target.platform === "wearos",
        ) ?? [];
      const watchRequirements =
        watch?.requirements.filter(
          (item) => item.platform === "watchos" || item.platform === "wearos",
        ) ?? [];
      // Generation and compiler checks occur at launch. Presence is not a successful build.
      return {
        targets: [
          ...["android", ...(platform === "darwin" ? ["ios"] : [])].map((value) => {
            const targetPlatform = value as "android" | "ios";
            return {
              id: IDS[targetPlatform],
              platform: targetPlatform,
              label: `Expo · ${targetPlatform === "ios" ? "iPhone" : "Android"}`,
              variants: [],
              schemes: [],
            };
          }),
          ...watchTargets,
        ],
        requirements: [
          {
            id: "expo-dependencies",
            label: "Expo project dependencies",
            status: expo.cli ? "ready" : "missing",
            detail: expo.cli
              ? "Installed project CLI found. Native preparation and build run when preview starts."
              : "Install this project's dependencies before starting native preview.",
          },
          ...watchRequirements,
        ],
        setupRequired: !expo.cli,
      };
    },
    async launch(input) {
      allowed(input);
      if (!EXPO_TARGET_IDS.has(input.targetId)) return options.native.launch(input);
      const targetPlatform = input.targetId === IDS.ios ? "ios" : "android";
      if (targetPlatform === "ios" && platform !== "darwin")
        throw new Error("NATIVE_IOS_UNSUPPORTED_HOST");
      const expo = await inspect(input);
      if (!expo?.cli) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      if (input.changes?.action === "prepare")
        throw new Error("NATIVE_PREVIEW_PREPARATION_REQUIRED");
      const { bundleJavaScript, useMetro } = updateSelection(input, targetPlatform);
      const command = async (args: string[]) => {
        allowed(input);
        const result = await run(process.execPath, [expo.cli!, ...args], {
          cwd: input.root,
          env: environment,
          signal: input.signal,
          timeoutMs: 30 * 60_000,
          maxOutputBytes: 4 * 1024 * 1024,
          ...(args[0] === "prebuild" ? { onOutput: input.onBuildOutput } : {}),
        });
        allowed(input);
        if (result.exitCode !== 0) throw new Error("NATIVE_PREVIEW_FAILED");
        return result;
      };
      input.phase("building");
      await ensureNativeProject(input, targetPlatform, command);
      let developmentServerUrl: string | undefined;
      if (expo.developmentClient && useMetro) {
        const config = await command(["config", "--type", "public", "--json"]);
        developmentServerUrl = developmentClientUrl(config.stdout);
      }
      const metro = await startPackager(input, expo.cli, useMetro);
      let running: Awaited<ReturnType<NativeWorkspaceDriver["launch"]>> | undefined;
      try {
        allowed(input);
        const inventory = await options.native.inspect(input);
        running = await options.native.launch({
          ...input,
          signal: metro ? AbortSignal.any([input.signal, metro.signal]) : input.signal,
          targetId: selectExpoTarget(inventory, targetPlatform, input.updateMode !== undefined),
          expo: {
            developmentServerUrl,
            androidApp: targetPlatform === "android",
            ...(input.updateMode ? { bundleJavaScript } : {}),
          },
        });
        allowed(input);
        return {
          ...running,
          leaseSignal: metro
            ? AbortSignal.any([running.leaseSignal, metro.signal])
            : running.leaseSignal,
          ...(metro ? { restartPackager: (signal: AbortSignal) => metro.restart(signal) } : {}),
          async stop() {
            try {
              await running!.stop();
            } finally {
              await metro?.stop();
            }
          },
        };
      } catch (error) {
        try {
          await running?.stop();
        } finally {
          await metro?.stop();
        }
        throw error;
      }
    },
  };
}
