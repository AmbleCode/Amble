import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { duplexPair, type Duplex } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createIrcTransport, ircChunks, parseLine } from "./irc.js";
import { collector, connection, until } from "./extra-test-support.js";

const credentials = {
  platform: "irc" as const,
  server: "irc.example.org",
  port: 6697,
  nickname: "amble",
  serverPassword: "irc_server_pw",
  nickservPassword: "irc_nickserv_pw",
};
const dir = mkdtempSync(path.join(os.tmpdir(), "amble-chat-"));
const pause = (signal: AbortSignal, ms: number) =>
  delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined);

/** A scripted IRC server behind an in-memory socket. */
function ircServer(options: { accountTag?: boolean; badPassword?: boolean } = {}) {
  const received: string[] = [];
  let server: Duplex | undefined;
  let connections = 0;
  const accountTag = options.accountTag ?? true;
  const factory = async () => {
    connections += 1;
    const [client, side] = duplexPair();
    server = side;
    let pending = "";
    side.on("data", (chunk: Buffer) => {
      pending += chunk.toString("utf8");
      for (;;) {
        const end = pending.indexOf("\r\n");
        if (end < 0) return;
        const line = pending.slice(0, end);
        pending = pending.slice(end + 2);
        received.push(line);
        if (line.startsWith("PASS") && options.badPassword)
          side.write(":srv 464 * :Password incorrect\r\n");
        else if (line === "CAP LS 302")
          side.write(`:srv CAP * LS :${accountTag ? "account-tag " : ""}sasl\r\n`);
        else if (line === "CAP REQ :account-tag") side.write(":srv CAP * ACK :account-tag\r\n");
        else if (line === "CAP END") side.write(":srv 001 amble :Welcome\r\n");
      }
    });
    return client;
  };
  return {
    factory,
    received,
    get connections() {
      return connections;
    },
    say: (line: string) => server!.write(`${line}\r\n`),
  };
}

async function start(srv: ReturnType<typeof ircServer>, patch = {}) {
  const sink = collector();
  const diagnostics: string[] = [];
  const transport = createIrcTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["Alice"],
        allowedChannelIds: ["#Ops"],
        ...patch,
      }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
    },
    { irc: { connectTls: srv.factory }, sleep: pause, now: () => 1_700_000_000_000 },
  );
  await transport.start();
  return { transport, sink, diagnostics };
}

it("parses tags, prefix and trailing text", () => {
  expect(parseLine("@account=alice;msgid=1 :nick!u@h PRIVMSG #c :hello there")).toMatchObject({
    prefix: "nick!u@h",
    command: "PRIVMSG",
    params: ["#c", "hello there"],
  });
  expect([...parseLine("@account=alice :n!u@h PRIVMSG x :y")!.tags]).toEqual([
    ["account", "alice"],
  ]);
  expect(ircChunks("a\nb")).toEqual(["a", "b"]);
  expect(ircChunks("x".repeat(800)).every((piece) => Buffer.byteLength(piece) <= 350)).toBe(true);
});

it("registers over TLS, requires account-tag, identifies, joins and trusts only the services account", async () => {
  const srv = ircServer();
  const h = await start(srv);
  await until(() => h.transport.status().state === "online");
  expect(srv.received).toEqual(
    expect.arrayContaining([
      "PASS irc_server_pw",
      "CAP LS 302",
      "CAP REQ :account-tag",
      "NICK amble",
      "PRIVMSG NickServ :IDENTIFY irc_nickserv_pw",
      "JOIN #Ops",
    ]),
  );
  // Someone using the nick "alice" without being logged in as her account is nobody.
  srv.say(":alice!u@h PRIVMSG amble :let me in");
  srv.say("@account=mallory :alice!u@h PRIVMSG amble :spoof");
  srv.say("@account=Alice :alice!u@h PRIVMSG amble :\u0001ACTION waves\u0001");
  srv.say("@account=Alice :al!u@h PRIVMSG amble :hello agent");
  await until(() => h.sink.deliveries.length === 1);
  expect(h.diagnostics).toContain("CHANNEL_IRC_SENDER_UNVERIFIED");
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    platform: "irc",
    userId: "alice",
    channelId: "alice",
    text: "hello agent",
    chatKind: "dm",
  });
  await h.sink.deliveries[0]!.reply("**done**\nsecond line", new AbortController().signal);
  expect(srv.received).toEqual(
    expect.arrayContaining(["PRIVMSG al :done", "PRIVMSG al :second line"]),
  );
  // PING is answered.
  srv.say("PING :tick");
  await until(() => srv.received.includes("PONG :tick"));
  expect(JSON.stringify(h.transport.status())).not.toContain("irc_");
  await h.transport.stop();
  expect(h.transport.status().state).toBe("disabled");
});

