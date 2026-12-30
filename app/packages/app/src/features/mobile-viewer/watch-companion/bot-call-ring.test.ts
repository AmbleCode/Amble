import { expect, test, vi } from "vitest";
import {
  announceBotCallPhoneEnded,
  announceBotCallRing,
  announceBotCallWatchHandled,
  onBotCallPhoneEnded,
  onBotCallRing,
  onBotCallWatchHandled,
  ringWatchForBot,
} from "./bot-call-ring";
import { createWatchLiveCallController } from "./live-call";

const ring = { requestId: "r1", serverId: "s", agentId: "a", expiresAt: 10 };

test("each announcement reaches every listener until it unsubscribes", () => {
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = onBotCallRing(first);
  const stopSecond = onBotCallRing(second);
  announceBotCallRing(ring);
  stopFirst();
  announceBotCallRing(ring);
  stopSecond();
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
});

test("one failing listener never stops the others", () => {
  const after = vi.fn();
  const stopBad = onBotCallPhoneEnded(() => {
    throw new Error("boom");
  });
  const stopGood = onBotCallPhoneEnded(after);
  announceBotCallPhoneEnded("r1");
  stopBad();
  stopGood();
  expect(after).toHaveBeenCalledWith("r1");
});

test("the three channels are separate", () => {
  const handled = vi.fn();
  const ringing = vi.fn();
  const stopHandled = onBotCallWatchHandled(handled);
  const stopRinging = onBotCallRing(ringing);
  announceBotCallPhoneEnded("r1");
  announceBotCallRing(ring);
  announceBotCallWatchHandled("r2");
  stopHandled();
  stopRinging();
  expect(handled.mock.calls).toEqual([["r2"]]);
  expect(ringing.mock.calls).toEqual([[ring]]);
});

test("rings the watch for a chat by that chat's identity, and lets it be answered", async () => {
  const targets = [{ serverId: "s", agentId: "a", identity: '["connection","ws","project"]' }];
  const rang = vi.fn();
  const liveCall = createWatchLiveCallController({
    now: () => 1,
    uuid: () => "00000000-0000-4000-8000-000000000001",
    canCall: () => ({ available: true }),
    findTarget: (targetKey, identity) =>
      targets.some((row) => row.identity === identity)
        ? { targetKey, identity, title: "Robin" }
        : null,
    ring: rang,
    start: async () => {},
    stop: async () => {},
  });
  const call = ringWatchForBot(ring, targets, liveCall);
  expect(rang).toHaveBeenCalledTimes(1);
  expect((await liveCall.answer(call!.id))?.phase).toBe("active");
  expect(ringWatchForBot({ serverId: "s", agentId: "other" }, targets, liveCall)).toBeNull();
});
