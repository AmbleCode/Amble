import { afterEach, expect, test, vi } from "vitest";
import { canUpgradeBrowserLanRoute } from "./browser-route-upgrade";
import type { EnrollmentRecord } from "./enrollment-client";

const record: EnrollmentRecord = {
  principalId: "browser",
  label: "Browser",
  credential: "fixture-credential",
  permissions: ["workspace.read"],
  offer: {
    serverId: "host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  },
};
const lan = {
  kind: "amble-owner-lan-v1" as const,
  serverId: record.offer.serverId,
  daemonPublicKeyB64: record.offer.daemonPublicKeyB64,
  endpoint: { address: "192.168.1.2", port: 6792 },
};

afterEach(() => vi.useRealTimers());

test("only upgrades after a pinned channel opens, and closes the probe", async () => {
  const channel = { close: vi.fn() };
  const open = vi.fn(async () => channel);
  expect(await canUpgradeBrowserLanRoute(record, lan, open, new AbortController().signal)).toBe(
    true,
  );
  expect(open).toHaveBeenCalledWith(lan, expect.any(AbortSignal));
  expect(channel.close).toHaveBeenCalledOnce();
});

test("a changed host pin fails before networking", async () => {
  const open = vi.fn();
  await expect(
    canUpgradeBrowserLanRoute(
      record,
      { ...lan, daemonPublicKeyB64: "B".repeat(43) + "=" },
      open,
      new AbortController().signal,
    ),
  ).rejects.toThrow("OWNER_IDENTITY_DENIED");
  expect(open).not.toHaveBeenCalled();
});

test("blocked LAN keeps relay, but an encryption upgrade denial is preserved", async () => {
  const open = vi.fn().mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  expect(await canUpgradeBrowserLanRoute(record, lan, open, new AbortController().signal)).toBe(
    false,
  );
  open.mockRejectedValueOnce(new Error("E2EE_UPDATE_REQUIRED"));
  await expect(
    canUpgradeBrowserLanRoute(record, lan, open, new AbortController().signal),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
});

test.each(["timeout", "cancel"])("%s retains relay and closes a late probe", async (reason) => {
  vi.useFakeTimers();
  const controller = new AbortController();
  let finish!: (channel: { close(): void }) => void;
  let probeSignal!: AbortSignal;
  const open = vi.fn(
    (_offer, signal?: AbortSignal) =>
      new Promise<{ close(): void }>((resolve) => {
        finish = resolve;
        probeSignal = signal!;
      }),
  );
  const result = canUpgradeBrowserLanRoute(record, lan, open, controller.signal);
  if (reason === "timeout") await vi.advanceTimersByTimeAsync(10000);
  else controller.abort();
  expect(await result).toBe(false);
  expect(probeSignal.aborted).toBe(true);
  const channel = { close: vi.fn() };
  finish(channel);
  await Promise.resolve();
  expect(channel.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("an already canceled connection never opens a probe", async () => {
  const controller = new AbortController();
  controller.abort();
  const open = vi.fn();
  expect(await canUpgradeBrowserLanRoute(record, lan, open, controller.signal)).toBe(false);
  expect(open).not.toHaveBeenCalled();
});
