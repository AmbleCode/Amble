import { describe, expect, test, vi } from "vitest";
import { createStillCapture, type StillSource } from "./still-capture.js";

const input = { sourceId: "screen:0", maxWidth: 1568, maxHeight: 980, quality: 70 };

function source(overrides: Partial<StillSource["thumbnail"]> = {}, displayId = "42"): StillSource {
  return {
    id: "screen:42:0",
    display_id: displayId,
    thumbnail: {
      isEmpty: () => false,
      getSize: () => ({ width: 1568, height: 980 }),
      toJPEG: () => new Uint8Array([1, 2, 3]),
      ...overrides,
    },
  };
}

function capture(
  options: {
    sources?: StillSource[] | Error;
    displayId?: string | undefined;
    permission?: "granted" | "denied" | "unknown";
  } = {},
) {
  const getSources = vi.fn(async () => {
    if (options.sources instanceof Error) throw options.sources;
    return options.sources ?? [source()];
  });
  const run = createStillCapture({
    getSources,
    displayIdFor: () => ("displayId" in options ? options.displayId : "42"),
    screenPermission: () => options.permission ?? "granted",
    nowMs: () => 99,
  });
  return { run, getSources };
}

describe("native still capture", () => {
  test("returns a base64 JPEG with the real size for the matching display", async () => {
    const { run, getSources } = capture();
    expect(await run(input)).toEqual({
      status: "image",
      format: "jpeg",
      base64: "AQID",
      width: 1568,
      height: 980,
      capturedAtMs: 99,
    });
    expect(getSources).toHaveBeenCalledWith({
      types: ["screen"],
      thumbnailSize: { width: 1568, height: 980 },
    });
  });

  test("uses only the screen whose display id the host resolved, never another monitor", async () => {
    const { run } = capture({
      sources: [source({}, "7"), source({ toJPEG: () => new Uint8Array([9]) }, "42")],
    });
    expect(await run(input)).toMatchObject({ status: "image", base64: "CQ==" });
    expect(await capture({ sources: [source({}, "7")] }).run(input)).toEqual({
      status: "unavailable",
      reason: "no-source",
    });
  });

  test("an id that is not a native screen never reaches the OS", async () => {
    const { run, getSources } = capture({ displayId: undefined });
    expect(await run(input)).toEqual({ status: "unavailable", reason: "no-source" });
    expect(getSources).not.toHaveBeenCalled();
  });

  test("reports a denied Screen Recording permission before capturing anything", async () => {
    const { run, getSources } = capture({ permission: "denied" });
    expect(await run(input)).toEqual({ status: "unavailable", reason: "permission" });
    expect(getSources).not.toHaveBeenCalled();
  });

  test("an empty thumbnail is a permission or capture problem, never an image", async () => {
    const empty = source({ isEmpty: () => true });
    expect(await capture({ sources: [empty], permission: "unknown" }).run(input)).toEqual({
      status: "unavailable",
      reason: "permission",
    });
    expect(await capture({ sources: [empty] }).run(input)).toEqual({
      status: "unavailable",
      reason: "failed",
    });
  });

  test("turns OS errors, zero sizes and empty encodes into typed failures", async () => {
    expect(await capture({ sources: new Error("os") }).run(input)).toEqual({
      status: "unavailable",
      reason: "failed",
    });
    expect(
      await capture({ sources: [source({ getSize: () => ({ width: 0, height: 0 }) })] }).run(input),
    ).toEqual({
      status: "unavailable",
      reason: "failed",
    });
    expect(
      await capture({ sources: [source({ toJPEG: () => new Uint8Array() })] }).run(input),
    ).toEqual({
      status: "unavailable",
      reason: "failed",
    });
    expect(
      await capture({
        sources: [
          source({
            toJPEG: () => {
              throw new Error("encode");
            },
          }),
        ],
      }).run(input),
    ).toEqual({ status: "unavailable", reason: "failed" });
  });
});
