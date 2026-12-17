// HTTP server for blind rooms mailbox (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/mailbox/src/server.mjs (MIT, Copyright (c) 2026 Hermes Conduit).
import { createHash, generateKeyPairSync, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import {
  ReplayCache,
  inboxIdFor,
  parsePublicKey,
  tokenHash,
  verifyOwnerSignature,
} from "./auth.js";
import type { MailboxLimits } from "./limits.js";
import { RateLimits } from "./rates.js";
import { MailboxServerError, type MailboxStore } from "./store.js";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const PRUNE_INTERVAL_MS = 60_000;
const OWNER_BODY_MAX_BYTES = 16_384;
const PAGE_DEFAULT_ENVELOPES = 50;
const PAGE_MAX_ENVELOPES = 100;
const ACK_MAX_SEQS = 100;
const INBOX_ROUTE =
  /^\/v1\/inboxes\/([A-Za-z0-9_-]{43})(?:\/(senders|envelopes|ack)(?:\/([A-Za-z0-9_-]{1,64}))?)?$/;
const TOKEN_HASH_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;
const WHOLE_NUMBER_PATTERN = /^\d{1,15}$/;
const STAND_IN_KEY = Buffer.from(
  generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" }).x!,
  "base64url",
);

function parseBearerToken(header: string | undefined): string | undefined {
  if (!header?.startsWith("Bearer ")) return undefined;
  const token = header.slice("Bearer ".length);
  if (token.length < 1 || token.length > 512) return undefined;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) return undefined;
  }
  return token;
}

class Polls {
  private readonly byInbox = new Map<
    string,
    Set<(outcome: "arrived" | "timeout" | "gone") => void>
  >();
  private count = 0;

  constructor(private readonly limits: MailboxLimits) {}

  admit(inbox: string): void {
    if (
      this.count >= this.limits.maxWaiters ||
      (this.byInbox.get(inbox)?.size ?? 0) >= this.limits.maxWaitersPerInbox
    ) {
      throw new MailboxServerError("too_many_waiters", 429);
    }
  }

  next(
    inbox: string,
    ms: number,
    response: ServerResponse,
  ): Promise<"arrived" | "timeout" | "gone"> {
    if (response.destroyed) return Promise.resolve("gone");
    let waiting = this.byInbox.get(inbox);
    if (!waiting) {
      waiting = new Set();
      this.byInbox.set(inbox, waiting);
    }
    const set = waiting;
    let settle!: (outcome: "arrived" | "timeout" | "gone") => void;
    const settled = new Promise<"arrived" | "timeout" | "gone">((resolve) => {
      settle = resolve;
    });
    const finish = (outcome: "arrived" | "timeout" | "gone") => {
      if (!set.delete(finish)) return;
      if (!set.size && this.byInbox.get(inbox) === set) this.byInbox.delete(inbox);
      this.count -= 1;
      clearTimeout(timer);
      response.off("close", gone);
      settle(outcome);
    };
    const gone = () => finish("gone");
    const timer = setTimeout(finish, Math.max(ms, 0), "timeout");
    set.add(finish);
    this.count += 1;
    response.on("close", gone);
    return settled;
  }

  wake(inbox: string, outcome: "arrived" | "timeout" = "arrived"): void {
    const waiting = this.byInbox.get(inbox);
    if (!waiting) return;
    // Each finish removes itself; a Set tolerates that while it is being walked.
    for (const finish of waiting) finish(outcome);
  }

