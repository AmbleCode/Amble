import { createHash } from "node:crypto";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import { inspectNativeProjectStructure } from "./discovery.js";
import type { IosSelectionFileGateway } from "./ios-selection.js";
import { launchSystemIosPreview, type IosTargetInputBridgeFactory } from "./ios-runtime.js";
import type { IosPreviewPathGateway } from "./ios-adapter.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";
import { createSystemIosPathGateway, createSystemIosSelectionGateway } from "./ios-filesystem.js";
import { inspectIosDestinations, isTablet, offeredTablets } from "./ios-destinations.js";
import { inspectNativeToolchains } from "./toolchains.js";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import type { NativeCommandResult } from "./types.js";
import { inspectExpoProject } from "./expo-project.js";
import type { CarPlayScreen } from "./carplay.js";
import type { ServeSim } from "./serve-sim.js";
import { listApplePreviewSelections } from "./apple-selections.js";
import { isDuo } from "./duo.js";
import type { NativePreviewTarget } from "@getpaseo/protocol/native-preview-control";

export interface SystemIosPreviewDriverOptions {
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  runtime?: string;
  deviceType?: string;
  inputBridge: IosTargetInputBridgeFactory;
  /** Present where the bundled CarPlay helper can run. */
  carPlay?: CarPlayScreen;
  /** Present where serve-sim's addon can run: live video for the phone, watch and CarPlay screens. */
  serveSim?: ServeSim;
  /** Experimental watch targets are opt-in; iPhone behavior stays the default. */
  watchEnabled?: boolean;
  platform?: NodeJS.Platform;
  architecture?: string;
  selectionGateway?: IosSelectionFileGateway;
  pathGateway?: IosPreviewPathGateway;
  run?: typeof runNativeCommand;
  launch?: typeof launchSystemIosPreview;
}
type Inspection = Parameters<NativeWorkspaceDriver["inspect"]>[0];
function allowed(input: Inspection): void {
  if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
}

async function availableDestinations(
  run: (executable: string, args: readonly string[]) => Promise<NativeCommandResult>,
  platform: NodeJS.Platform,
  architecture: string,
  runtime?: string,
  deviceType?: string,
  family: "ios" | "watchos" = "ios",
): Promise<ReturnType<typeof inspectIosDestinations>> {
  if (platform !== "darwin") return [];
  const [runtimeResult, deviceResult] = await Promise.all([
    run("xcrun", ["simctl", "list", "runtimes", "--json"]),
    run("xcrun", ["simctl", "list", "devicetypes", "--json"]),
  ]);
  if (runtimeResult.exitCode !== 0 || deviceResult.exitCode !== 0) return [];
  return inspectIosDestinations(
    runtimeResult.stdout,
    deviceResult.stdout,
    architecture,
    family,
  ).filter(
    (item) =>
      (!runtime || item.runtime === runtime) && (!deviceType || item.deviceType === deviceType),
  );
}

/** Screen size classes as Apple's device names spell them. */
function sizeClass(deviceType: string): string {
  const name = deviceType.slice(deviceType.lastIndexOf(".") + 1);
  return (
    /(Pro-Max|Pro|Plus|Air|Duo|mini|SE|\d+e)\b/u.exec(name)?.[1]?.replace(/^\d+e$/u, "e") ?? ""
  );
}

/**
 * Product policy: offer the newest phone of every size class, then fill up to
 * eight with the next newest. The incoming newest-first order is kept, except that
 * a folding phone never leads: the first entry is what a new install previews, hosts
 * CarPlay and pairs with a Watch, and iPhone Duo has no live video.
 */
export function offeredPhones<T extends { deviceType: string }>(newestFirst: T[]): T[] {
  const classes = new Set<string>();
  const picked = new Set<T>();
  for (const item of newestFirst) {
    const key = sizeClass(item.deviceType);
    if (classes.has(key)) continue;
    classes.add(key);
    picked.add(item);
  }
  for (const item of newestFirst) {
    if (picked.size >= 8) break;
    picked.add(item);
  }
  const offered = newestFirst.filter((item) => picked.has(item));
  const first = offered.findIndex((item) => !isDuo(item.deviceType));
  return first > 0 ? [offered[first]!, ...offered.filter((_, index) => index !== first)] : offered;
}

