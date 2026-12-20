import path from "node:path";
import type { NativeCommandResult, NativeProjectTarget } from "./types.js";

export type IosPreviewErrorCode =
  | "NATIVE_IOS_UNSUPPORTED_HOST"
  | "NATIVE_IOS_TARGET_INVALID"
  | "NATIVE_IOS_BUILD_FAILED"
  | "NATIVE_IOS_INSTALL_FAILED"
  | "NATIVE_IOS_LAUNCH_FAILED"
  | "NATIVE_IOS_CLEANUP_FAILED"
  | "NATIVE_IOS_CANCELED"
  /** A watch-only app without WKWatchOnly hangs `simctl launch` for about five minutes. */
  | "NATIVE_IOS_WATCH_ONLY_REQUIRED";

export class IosPreviewAdapterError extends Error {
  constructor(
    readonly code: IosPreviewErrorCode,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "IosPreviewAdapterError";
  }
}

export interface IosPreviewProcess {
  wait(options: { signal: AbortSignal; timeoutMs: number }): Promise<NativeCommandResult>;
  terminate(): Promise<void>;
}

/** The existing workspace process owner is injected here; this feature owns no registry. */
export interface IosPreviewProcessOwner {
  start(
    executable: string,
    args: readonly string[],
    options: { cwd: string; env: Readonly<Record<string, string>> },
  ): Promise<IosPreviewProcess>;
  run(
    executable: string,
    args: readonly string[],
    options: {
      cwd: string;
      env: Readonly<Record<string, string>>;
      signal: AbortSignal;
      timeoutMs: number;
    },
  ): Promise<NativeCommandResult>;
}

