import { connect as netConnect } from "node:net";
import { connect as tlsConnect } from "node:tls";
import type { Duplex } from "node:stream";

/**
 * Minimal IMAP, SMTP and MIME helpers for the email adapter (ADR-0207). Original TypeScript for
 * the subset the adapter needs. Implicit TLS only, with certificate and
 * host name verification, either from the first byte (implicit TLS) or after STARTTLS (ADR-0210); a
 * login or password is never sent before the channel is encrypted, and there is no plaintext mode.
 * Nothing here ever puts a credential into an error message.
 */

/** Fixed, credential-free failure; `code` is a diagnostic code and nothing else. */
export class MailFailure extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** `tls`: encrypted from the first byte. `starttls`: plain until the server agrees to upgrade. */
export type MailSecurity = "tls" | "starttls";
export interface MailTarget {
  host: string;
  port: number;
  security?: MailSecurity;
}
export type MailSocketFactory = (target: MailTarget, signal: AbortSignal) => Promise<Duplex>;
/** Wraps an already connected socket in TLS (certificate and host name verified). */
export type MailTlsUpgrader = (
  socket: Duplex,
  target: { host: string },
  signal: AbortSignal,
) => Promise<Duplex>;

const tlsOptions = (host: string) =>
  ({
    host,
    servername: host,
    rejectUnauthorized: true,
    minVersion: "TLSv1.2",
  }) as const;

export const connectMailTls: MailSocketFactory = (target, signal) =>
  new Promise<Duplex>((resolve, reject) => {
    if (signal.aborted) return reject(new MailFailure("CHANNEL_EMAIL_CONNECT_FAILED"));
    const starttls = target.security === "starttls";
    const socket = starttls
      ? netConnect({ host: target.host, port: target.port })
      : tlsConnect({ ...tlsOptions(target.host), port: target.port });
    const abort = () => socket.destroy();
    signal.addEventListener("abort", abort, { once: true });
    socket.once(starttls ? "connect" : "secureConnect", () => resolve(socket));
    socket.once("error", () => reject(new MailFailure("CHANNEL_EMAIL_CONNECT_FAILED")));
    socket.once("close", () => signal.removeEventListener("abort", abort));
  });

export const upgradeMailTls: MailTlsUpgrader = (socket, target, signal) =>
  new Promise<Duplex>((resolve, reject) => {
    if (signal.aborted) return reject(new MailFailure("CHANNEL_EMAIL_STARTTLS_FAILED"));
    const secure = tlsConnect({ ...tlsOptions(target.host), socket: socket as never });
    const abort = () => secure.destroy();
    signal.addEventListener("abort", abort, { once: true });
    secure.once("secureConnect", () => resolve(secure));
    secure.once("error", () => reject(new MailFailure("CHANNEL_EMAIL_STARTTLS_FAILED")));
    secure.once("close", () => signal.removeEventListener("abort", abort));
  });

const MAX_RESPONSE_BYTES = 262_144;
const COMMAND_TIMEOUT_MS = 30_000;

