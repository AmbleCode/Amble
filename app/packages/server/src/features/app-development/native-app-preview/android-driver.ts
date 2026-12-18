import { createHash } from "node:crypto";
import { access, mkdir, opendir, realpath, rm } from "node:fs/promises";
import path from "node:path";
import {
  androidSelectionRefusal,
  inspectAndroidSelections,
  type AndroidSelection,
} from "./android-selection.js";
import { inspectNativeProjectStructure } from "./discovery.js";
import { inspectNativeToolchains } from "./toolchains.js";
import { createNativeMetadataGateway } from "./filesystem.js";
import {
  androidJavaHome,
  androidSdkCandidates,
  nativeToolEnvironment,
  withAndroidJavaHome,
} from "./environment.js";
import { provisionManagedAndroidAvd } from "./android-provision.js";
import { launchSystemAndroidPreview } from "./android-runtime.js";
import { runNativeCommand } from "./command.js";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";
import { inspectExpoProject } from "./expo-project.js";
import { installedWearImages } from "./wear-metadata.js";
import {
  inspectWearChoices,
  wearTarget,
  wearRequirements,
  wearViewOnly,
  type WearPreviewChoice,
} from "./wear-selection.js";
import type { NativePreviewRequirement } from "@getpaseo/protocol/native-preview-control";

const selectionId = (value: AndroidSelection) =>
  `android_${createHash("sha256")
    .update(
      `${value.projectPath}\0${value.modulePath}\0${value.variantName}\0${
        value.applicationId ?? ""
      }`,
    )
    .digest("hex")
    .slice(0, 24)}`;

function selectedApplication(
  input: Parameters<NativeWorkspaceDriver["launch"]>[0],
  selections: AndroidSelection[],
  watch?: WearPreviewChoice,
): AndroidSelection | undefined {
  if (watch) return watch.selection;
  if (input.expo?.androidApp)
    return {
      projectPath: "android",
      modulePath: "app",
      variantName: input.expo.bundleJavaScript ? "release" : "debug",
      bundleJavaScript: input.expo.bundleJavaScript,
      applicationId: null,
    };
  return selections.find((candidate) => selectionId(candidate) === input.targetId);
}
function allowedVariant(selection: AndroidSelection | undefined): selection is AndroidSelection {
  if (!selection) return false;
  return (
    (selection.bundleJavaScript === true && selection.variantName === "release") ||
    /^(?:debug|[A-Za-z][A-Za-z0-9_]*Debug)$/u.test(selection.variantName)
  );
}
function metadataPathForVariant(variant: string): string | undefined {
  if (variant === "release") return path.join("apk", "release", "output-metadata.json");
  if (variant === "debug") return undefined;
  const flavor = variant.slice(0, -"Debug".length);
  return path.join("apk", flavor, "debug", "output-metadata.json");
}
const exists = async (candidate: string) => {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
};
const contained = (root: string, candidate: string): boolean => {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};
async function directories(root: string): Promise<string[]> {
  const result: string[] = [];
  try {
    let count = 0;
    for await (const entry of await opendir(root)) {
      if (++count > 512) return [];
      if (entry.isDirectory() && !entry.isSymbolicLink()) result.push(entry.name);
    }
  } catch {
    return [];
  }
  return result.sort();
}

