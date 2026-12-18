import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_INTENT_COOLDOWN_SECONDS,
  INTENT_ACTIVE_LIMIT,
  INTENT_INJECTION_MAX_CHARS,
  INTENT_TERMINAL_RETENTION_MS,
  buildContext,
  encodeChannelScope,
  encodeSenderScope,
} from "./model.js";
import { createStandingIntentStore, StandingIntentError } from "./store.js";

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 15, 9, 0, 0);
const alice = encodeSenderScope({ provider: "telegram", accountId: "c1", senderId: "alice" });
const bob = encodeSenderScope({ provider: "telegram", accountId: "c1", senderId: "bob" });
const chatScope = (conversationId: string, accountId = "c1") =>
  encodeChannelScope({ scope: "conversation", provider: "telegram", accountId, conversationId });
const connectionScope = (accountId = "c1") =>
  encodeChannelScope({ scope: "channel", provider: "telegram", accountId });

let directory: string;
let clock: number;
let sequence: number;
const open = () =>
  createStandingIntentStore({ directory, now: () => clock, newId: () => `i${++sequence}` });
const base = {
  ownerKey: "bot:b1",
  description: "Confirm the rollback owner",
  triggerKeywords: ["launch checklist"],
  channelScope: connectionScope(),
  senderScope: alice,
  creatorSender: alice,
};
const turn = (prompt: string, over: Record<string, string> = {}) => ({
  ownerKey: "bot:b1",
  provider: "telegram",
  accountId: "c1",
  channelId: "chat-1",
  senderId: "alice",
  prompt,
  ...over,
});

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "intents-"));
  clock = T0;
  sequence = 0;
});
afterEach(() => rm(directory, { recursive: true, force: true }));

describe("standing intents matching", () => {
  it("fires on whole-token keywords, case and normalization insensitive, with no model call", async () => {
    const store = open();
    await store.create(base);
    const hit = await store.match(turn("Is the LAUNCH checklist ready?"));
    expect(hit.fired.map((f) => f.description)).toEqual(["Confirm the rollback owner"]);
    expect(hit.context).toBe(
      "<standing_intents>\nStanding intent (created 2026-12-15): Confirm the rollback owner\n</standing_intents>",
    );
  });

  it("needs every term of one keyword entry, as whole words", async () => {
    const store = open();
    await store.create({ ...base, cooldownSeconds: 0, maxFires: 10 });
    expect((await store.match(turn("the checklist only"))).fired).toEqual([]);
    expect((await store.match(turn("launch checklists"))).fired).toEqual([]);
    expect((await store.match(turn("launch day checklist"))).fired).toHaveLength(1);
  });

  it("fires when any one of several keyword entries matches", async () => {
    const store = open();
    await store.create({ ...base, triggerKeywords: ["rollback", "release candidate"] });
    expect((await store.match(turn("any rollback plans?"))).fired).toHaveLength(1);
  });

  it("matches unspaced scripts as literal substrings", async () => {
    const store = open();
    await store.create({ ...base, triggerKeywords: ["发布清单"] });
    expect((await store.match(turn("请确认发布清单是否完成"))).fired).toHaveLength(1);
  });

  it("does nothing for an empty or symbol-only prompt", async () => {
    const store = open();
    await store.create(base);
    expect((await store.match(turn("   "))).fired).toEqual([]);
    expect((await store.match(turn("!!! ???"))).fired).toEqual([]);
  });
});

describe("standing intents scope", () => {
  it("fires only for the creating sender by default scope", async () => {
    const store = open();
    await store.create(base);
    expect((await store.match(turn("launch checklist", { senderId: "bob" }))).fired).toEqual([]);
    expect((await store.match(turn("launch checklist"))).fired).toHaveLength(1);
  });

  it("lets the creator widen to anyone, but the creator stays on the row", async () => {
    const store = open();
    await store.create({ ...base, senderScope: null });
    expect((await store.match(turn("launch checklist", { senderId: "bob" }))).fired).toHaveLength(
      1,
    );
  });

  it("keeps conversation scope to one chat", async () => {
    const store = open();
    await store.create({
      ...base,
      channelScope: chatScope("chat-1"),
      cooldownSeconds: 0,
      maxFires: 9,
    });
    expect((await store.match(turn("launch checklist", { channelId: "chat-2" }))).fired).toEqual(
      [],
    );
    expect(
      (await store.match(turn("launch checklist", { channelId: "chat-1" }))).fired,
    ).toHaveLength(1);
  });

  it("keeps channel scope to one connection and one platform", async () => {
    const store = open();
    await store.create({ ...base, cooldownSeconds: 0, maxFires: 9 });
    expect((await store.match(turn("launch checklist", { accountId: "c2" }))).fired).toEqual([]);
    expect((await store.match(turn("launch checklist", { provider: "discord" }))).fired).toEqual(
      [],
    );
    expect((await store.match(turn("launch checklist"))).fired).toHaveLength(1);
  });

  it("applies anywhere scope to every chat of the same Bot only", async () => {
    const store = open();
    await store.create({
      ...base,
      channelScope: null,
      senderScope: null,
      cooldownSeconds: 0,
      maxFires: 9,
    });
    expect(
      (await store.match(turn("launch checklist", { accountId: "c9", channelId: "z" }))).fired,
    ).toHaveLength(1);
    expect((await store.match(turn("launch checklist", { ownerKey: "bot:other" }))).fired).toEqual(
      [],
    );
  });

  it("never fires a row with an unreadable scope", async () => {
    const store = open();
    await store.create({ ...base, channelScope: "not-a-scope" });
    expect((await store.match(turn("launch checklist"))).fired).toEqual([]);
  });
});

