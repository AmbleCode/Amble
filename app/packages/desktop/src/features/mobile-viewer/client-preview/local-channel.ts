import http from "node:http";
import { connect } from "node:net";
import { readFile, stat } from "node:fs/promises";
import { WebSocket } from "ws";
import { resolvePaseoHomePath } from "@getpaseo/server/paseo-home";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";
import { resolveDaemonInstancePath } from "@getpaseo/server/daemon-control";
import type { RelayOffer } from "../../../daemon/encrypted-relay.js";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { LOCAL_NATIVE_PREVIEW_PATH } from "@getpaseo/server/native-app-preview";
import { NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES } from "@getpaseo/protocol/native-preview";

async function selectedSocket(): Promise<string | null> {
  let listen: unknown;
  if (process.versions.electron) {
    const { resolveDesktopDaemonStatus } = await import("../../../daemon/daemon-manager.js");
    const status = await resolveDesktopDaemonStatus();
    listen = status.status === "running" ? status.listen : null;
  } else {
    // The localhost Node gateway uses only its process-selected profile, never browser input.
    const file = resolveDaemonInstancePath(resolvePaseoHomePath());
    if ((await stat(file)).size > 8192) return null;
    listen = JSON.parse(await readFile(file, "utf8")).listen;
  }
  if (typeof listen !== "string") return null;
  const socket = listen.replace(/^(?:pipe|unix):\/\//, "");
  return socket.startsWith("\\\\.\\pipe\\") || socket.startsWith("/") ? socket : null;
}

/** RTC data must use IPC even when the managed daemon's primary API uses TCP. */
export function rtcSocketForDaemonInstance(status: {
  listen: string | null;
  home: string;
  desktopManaged: boolean;
}): string | null {
  const listen = status.listen?.replace(/^(?:pipe|unix):\/\//, "");
  if (listen?.startsWith("\\\\.\\pipe\\") || listen?.startsWith("/")) return listen;
  if (!status.desktopManaged) return null;
  try {
    return desktopDaemonListen(status.home);
  } catch {
    return null;
  }
}

async function selectedRtcSocket(): Promise<string | null> {
  // A rendered frame uses a fresh RTC data channel. Read the selected home
  // lock directly; matchingRtcLocalSocket attests the live pipe's host key on
  // every channel and the daemon binds the engine-only session secret.
  const home = resolvePaseoHomePath();
  const file = resolveDaemonInstancePath(home);
  if ((await stat(file)).size > 8192) return null;
  const lock = JSON.parse(await readFile(file, "utf8")) as {
    listen?: unknown;
    desktopManaged?: unknown;
  };
  return rtcSocketForDaemonInstance({
    listen: typeof lock.listen === "string" ? lock.listen : null,
    home,
    desktopManaged: lock.desktopManaged === true,
  });
}

export async function readSelectedLocalPreviewOffer() {
  const socketPath = await selectedRtcSocket();
  if (!socketPath) return undefined;
  return { socketPath, offer: PreviewOfferSchema.parse(await readIdentity(socketPath)) };
}

function readIdentity(socketPath: string, signal?: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = http.get(
      { socketPath, path: "/api/remote-access/offer", signal },
      (response) => {
        let body = "";
        response.on("data", (chunk) => {
          body += chunk;
          if (body.length > 8192) request.destroy(new Error("PREVIEW_RESPONSE_LIMIT"));
        });
        response.on("error", reject);
        response.on("end", () => {
          try {
            if (response.statusCode !== 200) throw new Error();
            resolve(JSON.parse(body).offer);
          } catch {
            reject(new Error("PREVIEW_LOCAL_IDENTITY_UNAVAILABLE"));
          }
        });
      },
    );
    request.setTimeout(1000, () =>
      request.destroy(new Error("PREVIEW_LOCAL_IDENTITY_UNAVAILABLE")),
    );
    request.on("error", reject);
  });
}

