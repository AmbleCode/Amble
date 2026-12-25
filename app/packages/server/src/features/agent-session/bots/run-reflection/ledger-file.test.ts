import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  REFLECTION_LEDGER_MAX_ENTRIES,
  REFLECTION_LEDGER_RETENTION_MS,
  createFileReflectionLedger,
} from "./ledger-file.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const NOW = 1_800_000_000_000;
const dirs: string[] = [];
async function tmp(): Promise<string> {
  const dir = await createTempDir("amble-reflection-ledger-", { cleanup: "manual" });
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  while (dirs.length) await removeTempDir(dirs.pop()!);
});

describe("file reflection ledger", () => {
  it("starts empty without creating anything at construction", async () => {
    const directory = path.join(await tmp(), "nested");
    const ledger = createFileReflectionLedger({ directory, now: () => NOW });
    expect(ledger.list()).toEqual([]);
    await expect(readdir(directory)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("persists rows atomically and reloads them in a new instance", async () => {
    const directory = await tmp();
    const first = createFileReflectionLedger({ directory, now: () => NOW });
    first.record({ agentId: "a", runId: "r1", atMs: NOW - 10 });
    first.record({ agentId: "b", runId: "r2", atMs: NOW - 5 });
    const second = createFileReflectionLedger({ directory, now: () => NOW });
    expect(second.list()).toEqual([
      { agentId: "a", runId: "r1", atMs: NOW - 10 },
      { agentId: "b", runId: "r2", atMs: NOW - 5 },
    ]);
    // No temp file is left behind.
    expect((await readdir(directory)).sort()).toEqual(["ledger.json"]);
  });

  it("is bounded by row count and drops rows older than the retention window", async () => {
    const directory = await tmp();
    const ledger = createFileReflectionLedger({ directory, now: () => NOW });
    ledger.record({ agentId: "old", runId: "old", atMs: NOW - REFLECTION_LEDGER_RETENTION_MS - 1 });
    expect(ledger.list()).toEqual([]);
    for (let i = 0; i < REFLECTION_LEDGER_MAX_ENTRIES + 25; i += 1)
      ledger.record({ agentId: "a", runId: `r${i}`, atMs: NOW - 1 });
    expect(ledger.list()).toHaveLength(REFLECTION_LEDGER_MAX_ENTRIES);
    expect(ledger.list().at(-1)?.runId).toBe(`r${REFLECTION_LEDGER_MAX_ENTRIES + 24}`);
    const file = JSON.parse(await readFile(path.join(directory, "ledger.json"), "utf8"));
    expect(file.entries).toHaveLength(REFLECTION_LEDGER_MAX_ENTRIES);
  });

  it("moves a corrupt file aside, reports it, and starts empty", async () => {
    const directory = await tmp();
    await writeFile(path.join(directory, "ledger.json"), "{ not json");
    const codes: string[] = [];
    const ledger = createFileReflectionLedger({
      directory,
      now: () => NOW,
      diagnostic: (code) => codes.push(code),
    });
    expect(ledger.list()).toEqual([]);
    expect(codes).toEqual(["BOT_RUN_REFLECTION_LEDGER_CORRUPT"]);
    const names = await readdir(directory);
    expect(names.some((name) => name.startsWith("ledger.corrupt-"))).toBe(true);
    expect(names).not.toContain("ledger.json");
  });

  it("rejects rows with unexpected shape as corrupt instead of trusting them", async () => {
    const directory = await tmp();
    await writeFile(
      path.join(directory, "ledger.json"),
      JSON.stringify({ version: 1, entries: [{ agentId: "a", runId: "r", atMs: "soon" }] }),
    );
    expect(createFileReflectionLedger({ directory, now: () => NOW }).list()).toEqual([]);
  });

  it("throws on a failed write and leaves memory and the file unchanged", async () => {
    const root = await tmp();
    const blocker = path.join(root, "blocker");
    await writeFile(blocker, "a regular file where the state directory should be");
    const ledger = createFileReflectionLedger({
      directory: path.join(blocker, "state"),
      now: () => NOW,
    });
    expect(() => ledger.record({ agentId: "a", runId: "r1", atMs: NOW })).toThrow();
    expect(ledger.list()).toEqual([]);
  });
});