export interface IosSimulatorLease {
  readonly simulatorId: string;
  install(
    appPath: string,
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<NativeCommandResult>;
  launch(
    bundleId: string,
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<NativeCommandResult>;
  terminate(
    bundleId: string,
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<NativeCommandResult>;
  release(): Promise<void>;
}

export interface IosSimulatorOwner {
  acquire(
    simulatorId: string,
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<IosSimulatorLease>;
}

/** Host filesystem gateway; implementations must resolve symlinks and enforce workspace policy. */
export interface IosPreviewPathGateway {
  validateSourceTarget(projectRoot: string, targetPath: string): Promise<void>;
  validateArtifactRoot(projectRoot: string, artifactRoot: string): Promise<void>;
  /** Resolve existing ancestors of a prospective build output and enforce the managed root. */
  resolveArtifactLocation(artifactRoot: string, appPath: string): Promise<string>;
  validateArtifact(artifactRoot: string, appPath: string): Promise<void>;
}

export interface IosPreviewLaunchRequest {
  projectRoot: string;
  target: NativeProjectTarget;
  scheme: string;
  simulatorId: string;
  /** A Amble-managed artifact directory outside the project source tree. */
  artifactRoot: string;
  /** Expo previews embed JavaScript in a simulator Release build. No store publication. */
  bundleJavaScript?: boolean;
  simulatorPlatform?: "ios" | "watchos";
  /** CarPlay entitlements reach a simulator only in a locally signed build. */
  carPlay?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  phase?(value: "building" | "installing" | "launching"): void;
}

export interface IosPreviewSession {
  readonly bundleId: string;
  readonly simulatorId: string;
  stop(): Promise<void>;
}

function invalid(message: string): IosPreviewAdapterError {
  return new IosPreviewAdapterError("NATIVE_IOS_TARGET_INVALID", message);
}
function safeIdentifier(value: string, label: string): void {
  if (!value || value.length > 160 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value))
    throw invalid(`Invalid ${label}`);
}
function sourceContained(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
}
function projectArgument(target: NativeProjectTarget): {
  flag: "-workspace" | "-project";
  path: string;
} {
  if (target.platform === "ios" && target.kind === "ios-xcode-workspace")
    return { flag: "-workspace", path: target.projectPath };
  if (target.platform === "ios" && target.kind === "ios-xcode-project")
    return { flag: "-project", path: target.projectPath };
  throw invalid("The selected target is not a supported iOS project");
}
function commandFailed(code: IosPreviewErrorCode): IosPreviewAdapterError {
  return new IosPreviewAdapterError(code, "The iOS preview host operation failed");
}
/**
 * A watch-only simulator app must declare WKWatchOnly. Without it `simctl launch` waits its full
 * timeout (about five minutes) before failing. Read the built Info.plist and refuse immediately
 * with a code that names the fix.
 */
async function assertWatchOnlyApp(
  owner: IosPreviewProcessOwner,
  request: IosPreviewLaunchRequest,
  appPath: string,
  env: Readonly<Record<string, string>>,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<void> {
  const missing = () =>
    new IosPreviewAdapterError(
      "NATIVE_IOS_WATCH_ONLY_REQUIRED",
      "This Watch app does not declare WKWatchOnly, so the simulator cannot launch it. Add WKWatchOnly = YES to the Watch app's Info.plist (watch-only apps) and retry.",
    );
  try {
    const result = await owner.run(
      "plutil",
      ["-extract", "WKWatchOnly", "raw", "-o", "-", path.join(appPath, "Info.plist")],
      {
        cwd: request.projectRoot,
        env,
        signal,
        timeoutMs: Math.min(timeoutMs, 10_000),
      },
    );
    if (signal.aborted || result.exitCode !== 0 || result.stdout.trim() !== "true") throw missing();
  } catch (error) {
    if (signal.aborted)
      throw new IosPreviewAdapterError("NATIVE_IOS_CANCELED", "The iOS preview was canceled");
    if (error instanceof IosPreviewAdapterError) throw error;
    throw missing();
  }
}

function parseBuildSettings(
  stdout: string,
  family: "ios" | "watchos" = "ios",
): { appPath: string; bundleId: string } | null {
  try {
    if (Buffer.byteLength(stdout, "utf8") > 1024 * 1024) return null;
    const parsed = JSON.parse(stdout) as Array<{ buildSettings?: Record<string, unknown> }>;
    if (!Array.isArray(parsed) || parsed.length > 64) return null;
    const applications = parsed.filter((entry) => {
      const settings = entry.buildSettings;
      return (
        (family !== "watchos" || settings?.PLATFORM_NAME === "watchsimulator") &&
        (settings?.PRODUCT_TYPE === "com.apple.product-type.application" ||
          settings?.WRAPPER_EXTENSION === "app")
      );
    });
    if (applications.length !== 1) return null;
    const settings = applications[0]?.buildSettings;
    const directory = settings?.TARGET_BUILD_DIR;
    const product = settings?.FULL_PRODUCT_NAME;
    const bundleId = settings?.PRODUCT_BUNDLE_IDENTIFIER;
    if (
      typeof directory !== "string" ||
      typeof product !== "string" ||
      typeof bundleId !== "string"
    )
      return null;
    safeIdentifier(bundleId, "bundle identifier");
    if (
      !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,159}\.app$/u.test(product) ||
      product.includes("..") ||
      !path.isAbsolute(directory)
    )
      return null;
    return { appPath: path.join(directory, product), bundleId };
  } catch {
    return null;
  }
}

/** "-" is Xcode's ad-hoc "Sign to Run Locally"; it needs no team or certificate. */
function simulatorSigning(carPlay = false) {
  const env = { CODE_SIGNING_ALLOWED: carPlay ? "YES" : "NO", CODE_SIGNING_REQUIRED: "NO" };
  const signingArgs = Object.entries(env).map(([name, value]) => `${name}=${value}`);
  if (carPlay) signingArgs.push("CODE_SIGN_IDENTITY=-");
  return { env, signingArgs };
}

async function prepareIosBuildRequest(
  request: IosPreviewLaunchRequest,
  pathGateway: IosPreviewPathGateway,
  platform?: NodeJS.Platform,
) {
  if ((platform ?? process.platform) !== "darwin")
    throw new IosPreviewAdapterError(
      "NATIVE_IOS_UNSUPPORTED_HOST",
      "iOS previews require a Mac host",
    );
  const signal = request.signal ?? new AbortController().signal;
  const timeoutMs = request.timeoutMs ?? 120_000;
  const abort = () => {
    if (signal.aborted)
      throw new IosPreviewAdapterError("NATIVE_IOS_CANCELED", "The iOS preview was canceled");
  };
  abort();
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30 * 60_000)
    throw invalid("Invalid operation timeout");
  const project = projectArgument(request.target);
  // Parentheses are common in Xcode scheme names such as "App (iOS)"; arguments never reach a shell.
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,159}$/u.test(request.scheme))
    throw invalid("Invalid scheme");
  safeIdentifier(request.simulatorId, "simulator identifier");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
      request.simulatorId,
    )
  )
    throw invalid("Invalid simulator identifier");
  if (!path.isAbsolute(request.projectRoot) || !path.isAbsolute(request.artifactRoot))
    throw invalid("Preview paths must be absolute");
  if (sourceContained(request.projectRoot, request.artifactRoot))
    throw invalid("Artifacts must be outside the project source tree");
  if (request.target.projectPath.includes("..") || path.isAbsolute(request.target.projectPath))
    throw invalid("Invalid Xcode project path");
  try {
    await pathGateway.validateSourceTarget(
      request.projectRoot,
      path.resolve(request.projectRoot, project.path),
    );
    abort();
    await pathGateway.validateArtifactRoot(request.projectRoot, request.artifactRoot);
  } catch {
    throw invalid("The selected iOS paths are not authorized");
  }
  abort();
  const watch = request.simulatorPlatform === "watchos";
  if (watch && request.bundleJavaScript)
    throw invalid("Watch previews require a native watch scheme");
  const simulator = {
    ios: { label: "iOS", sdk: "iphonesimulator" },
    watchos: { label: "watchOS", sdk: "watchsimulator" },
  }[request.simulatorPlatform ?? "ios"];
  const destination = `platform=${simulator.label} Simulator,id=${request.simulatorId}`;
  const { env, signingArgs } = simulatorSigning(request.carPlay);
  const commonArgs = [
    project.flag,
    path.resolve(request.projectRoot, project.path),
    "-scheme",
    request.scheme,
    "-sdk",
    simulator.sdk,
    "-configuration",
    request.bundleJavaScript ? "Release" : "Debug",
    "-destination",
    destination,
    "-derivedDataPath",
    request.artifactRoot,
    ...signingArgs,
  ];
  return { signal, timeoutMs, abort, env, commonArgs };
}

