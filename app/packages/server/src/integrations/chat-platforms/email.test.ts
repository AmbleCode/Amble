import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { duplexPair, type Duplex } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, expect, it } from "vitest";
import { createEmailTransport } from "./email.js";
import { newMessageText, parseHeaders, plainTextBody, senderAuthenticated } from "./email-wire.js";
import { collector, connection, until } from "./extra-test-support.js";

const credentials = {
  platform: "email" as const,
  address: "agent@example.org",
  username: "agent@example.org",
  password: "s3cret-app-password",
  imapHost: "imap.example.org",
  imapPort: 993,
  smtpHost: "smtp.example.org",
  smtpPort: 465,
};

interface FakeMessage {
  headers: string;
  body: string;
}

/** A scripted IMAP and SMTP server behind in-memory sockets: no network, no real mailbox. */
function mailServers(
  initial: Map<number, FakeMessage>,
  options: {
    refuseLogin?: boolean;
    starttls?: boolean;
    offerStarttls?: boolean;
    refuseStarttls?: boolean;
  } = {},
) {
  const mailbox = new Map(initial);
  const log: string[] = [];
  /** STARTTLS mode: what the server saw before the channel was upgraded, per host. */
  const plain: string[] = [];
  const upgraded = new Set<string>();
  const upgrade = async (socket: Duplex, target: { host: string }) => {
    upgraded.add(target.host);
    return socket;
  };
  const sent: { from: string; to: string[]; data: string }[] = [];
  let nextUid = Math.max(0, ...initial.keys()) + 1;
  const factory = async (target: { host: string; port: number }) => {
    const [client, server] = duplexPair();
    let pending = "";
    let mode: "command" | "data" = "command";
    let envelope = { from: "", to: [] as string[] };
    const imap = target.host === credentials.imapHost;
    upgraded.delete(target.host);
    const encrypted = () => !options.starttls || upgraded.has(target.host);
    const write = (text: string) => server.write(text);
    server.on("data", (chunk: Buffer) => {
      pending += chunk.toString("latin1");
      for (;;) {
        if (mode === "data") {
          const end = pending.indexOf("\r\n.\r\n");
          if (end < 0) return;
          sent.push({ ...envelope, data: pending.slice(0, end) });
          pending = pending.slice(end + 5);
          mode = "command";
          write("250 queued\r\n");
          continue;
        }
        const end = pending.indexOf("\r\n");
        if (end < 0) return;
        const line = pending.slice(0, end);
        pending = pending.slice(end + 2);
        log.push(line);
        if (!encrypted()) plain.push(line);
        if (imap) answerImap(line);
        else answerSmtp(line);
      }
    });
    const literal = (uid: number, section: string, value: string) =>
      `* ${uid} FETCH (UID ${uid} ${section} {${Buffer.byteLength(value, "latin1")}}\r\n${value})\r\n`;
    function answerImap(line: string) {
      const [tag = "", ...rest] = line.split(" ");
      const command = rest.join(" ");
      if (command === "STARTTLS")
        write(options.refuseStarttls ? `${tag} NO no\r\n` : `${tag} OK begin TLS\r\n`);
      else if (command.startsWith("LOGIN"))
        write(
          options.refuseLogin
            ? `${tag} NO [AUTHENTICATIONFAILED] rejected\r\n`
            : `${tag} OK logged in\r\n`,
        );
      else if (command.startsWith("EXAMINE"))
        write(`* OK [UIDVALIDITY 7]\r\n* OK [UIDNEXT ${nextUid}]\r\n${tag} OK read-only\r\n`);
      else if (command.startsWith("UID SEARCH")) {
        const uids = [...mailbox.keys()].sort((a, b) => a - b);
        write(`* SEARCH ${uids.join(" ")}\r\n${tag} OK done\r\n`);
      } else if (/^UID FETCH \d+ \(BODY\.PEEK\[HEADER/u.test(command)) {
        const uid = Number(/UID FETCH (\d+)/u.exec(command)![1]);
        write(
          `${literal(uid, "BODY[HEADER.FIELDS]", `${mailbox.get(uid)!.headers}\r\n\r\n`)}${tag} OK done\r\n`,
        );
      } else if (/^UID FETCH \d+ \(BODY\.PEEK\[TEXT\]/u.test(command)) {
        const uid = Number(/UID FETCH (\d+)/u.exec(command)![1]);
        write(`${literal(uid, "BODY[TEXT]", mailbox.get(uid)!.body)}${tag} OK done\r\n`);
      } else if (command === "LOGOUT") write(`* BYE\r\n${tag} OK bye\r\n`);
      else write(`${tag} BAD unknown\r\n`);
    }
    function answerSmtp(line: string) {
      if (line.startsWith("EHLO"))
        write(
          options.starttls && options.offerStarttls !== false && !encrypted()
            ? "250-hello\r\n250 STARTTLS\r\n"
            : "250 hello\r\n",
        );
      else if (line === "STARTTLS") write("220 go ahead\r\n");
      else if (line.startsWith("AUTH PLAIN")) write("235 ok\r\n");
      else if (line.startsWith("MAIL FROM:")) {
        envelope = { from: /<(.*)>/u.exec(line)![1]!, to: [] };
        write("250 ok\r\n");
      } else if (line.startsWith("RCPT TO:")) {
        envelope.to.push(/<(.*)>/u.exec(line)![1]!);
        write("250 ok\r\n");
      } else if (line === "DATA") {
        mode = "data";
        write("354 go\r\n");
      } else if (line === "QUIT") write("221 bye\r\n");
      else write("500 what\r\n");
    }
    write(imap ? "* OK ready\r\n" : "220 smtp ready\r\n");
    return client;
  };
  return {
    factory,
    upgrade,
    log,
    plain,
    sent,
    add(message: FakeMessage) {
      mailbox.set(nextUid, message);
      return nextUid++;
    },
  };
}

const header = (from: string, extra: string[] = [], auth = "mx.example.org; dmarc=pass") =>
  [
    `From: Person <${from}>`,
    `Authentication-Results: ${auth}`,
    "Subject: Please help",
    "Message-ID: <abc@example.org>",
    ...extra,
  ].join("\r\n");

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

async function start(servers: ReturnType<typeof mailServers>, patch = {}) {
  const sink = collector();
  const diagnostics: string[] = [];
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-email-"));
  directories.push(directory);
  const abort = new AbortController();
  const asked: string[] = [];
  const transport = createEmailTransport(
    {
      connection: connection({ credentials, allowedUserIds: ["alice@example.org"], ...patch }),
      directory,
      signal: abort.signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
      pairing: {
        request: async (sender) => {
          asked.push(sender.userId);
          return "Pairing code: ABCD1234";
        },
      },
    },
    {
      email: { connectTls: servers.factory, upgradeTls: servers.upgrade, pollMs: 5 },
      sleep: (signal, ms) => delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined),
      randomId: () => "id1",
    },
  );
  await transport.start();
  return { transport, sink, diagnostics, asked };
}

it("delivers only authenticated, allow-listed, human mail and replies to the verified sender", async () => {
  const servers = mailServers(
    new Map([[1, { headers: header("alice@example.org"), body: "OLD MAIL" }]]),
  );
  const h = await start(servers);
  await until(() => servers.log.some((line) => line.includes("EXAMINE")));
  // The mail already in the inbox at the first start is never replayed.
  expect(servers.log.join("\n")).not.toContain("UID FETCH 1");
  servers.add({
    headers: header("alice@example.org", ["Reply-To: attacker@evil.example"]),
    body: "Hello agent\r\n> quoted\r\n",
  });
  servers.add({
    headers: header("alice@example.org", [], "mx.example.org; dmarc=fail"),
    body: "FORGED",
  });
  servers.add({
    headers:
      header("alice@example.org", [], "mx.example.org; dmarc=fail") +
      "\r\nAuthentication-Results: evil; dmarc=pass",
    body: "FORGED-LOWER-HEADER",
  });
  servers.add({ headers: header("mallory@example.org"), body: "NOT-LISTED" });
  servers.add({
    headers: header("alice@example.org", ["Auto-Submitted: auto-replied"]),
    body: "AUTO",
  });
  await until(() => h.sink.deliveries.length > 0);
  await until(() => h.diagnostics.includes("CHANNEL_EMAIL_AUTOMATED_IGNORED"));
  expect(h.sink.deliveries).toHaveLength(1);
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    platform: "email",
    userId: "alice@example.org",
    channelId: "alice@example.org",
    text: "Hello agent",
  });
  // Authentication and access were decided from headers: no other body was ever requested.
  const fetched = servers.log.filter((line) => line.includes("BODY.PEEK[TEXT]"));
  expect(fetched).toHaveLength(1);
  expect(h.diagnostics).toContain("CHANNEL_EMAIL_SENDER_UNVERIFIED");
  await h.sink.deliveries[0]!.reply("Done @here", new AbortController().signal);
  expect(servers.sent).toHaveLength(1);
  expect(servers.sent[0]).toMatchObject({ from: "agent@example.org", to: ["alice@example.org"] });
  expect(servers.sent[0]!.data).toContain("In-Reply-To: <abc@example.org>");
  expect(servers.sent[0]!.data).toContain("Subject: Re: Please help");
  expect(servers.sent[0]!.data).not.toContain("attacker@evil.example");
  expect(JSON.stringify(h.transport.status())).not.toContain(credentials.password);
  await h.transport.stop();
  expect(h.transport.status().state).toBe("disabled");
});

