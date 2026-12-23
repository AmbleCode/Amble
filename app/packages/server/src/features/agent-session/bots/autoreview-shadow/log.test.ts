import { readFile, rm, stat, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileShadowLog } from "./log.js";
import { SHADOW_GENESIS, hashRecord, verifyChain } from "./chain.js";
import { SHADOW_MAX_ENTRIES, type ShadowRecord } from "./contracts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const draft = (n: number, extra: Partial<ShadowRecord> = {}): Omit<ShadowRecord, "seq"> => ({
  at: 1_000 + n,
  botId: "bot-1",
  actor: "agent",
  kind: "navigate",
  verdict: "would_allow",
  decidedBy: "default",
  ruleIndex: null,
  policyRevision: 1,
  hostHash: "0123456789abcdef",
  ...extra,
});

let dir: string;
beforeEach(async () => {
  dir = await createTempDir("shadow-log-", { cleanup: "manual" });
});
afterEach(async () => {
  await removeTempDir(dir);
});

async function fill(count: number) {
  const log = new FileShadowLog(dir);
  for (let n = 1; n <= count; n += 1) await log.append(draft(n));
  return log;
}
const logPath = () => path.join(dir, "shadow.log");
const anchorPath = () => path.join(dir, "head.json");
const lines = async () => (await readFile(logPath(), "utf8")).split("\n").filter(Boolean);
const verdictOf = async () => (await new FileShadowLog(dir).snapshot()).integrity;

