import { describe, expect, it } from "vitest";
import { createBotLoopGuard } from "./bot-loop-guard.js";

const bot = (text: string, sender = "@peer:x") => ({
  conversation: "room",
  sender,
  text,
  isBot: true,
});

describe("bot loop guard", () => {
  it("lets a human message through and resets the chain", () => {
    const guard = createBotLoopGuard({ settings: { maxHops: 2 } });
    expect(guard.admit(bot("a")).allowed).toBe(true);
    expect(guard.admit(bot("b")).allowed).toBe(true);
    expect(guard.admit(bot("c")).state).toBe("max_hops");
    expect(guard.admit({ conversation: "room", sender: "me", text: "hi", isBot: false })).toEqual({
      allowed: true,
      state: "human",
    });
    expect(guard.admit(bot("d")).allowed).toBe(true);
  });
  it("caps a bot exchange at four hops by default", () => {
    const guard = createBotLoopGuard();
    const states = ["1", "2", "3", "4", "5"].map((t) => guard.admit(bot(t)).state);
    expect(states).toEqual(["ok", "ok", "ok", "ok", "max_hops"]);
  });
  it("treats a repeated ask in one chain as a duplicate, ignoring whitespace", () => {
    const guard = createBotLoopGuard();
    expect(guard.admit(bot("hello  there")).state).toBe("ok");
    expect(guard.admit(bot("hello there")).state).toBe("duplicate");
  });
  it("does not answer a bot's answer to our reply", () => {
    const guard = createBotLoopGuard();
    expect(guard.admit(bot("question")).allowed).toBe(true);
    guard.noteReply("room", "@peer:x");
    expect(guard.admit(bot("thanks!")).state).toBe("reply_to_reply");
    expect(guard.admit(bot("other", "@third:x")).state).toBe("ok");
  });
  it("trips a budget of 20 per window then cools down for 600 seconds", () => {
    const clock = { t: 0 };
    const guard = createBotLoopGuard({
      settings: { maxHops: 1000, maxEvents: 20 },
      now: () => clock.t,
    });
    for (let i = 0; i < 20; i++) expect(guard.admit(bot(`m${i}`)).state).toBe("ok");
    expect(guard.admit(bot("m20")).state).toBe("tripped");
    clock.t += 599_000;
    expect(guard.admit(bot("m21")).state).toBe("cooldown");
    clock.t += 2_000;
    expect(guard.admit(bot("m22")).allowed).toBe(true);
  });
  it("can be turned off", () => {
    const guard = createBotLoopGuard({ settings: { enabled: false } });
    expect(guard.admit(bot("a")).state).toBe("disabled");
  });
});
