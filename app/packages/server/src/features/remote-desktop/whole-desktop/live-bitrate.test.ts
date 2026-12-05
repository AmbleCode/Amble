import { expect, test, vi } from "vitest";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";
import type { StreamBitrateResult } from "@getpaseo/protocol/remote-desktop";
import { DesktopSessionController } from "./session.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";

async function rig(capable = true, grant: "desktop-view" | "desktop-control" = "desktop-view") {
  let allowed = true,
    nativeAllowed = true,
    sourceId = "screen",
    support = capable;
  const abort = new AbortController();
  const descriptor = () => ({
    sessionId: "s",
    sourceId,
    grant: grant === "desktop-view" ? ("view" as const) : ("control" as const),
    encoder: "software" as const,
    ...(capable ? { liveBitrateUpdate: true as const } : {}),
  });
  const update = vi.fn(
    async (_id: string, value: number | null): Promise<StreamBitrateResult> => ({
      status: "applied",
      maxBitrateKbps: value,
      effectiveMaxBitrateKbps: Math.min(value ?? 50_000, 8_000),
    }),
  );
  const close = vi.fn();
  const input = vi.fn(() => ({ status: "accepted" as const }));
  const service = new WholeDesktopService({
    store: {
      read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
      write: vi.fn(),
    },
    native: {
      getCapabilities: () => ({
        encoders: ["software"],
        ...(support ? { liveBitrateUpdate: true as const } : {}),
      }),
      listDesktopScreens: () => [{ id: "screen", label: "Screen", width: 1280, height: 720 }],
      openDesktopSession: () => ({ status: "opened", session: descriptor() }),
      bindViewer: () => () => {},
      signalSession: () => true,
      sendInput: input,
      getSession: descriptor,
      closeSession: close,
      updateBitrate: update,
    },
  });
  const caller: DesktopCaller = {
    kind: "owner",
    source: {},
    allowed: () => allowed,
    nativeAllowed: () => nativeAllowed,
    nativeInputAllowed: () => false,
    signal: abort.signal,
    data: vi.fn(),
    ended: vi.fn(),
  };
  const opened = await service.open(caller, { grant });
  if (opened.status !== "opened") throw new Error("expected open");
  return {
    service,
    caller,
    opened,
    update,
    close,
    input,
    abort,
    attach: () => service.attach(caller.source, "s", opened.session.transport!),
    revoke: () => {
      allowed = false;
    },
    lock: () => {
      nativeAllowed = false;
    },
    sourceChanged: () => {
      sourceId = "other";
    },
    unsupported: () => {
      support = false;
    },
  };
}

test("view-only native tuning retains media authority and input denial without reopening", async () => {
  const f = await rig();
  try {
    expect(f.opened.session.liveBitrateUpdate).toBe(true);
    expect((await f.service.status("owner", () => true)).liveBitrateUpdate).toBe(true);
    f.attach();
    expect(await f.service.updateBitrate(f.caller.source, "s", 20_000)).toEqual({
      status: "applied",
      maxBitrateKbps: 20_000,
      effectiveMaxBitrateKbps: 8_000,
    });
    expect(f.service.nativeInput(f.caller.source, "s", { kind: "key", key: "a" })).toBe(false);
    expect(f.input).not.toHaveBeenCalled();
    expect(f.close).not.toHaveBeenCalled();
    expect(f.service.activeSessions).toBe(1);
  } finally {
    f.service.close();
  }
});

test("unattached, sibling, missing session and invalid bounds dispatch no capture command", async () => {
  const f = await rig();
  try {
    expect((await f.service.updateBitrate(f.caller.source, "s", 2_000)).status).toBe("denied");
    f.attach();
    for (const [source, id, value] of [
      [{}, "s", 2_000],
      [f.caller.source, "other", 2_000],
      [f.caller.source, "s", 999],
      [f.caller.source, "s", 50_001],
      [f.caller.source, "s", NaN],
    ] as const)
      expect((await f.service.updateBitrate(source, id, value)).status).toBe("denied");
    expect(f.update).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("older capability is absent and no live update is forwarded", async () => {
  const f = await rig(false);
  try {
    expect(f.opened.session.liveBitrateUpdate).toBeUndefined();
    expect((await f.service.status("owner", () => true)).liveBitrateUpdate).toBeUndefined();
    f.attach();
    expect(await f.service.updateBitrate(f.caller.source, "s", null)).toMatchObject({
      status: "denied",
      reason: "unsupported",
    });
    expect(f.update).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test.each(["revoke", "lock", "sourceChanged", "unsupported", "stop", "abort"] as const)(
  "pending result is fenced after %s",
  async (change) => {
    const f = await rig();
    let finish!: (result: StreamBitrateResult) => void;
    f.update.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    try {
      f.attach();
      const pending = f.service.updateBitrate(f.caller.source, "s", 2_000);
      if (change === "stop") f.service.stop(f.caller.source, "s");
      else if (change === "abort") f.abort.abort();
      else f[change]();
      finish({ status: "applied", maxBitrateKbps: 2_000, effectiveMaxBitrateKbps: 2_000 });
      expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    } finally {
      f.service.close();
    }
  },
);

test("controller cannot deliver an old bitrate result onto a replacement physical transport", async () => {
  const source = {},
    replacement = {};
  const sent: unknown[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(source, true);
  let finish!: (result: StreamBitrateResult) => void;
  const updateBitrate = vi.fn(
    () =>
      new Promise<StreamBitrateResult>((resolve) => {
        finish = resolve;
      }),
  );
  const controller = new DesktopSessionController({
    service: { updateBitrate } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    canConfigure: () => false,
    reply: (message) => delivery.reply(message),
  });
  const message = {
    type: "stream.desktop.bitrate.request" as const,
    requestId: "r",
    sessionId: "s",
    maxBitrateKbps: 2_000,
  };
  try {
    const pending = delivery.request(source, message, () => controller.dispatch(message)!);
    await vi.waitFor(() => expect(updateBitrate).toHaveBeenCalledOnce());
    await delivery.detach(source);
    delivery.attach(replacement, true);
    finish({ status: "applied", maxBitrateKbps: 2_000, effectiveMaxBitrateKbps: 2_000 });
    await pending;
    expect(sent).toHaveLength(0);
  } finally {
    await delivery.close();
  }
});
