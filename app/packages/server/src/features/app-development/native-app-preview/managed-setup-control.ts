import type {
  NativePreviewControlRequest,
  NativePreviewControlResponse,
  NativeToolSetup,
} from "@getpaseo/protocol/native-preview-control";
import type { AndroidManagedSetup } from "./android-managed-setup.js";

type Result = NativePreviewControlResponse["payload"]["result"];
const denied = (): Result => ({ ok: false, code: "NATIVE_TARGET_DENIED" });
function setupFailureCode(error: unknown): NonNullable<NativeToolSetup["code"]> {
  const code = error instanceof Error ? error.message : "";
  switch (code) {
    case "ANDROID_SETUP_LICENSE_REQUIRED":
    case "ANDROID_SETUP_PATH_DENIED":
    case "ANDROID_SETUP_CANCELLED":
    case "ANDROID_SETUP_DISK_FULL":
      return code;
    case "ANDROID_SDK_DISK_FULL":
      return "ANDROID_SETUP_DISK_FULL";
    case "ANDROID_SDK_PATH_DENIED":
      return "ANDROID_SETUP_PATH_DENIED";
    case "ANDROID_SDK_CANCELLED":
    case "ANDROID_JDK_CANCELLED":
      return "ANDROID_SETUP_CANCELLED";
    default:
      return "ANDROID_SETUP_UNAVAILABLE";
  }
}

/** Setup jobs belong to the existing workspace/session lease, including cancellation. */
export function createNativeSetupControl(options: {
  setup: AndroidManagedSetup;
  signal: AbortSignal;
  authorized(): boolean;
}) {
  let active: { controller: AbortController; done: Promise<void> } | undefined;
  let disposed = false;
  let state: NativeToolSetup | undefined;
  let preparing = false;
  let revision = 0;
  let preparation: Promise<void> | undefined;
  const allowed = () => !disposed && !options.signal.aborted && options.authorized();
  const abort = () => active?.controller.abort();
  options.signal.addEventListener("abort", abort);
  const inspect = async () => {
    if (state) return state;
    const value = await options.setup.inspect();
    const packages = await options.setup.inspectSdkPackages?.();
    const jdk = await options.setup.inspectJdk?.();
    if (!allowed()) throw new Error("NATIVE_TARGET_DENIED");
    const manifest = value.manifest;
    state = {
      artifactId: manifest.id,
      version: manifest.version,
      sourceUrl: manifest.sourceUrl,
      sha256: manifest.sha256,
      licenseText: manifest.licenseText,
      licenseTextDigest: manifest.licenseTextDigest,
      bytes: manifest.bytes,
      ...(packages ? { packages: [...packages] } : {}),
      ...(jdk
        ? {
            jdk: {
              state: jdk.state,
              ...(jdk.reason ? { reason: jdk.reason } : {}),
              ...(jdk.offer ? { offer: jdk.offer } : {}),
            },
          }
        : {}),
      status: value.status === "unsupported" ? "failed" : value.status,
      ...(value.status === "unsupported" ? { code: "ANDROID_SETUP_UNAVAILABLE" as const } : {}),
    };
    return state;
  };
  return {
    async request(action: NativePreviewControlRequest["action"]): Promise<Result> {
      if (!allowed()) return denied();
      if (action.kind === "setup-cancel") {
        revision++;
        abort();
        await preparation?.catch(() => {});
        await active?.done;
        if (!allowed()) return denied();
        state = undefined;
        return { ok: true, setup: await inspect() };
      }
      if (action.kind === "setup-inspect" && !active && !preparing && state?.status !== "failed")
        state = undefined;
      if (action.kind === "setup-inspect" || action.kind === "setup-status")
        return { ok: true, setup: await inspect() };
      if (action.kind !== "setup-install") return denied();
      if (active || preparing) return { ok: false, code: "NATIVE_PREVIEW_BUSY" };
      preparing = true;
      const requestedRevision = revision;
      let packageId: string | undefined;
      let selectedJdk = false;
      try {
        await inspect();
        if (!allowed() || requestedRevision !== revision) return denied();
        if (action.acceptance.artifactId !== state?.artifactId) {
          const selected = state?.packages?.find(
            (item) => item.offer?.artifactId === action.acceptance.artifactId,
          );
          const offer = selected?.offer ?? state?.jdk?.offer;
          selectedJdk = !selected && state?.jdk?.offer?.artifactId === action.acceptance.artifactId;
          if (
            (!selected && !selectedJdk) ||
            !offer ||
            (selectedJdk ? !options.setup.installJdk : !options.setup.installSdkPackage) ||
            action.acceptance.version !== offer.version ||
            action.acceptance.sourceUrl !== offer.sourceUrl ||
            action.acceptance.sha256 !== offer.sha256 ||
            action.acceptance.licenseTextDigest !== offer.licenseTextDigest
          )
            return { ok: false, code: "NATIVE_PREVIEW_UNAVAILABLE" };
          packageId = selectedJdk ? "android-temurin-jdk17" : selected!.id;
        } else {
          preparation = options.setup.recordAcceptance(action.acceptance);
          await preparation;
        }
        if (!allowed() || requestedRevision !== revision) return denied();
        if (!action.acceptance.accepted) {
          state = undefined;
          return { ok: true, setup: await inspect() };
        }
      } finally {
        preparing = false;
        preparation = undefined;
      }
      const controller = new AbortController();
      const entry = { controller, done: Promise.resolve() };
      active = entry;
      state = {
        ...state!,
        status: "downloading",
        ...(packageId ? { activePackageId: packageId } : {}),
      };
      entry.done = Promise.resolve()
        .then(async () => {
          if (!allowed() || controller.signal.aborted) return undefined;
          if (selectedJdk)
            await options.setup.installJdk!(
              action.acceptance,
              controller.signal,
              (bytes, total) => {
                if (
                  allowed() &&
                  active === entry &&
                  !controller.signal.aborted &&
                  Number.isSafeInteger(bytes) &&
                  bytes >= 0 &&
                  bytes <= total
                )
                  state = { ...state!, downloadedBytes: bytes };
              },
            );
          else if (packageId)
            await options.setup.installSdkPackage!(
              packageId,
              action.acceptance,
              controller.signal,
              (bytes, total) => {
                if (
                  allowed() &&
                  active === entry &&
                  !controller.signal.aborted &&
                  Number.isSafeInteger(bytes) &&
                  bytes >= 0 &&
                  bytes <= total
                )
                  state = { ...state!, downloadedBytes: bytes };
              },
            );
          else await options.setup.install(controller.signal);
          return undefined;
        })
        .then(async () => {
          if (allowed() && !controller.signal.aborted) {
            if (packageId) {
              const previous = state;
              state = undefined;
              try {
                await inspect();
              } catch (error) {
                state = previous;
                throw error;
              }
            } else state = { ...state!, status: "installed" };
          }
          return undefined;
        })
        .catch((error: unknown) => {
          if (allowed()) state = { ...state!, status: "failed", code: setupFailureCode(error) };
        })
        .finally(() => {
          if (active === entry) {
            active = undefined;
            if (allowed() && controller.signal.aborted)
              state = { ...state!, status: "failed", code: "ANDROID_SETUP_CANCELLED" };
          }
        });
      return { ok: true, setup: state };
    },
    async dispose() {
      disposed = true;
      revision++;
      options.signal.removeEventListener("abort", abort);
      abort();
      await preparation?.catch(() => {});
      await active?.done;
    },
  };
}
