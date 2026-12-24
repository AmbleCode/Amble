import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import {
  openDaemonSecureChannel,
  generateKeyPair,
  exportPublicKey,
  type SecureChannel,
  type Transport,
} from "@amble/relay/e2ee";
import {
  PreviewDirectFrames,
  PREVIEW_DIRECT_CHALLENGE,
  PREVIEW_DIRECT_PROOF,
  PREVIEW_DIRECT_ACCEPTED,
} from "@amble/protocol/preview-direct";
import type { AmbleClientConfig } from "@amble/client";
import type { PreviewOffer } from "@amble/protocol/client-preview";
import { createStudioPreviewSocketTransport } from "./socket-transport";

type SocketFactory = NonNullable<AmbleClientConfig["webSocketFactory"]>;
export async function encryptedFixture(
  options: {
    direct?: boolean;
    wrongOfferKey?: boolean;
    denyOffer?: boolean;
    oversizedFrame?: boolean;
  } = {},
) {
  const pair = generateKeyPair();
  const key = exportPublicKey(pair.publicKey);
  const offer = {
    serverId: "paired-host",
    daemonPublicKeyB64: key,
    relayEndpoint: "owner.fixture:443",
    relayUseTls: false,
  };
  const preview: PreviewOffer = options.direct
    ? {
        version: 2,
        serverId: offer.serverId,
        daemonPublicKeyB64: key,
        direct: { kind: "lan-e2ee-v1", address: "192.168.10.20", port: 6791 },
      }
    : { ...offer, relayEndpoint: "preview.fixture:443" };
  const credential = "fixture-private-paired-credential";
  const token = "fixture-private-preview-lease";
  const renderId = "r".repeat(32);
  const wire: Buffer[] = [];
  const requests: Record<string, unknown>[] = [];
  const routes: string[] = [];
  let frameGate: Promise<void> | undefined;
  let releaseFrame: (() => void) | undefined;
  const server = createServer();
  const sockets = new WebSocketServer({
    server,
    maxPayload: 32 * 1024 * 1024,
    perMessageDeflate: false,
  });
  sockets.on("connection", (socket, request) => {
    const owner = request.url === "/owner";
    const direct = request.url === "/preview-direct";
    // The real direct protocol needs the same challenge nonce on both peers.
    const nonce = direct ? randomBytes(32).toString("hex") : undefined;
    const frames = direct ? new PreviewDirectFrames(nonce!, "server") : undefined;
    let proved = !direct;
    let channel: SecureChannel | undefined;
    const transport: Transport = {
      onmessage: null,
      onclose: null,
      onerror: null,
      send: (data) =>
        new Promise<void>((resolve, reject) => {
          if (socket.bufferedAmount > 1048576) {
            socket.terminate();
            reject(new Error("FIXTURE_BUFFER_LIMIT"));
            return;
          }
          socket.send(data, (error) => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          });
        }),
      close: (code = 1000, reason = "") => {
        if (code < 1000) socket.terminate();
        else socket.close(code, reason);
      },
    };
    socket.on("message", (raw, binary) => {
      let bytes: Buffer;
      if (Array.isArray(raw)) bytes = Buffer.concat(raw);
      else if (raw instanceof ArrayBuffer) bytes = Buffer.from(raw);
      else bytes = raw;
      wire.push(Buffer.from(bytes));
      transport.onmessage?.({
        data: binary ? Uint8Array.from(bytes).buffer : bytes.toString("utf8"),
        isBinary: binary,
      });
    });
    socket.on("close", (code) => transport.onclose?.(code, ""));
    socket.on("error", () => transport.onerror?.(new Error("FIXTURE_DISCONNECTED")));
    const send = async (value: unknown) => {
      const data = value instanceof Uint8Array ? value.slice().buffer : JSON.stringify(value);
      await channel!.send(frames ? frames.encode(data) : data);
    };
    const dispatchOwner = async (body: Record<string, unknown>) => {
      if (body.type !== "amble.owner.preview-offer")
        throw new Error("FIXTURE_UNEXPECTED_OWNER_OPERATION");
      await send(
        options.denyOffer
          ? { type: "amble.owner.preview-unavailable", code: "PREVIEW_ACCESS_UNAVAILABLE" }
          : {
              type: "amble.owner.preview-offer",
              offer: {
                ...preview,
                ...(options.wrongOfferKey
                  ? { daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) }
                  : {}),
              },
            },
      );
    };
    const dispatchPreview = async (body: Record<string, unknown>) => {
      const remote = body.remote as { workspaceId?: string; scriptName?: string } | undefined;
      if (remote?.workspaceId !== "workspace-a" || remote.scriptName !== "web") {
        await send({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
        return;
      }
      if (body.type === "amble.preview.open") {
        await send({ token, expiresAt: Date.now() + 300000 });
        return;
      }
      if (body.token !== token) {
        await send({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
        return;
      }
      switch (body.type) {
        case "amble.preview.render.open":
          await send({
            type: "amble.preview.render.opened",
            renderId,
            width: body.width,
            height: body.height,
          });
          break;
        case "amble.preview.render.frame":
          await send({
            type: "amble.preview.render.frame",
            renderId,
            codec: "jpeg",
            byteLength: options.oversizedFrame ? 1024 * 1024 + 1 : 4,
            chunkCount: 1,
          });
          if (frameGate) await frameGate;
          if (!options.oversizedFrame) await send(new Uint8Array([255, 216, 255, 217]));
          break;
        case "amble.preview.render.input":
          await send({ type: "amble.preview.render.input.ack", renderId });
          break;
        case "amble.preview.render.close":
          await send({ type: "amble.preview.render.closed", renderId });
          break;
        case "amble.preview.close":
          await send({ closed: true });
          break;
        case "amble.preview.status":
        case "amble.preview.idle-status":
        case "amble.preview.keep-running":
          await send({ active: true, appRunning: true, idleDeadlineAt: 123 });
          break;
        default:
          await send({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
      }
    };
    const dispatch = async (data: string | ArrayBuffer) => {
      const decoded = frames ? frames.decode(data) : data;
      if (!proved) {
        if (decoded !== PREVIEW_DIRECT_PROOF) throw new Error("FIXTURE_DIRECT_PROOF_DENIED");
        proved = true;
        await channel!.send(frames!.encode(PREVIEW_DIRECT_ACCEPTED));
        return;
      }
      if (typeof decoded !== "string" || decoded.length > 8192)
        throw new Error("FIXTURE_CONTROL_LIMIT");
      const body: Record<string, unknown> = JSON.parse(decoded);
      requests.push(body);
      if (body.credential !== credential) {
        await send({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
        return;
      }
      if (owner) await dispatchOwner(body);
      else await dispatchPreview(body);
    };
    void openDaemonSecureChannel(transport, {
      daemonKeyPair: pair,
      events: {
        onmessage: (data) => {
          void dispatch(data).catch(() => socket.terminate());
        },
      },
    })
      .then(async (opened) => {
        channel = opened;
        if (direct) await channel.send(JSON.stringify({ type: PREVIEW_DIRECT_CHALLENGE, nonce }));
        return undefined;
      })
      .catch(() => socket.terminate());
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as import("node:net").AddressInfo).port;
  const mapped: SocketFactory = (url, socketOptions) => {
    const parsed = new URL(url);
    let route: string | null = null;
    if (parsed.hostname === "owner.fixture") route = "/owner";
    else if (parsed.hostname === "preview.fixture") route = "/preview-relay";
    else if (parsed.pathname === "/api/client-preview/direct") route = "/preview-direct";
    if (!route) throw new Error("FIXTURE_UNEXPECTED_ROUTE");
    routes.push(route);
    return new WebSocket(`ws://127.0.0.1:${port}${route}`, socketOptions?.protocols, {
      headers: socketOptions?.headers,
      handshakeTimeout: 15000,
      maxPayload: 32 * 1024 * 1024,
      perMessageDeflate: false,
    }) as unknown as ReturnType<SocketFactory>;
  };
  return {
    offer,
    preview,
    credential,
    requests,
    wire,
    routes,
    holdFrames: () => {
      frameGate = new Promise<void>((done) => {
        releaseFrame = done;
      });
    },
    releaseFrames: () => {
      releaseFrame?.();
      frameGate = undefined;
    },
    socketPorts: {
      ownerSocketFactory: mapped,
      directSocketFactory: mapped,
      relaySocketFactory: mapped,
      createWebSocketTransportFactory: createStudioPreviewSocketTransport,
    },
    close: async () => {
      releaseFrame?.();
      for (const socket of sockets.clients) socket.terminate();
      await new Promise<void>((done) => sockets.close(() => done()));
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}
