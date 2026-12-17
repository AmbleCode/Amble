import { isLocalIpcSocket } from "../../password-connections/local-socket.js";
import type { Server, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { z } from "zod";
import { RenderedPreviewRequestSchema } from "@getpaseo/protocol/rendered-preview";
import { PreviewTargetSchema, type PreviewTarget } from "@getpaseo/protocol/preview-target";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { STUDIO_LOCAL_PROOF_LABELS } from "@getpaseo/protocol/lyre-wire-names";
interface PreviewSocket {
  readonly readyState?: number;
  readonly bufferedAmount?: number;
  send(data: string | Uint8Array | ArrayBuffer): void | Promise<void>;
  close(code?: number, reason?: string): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
}
import { StudioLocalPreviewAuthorities } from "./authority.js";
import {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
  STUDIO_LOCAL_PROOF_WINDOW_MS,
  decodeStudioLocalTarget,
  equalMac,
  studioLocalMac,
  studioProofFingerprint,
  type StudioLocalIdentity,
} from "./proof.js";

const Control = z
  .object({
    type: z.enum([
      "lyre.preview.open",
      "lyre.preview.status",
      "lyre.preview.idle-status",
      "lyre.preview.keep-running",
      "lyre.preview.close",
    ]),
    credential: z.string().min(1).max(128),
    token: z.string().min(1).max(128).optional(),
    remote: PreviewTargetSchema,
  })
  .strict();
export interface StudioLocalPreviewMountDependencies {
  identity: StudioLocalIdentity;
  authorities: StudioLocalPreviewAuthorities;
  readLocalProof(): string | null;
  isConfiguredTarget(target: PreviewTarget): Promise<boolean>;
  /** Existing host-advertised public offer; never a caller-selected URL. */
  offer(): unknown;
  host: {
    attachLocal(socket: PreviewSocket): void;
    revokeStudioLocalPrincipal(principalId: string): void;
  };
  now?: () => number;
}
const header = (req: IncomingMessage, key: string, limit = 2048): string | null => {
  // COMPAT(lyreWireNames): a v0.1.11 Studio extension sends `x-lyre-*` headers; remove after 2027-05-16.
  const value = req.headers[key] ?? req.headers[key.replace(/^x-amble-/, "x-lyre-")];
  return typeof value === "string" && value.length > 0 && value.length <= limit ? value : null;
};

/** Actual IPC/pinned/current owner proof admits this fixed rendered family only. */
export function mountStudioLocalPreview(
  server: Server,
  deps: StudioLocalPreviewMountDependencies,
): () => void {
  const identity = Object.freeze({ ...deps.identity });
  const now = deps.now ?? Date.now;
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  });
  const nonces = new Map<string, number>();
  const anchors = new Map<
    WebSocket,
    {
      target: PreviewTarget;
      credential: string;
      principalId: string;
      release(): void;
      current(): boolean;
    }
  >();
  const children = new Map<WebSocket, string>();
  const upgrades = new Set<Duplex>();
  let disposed = false;
  const deny = (socket: Duplex, status = 403) => {
    if (!socket.destroyed)
      socket.end(
        `HTTP/1.1 ${status} ${status === 503 ? "Service Unavailable" : "Forbidden"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      );
  };
  const retire = (socket: WebSocket) => {
    const scope = anchors.get(socket);
    if (!scope) return;
    anchors.delete(socket);
    scope.release();
    try {
      deps.host.revokeStudioLocalPrincipal(scope.principalId);
    } catch {
      /* Authority is already revoked; close every owned socket regardless. */
    }
    for (const [child, credential] of children)
      if (credential === scope.credential) child.close(4003, "PREVIEW_ACCESS_REVOKED");
    socket.close(4003, "PREVIEW_ACCESS_REVOKED");
  };
  const timer = setInterval(() => {
    for (const [socket, scope] of anchors) {
      if (!scope.current()) {
        retire(socket);
        continue;
      }
      void deps.isConfiguredTarget(scope.target).then(
        (available) => {
          if (!available && anchors.get(socket) === scope) retire(socket);
          return undefined;
        },
        () => retire(socket),
      );
    }
  }, 1000);
  timer.unref();

  function authenticated(req: IncomingMessage) {
    if (
      disposed ||
      !isLocalIpcSocket(req.socket) ||
      req.headers.origin !== undefined ||
      header(req, "x-amble-server-id") !== identity.serverId ||
      header(req, "x-amble-host-key") !== identity.daemonPublicKeyB64
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const proof = deps.readLocalProof();
    const target = header(req, "x-amble-studio-target");
    const issuedAt = header(req, "x-amble-studio-time", 16);
    const nonce = header(req, "x-amble-studio-nonce", 64);
    const mac = header(req, "x-amble-studio-proof", 64);
    if (
      !proof ||
      !target ||
      !issuedAt ||
      !nonce ||
      !mac ||
      !/^[0-9]{1,16}$/.test(issuedAt) ||
      !/^[a-f0-9]{64}$/.test(nonce) ||
      !Number.isSafeInteger(Number(issuedAt)) ||
      Math.abs(now() - Number(issuedAt)) > STUDIO_LOCAL_PROOF_WINDOW_MS ||
      // COMPAT(lyreWireNames): the signed label is the peer's spelling; accept either.
      !STUDIO_LOCAL_PROOF_LABELS.some((label) =>
        equalMac(
          mac,
          studioLocalMac(proof, { path: req.url!, identity, target, issuedAt, nonce, label }),
        ),
      )
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    // Authenticate before target parsing or dispatch. A proof binds the serialized target.
    for (const [key, expiry] of nonces) if (expiry < now()) nonces.delete(key);
    if (nonces.has(nonce) || nonces.size >= 4096) throw new Error("PREVIEW_ACCESS_DENIED");
    nonces.set(nonce, now() + STUDIO_LOCAL_PROOF_WINDOW_MS * 2);
    const fingerprint = studioProofFingerprint(proof);
    return {
      target: decodeStudioLocalTarget(target),
      current: () => {
        try {
          const current = deps.readLocalProof();
          return !disposed && !!current && equalMac(studioProofFingerprint(current), fingerprint);
        } catch {
          return false;
        }
      },
    };
  }

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (req.url !== STUDIO_LOCAL_AUTHORITY_PATH && req.url !== STUDIO_LOCAL_CHANNEL_PATH) return;
    let admitted: ReturnType<typeof authenticated>;
    try {
      admitted = authenticated(req);
    } catch {
      deny(socket);
      return;
    }
    if (
      upgrades.size >= 16 ||
      sockets.clients.size >= 64 ||
      (req.url === STUDIO_LOCAL_AUTHORITY_PATH && anchors.size >= 8)
    ) {
      deny(socket, 503);
      return;
    }
    upgrades.add(socket);
    socket.pause();
    const deadline = setTimeout(() => socket.destroy(), 15_000);
    deadline.unref();
    const remove = () => {
      clearTimeout(deadline);
      upgrades.delete(socket);
    };
    socket.once("close", remove);
    void deps
      .isConfiguredTarget(admitted.target)
      .then((available) => {
        remove();
        if (!available || !admitted.current() || socket.destroyed || disposed) {
          deny(socket);
          return undefined;
        }
        sockets.handleUpgrade(req, socket, head, (ws) => {
          try {
            ws.on("error", () => ws.close(4003, "PREVIEW_ACCESS_DENIED"));
            if (req.url === STUDIO_LOCAL_AUTHORITY_PATH) {
              const offer = PreviewOfferSchema.parse(deps.offer());
              if (
                offer.serverId !== identity.serverId ||
                offer.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
              ) {
                ws.close(4003, "PREVIEW_ACCESS_DENIED");
                return;
              }
              const scope = deps.authorities.register(
                admitted.target,
                () => admitted.current() && ws.readyState === WebSocket.OPEN,
              );
              anchors.set(ws, { ...scope, ...admitted });
              ws.once("close", () => retire(ws));
              ws.on("message", () => ws.close(4003, "PREVIEW_ACCESS_DENIED"));
              ws.send(
                JSON.stringify({
                  type: "lyre.studio-local.ready",
                  credential: scope.credential,
                  offer,
                }),
              );
            } else attachChannel(ws, admitted);
            socket.resume();
          } catch {
            ws.close(4003, "PREVIEW_ACCESS_DENIED");
            socket.resume();
          }
        });
        return undefined;
      })
      .catch(() => {
        remove();
        deny(socket);
      });
  };

  function attachChannel(ws: WebSocket, admitted: ReturnType<typeof authenticated>) {
    ws.once("close", () => children.delete(ws));
    const proxy: PreviewSocket = {
      get readyState() {
        return ws.readyState;
      },
      get bufferedAmount() {
        return ws.bufferedAmount;
      },
      send: (data) =>
        new Promise<void>((resolve, reject) => {
          if (
            !admitted.current() ||
            ws.readyState !== WebSocket.OPEN ||
            ws.bufferedAmount > 1048576
          ) {
            ws.close(4003, "PREVIEW_ACCESS_REVOKED");
            return reject(new Error("PREVIEW_ACCESS_REVOKED"));
          }
          ws.send(data, (error) => {
            if (error) return reject(new Error("PREVIEW_DISCONNECTED"));
            resolve();
          });
        }),
      close: (code, reason) => ws.close(code, reason),
      on(event, listener) {
        if (event !== "message") {
          ws.on(event, listener);
          return;
        }
        ws.on("message", (bytes, binary) => {
          try {
            if (binary || !admitted.current()) throw new Error();
            const raw = bytes.toString();
            const parsed: unknown = JSON.parse(raw);
            const control = Control.safeParse(parsed);
            const rendered = RenderedPreviewRequestSchema.safeParse(parsed);
            const renderedControl =
              rendered.success && rendered.data.type !== "lyre.preview.render.video"
                ? rendered.data
                : null;
            const value = control.data ?? renderedControl;
            if (
              !value ||
              !value.remote ||
              value.remote.workspaceId !== admitted.target.workspaceId ||
              value.remote.scriptName !== admitted.target.scriptName ||
              !deps.authorities.authenticate(value.credential, admitted.target)
            )
              throw new Error();
            const previous = children.get(ws);
            if (previous && previous !== value.credential) throw new Error();
            children.set(ws, value.credential);
            listener(raw);
          } catch {
            ws.close(4003, "PREVIEW_ACCESS_DENIED");
          }
        });
      },
    };
    deps.host.attachLocal(proxy);
  }
  server.on("upgrade", onUpgrade);
  return () => {
    if (disposed) return;
    disposed = true;
    server.off("upgrade", onUpgrade);
    clearInterval(timer);
    for (const socket of anchors.keys()) retire(socket);
    for (const socket of upgrades) socket.destroy();
    upgrades.clear();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    nonces.clear();
    children.clear();
  };
}
