import path from "node:path";
import { NativeCommandError } from "./command.js";
import { AndroidTargetError } from "./android-target.js";

const MAX_METADATA_BYTES = 128 * 1024;
const DEFAULT_TIMEOUT_MS = 10 * 60_000;
const MAX_COMMAND_OUTPUT_BYTES = 256 * 1024;

export type AndroidPreviewPhase =
  | "preparing"
  | "building"
  | "installing"
  | "launching"
  | "launched"
  | "stopped"
  | "failed";
export interface AndroidCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}
export interface AndroidFilesystemGateway {
  realpath(filePath: string): Promise<string | null>;
  readFile(filePath: string, maxBytes: number): Promise<string>;
}
export interface AndroidTargetLease {
  avdName: string;
  serial: string;
  emulatorPort: number;
  acquire(signal: AbortSignal): Promise<void>;
  verifyOwnedTarget(signal: AbortSignal): Promise<boolean>;
  release(): Promise<void>;
}
export interface AndroidAdapterOperations {
  platform: NodeJS.Platform;
  filesystem: AndroidFilesystemGateway;
  run(
    executable: string,
    args: readonly string[],
    options: { cwd: string; timeoutMs: number; signal: AbortSignal },
  ): Promise<AndroidCommandResult>;
}
export interface AndroidPreviewAdapterInput {
  rootPath: string;
  projectPath?: string;
  modulePath?: string;
  metadataRelativePath?: string;
  variant: string;
  bundleJavaScript?: boolean;
  target: AndroidTargetLease;
  aaptExecutable?: string;
  timeoutMs?: number;
  operations: AndroidAdapterOperations;
}
export interface AndroidPreviewLaunch {
  applicationId: string;
  activity: string;
  apkPath: string;
  avdName: string;
  serial: string;
}
export interface AndroidPreviewSnapshot {
  phase: AndroidPreviewPhase;
  launch?: AndroidPreviewLaunch;
  diagnostic?: string;
}
export interface AndroidPreviewHandle {
  snapshot(): AndroidPreviewSnapshot;
  stop(): Promise<void>;
}
export type AndroidPreviewErrorCode =
  | "ANDROID_INVALID_INPUT"
  | "ANDROID_BUILD_FAILED"
  | "ANDROID_METADATA_INVALID"
  | "ANDROID_APK_NOT_FOUND"
  | "ANDROID_PACKAGE_UNRESOLVED"
  | "ANDROID_TARGET_DENIED"
  | "ANDROID_DEVICE_FAILED"
  | "ANDROID_PREVIEW_CANCELLED"
  | "ANDROID_CLEANUP_FAILED";
