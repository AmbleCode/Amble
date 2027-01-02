import type { CaptureClientErrorInput } from "./store";
import { nativeFatalLocations } from "./native-fatal-location";

export interface ClientErrorErrorUtils {
  getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
}

export interface ClientErrorCaptureEnvironment {
  addEventListener?: (type: string, listener: (event: unknown) => void) => void;
  removeEventListener?: (type: string, listener: (event: unknown) => void) => void;
  ErrorUtils?: ClientErrorErrorUtils;
}

interface WebErrorEvent {
  error?: unknown;
  message?: unknown;
}

interface WebRejectionEvent {
  reason?: unknown;
}

let activeTeardown: (() => void) | null = null;

type CaptureStore = typeof import("./store");
let loadedStore: CaptureStore | null = null;
let storeLoad: Promise<CaptureStore> | null = null;

function loadCaptureStore(): Promise<CaptureStore> {
  if (loadedStore) return Promise.resolve(loadedStore);
  storeLoad ??= import("./store").then((store) => {
    loadedStore = store;
    return store;
  });
  return storeLoad;
}

// Keep the startup hook independent of the client error store. Loading it while the
// app entry is registering its root can fail before the recovery UI has a chance to
// appear on a device.
function recordCapturedError(input: CaptureClientErrorInput): void {
  void loadCaptureStore()
    .then(({ captureClientError }) => {
      captureClientError(input);
      // The resolved value is unused; the chain exists only for its side effects.
      return undefined;
    })
    .catch(() => {
      // Capture must never become another unhandled error or prevent the native
      // runtime's existing global handler from receiving the first error.
    });
}

function installWebCapture(environment: ClientErrorCaptureEnvironment): () => void {
  const onError = (event: unknown) => {
    const candidate = event as WebErrorEvent | null;
    const error = candidate?.error ?? undefined;
    const message = typeof candidate?.message === "string" ? candidate.message : undefined;
    recordCapturedError({ source: "global", error, message, code: "CLIENT_UNHANDLED_ERROR" });
  };
  const onRejection = (event: unknown) => {
    const candidate = event as WebRejectionEvent | null;
    const reason = candidate?.reason ?? undefined;
    recordCapturedError({
      source: "global",
      error: reason,
      message: typeof reason === "string" ? reason : undefined,
      code: "CLIENT_UNHANDLED_REJECTION",
    });
  };
  environment.addEventListener?.("error", onError);
  environment.addEventListener?.("unhandledrejection", onRejection);
  return () => {
    environment.removeEventListener?.("error", onError);
    environment.removeEventListener?.("unhandledrejection", onRejection);
  };
}

function installErrorUtilsCapture(environment: ClientErrorCaptureEnvironment): () => void {
  const utils = environment.ErrorUtils;
  if (!utils?.setGlobalHandler) return () => {};
  const previous = utils.getGlobalHandler?.();
  utils.setGlobalHandler((error, isFatal) => {
    const code = isFatal ? "CLIENT_FATAL_ERROR" : "CLIENT_UNHANDLED_ERROR";
    if (isFatal) {
      const locations = nativeFatalLocations(error);
      if (locations) {
        try {
          console.error(`[AmbleNativeFatal] ${locations}`);
        } catch {
          // Diagnostics must not prevent delegation to the existing runtime owner.
        }
      }
    }
    recordCapturedError({ source: "global", error, code });
    previous?.(error, isFatal);
  });
  return () => {
    if (previous) utils.setGlobalHandler?.(previous);
  };
}

/**
 * Installs the platform global error hooks exactly once. Native errors delegate to the
 * previously installed handler so the existing runtime behavior is preserved.
 */
export function installGlobalClientErrorCapture(
  environment: ClientErrorCaptureEnvironment = globalThis as ClientErrorCaptureEnvironment,
): () => void {
  if (activeTeardown) return activeTeardown;
  const release = environment.addEventListener
    ? installWebCapture(environment)
    : installErrorUtilsCapture(environment);
  const teardown = () => {
    if (activeTeardown !== teardown) return;
    activeTeardown = null;
    release();
  };
  activeTeardown = teardown;
  return teardown;
}
