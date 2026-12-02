import type { OwnerTransportRoute } from "@getpaseo/client/internal/owner-routing";
import { isLoopbackDirectTcpConnection, type HostConnection } from "@/types/host-connection";

const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm", "ogv"]);
const AUDIO_EXTENSIONS = new Set(["aac", "flac", "m4a", "mp3", "oga", "ogg", "opus", "wav"]);
const IMAGE_EXTENSIONS = new Set([
  "avif",
  "bmp",
  "gif",
  "heic",
  "heif",
  "ico",
  "jpeg",
  "jpg",
  "png",
  "svg",
  "tif",
  "tiff",
  "webp",
]);

function fileExtension(path: string): string | undefined {
  const filename = path.split(/[\\/]/).pop() ?? "";
  return filename.includes(".") ? filename.split(".").pop()?.toLowerCase() : undefined;
}

export function isVideoFilePath(path: string): boolean {
  const extension = fileExtension(path);
  return Boolean(extension && VIDEO_EXTENSIONS.has(extension));
}

/** True for chat-linked recordings the shared audio player can present. */
export function isAudioFilePath(path: string): boolean {
  const extension = fileExtension(path);
  return Boolean(extension && AUDIO_EXTENSIONS.has(extension));
}

/** True for paths whose bytes the image lightbox can present. */
export function isImageFilePath(path: string): boolean {
  const extension = fileExtension(path);
  return Boolean(extension && IMAGE_EXTENSIONS.has(extension));
}

/**
 * A saved connection that reaches a daemon on this computer. The desktop app's
 * built-in daemon listens on loopback TCP, and a plain WebSocket transport does not
 * report a route, so loopback TCP is as host-local as local IPC here.
 */
export function isHostLocalConnection(connection: HostConnection): boolean {
  return (
    connection.type === "directSocket" ||
    connection.type === "directPipe" ||
    isLoopbackDirectTcpConnection(connection)
  );
}

/** Video bytes stay off the relay until a relay media transport is implemented. */
export function canOpenVideoOnRoute(
  route: OwnerTransportRoute | undefined,
  isHostLocal = false,
): boolean {
  if (route?.type === "relay") return false;
  return route?.type === "directTcp" || isHostLocal;
}