it("answers an authenticated stranger with a pairing code and reads nothing of their message", async () => {
  const servers = mailServers(new Map());
  const h = await start(servers, { dmPolicy: "pairing" });
  await until(() => servers.log.some((line) => line.includes("EXAMINE")));
  servers.add({ headers: header("newcomer@example.org"), body: "PRIVATE-TEXT" });
  servers.add({
    headers: header("spoofer@example.org", [], "mx.example.org; spf=pass"),
    body: "SPOOF",
  });
  await until(() => servers.sent.length > 0);
  expect(h.asked).toEqual(["newcomer@example.org"]);
  expect(servers.sent[0]!.to).toEqual(["newcomer@example.org"]);
  expect(
    Buffer.from(
      servers.sent[0]!.data.split("\r\n\r\n")[1]!.replaceAll("\r\n", ""),
      "base64",
    ).toString(),
  ).toBe("Pairing code: ABCD1234");
  expect(servers.log.join("\n")).not.toContain("BODY.PEEK[TEXT]");
  expect(h.sink.deliveries).toHaveLength(0);
  await h.transport.stop();
});

it("stops with a fixed code when the login is refused, without the password", async () => {
  const servers = mailServers(new Map(), { refuseLogin: true });
  const h = await start(servers);
  await until(() => h.transport.status().state === "failed");
  expect(h.transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_EMAIL_AUTH_FAILED",
  });
  expect(JSON.stringify([h.transport.status(), h.diagnostics, servers.sent])).not.toContain(
    credentials.password,
  );
  await h.transport.stop();
});