it("answers a listed account in a listed channel only when addressed, and never injects lines", async () => {
  const srv = ircServer();
  const h = await start(srv);
  await until(() => h.transport.status().state === "online");
  srv.say("@account=alice :al!u@h PRIVMSG #ops :not for the bot");
  srv.say("@account=alice :al!u@h PRIVMSG #other :amble: wrong channel");
  srv.say("@account=mallory :m!u@h PRIVMSG #ops :amble: who am i");
  srv.say("@account=alice :al!u@h PRIVMSG #ops :amble: what next");
  await until(() => h.sink.deliveries.length === 1);
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    channelId: "#ops",
    text: "what next",
    chatKind: "group",
  });
  await h.sink.deliveries[0]!.reply("ok\r\nQUIT :bye", new AbortController().signal);
  await until(() => srv.received.includes("PRIVMSG #ops :al: ok"));
  expect(srv.received.some((line) => line.startsWith("QUIT"))).toBe(false);
  expect(srv.received).toContain("PRIVMSG #ops :QUIT :bye");
  await h.transport.stop();
});

it("refuses a network without account-tag, with a fixed code and no further login", async () => {
  const srv = ircServer({ accountTag: false });
  const h = await start(srv);
  await until(() => h.transport.status().state === "failed");
  expect(h.transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_IRC_ACCOUNT_TAG_UNAVAILABLE",
  });
  expect(srv.received.some((line) => line.includes("IDENTIFY") || line.startsWith("JOIN"))).toBe(
    false,
  );
  await h.transport.stop();
});

it("stops with a fixed code when the server password is refused", async () => {
  const srv = ircServer({ badPassword: true });
  const h = await start(srv);
  await until(() => h.transport.status().state === "failed");
  expect(h.transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_IRC_AUTH_FAILED",
  });
  expect(srv.connections).toBe(1);
  await h.transport.stop();
});

it("pairs an unknown verified account by direct message and reads nothing of the text", async () => {
  const srv = ircServer();
  const sink = collector();
  const transport = createIrcTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: [],
        allowedChannelIds: [],
        dmPolicy: "pairing",
      }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      pairing: { request: async () => "Pairing code: ABCD1234" },
    },
    { irc: { connectTls: srv.factory }, sleep: pause },
  );
  await transport.start();
  await until(() => transport.status().state === "online");
  srv.say("@account=newcomer :nc!u@h PRIVMSG amble :PRIVATE");
  await until(() => srv.received.includes("PRIVMSG nc :Pairing code: ABCD1234"));
  expect(srv.received.join("\n")).not.toContain("PRIVATE");
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
});

it("tells the person who asked for a restart, only at a nick WHOIS still ties to their account", async () => {
  const srv = ircServer();
  const h = await start(srv);
  await until(() => h.transport.status().state === "online");
  srv.say("@account=Alice :al!u@h PRIVMSG amble :hello agent");
  await until(() => h.sink.deliveries.length === 1);
  // The services answer WHOIS al with the account the person wrote from.
  const answer = (account: string) => {
    const timer = setInterval(() => {
      if (srv.received.includes("WHOIS al")) {
        clearInterval(timer);
        srv.say(`:srv 330 amble al ${account} :is logged in as`);
        srv.say(":srv 318 amble al :End of /WHOIS list.");
      }
    }, 5);
  };
  answer("alice");
  await h.transport.notify!(
    { channelId: "alice" },
    "Amble restarted and is back online.",
    new AbortController().signal,
  );
  expect(srv.received).toContain("PRIVMSG al :Amble restarted and is back online.");
  // The nick was since taken by someone logged in as another account: nothing is sent.
  srv.received.length = 0;
  answer("mallory");
  await expect(
    h.transport.notify!({ channelId: "alice" }, "hi", new AbortController().signal),
  ).rejects.toThrow("CHANNEL_NOTIFY_UNSUPPORTED");
  expect(srv.received.some((line) => line.startsWith("PRIVMSG al"))).toBe(false);
  // A person who never wrote, or is not approved, has no address.
  await expect(
    h.transport.notify!({ channelId: "carol" }, "hi", new AbortController().signal),
  ).rejects.toThrow("CHANNEL_NOTIFY_UNSUPPORTED");
  await h.transport.stop();
});
