import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCrashLog } from "./crash-log";
import { createRendererSampleStore, sanitizeSample } from "./renderer-samples";

const good = {
  t: 1_800_000_000,
  heapUsedMb: 512,
  heapLimitMb: 4096,
  longTasks: 3,
  longTaskMaxMs: 900,
  pushPerSec: { "status.daemon_config_changed": 2, providers_snapshot_update: 1.5 },
};
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("renderer sample store", () => {
  it("keeps the newest twelve samples per window", () => {
    const store = createRendererSampleStore();
    for (let i = 0; i < 20; i += 1) store.accept(1, { ...good, t: good.t + i });
    store.accept(2, good);
    expect(store.read(1)).toHaveLength(12);
    expect(store.read(1).at(-1)?.t).toBe(good.t + 19);
    expect(store.read(2)).toHaveLength(1);
    store.forget(1);
    expect(store.read(1)).toEqual([]);
  });

  it("drains once so a repeated freeze event does not rewrite the same samples", () => {
    const store = createRendererSampleStore();
    store.accept(1, good);
    expect(store.drain(1)).toHaveLength(1);
    expect(store.drain(1)).toEqual([]);
  });

  it("rejects malformed samples and strips anything outside the allowlist", () => {
    expect(sanitizeSample(null)).toBeNull();
    expect(sanitizeSample({ ...good, heapUsedMb: "big" })).toBeNull();
    expect(sanitizeSample({ ...good, heapUsedMb: -1 })).toBeNull();
    const cleaned = sanitizeSample({
      ...good,
      secret: "token",
      pushPerSec: { ok_type: 1, "has space and /path": 2, evil: "x" },
    });
    expect(cleaned).not.toHaveProperty("secret");
    expect(cleaned?.pushPerSec).toEqual({ ok_type: 1 });
  });
});

describe("crash.log append", () => {
  function logTo() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "crash-samples-"));
    dirs.push(dir);
    return { dir, write: createCrashLog({ directory: () => dir, appVersion: "0.1.9" }) };
  }

  it("writes validated samples in a small record", () => {
    const { dir, write } = logTo();
    const samples = Array.from({ length: 12 }, (_, i) => ({ ...good, t: good.t + i }));
    expect(write({ event: "renderer-samples", windowId: 1, samples })).toBe(true);
    const text = readFileSync(path.join(dir, "crash.log"), "utf8");
    const record = JSON.parse(text);
    expect(record.event).toBe("renderer-samples");
    expect(record.samples).toHaveLength(12);
    expect(Buffer.byteLength(text)).toBeLessThan(20 * 1024);
  });

  it("drops unvalidated content from samples (negative control)", () => {
    const { dir, write } = logTo();
    write({
      event: "renderer-samples",
      samples: [{ ...good, url: "https://private.example/x" }, { nonsense: true }, "text"],
    });
    const text = readFileSync(path.join(dir, "crash.log"), "utf8");
    expect(text).not.toContain("private.example");
    expect(JSON.parse(text).samples).toHaveLength(1);
  });

  it("ignores samples on other events and unknown events", () => {
    const { dir, write } = logTo();
    expect(write({ event: "close", samples: [good] })).toBe(true);
    expect(JSON.parse(readFileSync(path.join(dir, "crash.log"), "utf8")).samples).toBeUndefined();
    expect(write({ event: "not-an-event", samples: [good] })).toBe(false);
    expect(existsSync(path.join(dir, "crash.log"))).toBe(true);
  });
});
