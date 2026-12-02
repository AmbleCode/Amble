import { existsSync, unlinkSync } from "node:fs";
import { createServer as createHTTPServer } from "node:http";
import type { Logger } from "pino";
import { desktopDaemonListen } from "../../../server/desktop-daemon-listen.js";

/**
 * A desktop-managed daemon with a legacy loopback TCP listen keeps serving
 * the WebSocket/HTTP API on TCP, but owner pairing routes require local IPC:
 * requirePreviewLocalOwner rejects every TCP peer because loopback TCP is
 * reachable by untrusted web content and is not owner authority. Bind a
 * secondary owner-only IPC listener on the canonical desktop path so Pair
 * Device regains its pipe-gated channel without moving the primary listen
 * target. Returns null when the daemon is not desktop-managed, already
 * listens on IPC, or the pipe is unavailable (callers keep serving TCP and
 * pairing reports the host as unavailable).
 */
export async function startDesktopOwnerIpcListener(input: {
  requestListener: Parameters<typeof createHTTPServer>[1];
  paseoHome: string;
  desktopManaged: boolean;
  listenTarget: { type: string };
  logger: Pick<Logger, "info" | "warn">;
}): Promise<{ server: ReturnType<typeof createHTTPServer>; path: string } | null> {
  if (!input.desktopManaged || input.listenTarget.type !== "tcp") {
    return null;
  }
  let ownerListen: string;
  try {
    ownerListen = desktopDaemonListen(input.paseoHome);
  } catch (error) {
    input.logger.warn(
      { err: error, code: "OWNER_IPC_UNAVAILABLE" },
      "Desktop owner IPC unavailable; device pairing requires the built-in host pipe",
    );
    return null;
  }
  const server = createHTTPServer(input.requestListener);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      if (ownerListen.startsWith("/") && existsSync(ownerListen)) {
        unlinkSync(ownerListen);
      }
      server.listen(ownerListen, () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    server.close();
    input.logger.warn(
      { err: error, code: "OWNER_IPC_UNAVAILABLE", path: ownerListen },
      "Desktop owner IPC unavailable; device pairing requires the built-in host pipe",
    );
    return null;
  }
  input.logger.info({ path: ownerListen }, "Owner IPC listening");
  return { server, path: ownerListen };
}

export async function stopDesktopOwnerIpcListener(
  listener: { server: ReturnType<typeof createHTTPServer>; path: string } | null,
): Promise<void> {
  if (!listener) {
    return;
  }
  listener.server.closeAllConnections();
  await new Promise<void>((resolve) => listener.server.close(() => resolve()));
  if (listener.path.startsWith("/") && existsSync(listener.path)) {
    unlinkSync(listener.path);
  }
}