/** Buffered, abortable reader over one socket (replaced once, by a STARTTLS upgrade). */
class Wire {
  private buffer = Buffer.alloc(0);
  private waiter: (() => void) | undefined;
  private failure: MailFailure | undefined;
  private socket: Duplex;
  private readonly onData = (chunk: Buffer) => {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    if (this.buffer.length > MAX_RESPONSE_BYTES)
      this.fail(new MailFailure("CHANNEL_EMAIL_RESPONSE_TOO_LARGE"));
    this.wake();
  };
  private readonly onError = () => this.fail(new MailFailure("CHANNEL_EMAIL_CONNECT_FAILED"));
  constructor(
    socket: Duplex,
    private readonly signal: AbortSignal,
  ) {
    this.socket = socket;
    this.attach(socket);
    signal.addEventListener("abort", () => this.fail(new MailFailure("CHANNEL_EMAIL_ABORTED")), {
      once: true,
    });
  }
  private attach(socket: Duplex) {
    socket.on("data", this.onData);
    socket.on("error", this.onError);
    socket.on("close", this.onError);
  }
  /**
   * Switch to the encrypted socket after the server agreed to STARTTLS. Bytes already buffered were
   * sent in the clear, possibly by someone in the path, so any leftover aborts the upgrade.
   */
  async upgrade(upgrader: MailTlsUpgrader, host: string): Promise<void> {
    if (this.failure) throw this.failure;
    if (this.buffer.length > 0) {
      this.fail(new MailFailure("CHANNEL_EMAIL_STARTTLS_FAILED"));
      throw this.failure!;
    }
    const old = this.socket;
    old.off("data", this.onData);
    old.off("error", this.onError);
    old.off("close", this.onError);
    try {
      this.socket = await upgrader(old, { host }, this.signal);
    } catch {
      old.destroy();
      this.fail(new MailFailure("CHANNEL_EMAIL_STARTTLS_FAILED"));
      throw this.failure!;
    }
    this.attach(this.socket);
  }
  private fail(error: MailFailure) {
    this.failure ??= error;
    this.socket.destroy();
    this.wake();
  }
  private wake() {
    const waiter = this.waiter;
    this.waiter = undefined;
    waiter?.();
  }
  write(data: string | Buffer) {
    if (this.failure) throw this.failure;
    this.socket.write(data);
  }
  /** Wait until `take` finds a complete unit in the buffer; it returns the bytes it consumed. */
  async read<T>(take: (buffer: Buffer) => { value: T; consumed: number } | undefined): Promise<T> {
    const deadline = AbortSignal.timeout(COMMAND_TIMEOUT_MS);
    for (;;) {
      const found = take(this.buffer);
      if (found) {
        this.buffer = this.buffer.subarray(found.consumed);
        return found.value;
      }
      if (this.failure) throw this.failure;
      if (deadline.aborted) {
        this.fail(new MailFailure("CHANNEL_EMAIL_TIMEOUT"));
        throw this.failure!;
      }
      await new Promise<void>((resolve) => {
        this.waiter = resolve;
        deadline.addEventListener("abort", () => resolve(), { once: true });
      });
    }
  }
  close() {
    this.socket.destroy();
  }
  get aborted() {
    return this.signal.aborted;
  }
}

function isControl(character: string): boolean {
  const code = character.charCodeAt(0);
  return code < 32 || code === 127;
}
function hasControl(value: string): boolean {
  return [...value].some(isControl);
}

