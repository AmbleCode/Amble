import { connect as tlsConnect } from "node:tls";
import type { Duplex } from "node:stream";
import {
  checkAccess,
  createLifecycle,
  defaultDelay,
  stripMarkdown,
  survivesStripMarkdown,
  type ExtraPlatformFactory,
} from "./extra-common.js";
import { createAddressBook } from "./address-book.js";

const MAX_LINE_BYTES = 8_192;
/** Keeps each PRIVMSG well under the 512 byte line limit once the server adds our prefix. */
const CHUNK_BYTES = 350;
const MAX_LINES = 20;
const FLOOD_GAP_MS = 400;
const NICK = /^[A-Za-z_][A-Za-z0-9_-]{0,29}$/u;
/** A channel name: `#` then printable characters, no space or comma (RFC 2812). */
const CHANNEL = {
  test: (value: string) =>
    /^#[^\s,]{1,63}$/u.test(value) &&
    ![...value].some((c) => c.charCodeAt(0) < 32 || c === "\u007f"),
};

export type IrcSocketFactory = (
  target: { host: string; port: number },
  signal: AbortSignal,
) => Promise<Duplex>;

export const connectIrcTls: IrcSocketFactory = (target, signal) =>
  new Promise<Duplex>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("CHANNEL_IRC_CONNECT_FAILED"));
    const socket = tlsConnect({
      host: target.host,
      port: target.port,
      servername: target.host,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    });
    const abort = () => socket.destroy();
    signal.addEventListener("abort", abort, { once: true });
    socket.once("secureConnect", () => resolve(socket));
    socket.once("error", () => reject(new Error("CHANNEL_IRC_CONNECT_FAILED")));
    socket.once("close", () => signal.removeEventListener("abort", abort));
  });

interface Line {
  tags: Map<string, string>;
  prefix: string;
  command: string;
  params: string[];
}

/** One IRC line (IRCv3 message tags, prefix, command, parameters, trailing). */
export function parseLine(raw: string): Line | undefined {
  let rest = raw;
  const tags = new Map<string, string>();
  if (rest.startsWith("@")) {
    const space = rest.indexOf(" ");
    if (space < 0) return undefined;
    for (const pair of rest.slice(1, space).split(";")) {
      const equals = pair.indexOf("=");
      tags.set(equals < 0 ? pair : pair.slice(0, equals), equals < 0 ? "" : pair.slice(equals + 1));
    }
    rest = rest.slice(space + 1).trimStart();
  }
  let prefix = "";
  if (rest.startsWith(":")) {
    const space = rest.indexOf(" ");
    if (space < 0) return undefined;
    prefix = rest.slice(1, space);
    rest = rest.slice(space + 1).trimStart();
  }
  const trailingAt = rest.indexOf(" :");
  const head = trailingAt < 0 ? rest : rest.slice(0, trailingAt);
  const params = head.split(" ").filter(Boolean);
  const command = params.shift()?.toUpperCase();
  if (!command) return undefined;
  if (trailingAt >= 0) params.push(rest.slice(trailingAt + 2));
  return { tags, prefix, command, params };
}