describe("standing intents cooldown, budget and expiry", () => {
  it("does not fire again inside the cooldown, then re-arms after it", async () => {
    const store = open();
    await store.create({ ...base, maxFires: 5 });
    expect((await store.match(turn("launch checklist"))).fired).toHaveLength(1);
    clock += HOUR;
    expect((await store.match(turn("launch checklist"))).fired).toEqual([]);
    expect((await store.list({ ownerKey: "bot:b1" }))[0]!.status).toBe("fired");
    clock = T0 + DEFAULT_INTENT_COOLDOWN_SECONDS * 1_000;
    expect((await store.match(turn("launch checklist"))).fired).toHaveLength(1);
  });

  it("allows a zero cooldown and stops at the fire budget", async () => {
    const store = open();
    await store.create({ ...base, cooldownSeconds: 0, maxFires: 2 });
    expect((await store.match(turn("launch checklist"))).fired).toHaveLength(1);
    expect((await store.match(turn("launch checklist"))).fired).toHaveLength(1);
    expect((await store.match(turn("launch checklist"))).fired).toEqual([]);
    const [intent] = await store.list({ ownerKey: "bot:b1" });
    expect(intent).toMatchObject({ status: "done", fireCount: 2 });
  });

  it("expires: no fire at or after the expiry, and the row says expired", async () => {
    const store = open();
    await store.create({ ...base, expiresAt: T0 + HOUR });
    clock = T0 + HOUR;
    expect((await store.match(turn("launch checklist"))).fired).toEqual([]);
    expect((await store.list({ ownerKey: "bot:b1" }))[0]!.status).toBe("expired");
  });

  it("expires a fired row waiting on its cooldown", async () => {
    const store = open();
    await store.create({ ...base, expiresAt: T0 + 2 * HOUR });
    await store.match(turn("launch checklist"));
    clock = T0 + 3 * HOUR;
    expect((await store.list({ ownerKey: "bot:b1" }))[0]!.status).toBe("expired");
  });

  it("defaults to three fires, a day of cooldown and ninety days", async () => {
    const store = open();
    const intent = await store.create(base);
    expect(intent).toMatchObject({ maxFires: 3, cooldownSeconds: 86_400, status: "armed" });
    expect(intent.expiresAt - T0).toBe(90 * 24 * HOUR);
  });

  it("refuses an expiry in the past and a bad budget", async () => {
    const store = open();
    await expect(store.create({ ...base, expiresAt: T0 })).rejects.toMatchObject({
      code: "STANDING_INTENT_INVALID",
    });
    await expect(store.create({ ...base, maxFires: 0 })).rejects.toBeInstanceOf(
      StandingIntentError,
    );
    await expect(store.create({ ...base, cooldownSeconds: -1 })).rejects.toBeInstanceOf(
      StandingIntentError,
    );
  });
});

describe("standing intents bounds", () => {
  it("injects at most three intents and never more than the character bound", async () => {
    const store = open();
    for (let n = 0; n < 5; n++)
      await store.create({ ...base, description: `reminder ${n}`, cooldownSeconds: 0 });
    const hit = await store.match(turn("launch checklist"));
    expect(hit.fired).toHaveLength(3);
    const rows = await store.list({ ownerKey: "bot:b1" });
    expect(rows.map((r) => r.fireCount)).toEqual([1, 1, 1, 0, 0]);
    expect(
      buildContext(
        Array.from({ length: 3 }, () => ({ description: "x".repeat(500), createdAt: T0 })),
      )!.length,
    ).toBeLessThanOrEqual(INTENT_INJECTION_MAX_CHARS);
  });

  it("skips, without spending, a row that does not fit the remaining block", async () => {
    const store = open();
    await store.create({ ...base, description: "a".repeat(500) });
    await store.create({ ...base, description: "b".repeat(500) });
    await store.create({ ...base, description: "c".repeat(500) });
    const hit = await store.match(turn("launch checklist"));
    expect(hit.fired).toHaveLength(2);
    expect(hit.context!.length).toBeLessThanOrEqual(INTENT_INJECTION_MAX_CHARS);
    const rows = await store.list({ ownerKey: "bot:b1" });
    expect(rows.map((r) => r.fireCount)).toEqual([1, 1, 0]);
  });

  it("limits live intents per owner key", async () => {
    const store = open();
    for (let n = 0; n < INTENT_ACTIVE_LIMIT; n++) await store.create(base);
    await expect(store.create(base)).rejects.toMatchObject({ code: "STANDING_INTENT_LIMIT" });
    await expect(store.create({ ...base, ownerKey: "bot:b2" })).resolves.toBeTruthy();
  });

  it("drops finished rows after the retention period", async () => {
    const store = open();
    const { id } = await store.create(base);
    await store.cancel({ ownerKey: "bot:b1", id });
    expect(await store.list({ ownerKey: "bot:b1" })).toHaveLength(1);
    clock += INTENT_TERMINAL_RETENTION_MS;
    expect(await store.list({ ownerKey: "bot:b1" })).toHaveLength(0);
  });
});

