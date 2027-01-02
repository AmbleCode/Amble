import { afterEach, expect, test, vi } from "vitest";
import { openDiscoveredOwnerChannel } from "./index.js";
import type { OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";

const identity = { serverId: "saved-host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const relay = { ...identity, relayEndpoint: "relay.example.test:443", relayUseTls: true };
const host = { address: "192.168.1.20", port: 6792, transport: "http" };
const channel = () => ({ close: vi.fn() });

function streamingDiscovery() {
  let publish: ((hosts: unknown) => void) | undefined;
  let finish!: (hosts: unknown) => void;
  let fail!: (error: unknown) => void;
  let signal: AbortSignal | undefined;
  const result = new Promise<unknown>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  const discover = vi.fn((update?: (hosts: unknown) => void, current?: AbortSignal) => {
    publish = update;
    signal = current;
    return result;
  });
  return {
    discover,
    finish,
    fail,
    emit(hosts: unknown) {
      expect(publish).toBeTypeOf("function");
      publish!(hosts);
    },
    get signal() {
      return signal;
    },
  };
}

afterEach(() => vi.useRealTimers());

test("connects to a streamed pinned LAN host before the full scan finishes", async () => {
  vi.useFakeTimers();
  const scan = streamingDiscovery(),
    direct = channel(),
    selected = vi.fn();
  const open = vi.fn(async () => direct);
  const pending = openDiscoveredOwnerChannel(
    { offer: relay },
    open,
    scan.discover,
    undefined,
    selected,
  );
  await vi.advanceTimersByTimeAsync(200);
  scan.emit([{ ...host, serverId: "spoofed", daemonPublicKeyB64: "spoofed" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(await pending).toBe(direct);
  expect(open).toHaveBeenCalledExactlyOnceWith(
    {
      kind: "amble-owner-lan-v1",
      ...identity,
      endpoint: { address: host.address, port: host.port },
    },
    expect.any(AbortSignal),
  );
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "directTcp",
    endpoint: "192.168.1.20:6792",
  });
  expect(scan.signal?.aborted).toBe(true);
  scan.emit([{ ...host, address: "192.168.1.21" }]);
  scan.finish([host]);
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveBeenCalledOnce();
  expect(direct.close).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test("a wrong early pin does not hide the real host discovered later", async () => {
  vi.useFakeTimers();
  const scan = streamingDiscovery(),
    direct = channel();
  const open = vi.fn(async (offer: OwnerConnectionOffer, _signal?: AbortSignal) => {
    if ("kind" in offer && offer.endpoint.address === host.address)
      throw new Error("E2EE_IDENTITY_DENIED");
    return direct;
  });
  const pending = openDiscoveredOwnerChannel({ offer: relay }, open, scan.discover);
  await vi.advanceTimersByTimeAsync(100);
  scan.emit([host, host, { ...host, address: "8.8.8.8" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(200);
  scan.emit([host, { ...host, address: "192.168.1.21" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(await pending).toBe(direct);
  expect(open).toHaveBeenCalledTimes(2);
  expect(open.mock.calls.every(([offer]) => "kind" in offer)).toBe(true);
  scan.finish([]);
});

test("canceling a streamed handshake closes late completion and never opens relay", async () => {
  vi.useFakeTimers();
  const scan = streamingDiscovery(),
    controller = new AbortController(),
    late = channel();
  let complete!: (value: typeof late) => void;
  const open = vi.fn(
    (_offer: OwnerConnectionOffer, _signal?: AbortSignal) =>
      new Promise<typeof late>((resolve) => {
        complete = resolve;
      }),
  );
  const pending = openDiscoveredOwnerChannel(
    { offer: relay },
    open,
    scan.discover,
    controller.signal,
  );
  const rejected = expect(pending).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  await vi.advanceTimersByTimeAsync(100);
  scan.emit([host]);
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await rejected;
  complete(late);
  scan.finish([host]);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledOnce();
  expect(scan.signal?.aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test("a stalled early candidate cannot block a later result or keep timers alive", async () => {
  vi.useFakeTimers();
  const scan = streamingDiscovery(),
    direct = channel(),
    late = channel();
  let complete!: (value: typeof late) => void;
  const open = vi.fn(async (offer: OwnerConnectionOffer, _signal?: AbortSignal) => {
    if ("kind" in offer && offer.endpoint.address === host.address)
      return new Promise<typeof late>((resolve) => {
        complete = resolve;
      });
    return direct;
  });
  const pending = openDiscoveredOwnerChannel({ offer: relay }, open, scan.discover);
  await vi.advanceTimersByTimeAsync(100);
  scan.emit([host]);
  await vi.advanceTimersByTimeAsync(1600);
  expect(open.mock.calls[0]?.[1]?.aborted).toBe(true);
  scan.emit([{ ...host, address: "192.168.1.21" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(await pending).toBe(direct);
  complete(late);
  scan.finish([]);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("an encryption upgrade denial racing a streamed winner fails closed", async () => {
  vi.useFakeTimers();
  const scan = streamingDiscovery(),
    raced = channel(),
    selected = vi.fn();
  const open = vi.fn(async (offer: OwnerConnectionOffer) => {
    if ("kind" in offer && offer.endpoint.address !== host.address)
      throw new Error("E2EE_UPDATE_REQUIRED");
    return raced;
  });
  const pending = openDiscoveredOwnerChannel(
    { offer: relay },
    open,
    scan.discover,
    undefined,
    selected,
  );
  const rejected = expect(pending).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  await vi.advanceTimersByTimeAsync(100);
  scan.emit([host, { ...host, address: "192.168.1.21" }]);
  await rejected;
  expect(selected).not.toHaveBeenCalled();
  expect(raced.close).toHaveBeenCalledOnce();
  expect(open.mock.calls.every(([offer]) => "kind" in offer)).toBe(true);
  scan.finish([]);
});

test("a scanner's mandatory encryption update remains terminal", async () => {
  const open = vi.fn(async () => channel());
  const denial = new Error("E2EE_UPDATE_REQUIRED", { cause: new Error("protocol mismatch") });
  await expect(
    openDiscoveredOwnerChannel({ offer: relay }, open, async () => {
      throw denial;
    }),
  ).rejects.toBe(denial);
  expect(open).not.toHaveBeenCalled();
});

test("an aggregate scanner update denial preserves its cause and closes pending candidates", async () => {
  vi.useFakeTimers();
  const scan = streamingDiscovery(),
    late = channel(),
    selected = vi.fn();
  const denial = new AggregateError([new Error("E2EE_UPDATE_REQUIRED")], "scanner failure");
  let complete!: (value: typeof late) => void;
  const open = vi.fn((offer: OwnerConnectionOffer, _signal?: AbortSignal) => {
    if (!("kind" in offer)) return Promise.resolve(channel());
    return new Promise<typeof late>((resolve) => {
      complete = resolve;
    });
  });
  const pending = openDiscoveredOwnerChannel(
    { offer: relay },
    open,
    scan.discover,
    undefined,
    selected,
  );
  const rejected = pending.catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(100);
  scan.emit([host]);
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveBeenCalledOnce();
  scan.fail(denial);
  const error = await rejected;
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe("E2EE_UPDATE_REQUIRED");
  expect((error as Error).cause).toBe(denial);
  expect(selected).not.toHaveBeenCalled();
  expect(open).toHaveBeenCalledOnce();
  expect(open.mock.calls[0]?.[1]?.aborted).toBe(true);
  expect(scan.signal?.aborted).toBe(true);
  complete(late);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
