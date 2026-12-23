import { expect, test, vi } from "vitest";
import {
  announceBotCallPhoneEnded,
  announceBotCallRing,
  announceBotCallWatchHandled,
  onBotCallPhoneEnded,
  onBotCallRing,
  onBotCallWatchHandled,
} from "./bot-call-ring";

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