/** Quote one IMAP string argument. A control character is refused, never escaped. */
function imapQuote(value: string): string {
  if (hasControl(value)) throw new MailFailure("CHANNEL_EMAIL_AUTH_FAILED");
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export interface ImapResponse {
  /** Everything before the tagged completion line, literals included. */
  raw: Buffer;
  status: "OK" | "NO" | "BAD";
}

export class ImapSession {
  private readonly wire: Wire;
  private counter = 0;
  private constructor(wire: Wire) {
    this.wire = wire;
  }
  static async open(
    socketFactory: MailSocketFactory,
    target: MailTarget,
    signal: AbortSignal,
    upgrader: MailTlsUpgrader = upgradeMailTls,
  ): Promise<ImapSession> {
    const wire = new Wire(await socketFactory(target, signal), signal);
    const session = new ImapSession(wire);
    const greeting = await wire.read((buffer) => {
      const end = buffer.indexOf("\r\n");
      return end < 0
        ? undefined
        : { value: buffer.subarray(0, end).toString("latin1"), consumed: end + 2 };
    });
    if (!/^\* (OK|PREAUTH)\b/u.test(greeting)) {
      wire.close();
      throw new MailFailure("CHANNEL_EMAIL_PROTOCOL_ERROR");
    }
    if (target.security === "starttls") {
      // No LOGIN, and no further command, until the channel is encrypted. A refusal is final.
      const answer = await session.command("STARTTLS");
      if (answer.status !== "OK") {
        wire.close();
        throw new MailFailure("CHANNEL_EMAIL_STARTTLS_FAILED");
      }
      await wire.upgrade(upgrader, target.host);
    }
    return session;
  }
  /** One tagged command. Literals (`{n}`) are skipped by size, so message text cannot end it early. */
  async command(command: string): Promise<ImapResponse> {
    const tag = `A${(this.counter += 1)}`;
    this.wire.write(`${tag} ${command}\r\n`);
    return this.wire.read((buffer) => {
      let offset = 0;
      for (;;) {
        const end = buffer.indexOf("\r\n", offset);
        if (end < 0) return undefined;
        const line = buffer.subarray(offset, end).toString("latin1");
        if (line.startsWith(`${tag} `)) {
          const status = /^\S+ (OK|NO|BAD)\b/u.exec(line)?.[1] as
            | ImapResponse["status"]
            | undefined;
          if (!status) throw new MailFailure("CHANNEL_EMAIL_PROTOCOL_ERROR");
          return { value: { raw: buffer.subarray(0, offset), status }, consumed: end + 2 };
        }
        const literal = /\{(\d{1,9})\}$/u.exec(line);
        offset = end + 2;
        if (literal) {
          offset += Number(literal[1]);
          if (offset > buffer.length) return undefined;
        }
      }
    });
  }
  async login(username: string, password: string): Promise<void> {
    const result = await this.command(`LOGIN ${imapQuote(username)} ${imapQuote(password)}`);
    if (result.status !== "OK") throw new MailFailure("CHANNEL_EMAIL_AUTH_FAILED");
  }
  async logout(): Promise<void> {
    try {
      await this.command("LOGOUT");
    } catch {
      // The connection is closed next either way.
    }
    this.wire.close();
  }
  close() {
    this.wire.close();
  }
}

/** The first literal of a FETCH response (the requested section), as bytes. */
export function firstLiteral(raw: Buffer): Buffer | undefined {
  const match = /\{(\d{1,9})\}\r\n/u.exec(raw.toString("latin1"));
  if (!match) return undefined;
  const start = match.index + match[0].length;
  return raw.subarray(start, start + Number(match[1]));
}

export function untaggedNumber(raw: Buffer, name: string): number | undefined {
  const value = new RegExp(`\\[${name} (\\d{1,12})\\]`, "u").exec(raw.toString("latin1"))?.[1];
  return value === undefined ? undefined : Number(value);
}

export function searchResult(raw: Buffer): number[] {
  const line = /^\* SEARCH((?: \d{1,12})*)\r?$/mu.exec(raw.toString("latin1"))?.[1] ?? "";
  return line.split(" ").filter(Boolean).map(Number);
}

// --- Headers and MIME ---------------------------------------------------------------------------

export type HeaderMap = Map<string, string[]>;

/** Header fields in order of appearance, unfolded; names are lower-cased. */
export function parseHeaders(block: string): HeaderMap {
  const headers: HeaderMap = new Map();
  const lines = block.replaceAll("\r\n", "\n").split("\n");
  let current: { name: string; value: string } | undefined;
  const flush = () => {
    if (!current) return;
    headers.set(current.name, [...(headers.get(current.name) ?? []), current.value.trim()]);
  };
  for (const line of lines) {
    if (line === "") break;
    if (/^[ \t]/u.test(line) && current) current.value += ` ${line.trim()}`;
    else {
      flush();
      const colon = line.indexOf(":");
      current =
        colon > 0
          ? { name: line.slice(0, colon).toLowerCase(), value: line.slice(colon + 1) }
          : undefined;
    }
  }
  flush();
  return headers;
}

/** The single address in a From header, lower-cased; more than one is refused. */
export function singleAddress(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const found = header.match(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,63}/gu) ?? [];
  const unique = new Set(found.map((value) => value.toLowerCase()));
  return unique.size === 1 ? [...unique][0] : undefined;
}

/**
 * Whether the receiving server vouches for the From domain. Only the first (topmost)
 * Authentication-Results header counts, because every relay prepends its own and text a sender wrote
 * sits below. DMARC pass, or a DKIM pass signed by the From domain or a parent of it.
 */
