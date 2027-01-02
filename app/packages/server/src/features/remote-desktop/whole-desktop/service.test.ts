import { afterEach, describe, expect, it, vi } from "vitest";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";

const services: WholeDesktopService[] = [];
afterEach(() => {
  services.splice(0).forEach((service) => service.close());
  vi.useRealTimers();
});
function fixture(
  remoteAccessTime?: ConstructorParameters<typeof WholeDesktopService>[0]["remoteAccessTime"],
) {
  const config = { ...defaultDesktopConfig("win32"), enabled: true, username: "test" };
  const pipeline = { send: vi.fn(), close: vi.fn() };
  let args: Parameters<
    NonNullable<ConstructorParameters<typeof WholeDesktopService>[0]["connect"]>
  >[0];
  const connect = vi.fn(async (input: typeof args) => {
    args = input;
    return pipeline;
  });
  const probe = vi.fn(async () => true);
  const probeTarget = vi.fn(async () => true);
  const service = new WholeDesktopService({
    remoteAccessTime,
    store: { read: () => ({ config, password: "test-secret" }), write: vi.fn() },
    connect,
    probe,
    probeTarget,
  });
  services.push(service);
  const caller = (kind: DesktopCaller["kind"] = "owner") => {
    const abort = new AbortController();
    const allowed = vi.fn(() => true);
    return {
      source: {},
      kind,
      signal: abort.signal,
      allowed,
      data: vi.fn(),
      ended: vi.fn(),
      abort,
    };
  };
  return { service, caller, connect, pipeline, config, probe, probeTarget, args: () => args! };
}
// Skipped in the Amble-on-Paseo port: the saved external RDP/VNC gateway (guacamole) was not
// ported (features/remote.md: "skip - saved external RDP/VNC gateways not selected"), and these
// cases open sessions through it. Native screen capture is covered by the cases that still run.
describe("whole desktop authority and lifecycle", () => {
  it.skip("remote budget denial never opens the gateway; local and LAN retain their existing path", async () => {
    const meter = {
      open: vi.fn(async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      }),
    };
    const f = fixture(meter);
    expect(
      await f.service.open(
        { ...f.caller("owner"), remote: true },
        { grant: "desktop-view", mode: "legacy" },
      ),
    ).toEqual({ status: "denied", code: "STREAM_ACCESS_DENIED" });
    expect(f.connect).not.toHaveBeenCalled();
    expect(
      (
        await f.service.open(
          { ...f.caller("owner"), remote: false },
          { grant: "desktop-view", mode: "legacy" },
        )
      ).status,
    ).toBe("opened");
    expect(meter.open).toHaveBeenCalledOnce();
  });

  it.skip("expiry stops an active remote gateway and releases its time reservation", async () => {
    let expired!: () => void;
    const release = vi.fn();
    const meter = {
      open: vi.fn(async (_signal: AbortSignal, onExpired: () => void) => {
        expired = onExpired;
        return { allowed: () => true, release };
      }),
    };
    const f = fixture(meter);
    const caller = { ...f.caller("owner"), remote: true };
    const result = await f.service.open(caller, { grant: "desktop-control", mode: "legacy" });
    expect(result.status).toBe("opened");
    expired();
    expect(f.pipeline.close).toHaveBeenCalledOnce();
    expect(f.service.activeSessions).toBe(0);
    expect(release).toHaveBeenCalledOnce();
    expect(caller.ended).toHaveBeenCalled();
  });

  it("viewer or control-policy denial precedes the account timer", async () => {
    const meter = { open: vi.fn() };
    const f = fixture(meter);
    await f.service.open({ ...f.caller("viewer"), remote: true }, { grant: "desktop-view" });
    await f.service.open(
      { ...f.caller("owner"), remote: true, controlAllowed: () => false },
      { grant: "desktop-control" },
    );
    expect(meter.open).not.toHaveBeenCalled();
  });
  it.skip("saved gateway control requires fresh control permission; view-only survives its withdrawal", async () => {
    const f = fixture();
    let controlAllowed = false;
    const caller = { ...f.caller("owner"), controlAllowed: () => controlAllowed };
    expect(await f.service.open(caller, { grant: "desktop-control", mode: "legacy" })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(f.connect).not.toHaveBeenCalled();
    const viewed = await f.service.open(caller, { grant: "desktop-view", mode: "legacy" });
    if (viewed.status !== "opened") throw new Error("expected view session");
    expect(f.args().readOnly).toBe(true);
    controlAllowed = true;
    const controlled = await f.service.open(caller, { grant: "desktop-control", mode: "legacy" });
    if (controlled.status !== "opened") throw new Error("expected control session");
    const secondControl = await f.service.open(caller, {
      grant: "desktop-control",
      mode: "legacy",
    });
    if (secondControl.status !== "opened") throw new Error("expected second control session");
    f.service.attach(caller.source, controlled.session.sessionId, controlled.session.transport!);
    controlAllowed = false;
    expect(f.service.input(caller.source, controlled.session.sessionId, [["key", "65", "1"]])).toBe(
      false,
    );
    expect(f.pipeline.send).not.toHaveBeenCalled();
    expect(caller.ended).toHaveBeenCalledWith(controlled.session.sessionId, "STREAM_REVOKED");
    f.service.reconcileAccess();
    expect(caller.ended).toHaveBeenCalledWith(secondControl.session.sessionId, "STREAM_REVOKED");
    expect(f.service.activeSessions).toBe(1);
    expect(caller.ended).not.toHaveBeenCalledWith(viewed.session.sessionId, expect.anything());
  });

  it("native control denies forged opens and pending admission after permission withdrawal", async () => {
    const f = fixture();
    let controlAllowed = false;
    let finish!: (servers: []) => void;
    const native = {
      listDesktopScreens: () => [{ id: "screen", label: "Display", width: 1280, height: 720 }],
      openDesktopSession: vi.fn((input: { grant: "view" | "control" }) => ({
        status: "opened" as const,
        session: {
          sessionId: input.grant,
          sourceId: "screen",
          grant: input.grant,
          encoder: "software" as const,
        },
      })),
      bindViewer: vi.fn(() => vi.fn()),
      signalSession: vi.fn(() => true),
      sendInput: vi.fn(() => ({ status: "accepted" as const })),
      getSession: vi.fn(() => ({ sessionId: "control" })),
      closeSession: vi.fn(),
    };
    const service = new WholeDesktopService({
      store: { read: () => ({ config: f.config, password: "" }), write: vi.fn() },
      native,
      nativeIceServers: () =>
        new Promise<[]>((resolve) => {
          finish = resolve;
        }),
    });
    services.push(service);
    const caller = { ...f.caller("owner"), controlAllowed: () => controlAllowed };
    expect(await service.open(caller, { grant: "desktop-control" })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(native.openDesktopSession).not.toHaveBeenCalled();
    controlAllowed = true;
    const pending = service.open(caller, { grant: "desktop-control" });
    controlAllowed = false;
    finish([]);
    expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(native.openDesktopSession).not.toHaveBeenCalled();
    controlAllowed = true;
    const opening = service.open(caller, { grant: "desktop-control" });
    finish([]);
    const controlled = await opening;
    if (controlled.status !== "opened") throw new Error("expected control session");
    service.attach(caller.source, controlled.session.sessionId, controlled.session.transport!);
    controlAllowed = false;
    expect(
      service.nativeInput(caller.source, controlled.session.sessionId, { kind: "key", key: "a" }),
    ).toBe(false);
    expect(native.sendInput).not.toHaveBeenCalled();
    expect(native.closeSession).toHaveBeenCalledWith("control");
    const viewing = service.open(caller, { grant: "desktop-view" });
    finish([]);
    expect(await viewing).toMatchObject({ status: "opened", session: { grant: "desktop-view" } });
    service.reconcileAccess();
    expect(service.activeSessions).toBe(1);
    controlAllowed = true;
    const nextControl = service.open(caller, { grant: "desktop-control" });
    finish([]);
    expect(await nextControl).toMatchObject({ status: "opened" });
    controlAllowed = false;
    service.reconcileAccess();
    expect(service.activeSessions).toBe(1);
    expect(caller.ended).toHaveBeenLastCalledWith("control", "STREAM_REVOKED");
  });
  it.each([false, true])(
    "advertises and forwards motion only for a supporting engine (%s)",
    async (supported) => {
      const descriptor = {
        sessionId: "motion-1",
        sourceId: "screen",
        grant: "view" as const,
        encoder: "software" as const,
      };
      const native = {
        getCapabilities: () => ({
          encoders: ["software" as const],
          ...(supported ? { videoPreferences: ["detail" as const, "motion" as const] } : {}),
        }),
        listDesktopScreens: () => [
          { id: "screen", label: "Display", width: 1920, height: 1080, refreshHz: 30 },
        ],
        openDesktopSession: vi.fn((_input: unknown) => ({
          status: "opened" as const,
          session: descriptor,
        })),
        bindViewer: vi.fn(() => vi.fn()),
        signalSession: vi.fn(() => true),
        sendInput: vi.fn(() => ({ status: "accepted" as const })),
        getSession: () => descriptor,
        closeSession: vi.fn(),
      };
      const f = fixture();
      const service = new WholeDesktopService({
        store: { read: () => ({ config: f.config, password: "" }), write: vi.fn() },
        native,
      });
      services.push(service);
      const status = await service.status("owner", () => true);
      expect(status.quality?.videoPreferences).toEqual(
        supported ? ["detail", "motion"] : undefined,
      );
      expect(status.screens?.[0]?.refreshHz).toBe(30);
      const caller = f.caller("owner");
      const input = {
        grant: "desktop-view" as const,
        videoPreference: "motion" as const,
        maxFrameRate: 30,
      };
      expect(await service.open({ ...caller, allowed: () => false }, input)).toMatchObject({
        status: "denied",
        code: "STREAM_ACCESS_DENIED",
      });
      expect(native.openDesktopSession).not.toHaveBeenCalled();
      expect(await service.open(caller, input)).toMatchObject({ status: "opened" });
      const request = native.openDesktopSession.mock.calls[0]?.[0];
      if (supported) expect(request).toHaveProperty("videoPreference", "motion");
      else expect(request).not.toHaveProperty("videoPreference");
      expect(request).toHaveProperty("maxFrameRate", 30);
      caller.abort.abort();
      expect(native.closeSession).toHaveBeenCalledExactlyOnceWith("motion-1");
    },
  );
  it("gates native capture on lock, keeps viewing when enabled, and blocks lock-screen input", async () => {
    const config = { ...defaultDesktopConfig("win32"), enabled: false };
    const native = {
      listDesktopScreens: () => [{ id: "physical", label: "Display", width: 1280, height: 720 }],
      openDesktopSession: vi.fn(() => ({
        status: "opened" as const,
        session: {
          sessionId: "locked-host-native",
          sourceId: "physical",
          grant: "control" as const,
          encoder: "software" as const,
        },
      })),
      bindViewer: vi.fn(() => vi.fn()),
      signalSession: vi.fn(() => true),
      sendInput: vi.fn(() => ({ status: "accepted" as const })),
      getSession: vi.fn(() => ({ sessionId: "locked-host-native" })),
      closeSession: vi.fn(),
    };
    let desktopConsent = false;
    const service = new WholeDesktopService({
      store: { read: () => ({ config, password: "" }), write: vi.fn() },
      native,
      allowLockedDesktopControl: () => desktopConsent,
    });
    services.push(service);
    let nativeAllowed = false;
    let inputAllowed = false;
    const caller: DesktopCaller = {
      source: {},
      kind: "owner",
      signal: new AbortController().signal,
      allowed: () => true,
      nativeAllowed: () => nativeAllowed,
      nativeInputAllowed: () => inputAllowed,
      data: vi.fn(),
      ended: vi.fn(),
    };
    expect(
      await service.status(
        "owner",
        () => true,
        true,
        caller.source,
        () => false,
      ),
    ).toMatchObject({
      available: false,
      reason: "access-denied",
    });
    expect(await service.open(caller, { grant: "desktop-control" })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(native.openDesktopSession).not.toHaveBeenCalled();
    nativeAllowed = true;
    const result = await service.open(caller, { grant: "desktop-control" });
    if (result.status !== "opened") throw new Error("expected native session");
    expect(service.attach(caller.source, result.session.sessionId, result.session.transport!)).toBe(
      true,
    );
    expect(
      service.nativeInput(caller.source, result.session.sessionId, { kind: "key", key: "a" }),
    ).toBe(false);
    expect(native.sendInput).not.toHaveBeenCalled();
    expect(service.activeSessions).toBe(1);
    inputAllowed = true;
    desktopConsent = true;
    expect(
      service.nativeInput(caller.source, result.session.sessionId, { kind: "key", key: "a" }),
    ).toBe(true);
    expect(native.sendInput).toHaveBeenLastCalledWith(
      result.session.sessionId,
      { kind: "key", key: "a" },
      true,
    );
    desktopConsent = false;
    service.nativeInput(caller.source, result.session.sessionId, { kind: "key", key: "b" });
    expect(native.sendInput).toHaveBeenLastCalledWith(
      result.session.sessionId,
      { kind: "key", key: "b" },
      false,
    );
    nativeAllowed = false;
    service.reconcileNativeAccess();
    expect(native.closeSession).toHaveBeenCalledWith(result.session.sessionId);
    expect(caller.ended).toHaveBeenCalledWith(result.session.sessionId, "STREAM_REVOKED");
    expect(service.activeSessions).toBe(0);
  });

  it("refuses and ends native sessions while capture cannot show the screen", async () => {
    let locked = false;
    const native = {
      listDesktopScreens: () => [{ id: "one", label: "One", width: 1920, height: 1080 }],
      openDesktopSession: vi.fn(() => ({
        status: "opened",
        session: { sessionId: "native-one", textInput: false, transport: "webrtc" },
      })),
      getSession: () => ({}),
      bindViewer: vi.fn(() => () => {}),
      closeSession: vi.fn(),
    };
    const f = fixture();
    const service = new WholeDesktopService({
      store: f.store,
      native: native as unknown as NonNullable<
        ConstructorParameters<typeof WholeDesktopService>[0]["native"]
      >,
    });
    services.push(service);
    const caller: DesktopCaller = { ...f.caller("owner"), captureLost: () => locked };
    expect((await service.open(caller, { grant: "desktop-view" })).status).toBe("opened");
    locked = true;
    service.reconcileNativeAccess();
    expect(caller.ended).toHaveBeenCalledWith("native-one", "STREAM_UNAVAILABLE");
    expect(await service.open(caller, { grant: "desktop-view" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(native.openDesktopSession).toHaveBeenCalledOnce();
  });

  it.skip("does not apply the host screen lock gate to a saved external gateway", async () => {
    const f = fixture();
    const caller = { ...f.caller("owner"), nativeAllowed: () => false };
    expect((await f.service.open(caller, { grant: "desktop-view" })).status).toBe("opened");
    f.service.reconcileNativeAccess();
    expect(f.service.activeSessions).toBe(1);
  });

  it("leases one virtual display to its creator, not its viewer, and leaves physical screens intact", async () => {
    const config = { ...defaultDesktopConfig("win32"), enabled: false };
    const physical = { id: "physical", label: "Physical", width: 1920, height: 1080 };
    const virtual = {
      id: "owned",
      label: "Virtual",
      width: 1280,
      height: 720,
      kind: "virtual" as const,
    };
    let screens = [physical] as (typeof physical | typeof virtual)[];
    let activeScreenId: string | undefined;
    const remove = vi.fn(async (screenId: string) => {
      if (screenId !== activeScreenId)
        return {
          status: "denied" as const,
          code: "STREAM_ACCESS_DENIED" as const,
          reason: "not-owned" as const,
        };
      activeScreenId = undefined;
      screens = [physical];
      return { status: "removed" as const };
    });
    const native = {
      hasEngine: () => true,
      listDesktopScreens: () => screens,
      virtualDisplayCapability: () => ({
        state: "ready" as const,
        modes: [{ width: 1280, height: 720, refreshHz: 60 }],
        automaticMode: true as const,
        maxDisplays: 1 as const,
        ...(activeScreenId ? { activeScreenId } : {}),
      }),
      createVirtualDisplay: vi.fn(async () => {
        activeScreenId = virtual.id;
        screens = [physical, virtual];
        return { status: "created" as const, screenId: virtual.id };
      }),
      removeVirtualDisplay: remove,
      openDesktopSession: vi.fn(() => ({
        status: "opened" as const,
        session: {
          sessionId: "virtual-session",
          sourceId: virtual.id,
          grant: "view" as const,
          encoder: "software" as const,
        },
      })),
      bindViewer: vi.fn(() => vi.fn()),
      signalSession: vi.fn(() => true),
      sendInput: vi.fn(() => ({ status: "denied" as const })),
      getSession: vi.fn(() => ({ sessionId: "virtual-session" })),
      closeSession: vi.fn(),
    };
    const service = new WholeDesktopService({
      store: { read: () => ({ config, password: "" }), write: vi.fn() },
      native,
      virtualDisplayAllowed: () => true,
    });
    services.push(service);
    const ownerAbort = new AbortController();
    const owner = {
      source: {},
      kind: "owner" as const,
      signal: ownerAbort.signal,
      allowed: () => true,
    };
    const mode = { width: 1280, height: 720, refreshHz: 60 };
    expect((await service.status("owner", () => true, true)).virtualDisplay?.state).toBe("ready");
    expect((await service.status("viewer", () => true, false)).virtualDisplay).toBeUndefined();
    expect(await service.createVirtualDisplay({ ...owner, kind: "viewer" }, mode)).toMatchObject({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(
      await service.createVirtualDisplay(
        { ...owner, kind: "viewer" },
        { kind: "custom", width: 390, height: 844, refreshHz: 60 },
      ),
    ).toMatchObject({ status: "denied", code: "STREAM_ACCESS_DENIED" });
    expect(native.createVirtualDisplay).not.toHaveBeenCalled();
    expect(await service.createVirtualDisplay(owner, { kind: "automatic" })).toEqual({
      status: "created",
      screenId: "owned",
    });
    expect(native.createVirtualDisplay).toHaveBeenCalledWith({ kind: "automatic" });
    expect(
      (await service.status("owner", () => true, true, owner.source)).virtualDisplay?.canRemove,
    ).toBe(true);
    const otherOwner = { ...owner, source: {} };
    expect(
      (await service.status("owner", () => true, true, otherOwner.source)).virtualDisplay
        ?.canRemove,
    ).toBe(false);
    expect(await service.removeVirtualDisplay(otherOwner, "owned")).toMatchObject({
      status: "denied",
      reason: "not-owned",
    });
    expect(await service.createVirtualDisplay(owner, mode)).toMatchObject({
      status: "denied",
      reason: "busy",
    });
    const viewerAbort = new AbortController();
    const viewer: DesktopCaller = {
      source: {},
      kind: "viewer",
      signal: viewerAbort.signal,
      allowed: () => true,
      data: vi.fn(),
      ended: vi.fn(),
    };
    const opened = await service.open(viewer, { grant: "desktop-view", screenId: "owned" });
    expect(opened).toEqual({ status: "denied", code: "STREAM_ACCESS_DENIED" });
    expect(remove).not.toHaveBeenCalled();
    expect(screens).toContainEqual(physical);
    expect(await service.removeVirtualDisplay(owner, "physical")).toMatchObject({
      status: "denied",
      reason: "not-owned",
    });
    ownerAbort.abort();
    await expect.poll(() => remove.mock.calls.length, { timeout: 10_000 }).toBe(1);
    expect(remove).toHaveBeenCalledWith("owned");
    expect(screens).toEqual([physical]);
  });
  it("releases a timed-out Remove lease only after trusted registration loses its exact screen", async () => {
    const config = { ...defaultDesktopConfig("win32"), enabled: false };
    const physical = { id: "physical", label: "Physical", width: 1920, height: 1080 };
    const first = {
      id: "virtual-first",
      label: "Virtual",
      width: 1280,
      height: 720,
      kind: "virtual" as const,
    };
    const second = { ...first, id: "virtual-second" };
    let screens = [physical] as (typeof physical | typeof first)[];
    let activeScreenId: string | undefined;
    let next = first;
    let holdRemove = false;
    let finishRemove!: () => void;
    const removeHold = new Promise<void>((resolve) => {
      finishRemove = resolve;
    });
    const onLeaseEnd = vi.fn();
    const native = {
      listDesktopScreens: () => screens,
      virtualDisplayCapability: () => ({
        state: "ready" as const,
        modes: [{ width: 1280, height: 720, refreshHz: 60 }],
        maxDisplays: 1 as const,
        ...(activeScreenId ? { activeScreenId } : {}),
      }),
      createVirtualDisplay: vi.fn(async () => {
        activeScreenId = next.id;
        screens = [physical, next];
        return { status: "created" as const, screenId: next.id };
      }),
      removeVirtualDisplay: vi.fn(async () => {
        if (holdRemove) await removeHold;
        return {
          status: "denied" as const,
          code: "STREAM_UNAVAILABLE" as const,
          reason: "not-ready" as const,
        };
      }),
      openDesktopSession: vi.fn(),
      bindViewer: vi.fn(),
      signalSession: vi.fn(),
      sendInput: vi.fn(),
      getSession: vi.fn(),
      closeSession: vi.fn(),
    };
    const service = new WholeDesktopService({
      store: { read: () => ({ config, password: "" }), write: vi.fn() },
      native,
      virtualDisplayAllowed: () => true,
    });
    services.push(service);
    const owner = {
      source: {},
      kind: "owner" as const,
      signal: new AbortController().signal,
      allowed: () => true,
      onLeaseEnd,
    };
    const mode = { width: 1280, height: 720, refreshHz: 60 };
    expect(await service.createVirtualDisplay(owner, mode)).toMatchObject({
      status: "created",
      screenId: first.id,
    });
    expect(await service.removeVirtualDisplay(owner, first.id)).toMatchObject({ status: "denied" });
    expect(await service.createVirtualDisplay(owner, mode)).toMatchObject({ reason: "busy" });
    expect(onLeaseEnd).not.toHaveBeenCalled();
    activeScreenId = undefined;
    screens = [physical];
    expect(
      (await service.status("owner", () => true, true, owner.source)).virtualDisplay
        ?.activeScreenId,
    ).toBeUndefined();
    expect(onLeaseEnd).toHaveBeenCalledOnce();
    next = second;
    expect(await service.createVirtualDisplay(owner, mode)).toMatchObject({
      status: "created",
      screenId: second.id,
    });
    expect(
      (await service.status("owner", () => true, true, owner.source)).virtualDisplay
        ?.activeScreenId,
    ).toBe(second.id);
    expect(onLeaseEnd).toHaveBeenCalledOnce();
    holdRemove = true;
    const removing = service.removeVirtualDisplay(owner, second.id);
    await vi.waitFor(() => expect(native.removeVirtualDisplay).toHaveBeenCalledTimes(2));
    activeScreenId = undefined;
    screens = [physical];
    await service.status("owner", () => true, true, owner.source);
    expect(await service.createVirtualDisplay(owner, mode)).toMatchObject({ reason: "busy" });
    finishRemove();
    expect(await removing).toMatchObject({ status: "denied" });
    expect(onLeaseEnd).toHaveBeenCalledTimes(2);
  });
  it("holds the create slot through failed registration cleanup", async () => {
    const config = { ...defaultDesktopConfig("win32"), enabled: false };
    let finishCleanup!: () => void;
    const cleanup = new Promise<void>((resolve) => {
      finishCleanup = resolve;
    });
    const native = {
      listDesktopScreens: () => [],
      virtualDisplayCapability: () => ({
        state: "ready" as const,
        modes: [],
        maxDisplays: 1 as const,
      }),
      createVirtualDisplay: vi.fn(async () => ({
        status: "created" as const,
        screenId: "virtual-first",
      })),
      removeVirtualDisplay: vi.fn(async () => {
        await cleanup;
        return { status: "removed" as const };
      }),
      openDesktopSession: vi.fn(),
      bindViewer: vi.fn(),
      signalSession: vi.fn(),
      sendInput: vi.fn(),
      getSession: vi.fn(),
      closeSession: vi.fn(),
    };
    const service = new WholeDesktopService({
      store: { read: () => ({ config, password: "" }), write: vi.fn() },
      native,
      virtualDisplayAllowed: () => true,
    });
    services.push(service);
    const owner = {
      source: {},
      kind: "owner" as const,
      signal: new AbortController().signal,
      allowed: () => true,
    };
    const mode = { width: 1280, height: 720, refreshHz: 60 };
    const first = service.createVirtualDisplay(owner, mode);
    await vi.waitFor(() => expect(native.removeVirtualDisplay).toHaveBeenCalledOnce());
    expect(await service.createVirtualDisplay({ ...owner, source: {} }, mode)).toMatchObject({
      status: "denied",
      reason: "busy",
    });
    expect(native.createVirtualDisplay).toHaveBeenCalledOnce();
    finishCleanup();
    expect(await first).toMatchObject({ status: "denied", reason: "create-failed" });
  });
  it("distinguishes a disconnected native bridge from optional gateway setup", async () => {
    const config = { ...defaultDesktopConfig("win32"), enabled: false };
    const service = new WholeDesktopService({
      store: { read: () => ({ config, password: "" }), write: vi.fn() },
      native: {
        hasEngine: () => false,
        listDesktopScreens: () => [],
        openDesktopSession: vi.fn(),
        bindViewer: vi.fn(),
        signalSession: vi.fn(),
        sendInput: vi.fn(),
        getSession: vi.fn(),
        closeSession: vi.fn(),
      },
    });
    services.push(service);
    expect(await service.status("owner", () => true)).toMatchObject({
      available: false,
      reason: "not-configured",
      nativeHostState: "disconnected",
    });
  });
  it("denies Viewer desktop status and never probes or opens a saved gateway", async () => {
    const f = fixture();
    expect(await f.service.status("viewer", () => true)).toMatchObject({
      available: false,
      protocol: null,
      reason: "access-denied",
    });
    expect(f.probe).not.toHaveBeenCalled();
    expect(f.probeTarget).not.toHaveBeenCalled();
    const viewer = f.caller("viewer");
    expect(await f.service.open(viewer, { grant: "desktop-control" })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(await f.service.open(viewer, { grant: "desktop-control", mode: "legacy" })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(f.connect).not.toHaveBeenCalled();
  });
  it.each([undefined, false, true])(
    "opens a native screen with systemAudio=%s and retains permission denials",
    async (systemAudio) => {
      const config = { ...defaultDesktopConfig("win32"), enabled: false };
      const signal = { kind: "offer" as const, sdp: "offer" };
      let sink: ((value: typeof signal) => void) | undefined;
      const native = {
        listDesktopScreens: () => [
          { id: "desktop-screen-1", label: "Display 1", width: 1920, height: 1080 },
        ],
        openDesktopSession: vi.fn(() => ({
          status: "opened" as const,
          session: {
            sessionId: "native-1",
            sourceId: "desktop-screen-1",
            grant: "view" as const,
            encoder: "software" as const,
          },
        })),
        bindViewer: vi.fn((_id: string, listener: (value: typeof signal) => void) => {
          sink = listener;
          return vi.fn();
        }),
        signalSession: vi.fn(() => true),
        sendInput: vi.fn(() => ({ status: "accepted" as const })),
        getSession: vi.fn(() => ({ sessionId: "native-1" })),
        closeSession: vi.fn(),
      };
      const service = new WholeDesktopService({
        store: { read: () => ({ config, password: "" }), write: vi.fn() },
        native,
      });
      services.push(service);
      expect(await service.status("owner", () => true)).toMatchObject({
        protocol: "native",
        systemAudio: true,
        quality: { maxBitrateKbps: 50_000, maxFrameRate: 120, dynamic: false },
      });
      expect((await service.status("owner", () => false)).reason).toBe("access-denied");
      const abort = new AbortController();
      const caller: DesktopCaller = {
        source: {},
        kind: "owner",
        signal: abort.signal,
        allowed: () => true,
        data: vi.fn(),
        signalNative: vi.fn(),
        ended: vi.fn(),
      };
      expect(
        await service.open(
          { ...caller, kind: "viewer" },
          {
            grant: "desktop-control",
            mode: "legacy",
          },
        ),
      ).toEqual({ status: "denied", code: "STREAM_ACCESS_DENIED" });
      expect(native.openDesktopSession).not.toHaveBeenCalled();
      expect(
        (await service.open({ ...caller, allowed: () => false }, { grant: "desktop-control" }))
          .status,
      ).toBe("denied");
      expect(native.openDesktopSession).not.toHaveBeenCalled();
      expect(
        (await service.open(caller, { grant: "desktop-view", screenId: "forged" })).status,
      ).toBe("denied");
      const result = await service.open(caller, {
        grant: "desktop-view",
        ...(systemAudio === undefined ? {} : { systemAudio }),
        maxWidth: 2560,
        maxHeight: 1440,
        maxBitrateKbps: 20_000,
        maxFrameRate: 60,
      });
      if (result.status !== "opened") throw new Error();
      expect(result.session.protocol).toBe("native");
      expect(native.openDesktopSession).toHaveBeenCalledWith(
        expect.objectContaining({
          screenId: "desktop-screen-1",
          grant: "view",
          systemAudio: systemAudio === true,
          maxWidth: 2560,
          maxHeight: 1440,
          maxBitrateKbps: 20_000,
          maxFrameRate: 60,
        }),
      );
      sink?.(signal);
      expect(caller.signalNative).not.toHaveBeenCalled();
      expect(service.attach({}, result.session.sessionId, result.session.transport!)).toBe(false);
      expect(
        service.attach(caller.source, result.session.sessionId, result.session.transport!),
      ).toBe(true);
      expect(
        service.attach(caller.source, result.session.sessionId, result.session.transport!),
      ).toBe(false);
      expect(caller.signalNative).toHaveBeenCalledWith(result.session.sessionId, signal);
      expect(
        service.nativeInput(caller.source, result.session.sessionId, { kind: "key", key: "a" }),
      ).toBe(false);
      expect(native.sendInput).not.toHaveBeenCalled();
      abort.abort();
      expect(native.closeSession).toHaveBeenCalledWith(result.session.sessionId);
      expect(caller.ended).toHaveBeenCalledWith(result.session.sessionId, "STREAM_REVOKED");
    },
  );
  it("closes a native engine session if replayed signals overflow or binding fails", async () => {
    const config = { ...defaultDesktopConfig("win32"), enabled: false };
    const unbind = vi.fn();
    const native = {
      listDesktopScreens: () => [
        { id: "desktop-screen-1", label: "Display", width: 800, height: 600 },
      ],
      openDesktopSession: vi.fn(() => ({
        status: "opened" as const,
        session: {
          sessionId: "native-1",
          sourceId: "desktop-screen-1",
          grant: "view" as const,
          encoder: "software" as const,
        },
      })),
      bindViewer: vi.fn((_id: string, sink: (signal: { kind: "offer"; sdp: string }) => void) => {
        sink({ kind: "offer", sdp: "x".repeat(512_000) });
        return unbind;
      }),
      signalSession: vi.fn(() => true),
      sendInput: vi.fn(() => ({ status: "accepted" as const })),
      getSession: vi.fn(() => ({ sessionId: "native-1" })),
      closeSession: vi.fn(),
    };
    const service = new WholeDesktopService({
      store: { read: () => ({ config, password: "" }), write: vi.fn() },
      native,
    });
    services.push(service);
    const caller: DesktopCaller = {
      source: {},
      kind: "owner",
      signal: new AbortController().signal,
      allowed: () => true,
      data: vi.fn(),
      ended: vi.fn(),
    };
    expect(await service.open(caller, { grant: "desktop-view" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(native.closeSession).toHaveBeenCalledWith("native-1");
    expect(unbind).toHaveBeenCalledOnce();
    expect(service.activeSessions).toBe(0);
    native.bindViewer.mockImplementationOnce(() => {
      throw new Error("closed engine");
    });
    expect(await service.open(caller, { grant: "desktop-view" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(native.closeSession).toHaveBeenCalledTimes(2);
    expect(service.activeSessions).toBe(0);
  });
  it.skip("allows only a declared bounded clipboard stream when the owner enables clipboard", async () => {
    const f = fixture(),
      caller = f.caller();
    f.config.clipboard = true;
    const result = await f.service.open(caller, { grant: "desktop-control" });
    if (result.status !== "opened") throw new Error();
    const { sessionId, transport } = result.session;
    f.service.attach(caller.source, sessionId, transport!);
    expect(
      f.service.input(caller.source, sessionId, [
        ["clipboard", "1", "text/plain"],
        ["blob", "1", "aGk="],
        ["end", "1"],
      ]),
    ).toBe(true);
    expect(f.service.input(caller.source, sessionId, [["blob", "2", "aGk="]])).toBe(false);
    expect(caller.ended).toHaveBeenCalledWith(sessionId, "STREAM_INPUT_DENIED");
  });
  it("denies app-only authority before making any network connection", async () => {
    const f = fixture(),
      caller = f.caller();
    caller.allowed.mockReturnValue(false);
    expect(await f.service.open(caller, { grant: "desktop-control" })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(f.connect).not.toHaveBeenCalled();
  });
  it.skip("binds attach, input and stop to the original physical source and consumes the token once", async () => {
    const f = fixture(),
      caller = f.caller();
    const result = await f.service.open(caller, { grant: "desktop-control" });
    if (result.status !== "opened") throw new Error();
    const { sessionId, transport } = result.session;
    expect(f.service.attach({}, sessionId, transport!)).toBe(false);
    expect(f.service.stop({}, sessionId)).toBe(false);
    expect(f.service.attach(caller.source, sessionId, transport!)).toBe(true);
    expect(f.service.attach(caller.source, sessionId, transport!)).toBe(false);
    expect(f.service.input({}, sessionId, [["key", "65", "1"]])).toBe(false);
    expect(f.service.input(caller.source, sessionId, [["key", "65", "1"]])).toBe(true);
    expect(f.pipeline.send).toHaveBeenCalledWith([["key", "65", "1"]]);
    caller.allowed.mockReturnValue(false);
    f.args().onInstruction(["sync", "1"]);
    expect(caller.data).not.toHaveBeenCalled();
    expect(f.pipeline.close).toHaveBeenCalled();
    expect(caller.ended).toHaveBeenCalledWith(sessionId, "STREAM_REVOKED");
  });
  it.skip("view-only sessions accept display acknowledgements and reject keyboard input", async () => {
    const f = fixture(),
      caller = f.caller();
    const result = await f.service.open(caller, { grant: "desktop-view" });
    if (result.status !== "opened") throw new Error();
    const { sessionId, transport } = result.session;
    expect(f.args().readOnly).toBe(true);
    f.service.attach(caller.source, sessionId, transport!);
    expect(f.service.input(caller.source, sessionId, [["sync", "123"]])).toBe(true);
    expect(f.service.input(caller.source, sessionId, [["key", "65", "1"]])).toBe(false);
    expect(caller.ended).toHaveBeenCalledWith(sessionId, "STREAM_INPUT_DENIED");
  });
  it.skip("buffers only until attach and closes when no client attaches", async () => {
    vi.useFakeTimers();
    const f = fixture(),
      caller = f.caller();
    const result = await f.service.open(caller, { grant: "desktop-view" });
    if (result.status !== "opened") throw new Error();
    f.args().onInstruction(["size", "0", "1280", "720"]);
    expect(caller.data).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(16_000);
    expect(f.pipeline.close).toHaveBeenCalled();
    expect((await f.service.open(f.caller(), { grant: "desktop-control" })).status).toBe("opened");
  });
  it.skip("denies handshake injection and unbounded or file-transfer instructions", async () => {
    for (const instruction of [
      ["select", "ssh"],
      ["connect", "evil"],
      ["file", "1", "text/plain", "a"],
      ["clipboard", "1", "text/plain"],
      ["mouse", "-1", "1", "1"],
    ]) {
      const f = fixture(),
        caller = f.caller("owner");
      const result = await f.service.open(caller, { grant: "desktop-control" });
      if (result.status !== "opened") throw new Error();
      f.service.attach(caller.source, result.session.sessionId, result.session.transport!);
      expect(f.service.input(caller.source, result.session.sessionId, [instruction])).toBe(false);
      expect(f.pipeline.send).not.toHaveBeenCalled();
    }
  });
});
