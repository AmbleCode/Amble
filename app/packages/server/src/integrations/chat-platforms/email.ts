import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonicalSenderId } from "../../features/chat-agents/channel-agent/index.js";
import {
  PlatformFailure,
  checkAccess,
  createLifecycle,
  defaultDelay,
  splitPlain,
  type ExtraPlatformFactory,
} from "./extra-common.js";
import {
  ImapSession,
  MailFailure,
  connectMailTls,
  upgradeMailTls,
  firstLiteral,
  headerValue,
  looksAutomated,
  newMessageText,
  parseHeaders,
  plainTextBody,
  searchResult,
  senderAuthenticated,
  sendMail,
  singleAddress,
  untaggedNumber,
  type HeaderMap,
} from "./email-wire.js";

/**
 * Email over IMAP and SMTP (ADR-0207): poll the
 * inbox, skip automated mail and the agent's own address, answer in the same thread. Departures,
 * each for safety: the sender is authenticated from the receiving server's Authentication-Results
 * header before the body is fetched or parsed; only allow-listed or paired addresses reach the
 * agent; the reply goes to the verified From address and never to Reply-To; no HTML is read; and
 * only encrypted channels are spoken (implicit TLS, or STARTTLS that must succeed before any login: ADR-0210). Portions Copyright (c) 2025 Nous Research (MIT).
 */
const MAX_PER_POLL = 10;
const BODY_BYTES = 65_536;
const HEADER_FIELDS =
  "FROM AUTHENTICATION-RESULTS AUTO-SUBMITTED PRECEDENCE LIST-ID LIST-UNSUBSCRIBE MESSAGE-ID SUBJECT REFERENCES CONTENT-TYPE CONTENT-TRANSFER-ENCODING";

interface Cursor {
  uidValidity: number;
  next: number;
}

