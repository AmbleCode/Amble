import { afterEach, expect, test, vi } from "vitest";
import type { OwnerConnectionOffer } from "@amble/protocol/owner-lan";
import {
  openSavedOwnerChannel,
  ownerLanOfferFromSessionMessage,
  ownerOverlayOfferFromReady,
  ownerOverlayOfferFromSessionMessage,
  ownerRelayOfferFromReady,
  type SavedOwnerRoute,
} from "./index.js";

const offer = {
  kind: "amble-owner-lan-v1" as const,
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.2", port: 6792 },
};
const relayOffer = {
  serverId: offer.serverId,
  daemonPublicKeyB64: offer.daemonPublicKeyB64,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const record: SavedOwnerRoute = { offer, relayOffer };
const lanServerInfo = (lanOffer: unknown) =>
  JSON.stringify({
    type: "session",
    message: {
      type: "status",
      payload: { status: "server_info", serverId: offer.serverId, authenticatedLanOffer: lanOffer },
    },
  });
afterEach(() => vi.useRealTimers());

test("saved direct timeout reports its attempt while retaining relay fallback", async () => {
  const selected = { close: vi.fn() };
  const events: string[] = [];
  const open = vi.fn(async (candidate: OwnerConnectionOffer) => {
    if ("kind" in candidate) throw new Error("unreachable");
    return selected;
  });
  expect(
    await openSavedOwnerChannel(record, open, undefined, (event) => {
      events.push(`${event.stage}:${event.outcome}`);
    }),
  ).toBe(selected);
  expect(events).toContain("saved_direct:failure");
  expect(events).toContain("relay_ready:success");
  expect(events).toContain("winner_selection:success");
});

test("learns a pinned LAN route only from authenticated server info", () => {
  const learned = { ...offer, endpoint: { address: "192.168.1.44", port: 6792 } };
  expect(ownerLanOfferFromSessionMessage(lanServerInfo(learned), offer)).toEqual(learned);
  expect(ownerLanOfferFromSessionMessage(JSON.stringify({ type: "other" }), offer)).toBeUndefined();
  expect(() =>
    ownerLanOfferFromSessionMessage(lanServerInfo({ ...learned, serverId: "spoofed" }), offer),
  ).toThrow("OWNER_IDENTITY_DENIED");
});

test("learns a pinned private VPN route and tries it after LAN, before relay", async () => {
  const overlayOffer = {
    ...offer,
    kind: "amble-owner-overlay-v1" as const,
    endpoint: { address: "10.147.17.5", port: 6792 },
  };
  const info = (authenticatedOverlayOffer: unknown) =>
    JSON.stringify({
      type: "session",
      message: {
        type: "status",
        payload: { status: "server_info", serverId: offer.serverId, authenticatedOverlayOffer },
      },
    });
  expect(ownerOverlayOfferFromSessionMessage(info(overlayOffer), offer)).toEqual(overlayOffer);
  expect(ownerOverlayOfferFromSessionMessage(info(null), offer)).toBeNull();
  expect(ownerOverlayOfferFromSessionMessage(info(undefined), offer)).toBeUndefined();
  expect(() =>
    ownerOverlayOfferFromSessionMessage(info({ ...overlayOffer, serverId: "spoofed" }), offer),
  ).toThrow("OWNER_IDENTITY_DENIED");
  const tried: string[] = [];
  await openSavedOwnerChannel({ offer, relayOffer, overlayOffer }, async (candidate) => {
    const address = "kind" in candidate ? candidate.endpoint.address : "relay";
    tried.push(address);
    if (address !== "10.147.17.5") throw new Error("unreachable");
    return { close: () => {} };
  });
  expect(tried).toEqual(["192.168.1.2", "10.147.17.5"]);
});

test("prefers the pinned LAN route and preserves saved records without relay support", async () => {
  const channel = { close: vi.fn() };
  const open = vi.fn(async () => channel);
  expect(await openSavedOwnerChannel(record, open)).toBe(channel);
  expect(open).toHaveBeenCalledOnce();
  expect(open.mock.calls[0]?.[0]).toEqual(offer);
  expect(await openSavedOwnerChannel({ offer }, open)).toBe(channel);
  expect(ownerRelayOfferFromReady({ type: "amble.owner.ready" }, offer)).toBeUndefined();
  expect(
    ownerRelayOfferFromReady({ type: "amble.owner.ready", relayOffer: null }, offer),
  ).toBeNull();
});

test("a stalled LAN socket falls back promptly and closes even if its opener finishes late", async () => {
  vi.useFakeTimers();
  let finish!: (value: { close(): void }) => void;
  const late = { close: vi.fn() },
    remote = { close: vi.fn() };
  const open = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(remote);
  const pending = openSavedOwnerChannel(record, open);
  await vi.advanceTimersByTimeAsync(1500);
  expect(await pending).toBe(remote);
  expect(open.mock.calls[1]?.[0]).toEqual(relayOffer);
  expect(open.mock.calls[0]?.[1].aborted).toBe(true);
  finish(late);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("cancel and required encryption upgrades never open a relay fallback", async () => {
  const controller = new AbortController();
  const open = vi.fn(() => new Promise<{ close(): void }>(() => {}));
  const pending = openSavedOwnerChannel(record, open, controller.signal);
  controller.abort();
  await expect(pending).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  expect(open).toHaveBeenCalledOnce();
  const outdated = vi.fn(async () => {
    throw new Error("E2EE_UPDATE_REQUIRED");
  });
  await expect(openSavedOwnerChannel(record, outdated)).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(outdated).toHaveBeenCalledOnce();
});

test.each(["serverId", "daemonPublicKeyB64"])(
  "rejects substituted relay %s before networking or persistence",
  async (key) => {
    const substituted = { ...relayOffer, [key]: "different" };
    const open = vi.fn();
    await expect(openSavedOwnerChannel({ offer, relayOffer: substituted }, open)).rejects.toThrow(
      "OWNER_IDENTITY_DENIED",
    );
    expect(open).not.toHaveBeenCalled();
    expect(() =>
      ownerRelayOfferFromReady({ type: "amble.owner.ready", relayOffer: substituted }, offer),
    ).toThrow("OWNER_IDENTITY_DENIED");
  },
);

test("does not interpret preview denials or malformed responses as owner admission", () => {
  expect(() =>
    ownerRelayOfferFromReady(
      { type: "amble.preview.denied", code: "PREVIEW_PAID_REQUIRED" },
      offer,
    ),
  ).toThrow("OWNER_ADMISSION_DENIED");
  expect(() =>
    ownerRelayOfferFromReady({ type: "amble.owner.ready", relayOffer: {} }, offer),
  ).toThrow("OWNER_ADMISSION_DENIED");
});

const overlayOffer = {
  kind: "amble-owner-overlay-v1" as const,
  serverId: offer.serverId,
  daemonPublicKeyB64: offer.daemonPublicKeyB64,
  endpoint: { address: "100.101.102.103", port: 6792 },
};

test("a learned overlay route is pinned to the saved identity before use", () => {
  expect(ownerOverlayOfferFromReady({ type: "amble.owner.ready" }, offer)).toBeUndefined();
  expect(
    ownerOverlayOfferFromReady({ type: "amble.owner.ready", overlayOffer: null }, offer),
  ).toBeNull();
  expect(ownerOverlayOfferFromReady({ type: "amble.owner.ready", overlayOffer }, offer)).toEqual(
    overlayOffer,
  );
});

test.each([
  ["serverId", "different"],
  ["daemonPublicKeyB64", "B".repeat(43) + "="],
] as const)(
  "rejects a substituted overlay %s before networking or persistence",
  async (key, value) => {
    const substituted = { ...overlayOffer, [key]: value };
    expect(() =>
      ownerOverlayOfferFromReady({ type: "amble.owner.ready", overlayOffer: substituted }, offer),
    ).toThrow("OWNER_IDENTITY_DENIED");
  },
);

test("only shared-range overlay endpoints are accepted in ready metadata", () => {
  for (const address of ["192.168.1.20", "100.63.255.255", "100.128.0.0", "8.8.8.8", "::1"])
    expect(() =>
      ownerOverlayOfferFromReady(
        {
          type: "amble.owner.ready",
          overlayOffer: { ...overlayOffer, endpoint: { address, port: 6792 } },
        },
        offer,
      ),
    ).toThrow("OWNER_ADMISSION_DENIED");
});

test("LAN stays preferred over a learned overlay route", async () => {
  const direct = { close: vi.fn() };
  const open = vi.fn(async () => direct);
  expect(await openSavedOwnerChannel({ offer, overlayOffer }, open)).toBe(direct);
  expect(open).toHaveBeenCalledOnce();
  expect(open.mock.calls[0]?.[0]).toEqual(offer);
});

test("a LAN-saved record falls back to the learned overlay route before any relay", async () => {
  vi.useFakeTimers();
  const direct = { close: vi.fn() };
  const open = vi.fn(async (route: OwnerConnectionOffer) =>
    "kind" in route && route.endpoint.address === overlayOffer.endpoint.address
      ? direct
      : new Promise<{ close(): void }>(() => {}),
  );
  const pending = openSavedOwnerChannel({ offer, overlayOffer }, open);
  await vi.advanceTimersByTimeAsync(1500);
  expect(await pending).toBe(direct);
  expect(open.mock.calls[0]?.[0]).toEqual(offer);
  expect(open.mock.calls[1]?.[0]).toEqual(overlayOffer);
});

test("a LAN-saved record with no fallbacks keeps its direct open unchanged", async () => {
  const direct = { close: vi.fn() };
  const open = vi.fn(async () => direct);
  expect(await openSavedOwnerChannel({ offer }, open)).toBe(direct);
  expect(open).toHaveBeenCalledExactlyOnceWith(offer, undefined);
});

// A host that verified the credential but could not finish says so; the phone keeps that
// code and retries. Every other refusal stays the generic denial earlier hosts send.
test.each(["OWNER_ADMISSION_UNAVAILABLE", "ACCOUNT_CLIENT_LIMIT"])(
  "a %s refusal keeps its code instead of becoming a pairing denial",
  (code) => {
    const refusal = { type: "amble.identity.denied", code };
    expect(() => ownerRelayOfferFromReady(refusal, offer)).toThrow(code);
    expect(() => ownerOverlayOfferFromReady(refusal, offer)).toThrow(code);
  },
);

test.each([
  "OWNER_ADMISSION_DENIED",
  "PAIRING_STORAGE_REPAIR_REQUIRED",
  "PAIRING_IDENTITY_DENIED",
  "SOMETHING_NEW_FROM_A_HOST",
  "not a code",
])("a %s refusal is still an admission denial", (code) => {
  expect(() => ownerRelayOfferFromReady({ type: "amble.identity.denied", code }, offer)).toThrow(
    "OWNER_ADMISSION_DENIED",
  );
});

test("only the identity denial envelope can name a transient refusal", () => {
  expect(() =>
    ownerRelayOfferFromReady(
      { type: "amble.preview.denied", code: "OWNER_ADMISSION_UNAVAILABLE" },
      offer,
    ),
  ).toThrow("OWNER_ADMISSION_DENIED");
});