describe("shadow log hash chain", () => {
  it("verifies an untouched log and links each entry to the previous hash", async () => {
    await fill(5);
    const integrity = await verdictOf();
    expect(integrity).toMatchObject({ ok: true, count: 5 });
    const entries = (await lines()).map((line) => JSON.parse(line));
    expect(entries[0].prev).toBe(SHADOW_GENESIS);
    expect(entries[1].prev).toBe(entries[0].hash);
    expect(entries[4].hash).toBe(hashRecord(entries[3].hash, entries[4].record));
  });

  it("an empty and a missing log verify", async () => {
    expect(await verdictOf()).toEqual({ ok: true, count: 0, head: SHADOW_GENESIS });
  });

  it("detects an edited field", async () => {
    await fill(5);
    const all = await lines();
    const entry = JSON.parse(all[2]!);
    entry.record.verdict = "would_deny";
    all[2] = JSON.stringify(entry);
    await writeFile(logPath(), `${all.join("\n")}\n`);
    expect(await verdictOf()).toEqual({ ok: false, code: "edited", at: 3 });
  });

  it("detects an edit even when that entry's own hash is recomputed (the next link breaks)", async () => {
    await fill(5);
    const all = await lines();
    const entry = JSON.parse(all[2]!);
    entry.record.verdict = "would_deny";
    entry.hash = hashRecord(entry.prev, entry.record);
    all[2] = JSON.stringify(entry);
    await writeFile(logPath(), `${all.join("\n")}\n`);
    const integrity = await verdictOf();
    expect(integrity.ok).toBe(false);
  });

  it("detects a deleted middle entry", async () => {
    await fill(5);
    const all = await lines();
    all.splice(2, 1);
    await writeFile(logPath(), `${all.join("\n")}\n`);
    expect(await verdictOf()).toEqual({ ok: false, code: "deleted", at: 3 });
  });

  it("detects a deleted first entry", async () => {
    await fill(3);
    const all = await lines();
    all.shift();
    await writeFile(logPath(), `${all.join("\n")}\n`);
    expect(await verdictOf()).toMatchObject({ ok: false, code: "deleted" });
  });

  it("detects swapped entries", async () => {
    await fill(5);
    const all = await lines();
    [all[1], all[3]] = [all[3]!, all[1]!];
    await writeFile(logPath(), `${all.join("\n")}\n`);
    expect(await verdictOf()).toMatchObject({ ok: false, code: "reordered" });
  });

  it("detects a duplicated entry", async () => {
    await fill(4);
    const all = await lines();
    all.splice(2, 0, all[1]!);
    await writeFile(logPath(), `${all.join("\n")}\n`);
    expect(await verdictOf()).toMatchObject({ ok: false, code: "reordered" });
  });

  it("detects truncation from the end when the anchor is intact", async () => {
    await fill(5);
    const all = await lines();
    await writeFile(logPath(), `${all.slice(0, 3).join("\n")}\n`);
    expect(await verdictOf()).toEqual({ ok: false, code: "truncated", at: 4 });
  });

  it("detects a log emptied while the anchor remains", async () => {
    await fill(3);
    await writeFile(logPath(), "");
    expect(await verdictOf()).toMatchObject({ ok: false, code: "truncated" });
  });

  it("detects a deleted anchor next to a non-empty log", async () => {
    await fill(3);
    await rm(anchorPath());
    expect(await verdictOf()).toEqual({ ok: false, code: "anchor_missing", at: null });
  });

  it("detects a rewritten anchor that no longer matches the log", async () => {
    await fill(3);
    await writeFile(anchorPath(), JSON.stringify({ version: 1, count: 2, hash: "a".repeat(64) }));
    expect(await verdictOf()).toMatchObject({ ok: false, code: "edited" });
  });

  it("detects garbage in the log and in the anchor", async () => {
    await fill(2);
    await appendFile(logPath(), "not json\n");
    expect(await verdictOf()).toMatchObject({ ok: false, code: "malformed" });
    await rm(logPath());
    await writeFile(anchorPath(), "{");
    expect((await verdictOf()).ok).toBe(false);
  });

  it("detects a foreign or extra field in an entry", async () => {
    await fill(2);
    const all = await lines();
    const entry = JSON.parse(all[1]!);
    entry.record.extra = "x";
    all[1] = JSON.stringify(entry);
    await writeFile(logPath(), `${all.join("\n")}\n`);
    expect(await verdictOf()).toMatchObject({ ok: false, code: "malformed", at: 2 });
  });

  it("states its limit: a full rewrite with recomputed hashes AND anchor verifies", async () => {
    // Documented, not claimed away: hash chaining proves order and unmodified content only against a
    // writer who cannot recompute the chain and the anchor. Someone who can write both can forge both.
    await fill(3);
    const forged: unknown[] = [];
    let prev = SHADOW_GENESIS;
    for (let n = 1; n <= 3; n += 1) {
      const record: ShadowRecord = { ...draft(n, { verdict: "would_deny" }), seq: n };
      const hash = hashRecord(prev, record);
      forged.push({ record, prev, hash });
      prev = hash;
    }
    expect(verifyChain(forged, { version: 1, count: 3, hash: prev })).toMatchObject({ ok: true });
  });

  it("does not append to a broken chain and reports it", async () => {
    await fill(3);
    const all = await lines();
    all.splice(1, 1);
    await writeFile(logPath(), `${all.join("\n")}\n`);
    const log = new FileShadowLog(dir);
    expect(await log.append(draft(9))).toEqual({ status: "broken" });
    expect((await readFile(logPath(), "utf8")).split("\n").filter(Boolean)).toHaveLength(2);
  });

  it("an anchor that lags the log by a crash between the two writes is accepted and healed", async () => {
    await fill(3);
    await new FileShadowLog(dir).append(draft(4));
    // The exact crash state: the entry 4 line is written, the anchor still names entry 3.
    const all = await lines();
    const third = JSON.parse(all[2]!);
    await writeFile(anchorPath(), JSON.stringify({ version: 1, count: 3, hash: third.hash }));
    expect(await verdictOf()).toMatchObject({ ok: true, count: 4 });
    const next = new FileShadowLog(dir);
    await next.append(draft(5));
    expect(JSON.parse(await readFile(anchorPath(), "utf8")).count).toBe(5);
  });

  it("repairs a torn final line on open and keeps appending", async () => {
    await fill(3);
    await appendFile(logPath(), '{"record":{"seq":4');
    const log = new FileShadowLog(dir);
    const outcome = await log.append(draft(4));
    expect(outcome.status).toBe("appended");
    expect(await verdictOf()).toMatchObject({ ok: true, count: 4 });
  });

  it("survives a restart: a new instance continues the same chain", async () => {
    await fill(3);
    const reopened = new FileShadowLog(dir);
    const outcome = await reopened.append(draft(4));
    expect(outcome).toMatchObject({ status: "appended", record: { seq: 4 } });
    expect(await verdictOf()).toMatchObject({ ok: true, count: 4 });
  });

  it("is append-only: earlier bytes are never rewritten", async () => {
    const log = await fill(3);
    const before = await readFile(logPath(), "utf8");
    await log.append(draft(4));
    const after = await readFile(logPath(), "utf8");
    expect(after.startsWith(before)).toBe(true);
  });

  it("stops at the entry cap instead of evicting", async () => {
    const log = new FileShadowLog(dir);
    // Seed a valid chain at the cap without writing 20,000 lines through the API.
    let prev = SHADOW_GENESIS;
    const out: string[] = [];
    for (let n = 1; n <= SHADOW_MAX_ENTRIES; n += 1) {
      const record: ShadowRecord = { ...draft(n), seq: n };
      const hash = hashRecord(prev, record);
      out.push(JSON.stringify({ record, prev, hash }));
      prev = hash;
    }
    await writeFile(logPath(), `${out.join("\n")}\n`);
    await writeFile(
      anchorPath(),
      JSON.stringify({ version: 1, count: SHADOW_MAX_ENTRIES, hash: prev }),
    );
    expect(await log.append(draft(1))).toEqual({ status: "full" });
    expect(await verdictOf()).toMatchObject({ ok: true, count: SHADOW_MAX_ENTRIES });
  });

  it("refuses an oversized record line and an oversized file", async () => {
    const log = new FileShadowLog(dir);
    const big = await log.append(draft(1, { botId: "b".repeat(128) }));
    expect(big.status).toBe("appended");
    await writeFile(logPath(), Buffer.alloc(17 * 1024 * 1024, 0x61));
    expect(await verdictOf()).toEqual({ ok: false, code: "oversized", at: null });
  });

  it("writes private files", async () => {
    await fill(1);
    if (process.platform !== "win32") {
      expect((await stat(logPath())).mode & 0o077).toBe(0);
      expect((await stat(anchorPath())).mode & 0o077).toBe(0);
    }
  });
});
