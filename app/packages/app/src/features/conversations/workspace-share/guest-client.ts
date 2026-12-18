// The guest's side of a shared-chat connection. It speaks only the share messages: it never opens
// a daemon session and holds no Owner or app-viewer pairing.
// The exchange follows bendavid/paseo-collab bc58ca1bdd (guest/connection.ts; MIT License,
// Copyright (c) 2026 Josh Bendavid), modified for Amble: it runs over the app's own pinned channel.
import {
  WORKSPACE_SHARE_FRAME_PREFIX,
  WORKSPACE_SHARE_PING_MS,
  WORKSPACE_SHARE_PROTOCOL_VERSION,
  WorkspaceShareHostFrameSchema,
  type WorkspaceShareGuestFrame,
  type WorkspaceShareHostFrame,
  type WorkspaceShareLink,
} from "@getpaseo/protocol/workspace-share";

export type ShareRoutes = Pick<WorkspaceShareLink, "relay" | "lan">;
export type ShareRoute = NonNullable<ShareRoutes["relay"]> | NonNullable<ShareRoutes["lan"]>;
export type ShareAccess = ShareRoutes & { shareId: string; secret: string; name?: string };

export interface GuestChannel {
  send(data: string): Promise<unknown>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: () => void): () => void;
  close(): void;
}

export interface GuestPorts {
  /**
   * Opens an encrypted channel that only the computer named by the route can answer. `secret` is
   * the link's, used to prove it to a local network that a browser cannot reach otherwise.
   */
  open(route: ShareRoute, secret?: string): Promise<GuestChannel>;
  timeoutMs?: number;
  pingMs?: number;
}

export type Welcome = Extract<WorkspaceShareHostFrame, { type: "amble.workspace-share.welcome" }>;

export interface GuestEvents {
  frame?(frame: WorkspaceShareHostFrame): void;
  /** `code` is the computer's reason; absent when the connection was merely lost. */
  closed?(code?: string): void;
}

export interface GuestSession {
  welcome: Welcome;
  send(text: string): Promise<void>;
  rename(name: string): void;
  close(): void;
}

const UNAVAILABLE = "WORKSPACE_SHARE_UNAVAILABLE";

/** Ends that no retry can change. */
export function isFinalShareCode(code: string | undefined): boolean {
  return (
    code === "WORKSPACE_SHARE_ENDED" ||
    code === "WORKSPACE_SHARE_EXPIRED" ||
    code === "WORKSPACE_SHARE_DENIED" ||
    code === "WORKSPACE_SHARE_INVITATION_INVALID"
  );
}

/** The local network first, then the relay. Nothing secret is sent before the channel is pinned. */
async function openRoute(ports: GuestPorts, routes: ShareAccess): Promise<GuestChannel> {
  for (const route of [routes.lan, routes.relay]) {
    if (!route) continue;
    try {
      return await ports.open(route, routes.secret);
    } catch {
      // Try the next route.
    }
  }
  throw new Error(UNAVAILABLE);
}

/** A message from the computer, null for one from a newer computer that this app can skip. */
function readFrame(data: string | ArrayBuffer): WorkspaceShareHostFrame | null {
  if (typeof data !== "string") throw new Error(UNAVAILABLE);
  const raw = JSON.parse(data) as { type?: unknown };
  const parsed = WorkspaceShareHostFrameSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  // A computer without sharing answers with its ordinary admission refusal.
  const ours = typeof raw.type === "string" && raw.type.startsWith(WORKSPACE_SHARE_FRAME_PREFIX);
  if (!ours) throw new Error(UNAVAILABLE);
  return null;
}

export async function openGuestSession(
  ports: GuestPorts,
  access: ShareAccess,
  events: GuestEvents = {},
): Promise<GuestSession> {
  const channel = await openRoute(ports, access);
  const timeout = ports.timeoutMs ?? 30_000;
  let done = false;
  let closedCode: string | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  /** The message waiting for the computer's answer. */
  let sending: ((code: string | null) => void) | undefined;
  let welcomed: ((frame: Welcome) => void) | undefined;
  let failOpening: ((code: string) => void) | undefined;

  const finish = (code?: string, notify = true) => {
    if (done) return;
    done = true;
    closedCode = code;
    clearInterval(ping);
    // Before the welcome, the failure is the open call's result, not an event.
    const opening = failOpening;
    failOpening = undefined;
    opening?.(code ?? UNAVAILABLE);
    channel.close();
    sending?.(code ?? UNAVAILABLE);
    if (notify && !opening) events.closed?.(code);
  };

  const transmit = (frame: WorkspaceShareGuestFrame) =>
    void channel.send(JSON.stringify(frame)).catch(() => finish());

  channel.message((data) => {
    if (done) return;
    let frame: WorkspaceShareHostFrame | null;
    try {
      frame = readFrame(data);
    } catch {
      return finish(UNAVAILABLE);
    }
    if (!frame) return;
    switch (frame.type) {
      case "amble.workspace-share.closed":
        return finish(frame.code);
      case "amble.workspace-share.prompt_accepted":
        return sending?.(null);
      case "amble.workspace-share.prompt_rejected":
        return sending?.(frame.code);
      default:
        events.frame?.(frame);
        if (frame.type === "amble.workspace-share.welcome") welcomed?.(frame);
    }
  });
  channel.closed(() => finish(closedCode));

  const welcome = await new Promise<Welcome>((resolve, reject) => {
    const timer = setTimeout(() => finish(undefined, false), timeout);
    failOpening = (code) => {
      clearTimeout(timer);
      reject(new Error(code));
    };
    welcomed = (frame) => {
      clearTimeout(timer);
      welcomed = undefined;
      failOpening = undefined;
      resolve(frame);
    };
    transmit({
      type: "amble.workspace-share.hello",
      v: WORKSPACE_SHARE_PROTOCOL_VERSION,
      shareId: access.shareId,
      secret: access.secret,
      ...(access.name ? { name: access.name } : {}),
    });
  });

  if (!done)
    ping = setInterval(
      () => transmit({ type: "amble.workspace-share.ping" }),
      ports.pingMs ?? WORKSPACE_SHARE_PING_MS,
    );

  return {
    welcome,
    send(text) {
      if (done) return Promise.reject(new Error(closedCode ?? UNAVAILABLE));
      if (sending) return Promise.reject(new Error("WORKSPACE_SHARE_RATE_LIMITED"));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => sending?.(UNAVAILABLE), timeout);
        sending = (code) => {
          clearTimeout(timer);
          sending = undefined;
          if (code) reject(new Error(code));
          else resolve();
        };
        transmit({ type: "amble.workspace-share.prompt", text });
      });
    },
    rename(name) {
      if (!done) transmit({ type: "amble.workspace-share.set_name", name });
    },
    close: () => finish(undefined, false),
  };
}
