import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  FileBotsRunAuditPersistence,
  BotsRunAuditError,
  BotsRunAuditService,
  csvCell,
  redactAuditText,
  type BotsRunBinding,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const directory of roots.splice(0)) {
    if (!path.basename(directory).startsWith("amble-bot-run-audit-test-"))
      throw new Error("Unexpected test cleanup target");
    await removeTempDir(directory);
  }
});
async function fixture() {
  const directory = await createTempDir("amble-bot-run-audit-test-", { cleanup: "manual" });
  roots.push(directory);
  let clock = 1000;
  const make = () =>
    new BotsRunAuditService(new FileBotsRunAuditPersistence(directory), {
      now: () => (clock += 1),
    });
  return { directory, service: make(), make };
}
const owner = { ownerAllowed: () => true };
const binding = (
  kind: BotsRunBinding["initiator"]["kind"],
  extra: Partial<BotsRunBinding> = {},
) => ({
  botId: "bot-1",
  initiator: { kind, sourceId: null },
  action: "send_message",
  ...extra,
});

test("start row is durable before the action runs and survives restart", async () => {
  const f = await fixture();
  let seenDuringAction = 0;
  await f.service.runAudited(binding("schedule", { secretRequested: true }), async () => {
    seenDuringAction = (await f.make().query(owner, {})).length;
  });
  expect(seenDuringAction).toBe(1);
  const rows = await f.make().query(owner, {});
  expect(rows[0]).toMatchObject({ phase: "started", secretRequested: true });
  expect(await readdir(f.directory)).toEqual(["audit.json"]);
});

test("failure writes a second row with the initiator copied from the start row", async () => {
  const f = await fixture();
  await expect(
    f.service.runAudited(
      { ...binding("memory"), initiator: { kind: "memory", sourceId: "m1" } },
      async () => {
        throw new Error("boom token=abcd1234efgh");
      },
    ),
  ).rejects.toThrow("boom");
  const rows = await f.service.query(owner, {});
  expect(rows.map((r) => r.phase)).toEqual(["failed", "started"]);
  expect(rows[0].initiator).toEqual({ kind: "memory", sourceId: "m1" });
  expect(rows[0].detail).toBe("boom token=[redacted]");
});

test("failRun cannot relabel, rejects unknown runs, and is idempotent", async () => {
  const f = await fixture();
  const runId = await f.service.startRun(binding("person"));
  await f.service.failRun(runId, "x");
  await f.service.failRun(runId, "y");
  const rows = await f.service.query(owner, { kind: "person" });
  expect(rows).toHaveLength(2);
  await expect(f.service.failRun("nope", "x")).rejects.toMatchObject({
    code: "BOT_RUN_AUDIT_INVALID",
  });
});

test("invalid initiator kind is rejected without writing", async () => {
  const f = await fixture();
  const bad = binding("person") as unknown as { initiator: { kind: string } };
  bad.initiator.kind = "bot";
  await expect(f.service.startRun(bad as unknown as BotsRunBinding)).rejects.toMatchObject({
    code: "BOT_RUN_AUDIT_INVALID",
  });
  expect(await f.service.query(owner, {})).toEqual([]);
});

test("unattended filter excludes person runs", async () => {
  const f = await fixture();
  for (const kind of [
    "person",
    "schedule",
    "responsibility",
    "handoff",
    "memory",
    "agent",
    "webhook",
  ] as const)
    await f.service.startRun(binding(kind));
  const unattended = await f.service.query(owner, { unattended: true });
  expect(unattended.map((r) => r.initiator.kind).sort()).toEqual([
    "agent",
    "handoff",
    "memory",
    "responsibility",
    "schedule",
    "webhook",
  ]);
  expect(
    (await f.service.query(owner, { unattended: false })).map((r) => r.initiator.kind),
  ).toEqual(["person"]);
  expect(await f.service.query(owner, { limit: 2 })).toHaveLength(2);
});

