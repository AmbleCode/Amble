import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

interface MemorySample {
  cycle: number;
  heapUsed: number;
  heapTotal: number;
  rss: number;
  liveAgents: number;
  subscriptions: number;
  reachableSessions: number;
  reachableHistorySamples: number;
  reportedTimelineItems: number;
  rows: number;
  textBytes: number;
}
interface Probe {
  mode: string;
  payloadBytesPerCycle: number;
  rowsPerAgent: number;
  agentsPerCycle: number;
  before: MemorySample;
  rounds: MemorySample[];
  archived: MemorySample;
  afterArchive: MemorySample;
}

function probe(mode: string) {
  const fixture = fileURLToPath(new URL("./test-utils/host-memory-retention.ts", import.meta.url));
  const output = execFileSync(
    process.execPath,
    ["--expose-gc", "--max-old-space-size=512", "--import", "tsx", fixture, mode],
    { encoding: "utf8", timeout: 120_000, maxBuffer: 1024 * 1024 },
  );
  const result = JSON.parse(output);
  const evidenceDirectory = process.env.AMBLE_HOST_MEMORY_EVIDENCE_DIR;
  if (evidenceDirectory)
    writeFileSync(join(evidenceDirectory, `${mode}.json`), JSON.stringify(result, null, 2));
  console.info(`HOST_MEMORY_PROBE ${JSON.stringify(result)}`);
  return result;
}

test("memory measurement detects retained payload and its release after collection", () => {
  const result = probe("calibration");
  expect(result.loaded.heapUsed - result.before.heapUsed).toBeGreaterThan(28 * 1024 * 1024);
  expect(result.released.heapUsed - result.before.heapUsed).toBeLessThan(4 * 1024 * 1024);
});

test.each(["close", "archive", "resume", "idle-durable", "close-durable"])(
  "%s cycles release native session objects and measure retained host history",
  (mode) => {
    const result = probe(mode) as Probe;
    for (const round of result.rounds) {
      expect(round.liveAgents).toBe(0);
      expect(round.subscriptions).toBe(0);
      expect(round.reachableSessions).toBe(0);
      // The metric counts resident items of live agents; closed agents retain rows in memory.
      expect(round.reportedTimelineItems).toBe(0);
      if (mode === "close" || mode === "resume") {
        const histories = mode === "resume" ? 1 : round.cycle;
        expect(round.rows).toBe(histories * result.agentsPerCycle * result.rowsPerAgent);
        expect(round.textBytes).toBe(histories * result.payloadBytesPerCycle);
      }
    }
    if (mode.endsWith("-durable")) {
      expect(result.rounds.at(-1)!.heapUsed - result.before.heapUsed).toBeLessThan(8 * 1024 * 1024);
      expect(result.rounds.at(-1)!.rows).toBe(0);
      expect(result.rounds.at(-1)!.reachableHistorySamples).toBe(0);
    }
    if (mode === "archive") {
      // Archive keeps history for reading without its provider; deletion below releases it.
      expect(result.rounds.at(-1)!.rows).toBeGreaterThan(0);
    }
    if (mode === "resume") {
      const stable = result.rounds.slice(2).map((round) => round.heapUsed);
      expect(Math.max(...stable) - Math.min(...stable)).toBeLessThan(8 * 1024 * 1024);
    }
    if (!result.mode.endsWith("-durable") && result.mode !== "calibration")
      expect(result.archived.rows).toBeGreaterThan(0);
    expect(result.archived.reachableSessions).toBe(0);
    expect(result.afterArchive.rows).toBe(0);
    expect(result.afterArchive.reachableHistorySamples).toBe(0);
    expect(result.afterArchive.reachableSessions).toBe(0);
    expect(result.afterArchive.heapUsed - result.before.heapUsed).toBeLessThan(8 * 1024 * 1024);
  },
  150_000,
);
