import http from "node:http";
import { connect } from "node:net";
import { WebSocket } from "ws";
import sharp from "sharp";
import {
  createNativeSimulatorChannel,
  type NativeSimulatorChannel,
  type NativeSimulatorTransport,
} from "@getpaseo/client/native-preview";
import { PreviewOfferSchema, type PreviewOffer } from "@getpaseo/protocol/client-preview";
import { NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES } from "@getpaseo/protocol/native-preview";
import { LOCAL_NATIVE_PREVIEW_PATH } from "../../src/features/app-development/native-app-preview/local-viewer.js";

/** Reads the daemon's public identity from its owner IPC listener. */
export function readLocalOffer(socketPath: string): Promise<PreviewOffer> {
  return new Promise((resolve, reject) => {
    const request = http.get({ socketPath, path: "/api/remote-access/offer" }, (response) => {
      let body = "";
      response.on("data", (chunk) => {
        body += chunk;
        if (body.length > 8192) request.destroy(new Error("PREVIEW_RESPONSE_LIMIT"));
      });
      response.on("end", () => {
        try {
          if (response.statusCode !== 200) throw new Error(`HTTP ${response.statusCode}`);
          resolve(PreviewOfferSchema.parse(JSON.parse(body).offer));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.setTimeout(3000, () =>
      request.destroy(new Error("PREVIEW_LOCAL_IDENTITY_UNAVAILABLE")),
    );
    request.on("error", reject);
  });
}

export function openLocalNativeTransport(
  socketPath: string,
  offer: Pick<PreviewOffer, "serverId" | "daemonPublicKeyB64">,
): Promise<NativeSimulatorTransport> {
  const socket = new WebSocket(`ws://localhost${LOCAL_NATIVE_PREVIEW_PATH}`, {
    createConnection: () => connect({ path: socketPath }),
    perMessageDeflate: false,
    maxPayload: NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
    handshakeTimeout: 5000,
    headers: {
      "x-amble-server-id": offer.serverId,
      "x-amble-host-key": offer.daemonPublicKeyB64,
      "x-lyre-server-id": offer.serverId,
      "x-lyre-host-key": offer.daemonPublicKeyB64,
    },
  });
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<(code: number) => void>();
  socket.on("message", (data, binary) => {
    const value = binary ? Uint8Array.from(data as Buffer).buffer : data.toString();
    for (const listener of messages) listener(value);
  });
  socket.on("close", (code) => {
    for (const listener of closes) listener(code);
  });
  const transport: NativeSimulatorTransport = {
    send: (data) =>
      new Promise<void>((done, fail) =>
        socket.send(data, (error) => {
          if (error) fail(error);
          else done();
        }),
      ),
    close: () => socket.close(),
    message: (listener) => {
      messages.add(listener);
      return () => messages.delete(listener);
    },
    closed: (listener) => {
      closes.add(listener);
      return () => closes.delete(listener);
    },
  };
  return new Promise((resolve, reject) => {
    let opened = false;
    socket.once("open", () => {
      opened = true;
      resolve(transport);
    });
    socket.once("error", (error) => {
      if (!opened) reject(error);
    });
    socket.once("close", () => {
      if (!opened) reject(new Error("PREVIEW_DISCONNECTED"));
    });
  });
}

export async function openLocalOwnerChannel(input: {
  socketPath: string;
  workspaceId: string;
  targetId: string;
  projectId: string;
}): Promise<NativeSimulatorChannel> {
  const offer = await readLocalOffer(input.socketPath);
  return createNativeSimulatorChannel({
    offer,
    credential: "local-owner",
    target: { workspaceId: input.workspaceId, scriptName: `native-${input.targetId}` },
    targetId: input.targetId,
    grant: "view",
    expectedProjectId: input.projectId,
    frameFlow: "v3",
    openChannel: (pinned) => openLocalNativeTransport(input.socketPath, pinned),
  });
}

export interface FrameStats {
  width: number;
  height: number;
  bytes: number;
  /** Distinct 8-bit luma values; a blank frame has one or two. */
  distinctLuma: number;
  /** Standard deviation of luma across the frame. */
  lumaStdDev: number;
  /** Stable content hash of the decoded pixels. */
  pixelHash: string;
}

export async function frameStats(png: Uint8Array): Promise<FrameStats> {
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
  const histogram = new Uint32Array(256);
  let sum = 0;
  for (const value of data) {
    histogram[value] += 1;
    sum += value;
  }
  const mean = sum / data.length;
  let variance = 0;
  for (let level = 0; level < 256; level += 1) variance += histogram[level] * (level - mean) ** 2;
  const { createHash } = await import("node:crypto");
  return {
    width: info.width,
    height: info.height,
    bytes: png.byteLength,
    distinctLuma: histogram.filter((count) => count > 0).length,
    lumaStdDev: Math.sqrt(variance / data.length),
    pixelHash: createHash("sha256").update(data).digest("hex").slice(0, 16),
  };
}

/** A frame shows content when it has real tonal range, not a single flat colour. */
export function isNonBlank(stats: FrameStats): boolean {
  return stats.distinctLuma >= 8 && stats.lumaStdDev >= 2;
}
