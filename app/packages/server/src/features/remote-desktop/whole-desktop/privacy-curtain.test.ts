import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { StreamDesktopPrivacyCurtainResult } from "@getpaseo/protocol/whole-desktop";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";
import { DesktopSessionController } from "./session.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

interface RigOptions {
  grant?: "desktop-view" | "desktop-control";
  kind?: "owner" | "viewer";
  hostCanCover?: boolean;
  settingOn?: boolean;
}

async function rig(options: RigOptions = {}) {
  const { grant = "desktop-control", kind = "owner", hostCanCover = true } = options;
  let allowed = true;
  let settingOn = options.settingOn ?? true;
  let hostCovered = false;
  let sessionAlive = true;
  const abort = new AbortController();
  const descriptor = () => ({
    sessionId: "s",
    sourceId: "screen",
    grant: grant === "desktop-view" ? ("view" as const) : ("control" as const),
    encoder: "software" as const,
  });
  const asks: string[] = [];
  const privacyCurtain = vi.fn(
    async (action: "engage" | "release" | "status"): Promise<StreamDesktopPrivacyCurtainResult> => {
      asks.push(action);
      if (action === "engage") hostCovered = true;
      if (action === "release") hostCovered = false;
      return { status: "applied", active: hostCovered };
    },
  );
  const releasePrivacyCurtain = vi.fn(() => {
    hostCovered = false;
  });
  const service = new WholeDesktopService({
    store: {
      read: () => ({ config: defaultDesktopConfig("darwin"), password: "" }),
      write: vi.fn(),
    },
    privacyCurtainEnabled: () => settingOn,
    native: {
      getCapabilities: () => ({
        encoders: ["software"],
        ...(hostCanCover ? { privacyCurtain: true as const } : {}),
      }),
      privacyCurtainAvailable: () => hostCanCover,
      privacyCurtain,
      releasePrivacyCurtain,
      listDesktopScreens: () => [{ id: "screen", label: "Screen", width: 1280, height: 720 }],
      openDesktopSession: () => ({ status: "opened", session: descriptor() }),
      bindViewer: () => () => {},
      signalSession: () => true,
      sendInput: () => ({ status: "accepted" as const }),
      getSession: () => (sessionAlive ? descriptor() : null),
      closeSession: vi.fn(),
    },
  });
  const caller: DesktopCaller = {
    kind,
    source: {},
    allowed: () => allowed,
    signal: abort.signal,
    data: vi.fn(),
    ended: vi.fn(),
  };
  const opened = await service.open(caller, { grant });
  if (opened.status !== "opened") throw new Error("expected open");
  service.attach(caller.source, "s", opened.session.transport!);
  return {
    service,
    caller,
    asks,
    privacyCurtain,
    releasePrivacyCurtain,
    covered: () => hostCovered,
    revoke: () => {
      allowed = false;
    },
    turnOff: () => {
      settingOn = false;
    },
    loseSource: () => {
      sessionAlive = false;
    },
    dismissAtHost: () => {
      hostCovered = false;
    },
  };
}

test("an owner with desktop control engages and releases the cover; the host is covered in between", async () => {
  const f = await rig();
  try {
    expect((await f.service.status("owner", () => true)).privacyCurtain).toBe(true);
    expect(await f.service.privacyCurtain(f.caller.source, "s", "engage")).toEqual({
      status: "applied",
      active: true,
    });
    expect(f.covered()).toBe(true);
    expect(await f.service.privacyCurtain(f.caller.source, "s", "status")).toEqual({
      status: "applied",
      active: true,
    });
    expect(await f.service.privacyCurtain(f.caller.source, "s", "release")).toEqual({
      status: "applied",
      active: false,
    });
    expect(f.covered()).toBe(false);
  } finally {
    f.service.close();
  }
});

