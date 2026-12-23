import { afterEach, expect, test, vi } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ReplayJournal } from "./replay-journal.js";
import type { ValidatedReplayPlan } from "./replay-plans.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => removeTempDir(home)));
});
async function fixture() {
  const home = await createTempDir("amble-replay-journal-", { cleanup: "manual" });
  homes.push(home);
  const identity = {
    workspaceId: "workspace",
    cwd: path.join(home, "repo"),
    gitDir: path.join(home, "repo", ".git"),
    common: path.join(home, "repo", ".git"),
  };
  const plan: ValidatedReplayPlan = {
    workspaceId: identity.workspaceId,
    planId: "plan",
    previewId: "preview",
    revision: "a".repeat(64),
    branch: "main",
    originalHead: "a".repeat(40),
    upstreamOid: "b".repeat(40),
    ontoOid: "b".repeat(40),
    steps: [
      {
        kind: "reword",
        commitId: "c".repeat(64),
        oid: "c".repeat(40),
        summary: "Original",
        body: "Body",
      },
    ],
    droppedCount: 0,
    survivingCount: 1,
  };
  return { home, identity, plan };
}

test("valid-shaped message corruption preserves bytes and stops admission before Git", async () => {
  const { home, identity, plan } = await fixture();
  const journal = new ReplayJournal(home);
  const initial = await journal.load(identity);
  initial.records.push(journal.newRecord(plan, {}));
  const saved = await journal.save(identity, initial, 0);
  expect(saved.contentDigest).not.toBe(initial.contentDigest);
  expect(await journal.load(identity)).toEqual(saved);
  const file = path.join(home, "git-tools-replay", journal.binding(identity) + ".json");
  const altered = JSON.parse(await readFile(file, "utf8"));
  altered.records[0].plan.steps[0].summary = "Valid but corrupted";
  const bytes = Buffer.from(JSON.stringify(altered, null, 2));
  await writeFile(file, bytes);
  const launchGit = vi.fn();
  const admit = async () => {
    await journal.load(identity);
    launchGit();
  };
  await expect(admit()).rejects.toThrow("GIT_TOOLS_JOURNAL_CORRUPT");
  expect(launchGit).not.toHaveBeenCalled();
  expect(await readFile(file)).toEqual(bytes);
});

test("final pretty UTF8 envelope bound rejects minified-safe expansion before writer", async () => {
  const { home, identity, plan } = await fixture();
  const writer = vi.fn();
  const journal = new ReplayJournal(home, writer);
  const data = await journal.load(identity);
  for (let index = 0; index < 32; index++) {
    const record = journal.newRecord({ ...plan, planId: "plan-" + index }, {});
    // Legal messages fit their field bounds; JSON indentation pushes the envelope over 1 MiB.
    record.plan.steps = Array.from({ length: 2 }, () => ({
      kind: "reword" as const,
      commitId: "c".repeat(64),
      oid: "c".repeat(40),
      summary: "Summary",
      body: "",
    }));
    data.records.push(record);
  }
  const compactOverhead = Buffer.byteLength(JSON.stringify(data), "utf8");
  const prettyOverhead = Buffer.byteLength(JSON.stringify(data, null, 2), "utf8");
  const bodyLength = Math.floor((1048576 - (compactOverhead + prettyOverhead) / 2) / 64);
  expect(bodyLength).toBeLessThanOrEqual(20000);
  for (const record of data.records)
    for (const step of record.plan.steps)
      if (step.kind === "reword") step.body = "x".repeat(bodyLength);
  expect(Buffer.byteLength(JSON.stringify(data), "utf8")).toBeLessThanOrEqual(1048576);
  expect(Buffer.byteLength(JSON.stringify(data, null, 2), "utf8")).toBeGreaterThan(1048576);
  await expect(journal.save(identity, data, 0)).rejects.toThrow("GIT_TOOLS_JOURNAL_LIMIT");
  expect(writer).not.toHaveBeenCalled();
  expect((await journal.load(identity)).records).toEqual([]);
});