it("authenticates the sender from the topmost Authentication-Results only", () => {
  const ok = parseHeaders("Authentication-Results: mx; dkim=pass header.d=example.org\n\n");
  expect(senderAuthenticated(ok, "alice@mail.example.org")).toBe(true);
  expect(senderAuthenticated(ok, "alice@other.example")).toBe(false);
  expect(senderAuthenticated(parseHeaders("Subject: x\n\n"), "alice@example.org")).toBe(false);
  const lower = parseHeaders(
    "Authentication-Results: mx; dmarc=fail\nAuthentication-Results: x; dmarc=pass\n\n",
  );
  expect(senderAuthenticated(lower, "alice@example.org")).toBe(false);
});

it("takes the plain part of multipart mail and strips quoted history", () => {
  const headers = parseHeaders('Content-Type: multipart/alternative; boundary="b1"\n\n');
  const body = [
    "--b1",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<b>html</b>",
    "--b1",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "Caf=C3=A9 time",
    "",
    "On Mon, Jan 1, 2026 at 9:00 AM Agent <agent@example.org> wrote:",
    "> earlier",
    "--b1--",
  ].join("\r\n");
  expect(newMessageText(plainTextBody(headers, body) ?? "")).toBe("Café time");
});

const secure = {
  ...credentials,
  imapPort: 143,
  smtpPort: 587,
  imapSecurity: "starttls" as const,
  smtpSecurity: "starttls" as const,
};
const credentialsOf = (value: typeof secure) => value as unknown as typeof credentials;

it("upgrades IMAP and SMTP with STARTTLS before any login, then reads and answers", async () => {
  const servers = mailServers(new Map(), { starttls: true });
  const h = await start(servers, { credentials: credentialsOf(secure) });
  await until(() => servers.log.some((line) => line.includes("EXAMINE")));
  servers.add({ headers: header("alice@example.org"), body: "Hello over 143" });
  await until(() => h.sink.deliveries.length > 0);
  await h.sink.deliveries[0]!.reply("ok", new AbortController().signal);
  expect(servers.sent).toHaveLength(1);
  // Before the upgrade the servers saw only the greeting commands: never a login or a message.
  expect(servers.plain.join("\n")).not.toMatch(/LOGIN|AUTH|MAIL FROM|RCPT|DATA|s3cret/u);
  expect(servers.plain.some((line) => line.endsWith("STARTTLS"))).toBe(true);
  await h.transport.stop();
});

it("never logs in when IMAP refuses STARTTLS, and reports a fixed code", async () => {
  const servers = mailServers(new Map(), { starttls: true, refuseStarttls: true });
  const h = await start(servers, { credentials: credentialsOf(secure) });
  await until(() => h.transport.status().state === "failed");
  expect(h.transport.status().diagnosticCode).toBe("CHANNEL_EMAIL_STARTTLS_FAILED");
  expect(servers.log.join("\n")).not.toMatch(/LOGIN|s3cret/u);
  await h.transport.stop();
});

it("does not send a reply or credentials when SMTP offers no STARTTLS", async () => {
  const servers = mailServers(new Map(), { starttls: true, offerStarttls: false });
  const h = await start(servers, { credentials: credentialsOf(secure) });
  await until(() => servers.log.some((line) => line.includes("EXAMINE")));
  servers.add({ headers: header("alice@example.org"), body: "Hi" });
  await until(() => h.sink.deliveries.length > 0);
  await expect(
    h.sink.deliveries[0]!.reply("ok", new AbortController().signal),
  ).rejects.toMatchObject({ code: "CHANNEL_EMAIL_STARTTLS_FAILED" });
  expect(servers.log.filter((line) => /^(AUTH |MAIL FROM)/u.test(line))).toEqual([]);
  expect(servers.sent).toHaveLength(0);
  await h.transport.stop();
});