/** Installed tools only. Vendor downloads and license acceptance have a separate setup owner. */
export function createSystemAndroidPreviewDriver(options: {
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  /** Returns the canonical Amble-managed cmdline-tools installation, when installed. */
  commandLineToolsRoot?: () => Promise<string | undefined>;
  /** Returns only a fully verified Amble-owned SDK package set. */
  managedAndroidSdkRoot?: () => Promise<string | undefined>;
  /** Returns only a fully verified Amble-owned JDK 17 home. */
  managedJavaHome?: () => Promise<string | undefined>;
  platform?: NodeJS.Platform;
  wearEnabled?: boolean;
  architecture?: string;
  launch?: typeof launchSystemAndroidPreview;
}): NativeWorkspaceDriver {
  const managedRoot = path.resolve(options.managedRoot);
  const platform = options.platform ?? process.platform;
  const architecture = options.architecture ?? process.arch;
  const supportsWearos =
    options.wearEnabled === true &&
    ["darwin", "linux", "win32"].includes(platform) &&
    ["x64", "arm64"].includes(architecture) &&
    !(platform === "win32" && architecture === "arm64");
  const baseEnvironment = nativeToolEnvironment(options.environment);
  const ports = new Set<number>();
  const ownedLocation = async (candidate: string | undefined): Promise<string | undefined> => {
    if (!candidate || !path.isAbsolute(candidate) || candidate.includes("\0")) return undefined;
    const root = await realpath(managedRoot).catch(() => null);
    const canonical = await realpath(candidate).catch(() => null);
    return root && canonical && contained(root, canonical) ? canonical : undefined;
  };
  const java = async (): Promise<string | undefined> => {
    const existing = await androidJavaHome(baseEnvironment, platform, exists);
    if (existing) return existing;
    const managed = await ownedLocation(await options.managedJavaHome?.());
    if (!managed) return undefined;
    const canonical = await realpath(managed).catch(() => null);
    if (!canonical || canonical !== managed) return undefined;
    const suffix = platform === "win32" ? ".exe" : "";
    return (await exists(path.join(managed, "bin", `java${suffix}`))) &&
      (await exists(path.join(managed, "bin", `javac${suffix}`)))
      ? managed
      : undefined;
  };
  const hasPlatform = async (root: string, api: number) =>
    (await exists(path.join(root, "platforms", `android-${api}`, "android.jar"))) ||
    (await exists(path.join(root, "platforms", `android-${api}.0`, "android.jar")));
  const missingPlatformRequirements = async (
    root: string | undefined,
    api: number | undefined,
  ): Promise<NativePreviewRequirement[]> =>
    api && root && !(await hasPlatform(root, api))
      ? [
          {
            id: "android-sdk-platform",
            label: `Android SDK platform ${api}`,
            status: "missing",
            detail: `This project compiles against Android platform ${api}, which is not installed. Amble can install it into its own Android SDK after you read and accept the Android SDK licence.`,
          },
        ]
      : [];
  /** The first complete SDK, preferring one that already holds the platform the project compiles against. */
  const sdk = async (requiredPlatform?: number) => {
    const managed = await ownedLocation(await options.managedAndroidSdkRoot?.());
    const candidates = [
      ...androidSdkCandidates(baseEnvironment, platform),
      ...(managed ? [managed] : []),
    ];
    const complete: string[] = [];
    for (const candidate of candidates) {
      const canonical = await realpath(candidate).catch(() => null);
      if (
        canonical &&
        !complete.includes(canonical) &&
        (await exists(
          path.join(canonical, "platform-tools", platform === "win32" ? "adb.exe" : "adb"),
        ))
      )
        complete.push(canonical);
    }
    if (requiredPlatform)
      for (const candidate of complete)
        if (await hasPlatform(candidate, requiredPlatform)) return candidate;
    return complete[0];
  };
  const managedCommandTools = async (): Promise<string | undefined> => {
    if (!options.commandLineToolsRoot) return undefined;
    const canonical = await ownedLocation(await options.commandLineToolsRoot());
    if (!canonical) return undefined;
    const version = path.basename(canonical);
    if (!/^(?:latest|[0-9]+(?:\.[0-9]+){0,3})$/u.test(version)) return undefined;
    const suffix = platform === "win32" ? ".bat" : "";
    if (
      !(await exists(path.join(canonical, "lib", "sdkmanager-classpath.jar"))) ||
      !(await exists(path.join(canonical, "bin", `avdmanager${suffix}`)))
    )
      return undefined;
    return canonical;
  };
  const selections = async (input: Parameters<NativeWorkspaceDriver["inspect"]>[0]) =>
    inspectAndroidSelections({
      projectDirectory: input.root,
      filesystem: createNativeMetadataGateway(input.root, input.authorize),
      expo: Boolean(await inspectExpoProject(input)),
    });
  const watchChoices = async (
    input: Parameters<NativeWorkspaceDriver["inspect"]>[0],
    inventory: Awaited<ReturnType<typeof selections>>,
    sdkRoot: string | undefined,
  ) => {
    const images = sdkRoot
      ? await installedWearImages({
          sdkRoot,
          architecture,
          filesystem: createNativeMetadataGateway(sdkRoot, input.authorize),
          directories,
          signal: input.signal,
          authorize: input.authorize,
        })
      : [];
    return inspectWearChoices({
      root: input.root,
      selections: inventory.selections,
      filesystem: createNativeMetadataGateway(input.root, input.authorize),
      images,
    });
  };
  const selectedWatch = async (
    input: Parameters<NativeWorkspaceDriver["launch"]>[0],
    inventory: Awaited<ReturnType<typeof selections>>,
    sdkRoot: string | undefined,
  ) => {
    if (!input.targetId.startsWith("wearos_")) return undefined;
    if (!supportsWearos) throw new Error("NATIVE_TARGET_DENIED");
    const choice = (await watchChoices(input, inventory, sdkRoot)).watches.find(
      (item) => item.id === input.targetId,
    );
    if (!choice?.image) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    return choice;
  };
  return {
    supportsWearos,
    supportsRuntimeConsole: true,
    supportsBuildTimeline: true,
    async inspectBuildTarget(input) {
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const selected = (await selections(input)).selections.find(
        (item) => selectionId(item) === input.targetId,
      );
      if (!selected) return null;
      const filesystem = createNativeMetadataGateway(input.root, input.authorize);
      const files = [
        path.join(selected.projectPath, "settings.gradle"),
        path.join(selected.projectPath, "settings.gradle.kts"),
        path.join(selected.modulePath, "build.gradle"),
        path.join(selected.modulePath, "build.gradle.kts"),
      ];
      const read = () =>
        Promise.all(
          files.map((file) =>
            filesystem.readFile(path.resolve(input.root, file), 256 * 1024).catch(() => null),
          ),
        );
      const before = await read();
      const current = (await selections(input)).selections.find(
        (item) => selectionId(item) === input.targetId,
      );
      const after = await read();
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      if (
        !current ||
        JSON.stringify(selected) !== JSON.stringify(current) ||
        JSON.stringify(before) !== JSON.stringify(after)
      )
        throw new Error("NATIVE_SESSION_STALE");
      return {
        targetId: input.targetId,
        platform: "android",
        kind: "android-gradle",
        projectPath: selected.projectPath.replaceAll("\\", "/"),
        variant: selected.variantName,
        targetSelectionRevision: createHash("sha256")
          .update(JSON.stringify([selected, before]))
          .digest("hex"),
      };
    },
    async inspectDevices(input) {
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const sdkRoot = await sdk();
      const commandLineToolsRoot = await managedCommandTools();
      const javaHome = await java();
      const env = {
        ...withAndroidJavaHome(baseEnvironment, javaHome, platform),
        ...(sdkRoot ? { ANDROID_HOME: sdkRoot, ANDROID_SDK_ROOT: sdkRoot } : {}),
      };
      const status = await inspectNativeToolchains(
        {
          rootPath: input.root,
          targets: [
            {
              platform: "android",
              kind: "android-gradle",
              projectPath: ".",
              displayName: "Android",
            },
          ],
        },
        {
          platform,
          toolchainPaths: { javaHome, androidSdkRoot: sdkRoot, commandLineToolsRoot },
          exists,
          listDirectories: directories,
          run: (executable, args, command) =>
            runNativeCommand(executable, args, {
              cwd: input.root,
              env,
              signal: input.signal,
              timeoutMs: command?.timeoutMs ?? 5000,
            }),
        },
      );
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const targets = status.find((item) => item.platform === "android")?.availableTargets ?? [];
      const devices = targets.slice(0, 32).map((entry) => {
        const name = entry.startsWith("Android virtual device: ")
          ? entry.slice("Android virtual device: ".length)
          : null;
        return {
          id: name
            ? `android_avd_${createHash("sha256").update(name).digest("hex").slice(0, 16)}`
            : "android_emulator_running",
          platform: "android" as const,
          label: (name ? `Android emulator · ${name}` : "Android emulator · running").slice(0, 256),
        };
      });
      return { devices };
    },
    async inspect(input) {
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const structure = await inspectNativeProjectStructure(input.root);
      structure.targets = structure.targets.filter((target) => target.platform === "android");
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      // An unrelated platform's optional installer must not gate an iOS/web project.
      if (!structure.targets.length) return { targets: [], requirements: [], setupRequired: false };
      const inventory = await selections(input);
      const requiredPlatform = inventory.selections[0]?.compileSdk;
      const sdkRoot = await sdk(requiredPlatform);
      const watch =
        supportsWearos && input.includeWearos
          ? await watchChoices(input, inventory, sdkRoot)
          : undefined;
      const commandLineToolsRoot = await managedCommandTools();
      const javaHome = await java();
      const env = {
        ...withAndroidJavaHome(baseEnvironment, javaHome, platform),
        ...(sdkRoot ? { ANDROID_HOME: sdkRoot, ANDROID_SDK_ROOT: sdkRoot } : {}),
      };
      const status = await inspectNativeToolchains(structure, {
        platform,
        toolchainPaths: { javaHome, androidSdkRoot: sdkRoot, commandLineToolsRoot },
        exists,
        listDirectories: directories,
        run: (executable, args, command) =>
          runNativeCommand(executable, args, {
            cwd: input.root,
            env,
            signal: input.signal,
            timeoutMs: command?.timeoutMs ?? 5000,
          }),
      });
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const requirements: NativePreviewRequirement[] = status
        .flatMap((toolchain) => toolchain.requirements)
        .slice(0, 32)
        .map(({ id, label, status: readiness, detail }) => ({
          id,
          label,
          status: readiness,
          detail,
        }));
      if (!inventory.selections.length)
        requirements.push({
          id: "android-application-selection",
          label: "Android application target",
          status: "unsupported",
          detail: `ANDROID_INVALID_INPUT · ${androidSelectionRefusal(inventory.diagnostics)}`.slice(
            0,
            512,
          ),
        });
      requirements.push(...(await missingPlatformRequirements(sdkRoot, requiredPlatform)));
      if (watch) for (const item of requirements) item.platform = "android";
      const watches = watch?.watches ?? [];
      const watchSetup = watches.length
        ? wearRequirements(
            requirements,
            watches.some((choice) => Boolean(choice.image)),
          )
        : [];
      return {
        targets: [
          ...(watch?.phone ?? inventory.selections).map((selection) => ({
            id: selectionId(selection),
            platform: "android" as const,
            label: `Android · ${selection.modulePath.replaceAll("\\", "/")} · ${
              selection.variantName
            }`.slice(0, 160),
            variants: selection.bundleJavaScript ? [] : [selection.variantName],
            schemes: [],
          })),
          ...watches.map(wearTarget),
        ],
        requirements: [...requirements, ...watchSetup],
        setupRequired: [...requirements, ...watchSetup].some(
          (requirement) => requirement.status !== "ready",
        ),
      };
    },
    async launch(input) {
      if (!input.authorize() || input.signal.aborted) throw new Error("NATIVE_TARGET_DENIED");
      const inventory = await selections(input);
      const sdkRoot = await sdk(
        inventory.selections.find((entry) => selectionId(entry) === input.targetId)?.compileSdk,
      );
      const watch = await selectedWatch(input, inventory, sdkRoot);
      const selection = selectedApplication(input, inventory.selections, watch);
      const commandLineToolsRoot = await managedCommandTools();
      const javaHome = await java();
      if (!allowedVariant(selection) || !sdkRoot || !["x64", "arm64"].includes(architecture))
        throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      const commandSlots = commandLineToolsRoot
        ? [path.basename(commandLineToolsRoot)]
        : (await directories(path.join(sdkRoot, "cmdline-tools"))).filter((name) =>
            /^(?:latest|[0-9]+(?:\.[0-9]+){0,3})$/u.test(name),
          );
      const buildTools = (await directories(path.join(sdkRoot, "build-tools")))
        .filter((name) => /^[0-9]+\.[0-9]+\.[0-9]+$/u.test(name))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      if (!commandSlots.length || !buildTools.length) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      await mkdir(managedRoot, { recursive: true });
      const slot = createHash("sha256")
        .update(input.previewId ? `${input.workspaceId}\0${input.previewId}` : input.workspaceId)
        .digest("hex")
        .slice(0, 24);
      const workspaceRoot = await resolveNativeArtifactLocation(
        managedRoot,
        path.join(managedRoot, slot),
      );
      await mkdir(workspaceRoot, { recursive: true });
      const gateway = createNativeMetadataGateway(workspaceRoot, input.authorize);
      const sdkGateway = createNativeMetadataGateway(sdkRoot, input.authorize);
      const managedToolsGateway = commandLineToolsRoot
        ? createNativeMetadataGateway(commandLineToolsRoot, input.authorize)
        : undefined;
      const isUnder = (root: string, candidate: string) => contained(root, candidate);
      const readMetadataPath = (candidate: string, maxBytes: number) => {
        if (isUnder(sdkRoot, candidate)) return sdkGateway.readFile(candidate, maxBytes);
        if (managedToolsGateway && isUnder(commandLineToolsRoot!, candidate))
          return managedToolsGateway.readFile(candidate, maxBytes);
        return gateway.readFile(candidate, maxBytes);
      };
      const realpathMetadataPath = (candidate: string) => {
        if (isUnder(sdkRoot, candidate)) return sdkGateway.realpath(candidate);
        if (managedToolsGateway && isUnder(commandLineToolsRoot!, candidate))
          return managedToolsGateway.realpath(candidate);
        return gateway.realpath(candidate);
      };
      const avd = await provisionManagedAndroidAvd({
        sdkRoot,
        managedRoot: workspaceRoot,
        architecture: architecture as "x64" | "arm64",
        ...(watch?.image ? { wearImage: watch.image } : {}),
        commandLineToolsVersion: commandSlots.at(-1)!,
        ...(commandLineToolsRoot ? { commandLineToolsRoot } : {}),
        env: withAndroidJavaHome(baseEnvironment, javaHome, platform),
        signal: input.signal,
        authorize: input.authorize,
        filesystem: {
          exists,
          realpath: realpathMetadataPath,
          readFile: readMetadataPath,
          mkdir: async (candidate) => {
            const canonical = await resolveNativeArtifactLocation(workspaceRoot, candidate);
            await mkdir(canonical, { recursive: true });
          },
          removeOwnedAvd: async (directory, iniPath) => {
            for (const candidate of [directory, iniPath]) {
              const canonical = await resolveNativeArtifactLocation(workspaceRoot, candidate);
              if (path.dirname(canonical) !== path.join(workspaceRoot, "avd-v1"))
                throw new Error("ANDROID_PROVISION_CLEANUP_FAILED");
              await rm(canonical, { recursive: candidate === directory, force: true });
            }
          },
        },
      });
      const port = Array.from({ length: 8 }, (_, index) => 5582 + index * 2).find(
        (candidate) => !ports.has(candidate),
      );
      if (port === undefined) throw new Error("NATIVE_PREVIEW_BUSY");
      ports.add(port);
      try {
        input.phase("building");
        const running = await (options.launch ?? launchSystemAndroidPreview)({
          projectRoot: input.root,
          expo: input.expo,
          onBuildOutput: input.onBuildOutput,
          observations: input.observations,
          ...selection,
          variant: selection.variantName,
          metadataRelativePath: metadataPathForVariant(selection.variantName),
          sdkRoot,
          buildToolsVersion: buildTools[0]!,
          avdHome: avd.avdHome,
          avdName: avd.avdName,
          emulatorPort: port,
          ...(watch ? { wearos: true } : {}),
          env: withAndroidJavaHome(baseEnvironment, javaHome, platform),
          signal: input.signal,
          authorize: input.authorize,
          phase: input.phase,
        });
        return {
          ...(watch ? wearViewOnly(running) : running),
          async stop() {
            await running.stop();
            ports.delete(port);
          },
        };
      } catch (error) {
        ports.delete(port);
        throw error;
      }
    },
  };
}
