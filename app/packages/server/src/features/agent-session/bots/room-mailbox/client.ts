// Signed HTTP client for the blind rooms mailbox (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/room_mailbox.py (MIT, Copyright (c) 2026 Hermes Conduit).
import { createHash, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { b64u, type RoomIdentity } from "./identity.js";

const SIGNATURE_WINDOW_S = 300;
const CLOCK_SLACK_S = SIGNATURE_WINDOW_S - 30;
const TIMEOUT_MS = 15_000;
const POLL_TIMEOUT_MS = 35_000;
// A full page is about 1.4 MB of base64; anything far past that is not our mailbox.
const RESPONSE_MAX_BYTES = 4 * 1024 * 1024;

export class MailboxClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = "MailboxClientError";
  }

  get retryable(): boolean {
    return (
      this.code === "unreachable" ||
      this.code === "bad_answer" ||
      this.code === "clock_off" ||
      this.status === 429 ||
      this.status === 502 ||
      this.status === 503 ||
      this.status === 504 ||
      this.status === 507
    );
  }
}

export interface DeliveredEnvelope {
  seq: number;
  sender: string;
  receivedAt: number;
  body: Buffer;
}

function isLoopbackHost(host: string): boolean {
  const clean = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (clean === "localhost" || clean === "::1") return true;
  return isIP(clean) === 4 && clean.startsWith("127.");
}

// BlockList also matches IPv4-mapped IPv6 addresses against the IPv4 ranges.
const privateRanges = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  privateRanges.addSubnet(network, prefix, "ipv4");
}
privateRanges.addAddress("::", "ipv6");
privateRanges.addAddress("::1", "ipv6");
privateRanges.addSubnet("fc00::", 7, "ipv6");
privateRanges.addSubnet("fe80::", 10, "ipv6");

function isPrivateIp(address: string): boolean {
  return privateRanges.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

export function normalizeMailboxUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || trimmed.includes("?") || trimmed.includes("#")) {
    throw new MailboxClientError(
      "bad_url",
      "Mailbox URL must be https:// (or http:// on this host)",
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new MailboxClientError("bad_url", "Invalid mailbox URL");
  }
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    (parsed.pathname !== "" && parsed.pathname !== "/")
  ) {
    throw new MailboxClientError("bad_url", "Mailbox URL must be https:// at the host root");
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol === "http:" && !isLoopbackHost(host)) {
    throw new MailboxClientError("bad_url", "Plain http:// is allowed only for localhost");
  }
  return `${parsed.protocol}//${parsed.host.toLowerCase()}`;
}

async function assertSafeRemoteMailbox(url: string): Promise<void> {
  const parsed = new URL(url);
  if (isLoopbackHost(parsed.hostname)) return;
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (isPrivateIp(host)) {
      throw new MailboxClientError("bad_url", "Mailbox points to a private address");
    }
    return;
  }
  try {
    const resolved = await lookup(host, { all: true });
    if (resolved.some((entry) => isPrivateIp(entry.address))) {
      throw new MailboxClientError("bad_url", "Mailbox resolved to a private address");
    }
  } catch (error) {
    if (error instanceof MailboxClientError) throw error;
    throw new MailboxClientError("unreachable", "Could not resolve mailbox hostname");
  }
}

export function ownerAuthHeader(
  identity: RoomIdentity,
  method: string,
  host: string,
  target: string,
  body: Uint8Array,
  ts = Math.floor(Date.now() / 1000),
): string {
  const nonce = b64u(randomBytes(18));
  const bodyDigest = b64u(createHash("sha256").update(body).digest());
  const signed = Buffer.from(
    `mailbox-v1\n${method}\n${host}\n${target}\n${ts}\n${nonce}\n${bodyDigest}`,
    "utf8",
  );
  const sig = b64u(identity.sign(signed));
  return `Mailbox-Ed25519 ts=${ts},nonce=${nonce},sig=${sig}`;
}

export function newSendToken(): string {
  return b64u(randomBytes(32));
}

export function tokenSha256(token: string): string {
  return b64u(createHash("sha256").update(token, "utf8").digest());
}

async function readCapped(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    const reader = response.body?.getReader();
    let chunk = await reader?.read();
    while (chunk && !chunk.done) {
      total += chunk.value.length;
      if (total > RESPONSE_MAX_BYTES) {
        await reader?.cancel();
        break;
      }
      chunks.push(chunk.value);
      chunk = await reader?.read();
    }
  } catch {
    throw new MailboxClientError("unreachable", "The rooms mailbox connection dropped");
  }
  if (total > RESPONSE_MAX_BYTES) {
    throw new MailboxClientError("bad_answer", "Mailbox response is too large", response.status);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function callMailbox(input: {
  url: string;
  target: string;
  method: string;
  headers: Record<string, string>;
  body?: Uint8Array;
  timeoutMs?: number;
  allowPrivateCheck?: boolean;
}): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const base = normalizeMailboxUrl(input.url);
  if (input.allowPrivateCheck !== false) await assertSafeRemoteMailbox(base);
  const response = await fetch(`${base}${input.target}`, {
    method: input.method,
    headers: input.headers,
    ...(input.body !== undefined ? { body: Buffer.from(input.body) } : {}),
    redirect: "manual",
    signal: AbortSignal.timeout(input.timeoutMs ?? TIMEOUT_MS),
  }).catch(() => {
    throw new MailboxClientError("unreachable", "Could not reach the rooms mailbox");
  });
  if (response.status >= 300 && response.status < 400) {
    throw new MailboxClientError("bad_answer", "Mailbox answered with a redirect", response.status);
  }
  const text = await readCapped(response);
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      const value = JSON.parse(text) as unknown;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>;
      }
    } catch {
      throw new MailboxClientError("bad_answer", "Invalid mailbox response", response.status);
    }
  }
  if (!response.ok) {
    const code = typeof parsed?.error === "string" ? parsed.error : "bad_answer";
    const serverDate = response.headers.get("date");
    const serverSec = serverDate ? Math.floor(Date.parse(serverDate) / 1000) : Number.NaN;
    if (
      response.status === 401 &&
      Number.isFinite(serverSec) &&
      Math.abs(Math.floor(Date.now() / 1000) - serverSec) > CLOCK_SLACK_S
    ) {
      throw new MailboxClientError(
        "clock_off",
        "This computer's clock differs from the mailbox",
        401,
      );
    }
    throw new MailboxClientError(code, `Mailbox refused request (${code})`, response.status);
  }
  return { status: response.status, json: parsed };
}

