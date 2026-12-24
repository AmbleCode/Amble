import { createHash } from "node:crypto";
import path from "node:path";

/** Local owner transport for a newly initialized desktop-managed home only. */
export function desktopDaemonListen(
  ambleHome: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const paths = platform === "win32" ? path.win32 : path.posix;
  if (!paths.isAbsolute(ambleHome)) {
    throw new Error("[Config] Desktop daemon home must be absolute.");
  }
  if (platform === "win32") {
    const homeIdentity = paths.resolve(ambleHome).toLowerCase();
    const digest = createHash("sha256").update(homeIdentity).digest("hex").slice(0, 32);
    return `\\\\.\\pipe\\amble-desktop-${digest}`;
  }
  const socketPath = paths.join(ambleHome, "daemon.sock");
  // macOS sockaddr_un has 104 bytes including its terminator; Linux permits more.
  // Keep the owner socket inside its private home instead of falling back to /tmp.
  if (Buffer.byteLength(socketPath) > 103) {
    throw new Error("[Config] Desktop daemon socket path is too long; use a shorter daemon home.");
  }
  return socketPath;
}
