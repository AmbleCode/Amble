import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { BotCapabilityPolicy, BotsRequest, BotsResult } from "@getpaseo/protocol/bots";
import { sendCapabilityDefaults } from "./capability-defaults";

const on: BotCapabilityPolicy = {
  research: true,
  memory: true,
  connectedApps: true,
  learning: true,
};
const off: BotCapabilityPolicy = {
  research: false,
  memory: false,
  connectedApps: false,
  learning: false,
};

/** A computer several devices can reach. */
function computer(initial: BotCapabilityPolicy | null = null) {
  const state = { policy: initial, down: false, writes: 0 };
  const request = async (input: BotsRequest): Promise<BotsResult> => {
    if (state.down) throw new Error("offline");
    if (input.action === "set_capability_defaults") {
      state.policy = input.policy;
      state.writes += 1;
    }
    return { type: "capability_defaults", policy: state.policy };
  };
  return { state, request };
}
function device(host: ReturnType<typeof computer>, initial?: BotCapabilityPolicy) {
  let policy = initial;
  let sent: BotCapabilityPolicy | null = null;
  let connected = true;
  const listeners = new Set<() => void>();
  return {
    connect: () =>
      sendCapabilityDefaults({
        source: {
          getSnapshot: () => ({ ready: true, data: { policy } }),
          subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
        },
        current: () => connected,
        request: host.request,
        loadSent: async () => sent,
        saveSent: async (next) => {
          sent = next;
        },
      }),
    choose: (next: BotCapabilityPolicy) => {
      policy = next;
      for (const listener of listeners) listener();
    },
    setConnected: (value: boolean) => {
      connected = value;
    },
  };
}
const settle = () => vi.advanceTimersByTimeAsync(1);
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("a computer with no defaults takes this device's, then each change", async () => {
  const host = computer();
  const phone = device(host, on);
  phone.connect();
  await settle();
  expect(host.state.policy).toEqual(on);
  phone.choose(off);
  await settle();
  expect(host.state.policy).toEqual(off);
  expect(host.state.writes).toBe(2);
});

test("a second device never replaces them by connecting, only by a change of its own", async () => {
  const host = computer(on);
  const tablet = device(host, off);
  tablet.connect();
  await settle();
  expect(host.state.policy).toEqual(on);
  tablet.choose({ ...off, memory: true });
  await settle();
  expect(host.state.policy).toEqual({ ...off, memory: true });
});

test("a change made while the computer was away goes up on the next connection", async () => {
  const host = computer();
  const phone = device(host, on);
  const stop = phone.connect();
  await settle();
  stop();
  phone.choose(off);
  await settle();
  expect(host.state.policy).toEqual(on);
  phone.connect();
  await settle();
  expect(host.state.policy).toEqual(off);
});

test("a failed send is tried again, and nothing goes to a connection that ended", async () => {
  const host = computer();
  host.state.down = true;
  const phone = device(host, on);
  phone.connect();
  await settle();
  host.state.down = false;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(host.state.policy).toEqual(on);
  phone.setConnected(false);
  phone.choose(off);
  await settle();
  expect(host.state.policy).toEqual(on);
});

test("a device that never chose defaults sends nothing", async () => {
  const host = computer();
  device(host).connect();
  await settle();
  expect(host.state.writes).toBe(0);
});
