import { afterEach, expect, test, vi } from "vitest";
import { DictationSession } from "./client/session";
import type { Action, Snapshot } from "./shared/contracts";
const empty: Snapshot = {
  enabled: true,
  runtimeConfigured: true,
  installed: ["tiny"],
  operation: null,
  code: null,
};
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
afterEach(() => vi.useRealTimers());
function fixture() {
  const start = vi.fn(async () => {});
  const stop = vi.fn(async () => {});
  const call = vi.fn(async (_action: Action): Promise<Snapshot> => empty);
  let next = 0;
  const session = new DictationSession({ start, stop, call, createId: () => `capture-${++next}` });
  return { session, start, stop, call };
}
test("capture is explicit, RPC begins only after stop, chunks fit 32KiB and language survives", async () => {
  const f = fixture();
  expect(f.start).not.toHaveBeenCalled();
  await f.session.start("tiny", "uk");
  f.session.segment(Buffer.alloc(96_000).toString("base64"));
  expect(f.call).not.toHaveBeenCalled();
  await f.session.finish();
  expect(f.call.mock.calls[0][0]).toMatchObject({ kind: "begin", language: "uk", model: "tiny" });
  const chunks = f.call.mock.calls
    .map(([value]) => value)
    .filter((value) => value.kind === "chunk");
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.every((value) => value.pcm.length <= 32_768)).toBe(true);
  expect(f.call.mock.calls.at(-1)?.[0].kind).toBe("transcribe");
  await f.session.dispose();
});
test("cancel/dispose suppress late transcripts and preserve the edited draft", async () => {
  const f = fixture();
  const held = deferred<Snapshot>();
  f.call.mockImplementation(async (value) => (value.kind === "transcribe" ? held.promise : empty));
  f.session.setText("Keep this draft");
  await f.session.start("base", "auto");
  f.session.segment("AAAAAA==");
  const finishing = f.session.finish();
  await vi.waitFor(() => expect(f.call.mock.calls.at(-1)?.[0].kind).toBe("transcribe"));
  await f.session.cancel();
  held.resolve({ ...empty, transcript: "wrong host" });
  await finishing;
  expect(f.session.getSnapshot().text).toBe("Keep this draft");
  await f.session.dispose();
});
test("late begin acknowledgement is canceled again so no upload survives a host switch", async () => {
  const f = fixture();
  const held = deferred<Snapshot>();
  f.call.mockImplementation(async (value) => (value.kind === "begin" ? held.promise : empty));
  await f.session.start("tiny", "auto");
  f.session.segment("AAAAAA==");
  const finishing = f.session.finish();
  await vi.waitFor(() => expect(f.call).toHaveBeenCalled());
  await f.session.cancel();
  held.resolve(empty);
  await finishing;
  expect(f.call.mock.calls.filter(([action]) => action.kind === "cancel")).toHaveLength(2);
  expect(f.call.mock.calls.some(([action]) => action.kind === "transcribe")).toBe(false);
});
test("final stop segments are included; duplicate finish cannot upload twice; edits append", async () => {
  const f = fixture();
  const held = deferred<void>();
  f.stop.mockImplementationOnce(async () => {
    f.session.segment("AAAAAA==");
    await held.promise;
  });
  f.call.mockImplementation(async (value) =>
    value.kind === "transcribe" ? { ...empty, transcript: "Привіт" } : empty,
  );
  await f.session.start("tiny", "auto");
  const finishing = f.session.finish();
  await f.session.finish();
  f.session.setText("A draft edited during recognition");
  held.resolve();
  await finishing;
  expect(f.call.mock.calls.filter(([action]) => action.kind === "begin")).toHaveLength(1);
  expect(f.session.getSnapshot().text).toBe("A draft edited during recognition\nПривіт");
  await f.session.dispose();
});
test("cancel during microphone permission does not permit a second overlapping start", async () => {
  const f = fixture();
  const held = deferred<void>();
  f.start.mockImplementationOnce(() => held.promise);
  const starting = f.session.start("tiny", "auto");
  await f.session.cancel();
  await f.session.start("tiny", "auto");
  expect(f.start).toHaveBeenCalledTimes(1);
  held.resolve();
  await starting;
  expect(f.session.getSnapshot().phase).toBe("idle");
  expect(f.stop).toHaveBeenCalled();
  await f.session.dispose();
});
test("effect replay reactivates without reviving retired work or removing newer subscribers", async () => {
  const f = fixture();
  await f.session.start("tiny", "auto");
  f.session.segment("AAAAAA==");
  const retiring = f.session.dispose();
  f.session.activate();
  const observer = vi.fn();
  const remove = f.session.subscribe(observer);
  await retiring;
  await f.session.start("tiny", "auto");
  expect(f.session.getSnapshot().phase).toBe("recording");
  expect(f.session.getSnapshot().bytes).toBe(0);
  expect(observer).toHaveBeenCalled();
  expect(f.call.mock.calls.some(([action]) => action.kind === "begin")).toBe(false);
  remove();
  await f.session.dispose();
});
test("audio limit stops recording and discards bytes; thirty-second timer finishes explicitly started capture", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await f.session.start("tiny", "auto");
  for (let i = 0; i < 10; i++) f.session.segment(Buffer.alloc(128_000).toString("base64"));
  await vi.waitFor(() => expect(f.session.getSnapshot().code).toBe("WHISPER_AUDIO_LIMIT"));
  expect(f.session.getSnapshot().bytes).toBe(0);
  expect(f.call.mock.calls.some(([a]) => a.kind === "begin")).toBe(false);
  await f.session.start("tiny", "auto");
  f.session.segment("AAAAAA==");
  await vi.advanceTimersByTimeAsync(30_000);
  expect(f.call.mock.calls.some(([a]) => a.kind === "transcribe")).toBe(true);
  await f.session.dispose();
});
