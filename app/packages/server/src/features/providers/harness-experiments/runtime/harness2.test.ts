import { describe, expect, test, vi } from "vitest";
import { HarnessEvidenceAdaptation, type HarnessExperimentBinding } from "./index.js";
import { BASELINE_PROFILE, sourceFromRead } from "./profiles.js";
import { selectHarness2Profile } from "./harness2.js";

const profile = (bytesPerSource: number, excerpt = "head") => ({
  text: JSON.stringify({ version: 1, bytesPerSource, excerpt }),
});
const sources = () =>
  Array.from(
    { length: 6 },
    (_, index) =>
      sourceFromRead(
        `${index}`,
        `src/${index}.ts`,
        "x".repeat(2000) + "retainKey" + "y".repeat(3000) + "retainKey",
      )!,
  );

describe("separate Harness² layout experiment", () => {
  test("probes independent general/task lenses and combines supported profile fields", async () => {
    const propose = vi
      .fn()
      .mockResolvedValueOnce(profile(1024))
      .mockResolvedValueOnce(profile(4096, "head-tail"));
    const record = vi.fn();
    const selected = await selectHarness2Profile({
      sources: sources(),
      terms: ["retainKey"],
      propose,
      record,
    });
    expect(selected).toEqual({ version: 1, bytesPerSource: 1024, excerpt: "head-tail" });
    expect(propose).toHaveBeenCalledTimes(2);
    expect(propose.mock.calls[0]![0]).toContain("INV lens");
    expect(propose.mock.calls[1]![0]).toContain("DOM lens");
    for (const [prompt] of propose.mock.calls) {
      expect(prompt).not.toContain("retainKey");
      expect(prompt).not.toContain("src/");
      expect(prompt).toContain('"baselineTermCoverage":1');
    }
    expect(record.mock.calls.map(([round]) => round)).toEqual([
      expect.objectContaining({
        candidate: 1,
        parent: null,
        result: "no-improvement",
        termCoverage: 0,
      }),
      expect.objectContaining({
        candidate: 2,
        parent: null,
        result: "no-improvement",
        coverage: 2,
      }),
      expect.objectContaining({
        candidate: 3,
        parent: 1,
        result: "selected",
        coverage: 6,
        termCoverage: 1,
      }),
      expect.objectContaining({ candidate: 4, parent: 1, result: "no-improvement" }),
    ]);
  });

  test("compares both lenses even when the first already improves retention", async () => {
    const propose = vi.fn().mockResolvedValue(profile(1024, "head-tail"));
    const record = vi.fn();
    const selected = await selectHarness2Profile({
      sources: sources(),
      terms: [],
      propose,
      record,
    });
    expect(selected?.bytesPerSource).toBe(1024);
    expect(propose).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalledTimes(2);
  });

  test.each([
    { text: "KEEP_BASE" },
    { text: '{"version":1,"bytesPerSource":1024,"excerpt":"head","code":"run()"}' },
    { ...profile(1024), toolCalls: [{ name: "write_file" }] },
  ])("keeps the baseline for abstention or unsafe proposals: %j", async (result) => {
    const propose = vi.fn().mockResolvedValue(result);
    expect(
      await selectHarness2Profile({
        sources: sources(),
        terms: ["retainKey"],
        propose,
        record: vi.fn(),
      }),
    ).toBeNull();
    expect(propose).toHaveBeenCalledTimes(2);
  });

  test("a failed second proposal discards partial selection", async () => {
    const propose = vi
      .fn()
      .mockResolvedValueOnce(profile(1024, "head-tail"))
      .mockResolvedValueOnce(null);
    expect(
      await selectHarness2Profile({ sources: sources(), terms: [], propose, record: vi.fn() }),
    ).toBeNull();
  });

  test("actual runtime selects Harness² only through host binding and caps repeated prepare", async () => {
    const binding: HarnessExperimentBinding = {
      version: 1,
      harness: "harness2",
      signal: new AbortController().signal,
      assertCurrent() {},
      report: vi.fn(),
    };
    const runtime = new HarnessEvidenceAdaptation(
      binding,
      "fixed-provider",
      "fixed-model",
      new AbortController().signal,
      "Find retainKey",
    );
    for (const source of sources()) runtime.observeRead(source.callId, source.path, source.content);
    const propose = vi
      .fn()
      .mockResolvedValueOnce(profile(1024))
      .mockResolvedValueOnce(profile(4096, "head-tail"));
    const packet = await runtime.prepare(propose);
    expect(await runtime.prepare(propose)).toBe(packet);
    expect(propose).toHaveBeenCalledTimes(2);
    await runtime.finish();
    expect(runtime.snapshot()).toMatchObject({
      outcome: "selected",
      selectedCoverage: 6,
      selectedTermCoverage: 1,
      extraCalls: 2,
      taskQuality: "not-measured",
    });
    expect(packet).toContain('"tail":');
  });

  test("opt-out between lenses prevents the second call and candidate delivery", async () => {
    const controller = new AbortController();
    const binding: HarnessExperimentBinding = {
      version: 1,
      harness: "harness2",
      signal: controller.signal,
      assertCurrent() {},
      report: vi.fn(),
    };
    const runtime = new HarnessEvidenceAdaptation(
      binding,
      "provider",
      "model",
      new AbortController().signal,
    );
    for (const source of sources()) runtime.observeRead(source.callId, source.path, source.content);
    const propose = vi.fn(async () => {
      controller.abort();
      return profile(1024);
    });
    await expect(runtime.prepare(propose)).rejects.toThrow("HARNESS_CONSENT_OR_TURN_ENDED");
    expect(propose).toHaveBeenCalledTimes(1);
    expect(runtime.snapshot().selectedProfile).toEqual(BASELINE_PROFILE);
  });
});
