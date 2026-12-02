import { isFdroidBuild } from "@/constants/build-profile";
import { isNative } from "@/constants/platform";
import { isElectronRuntime } from "@/desktop/host";

/**
 * True when this runtime can open a camera to scan a pairing QR code. Native builds ship the
 * camera dependency (F-Droid does not). Browsers, including the phone preview, qualify only when
 * they expose a camera API in a secure context; permission itself is requested on the scan step.
 */
export function canScanQr(): boolean {
  if (isFdroidBuild) return false;
  if (isNative) return true;
  if (typeof navigator === "undefined") return false;
  const secure = typeof window === "undefined" || window.isSecureContext !== false;
  return secure && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** True when this runtime can search the local network. A hosted browser cannot. */
export function canSearchLocalNetwork(): boolean {
  return isNative || isElectronRuntime();
}
