import { DIRECT_INPUT_LEASE_MS } from "@getpaseo/protocol/remote-desktop";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RemoteStreamEngine, StreamEngineRegistry } from "../stream-relay/index.js";
import type { StreamEngineTransport } from "../stream-relay/index.js";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";

type Sent = Parameters<StreamEngineTransport["send"]>[0];

interface RigOptions {
  engineSupports?: boolean;
  viewerAsks?: boolean;
  grant?: "desktop-control" | "desktop-view";
  permission?: boolean;
  /** False builds a caller with no permission question at all. */
  answersPermission?: boolean;
  /** What the engine advertises beyond absolute pointer input. */
  pointerModes?: Array<"relative" | "pen" | "touch">;
}

/** The real service over the real engine registry; only the engine wire is recorded. */
async function rig(options: RigOptions = {}) {
  let allowed = true;
  let unlocked = true;
  let permitted = options.permission ?? true;
  const sent: Sent[] = [];
  const registry = new StreamEngineRegistry();
  const engine = new RemoteStreamEngine(
    {
      sources: [],
      desktopScreens: [{ id: "display", label: "Display", width: 1280, height: 720 }],
      capabilities: {
        encoders: ["software"],
        pointerSpace: "normalized",
        ...(options.engineSupports === false ? {} : { directInput: true as const }),
        ...(options.pointerModes ? { pointerModes: options.pointerModes } : {}),
      },
    },
    { send: (message) => void sent.push(message) },
  );
  registry.activate(engine);
  const service = new WholeDesktopService({
    store: {
      read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
      write: vi.fn(),
    },
    native: registry,
  });
  const abort = new AbortController();
  const ended = vi.fn();
  const caller: DesktopCaller = {
    source: {},
    kind: "owner",
    allowed: () => allowed,
    nativeInputAllowed: () => unlocked,
    ...(options.answersPermission === false ? {} : { inputPermitted: () => permitted }),
    signal: abort.signal,
    data: vi.fn(),
    ended,
  };
  const opened = await service.open(caller, {
    grant: options.grant ?? "desktop-control",
    ...(options.viewerAsks === false ? {} : { directInput: true }),
  });
  if (opened.status !== "opened") throw new Error("expected native session");
  const leases = () => sent.filter((message) => message.type === "stream.engine.input.lease");
  return {
    service,
    caller,
    opened,
    abort,
    ended,
    sent,
    leases,
    ttls: () => leases().map((lease) => ("ttlMs" in lease ? lease.ttlMs : undefined)),
    attach: () =>
      service.attach(caller.source, opened.session.sessionId, opened.session.transport!),
    revoke: () => {
      allowed = false;
    },
    lock: () => {
      unlocked = false;
    },
    forbid: () => {
      permitted = false;
    },
  };
}

describe("direct desktop input authority", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("an attached control session is confirmed at once and every 250 ms", async () => {
    const f = await rig();
    expect(f.opened.session.directInput).toBe(true);
    expect(f.sent.find((message) => message.type === "stream.engine.open.request")).toMatchObject({
      directInput: true,
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(f.leases()).toEqual([]);
    f.attach();
    expect(f.ttls()).toEqual([DIRECT_INPUT_LEASE_MS]);
    await vi.advanceTimersByTimeAsync(500);
    expect(f.ttls()).toEqual([1_000, 1_000, 1_000]);
    f.service.close();
  });

  test.each([
    ["the engine cannot take it", { engineSupports: false }],
    ["the viewer does not ask", { viewerAsks: false }],
    ["the session only views", { grant: "desktop-view" as const }],
  ])("no direct input when %s", async (_name, options) => {
    const f = await rig(options);
    expect(f.opened.session.directInput).toBeUndefined();
    expect(
      f.sent.find((message) => message.type === "stream.engine.open.request"),
    ).not.toHaveProperty("directInput");
    f.attach();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(f.leases()).toEqual([]);
    f.service.close();
  });

  test("revocation ends the session and sends no further confirmation", async () => {
    const f = await rig();
    f.attach();
    f.revoke();
    await vi.advanceTimersByTimeAsync(250);
    expect(f.ended).toHaveBeenCalledWith(f.opened.session.sessionId, "STREAM_REVOKED");
    expect(f.sent.at(-1)).toMatchObject({ type: "stream.engine.stop" });
    expect(f.ttls()).toEqual([1_000]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(f.ttls()).toEqual([1_000]);
  });

  test("a lock report and a policy change reach the host without waiting for the timer", async () => {
    const f = await rig();
    f.attach();
    f.lock();
    f.service.reconcileNativeAccess();
    expect(f.ttls()).toEqual([1_000, 0]);
    f.revoke();
    f.service.reconcileAccess();
    expect(f.ended).toHaveBeenCalledWith(f.opened.session.sessionId, "STREAM_REVOKED");
    f.service.close();
  });

  test("losing the permission to send input withdraws direct input, not the view", async () => {
    const f = await rig();
    f.attach();
    f.forbid();
    await vi.advanceTimersByTimeAsync(250);
    expect(f.ttls()).toEqual([1_000, 0]);
    expect(f.ended).not.toHaveBeenCalled();
    f.service.close();
  });

  test("a caller that cannot answer the permission question is never confirmed", async () => {
    const f = await rig({ answersPermission: false });
    f.attach();
    expect(f.ttls()).toEqual([0]);
    f.service.close();
  });

  test("stopping and disconnecting end the confirmations", async () => {
    for (const end of ["stop", "disconnect"] as const) {
      const f = await rig();
      f.attach();
      if (end === "stop") f.service.stop(f.caller.source, f.opened.session.sessionId);
      else f.abort.abort();
      const count = f.leases().length;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(f.leases()).toHaveLength(count);
    }
  });

  test("status advertises direct input only for an engine that takes it", async () => {
    for (const supports of [true, false]) {
      const f = await rig({ engineSupports: supports });
      const status = await f.service.status("owner", () => true);
      expect(status.directInput).toBe(supports ? true : undefined);
      f.service.close();
    }
  });

  test("status advertises pointer modes only with direct input, and only what the engine lists", async () => {
    const listed = await rig({ pointerModes: ["relative", "touch"] });
    expect((await listed.service.status("owner", () => true)).pointerModes).toEqual([
      "relative",
      "touch",
    ]);
    listed.service.close();
    // An engine that lists none, and an older engine that does not know the field, offer none.
    for (const options of [{}, { pointerModes: [] }] as const) {
      const none = await rig(options);
      expect(await none.service.status("owner", () => true)).not.toHaveProperty("pointerModes");
      none.service.close();
    }
    // Without the direct channel the relay would carry every motion event, so nothing is offered.
    const relayed = await rig({ engineSupports: false, pointerModes: ["relative"] });
    expect(await relayed.service.status("owner", () => true)).not.toHaveProperty("pointerModes");
    relayed.service.close();
  });
});
