import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  mailboxAck,
  mailboxDeleteSender,
  mailboxDeliver,
  mailboxPoll,
  mailboxPutSender,
  mailboxRegister,
  newSendToken,
  normalizeMailboxUrl,
  ownerAuthHeader,
  tokenSha256,
} from "./client.js";
import { openEnvelope, sealEnvelope } from "./envelope.js";
import { loadOrCreateRoomIdentity, type RoomIdentity } from "./identity.js";
import { createMailboxServer } from "./server/http.js";
import { DEFAULT_LIMITS } from "./server/limits.js";
import { MailboxStore } from "./server/store.js";

let directory: string;
let ana: RoomIdentity;
let ben: RoomIdentity;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "rooms-mailbox-"));
  ana = await loadOrCreateRoomIdentity(path.join(directory, "ana"));
  ben = await loadOrCreateRoomIdentity(path.join(directory, "ben"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function seal(body: Record<string, unknown>, at?: number): Buffer {
  return sealEnvelope(ana, {
    link: "link-1",
    recipientSign: ben.signingPublic,
    recipientSeal: ben.sealingPublic,
    messageId: "message-1",
    kind: "room.message",
    body,
    ...(at === undefined ? {} : { at }),
  });
}

describe("room identity", () => {
  it("keeps the same keys and four words across loads", async () => {
    const again = await loadOrCreateRoomIdentity(path.join(directory, "ana"));
    expect(again.inbox).toBe(ana.inbox);
    expect(again.words).toEqual(ana.words);
    expect(ana.words).toHaveLength(4);
    expect(ben.inbox).not.toBe(ana.inbox);
  });
});

describe("sealed envelopes", () => {
  it("opens only for the recipient and hides the text", () => {
    const wire = seal({ text: "private words" });
    expect(wire.toString("utf8")).not.toContain("private words");
    expect(openEnvelope(ben, wire, ana.signingPublic).body).toEqual({ text: "private words" });
    expect(() => openEnvelope(ana, wire, ana.signingPublic)).toThrow(
      expect.objectContaining({ code: "not_for_me" }),
    );
  });

  it("refuses a changed header, the wrong sender and an old message", () => {
    const wire = seal({ text: "hello" });
    const changed = Buffer.from(
      JSON.stringify({ ...JSON.parse(wire.toString("utf8")), kind: "room.invite" }),
    );
    expect(() => openEnvelope(ben, changed, ana.signingPublic)).toThrow(
      expect.objectContaining({ code: "bad_signature" }),
    );
    expect(() => openEnvelope(ben, wire, ben.signingPublic)).toThrow(
      expect.objectContaining({ code: "wrong_sender" }),
    );
    expect(() => openEnvelope(ben, seal({ text: "old" }, 1_000), ana.signingPublic)).toThrow(
      expect.objectContaining({ code: "stale" }),
    );
  });
});

describe("mailbox addresses", () => {
  it("needs https away from this computer", () => {
    expect(normalizeMailboxUrl("https://Rooms.Example.com/")).toBe("https://rooms.example.com");
    expect(normalizeMailboxUrl("http://127.0.0.1:9130")).toBe("http://127.0.0.1:9130");
    for (const bad of ["http://rooms.example.com", "https://a:b@example.com", "https://x.test/p"]) {
      expect(() => normalizeMailboxUrl(bad)).toThrow(expect.objectContaining({ code: "bad_url" }));
    }
  });

  it("refuses a private address, including its IPv4-mapped form", async () => {
    for (const url of ["https://192.168.1.10", "https://[::ffff:10.0.0.1]"]) {
      await expect(mailboxRegister(url, ana)).rejects.toMatchObject({ code: "bad_url" });
    }
  });
});

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

describe("mailbox service", () => {
  let store: MailboxStore;
  let mailbox: ReturnType<typeof createMailboxServer>;
  let url: string;

  beforeEach(async () => {
    const port = await freePort();
    url = `http://127.0.0.1:${port}`;
    store = new MailboxStore(path.join(directory, "mailbox.db"), { ...DEFAULT_LIMITS });
    mailbox = createMailboxServer({
      store,
      limits: { ...DEFAULT_LIMITS },
      publicHost: `127.0.0.1:${port}`,
    });
    await new Promise<void>((resolve) => mailbox.server.listen(port, "127.0.0.1", resolve));
  });

  afterEach(async () => {
    await mailbox.close();
    store.close();
  });

  async function link(): Promise<string> {
    const token = newSendToken();
    await mailboxRegister(url, ben);
    await mailboxPutSender(url, ben, ana.inbox, tokenSha256(token));
    return token;
  }

  it("carries an envelope once and deletes it on acknowledgement", async () => {
    const token = await link();
    const wire = seal({ text: "hello" });
    await mailboxDeliver(url, ben.inbox, token, wire, "message-1");
    await mailboxDeliver(url, ben.inbox, token, wire, "message-1");

    const page = await mailboxPoll(url, ben);
    expect(page.envelopes).toHaveLength(1);
    expect(openEnvelope(ben, page.envelopes[0]!.body, ana.signingPublic).body).toEqual({
      text: "hello",
    });

    await mailboxAck(url, ben, page.next);
    expect((await mailboxPoll(url, ben)).envelopes).toEqual([]);
  });

  it("refuses a wrong token, and everything left by a removed sender", async () => {
    const token = await link();
    await expect(mailboxDeliver(url, ben.inbox, newSendToken(), seal({}))).rejects.toMatchObject({
      status: 401,
    });

    await mailboxDeliver(url, ben.inbox, token, seal({}));
    await mailboxDeleteSender(url, ben, ana.inbox);
    expect((await mailboxPoll(url, ben)).envelopes).toEqual([]);
    await expect(mailboxDeliver(url, ben.inbox, token, seal({}))).rejects.toMatchObject({
      status: 401,
    });
  });

  it("lets only the owner read an inbox, and each signed request once", async () => {
    await link();
    const target = `/v1/inboxes/${ben.inbox}/envelopes`;
    const read = (identity: RoomIdentity) =>
      ownerAuthHeader(identity, "GET", new URL(url).host, target, Buffer.alloc(0));
    const get = async (authorization: string) =>
      (await fetch(`${url}${target}`, { headers: { Authorization: authorization } })).status;

    expect(await get(read(ana))).toBe(401);
    const signed = read(ben);
    expect(await get(signed)).toBe(200);
    expect(await get(signed)).toBe(401);
  });
});