export function senderAuthenticated(headers: HeaderMap, address: string): boolean {
  const header = headers.get("authentication-results")?.[0]?.toLowerCase();
  if (!header) return false;
  const results = header.split(";").slice(1);
  if (results.some((part) => /^\s*dmarc=pass\b/u.test(part))) return true;
  const domain = address.slice(address.lastIndexOf("@") + 1);
  return results.some((part) => {
    if (!/^\s*dkim=pass\b/u.test(part)) return false;
    const signer = /header\.d=([a-z0-9.-]+)/u.exec(part)?.[1];
    return signer !== undefined && (domain === signer || domain.endsWith(`.${signer}`));
  });
}

/** Mail that is not a person writing: bulk, lists, auto-replies, and system senders. */
export function looksAutomated(headers: HeaderMap, address: string): boolean {
  const autoSubmitted = headers.get("auto-submitted")?.[0]?.toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (headers.has("list-id") || headers.has("list-unsubscribe")) return true;
  if (/^(bulk|list|junk)\b/u.test(headers.get("precedence")?.[0]?.toLowerCase() ?? "")) return true;
  return /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounce)/u.test(address);
}

function decodeBytes(bytes: Buffer, charset: string | undefined): string {
  try {
    return new TextDecoder(
      charset?.toLowerCase() === "us-ascii" ? "utf-8" : (charset ?? "utf-8"),
    ).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

function decodeTransfer(
  body: string,
  encoding: string | undefined,
  charset: string | undefined,
): string {
  const mode = encoding?.trim().toLowerCase();
  if (mode === "base64")
    return decodeBytes(Buffer.from(body.replaceAll(/\s+/gu, ""), "base64"), charset);
  if (mode === "quoted-printable") {
    const joined = body.replaceAll(/=\r?\n/gu, "");
    const bytes = Buffer.from(
      joined.replaceAll(/=([0-9A-Fa-f]{2})/gu, (_all, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      ),
      "latin1",
    );
    return decodeBytes(bytes, charset);
  }
  return decodeBytes(Buffer.from(body, "latin1"), charset);
}

function parameter(header: string | undefined, name: string): string | undefined {
  const match = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "iu").exec(header ?? "");
  return match?.[1] ?? match?.[2];
}

/** The plain-text body of a message, from its top-level headers and body text. Never HTML. */
export function plainTextBody(headers: HeaderMap, body: string, depth = 0): string | undefined {
  const type = headers.get("content-type")?.[0] ?? "text/plain";
  const lowered = type.toLowerCase();
  const encoding = headers.get("content-transfer-encoding")?.[0];
  if (lowered.startsWith("multipart/")) {
    const boundary = parameter(type, "boundary");
    if (!boundary || depth > 3) return undefined;
    for (const part of body.split(`--${boundary}`).slice(1)) {
      if (part.startsWith("--")) break;
      const split = part.replace(/^\r?\n/u, "").split(/\r?\n\r?\n/u);
      const partHeaders = parseHeaders(`${split[0] ?? ""}\n\n`);
      const found = plainTextBody(partHeaders, split.slice(1).join("\n\n"), depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!lowered.startsWith("text/plain")) return undefined;
  return decodeTransfer(body, encoding, parameter(type, "charset"));
}

/** The new text of a reply: quoted history, signature and the client's attribution line removed. */
export function newMessageText(value: string, limit = 40_000): string {
  const kept: string[] = [];
  for (const line of value.replaceAll("\r\n", "\n").split("\n")) {
    if (/^On .{5,200} wrote:\s*$/u.test(line) || /^-{2,}\s*Original Message\s*-{2,}$/iu.test(line))
      break;
    if (line === "-- " || line === "--") break;
    if (line.startsWith(">")) continue;
    kept.push(line);
  }
  return kept.join("\n").trim().slice(0, limit);
}

/** A header value that cannot start a second header. */
export function headerValue(value: string, limit = 200): string {
  return [...value]
    .map((character) => (isControl(character) ? " " : character))
    .join("")
    .trim()
    .slice(0, limit);
}

// --- SMTP ---------------------------------------------------------------------------------------

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  messageId: string;
  inReplyTo?: string;
  date: Date;
}

export function renderMessage(message: MailMessage): string {
  const body = Buffer.from(message.text, "utf8")
    .toString("base64")
    .replaceAll(/(.{76})/gu, "$1\r\n");
  const lines = [
    `From: <${message.from}>`,
    `To: <${message.to}>`,
    `Subject: ${/^[\x20-\x7e]*$/u.test(message.subject) ? message.subject : `=?UTF-8?B?${Buffer.from(message.subject).toString("base64")}?=`}`,
    `Date: ${message.date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: ${message.messageId}`,
    ...(message.inReplyTo
      ? [`In-Reply-To: ${message.inReplyTo}`, `References: ${message.inReplyTo}`]
      : []),
    "Auto-Submitted: auto-replied",
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ];
  return lines.join("\r\n");
}

/** One message over implicit TLS or STARTTLS with AUTH PLAIN. Addresses are validated by the caller. */
export async function sendMail(options: {
  socketFactory: MailSocketFactory;
  upgrader?: MailTlsUpgrader;
  security?: MailSecurity;
  host: string;
  port: number;
  username: string;
  password: string;
  message: MailMessage;
  signal: AbortSignal;
}): Promise<void> {
  const wire = new Wire(
    await options.socketFactory(
      { host: options.host, port: options.port, security: options.security ?? "tls" },
      options.signal,
    ),
    options.signal,
  );
  const reply = async (): Promise<{ code: number; text: string; lines: string[] }> =>
    wire.read((buffer) => {
      let offset = 0;
      const lines: string[] = [];
      for (;;) {
        const end = buffer.indexOf("\r\n", offset);
        if (end < 0) return undefined;
        const line = buffer.subarray(offset, end).toString("latin1");
        offset = end + 2;
        const parsed = /^(\d{3})([ -])/u.exec(line);
        if (!parsed) throw new MailFailure("CHANNEL_EMAIL_PROTOCOL_ERROR");
        lines.push(line.slice(4));
        if (parsed[2] === " ")
          return {
            value: { code: Number(parsed[1]), text: line.slice(4), lines },
            consumed: offset,
          };
      }
    });
  const expect = async (code: number, failure = "CHANNEL_EMAIL_SEND_FAILED") => {
    if ((await reply()).code !== code) throw new MailFailure(failure);
  };
  const say = (line: string) => wire.write(`${line}\r\n`);
  try {
    await expect(220);
    const domain = options.message.from.slice(options.message.from.lastIndexOf("@") + 1);
    say(`EHLO ${domain}`);
    const hello = await reply();
    if (hello.code !== 250) throw new MailFailure("CHANNEL_EMAIL_SEND_FAILED");
    if (options.security === "starttls") {
      // Credentials are sent only after an encrypted channel; no STARTTLS offer means no send.
      if (!hello.lines.some((line) => /^STARTTLS\b/iu.test(line)))
        throw new MailFailure("CHANNEL_EMAIL_STARTTLS_FAILED");
      say("STARTTLS");
      await expect(220, "CHANNEL_EMAIL_STARTTLS_FAILED");
      await wire.upgrade(options.upgrader ?? upgradeMailTls, options.host);
      say(`EHLO ${domain}`);
      await expect(250);
    }
    say(
      `AUTH PLAIN ${Buffer.from(`\u0000${options.username}\u0000${options.password}`).toString("base64")}`,
    );
    await expect(235, "CHANNEL_EMAIL_AUTH_FAILED");
    say(`MAIL FROM:<${options.message.from}>`);
    await expect(250);
    say(`RCPT TO:<${options.message.to}>`);
    await expect(250);
    say("DATA");
    await expect(354);
    const data = renderMessage(options.message).replaceAll(/^\./gmu, "..");
    wire.write(`${data}\r\n.\r\n`);
    await expect(250);
    say("QUIT");
  } finally {
    wire.close();
  }
}
