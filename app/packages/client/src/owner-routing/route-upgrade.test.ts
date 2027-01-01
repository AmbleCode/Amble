import { afterEach, expect, test, vi } from "vitest";
import { probeOwnerDirectRoute, watchOwnerRouteUpgrade } from "./index.js";

const identity = { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const offer = { ...identity, relayEndpoint: "relay.example.test:443", relayUseTls: true };
const lan = {
  ...identity,
  kind: "lyre-owner-lan-v1" as const,
  endpoint: { address: "192.168.1.2", port: 6792 },
};
const overlay = {
  ...identity,
  kind: "amble-owner-overlay-v1" as const,
  endpoint: { address: "100.101.102.103", port: 6792 },
};
afterEach(() => vi.useRealTimers());

test.each([lan, overlay])(
  "proves and closes a pinned $kind channel without admission or a relay probe",
  async (direct) => {
    const close = vi.fn();
    const open = vi.fn(async () => ({ close }));
    const found = await probeOwnerDirectRoute(
      { offer, ...(direct === lan ? { lanOffer: lan } : { overlayOffer: overlay }) },
      open,
      async () => [],
      new AbortController().signal,
    );
    expect(found).toEqual(direct);
    expect(open).toHaveBeenCalledExactlyOnceWith(direct, expect.any(AbortSignal));
    expect(close).toHaveBeenCalledOnce();
  },
);

test("unreachable LAN and overlay leave the existing relay alone, and discovery can recover", async () => {
  const close = vi.fn();
  const open = vi.fn(async (candidate) => {
    if (candidate.endpoint.address !== "192.168.1.3") throw new Error("offline");
    return { close };
  });
  const record = { offer, lanOffer: lan, overlayOffer: overlay };
  expect(
    await probeOwnerDirectRoute(record, open, async () => [], new AbortController().signal),
  ).toBeNull();
  expect(open.mock.calls.every(([candidate]) => "kind" in candidate)).toBe(true);
  const found = await probeOwnerDirectRoute(
    record,
    open,
    async () => [{ transport: "http", address: "192.168.1.3", port: 6792 }],
    new AbortController().signal,
  );
  // The saved record keeps the earlier spelling; a learned one is written the current way.
  expect(found).toEqual({
    ...lan,
    kind: "amble-owner-lan-v1",
    endpoint: { address: "192.168.1.3", port: 6792 },
  });
  expect(close).toHaveBeenCalledOnce();
});

test("a Nearby pairing using its saved relay can recover its original LAN", async () => {
  const open = vi.fn(async () => ({ close: vi.fn() }));
  expect(
    await probeOwnerDirectRoute(
      { offer: lan, relayOffer: offer },
      open,
      async () => [],
      new AbortController().signal,
    ),
  ).toEqual(lan);
  expect(open).toHaveBeenCalledExactlyOnceWith(lan, expect.any(AbortSignal));
});

test("substituted pins fail before networking and encryption-update denial never falls back", async () => {
  const open = vi.fn(async () => {
    throw new Error("E2EE_UPDATE_REQUIRED");
  });
  const discover = vi.fn(async () => []);
  await expect(
    probeOwnerDirectRoute(
      { offer, lanOffer: { ...lan, serverId: "other" } },
      open,
      discover,
      new AbortController().signal,
    ),
  ).rejects.toThrow("OWNER_IDENTITY_DENIED");
  expect(open).not.toHaveBeenCalled();
  await expect(
    probeOwnerDirectRoute({ offer, lanOffer: lan }, open, discover, new AbortController().signal),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(open).toHaveBeenCalledOnce();
  expect(discover).not.toHaveBeenCalled();
});

test.each(["timeout", "cancel"])(
  "%s closes late direct sockets without reporting an upgrade",
  async (reason) => {
    vi.useFakeTimers();
    const controller = new AbortController();
    let finish!: (value: { close(): void }) => void;
    const close = vi.fn();
    const open = vi.fn(
      () =>
        new Promise<{ close(): void }>((resolve) => {
          finish = resolve;
        }),
    );
    const pending = probeOwnerDirectRoute(
      { offer, lanOffer: lan },
      open,
      async () => [],
      controller.signal,
    );
    await vi.advanceTimersByTimeAsync(0);
    if (reason === "cancel") controller.abort();
    else await vi.advanceTimersByTimeAsync(1500);
    expect(await pending).toBeNull();
    finish({ close });
    await vi.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("periodic and immediate checks coalesce, retry after failure, and stop on disposal", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  let finish!: () => void;
  const check = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const failed = vi.fn();
  const monitor = watchOwnerRouteUpgrade({ signal: controller.signal, check, failed });
  await vi.advanceTimersByTimeAsync(14999);
  expect(check).not.toHaveBeenCalled();
  monitor.checkNow();
  await vi.advanceTimersByTimeAsync(15001);
  expect(check).toHaveBeenCalledOnce();
  finish();
  await vi.advanceTimersByTimeAsync(0);
  check.mockRejectedValueOnce(new Error("denied"));
  await vi.advanceTimersByTimeAsync(15000);
  expect(failed).toHaveBeenCalledOnce();
  controller.abort();
  monitor.checkNow();
  await vi.advanceTimersByTimeAsync(60000);
  expect(check).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