/** Passive discovery and explicit scheme/destination IDs, revalidated on launch. */
export function createSystemIosPreviewDriver(
  inputOptions: SystemIosPreviewDriverOptions,
): NativeWorkspaceDriver {
  const options = { ...inputOptions };
  const platform = options.platform ?? process.platform;
  const managedRoot = path.resolve(options.managedRoot);
  const environment = nativeToolEnvironment(options.environment);
  const command = options.run ?? runNativeCommand;
  const launch = options.launch ?? launchSystemIosPreview;
  const inventory = async (input: Inspection) => {
    allowed(input);
    const structure = await inspectNativeProjectStructure(input.root);
    structure.targets = structure.targets.filter((target) => target.platform === "ios");
    const run = async (executable: string, args: readonly string[]) => {
      allowed(input);
      try {
        return await command(executable, args, {
          cwd: input.root,
          env: environment,
          signal: input.signal,
          timeoutMs: 10_000,
          maxOutputBytes: 1024 * 1024,
        });
      } catch {
        allowed(input);
        return { exitCode: 1, stdout: "", stderr: "" };
      }
    };
    const toolchains = await inspectNativeToolchains(structure, {
      platform,
      toolchainPaths: {},
      exists: async (file) => {
        try {
          await access(file);
          return true;
        } catch {
          return false;
        }
      },
      run,
    });
    const requirements: Array<{
      id: string;
      label: string;
      status: "ready" | "missing" | "unsupported";
      detail: string;
      platform?: "ios" | "watchos";
    }> = toolchains
      .flatMap((item) => item.requirements)
      .map(({ id, label, status, detail }) => ({ id, label, status, detail }));
    if (!structure.targets.length) return { selections: [], requirements };
    let destinations = await availableDestinations(
      run,
      platform,
      options.architecture ?? process.arch,
      options.runtime,
      options.deviceType,
    );
    const runtimeRequirement = requirements.find((item) => item.id === "ios-simulator-runtime");
    if (runtimeRequirement) {
      runtimeRequirement.status = destinations.length ? "ready" : "missing";
      runtimeRequirement.detail = destinations.length
        ? "Compatible installed iPhone and iPad simulator destinations are available."
        : "Install a compatible iOS runtime in Xcode Settings, then retry.";
    }
    // Phones first: the first entry is the default selection and the watch companion.
    destinations = [
      ...offeredPhones(destinations.filter((item) => !isTablet(item.deviceType))),
      ...offeredTablets(destinations),
    ];
    const includeWatchos = options.watchEnabled && input.includeWatchos === true;
    const watchDestinations = includeWatchos
      ? (
          await availableDestinations(
            run,
            platform,
            options.architecture ?? process.arch,
            undefined,
            undefined,
            "watchos",
          )
        ).slice(0, 8)
      : [];
    const gateway = options.selectionGateway ?? createSystemIosSelectionGateway(input.authorize);
    const selections = await listApplePreviewSelections({
      projectRoot: input.root,
      targets: structure.targets,
      gateway,
      includeWatchos: Boolean(includeWatchos),
      includeCarPlay: Boolean(options.carPlay),
      destinations,
      watchDestinations,
    });
    if (selections.some((entry) => entry.simulatorPlatform === "watchos")) {
      const common = requirements.filter((item) => item.id !== "ios-simulator-runtime");
      requirements.push(
        ...common.map((item) => ({
          label: item.label,
          status: item.status,
          detail: item.detail,
          id: `watch-${item.id}`,
          platform: "watchos" as const,
        })),
      );
      requirements.push({
        id: "watch-simulator-runtime",
        platform: "watchos",
        label: "Watch Simulator runtime",
        status: watchDestinations.length ? "ready" : "missing",
        detail: watchDestinations.length
          ? "Compatible installed Watch Simulator destinations are available."
          : "Install a compatible watchOS runtime in Xcode Settings, then retry.",
      });
      requirements.push({
        id: "watch-companion-runtime",
        platform: "watchos",
        label: "Paired iPhone Simulator",
        status: destinations.length ? "ready" : "missing",
        detail:
          "Watch previews create a disposable iPhone and Watch simulator pair. Install a compatible iOS runtime in Xcode Settings.",
      });
      for (const item of requirements) item.platform ??= "ios";
    }
    if (!selections.length)
      requirements.push({
        id: "ios-shared-scheme",
        label: "Shared iOS scheme",
        status: "missing",
        detail:
          "In Xcode, share an application scheme with a Debug run configuration, then retry Preview.",
      });
    allowed(input);
    return { selections, requirements };
  };
  return {
    supportsWatchos: platform === "darwin" && options.watchEnabled === true,
    supportsRuntimeConsole: true,
    supportsBuildTimeline: true,
    async inspectBuildTarget(input) {
      const selected = (await inventory(input)).selections.find(
        (item) => item.id === input.targetId,
      );
      if (!selected) return null;
      const gateway = options.selectionGateway ?? createSystemIosSelectionGateway(input.authorize);
      const read = () => gateway.read(input.root, selected.scheme.schemePath, 256 * 1024);
      const before = await read();
      const current = (await inventory(input)).selections.find(
        (item) => item.id === input.targetId,
      );
      const after = await read();
      allowed(input);
      if (!current || JSON.stringify(current) !== JSON.stringify(selected) || before !== after)
        throw new Error("NATIVE_SESSION_STALE");
      return {
        targetId: selected.id,
        platform: selected.simulatorPlatform,
        kind: selected.target.kind,
        projectPath: selected.target.projectPath.replaceAll("\\", "/"),
        scheme: selected.scheme.scheme,
        targetSelectionRevision: createHash("sha256")
          .update(JSON.stringify(selected))
          .update(before)
          .digest("hex"),
      };
    },
    async inspectDevices(input) {
      allowed(input);
      if (platform !== "darwin") return { devices: [] };
      const run = async (executable: string, args: readonly string[]) => {
        allowed(input);
        try {
          return await command(executable, args, {
            cwd: input.root,
            env: environment,
            signal: input.signal,
            timeoutMs: 10_000,
            maxOutputBytes: 1024 * 1024,
          });
        } catch {
          allowed(input);
          return { exitCode: 1, stdout: "", stderr: "" };
        }
      };
      let destinations = await availableDestinations(
        run,
        platform,
        options.architecture ?? process.arch,
        options.runtime,
        options.deviceType,
      );
      destinations = [
        ...offeredPhones(destinations.filter((item) => !isTablet(item.deviceType))),
        ...offeredTablets(destinations),
      ];
      allowed(input);
      return {
        devices: destinations.slice(0, 32).map((item) => ({
          id: item.id,
          platform: "ios" as const,
          label: item.label.slice(0, 256),
        })),
      };
    },
    async inspect(input) {
      const { selections, requirements } = await inventory(input);
      return {
        targets: selections.map((selected) => {
          const { id, target, scheme, destination, simulatorPlatform, carPlay } = selected;
          const entry: NativePreviewTarget & { buildSelectionKey: string; optional?: true } = {
            id,
            buildSelectionKey: JSON.stringify([target.projectPath, scheme.scheme]),
            platform: simulatorPlatform,
            label:
              `${target.displayName} / ${scheme.scheme}${destination ? ` / ${carPlay ? "CarPlay on " : ""}${destination.label}` : ""}`.slice(
                0,
                256,
              ),
            variants: [],
            schemes: [scheme.scheme],
          };
          if (carPlay || (destination && isTablet(destination.deviceType))) entry.optional = true;
          return entry;
        }),
        requirements,
        setupRequired: requirements.some((item) => item.status !== "ready"),
      };
    },
    async launch(input) {
      allowed(input);
      if (platform !== "darwin") throw new Error("NATIVE_IOS_UNSUPPORTED_HOST");
      const { selections, requirements } = await inventory({
        ...input,
        includeWatchos: options.watchEnabled,
      });
      const selected = selections.find((entry) => entry.id === input.targetId);
      if (
        !selected?.destination ||
        requirements.some(
          (item) =>
            (!item.platform || item.platform === selected.simulatorPlatform) &&
            item.status !== "ready",
        )
      )
        throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      await mkdir(managedRoot, { recursive: true });
      const artifactRoot = await resolveNativeArtifactLocation(
        managedRoot,
        path.join(
          managedRoot,
          createHash("sha256")
            .update(
              input.previewId ? `${input.workspaceId}\0${input.previewId}` : input.workspaceId,
            )
            .digest("hex"),
        ),
      );
      await mkdir(artifactRoot, { recursive: true });
      const scratchRoot = await resolveNativeArtifactLocation(
        artifactRoot,
        path.join(artifactRoot, "scratch"),
      );
      await mkdir(scratchRoot, { recursive: true });
      allowed(input);
      input.phase("building");
      const expo = await inspectExpoProject(input);
      return launch({
        developmentServerUrl: input.expo?.developmentServerUrl,
        onBuildOutput: input.onBuildOutput,
        observations: input.observations,
        projectRoot: input.root,
        target: selected.target,
        scheme: selected.scheme.scheme,
        simulatorPlatform: selected.simulatorPlatform,
        ...(selected.companion
          ? {
              companion: {
                runtime: selected.companion.runtime,
                deviceType: selected.companion.deviceType,
              },
            }
          : {}),
        runtime: selected.destination.runtime,
        deviceType: selected.destination.deviceType,
        artifactRoot,
        bundleJavaScript:
          selected.simulatorPlatform === "ios" && (input.expo?.bundleJavaScript ?? Boolean(expo)),
        scratchRoot,
        env: environment,
        signal: input.signal,
        authorize: input.authorize,
        pathGateway:
          options.pathGateway ?? createSystemIosPathGateway(input.authorize, managedRoot),
        inputBridge: options.inputBridge,
        ...(selected.carPlay ? { carPlay: options.carPlay } : {}),
        ...(options.serveSim ? { serveSim: options.serveSim } : {}),
        platform,
        timeoutMs: 30 * 60_000,
        phase: input.phase,
      });
    },
  };
}
