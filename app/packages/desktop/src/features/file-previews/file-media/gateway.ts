import { createServer, type ServerResponse } from "node:http";
import { randomUUID, randomBytes } from "node:crypto";
import type { Socket } from "node:net";
import { fileMediaResponse } from "@getpaseo/protocol/file-media";

/** Renderer-owned, fixed-source loopback endpoint; every chunk applies player backpressure. */
export async function openFileMediaGateway(input: {
  size: number;
  mimeType: string;
  read(offset: number, length: number): Promise<Uint8Array>;
}) {
  const id = randomUUID();
  const path = `/${randomBytes(24).toString("hex")}`;
  const sockets = new Set<Socket>();
  const responses = new Set<ServerResponse>();
  let closed = false;
  let host = "";
  const server = createServer((req, res) => {
    if (
      closed ||
      req.headers.host !== host ||
      req.url !== path ||
      !["GET", "HEAD"].includes(req.method ?? "") ||
      responses.size >= 4
    ) {
      res.writeHead(403);
      res.end();
      return;
    }
    responses.add(res);
    res.once("close", () => responses.delete(res));
    const head = fileMediaResponse(input.size, req.headers.range ?? null);
    res.writeHead(head.status, {
      "Content-Type": input.mimeType,
      "Content-Length": head.length,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      Connection: "close",
      ...(head.contentRange ? { "Content-Range": head.contentRange } : {}),
    });
    if (head.status === 416 || req.method === "HEAD") {
      res.end();
      return;
    }
    void (async () => {
      try {
        const end = head.start + head.length;
        for (let offset = head.start; offset < end && !res.destroyed; ) {
          const length = Math.min(192 * 1024, end - offset);
          const bytes = await input.read(offset, length);
          if (closed || res.destroyed) return;
          if (bytes.length !== length) throw new Error("DOWNLOAD_CHANGED");
          // The callback waits for the socket to accept the frame and bounds retained bytes.
          await new Promise<void>((resolve, reject) => {
            res.write(bytes, (error) => {
              if (error) {
                reject(error);
                return;
              }
              resolve();
            });
          });
          offset += bytes.length;
        }
        res.end();
      } catch {
        res.destroy();
      }
    })();
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.maxConnections = 8;
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("DOWNLOAD_FAILED");
  host = `127.0.0.1:${address.port}`;
  return {
    id,
    uri: `http://${host}${path}`,
    close() {
      if (closed) return;
      closed = true;
      for (const res of responses) res.destroy();
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}
