// Amble-authored loopback browser adapter. No Electron or ambient host authority.
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import type { Socket } from "node:net";
import type { Duplex } from "node:stream";
import { z } from "zod";
import {
  PreviewLeaseSchema,
  PreviewLeaseStatusSchema,
  type PreviewIdleSettings,
  previewLeaseDeadline,
} from "@getpaseo/protocol/preview-idle";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { PreviewTargetSchema, PreviewDenialSchema } from "@getpaseo/protocol/client-preview";
import { previewRequest, previewRequestWithRoute, previewStream } from "./transport.js";
import { createIdentityGateway } from "./identity-gateway.js";
import {
  PreviewAuthIntentSchema,
  PreviewAuthResponseSchema,
} from "@getpaseo/protocol/preview-authentication";

const authControlSchema = z
  .object({
    operation: z.enum(["status", "begin", "complete", "cancel"]),
    intent: PreviewAuthIntentSchema.optional(),
    attemptId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32,128}$/)
      .optional(),
  })
  .strict();

const openSchema = z
  .object({
    offer: PreviewOfferSchema,
    credential: z.string().min(1).max(128),
    target: PreviewTargetSchema,
  })
  .strict();
const key = () => randomBytes(24).toString("hex");
interface Transport {
  request: typeof previewRequest;
  requestWithRoute?: typeof previewRequestWithRoute;
  stream: typeof previewStream;
}
interface Viewer {
  parentOrigin: string;
  readonly inactivityRoute?: "local" | "relay";
  authentication(input: z.infer<typeof authControlSchema>): Promise<unknown>;
  url: string;
  state: string;
  code?: string;
  touched: number;
  idleDeadlineAt?: number;
  idleStopFailed?: boolean;
  idleSettings?: PreviewIdleSettings;
  keepRunning(): Promise<number>;
  close(code?: string): void;
}
function headerLines(headers: http.IncomingHttpHeaders) {
  return Object.entries(headers).flatMap(([name, value]) =>
    value === undefined
      ? []
      : (Array.isArray(value) ? value : [value]).map((entry) => `${name}: ${entry}`),
  );
}
const isLoopback = (address: string | undefined) =>
  address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
// Amble serves its own web client through "<script>--<workspace>.localhost", which
// is loopback by definition. Control requests stay loopback-only: a bare
// "localhost" host plus any ".localhost" subdomain, never a public domain.
const isLoopbackHostHeader = (host: string): boolean => {
  const match = /^([^:]+):(\d+)$/.exec(host);
  if (!match) return false;
  const name = match[1].toLowerCase();
  return name === "localhost" || name.endsWith(".localhost");
};
/** Consecutive transient lease-status failures tolerated before ending the viewer. */
const PREVIEW_STATUS_MAX_FAILURES = 5;

