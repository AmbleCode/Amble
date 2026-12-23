import { readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { ModelLendingHistory } from "./history.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(() => {
  for (const directory of roots.splice(0)) removeTempDirSync(directory);
});
function root() {
  const directory = createTempDirSync("amble-lending-history-", { cleanup: "manual" });
  roots.push(directory);
  return directory;
}
function entry(requestId: string, endedAt: string) {
  return {
    requestId,
    principalId: "developer",
    principalLabel: "Laptop",
    provider: "opencode",
    model: "model",
    startedAt: endedAt,
    endedAt,
    outcome: "completed" as const,
  };
}

test("history persists metadata only, pages newest first, and survives restart", async () => {
  const home = root();
  const now = new Date("2026-09-28T12:00:00.000Z");
  const history = new ModelLendingHistory(
    home,
    () => {},
    () => now,
  );
  history.record({
    ...entry("first", "2026-09-27T12:00:00.000Z"),
    inputTokens: 12,
    prompt: "private prompt",
    toolArguments: "private tool args",
    outputText: "private output",
  } as never);
  history.record(entry("second", "2026-09-28T11:00:00.000Z"));
  await history.flush();
  const written = readFileSync(path.join(home, "model-lending-history.json"), "utf8");
  expect(written).not.toMatch(/private prompt|private tool args|private output/);
  expect(JSON.parse(written).entries).toHaveLength(2);
  const restarted = new ModelLendingHistory(
    home,
    () => {},
    () => now,
  );
  const page = restarted.page(undefined, 1);
  expect(page.history.map((item) => item.requestId)).toEqual(["second"]);
  expect(page.history[0]).not.toHaveProperty("inputTokens");
  expect(restarted.page(page.nextCursor, 1).history).toMatchObject([
    { requestId: "first", inputTokens: 12 },
  ]);
  expect(() => restarted.page("bad-cursor")).toThrow("MODEL_LENDING_HISTORY_CURSOR_INVALID");
});

test("history prunes entries older than 30 days and keeps only 5000", async () => {
  const home = root();
  const now = new Date("2026-09-28T12:00:00.000Z");
  const history = new ModelLendingHistory(
    home,
    () => {},
    () => now,
  );
  history.record(entry("old", "2026-08-01T12:00:00.000Z"));
  for (let i = 0; i < 5001; i++) history.record(entry(`request-${i}`, "2026-09-28T11:00:00.000Z"));
  await history.flush();
  const saved = JSON.parse(readFileSync(path.join(home, "model-lending-history.json"), "utf8"));
  expect(saved.entries).toHaveLength(5000);
  expect(saved.entries.some((item: { requestId: string }) => item.requestId === "old")).toBe(false);
  expect(saved.entries[0].requestId).toBe("request-1");
  expect(history.page(undefined, 200).history).toHaveLength(200);
});

test("corrupt history fails explicitly and write failure is reported without throwing", async () => {
  const home = root();
  writeFileSync(path.join(home, "model-lending-history.json"), "broken");
  expect(() => new ModelLendingHistory(home, () => {})).toThrow("MODEL_LENDING_HISTORY_CORRUPT");
  rmSync(path.join(home, "model-lending-history.json"));
  const warnings: string[] = [];
  const history = new ModelLendingHistory(home, (code) => warnings.push(code));
  mkdirSync(path.join(home, "model-lending-history.json"));
  history.record(entry("write-fails", new Date().toISOString()));
  await history.flush();
  expect(warnings).toEqual(["MODEL_LENDING_HISTORY_WRITE_FAILED"]);
  expect(history.page().history).toHaveLength(1);
});