test("owner authority is checked before parsing", async () => {
  const f = await fixture();
  const denied = { ownerAllowed: () => false };
  await expect(f.service.query(denied, { bogus: 1 })).rejects.toMatchObject({
    code: "BOT_RUN_AUDIT_DENIED",
  });
  await expect(f.service.exportCsv(denied, "junk")).rejects.toMatchObject({
    code: "BOT_RUN_AUDIT_DENIED",
  });
  await expect(f.service.query(owner, { bogus: 1 })).rejects.toMatchObject({
    code: "BOT_RUN_AUDIT_INVALID",
  });
});

test("CSV neutralizes formulas and quotes special cells", async () => {
  expect(csvCell("=1+1")).toBe('"\'=1+1"');
  expect(csvCell("  @SUM(A1)")).toBe('"\'  @SUM(A1)"');
  expect(csvCell("-2")).toBe('"\'-2"');
  expect(csvCell('a,"b"')).toBe('"a,""b"""');
  expect(csvCell("plain")).toBe("plain");
  const f = await fixture();
  await f.service.startRun({ ...binding("schedule"), action: '=HYPERLINK("x")' });
  const csv = await f.service.exportCsv(owner, {});
  expect(csv.split("\r\n")[0]).toContain("initiatorKind");
  expect(csv).toContain('"\'=HYPERLINK(""x"")"');
});

test("secrets are masked and only the request flag is stored", () => {
  expect(redactAuditText("Bearer abcdefghijkl")).toBe("[redacted]");
  expect(redactAuditText("key sk-abcdefghijklmnop")).toBe("key [redacted]");
  expect(redactAuditText("password: hunter2")).toBe("password: [redacted]");
  expect(redactAuditText('{"token":"abc def","ok":1}')).toBe('{"token":[redacted],"ok":1}');
  expect(redactAuditText("x".repeat(500)).length).toBeLessThan(310);
});

test("store is bounded by entry count", async () => {
  const f = await fixture();
  for (let i = 0; i < 5; i += 1) await f.service.startRun(binding("person"));
  const rows = await f.service.query(owner, {});
  expect(rows.length).toBeLessThanOrEqual(5000);
  expect(rows[0].seq).toBe(4);
});

test("corrupt file is untouched and blocks recording", async () => {
  const f = await fixture();
  await writeFile(path.join(f.directory, "audit.json"), "{broken");
  await expect(f.service.startRun(binding("person"))).rejects.toBeInstanceOf(BotsRunAuditError);
  expect(await readdir(f.directory)).toEqual(["audit.json"]);
});

test("failed disk write leaves memory and file consistent and rejects the start", async () => {
  const f = await fixture();
  await f.service.startRun(binding("person"));
  const failing = new BotsRunAuditService({
    load: async () => ({ nextSeq: 0, entries: [] }),
    save: async () => {
      throw new Error("disk");
    },
  });
  await expect(failing.startRun(binding("person"))).rejects.toThrow("disk");
  expect(await failing.query(owner, {})).toEqual([]);
});

test("latestStart reads the newest matching start row for one bot and fails closed", async () => {
  const f = await fixture();
  await f.service.startRun(binding("person", { action: "prompt.send" }));
  await f.service.startRun(binding("schedule", { action: "schedule.run" }));
  await f.service.startRun(binding("person", { action: "audit.export", botId: "bot-2" }));
  await f.service.startRun(binding("person", { action: "live.takeover" }));
  const latest = await f.make().latestStart("bot-1", ["prompt.send", "schedule.run"]);
  expect(latest).toMatchObject({ phase: "started", initiator: { kind: "schedule" } });
  // Actions outside the list (a live-browser take-over) never count as a run start.
  expect(await f.service.latestStart("bot-1", ["handoff.deliver"])).toBeNull();
  expect(await f.service.latestStart("bot-3", ["prompt.send"])).toBeNull();
  // A failure row is not a start row.
  const run = await f.service.startRun(binding("agent", { action: "reflection.deliver" }));
  await f.service.failRun(run, "boom");
  expect((await f.service.latestStart("bot-1", ["reflection.deliver"]))?.runId).toBe(run);
  // An unreadable store answers null instead of throwing, so callers fail closed.
  await writeFile(path.join(f.directory, "audit.json"), "{ corrupt");
  expect(await f.make().latestStart("bot-1", ["prompt.send"])).toBeNull();
});