/** A value that can never end its line and start another command. */
const clean = (value: string) => [...value].map((c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");

/** Split text into PRIVMSG-sized pieces by UTF-8 bytes, one per source line at least. */
export function ircChunks(value: string, limit = CHUNK_BYTES): string[] {
  const out: string[] = [];
  for (const source of value.split("\n")) {
    let piece = "";
    for (const character of clean(source)) {
      if (Buffer.byteLength(piece + character) > limit) {
        out.push(piece);
        piece = "";
      }
      piece += character;
    }
    if (piece.trim()) out.push(piece.trimEnd());
  }
  return out;
}

/** One message is cut after {@link MAX_LINES}; an approval card adds its title and reply lines. */
export function ircShowsWhole(detail: string): boolean {
  return survivesStripMarkdown(detail) && ircChunks(detail).length <= MAX_LINES - 4;
}

/**
 * IRC over TLS (ADR-0218). Portions Copyright (c) 2025 Nous Research (MIT):
 * TLS connect, optional PASS, NICK and USER, NickServ identify, join the
 * channel, channel messages only when the bot is addressed, flood-paced PRIVMSG replies. The
 * The sender's nick is not trusted: a nick is
 * not an identity (anyone can take it). Amble requires the IRCv3 `account-tag` capability and
 * authorises the services account the network attaches to each message; a message without an account
 * is ignored, and a network that does not offer the capability is refused.
 */
export const createIrcTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "irc") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "irc" }> = rawCredentials;
  const connect = deps.irc?.connectTls ?? connectIrcTls;
  const wait = deps.sleep ?? defaultDelay;
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options, { shows: ircShowsWhole });
  const signal = life.signal;
  const startedAt = now();
  // Channel names compare without regard to case.
  const lowered = {
    ...config,
    allowedChannelIds: config.allowedChannelIds.map((id) => id.toLowerCase()),
  };
  const channels = config.allowedChannelIds.filter((id) => CHANNEL.test(id));
  // The nick each admitted services account last wrote from, so the person who asked for a restart
  // can be told it finished (ADR-0240). A nick is only an address: it is checked by WHOIS first.
  const nicks = createAddressBook(options.directory, "irc-nicks.json");
  const whoisWaiters = new Map<string, (account: string | undefined) => void>();
  let counter = 0;
  let loop: Promise<void> | undefined;
  let running = false;
  let current: { write(line: string): void; destroy(): void; nick: string } | undefined;

  async function say(target: string, value: string, replySignal: AbortSignal, prefix = "") {
    const live = current;
    if (!live || life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
    const lines = ircChunks(stripMarkdown(value));
    if (lines.length > MAX_LINES)
      lines.splice(MAX_LINES, lines.length, "(answer cut: open Amble for the rest)");
    for (const [index, line] of lines.entries()) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      live.write(`PRIVMSG ${target} :${index === 0 ? prefix : ""}${line}`);
      if (index < lines.length - 1) await wait(replySignal, FLOOD_GAP_MS);
    }
  }

  /** The line's sender, target and services account, or undefined when it is not from a verified person. */
  function verifiedSender(line: Line, ownNick: string) {
    const [target, body] = line.params;
    const sender = line.prefix.split("!")[0] ?? "";
    if (!target || body === undefined || !NICK.test(sender)) return undefined;
    if (sender.toLowerCase() === ownNick.toLowerCase()) return undefined;
    // Never act on CTCP (including /me) or on a notice.
    if (body.startsWith("\u0001")) return undefined;
    const account = (line.tags.get("account") ?? "").toLowerCase();
    const direct = target.toLowerCase() === ownNick.toLowerCase();
    // The services account is the identity; a nick alone proves nothing and is not looked at.
    if (
      !account ||
      !/^[A-Za-z0-9_.\-[\]{}|^`]{1,64}$/u.test(account) ||
      (!direct && !CHANNEL.test(target))
    ) {
      if (direct) options.onDiagnostic?.("CHANNEL_IRC_SENDER_UNVERIFIED");
      return undefined;
    }
    return { target, body, sender, account, direct };
  }

  /** The text of a channel line addressed to the bot ("nick: ..." or "nick, ..."), else undefined. */
  function addressedText(text: string, ownNick: string): string | undefined {
    const addressed = new RegExp(`^${ownNick.replaceAll(/[^A-Za-z0-9_-]/gu, "")}[:,]\\s+`, "iu");
    return addressed.test(text) ? text.replace(addressed, "") : undefined;
  }

  function handleMessage(line: Line, ownNick: string) {
    const verified = verifiedSender(line, ownNick);
    if (!verified) return;
    const { target, body, sender, account, direct } = verified;
    const kind = direct ? "dm" : "group";
    const channelId = direct ? account : target.toLowerCase();
    const verdict = checkAccess(
      direct ? { ...lowered, allowedChannelIds: [channelId] } : lowered,
      account,
      channelId,
      kind,
    );
    const replyTo = direct ? sender : target;
    if (direct && verdict === "admit")
      void nicks
        .set(account, sender)
        .catch(() => options.onDiagnostic?.("CHANNEL_IRC_NICK_NOT_SAVED"));
    if (verdict === "pair") {
      life.pair({ userId: account, channelId }, (reply) => say(replyTo, reply, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId: account, channelId }, kind);
      return;
    }
    // In a channel only a line addressed to the bot is for the agent.
    const text = direct ? body.trim() : addressedText(body.trim(), ownNick);
    if (!text) return;
    counter += 1;
    life.setState("online");
    life.deliver({
      message: {
        eventId: line.tags.get("msgid") ?? `irc:${startedAt}:${counter}`,
        platform: "irc",
        workspaceId: credentials.server,
        channelId,
        threadId: `irc:${channelId}`,
        userId: account,
        text,
        occurredAt: new Date(now()).toISOString(),
        chatKind: kind,
      },
      reply: (reply, replySignal) => say(replyTo, reply, replySignal, direct ? "" : `${sender}: `),
    });
  }

  /** The services account logged in as `nick` right now, or undefined (answered within 5 s). */
  function whoisAccount(nick: string): Promise<string | undefined> {
    const key = nick.toLowerCase();
    let settle!: (account: string | undefined) => void;
    const answer = new Promise<string | undefined>((resolve) => {
      settle = resolve;
    });
    const finish = (account: string | undefined) => {
      clearTimeout(timer);
      whoisWaiters.delete(key);
      settle(account?.toLowerCase());
    };
    const timer = setTimeout(() => finish(undefined), 5_000);
    whoisWaiters.set(key, finish);
    current?.write(`WHOIS ${nick}`);
    return answer;
  }

  /** A person's nick, taken from the address book and confirmed to still be their account. */
  async function verifiedNick(account: string): Promise<string> {
    const nick = await nicks.get(account);
    if (!nick || !NICK.test(nick) || !current) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
    if ((await whoisAccount(nick)) !== account) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
    return nick;
  }

  /** One connection: registration, capability check, joins, then lines until it closes. */
  async function session(): Promise<"auth" | "capability" | "closed"> {
    const socket = await connect({ host: credentials.server, port: credentials.port }, signal);
    return new Promise((resolve) => {
      let nick = credentials.nickname;
      let attempts = 0;
      let buffer = "";
      let registered = false;
      let accountTag = false;
      let done = false;
      const write = (line: string) => {
        if (!done) socket.write(`${clean(line)}\r\n`);
      };
      const finish = (result: "auth" | "capability" | "closed") => {
        if (done) return;
        done = true;
        current = undefined;
        signal.removeEventListener("abort", abort);
        socket.destroy();
        resolve(result);
      };
      const abort = () => finish("closed");
      signal.addEventListener("abort", abort, { once: true });
      current = { write, destroy: () => socket.destroy(), nick };
      if (credentials.serverPassword) write(`PASS ${credentials.serverPassword}`);
      write("CAP LS 302");
      write(`NICK ${nick}`);
      write(`USER ${credentials.nickname} 0 * :Amble`);
      socket.on("error", () => finish("closed"));
      socket.on("close", () => finish("closed"));
      const onCap = (line: Line) => {
        const sub = (line.params[1] ?? "").toUpperCase();
        const list = (line.params.at(-1) ?? "").split(" ");
        if (sub === "LS") {
          // A multi-line list ends with a line that has no `*` continuation marker.
          if (line.params[2] === "*") return;
          if (list.some((entry) => entry.split("=")[0] === "account-tag"))
            write("CAP REQ :account-tag");
          else {
            write("CAP END");
            finish("capability");
          }
        } else if (sub === "ACK" && list.includes("account-tag")) {
          accountTag = true;
          write("CAP END");
        } else if (sub === "NAK") {
          write("CAP END");
          finish("capability");
        }
      };
      /** A nick collision: retry with underscores; true when it gave up (after three, or once registered). */
      const onNickTaken = () => {
        attempts += 1;
        if (attempts > 3 || registered) {
          finish("closed");
          return true;
        }
        nick = `${credentials.nickname}${"_".repeat(attempts)}`;
        if (current) current.nick = nick;
        write(`NICK ${nick}`);
        return false;
      };
      const onWelcome = (line: Line) => {
        if (!accountTag) {
          finish("capability");
          return;
        }
        registered = true;
        nick = line.params[0] ?? nick;
        if (current) current.nick = nick;
        if (credentials.nickservPassword)
          write(`PRIVMSG NickServ :IDENTIFY ${credentials.nickservPassword}`);
        if (channels.length) write(`JOIN ${channels.join(",")}`);
        life.setState("online");
      };
      /** Handles one parsed line; true stops processing the rest of the buffered data. */
      const onLine = (line: Line): boolean => {
        switch (line.command) {
          case "PING":
            write(`PONG :${line.params[0] ?? ""}`);
            break;
          case "CAP":
            onCap(line);
            break;
          case "433":
            return onNickTaken();
          case "464":
            finish("auth");
            break;
          case "001":
            onWelcome(line);
            break;
          case "PRIVMSG":
            if (registered) handleMessage(line, nick);
            break;
          // RPL_WHOISACCOUNT then RPL_ENDOFWHOIS: who the services say this nick is.
          case "330":
            whoisWaiters.get((line.params[1] ?? "").toLowerCase())?.(line.params[2]);
            break;
          case "318":
            whoisWaiters.get((line.params[1] ?? "").toLowerCase())?.(undefined);
            break;
          default:
        }
        return false;
      };
      socket.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        if (buffer.length > MAX_LINE_BYTES * 8) return finish("closed");
        for (;;) {
          const end = buffer.indexOf("\n");
          if (end < 0) break;
          const raw = buffer.slice(0, end).replace(/\r$/u, "");
          buffer = buffer.slice(end + 1);
          if (raw.length > MAX_LINE_BYTES) continue;
          const line = parseLine(raw);
          if (line && onLine(line)) return;
        }
      });
    });
  }

  async function run() {
    let backoff = 2_000;
    while (!life.closed) {
      const started = now();
      try {
        const result = await session();
        if (life.closed) return;
        if (result === "auth") {
          life.setState("failed", "CHANNEL_IRC_AUTH_FAILED");
          return;
        }
        if (result === "capability") {
          // Without account-tag a sender cannot be told from someone using their nick: stop.
          life.setState("failed", "CHANNEL_IRC_ACCOUNT_TAG_UNAVAILABLE");
          return;
        }
        if (now() - started > 30_000) backoff = 2_000;
        life.setState("failed", "CHANNEL_IRC_CONNECTION_LOST");
      } catch {
        if (life.closed) return;
        life.setState("failed", "CHANNEL_IRC_CONNECT_FAILED");
      }
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      // A channel is told directly. A person (their services account) is told at the nick they last
      // wrote from, but only when WHOIS still says that nick is logged in as that account.
      if (CHANNEL.test(target.channelId)) {
        if (!lowered.allowedChannelIds.includes(target.channelId.toLowerCase()))
          throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
        await say(target.channelId, message, notifySignal);
        return;
      }
      const account = target.channelId.toLowerCase();
      if (!lowered.allowedUserIds.some((id) => id.toLowerCase() === account))
        throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
      await say(await verifiedNick(account), message, notifySignal);
    },
    async start() {
      if (running || life.closed) return;
      running = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_IRC_CONNECT_FAILED"));
    },
    async stop() {
      await life.close();
      current?.destroy();
      await loop;
    },
  };
};