const DIAGNOSTICS: Record<AndroidPreviewErrorCode, string> = {
  ANDROID_INVALID_INPUT: "The Android preview selection is invalid.",
  ANDROID_BUILD_FAILED: "The Android debug build failed.",
  ANDROID_METADATA_INVALID: "The Android build output metadata is invalid.",
  ANDROID_APK_NOT_FOUND: "The selected Android debug output was not found.",
  ANDROID_PACKAGE_UNRESOLVED: "The Android output has no safe launchable application.",
  ANDROID_TARGET_DENIED: "The selected Android preview target is not owned by Amble.",
  ANDROID_DEVICE_FAILED: "The Android preview target failed to start or launch.",
  ANDROID_PREVIEW_CANCELLED: "The Android preview was cancelled.",
  ANDROID_CLEANUP_FAILED: "The Android preview could not be cleaned up safely.",
};
export class AndroidPreviewError extends Error {
  constructor(readonly code: AndroidPreviewErrorCode) {
    super(`${code}: ${DIAGNOSTICS[code]}`);
    this.name = "AndroidPreviewError";
  }
}
function validSegment(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value) && value !== "." && value !== "..";
}
function validateRelativePath(value: string): void {
  if (value === ".") return;
  const segments = value.split(/[\\/]+/u);
  if (segments.some((segment) => !validSegment(segment)))
    throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
}
function resolveInside(root: string, relative: string): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, relative);
  const remainder = path.relative(resolvedRoot, resolved);
  if (remainder.startsWith("..") || path.isAbsolute(remainder))
    throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
  return resolved;
}
function taskName(variant: string): string {
  return `assemble${variant[0]!.toUpperCase()}${variant.slice(1)}`;
}
function gradleTask(projectDirectory: string, moduleDirectory: string, variant: string): string {
  const relative = path.relative(projectDirectory, moduleDirectory).replace(/\\/gu, "/");
  return `${relative && relative !== "." ? `:${relative.split("/").join(":")}:` : ":"}${taskName(variant)}`;
}
function safePackage(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u.test(value);
}
function safeClassName(value: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$/u.test(value);
}
function parseBadging(output: string): { applicationId: string; activity: string } | null {
  const applicationId = /(?:^|\s)package:\s+name='([^']+)'/u.exec(output)?.[1];
  const activity = /(?:^|\s)launchable-activity:\s+name='([^']+)'/u.exec(output)?.[1];
  if (!applicationId || !activity || !safePackage(applicationId)) return null;
  const qualifiedActivity = activity.startsWith(".") ? `${applicationId}${activity}` : activity;
  return safeClassName(qualifiedActivity) ? { applicationId, activity: qualifiedActivity } : null;
}
interface OutputMetadata {
  variantName?: unknown;
  elements?: Array<{ outputFile?: unknown; type?: unknown }>;
}