export async function mailboxRegister(
  url: string,
  identity: RoomIdentity,
  registrationToken?: string,
): Promise<void> {
  const base = normalizeMailboxUrl(url);
  const host = new URL(base).host.toLowerCase();
  const target = "/v1/inboxes";
  const body = Buffer.from(JSON.stringify({ key: b64u(identity.signingPublic) }), "utf8");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: ownerAuthHeader(identity, "POST", host, target, body),
    ...(registrationToken ? { "Mailbox-Registration": registrationToken } : {}),
  };
  await callMailbox({ url: base, target, method: "POST", headers, body });
}

export async function mailboxPutSender(
  url: string,
  identity: RoomIdentity,
  sender: string,
  tokenHashB64: string,
): Promise<void> {
  const base = normalizeMailboxUrl(url);
  const host = new URL(base).host.toLowerCase();
  const target = `/v1/inboxes/${identity.inbox}/senders/${encodeURIComponent(sender)}`;
  const body = Buffer.from(JSON.stringify({ token_sha256: tokenHashB64 }), "utf8");
  await callMailbox({
    url: base,
    target,
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: ownerAuthHeader(identity, "PUT", host, target, body),
    },
    body,
  });
}

export async function mailboxDeleteSender(
  url: string,
  identity: RoomIdentity,
  sender: string,
): Promise<void> {
  const base = normalizeMailboxUrl(url);
  const host = new URL(base).host.toLowerCase();
  const target = `/v1/inboxes/${identity.inbox}/senders/${encodeURIComponent(sender)}`;
  const body = Buffer.alloc(0);
  await callMailbox({
    url: base,
    target,
    method: "DELETE",
    headers: { Authorization: ownerAuthHeader(identity, "DELETE", host, target, body) },
  }).catch((error) => {
    if (error instanceof MailboxClientError && error.status === 404) return;
    throw error;
  });
}

export async function mailboxDeliver(
  url: string,
  recipientInbox: string,
  sendToken: string,
  envelope: Uint8Array,
  idempotencyKey?: string,
): Promise<void> {
  const base = normalizeMailboxUrl(url);
  const target = `/v1/inboxes/${encodeURIComponent(recipientInbox)}/envelopes`;
  await callMailbox({
    url: base,
    target,
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      Authorization: `Bearer ${sendToken}`,
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: envelope,
  });
}

export async function mailboxPoll(
  url: string,
  identity: RoomIdentity,
  options: { after?: number; limit?: number; waitSeconds?: number } = {},
): Promise<{ envelopes: DeliveredEnvelope[]; next: number }> {
  const base = normalizeMailboxUrl(url);
  const host = new URL(base).host.toLowerCase();
  const params = new URLSearchParams();
  if (options.after) params.set("after", String(options.after));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.waitSeconds) params.set("wait", String(options.waitSeconds));
  const query = params.toString();
  const target = `/v1/inboxes/${identity.inbox}/envelopes${query ? `?${query}` : ""}`;
  const body = Buffer.alloc(0);
  const { json } = await callMailbox({
    url: base,
    target,
    method: "GET",
    headers: { Authorization: ownerAuthHeader(identity, "GET", host, target, body) },
    timeoutMs: options.waitSeconds ? POLL_TIMEOUT_MS : TIMEOUT_MS,
  });
  const rows = Array.isArray(json?.envelopes) ? json.envelopes : [];
  const envelopes: DeliveredEnvelope[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    if (
      typeof row.seq === "number" &&
      typeof row.sender === "string" &&
      typeof row.received_at === "number" &&
      typeof row.body === "string"
    ) {
      envelopes.push({
        seq: row.seq,
        sender: row.sender,
        receivedAt: row.received_at,
        body: Buffer.from(row.body, "base64"),
      });
    }
  }
  const next = typeof json?.next === "number" ? json.next : (options.after ?? 0);
  return { envelopes, next };
}

export async function mailboxAck(
  url: string,
  identity: RoomIdentity,
  through: number,
): Promise<void> {
  const base = normalizeMailboxUrl(url);
  const host = new URL(base).host.toLowerCase();
  const target = `/v1/inboxes/${identity.inbox}/ack`;
  const body = Buffer.from(JSON.stringify({ through }), "utf8");
  await callMailbox({
    url: base,
    target,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: ownerAuthHeader(identity, "POST", host, target, body),
    },
    body,
  });
}
