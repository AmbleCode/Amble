import { expect, test, vi } from "vitest";
import { createXCTestCapture, createXCTestElements, preferHelperFrames } from "./xctest-capture.js";

const token = "a".repeat(64);
const simulatorId = "123e4567-e89b-12d3-a456-426614174000";

function png(width = 2, height = 3) {
  const bytes = new Uint8Array(33);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}
const missing = () => Promise.reject(Object.assign(new Error("missing"), { code: "ENOENT" }));

/** A helper that answers each request through `reply`; undefined means no answer yet. */
function helper(reply: (sequence: number, reads: number) => object | undefined) {
  const requests: number[] = [];
  let reads = 0;
  const filesystem = {
    writeAtomic: vi.fn(async (name: string, contents: string) => {
      expect(name).toBe("capture-request.json");
      const request = JSON.parse(contents) as { token: string; sequence: number };
      expect(request.token).toBe(token);
      requests.push(request.sequence);
      reads = 0;
    }),
    read: vi.fn(async (name: string) => {
      expect(name).toBe("capture-response.json");
      const value = reply(requests.at(-1)!, ++reads);
      return value ? JSON.stringify(value) : missing();
    }),
    readFrame: vi.fn(async () => png()),
  };
  return { filesystem, requests };
}
function capture(
  filesystem: ReturnType<typeof helper>["filesystem"],
  extra: { busy?: () => boolean; signal?: AbortSignal; timeoutMs?: number } = {},
) {
  return createXCTestCapture({
    filesystem,
    token,
    signal: extra.signal ?? new AbortController().signal,
    busy: extra.busy ?? (() => false),
    timeoutMs: extra.timeoutMs ?? 200,
    pollMs: 1,
  });
}
const live = () => new AbortController().signal;

test("returns the helper frame after ignoring a missing and an abandoned answer", async () => {
  const f = helper((sequence, reads) => {
    if (reads === 1) return undefined;
    if (reads === 2) return { token, sequence: sequence - 1, ok: true };
    return { token, sequence, ok: true };
  });
  await expect(capture(f.filesystem)(live())).resolves.toEqual(png());
  expect(f.filesystem.readFrame).toHaveBeenCalledTimes(1);
});

test("asks one frame at a time", async () => {
  const f = helper((sequence, reads) => (reads > 3 ? { token, sequence, ok: true } : undefined));
  const frames = capture(f.filesystem);
  await Promise.all([frames(live()), frames(live())]);
  expect(f.requests).toEqual([1, 2]);
});

test.each([
  ["another token", (sequence: number) => ({ token: "b".repeat(64), sequence, ok: true })],
  ["a refusal", (sequence: number) => ({ token, sequence, ok: false })],
  ["a future answer", (sequence: number) => ({ token, sequence: sequence + 1, ok: true })],
  ["no answer", () => undefined],
])("never reads a frame after %s, and stops asking after three failures", async (_, reply) => {
  const f = helper(reply);
  const frames = capture(f.filesystem, { timeoutMs: 5 });
  for (let attempt = 0; attempt < 5; attempt += 1)
    await expect(frames(live())).resolves.toBeUndefined();
  expect(f.filesystem.readFrame).not.toHaveBeenCalled();
  expect(f.requests).toEqual([1, 2, 3]);
});

test("asks nothing while input occupies the helper or after authority ends", async () => {
  const f = helper((sequence) => ({ token, sequence, ok: true }));
  await expect(capture(f.filesystem, { busy: () => true })(live())).resolves.toBeUndefined();
  const ended = new AbortController();
  ended.abort();
  await expect(capture(f.filesystem)(ended.signal)).resolves.toBeUndefined();
  await expect(capture(f.filesystem, { signal: ended.signal })(live())).resolves.toBeUndefined();
  expect(f.filesystem.writeAtomic).not.toHaveBeenCalled();
});

test("drops a frame when the viewer is revoked while it is being read", async () => {
  const viewer = new AbortController();
  const f = helper((sequence) => ({ token, sequence, ok: true }));
  f.filesystem.readFrame.mockImplementation(async () => {
    viewer.abort();
    return png();
  });
  await expect(capture(f.filesystem)(viewer.signal)).resolves.toBeUndefined();
});

test("keeps using the helper when input made a capture time out", async () => {
  let typing = false;
  let answer = false;
  const f = helper((sequence) => {
    if (!answer) typing = true;
    return answer ? { token, sequence, ok: true } : undefined;
  });
  const frames = capture(f.filesystem, { busy: () => typing, timeoutMs: 5 });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    typing = false;
    await expect(frames(live())).resolves.toBeUndefined();
  }
  typing = false;
  answer = true;
  await expect(frames(live())).resolves.toEqual(png());
});

test("falls back to simctl only for another simulator or no helper frame", async () => {
  const fallback = { exitCode: 0, bytes: png(9, 9) };
  const operations = { screenshot: vi.fn(async () => fallback) };
  const frames = vi.fn(async () => png(2, 3) as Uint8Array | undefined);
  const preferred = preferHelperFrames(operations, simulatorId, frames);
  const options = { signal: live(), timeoutMs: 100, width: 2, height: 3 };
  await expect(preferred.screenshot(simulatorId, options)).resolves.toEqual({
    exitCode: 0,
    bytes: png(2, 3),
  });
  expect(operations.screenshot).not.toHaveBeenCalled();
  // The helper's frame is the screen's real shape, even when it was not the one asked for.
  await expect(
    preferred.screenshot(simulatorId, { ...options, width: 3, height: 2 }),
  ).resolves.toEqual({ exitCode: 0, bytes: png(2, 3) });
  frames.mockResolvedValueOnce(undefined);
  await expect(preferred.screenshot(simulatorId, options)).resolves.toBe(fallback);
  frames.mockClear();
  await expect(preferred.screenshot("other", options)).resolves.toBe(fallback);
  expect(frames).not.toHaveBeenCalled();
  expect(preferHelperFrames(operations, simulatorId, undefined)).toBe(operations);
});

test("elements: asks the helper and returns its answer", async () => {
  const reply = { token, sequence: 1, ok: true, width: 10, height: 20, elements: [] };
  const filesystem = {
    writeAtomic: vi.fn(async (name: string) => {
      expect(name).toBe("elements-request.json");
    }),
    read: vi.fn(async (name: string) => {
      expect(name).toBe("elements-response.json");
      return JSON.stringify(reply);
    }),
  };
  const elements = createXCTestElements({
    filesystem,
    token,
    signal: new AbortController().signal,
    busy: () => false,
    pollMs: 1,
  });
  await expect(elements(live())).resolves.toMatchObject({ width: 10, height: 20 });
});

test("elements: refuses while an input action holds the helper", async () => {
  const elements = createXCTestElements({
    filesystem: { writeAtomic: vi.fn(), read: vi.fn() },
    token,
    signal: new AbortController().signal,
    busy: () => true,
  });
  await expect(elements(live())).rejects.toThrow("IOS_XCTEST_ELEMENTS_BUSY");
});
