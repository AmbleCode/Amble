import { describe, expect, it, vi } from "vitest";
import { DaemonClient } from "../../daemon-client";

// COMPAT gating for the Stage 9 requests (ADR-0184, ADR-0185, ADR-0186): a host that does not
// advertise the flag is never sent the request, so the previous release stays safe.

type Features = Record<string, boolean | undefined> | undefined;

function fakeClient(features: Features, response?: { error: string | null; result: unknown }) {
  const send = vi.fn(async () => response ?? { error: null, result: null });
  const self = {
    getLastServerInfoMessage: () => (features === undefined ? null : { features }),
    hostFeatures: () => features,
    sendNamespacedCorrelatedSessionRequest: send,
  };
  return { self, send };
}

const proto = DaemonClient.prototype as unknown as Record<
  string,
  (this: unknown, request: unknown) => Promise<unknown>
>;

const TRANSCRIPT_REQUEST = { action: "read", projectId: "project-1" };
const HANDOFF_RECOVERY_REQUEST = { action: "list" };
const TRIGGERS_REQUEST = { action: "list" };
// The gate throws before the request is parsed, so the shape does not matter for the absent cases.
const AUTOREVIEW_REQUEST = {};

const cases = [
  {
    method: "botRoomTranscript",
    flag: "botRoomTranscript",
    unavailable: "BOT_ROOM_TRANSCRIPT_UNAVAILABLE",
    request: TRANSCRIPT_REQUEST,
    sentType: "bot.room-transcript.request",
  },
  {
    method: "botRoom",
    flag: "botRoom",
    unavailable: "BOT_ROOM_UNAVAILABLE",
    request: { action: "read", projectId: "p" },
    sentType: "bot.room.request",
  },
  {
    method: "botHandoffRecovery",
    flag: "botHandoffRecovery",
    unavailable: "BOT_HANDOFF_RECOVERY_UNAVAILABLE",
    request: HANDOFF_RECOVERY_REQUEST,
    sentType: "bot.handoff-recovery.request",
  },
  {
    method: "eventTriggers",
    flag: "eventTriggers",
    unavailable: "EVENT_TRIGGER_UNAVAILABLE",
    request: TRIGGERS_REQUEST,
    sentType: "event.triggers.manage.request",
  },
  {
    method: "botComputerAutoReview",
    flag: "botComputerActions",
    unavailable: "BOT_COMPUTER_UNAVAILABLE",
    request: AUTOREVIEW_REQUEST,
    sentType: "bot.computer.request",
  },
] as const;

describe.each(cases)("$method capability gating", (c) => {
  it("sends nothing when the host has no server info yet", async () => {
    const { self, send } = fakeClient(undefined);
    await expect(proto[c.method].call(self, c.request)).rejects.toThrow(c.unavailable);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing when the host does not advertise the flag", async () => {
    const { self, send } = fakeClient({});
    await expect(proto[c.method].call(self, c.request)).rejects.toThrow(c.unavailable);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing when the flag is explicitly false", async () => {
    const { self, send } = fakeClient({ [c.flag]: false });
    await expect(proto[c.method].call(self, c.request)).rejects.toThrow(c.unavailable);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing for a truthy non-boolean flag", async () => {
    const { self, send } = fakeClient({ [c.flag]: "yes" as unknown as boolean });
    await expect(proto[c.method].call(self, c.request)).rejects.toThrow(c.unavailable);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("requests reach a host that advertises the flag", () => {
  for (const c of cases.filter((entry) => entry.method !== "botComputerAutoReview")) {
    it(`${c.method} sends ${c.sentType} and surfaces the host's error code`, async () => {
      const { self, send } = fakeClient(
        { [c.flag]: true },
        { error: "HOST_REFUSED", result: null },
      );
      await expect(proto[c.method].call(self, c.request)).rejects.toThrow("HOST_REFUSED");
      expect(send).toHaveBeenCalledTimes(1);
      const [arg] = send.mock.calls[0] as unknown as [{ message: { type: string } }];
      expect(arg.message.type).toBe(c.sentType);
    });
  }

  it("botRoomTranscript refuses an invalid request before sending", async () => {
    const { self, send } = fakeClient({ botRoomTranscript: true });
    await expect(
      proto.botRoomTranscript.call(self, { action: "read", projectId: "" }),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("botRoomTranscript treats an empty answer as unavailable", async () => {
    const { self } = fakeClient({ botRoomTranscript: true }, { error: null, result: null });
    await expect(proto.botRoomTranscript.call(self, TRANSCRIPT_REQUEST)).rejects.toThrow(
      "BOT_ROOM_TRANSCRIPT_UNAVAILABLE",
    );
  });

  it("botRoom refuses an invalid request before sending", async () => {
    const { self, send } = fakeClient({ botRoom: true });
    await expect(proto.botRoom.call(self, { action: "read", projectId: "" })).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("botRoom refuses an empty answer as unavailable", async () => {
    const { self } = fakeClient({ botRoom: true }, { error: null, result: null });
    await expect(proto.botRoom.call(self, { action: "read", projectId: "p" })).rejects.toThrow(
      "BOT_ROOM_UNAVAILABLE",
    );
  });

  it("botHandoffRecovery refuses an invalid action and treats an empty answer as unavailable", async () => {
    const invalid = fakeClient({ botHandoffRecovery: true });
    await expect(
      proto.botHandoffRecovery.call(invalid.self, { action: "retry", handoffId: "" }),
    ).rejects.toThrow();
    expect(invalid.send).not.toHaveBeenCalled();
    const empty = fakeClient({ botHandoffRecovery: true }, { error: null, result: null });
    await expect(
      proto.botHandoffRecovery.call(empty.self, HANDOFF_RECOVERY_REQUEST),
    ).rejects.toThrow("BOT_HANDOFF_RECOVERY_UNAVAILABLE");
  });
});

describe("the take-over switch needs no running live view", () => {
  const actions = [
    { action: "takeover_access", botId: "none" },
    { action: "set_takeover_access", botId: "none", allowed: false },
  ];
  for (const request of actions) {
    it(`sends ${request.action} to a host with the switch and no live view`, async () => {
      const { self, send } = fakeClient(
        { botRemoteTakeover: true, botLiveBrowser: false },
        { error: "HOST_REFUSED", result: null },
      );
      await expect(proto.botLiveBrowser.call(self, request)).rejects.toThrow("HOST_REFUSED");
      expect(send).toHaveBeenCalledTimes(1);
    });

    it(`sends no ${request.action} to a host without the switch`, async () => {
      const { self, send } = fakeClient({ botLiveBrowser: true });
      await expect(proto.botLiveBrowser.call(self, request)).rejects.toThrow(
        "BOT_LIVE_UNAVAILABLE",
      );
      expect(send).not.toHaveBeenCalled();
    });
  }
});