export const createEmailTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "email") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "email" }> = rawCredentials;
  const mail = deps.email ?? {};
  const socketFactory = mail.connectTls ?? connectMailTls;
  const upgrader = mail.upgradeTls ?? upgradeMailTls;
  const imapSecurity = credentials.imapSecurity ?? "tls";
  const smtpSecurity = credentials.smtpSecurity ?? "tls";
  const pollMs = mail.pollMs ?? 30_000;
  const wait = deps.sleep ?? defaultDelay;
  const randomId = deps.randomId ?? (() => crypto.randomUUID());
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options);
  const signal = life.signal;
  const own = credentials.address.toLowerCase();
  const cursorFile = path.join(options.directory, "email-cursor.json");
  let loop: Promise<void> | undefined;
  let started = false;

  const listed = (sender: string) =>
    config.allowedUserIds.some(
      (entry) => canonicalSenderId("email", entry) === canonicalSenderId("email", sender),
    );

  async function loadCursor(): Promise<Cursor | undefined> {
    try {
      const value = JSON.parse(await readFile(cursorFile, "utf8")) as Partial<Cursor>;
      return Number.isInteger(value.uidValidity) && Number.isInteger(value.next)
        ? (value as Cursor)
        : undefined;
    } catch {
      return undefined;
    }
  }
  async function saveCursor(cursor: Cursor): Promise<void> {
    await mkdir(options.directory, { recursive: true });
    const temp = `${cursorFile}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(cursor), { mode: 0o600 });
    await rename(temp, cursorFile);
  }

  /** The reply goes only to an address this adapter verified or the owner listed. */
  async function send(to: string, subject: string, text: string, inReplyTo?: string) {
    for (const part of splitPlain(text, 30_000)) {
      if (life.closed || signal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await sendMail({
        socketFactory,
        upgrader,
        security: smtpSecurity,
        host: credentials.smtpHost,
        port: credentials.smtpPort,
        username: credentials.username,
        password: credentials.password,
        signal,
        message: {
          from: own,
          to,
          subject: `Re: ${headerValue(subject.replace(/^(re:\s*)+/iu, ""))}`.slice(0, 200),
          text: part,
          messageId: `<${randomId()}@${own.slice(own.lastIndexOf("@") + 1)}>`,
          ...(inReplyTo ? { inReplyTo: headerValue(inReplyTo, 400) } : {}),
          date: new Date(now()),
        },
      }).catch((error: unknown) => {
        throw error instanceof MailFailure ? new PlatformFailure(error.code) : error;
      });
    }
  }

  async function handleMessage(imap: ImapSession, uid: number, validity: number) {
    const head = await imap.command(
      `UID FETCH ${uid} (BODY.PEEK[HEADER.FIELDS (${HEADER_FIELDS})])`,
    );
    const headerBytes = head.status === "OK" ? firstLiteral(head.raw) : undefined;
    if (!headerBytes) return;
    const headers: HeaderMap = parseHeaders(`${headerBytes.toString("latin1")}\n\n`);
    const sender = singleAddress(headers.get("from")?.[0]);
    if (!sender || sender === own) return;
    // Automated mail is never answered, so two mailboxes cannot loop.
    if (looksAutomated(headers, sender))
      return options.onDiagnostic?.("CHANNEL_EMAIL_AUTOMATED_IGNORED");
    // Authenticate and authorize from headers alone; the body has not been fetched yet.
    if (!senderAuthenticated(headers, sender))
      return options.onDiagnostic?.("CHANNEL_EMAIL_SENDER_UNVERIFIED");
    const subject = headers.get("subject")?.[0] ?? "";
    const messageId = headers.get("message-id")?.[0];
    const verdict = checkAccess({ ...config, allowedChannelIds: [sender] }, sender, sender, "dm");
    if (verdict === "pair") {
      life.pair({ userId: sender, channelId: sender }, (reply) =>
        send(sender, subject, reply, messageId),
      );
      return;
    }
    if (verdict !== "admit") return life.ignored({ userId: sender, channelId: sender }, "dm");
    const body = await imap.command(`UID FETCH ${uid} (BODY.PEEK[TEXT]<0.${BODY_BYTES}>)`);
    const bodyBytes = body.status === "OK" ? firstLiteral(body.raw) : undefined;
    if (!bodyBytes) return;
    const plain = plainTextBody(headers, bodyBytes.toString("latin1"));
    const content = plain === undefined ? "" : newMessageText(plain);
    if (!content) return;
    life.setState("online");
    life.deliver({
      message: {
        eventId: `email:${validity}:${uid}`,
        platform: "email",
        workspaceId: credentials.imapHost,
        channelId: sender,
        threadId: `email:${sender}`,
        userId: sender,
        text: content,
        occurredAt: new Date(now()).toISOString(),
      },
      reply: (reply, replySignal) => {
        if (life.closed || replySignal.aborted)
          return Promise.reject(new Error("CHANNEL_GRANT_REVOKED"));
        return send(sender, subject, reply, messageId);
      },
    });
  }

  /** One poll: a fresh connection, only messages that arrived since the saved position. */
  async function poll() {
    const imap = await ImapSession.open(
      socketFactory,
      { host: credentials.imapHost, port: credentials.imapPort, security: imapSecurity },
      signal,
      upgrader,
    ).catch((error: unknown) => {
      throw error instanceof MailFailure ? new PlatformFailure(error.code) : error;
    });
    try {
      await imap.login(credentials.username, credentials.password);
      const selected = await imap.command("EXAMINE INBOX");
      const validity = untaggedNumber(selected.raw, "UIDVALIDITY");
      const uidNext = untaggedNumber(selected.raw, "UIDNEXT");
      if (selected.status !== "OK" || validity === undefined || uidNext === undefined)
        throw new MailFailure("CHANNEL_EMAIL_PROTOCOL_ERROR");
      const saved = await loadCursor();
      const start = saved?.uidValidity === validity ? saved.next : uidNext;
      // First start, or the mailbox was rebuilt: nothing that is already there is replayed.
      if (start !== saved?.next) await saveCursor({ uidValidity: validity, next: start });
      const found = await imap.command(`UID SEARCH UID ${start}:*`);
      const uids = searchResult(found.raw)
        .filter((uid) => uid >= start)
        .sort((a, b) => a - b)
        .slice(0, MAX_PER_POLL);
      for (const uid of uids) {
        if (life.closed) return;
        try {
          await handleMessage(imap, uid, validity);
        } catch (error) {
          if (!(error instanceof MailFailure))
            options.onDiagnostic?.("CHANNEL_EMAIL_MESSAGE_FAILED");
          else throw error;
        }
        await saveCursor({ uidValidity: validity, next: uid + 1 });
      }
    } finally {
      await imap.logout();
    }
  }

  async function run() {
    let backoff = 5_000;
    while (!life.closed) {
      try {
        await poll();
        life.setState("online");
        backoff = 5_000;
        await wait(signal, pollMs);
      } catch (error) {
        if (life.closed) return;
        const code =
          error instanceof PlatformFailure || error instanceof MailFailure ? error.code : "";
        if (code === "CHANNEL_EMAIL_AUTH_FAILED") {
          life.setState("failed", "CHANNEL_EMAIL_AUTH_FAILED");
          return;
        }
        life.setState(
          "failed",
          code === "CHANNEL_EMAIL_STARTTLS_FAILED" ? code : "CHANNEL_EMAIL_POLL_FAILED",
        );
        await wait(signal, backoff);
        backoff = Math.min(backoff * 2, 300_000);
      }
    }
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      if (life.closed || notifySignal.aborted || !listed(target.channelId))
        throw new Error("CHANNEL_GRANT_REVOKED");
      const address = singleAddress(target.channelId);
      if (!address) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
      await send(address, "Amble", message);
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_EMAIL_POLL_FAILED"));
    },
    async stop() {
      await life.close();
      await loop;
    },
  };
};