/** Adapter seam for a core-owned process, target lease, filesystem gateway and preview transport. */
export function createAndroidPreviewAdapter(input: AndroidPreviewAdapterInput) {
  input = {
    ...input,
    operations: {
      ...input.operations,
      filesystem: {
        realpath: input.operations.filesystem.realpath.bind(input.operations.filesystem),
        readFile: input.operations.filesystem.readFile.bind(input.operations.filesystem),
      },
      run: input.operations.run.bind(input.operations),
    },
  };
  if (
    !validSegment(input.variant) ||
    !(
      input.variant === "debug" ||
      input.variant.endsWith("Debug") ||
      (input.bundleJavaScript && input.variant === "release")
    )
  )
    throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
  if (
    !validSegment(input.target.avdName) ||
    input.target.serial !== `emulator-${input.target.emulatorPort}`
  )
    throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
  validateRelativePath(input.projectPath ?? ".");
  validateRelativePath(input.modulePath ?? "app");
  if (input.metadataRelativePath) validateRelativePath(input.metadataRelativePath);
  if (
    !Number.isInteger(input.target.emulatorPort) ||
    input.target.emulatorPort < 5554 ||
    input.target.emulatorPort > 5682 ||
    input.target.emulatorPort % 2 !== 0
  )
    throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
  const rootPath = path.resolve(input.rootPath);
  const projectDirectory = resolveInside(rootPath, input.projectPath ?? ".");
  const moduleDirectory = resolveInside(projectDirectory, input.modulePath ?? "app");
  const outputRoot = resolveInside(moduleDirectory, "build/outputs");
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30 * 60_000)
    throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
  const aapt = input.aaptExecutable ?? "aapt";
  let phase: AndroidPreviewPhase = "preparing";
  let launch: AndroidPreviewLaunch | undefined;
  let startPromise: Promise<AndroidPreviewHandle> | undefined;
  let controller: AbortController | undefined;
  let acquired = false;
  let started = false;
  let removeAbortListener: (() => void) | undefined;
  let diagnostic: string | undefined;
  let stopping: Promise<void> | undefined;
  const target = Object.freeze({
    avdName: input.target.avdName,
    serial: input.target.serial,
    emulatorPort: input.target.emulatorPort,
    acquire: input.target.acquire.bind(input.target),
    verifyOwnedTarget: input.target.verifyOwnedTarget.bind(input.target),
    release: input.target.release.bind(input.target),
  });
  const snapshot = (): AndroidPreviewSnapshot => ({
    phase,
    ...(launch ? { launch: Object.freeze({ ...launch }) } : {}),
    ...(diagnostic ? { diagnostic } : {}),
  });
  async function run(
    executable: string,
    args: readonly string[],
    cwd: string,
  ): Promise<AndroidCommandResult> {
    if (!controller || controller.signal.aborted)
      throw new AndroidPreviewError(
        controller?.signal.aborted ? "ANDROID_PREVIEW_CANCELLED" : "ANDROID_DEVICE_FAILED",
      );
    const result = await input.operations.run(executable, args, {
      cwd,
      timeoutMs,
      signal: controller.signal,
    });
    if (controller.signal.aborted) throw new AndroidPreviewError("ANDROID_PREVIEW_CANCELLED");
    if (
      Buffer.byteLength(result.stdout) + Buffer.byteLength(result.stderr) >
      MAX_COMMAND_OUTPUT_BYTES
    )
      throw new AndroidPreviewError("ANDROID_DEVICE_FAILED");
    return result;
  }
  async function selectApk(): Promise<string> {
    const metadataPath = resolveInside(
      outputRoot,
      input.metadataRelativePath ?? path.join("apk", input.variant, "output-metadata.json"),
    );
    const canonicalMetadata = await input.operations.filesystem.realpath(metadataPath);
    if (!canonicalMetadata || canonicalMetadata !== metadataPath)
      throw new AndroidPreviewError("ANDROID_APK_NOT_FOUND");
    let metadata: OutputMetadata;
    try {
      metadata = JSON.parse(
        await input.operations.filesystem.readFile(canonicalMetadata, MAX_METADATA_BYTES),
      ) as OutputMetadata;
    } catch {
      throw new AndroidPreviewError("ANDROID_METADATA_INVALID");
    }
    if (
      !metadata ||
      !Array.isArray(metadata.elements) ||
      metadata.elements.length > 128 ||
      metadata.variantName !== input.variant
    )
      throw new AndroidPreviewError("ANDROID_METADATA_INVALID");
    const files = (metadata.elements ?? [])
      .filter(
        (element) => element && element.type === "SINGLE" && typeof element.outputFile === "string",
      )
      .map((element) => element.outputFile as string);
    if (files.length !== 1 || !/^[A-Za-z0-9._-]+\.apk$/u.test(files[0]!))
      throw new AndroidPreviewError("ANDROID_METADATA_INVALID");
    const apkPath = resolveInside(path.dirname(metadataPath), files[0]!);
    const canonicalApk = await input.operations.filesystem.realpath(apkPath);
    if (!canonicalApk || path.dirname(canonicalApk) !== path.dirname(canonicalMetadata))
      throw new AndroidPreviewError("ANDROID_APK_NOT_FOUND");
    return canonicalApk;
  }
  async function verifyTargetOrThrow(): Promise<void> {
    if (controller!.signal.aborted) throw new AndroidPreviewError("ANDROID_PREVIEW_CANCELLED");
    if (!(await target.verifyOwnedTarget(controller!.signal)))
      throw new AndroidPreviewError("ANDROID_TARGET_DENIED");
  }
  function requireSuccess(result: AndroidCommandResult, code: AndroidPreviewErrorCode): void {
    if (result.exitCode !== 0) throw new AndroidPreviewError(code);
  }
  function requireLaunchSuccess(result: AndroidCommandResult): void {
    if (result.exitCode !== 0 || /(?:^|\n)\s*Error:/u.test(`${result.stdout}\n${result.stderr}`))
      throw new AndroidPreviewError("ANDROID_DEVICE_FAILED");
  }
  async function performStart(): Promise<AndroidPreviewHandle> {
    try {
      phase = "building";
      const wrapper = path.join(
        projectDirectory,
        input.operations.platform === "win32" ? "gradlew.bat" : "gradlew",
      );
      const wrapperPath = await input.operations.filesystem.realpath(wrapper);
      if (!wrapperPath || wrapperPath !== wrapper)
        throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
      const build = await run(
        wrapperPath,
        [
          gradleTask(projectDirectory, moduleDirectory, input.variant),
          "--no-daemon",
          "-Pandroid.builder.sdkDownload=false",
        ],
        projectDirectory,
      );
      requireSuccess(build, "ANDROID_BUILD_FAILED");
      const apkPath = await selectApk();
      phase = "installing";
      await target.acquire(controller!.signal);
      acquired = true;
      await verifyTargetOrThrow();
      const install = await run("adb", ["-s", target.serial, "install", "-r", apkPath], rootPath);
      requireSuccess(install, "ANDROID_DEVICE_FAILED");
      await verifyTargetOrThrow();
      const badging = await run(aapt, ["dump", "badging", apkPath], rootPath);
      const packageInfo = parseBadging(badging.stdout);
      if (badging.exitCode !== 0 || !packageInfo)
        throw new AndroidPreviewError("ANDROID_PACKAGE_UNRESOLVED");
      phase = "launching";
      const launchResult = await run(
        "adb",
        [
          "-s",
          target.serial,
          "shell",
          "am",
          "start",
          "-W",
          "-n",
          `${packageInfo.applicationId}/${packageInfo.activity}`,
        ],
        rootPath,
      );
      requireLaunchSuccess(launchResult);
      await verifyTargetOrThrow();
      launch = {
        ...packageInfo,
        apkPath,
        avdName: target.avdName,
        serial: target.serial,
      };
      if (controller!.signal.aborted) throw new AndroidPreviewError("ANDROID_PREVIEW_CANCELLED");
      phase = "launched";
      started = true;
      return { snapshot, stop };
    } catch (error) {
      phase = "failed";
      try {
        if (acquired) {
          await target.release();
          acquired = false;
        }
      } catch {
        throw new AndroidPreviewError("ANDROID_CLEANUP_FAILED");
      }
      if (
        error instanceof AndroidPreviewError ||
        error instanceof AndroidTargetError ||
        error instanceof NativeCommandError
      )
        throw error;
      throw new AndroidPreviewError("ANDROID_DEVICE_FAILED");
    }
  }
  async function start(signal?: AbortSignal): Promise<AndroidPreviewHandle> {
    if (signal?.aborted) throw new AndroidPreviewError("ANDROID_PREVIEW_CANCELLED");
    if (startPromise || started || phase === "stopped" || phase === "failed")
      throw new AndroidPreviewError("ANDROID_INVALID_INPUT");
    controller = new AbortController();
    const abort = () => {
      controller?.abort();
      if (started)
        void stop().catch(() => {
          phase = "failed";
          diagnostic = "ANDROID_CLEANUP_FAILED";
        });
    };
    signal?.addEventListener("abort", abort, { once: true });
    removeAbortListener = () => signal?.removeEventListener("abort", abort);
    startPromise = performStart();
    try {
      return await startPromise;
    } finally {
      if (!started) removeAbortListener?.();
      startPromise = undefined;
    }
  }
  async function performStop(): Promise<void> {
    controller?.abort();
    removeAbortListener?.();
    removeAbortListener = undefined;
    if (startPromise) {
      try {
        await startPromise;
      } catch {
        /* performStart owns cleanup */
      }
    }
    if (!acquired) {
      if (phase !== "failed") phase = "stopped";
      return;
    }
    try {
      await target.release();
      acquired = false;
      phase = "stopped";
    } catch {
      phase = "failed";
      throw new AndroidPreviewError("ANDROID_CLEANUP_FAILED");
    }
  }
  function stop(): Promise<void> {
    if (stopping) return stopping;
    stopping = performStop().finally(() => {
      stopping = undefined;
    });
    return stopping;
  }
  return { start, stop, snapshot };
}