test("view-only access never covers the screen", async () => {
  const f = await rig({ grant: "desktop-view" });
  try {
    expect(await f.service.privacyCurtain(f.caller.source, "s", "engage")).toMatchObject({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(f.privacyCurtain).not.toHaveBeenCalled();
    expect(f.covered()).toBe(false);
  } finally {
    f.service.close();
  }
});

test("a viewer is never offered the cover, and a foreign source or unknown session is refused", async () => {
  const owner = await rig();
  try {
    expect((await owner.service.status("viewer", () => true)).privacyCurtain).toBeUndefined();
  } finally {
    owner.service.close();
  }
  const f = await rig();
  try {
    expect((await f.service.privacyCurtain({}, "s", "engage")).status).toBe("denied");
    expect((await f.service.privacyCurtain(f.caller.source, "nope", "engage")).status).toBe(
      "denied",
    );
    expect(f.privacyCurtain).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("the control is not offered, and a request is refused, when the host cannot cover", async () => {
  const f = await rig({ hostCanCover: false });
  try {
    expect((await f.service.status("owner", () => true)).privacyCurtain).toBeUndefined();
    expect(await f.service.privacyCurtain(f.caller.source, "s", "engage")).toMatchObject({
      status: "denied",
      reason: "unsupported",
    });
    expect(f.privacyCurtain).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("the setting is off by default: no capability is offered and engaging is refused", async () => {
  const f = await rig({ settingOn: false });
  try {
    expect((await f.service.status("owner", () => true)).privacyCurtain).toBeUndefined();
    expect(await f.service.privacyCurtain(f.caller.source, "s", "engage")).toMatchObject({
      status: "denied",
      reason: "disabled",
    });
    expect(f.covered()).toBe(false);
  } finally {
    f.service.close();
  }
});

test("turning the setting off lifts a cover that is already up", async () => {
  const f = await rig();
  try {
    await f.service.privacyCurtain(f.caller.source, "s", "engage");
    f.turnOff();
    f.service.reconcilePrivacyCurtain();
    expect(f.covered()).toBe(false);
    expect(f.releasePrivacyCurtain).toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("revoking access lifts the cover with the session", async () => {
  const f = await rig();
  try {
    await f.service.privacyCurtain(f.caller.source, "s", "engage");
    f.revoke();
    f.service.reconcileAccess();
    expect(f.service.activeSessions).toBe(0);
    expect(f.covered()).toBe(false);
  } finally {
    f.service.close();
  }
});

test("ending the session lifts the cover", async () => {
  const f = await rig();
  try {
    await f.service.privacyCurtain(f.caller.source, "s", "engage");
    expect(f.service.stop(f.caller.source, "s")).toBe(true);
    expect(f.covered()).toBe(false);
  } finally {
    f.service.close();
  }
});

test("losing the screen source lifts the cover within the next watcher tick", async () => {
  const f = await rig();
  try {
    await f.service.privacyCurtain(f.caller.source, "s", "engage");
    f.loseSource();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(f.service.activeSessions).toBe(0);
    expect(f.covered()).toBe(false);
  } finally {
    f.service.close();
  }
});

test("closing the service, as on shutdown, lifts the cover", async () => {
  const f = await rig();
  await f.service.privacyCurtain(f.caller.source, "s", "engage");
  f.service.close();
  expect(f.covered()).toBe(false);
});

test("the cover is renewed while held, and forgotten once the host reports it dismissed", async () => {
  const f = await rig();
  try {
    await f.service.privacyCurtain(f.caller.source, "s", "engage");
    f.asks.length = 0;
    await vi.advanceTimersByTimeAsync(5_100);
    expect(f.asks).toEqual(["engage"]);
    f.dismissAtHost();
    // The renewal after a local dismissal must not put the cover back on the machine.
    f.privacyCurtain.mockImplementationOnce(async () => ({ status: "applied", active: false }));
    await vi.advanceTimersByTimeAsync(5_100);
    f.asks.length = 0;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.asks).toEqual([]);
    expect(await f.service.privacyCurtain(f.caller.source, "s", "status")).toEqual({
      status: "applied",
      active: false,
    });
  } finally {
    f.service.close();
  }
});

test("a cover that finishes engaging after the session was lost is lifted, never kept", async () => {
  const f = await rig();
  try {
    let finish!: (result: StreamDesktopPrivacyCurtainResult) => void;
    f.privacyCurtain.mockImplementationOnce(
      () => new Promise<StreamDesktopPrivacyCurtainResult>((resolve) => (finish = resolve)),
    );
    const pending = f.service.privacyCurtain(f.caller.source, "s", "engage");
    f.service.stop(f.caller.source, "s");
    finish({ status: "applied", active: true });
    expect(await pending).toMatchObject({ status: "denied", code: "STREAM_REVOKED" });
    expect(f.releasePrivacyCurtain).toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("a helper failure reports unavailable and leaves nothing held", async () => {
  const f = await rig();
  try {
    f.privacyCurtain.mockImplementationOnce(async () => {
      throw new Error("helper crashed");
    });
    expect(await f.service.privacyCurtain(f.caller.source, "s", "engage")).toMatchObject({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(await f.service.privacyCurtain(f.caller.source, "s", "status")).toEqual({
      status: "applied",
      active: false,
    });
  } finally {
    f.service.close();
  }
});

test("the session controller answers an owner only, and never reaches the service for anyone else", async () => {
  const sent: unknown[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  const source = {};
  delivery.attach(source, true);
  const privacyCurtain = vi.fn(
    async (): Promise<StreamDesktopPrivacyCurtainResult> => ({ status: "applied", active: true }),
  );
  const message = {
    type: "stream.desktop.privacy-curtain.request" as const,
    requestId: "r",
    sessionId: "s",
    action: "engage" as const,
  };
  const make = (kind: "owner" | "viewer") =>
    new DesktopSessionController({
      service: { privacyCurtain } as unknown as WholeDesktopService,
      delivery,
      kind,
      allowed: () => true,
      canConfigure: () => false,
      reply: (reply) => delivery.reply(reply),
    });
  await delivery
    .request(source, message, () => make("viewer").dispatch(message)!)
    .catch(() => undefined);
  expect(privacyCurtain).not.toHaveBeenCalled();
  expect(sent).toEqual([]);
  await delivery.request(source, message, () => make("owner").dispatch(message)!);
  expect(privacyCurtain).toHaveBeenCalledWith(source, "s", "engage");
  expect(sent).toContainEqual({
    type: "stream.desktop.privacy-curtain.response",
    payload: { requestId: "r", result: { status: "applied", active: true } },
  });
});
