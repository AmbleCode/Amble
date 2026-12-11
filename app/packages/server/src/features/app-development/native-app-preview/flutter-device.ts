import { NativePreviewViewportSchema } from "@getpaseo/protocol/native-preview";
import type { NativePreviewResolvedTarget } from "./channel.js";
import type { FlutterContext } from "./flutter-project.js";
import type { NativeLaunchObservations } from "./workspace-host.js";
import { nativeToolEnvironment } from "./environment.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

export type FlutterView = Pick<NativePreviewResolvedTarget, "viewport" | "capture" | "input">;
export interface FlutterDevice extends FlutterContext {
  deviceId: string;
  environment: NodeJS.ProcessEnv;
  verify(signal: AbortSignal): Promise<boolean>;
  bindApplication(): Promise<{ applicationId: string; view: FlutterView }>;
  stop(): Promise<void>;
}
export interface FlutterDeviceInput extends FlutterContext {
  platform?: NodeJS.Platform;
  workspaceId: string;
  previewId?: string;
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  observations?: NativeLaunchObservations;
}
export interface FlutterBuildStorage {
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  /** Host-selected verified launcher prefix; never supplied by a remote request. */
  launcher?: { executable: string; args: readonly string[]; workspaceRoot: string };
}
/** Preserve host-selected build cache locations without forwarding provider credentials. */
export function flutterToolEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const environment = nativeToolEnvironment(source);
  for (const key of [
    "PUB_CACHE",
    "GRADLE_USER_HOME",
    "XDG_CACHE_HOME",
    "CLANG_MODULE_CACHE_PATH",
    "SWIFT_MODULE_CACHE_PATH",
    "SWIFT_MODULECACHE_PATH",
  ]) {
    const value = source[key];
    if (value && value.length <= 32768 && !value.includes("\0")) environment[key] = value;
  }
  return environment;
}
export function flutterPngViewport(bytes: Uint8Array) {
  if (
    bytes.byteLength < 33 ||
    bytes.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES ||
    ![137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  )
    throw new Error("NATIVE_FRAME_INVALID");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR")
    throw new Error("NATIVE_FRAME_INVALID");
  return Object.freeze(
    NativePreviewViewportSchema.parse({ width: view.getUint32(16), height: view.getUint32(20) }),
  );
}
/** Await every owned operation before target disposal, including in-flight input bridge startup. */
export function createFlutterOperations() {
  const pending = new Set<Promise<unknown>>();
  let closed = false;
  return {
    async run<T>(operation: () => Promise<T>): Promise<T> {
      if (closed) throw new Error("NATIVE_SESSION_STALE");
      if (pending.size >= 4) throw new Error("NATIVE_PREVIEW_BUSY");
      const work = Promise.resolve().then(operation);
      pending.add(work);
      try {
        return await work;
      } finally {
        pending.delete(work);
      }
    },
    async close() {
      closed = true;
      await Promise.allSettled(pending);
    },
  };
}
