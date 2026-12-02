import { describe, expect, it, vi } from "vitest";
import { SongRunReflectionRequestSchema } from "@getpaseo/protocol/song-run-reflection";
import { DEFAULT_RUN_REFLECTION_CONFIG } from "./contracts.js";
import {
  createBotsRunReflectionRpc,
  describeReflectionSettings,
  type ReflectionSettingsRecord,
} from "./settings.js";

function fixture(initial?: ReflectionSettingsRecord) {
  let record = initial;
  const write = vi.fn((next: ReflectionSettingsRecord) => {
    record = next;
  });
  const rpc = createBotsRunReflectionRpc({ read: () => record, write });
  return { rpc, write, current: () => record };
}
const owner = { ownerAllowed: () => true };

describe("run reflection owner setting", () => {
  it("is off by default and reports the defaults", async () => {
    const { rpc, write } = fixture();
    const result = await rpc.execute(owner, { action: "get" });
    expect(result.enabled).toBe(false);
    expect(result.thresholds).toEqual(result.defaults);
    expect(result.defaults.minToolCalls).toBe(DEFAULT_RUN_REFLECTION_CONFIG.minToolCalls);
    expect(write).not.toHaveBeenCalled();
  });

  it("turns on and persists, keeping unrelated saved thresholds", async () => {
    const { rpc, current } = fixture({ minToolCalls: 12 });
    const result = await rpc.execute(owner, { action: "set", enabled: true });
    expect(result.enabled).toBe(true);
    expect(result.thresholds.minToolCalls).toBe(12);
    expect(current()).toEqual({ enabled: true, minToolCalls: 12 });
    expect((await rpc.execute(owner, { action: "set", enabled: false })).enabled).toBe(false);
  });

  it("merges partial thresholds and can reset them to the defaults", async () => {
    const { rpc, current } = fixture({ enabled: true, minToolCalls: 12 });
    await rpc.execute(owner, { action: "set", thresholds: { maxPerDayTotal: 3 } });
    expect(current()).toEqual({ enabled: true, minToolCalls: 12, maxPerDayTotal: 3 });
    const reset = await rpc.execute(owner, { action: "set", resetThresholds: true });
    expect(current()).toEqual({ enabled: true });
    expect(reset.thresholds).toEqual(reset.defaults);
  });

  it("rejects a non-owner before parsing the payload or touching the store", async () => {
    const { rpc, write } = fixture();
    const parse = vi.spyOn(SongRunReflectionRequestSchema, "safeParse");
    await expect(
      rpc.execute({ ownerAllowed: () => false }, { action: "set", enabled: true }),
    ).rejects.toThrow("SONG_RUN_REFLECTION_DENIED");
    expect(parse).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  it("rechecks owner authority right before the write", async () => {
    const { rpc, write } = fixture();
    let calls = 0;
    await expect(
      rpc.execute({ ownerAllowed: () => ++calls < 2 }, { action: "set", enabled: true }),
    ).rejects.toThrow("SONG_RUN_REFLECTION_DENIED");
    expect(write).not.toHaveBeenCalled();
  });

  it.each([
    { action: "set", thresholds: { minGapBetweenBotMs: 60_000 } },
    { action: "set", thresholds: { minToolCalls: 0 } },
    { action: "set", thresholds: { maxPerDayTotal: 1000 } },
    { action: "set", thresholds: { maxPromptChars: 5 } },
    { action: "set", enabled: "yes" },
    { action: "approve" },
    { action: "get", extra: true },
    "junk",
  ])("rejects an invalid request %j", async (request) => {
    const { rpc, write } = fixture();
    await expect(rpc.execute(owner, request)).rejects.toThrow("SONG_RUN_REFLECTION_INVALID");
    expect(write).not.toHaveBeenCalled();
  });

  it("reports a failed write as unavailable and does not claim success", async () => {
    const rpc = createBotsRunReflectionRpc({
      read: () => undefined,
      write: () => {
        throw new Error("disk full");
      },
    });
    await expect(rpc.execute(owner, { action: "set", enabled: true })).rejects.toThrow(
      "SONG_RUN_REFLECTION_UNAVAILABLE",
    );
  });

  it("clamps a stored out-of-range value when describing it", () => {
    const view = describeReflectionSettings({ enabled: true, minGapBetweenBotMs: 1_000 });
    expect(view.thresholds.minGapBetweenBotMs).toBe(15 * 60_000);
  });

  it("exposes no approve, publish or install operation", () => {
    expect(Object.keys(fixture().rpc)).toEqual(["execute"]);
  });
});