async function cleanupFailedIosLaunch(
  lease: IosSimulatorLease | undefined,
  launched: boolean,
  bundleId: string,
  timeoutMs: number,
  buildProcess: IosPreviewProcess,
): Promise<void> {
  let cleanupFailed = false;
  if (lease && launched) {
    try {
      if (
        (
          await lease.terminate(bundleId, {
            signal: new AbortController().signal,
            timeoutMs,
          })
        ).exitCode !== 0
      )
        cleanupFailed = true;
    } catch {
      cleanupFailed = true;
    }
  }
  if (lease) {
    try {
      await lease.release();
    } catch {
      cleanupFailed = true;
    }
  }
  try {
    await buildProcess.terminate();
  } catch {
    cleanupFailed = true;
  }
  if (cleanupFailed) throw commandFailed("NATIVE_IOS_CLEANUP_FAILED");
}

export function createIosPreviewAdapter(
  owner: IosPreviewProcessOwner,
  simulatorOwner: IosSimulatorOwner,
  pathGateway: IosPreviewPathGateway,
  options: { platform?: NodeJS.Platform } = {},
) {
  owner = { start: owner.start.bind(owner), run: owner.run.bind(owner) };
  simulatorOwner = { acquire: simulatorOwner.acquire.bind(simulatorOwner) };
  pathGateway = {
    validateSourceTarget: pathGateway.validateSourceTarget.bind(pathGateway),
    validateArtifactRoot: pathGateway.validateArtifactRoot.bind(pathGateway),
    resolveArtifactLocation: pathGateway.resolveArtifactLocation.bind(pathGateway),
    validateArtifact: pathGateway.validateArtifact.bind(pathGateway),
  };
  const platform = options.platform;
  return {
    async start(request: IosPreviewLaunchRequest): Promise<IosPreviewSession> {
      request = { ...request, target: { ...request.target } };
      const { signal, timeoutMs, abort, env, commonArgs } = await prepareIosBuildRequest(
        request,
        pathGateway,
        platform,
      );
      const settingsArgs = [...commonArgs, "-showBuildSettings", "-json"];
      request.phase?.("building");
      const buildArgs = [...commonArgs, "build"];
      let settings: NativeCommandResult;
      try {
        settings = await owner.run("xcodebuild", settingsArgs, {
          cwd: request.projectRoot,
          env,
          signal,
          timeoutMs,
        });
      } catch {
        if (signal.aborted)
          throw new IosPreviewAdapterError("NATIVE_IOS_CANCELED", "The iOS preview was canceled");
        throw commandFailed("NATIVE_IOS_BUILD_FAILED");
      }
      if (settings.exitCode !== 0) throw commandFailed("NATIVE_IOS_BUILD_FAILED");
      const output = parseBuildSettings(settings.stdout, request.simulatorPlatform);
      if (!output) throw invalid("Xcode returned an artifact outside the Amble build directory");
      try {
        output.appPath = await pathGateway.resolveArtifactLocation(
          request.artifactRoot,
          output.appPath,
        );
        if (!sourceContained(request.artifactRoot, output.appPath))
          throw invalid("Xcode returned an artifact outside the Amble build directory");
      } catch {
        throw invalid("Xcode returned an artifact outside the Amble build directory");
      }
      abort();
      let buildProcess: IosPreviewProcess;
      try {
        buildProcess = await owner.start("xcodebuild", buildArgs, {
          cwd: request.projectRoot,
          env,
        });
      } catch {
        throw signal.aborted
          ? new IosPreviewAdapterError("NATIVE_IOS_CANCELED", "The iOS preview was canceled")
          : commandFailed("NATIVE_IOS_BUILD_FAILED");
      }
      let lease: IosSimulatorLease | undefined;
      let launched = false;
      let operationError: IosPreviewErrorCode = "NATIVE_IOS_BUILD_FAILED";
      try {
        const build = await buildProcess.wait({ signal, timeoutMs });
        abort();
        if (build.exitCode !== 0) throw commandFailed("NATIVE_IOS_BUILD_FAILED");
        await buildProcess.terminate();
        abort();
        await pathGateway.validateArtifact(request.artifactRoot, output.appPath);
        abort();
        if (request.simulatorPlatform === "watchos")
          await assertWatchOnlyApp(owner, request, output.appPath, env, signal, timeoutMs);
        abort();
        lease = await simulatorOwner.acquire(request.simulatorId, { signal, timeoutMs });
        lease = {
          simulatorId: lease.simulatorId,
          install: lease.install.bind(lease),
          launch: lease.launch.bind(lease),
          terminate: lease.terminate.bind(lease),
          release: lease.release.bind(lease),
        };
        abort();
        if (lease.simulatorId !== request.simulatorId)
          throw invalid("Simulator owner returned a different target");
        request.phase?.("installing");
        operationError = "NATIVE_IOS_INSTALL_FAILED";
        const install = await lease.install(output.appPath, { signal, timeoutMs });
        abort();
        if (install.exitCode !== 0) throw commandFailed("NATIVE_IOS_INSTALL_FAILED");
        request.phase?.("launching");
        operationError = "NATIVE_IOS_LAUNCH_FAILED";
        const launch = await lease.launch(output.bundleId, { signal, timeoutMs });
        launched = true;
        abort();
        if (launch.exitCode !== 0) throw commandFailed("NATIVE_IOS_LAUNCH_FAILED");
      } catch (error) {
        await cleanupFailedIosLaunch(lease, launched, output.bundleId, timeoutMs, buildProcess);
        if (signal.aborted)
          throw new IosPreviewAdapterError("NATIVE_IOS_CANCELED", "The iOS preview was canceled");
        throw error instanceof IosPreviewAdapterError ? error : commandFailed(operationError);
      }
      let stopped = false;
      let stopping: Promise<void> | undefined;
      let terminated = false;
      const stop = (): Promise<void> => {
        if (stopping) return stopping;
        if (stopped) return Promise.resolve();
        signal.removeEventListener("abort", onAbort);
        stopping = (async () => {
          let failed = false;
          if (lease) {
            try {
              if (!terminated) {
                if (
                  (
                    await lease.terminate(output.bundleId, {
                      signal: new AbortController().signal,
                      timeoutMs: Math.min(timeoutMs, 10_000),
                    })
                  ).exitCode !== 0
                )
                  failed = true;
                else terminated = true;
              }
            } catch {
              failed = true;
            }
            try {
              await lease.release();
              stopped = true;
            } catch {
              failed = true;
            }
          }
          if (failed) throw commandFailed("NATIVE_IOS_CLEANUP_FAILED");
        })().finally(() => {
          stopping = undefined;
        });
        return stopping;
      };
      const onAbort = () => {
        void stop().catch(() => {
          /* The retained session permits an explicit cleanup retry. */
        });
      };
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) {
        await stop();
        abort();
      }
      return { bundleId: output.bundleId, simulatorId: request.simulatorId, stop };
    },
  };
}