export async function matchingLocalSocket(
  offer: Pick<RelayOffer, "serverId" | "daemonPublicKeyB64">,
  dependencies = {
    selectedSocket,
    readIdentity,
  },
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const socket = await dependencies.selectedSocket();
    if (!socket) return null;
    const identity = (await dependencies.readIdentity(
      socket,
      signal,
    )) as Partial<RelayOffer> | null;
    return identity?.serverId === offer.serverId &&
      identity.daemonPublicKeyB64 === offer.daemonPublicKeyB64
      ? socket
      : null;
  } catch {
    return null;
  }
}

export function matchingRtcLocalSocket(
  offer: Pick<RelayOffer, "serverId" | "daemonPublicKeyB64">,
  signal?: AbortSignal,
): Promise<string | null> {
  return matchingLocalSocket(offer, { selectedSocket: selectedRtcSocket, readIdentity }, signal);
}

/** Revalidate the process-selected live IPC owner without starting a status CLI. */
export async function resolveRtcLocalServerId(): Promise<string | null> {
  try {
    const socket = await selectedRtcSocket();
    if (!socket) return null;
    const identity = (await readIdentity(socket)) as Partial<RelayOffer> | null;
    return typeof identity?.serverId === "string" &&
      identity.serverId.length > 0 &&
      identity.serverId.length <= 256 &&
      typeof identity.daemonPublicKeyB64 === "string" &&
      identity.daemonPublicKeyB64.length > 0
      ? identity.serverId
      : null;
  } catch {
    return null;
  }
}

export async function openLocalPreviewChannel(
  socketPath: string,
  offer: Pick<RelayOffer, "serverId" | "daemonPublicKeyB64">,
  signal?: AbortSignal,
) {
  return openIpcPreviewChannel(socketPath, offer, signal, false);
}

export async function openLocalNativePreviewChannel(
  socketPath: string,
  offer: Pick<RelayOffer, "serverId" | "daemonPublicKeyB64">,
  signal?: AbortSignal,
) {
  return openIpcPreviewChannel(socketPath, offer, signal, true);
}

async function openIpcPreviewChannel(
  socketPath: string,
  offer: Pick<RelayOffer, "serverId" | "daemonPublicKeyB64">,
  signal: AbortSignal | undefined,
  native: boolean,
) {
  signal?.throwIfAborted();
  const socket = new WebSocket(
    `ws://localhost${native ? LOCAL_NATIVE_PREVIEW_PATH : "/api/client-preview/local"}`,
    {
      createConnection: () => connect({ path: socketPath }),
      perMessageDeflate: false,
      maxPayload: native ? NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES : 65536,
      handshakeTimeout: 5000,
      headers: {
        "x-amble-server-id": offer.serverId,
        "x-amble-host-key": offer.daemonPublicKeyB64,
        // COMPAT(lyreWireNames): a pre-rename daemon reads the old spellings; remove after 2027-05-16.
        "x-lyre-server-id": offer.serverId,
        "x-lyre-host-key": offer.daemonPublicKeyB64,
      },
    },
  );
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<(code: number) => void>();
  socket.on("message", (data, binary) => {
    const value = binary ? Uint8Array.from(data as Buffer).buffer : data.toString();
    for (const fn of messages) fn(value);
  });
  socket.on("close", (code) => {
    for (const fn of closes) fn(code);
  });
  const abort = () => socket.terminate();
  signal?.addEventListener("abort", abort, { once: true });
  socket.once("close", () => signal?.removeEventListener("abort", abort));
  await new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.on("error", reject);
    socket.once("close", () => reject(new Error("PREVIEW_DISCONNECTED")));
  });
  signal?.throwIfAborted();
  return {
    send: (data: string | ArrayBuffer) =>
      new Promise<void>((resolve, reject) => {
        if (socket.bufferedAmount > 1048576) {
          socket.terminate();
          reject(new Error("PREVIEW_BUFFER_LIMIT"));
          return;
        }
        socket.send(data, (error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
    close: () => socket.close(),
    message: (fn: (data: string | ArrayBuffer) => void) => {
      messages.add(fn);
      return () => messages.delete(fn);
    },
    closed: (fn: (code: number) => void) => {
      closes.add(fn);
      return () => closes.delete(fn);
    },
  };
}