describe("standing intents list and cancel", () => {
  it("cancels explicitly and a cancelled row never fires", async () => {
    const store = open();
    const { id } = await store.create(base);
    expect(await store.cancel({ ownerKey: "bot:b1", id, creatorSender: alice })).toMatchObject({
      status: "cancelled",
    });
    expect((await store.match(turn("launch checklist"))).fired).toEqual([]);
    expect(await store.cancel({ ownerKey: "bot:b1", id })).toBeNull();
  });

  it("does not let one person or another Bot cancel or see an intent", async () => {
    const store = open();
    const { id } = await store.create(base);
    expect(await store.cancel({ ownerKey: "bot:b1", id, creatorSender: bob })).toBeNull();
    expect(await store.cancel({ ownerKey: "bot:b2", id })).toBeNull();
    expect(await store.list({ ownerKey: "bot:b1", creatorSender: bob })).toEqual([]);
    expect(await store.list({ ownerKey: "bot:b2" })).toEqual([]);
    expect(await store.list({ ownerKey: "bot:b1", creatorSender: alice })).toHaveLength(1);
  });

  it("lets the owner's own list see and cancel every key", async () => {
    const store = open();
    await store.create(base);
    const other = await store.create({ ...base, ownerKey: "connection:c9" });
    expect((await store.listAll()).map((i) => i.ownerKey)).toEqual(["bot:b1", "connection:c9"]);
    expect(await store.cancel({ id: other.id })).toMatchObject({ status: "cancelled" });
  });

  it("filters the list by status", async () => {
    const store = open();
    const { id } = await store.create(base);
    await store.create(base);
    await store.cancel({ ownerKey: "bot:b1", id });
    expect(await store.list({ ownerKey: "bot:b1", status: "armed" })).toHaveLength(1);
    expect(await store.list({ ownerKey: "bot:b1", status: "cancelled" })).toHaveLength(1);
  });
});

describe("standing intents persistence", () => {
  it("keeps the fire count across a restart", async () => {
    const first = open();
    await first.create({ ...base, maxFires: 2 });
    await first.match(turn("launch checklist"));
    const second = open();
    const [intent] = await second.list({ ownerKey: "bot:b1" });
    expect(intent).toMatchObject({ fireCount: 1, status: "fired" });
    clock += DEFAULT_INTENT_COOLDOWN_SECONDS * 1_000;
    expect((await second.match(turn("launch checklist"))).fired).toHaveLength(1);
    expect((await second.list({ ownerKey: "bot:b1" }))[0]!.status).toBe("done");
  });

  it("keeps a damaged file and refuses to replace it", async () => {
    await writeFile(path.join(directory, "standing-intents.json"), "{ not json");
    const store = open();
    await expect(store.create(base)).rejects.toMatchObject({
      code: "STANDING_INTENT_UNREADABLE",
    });
    await expect(store.match(turn("launch checklist"))).rejects.toBeInstanceOf(StandingIntentError);
    expect(await readFile(path.join(directory, "standing-intents.json"), "utf8")).toBe(
      "{ not json",
    );
  });

  it("serializes concurrent creates without losing a row", async () => {
    const store = open();
    await Promise.all(Array.from({ length: 10 }, () => store.create(base)));
    expect(await store.list({ ownerKey: "bot:b1" })).toHaveLength(10);
  });

  it("spends no fire when the commit fails", async () => {
    const store = open();
    await store.create(base);
    await rm(directory, { recursive: true, force: true });
    await writeFile(directory, "a file where the directory was");
    await expect(store.match(turn("launch checklist"))).rejects.toBeTruthy();
    await rm(directory, { force: true });
    expect((await store.list({ ownerKey: "bot:b1" }))[0]).toMatchObject({ fireCount: 0 });
  });
});
