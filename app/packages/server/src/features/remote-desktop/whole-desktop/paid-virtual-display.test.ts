import { afterEach, expect, test, vi } from "vitest";
import {
  StreamDesktopAvailabilitySchema,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  type StreamDesktopScreen,
  type StreamVirtualDisplaySelection,
  type StreamVirtualDisplayRemoveResult,
} from "@getpaseo/protocol/whole-desktop";
import { PreviewEntitlement } from "../../mobile-viewer/client-preview/entitlement.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import { WholeDesktopService } from "./service.js";
import { DesktopSessionController } from "./session.js";
import { defaultDesktopConfig } from "./store.js";

const cleanup: Array<() => void> = [];
afterEach(() => {
  cleanup.splice(0).forEach((close) => close());
  vi.useRealTimers();
});

function fixture(tier?: string, withEntitlement = true) {
  vi.useFakeTimers();
  const entitlement = new PreviewEntitlement(vi.fn());
  entitlement.update({
    tier,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  });
  const physical = { id: "physical", label: "Main screen", width: 1920, height: 1080 };
  const virtual: StreamDesktopScreen = {
    id: "owned",
    label: "Virtual screen",
    width: 1280,
    height: 720,
    kind: "virtual",
  };
  let activeScreenId: string | undefined;
  let screens: StreamDesktopScreen[] = [physical];
  const clearVirtualScreen = () => {
    activeScreenId = undefined;
    screens = [physical];
  };
  const create = vi.fn(async (_mode: StreamVirtualDisplaySelection) => {
    activeScreenId = virtual.id;
    screens = [physical, virtual];
    return { status: "created" as const, screenId: virtual.id };
  });
  const remove = vi.fn(async (_screenId: string): Promise<StreamVirtualDisplayRemoveResult> => {
    clearVirtualScreen();
    return { status: "removed" as const };
  });
  const service = new WholeDesktopService({
    ...(withEntitlement
      ? { virtualDisplayAllowed: () => entitlement.limits().virtualDisplays }
      : {}),
    store: {
      read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
      write: vi.fn(),
    },
    native: {
      listDesktopScreens: () => screens,
      virtualDisplayCapability: () => ({
        state: "ready",
        modes: [{ width: 1280, height: 720, refreshHz: 60 }],
        automaticMode: true,
        customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
        maxDisplays: 1,
        ...(activeScreenId ? { activeScreenId } : {}),
      }),
      createVirtualDisplay: create,
      removeVirtualDisplay: remove,
      openDesktopSession: vi.fn(),
      bindViewer: vi.fn(),
      signalSession: vi.fn(),
      sendInput: vi.fn(),
      getSession: vi.fn(),
      closeSession: vi.fn(),
    },
  });
  cleanup.push(
    () => service.close(),
    () => entitlement.close(),
  );
  const owner = {
    source: {},
    kind: "owner" as const,
    signal: new AbortController().signal,
    allowed: () => true,
  };
  const status = () => service.status("owner", () => true, true, owner.source);
  return { entitlement, service, owner, status, create, remove, physical, clearVirtualScreen };
}

const selections: StreamVirtualDisplaySelection[] = [
  { width: 1280, height: 720, refreshHz: 60 },
  { kind: "automatic" },
  { kind: "custom", width: 390, height: 844, refreshHz: 60 },
];

test.each(["free", "unknown", undefined])(
  "%s host hides creation and denies every mode before native side effects",
  async (tier) => {
    const f = fixture(tier);
    const status = await f.status();
    expect(status.virtualDisplay).toBeUndefined();
    expect(status.screens).toEqual([f.physical]);
    expect(StreamDesktopAvailabilitySchema.safeParse(status).success).toBe(true);
    for (const mode of selections) {
      expect(await f.service.createVirtualDisplay(f.owner, mode)).toEqual({
        status: "denied",
        code: "STREAM_ACCESS_DENIED",
      });
    }
    expect(f.create).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
  },
);

test("omitting the host entitlement dependency fails closed", async () => {
  const f = fixture("premium", false);
  expect((await f.status()).virtualDisplay).toBeUndefined();
  expect(await f.service.createVirtualDisplay(f.owner, selections[0]!)).toMatchObject({
    status: "denied",
    code: "STREAM_ACCESS_DENIED",
  });
  expect(f.create).not.toHaveBeenCalled();
});