/** Mounted only by the localhost development server; every control request is origin-bound. */
export function createBrowserPreviewGateway(
  transport: Transport = {
    request: previewRequest,
    requestWithRoute: previewRequestWithRoute,
    stream: previewStream,
  },
) {
  const viewers = new Map<string, Viewer>();
  const identities = createIdentityGateway();
  let opening = 0;
  let disposed = false;
  const reap = setInterval(() => {
    for (const viewer of viewers.values()) if (Date.now() - viewer.touched > 90000) viewer.close();
  }, 15000);
  reap.unref();
  const send = (res: ServerResponse, status: number, value: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(value));
  };
  async function open(
    input: Omit<z.infer<typeof openSchema>, "target"> & {
      target?: z.infer<typeof PreviewTargetSchema>;
    },
    parentOrigin: string,
  ) {
    const { offer: requestedOffer, credential, target: remote } = input;
    const request = { type: "lyre.preview.open", credential, remote };
    const opened = transport.requestWithRoute
      ? await transport.requestWithRoute(requestedOffer, request)
      : undefined;
    const offer = opened?.route ?? requestedOffer;
    const leaseResponse = opened
      ? opened.response
      : await transport.request(requestedOffer, request);
    let inactivityRoute: "local" | "relay" | undefined;
    if (opened) inactivityRoute = opened.route.kind === "relay" ? "relay" : "local";
    const openDenial = PreviewDenialSchema.safeParse(leaseResponse);
    if (openDenial.success) throw new Error(openDenial.data.code);
    const lease = PreviewLeaseSchema.parse(leaseResponse);
    if (lease.renewable) lease.expiresAt = previewLeaseDeadline(lease.expiresAt, Date.now());
    if (lease.expiresAt <= Date.now()) throw new Error("PREVIEW_SESSION_EXPIRED");
    const id = key();
    const hostname = `${key()}.localhost`;
    const streams = new Set<Duplex>();
    const sockets = new Set<Socket>();
    let stopped = false;
    let connecting = 0;
    let origin = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const keepRunning = async () => {
      if (stopped) throw new Error("PREVIEW_ACCESS_DENIED");
      const response = await transport.request(offer, {
        type: "lyre.preview.keep-running",
        credential,
        token: lease.token,
        remote,
      });
      const parsed = z
        .object({ active: z.literal(true), idleDeadlineAt: z.number().optional() })
        .strict()
        .parse(response);
      if (!stopped) viewer.idleDeadlineAt = parsed.idleDeadlineAt;
      if (!stopped) viewer.idleStopFailed = false;
      return parsed.idleDeadlineAt ?? 0;
    };
    const viewer: Viewer = {
      parentOrigin,
      inactivityRoute,
      async authentication(authInput) {
        const current = () => {
          if (stopped || disposed || viewers.get(id) !== viewer || controller.signal.aborted)
            throw new Error("PREVIEW_AUTH_CHANGED");
        };
        current();
        const reply = await transport.request(
          offer,
          {
            type: `lyre.preview.auth.${authInput.operation}`,
            credential,
            token: lease.token,
            ...(remote ? { remote } : {}),
            ...(authInput.attemptId ? { attemptId: authInput.attemptId } : {}),
            ...(authInput.intent ? { intent: authInput.intent } : {}),
            ...(authInput.operation === "status" ? { includePreviewAuthentication: true } : {}),
          },
          controller.signal,
        );
        current();
        const denial = PreviewDenialSchema.safeParse(reply);
        if (
          denial.success &&
          authInput.operation === "status" &&
          denial.data.code === "PREVIEW_ACCESS_DENIED"
        )
          return { type: "lyre.preview.auth.status", state: "unavailable" };
        if (denial.success) throw new Error(denial.data.code);
        return PreviewAuthResponseSchema.parse(reply);
      },
      url: "",
      state: "loading",
      touched: Date.now(),
      idleSettings: lease.idleSettings,
      keepRunning,
      close(code?: string) {
        if (stopped) {
          if (!code) viewers.delete(id);
          return;
        }
        stopped = true;
        if (code) {
          viewer.state = "disconnected";
          viewer.code = code;
        } else viewers.delete(id);
        clearTimeout(timer);
        controller.abort();
        for (const stream of streams) stream.destroy();
        for (const socket of sockets) socket.destroy();
        server.close();
        void transport
          .request(offer, {
            type: "lyre.preview.close",
            credential,
            token: lease.token,
            remote,
          })
          .catch(() => {});
      },
    };
    const connect = async () => {
      if (stopped || streams.size + connecting >= 32) throw new Error("PREVIEW_ACCESS_DENIED");
      connecting++;
      try {
        const stream = await transport.stream(
          offer,
          credential,
          lease.token,
          (code) => {
            if (code === 4003 && !stopped) {
              viewer.close("PREVIEW_ACCESS_REVOKED");
              viewer.state = "loading";
              void transport
                .request(
                  offer,
                  {
                    type: "lyre.preview.status",
                    credential,
                    token: lease.token,
                    remote,
                  },
                  AbortSignal.timeout(5000),
                )
                .then((status) => {
                  const denial = PreviewDenialSchema.safeParse(status);
                  if (
                    viewers.has(id) &&
                    denial.success &&
                    denial.data.code === "PREVIEW_PAID_REQUIRED"
                  )
                    viewer.code = denial.data.code;
                  return undefined;
                })
                .catch(() => {})
                .finally(() => {
                  if (viewers.has(id)) viewer.state = "disconnected";
                });
            }
          },
          remote,
        );
        if (stopped) {
          stream.destroy();
          throw new Error("PREVIEW_ACCESS_REVOKED");
        }
        streams.add(stream);
        stream.once("close", () => streams.delete(stream));
        return stream;
      } finally {
        connecting--;
      }
    };
    const allowed = (req: IncomingMessage) =>
      !stopped &&
      isLoopback(req.socket.remoteAddress) &&
      req.headers.host === new URL(origin).host &&
      (!req.headers.origin || req.headers.origin === origin);
    const headers = (req: IncomingMessage) => {
      const result = { ...req.headers };
      delete result["x-amble-preview-control"];
      delete result["x-lyre-preview-control"];
      // Preserve the private origin so root-relative requests and WebSocket upgrades agree.
      return result;
    };
    const server = http.createServer(
      { maxHeaderSize: 16384, requestTimeout: 30000 },
      (req, res) => {
        if (!allowed(req)) {
          res.writeHead(403);
          res.end("PREVIEW_ACCESS_DENIED");
          return;
        }
        const isDocument = req.headers["sec-fetch-dest"] === "iframe" || req.url === "/";
        const failedDocument = () => {
          // An app may cancel a fetch or handle a failed API request itself. Only
          // document failure affects load readiness; lease polling owns revocation.
          if (isDocument && !stopped && !req.aborted && !res.destroyed) viewer.state = "error";
        };
        void (async () => {
          const stream = await connect();
          stream.on("error", () => res.destroy());
          const upstream = http.request(
            {
              method: req.method,
              path: req.url,
              headers: headers(req),
              createConnection: () => stream as Socket,
            },
            (response) => {
              if (isDocument) viewer.state = (response.statusCode ?? 502) < 400 ? "ready" : "error";
              // App content lives on a unique origin and may only be framed by this Amble UI.
              const responseHeaders = { ...response.headers };
              delete responseHeaders["x-frame-options"];
              responseHeaders["referrer-policy"] = "no-referrer";
              responseHeaders["cache-control"] = "no-store";
              const policy = `frame-ancestors ${parentOrigin}; worker-src 'none'`;
              const existing = responseHeaders["content-security-policy"];
              responseHeaders["content-security-policy"] = existing
                ? [...(Array.isArray(existing) ? existing : [existing]), policy]
                : policy;
              res.writeHead(response.statusCode ?? 502, responseHeaders);
              response.pipe(res);
            },
          );
          upstream.on("error", () => {
            failedDocument();
            if (!res.headersSent) res.writeHead(502);
            res.end("PREVIEW_DISCONNECTED");
          });
          req.on("aborted", () => upstream.destroy());
          res.on("close", () => {
            upstream.destroy();
            stream.destroy();
          });
          req.pipe(upstream);
        })().catch(() => {
          failedDocument();
          if (!res.headersSent) res.writeHead(502);
          res.end("PREVIEW_DISCONNECTED");
        });
      },
    );
    server.maxConnections = 40;
    server.on("connection", (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    });
    server.on("upgrade", (req, socket, head) => {
      if (!allowed(req) || req.headers.origin !== origin) {
        socket.destroy();
        return;
      }
      void (async () => {
        const stream = await connect();
        const lines = headerLines(headers(req));
        stream.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
        if (head.length) stream.write(head);
        stream.on("error", () => socket.destroy());
        socket.on("error", () => stream.destroy());
        socket.once("close", () => stream.destroy());
        stream.once("close", () => socket.destroy());
        stream.pipe(socket).pipe(stream);
      })().catch(() => socket.destroy());
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string" || disposed)
        throw new Error("PREVIEW_DISCONNECTED");
      origin = `http://${hostname}:${address.port}`;
      viewer.url = origin;
      viewers.set(id, viewer);
      let statusFailures = 0;
      let idleStatusSupported = true;
      const checkIdleStatus = async () => {
        try {
          const idle = idleStatusSupported
            ? await transport.request(
                offer,
                { type: "lyre.preview.idle-status", credential, token: lease.token, remote },
                AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
              )
            : null;
          if (!stopped && idle) {
            const idleDenial = PreviewDenialSchema.safeParse(idle);
            if (idleDenial.success && idleDenial.data.code === "PREVIEW_ACCESS_DENIED")
              idleStatusSupported = false;
            const parsed = z
              .object({
                active: z.literal(true),
                idleDeadlineAt: z.number().optional(),
                appRunning: z.boolean().optional(),
                idleStopFailed: z.boolean().optional(),
              })
              .strict()
              .safeParse(idle);
            if (parsed.success) {
              viewer.idleDeadlineAt = parsed.data.idleDeadlineAt;
              viewer.idleStopFailed = parsed.data.idleStopFailed === true;
              if (parsed.data.appRunning === false) {
                viewer.close("PREVIEW_APP_STOPPED");
                return true;
              }
            }
          }
        } catch (error) {
          if (error instanceof Error && error.message.includes("PREVIEW_ACCESS_DENIED"))
            idleStatusSupported = false;
        }
        return false;
      };
      const poll = async () => {
        const failTransient = () => {
          if (stopped) return;
          // A transient status probe failure must not permanently end the viewer: it
          // can happen while the host is restarting or briefly busy. Retry with a
          // bounded backoff and only surface PREVIEW_DISCONNECTED after repeated
          // consecutive failures.
          statusFailures += 1;
          if (statusFailures >= PREVIEW_STATUS_MAX_FAILURES) {
            viewer.close();
            return;
          }
          timer = setTimeout(() => void poll(), 1000);
        };
        try {
          if (stopped) return;
          if (Date.now() >= lease.expiresAt) {
            viewer.close();
            return;
          }
          const status = await transport.request(
            offer,
            {
              type: "lyre.preview.status",
              credential,
              token: lease.token,
              remote,
              ...(lease.renewable ? { renewLease: true } : {}),
            },
            AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          );
          if (stopped) return;
          const denial = PreviewDenialSchema.safeParse(status);
          if (denial.success) {
            viewer.close(denial.data.code);
            return;
          }
          const activeStatus = PreviewLeaseStatusSchema.safeParse(status);
          if (!activeStatus.success) {
            failTransient();
            return;
          }
          if (lease.renewable && activeStatus.data.expiresAt !== undefined) {
            if (Date.now() >= lease.expiresAt) {
              viewer.close("PREVIEW_SESSION_EXPIRED");
              return;
            }
            lease.expiresAt = previewLeaseDeadline(activeStatus.data.expiresAt, Date.now());
          }
          viewer.idleSettings = activeStatus.data.idleSettings ?? lease.idleSettings;
          if (await checkIdleStatus()) return;
          statusFailures = 0;
          if (!stopped) timer = setTimeout(() => void poll(), 1000);
        } catch {
          failTransient();
        }
      };
      timer = setTimeout(() => void poll(), 1000);
      return { viewerId: id, url: origin, partition: `amble-private-${id}` };
    } catch (error) {
      viewer.close();
      throw error;
    }
  }
  function rejectsControlRequest(req: IncomingMessage, host: string, parentOrigin: string) {
    return (
      disposed ||
      !isLoopback(req.socket.remoteAddress) ||
      !isLoopbackHostHeader(host) ||
      req.headers.origin !== parentOrigin ||
      (req.headers["x-amble-preview-control"] ?? req.headers["x-lyre-preview-control"]) !== "1" ||
      req.method !== "POST"
    );
  }
  async function dispatchControl(input: unknown, parentOrigin: string, res: ServerResponse) {
    const controlInput = input as { operation: string; input: unknown };
    if (["identity-begin", "identity-finish", "identity-cancel"].includes(controlInput.operation)) {
      send(res, 200, await identities.handle(parentOrigin, input));
      return;
    }
    if (controlInput.operation === "enroll") {
      throw new Error("PAIRING_IDENTITY_REQUIRED");
    } else if (controlInput.operation === "open" || controlInput.operation === "open-tester") {
      if (viewers.size + opening >= 8) throw new Error();
      const parsed =
        controlInput.operation === "open-tester"
          ? openSchema.omit({ target: true }).parse(controlInput.input)
          : openSchema.parse(controlInput.input);
      opening++;
      try {
        send(res, 200, await open(parsed, parentOrigin));
      } finally {
        opening--;
      }
    } else if (controlInput.operation === "authentication") {
      const control = z
        .object({
          operation: z.literal("authentication"),
          viewerId: z.string().regex(/^[a-f0-9]{48}$/),
          input: authControlSchema,
        })
        .strict()
        .parse(input);
      const viewer = viewers.get(control.viewerId);
      if (!viewer || viewer.parentOrigin !== parentOrigin) throw new Error("PREVIEW_ACCESS_DENIED");
      viewer.touched = Date.now();
      send(res, 200, await viewer.authentication(control.input));
    } else {
      const control = z
        .object({
          operation: z.enum(["state", "close", "keep-running"]),
          viewerId: z.string().regex(/^[a-f0-9]{48}$/),
        })
        .strict()
        .parse(input);
      const viewer = viewers.get(control.viewerId);
      if (viewer && viewer.parentOrigin !== parentOrigin) throw new Error("PREVIEW_ACCESS_DENIED");
      if (control.operation === "close") {
        viewer?.close();
        send(res, 200, {});
      } else if (control.operation === "keep-running") {
        if (!viewer) throw new Error("PREVIEW_ACCESS_DENIED");
        send(res, 200, { idleDeadlineAt: await viewer.keepRunning() });
      } else {
        if (viewer) viewer.touched = Date.now();
        send(
          res,
          200,
          viewer
            ? {
                state: viewer.state,
                code: viewer.code,
                idleDeadlineAt: viewer.idleDeadlineAt,
                idleStopFailed: viewer.idleStopFailed,
                inactivityRoute: viewer.inactivityRoute,
                idleSettings: viewer.idleSettings,
              }
            : { state: "disconnected", code: "PREVIEW_DISCONNECTED" },
        );
      }
    }
  }
  return {
    async handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
      if (req.url !== "/__lyre/preview") {
        next();
        return;
      }
      const host = req.headers.host ?? "";
      const parentOrigin = `http://${host}`;
      if (rejectsControlRequest(req, host, parentOrigin)) {
        send(res, 403, { code: "PREVIEW_ACCESS_DENIED" });
        return;
      }
      try {
        let body = "";
        for await (const chunk of req) {
          body += chunk.toString();
          if (Buffer.byteLength(body) > 8192) {
            send(res, 413, { code: "PREVIEW_ACCESS_DENIED" });
            return;
          }
        }
        const input = JSON.parse(body);
        await dispatchControl(input, parentOrigin, res);
      } catch (error) {
        send(res, 403, {
          code:
            error instanceof Error && error.message === "PREVIEW_PAID_REQUIRED"
              ? "PREVIEW_PAID_REQUIRED"
              : "PREVIEW_ACCESS_DENIED",
        });
      }
    },
    close() {
      identities.close();
      disposed = true;
      clearInterval(reap);
      for (const viewer of viewers.values()) viewer.close();
    },
  };
}
