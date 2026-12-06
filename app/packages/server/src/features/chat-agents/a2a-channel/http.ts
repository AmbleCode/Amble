import { Router, type Request as ExpressRequest } from "express";
import type { A2AService } from "./service.js";

/**
 * A2A 1.0 surface. The Agent Card is public and names only enabled skills; every JSON-RPC call needs
 * a per-peer bearer token, checked in constant time before parsing. No port is opened here: the
 * owner's HTTPS ingress forwards to this route.
 */
export function createA2ARoutes(service: () => A2AService | undefined, timeoutMs = 15_000) {
  const router = Router();
  const card = (_request: ExpressRequest, response: import("express").Response) => {
    const current = service();
    if (!current) {
      response.sendStatus(404);
      return;
    }
    void current.handleCard().then((result) => {
      if (response.destroyed) return undefined;
      response.status(result.status).type(result.contentType).send(result.body);
      return undefined;
    });
  };
  router.get("/.well-known/agent-card.json", card);
  router.get("/agent.json", card);
  router.post("/", (request, response) => {
    const current = service();
    if (!current) {
      response.sendStatus(404);
      return;
    }
    if (request.headers["content-encoding"] && request.headers["content-encoding"] !== "identity") {
      response.sendStatus(415);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    (timeout as unknown as { unref?: () => void }).unref?.();
    void (async () => {
      try {
        const body = await readBody(request, controller.signal);
        const headers = new Headers();
        for (const name of ["authorization", "content-type"]) {
          const value = request.headers[name];
          if (typeof value === "string") headers.set(name, value);
        }
        const result = await current.handleRpc({
          headers,
          body: body.toString("utf8"),
          source: request.ip ?? request.socket.remoteAddress ?? "unknown",
        });
        if (controller.signal.aborted || response.destroyed) return;
        response.status(result.status).type(result.contentType).send(result.body);
      } catch {
        if (!response.headersSent && !response.destroyed) response.sendStatus(400);
      } finally {
        clearTimeout(timeout);
      }
    })();
  });
  return router;
}

async function readBody(request: ExpressRequest, signal: AbortSignal): Promise<Buffer> {
  const declared = Number(request.headers["content-length"] ?? "0");
  if (Number.isFinite(declared) && declared > 64 * 1024) throw new Error("BODY_TOO_LARGE");
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    if (signal.aborted) throw new Error("ABORTED");
    total += chunk.length;
    if (total > 64 * 1024) throw new Error("BODY_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