test("unpaid owner create RPCs are denied through the authenticated session boundary", async () => {
  const f = fixture("free");
  const sent: SessionOutboundMessage[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(f.owner.source, true);
  const controller = new DesktopSessionController({
    service: f.service,
    delivery,
    kind: "owner",
    allowed: () => true,
    canConfigure: () => true,
    reply: (message) => delivery.reply(message),
  });
  try {
    for (const [index, mode] of selections.entries()) {
      const message: SessionInboundMessage = {
        type: "stream.desktop.virtual.create.request",
        requestId: `unpaid-${index}`,
        mode,
      };
      await delivery.request(f.owner.source, message, async () => {
        await controller.dispatch(message);
      });
    }
    const results = sent.filter(
      (message) => message.type === "stream.desktop.virtual.create.response",
    );
    expect(results).toHaveLength(selections.length);
    for (const result of results) {
      expect(result).toMatchObject({
        payload: { result: { status: "denied", code: "STREAM_ACCESS_DENIED" } },
      });
    }
    expect(f.create).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
  } finally {
    await delivery.close();
  }
});

// Business includes virtual screens (owner, 2026-11-18); Free and unverified tiers do not.
test.each(["premium", "ai", "business"])(
  "verified %s host retains creation and owner-only admission",
  async (tier) => {
    const f = fixture(tier);
    expect((await f.status()).virtualDisplay?.state).toBe("ready");
    for (const kind of ["viewer"] as const) {
      expect(await f.service.createVirtualDisplay({ ...f.owner, kind }, selections[0]!)).toEqual({
        status: "denied",
        code: "STREAM_ACCESS_DENIED",
      });
      expect((await f.service.status(kind, () => true)).virtualDisplay).toBeUndefined();
    }
    expect(f.create).not.toHaveBeenCalled();
    for (const mode of selections) {
      expect(await f.service.createVirtualDisplay(f.owner, mode)).toEqual({
        status: "created",
        screenId: "owned",
      });
      expect(f.create).toHaveBeenLastCalledWith(mode);
      expect(await f.service.removeVirtualDisplay(f.owner, "owned")).toEqual({ status: "removed" });
    }
  },
);

test.each(["sign-out", "expiry"])(
  "%s preserves active screen viewing and creator removal",
  async (change) => {
    const f = fixture("premium");
    await f.service.createVirtualDisplay(f.owner, selections[0]!);
    if (change === "sign-out") f.entitlement.update({});
    else vi.setSystemTime(Date.now() + 61_000);
    const status = await f.status();
    expect(status.available).toBe(true);
    expect(status.screens?.map((screen) => screen.id)).toEqual(["physical", "owned"]);
    expect(status.virtualDisplay).toEqual({
      state: "unsupported",
      modes: [],
      maxDisplays: 1,
      activeScreenId: "owned",
      canRemove: true,
    });
    expect(StreamDesktopAvailabilitySchema.safeParse(status).success).toBe(true);
    expect(await f.service.removeVirtualDisplay({ ...f.owner, source: {} }, "owned")).toMatchObject(
      {
        status: "denied",
        reason: "not-owned",
      },
    );
    expect(await f.service.removeVirtualDisplay(f.owner, "owned")).toEqual({ status: "removed" });
    expect((await f.status()).virtualDisplay).toBeUndefined();
    expect(await f.service.createVirtualDisplay(f.owner, selections[0]!)).toMatchObject({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(f.create).toHaveBeenCalledOnce();
  },
);

test.each(["expiry", "sign-out", "permission-withdrawal", "disconnect"])(
  "%s during native creation rolls back the exact new screen",
  async (change) => {
    const f = fixture("ai");
    const nativeCreate = f.create.getMockImplementation()!;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    f.create.mockImplementationOnce(async (mode) => {
      await pending;
      return nativeCreate(mode);
    });
    const connection = new AbortController();
    let allowed = true;
    const owner = { ...f.owner, signal: connection.signal, allowed: () => allowed };
    const creating = f.service.createVirtualDisplay(owner, selections[0]!);
    expect(f.create).toHaveBeenCalledOnce();
    if (change === "expiry") vi.setSystemTime(Date.now() + 61_000);
    else if (change === "sign-out") f.entitlement.update({});
    else if (change === "permission-withdrawal") allowed = false;
    else connection.abort();
    finish();
    expect(await creating).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(f.remove).toHaveBeenCalledExactlyOnceWith("owned");
    expect((await f.status()).screens).toEqual([f.physical]);
  },
);

test.each([
  ["expiry", "denied"],
  ["expiry", "rejected"],
  ["sign-out", "denied"],
  ["sign-out", "rejected"],
] as const)(
  "%s with %s rollback retains creator cleanup custody and blocks a second paid create",
  async (change, failure) => {
    const f = fixture("premium");
    const onLeaseEnd = vi.fn();
    const owner = { ...f.owner, onLeaseEnd };
    const nativeCreate = f.create.getMockImplementation()!;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    f.create.mockImplementationOnce(async (mode) => {
      await pending;
      return nativeCreate(mode);
    });
    if (failure === "denied") {
      f.remove.mockImplementationOnce(async () => ({
        status: "denied" as const,
        code: "STREAM_UNAVAILABLE" as const,
        reason: "not-ready" as const,
      }));
    } else {
      f.remove.mockRejectedValueOnce(new Error("fixture native cleanup unavailable"));
    }
    const creating = f.service.createVirtualDisplay(owner, selections[0]!);
    if (change === "expiry") vi.setSystemTime(Date.now() + 61_000);
    else f.entitlement.update({});
    finish();
    expect(await creating).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(f.remove).toHaveBeenCalledExactlyOnceWith("owned");
    expect(onLeaseEnd).not.toHaveBeenCalled();
    expect((await f.status()).virtualDisplay).toMatchObject({
      state: "unsupported",
      activeScreenId: "owned",
      canRemove: true,
    });
    expect((await f.status()).screens?.map((screen) => screen.id)).toEqual(["physical", "owned"]);

    f.entitlement.update({
      tier: "ai",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(await f.service.createVirtualDisplay(owner, selections[0]!)).toMatchObject({
      status: "denied",
      code: "STREAM_DESKTOP_BUSY",
      reason: "busy",
    });
    expect(f.create).toHaveBeenCalledOnce();
    f.entitlement.update({});
    expect(await f.service.removeVirtualDisplay({ ...owner, source: {} }, "owned")).toMatchObject({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
      reason: "not-owned",
    });
    expect(await f.service.removeVirtualDisplay(owner, "physical")).toMatchObject({
      status: "denied",
      reason: "not-owned",
    });
    expect(f.remove).toHaveBeenCalledOnce();
    expect(await f.service.removeVirtualDisplay(owner, "owned")).toEqual({ status: "removed" });
    expect(f.remove).toHaveBeenLastCalledWith("owned");
    expect(f.remove).toHaveBeenCalledTimes(2);
    expect(onLeaseEnd).toHaveBeenCalledOnce();
    expect((await f.status()).screens).toEqual([f.physical]);
    expect((await f.status()).virtualDisplay).toBeUndefined();
  },
);

test("trusted absence releases failed rollback custody before the next paid create", async () => {
  const f = fixture("premium");
  const onLeaseEnd = vi.fn();
  const owner = { ...f.owner, onLeaseEnd };
  const nativeCreate = f.create.getMockImplementation()!;
  f.create.mockImplementationOnce(async (mode) => {
    const result = await nativeCreate(mode);
    f.entitlement.update({});
    return result;
  });
  f.remove.mockRejectedValueOnce(new Error("fixture unknown removal outcome"));
  expect(await f.service.createVirtualDisplay(owner, selections[0]!)).toEqual({
    status: "denied",
    code: "STREAM_REVOKED",
  });
  expect(onLeaseEnd).not.toHaveBeenCalled();
  f.clearVirtualScreen();
  expect((await f.status()).screens).toEqual([f.physical]);
  expect(onLeaseEnd).toHaveBeenCalledOnce();
  f.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  });
  expect(await f.service.createVirtualDisplay(owner, selections[0]!)).toEqual({
    status: "created",
    screenId: "owned",
  });
  expect(f.create).toHaveBeenCalledTimes(2);
});