  endAll(): void {
    for (const waiting of this.byInbox.values()) {
      for (const finish of waiting) finish("timeout");
    }
  }
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  const body = Buffer.from(JSON.stringify(value), "utf8");
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(body.length),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function sendEmpty(response: ServerResponse, status: number): void {
  response.writeHead(status, { "Cache-Control": "no-store" });
  response.end();
}

function sendError(response: ServerResponse, error: MailboxServerError): void {
  sendJson(response, error.status, { error: error.code });
}

async function readBody(
  request: IncomingMessage,
  maxBytes: number,
  tooLargeCode: string,
): Promise<Buffer> {
  const declared = request.headers["content-length"];
  if (declared !== undefined) {
    const len = Number(declared);
    if (!Number.isSafeInteger(len) || len < 0) throw new MailboxServerError("invalid_body", 400);
    if (len > maxBytes) throw new MailboxServerError(tooLargeCode, 413);
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new MailboxServerError(tooLargeCode, 413);
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

function parseJson(body: Buffer): Record<string, unknown> {
  try {
    const parsed = JSON.parse(body.toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new MailboxServerError("invalid_json", 400);
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof MailboxServerError) throw error;
    throw new MailboxServerError("invalid_json", 400);
  }
}

function parseAck(body: Record<string, unknown>): { through?: number; seqs?: number[] } {
  const { through, seqs } = body;
  const validThrough =
    through === undefined ||
    (typeof through === "number" && Number.isSafeInteger(through) && through >= 0);
  const validSeqs =
    seqs === undefined ||
    (Array.isArray(seqs) &&
      seqs.length >= 1 &&
      seqs.length <= ACK_MAX_SEQS &&
      seqs.every((seq) => typeof seq === "number" && Number.isSafeInteger(seq) && seq > 0));
  if ((through === undefined && seqs === undefined) || !validThrough || !validSeqs) {
    throw new MailboxServerError("invalid_ack", 400);
  }
  return {
    ...(through !== undefined ? { through: through as number } : {}),
    ...(seqs !== undefined ? { seqs: seqs as number[] } : {}),
  };
}

function wholeNumber(query: URLSearchParams, name: string, fallback: number): number {
  const raw = query.get(name);
  if (raw === null || raw === "") return fallback;
  if (!WHOLE_NUMBER_PATTERN.test(raw)) throw new MailboxServerError("invalid_query", 400);
  const num = Number(raw);
  if (!Number.isSafeInteger(num)) throw new MailboxServerError("invalid_query", 400);
  return num;
}

function clientAddress(request: IncomingMessage, proxyHops: number): string {
  const remote = request.socket?.remoteAddress ?? "unknown";
  if (proxyHops <= 0) return remote;
  const forwarded = String(request.headers["x-forwarded-for"] ?? "");
  const parts = forwarded
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < proxyHops) return remote;
  const candidate = parts[parts.length - proxyHops]!;
  return isIP(candidate) ? candidate : remote;
}

function registrationNetwork(client: string): string {
  if (isIP(client) === 4) {
    const parts = client.split(".");
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (isIP(client) === 6) {
    return client.split(":").slice(0, 3).join(":") || client;
  }
  return client;
}

function sameSecret(presented: unknown, expectedDigest: Buffer): boolean {
  if (typeof presented !== "string" || !presented) return false;
  const actual = createHash("sha256").update(presented, "utf8").digest();
  return timingSafeEqual(actual, expectedDigest);
}

export interface MailboxServerOptions {
  store: MailboxStore;
  limits: MailboxLimits;
  publicHost: string;
  registrationToken?: string;
  proxyHops?: number;
  replay?: ReplayCache;
  clientBuckets?: number;
  log?: {
    info(fields: Record<string, unknown>): void;
    error(fields: Record<string, unknown>): void;
  };
}

const silentLog = {
  info: () => undefined,
  error: () => undefined,
};

export function createMailboxServer(options: MailboxServerOptions) {
  const {
    store,
    limits,
    publicHost,
    registrationToken,
    proxyHops = 0,
    replay = new ReplayCache(12 * limits.ownerRequestsPerMinutePerInbox),
    clientBuckets = 100_000,
    log = silentLog,
  } = options;
  const rates = new RateLimits();
  const clientRates = new RateLimits(clientBuckets);
  const polls = new Polls(limits);
  const registrationDigest =
    registrationToken === undefined
      ? undefined
      : createHash("sha256").update(registrationToken, "utf8").digest();

  const refused = (client: string) => {
    clientRates.take(`failed:${client}`, limits.failedAuthPerMinutePerClient, MINUTE_MS);
    return new MailboxServerError("unauthorized", 401);
  };
  const turnAwayFailing = (client: string) => {
    if (clientRates.exceeded(`failed:${client}`, limits.failedAuthPerMinutePerClient)) {
      throw new MailboxServerError("rate_limited", 429);
    }
  };
  const admitOwner = (inbox: string, signed: { signature: string; until: number }, now: number) => {
    if (
      !replay.claim(inbox, signed.signature, now, signed.until) ||
      !rates.take(`owner:${inbox}`, limits.ownerRequestsPerMinutePerInbox, MINUTE_MS)
    ) {
      throw new MailboxServerError("rate_limited", 429);
    }
  };
  const owner = async (request: IncomingMessage, client: string, inbox: string) => {
    turnAwayFailing(client);
    const body = await readBody(request, OWNER_BODY_MAX_BYTES, "payload_too_large");
    const key = store.inboxKey(inbox);
    const now = Math.floor(Date.now() / 1000);
    const signed = verifyOwnerSignature({
      key: key ?? STAND_IN_KEY,
      method: request.method ?? "GET",
      host: publicHost,
      target: request.url ?? "",
      body,
      authorization:
        typeof request.headers.authorization === "string"
          ? request.headers.authorization
          : undefined,
      now,
    });
    if (!key || !signed || replay.seen(inbox, signed.signature, now)) throw refused(client);
    admitOwner(inbox, signed, now);
    store.touch(inbox);
    return body;
  };
  const register = async (request: IncomingMessage, response: ServerResponse, client: string) => {
    turnAwayFailing(client);
    const body = await readBody(request, OWNER_BODY_MAX_BYTES, "payload_too_large");
    const key = parsePublicKey(parseJson(body).key);
    if (!key) throw new MailboxServerError("invalid_key", 400);
    if (
      registrationDigest &&
      !sameSecret(request.headers["mailbox-registration"], registrationDigest)
    ) {
      refused(client);
      throw new MailboxServerError("registration_closed", 403);
    }
    const inbox = inboxIdFor(key);
    const now = Math.floor(Date.now() / 1000);
    const signed = verifyOwnerSignature({
      key,
      method: request.method ?? "POST",
      host: publicHost,
      target: request.url ?? "",
      body,
      authorization:
        typeof request.headers.authorization === "string"
          ? request.headers.authorization
          : undefined,
      now,
    });
    if (!signed || replay.seen(inbox, signed.signature, now)) throw refused(client);
    if (store.inboxKey(inbox)) {
      admitOwner(inbox, signed, now);
    } else if (
      !clientRates.take(
        `register:${registrationNetwork(client)}`,
        limits.registrationsPerHourPerClient,
        HOUR_MS,
      ) ||
      !rates.take("register", limits.registrationsPerMinute, MINUTE_MS) ||
      !replay.claim(inbox, signed.signature, now, signed.until)
    ) {
      throw new MailboxServerError("rate_limited", 429);
    }
    const { created } = store.register(key);
    sendJson(response, created ? 201 : 200, {
      inbox,
      limits: {
        max_envelope_bytes: limits.maxEnvelopeBytes,
        ttl_seconds: limits.ttlSeconds,
        max_wait_seconds: limits.maxWaitSeconds,
      },
    });
  };
  const deliver = async (
    request: IncomingMessage,
    response: ServerResponse,
    client: string,
    inbox: string,
  ) => {
    turnAwayFailing(client);
    const bearer = parseBearerToken(
      typeof request.headers.authorization === "string" ? request.headers.authorization : undefined,
    );
    const sender = bearer ? store.senderFor(inbox, tokenHash(bearer)) : undefined;
    if (!sender) throw refused(client);
    if (!rates.take(`send:${inbox}:${sender}`, limits.sendsPerMinutePerSender, MINUTE_MS)) {
      throw new MailboxServerError("rate_limited", 429);
    }
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = typeof idempotencyHeader === "string" ? idempotencyHeader : undefined;
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
      throw new MailboxServerError("invalid_idempotency_key", 400);
    }
    const body = await readBody(request, limits.maxEnvelopeBytes, "envelope_too_large");
    if (store.senderFor(inbox, tokenHash(bearer!)) !== sender) {
      throw new MailboxServerError("unauthorized", 401);
    }
    const receipt = store.put(inbox, sender, body, idempotencyKey ?? null);
    if (!receipt.duplicate) polls.wake(inbox);
    sendJson(response, receipt.duplicate ? 200 : 201, { expires_at: receipt.expires_at });
  };
  const poll = async (response: ServerResponse, inbox: string, query: URLSearchParams) => {
    const after = wholeNumber(query, "after", 0);
    const limit = Math.min(wholeNumber(query, "limit", PAGE_DEFAULT_ENVELOPES), PAGE_MAX_ENVELOPES);
    const wait = Math.min(wholeNumber(query, "wait", 0), limits.maxWaitSeconds);
    if (limit < 1) throw new MailboxServerError("invalid_query", 400);
    let page = store.list(inbox, { after, limit });
    if (page.length === 0 && wait > 0) {
      polls.admit(inbox);
      const deadline = Date.now() + wait * 1000;
      for (;;) {
        const outcome = await polls.next(inbox, deadline - Date.now(), response);
        if (outcome === "gone") return;
        page = store.list(inbox, { after, limit });
        if (page.length > 0 || outcome === "timeout") break;
      }
    }
    sendJson(response, 200, {
      envelopes: page.map(({ seq, sender, received_at: receivedAt, body }) => ({
        seq,
        sender,
        received_at: receivedAt,
        body: body.toString("base64"),
      })),
      next: page.length > 0 ? page.at(-1)!.seq : after,
    });
  };
  const dispatchInbox = async (
    request: IncomingMessage,
    response: ServerResponse,
    client: string,
    inbox: string,
    collection: string | undefined,
    sender: string | undefined,
    query: URLSearchParams,
  ) => {
    const key = `${request.method} ${collection ?? ""}${sender ? "/:sender" : ""}`;
    switch (key) {
      case "POST envelopes":
        return deliver(request, response, client, inbox);
      case "GET envelopes":
        await owner(request, client, inbox);
        return poll(response, inbox, query);
      case "POST ack": {
        const ack = parseAck(parseJson(await owner(request, client, inbox)));
        return sendJson(response, 200, { deleted: store.ack(inbox, ack) });
      }
      case "GET ":
        await owner(request, client, inbox);
        return sendJson(response, 200, { inbox, ...store.inboxStatus(inbox) });
      case "DELETE ":
        await owner(request, client, inbox);
        store.deleteInbox(inbox);
        polls.wake(inbox, "timeout");
        return sendEmpty(response, 204);
      case "GET senders":
        await owner(request, client, inbox);
        return sendJson(response, 200, { senders: store.listSenders(inbox) });
      case "PUT senders/:sender": {
        const { token_sha256: hash } = parseJson(await owner(request, client, inbox));
        if (typeof hash !== "string" || !TOKEN_HASH_PATTERN.test(hash)) {
          throw new MailboxServerError("invalid_token_hash", 400);
        }
        store.putSender(inbox, sender!, hash);
        return sendEmpty(response, 204);
      }
      case "DELETE senders/:sender":
        await owner(request, client, inbox);
        if (!store.deleteSender(inbox, sender!)) throw new MailboxServerError("not_found", 404);
        return sendEmpty(response, 204);
      default:
        throw new MailboxServerError("not_found", 404);
    }
  };
  const route = async (
    request: IncomingMessage,
    response: ServerResponse,
    context: { route: string },
  ) => {
    const target = request.url ?? "";
    const queryAt = target.indexOf("?");
    const reqPath = queryAt === -1 ? target : target.slice(0, queryAt);
    const client = clientAddress(request, proxyHops);
    if (reqPath === "/healthz" && request.method === "GET") {
      context.route = "/healthz";
      return sendJson(response, 200, { ok: true });
    }
    if (reqPath === "/v1/inboxes" && request.method === "POST") {
      context.route = "/v1/inboxes";
      return register(request, response, client);
    }
    const match = INBOX_ROUTE.exec(reqPath);
    if (!match || (match[3] && match[2] !== "senders"))
      throw new MailboxServerError("not_found", 404);
    const [, inbox, collection, sender] = match;
    context.route = `/v1/inboxes/:inbox${collection ? `/${collection}` : ""}${sender ? "/:sender" : ""}`;
    return dispatchInbox(
      request,
      response,
      client,
      inbox!,
      collection,
      sender,
      new URLSearchParams(queryAt === -1 ? "" : target.slice(queryAt + 1)),
    );
  };

  const server = createServer(
    { requestTimeout: 60_000, headersTimeout: 20_000 },
    async (request, response) => {
      const startedAt = Date.now();
      const context = { route: "unknown" };
      try {
        await route(request, response, context);
      } catch (error) {
        if (response.destroyed) return;
        const known = error instanceof MailboxServerError;
        if (!known) {
          log.error({
            message: "request failed",
            route: context.route,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        sendError(response, known ? error : new MailboxServerError("internal_error", 500));
      } finally {
        if (context.route !== "/healthz") {
          log.info({
            method: request.method,
            route: context.route,
            status: response.headersSent ? response.statusCode : 499,
            duration_ms: Date.now() - startedAt,
          });
        }
      }
    },
  );

  const pruner = setInterval(() => {
    try {
      replay.sweep(Math.floor(Date.now() / 1000));
      const pruned = store.prune();
      if (pruned.envelopes || pruned.inboxes) log.info({ message: "pruned", ...pruned });
    } catch (error) {
      log.error({
        message: "prune failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, PRUNE_INTERVAL_MS);
  pruner.unref();

  async function shutDown(): Promise<void> {
    clearInterval(pruner);
    polls.endAll();
    const closed = once(server, "close");
    server.close();
    setImmediate(() => server.closeAllConnections());
    await closed;
  }

  let closing: Promise<void> | undefined;
  function close(): Promise<void> {
    closing ??= shutDown();
    return closing;
  }

  return { server, close };
}
