import { describe, expect, it, vi } from "vitest";
import {
  createWatchLiveCallController,
  watchCallAttribution,
  type WatchCallTarget,
} from "./live-call";

function fixture(available = true) {
  let now = 1_000;
  let id = 0;
  let target: WatchCallTarget | null = {
    targetKey: '["host","agent"]',
    identity: "connection:project",
    title: "Build my app",
  };
  const start = vi.fn(async () => {});
  const stop = vi.fn(async () => {});
  const ring = vi.fn();
  const declined = vi.fn();
  const queueAfterHangup = vi.fn(() => true);
  const controller = createWatchLiveCallController({
    now: () => now,
    uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    canCall: () => (available ? { available: true } : { available: false, reason: "runtime" }),
    findTarget: (targetKey, identity) =>
      target && target.targetKey === targetKey && target.identity === identity ? target : null,
    ring,
    declined,
    start,
    stop,
    queueAfterHangup,
  });
  return {
    controller,
    start,
    stop,
    ring,
    declined,
    queueAfterHangup,
    advance: (ms: number) => {
      now += ms;
    },
    loseTarget: () => {
      target = null;
    },
  };
}

describe("watch live call", () => {
  it("becomes active with one call, without ringing the watch that placed it", async () => {
    const f = fixture();
    const call = await f.controller.start('["host","agent"]', "connection:project");
    expect(call).toMatchObject({ phase: "active", title: "Build my app", muted: false });
    expect(f.ring).not.toHaveBeenCalled();
    expect(f.start).toHaveBeenCalledTimes(1);
    expect(await f.controller.start('["host","agent"]', "connection:project")).toBeNull();
  });

  it("refuses to call when the capability or target is unavailable", async () => {
    expect(
      await fixture(false).controller.start('["host","agent"]', "connection:project"),
    ).toBeNull();
    const f = fixture();
    f.loseTarget();
    expect(await f.controller.start('["host","agent"]', "connection:project")).toBeNull();
    expect(f.start).not.toHaveBeenCalled();
  });

  it("answers or declines an incoming ring without starting work early", async () => {
    const f = fixture();
    const ringing = f.controller.ringIncoming('["host","agent"]', "connection:project");
    expect(ringing?.phase).toBe("ringing");
    expect(f.ring).toHaveBeenCalledWith(ringing);
    expect(f.start).not.toHaveBeenCalled();
    const active = await f.controller.answer(ringing!.id);
    expect(active?.phase).toBe("active");
    expect(f.start).toHaveBeenCalledTimes(1);
    const declined = f.controller.ringIncoming('["host","agent"]', "connection:project");
    expect(declined).toBeNull(); // one call at a time
  });

  it("rechecks authority before answering and drops a ring that expired", async () => {
    const f = fixture();
    f.advance(31_000);
    expect(f.controller.current()).toBeNull();
    f.loseTarget();
    expect(await f.controller.start('["host","agent"]', "connection:project")).toBeNull();
  });

  it("mutes only an active call and ends it once", async () => {
    const f = fixture();
    const call = await f.controller.start('["host","agent"]', "connection:project");
    expect(f.controller.mute(call!.id, true)).toBe(true);
    expect(f.controller.current()?.muted).toBe(true);
    expect(await f.controller.end(call!.id)).toBe(true);
    expect(f.stop).toHaveBeenCalledTimes(1);
    expect(await f.controller.end(call!.id)).toBe(false);
  });

  it.each(["start", "answer"] as const)(
    "keeps a newer call when an ended call's %s fails late",
    async (opening) => {
      const f = fixture();
      let fail: (error: Error) => void = () => {};
      f.start.mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            fail = reject;
          }),
      );
      const target = ['["host","agent"]', "connection:project"] as const;
      let late: Promise<unknown>;
      if (opening === "start") late = f.controller.start(...target);
      else late = f.controller.answer(f.controller.ringIncoming(...target)!.id);
      await f.controller.end(f.controller.current()!.id);
      const newer = await f.controller.start(...target);

      fail(new Error("old start failed"));

      expect(await late).toBeNull();
      expect(f.controller.current()).toEqual(newer);
    },
  );

  it("tells the phone when the watch declines a ring, and not when a call ends or expires", async () => {
    const f = fixture();
    const ringing = f.controller.ringIncoming('["host","agent"]', "connection:project")!;
    expect(f.controller.decline(ringing.id)).toBe(true);
    expect(f.declined).toHaveBeenCalledWith(expect.objectContaining({ id: ringing.id }));
    // A second decline, an unknown call and an active call are not declines.
    expect(f.controller.decline(ringing.id)).toBe(false);
    const active = await f.controller.start('["host","agent"]', "connection:project");
    expect(f.controller.decline(active!.id)).toBe(false);
    await f.controller.end(active!.id);
    expect(f.declined).toHaveBeenCalledTimes(1);
  });

  it("queues one waiting request after hang-up instead of sending it", async () => {
    const f = fixture();
    const call = await f.controller.start('["host","agent"]', "connection:project");
    await f.controller.end(call!.id, { text: "Summarize it", messageId: "m" });
    expect(f.queueAfterHangup).toHaveBeenCalledWith(
      expect.objectContaining({ id: call!.id }),
      "Summarize it",
      "m",
    );
  });

  it("attributes an unmarked delegation to the agent, never the person", () => {
    expect(watchCallAttribution({ speaker: "person", text: "yes" })).toEqual({
      attributedTo: "person",
      countsAsAnswer: true,
    });
    expect(
      watchCallAttribution({ speaker: "person", text: "go ahead", unmarkedDelegation: true }),
    ).toEqual({ attributedTo: "agent", countsAsAnswer: false });
    expect(watchCallAttribution({ speaker: "agent", text: "it is done" })).toEqual({
      attributedTo: "agent",
      countsAsAnswer: false,
    });
  });
});
