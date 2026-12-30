import { expect, test, vi } from "vitest";
import {
  createNativeStreamDelivery,
  NATIVE_STREAM_PROFILES,
  type NativeStreamSourceStart,
} from "./stream-delivery.js";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";

const binding = { sessionId: "s", grantId: "g", generation: 1 };
const request = (type: string, stream: number, extra: object = {}) => ({
  type: `lyre.native.stream.${type}`,
  ...binding,
  stream,
  ...extra,
});
const picture = (size: number): AndroidVideoAccessUnit => ({
  codec: "avc1.42c02a",
  format: "annex-b",
  width: 100,
  height: 200,
  bytes: new Uint8Array(size),
  keyframe: true,
  sequence: 0,
  timestampUs: 1,
  timestampOrigin: "host-arrival",
  discontinuity: false,
  configurationGeneration: 1,
});

function fixture(supported = true) {
  const sent: (string | Uint8Array)[] = [];
  let allowed = true;
  let input: NativeStreamSourceStart | undefined;
  const stop = vi.fn();
  const denied = vi.fn();
  const delivery = createNativeStreamDelivery({
    binding,
    route: "lan",
    start: async (value) => {
      input = value;
      return supported ? { stop, done: new Promise<void>(() => {}) } : null;
    },
    authorized: () => allowed,
    send: (data) => void sent.push(data),
    denied,
  });
  return {
    delivery,
    sent,
    stop,
    denied,
    revoke: () => (allowed = false),
    input: () => input!,
    records: () => sent.filter((data) => typeof data !== "string"),
    states: () =>
      sent
        .filter((data): data is string => typeof data === "string")
        .map((data) => JSON.parse(data).state),
  };
}

test("pictures are sent only for a started stream and stop with it", async () => {
  const f = fixture();
  f.delivery.request(request("start", 1));
  await vi.waitFor(() => expect(f.states()).toEqual(["started"]));
  await f.input().deliver(picture(10), f.input().signal);
  await vi.waitFor(() => expect(f.records()).toHaveLength(1));
  f.delivery.request(request("stop", 1));
  expect(f.stop).toHaveBeenCalled();
  expect(f.input().signal.aborted).toBe(true);
  await expect(f.input().deliver(picture(10), f.input().signal)).rejects.toThrow(
    "NATIVE_SESSION_STALE",
  );
  expect(f.records()).toHaveLength(1);
});

test("lost authority sends nothing more and closes the connection", async () => {
  const f = fixture();
  f.delivery.request(request("start", 1));
  await vi.waitFor(() => expect(f.states()).toEqual(["started"]));
  f.revoke();
  await expect(f.input().deliver(picture(10), f.input().signal)).rejects.toThrow(
    "NATIVE_SESSION_STALE",
  );
  expect(f.records()).toHaveLength(0);
  expect(f.denied).toHaveBeenCalled();
  expect(f.stop).toHaveBeenCalled();
});

test("an unread window makes the encoder wait until the viewer acknowledges", async () => {
  const f = fixture();
  f.delivery.request(request("start", 1));
  await vi.waitFor(() => expect(f.states()).toEqual(["started"]));
  const size = NATIVE_STREAM_PROFILES.lan.windowBytes + 1;
  let delivered = false;
  const waiting = f
    .input()
    .deliver(picture(size), f.input().signal)
    .then(() => (delivered = true));
  await vi.waitFor(() => expect(f.records().length).toBeGreaterThan(0));
  expect(delivered).toBe(false);
  f.delivery.request(request("ack", 1, { bytes: size + 20 }));
  await waiting;
  expect(delivered).toBe(true);
  // The acknowledgement matched what was sent, so the stream is still up.
  expect(f.stop).not.toHaveBeenCalled();
  expect(f.states()).toEqual(["started"]);
  f.delivery.close();
});

test("foreign sessions and reused stream numbers are refused", () => {
  const f = fixture();
  expect(() => f.delivery.request({ ...request("start", 1), sessionId: "other" })).toThrow(
    "NATIVE_SESSION_STALE",
  );
  f.delivery.request(request("start", 2));
  expect(() => f.delivery.request(request("start", 2))).toThrow("NATIVE_SESSION_STALE");
  f.delivery.close();
});

test("a preview without video says so and keeps the session", async () => {
  const f = fixture(false);
  f.delivery.request(request("start", 1));
  await vi.waitFor(() => expect(f.states()).toEqual(["unavailable"]));
  expect(f.denied).not.toHaveBeenCalled();
});
