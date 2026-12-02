import { afterEach, expect, test, vi } from "vitest";
import { createFlutterMachine } from "./flutter-machine.js";
afterEach(() => vi.useRealTimers());
const bytes = (text: string) => new TextEncoder().encode(text);
function fixture() {
  const send = vi.fn(),
    event = vi.fn(),
    output = vi.fn(),
    failed = vi.fn();
  return {
    send,
    event,
    output,
    failed,
    machine: createFlutterMachine({ send, event, output, failed }),
  };
}
test("parses split UTF-8 and bracketed lines without accepting ordinary output as events", () => {
  const f = fixture();
  const data = bytes('ordinary text\n[{"event":"app.log","params":{"log":"café"}}]\n');
  for (const byte of data) f.machine.push(Uint8Array.of(byte));
  expect(f.event).toHaveBeenCalledExactlyOnceWith({ event: "app.log", params: { log: "café" } });
  expect(f.output).toHaveBeenCalledWith("ordinary text");
  expect(f.failed).not.toHaveBeenCalled();
});
test("correlates unique requests and ignores duplicate or unknown responses", async () => {
  const f = fixture();
  const first = f.machine.request("app.restart", { appId: "owned" }, new AbortController().signal);
  const second = f.machine.request("app.stop", { appId: "owned" }, new AbortController().signal);
  const ids = f.send.mock.calls.map(([line]) => JSON.parse(line)[0].id);
  expect(new Set(ids).size).toBe(2);
  f.machine.push(
    bytes(
      JSON.stringify([
        { id: ids[1], result: true },
        { id: 999, result: true },
        { id: ids[0], result: { code: 0 } },
        { id: ids[0], result: false },
      ]) + "\n",
    ),
  );
  await expect(first).resolves.toEqual({ code: 0 });
  await expect(second).resolves.toBe(true);
  expect(f.machine.pendingCount).toBe(0);
});
test("timeouts, cancellation and disposal reject and forget pending requests", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const timed = f.machine.request("app.stop", {}, new AbortController().signal, 10);
  const rejection = expect(timed).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(11);
  await rejection;
  const controller = new AbortController();
  const cancelled = f.machine.request("app.stop", {}, controller.signal);
  controller.abort();
  await expect(cancelled).rejects.toThrow();
  const disposed = f.machine.request("app.stop", {}, new AbortController().signal);
  f.machine.dispose();
  await expect(disposed).rejects.toThrow();
  expect(f.machine.pendingCount).toBe(0);
});
test("bounds protocol buffering and pending work", async () => {
  const f = fixture();
  const requests = Array.from({ length: 8 }, () =>
    f.machine.request("app.stop", {}, new AbortController().signal).catch(() => undefined),
  );
  await expect(f.machine.request("app.stop", {}, new AbortController().signal)).rejects.toThrow(
    "NATIVE_PREVIEW_BUSY",
  );
  f.machine.push(bytes("x".repeat(256 * 1024 + 1)));
  expect(f.failed).toHaveBeenCalledOnce();
  await Promise.all(requests);
  expect(f.machine.pendingCount).toBe(0);
});
test("distinguishes acknowledged rejection from unacknowledged timeout and transport failure", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const rejected = f.machine.request("app.restart", {}, new AbortController().signal);
  const rejectedCheck = expect(rejected).rejects.toMatchObject({ kind: "rejected" });
  f.machine.push(
    bytes(
      JSON.stringify([{ id: JSON.parse(f.send.mock.calls[0]![0])[0].id, error: "not forwarded" }]) +
        "\n",
    ),
  );
  await rejectedCheck;
  const timed = f.machine.request("app.restart", {}, new AbortController().signal, 10);
  const timedCheck = expect(timed).rejects.toMatchObject({ kind: "timeout" });
  await vi.advanceTimersByTimeAsync(11);
  await timedCheck;
  const closed = f.machine.request("app.restart", {}, new AbortController().signal);
  const closedCheck = expect(closed).rejects.toMatchObject({ kind: "transport" });
  f.machine.dispose();
  await closedCheck;
});
