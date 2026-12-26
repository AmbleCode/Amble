import type { StreamDenialCode } from "@getpaseo/protocol/remote-desktop";
import { isValidNativeClipboardPng } from "@getpaseo/protocol/native-clipboard-image";
import {
  isValidNativeClipboardRequest,
  isValidNativeClipboardText,
  type NativeClipboardExtras,
  type NativeClipboardResult,
  type StreamDesktopGrant,
} from "@getpaseo/protocol/whole-desktop";

/** Request shape and grant rules that do not depend on host state. Undefined means acceptable. */
export function clipboardRequestRejection(
  grant: StreamDesktopGrant,
  operation: "read" | "write",
  text: string | undefined,
  extras: NativeClipboardExtras | undefined,
): StreamDenialCode | undefined {
  if (operation !== "read" && operation !== "write") return "STREAM_INPUT_DENIED";
  // Writing, and any automatic-sync read, needs control. View-only never syncs.
  if ((operation === "write" || extras?.sync === true) && grant !== "desktop-control")
    return "STREAM_INPUT_DENIED";
  return isValidNativeClipboardRequest(operation, text, extras) ? undefined : "STREAM_INPUT_DENIED";
}

/** True for requests that only a host advertising `nativeClipboardSync` understands. */
export function needsClipboardSync(extras: NativeClipboardExtras | undefined): boolean {
  return extras?.png !== undefined || extras?.sync === true;
}

/**
 * Whether a host answer is one this request could have produced. Sync-only answers are never passed on to
 * a request that did not ask for them, and every payload is checked again here.
 */
export function clipboardResultAllowed(
  result: NativeClipboardResult,
  operation: "read" | "write",
  extras: NativeClipboardExtras | undefined,
): boolean {
  const syncRead = operation === "read" && extras?.sync === true;
  switch (result.status) {
    case "read":
      return operation === "read" && isValidNativeClipboardText(result.text);
    case "written":
      return operation === "write";
    case "concealed":
    case "empty":
      return syncRead;
    case "image":
      return syncRead && extras?.images === true && isValidNativeClipboardPng(result.base64);
    default:
      return true;
  }
}
