import { describe, expect, it } from "vitest";
import type { GenerativeResult, ProgressArgs } from "@getpaseo/protocol/bot-generative-results";
import type { StreamItem } from "@/types/stream";
import { FloatingLiveCardController, buildFloatingOverlayState } from "./controller";
import {
  FloatingLiveCardThrottle,
  isFloatEligible,
  isUrgentLiveCardChange,
  liveCardIdentity,
  nearestFloatingCardCorner,
} from "./model";
import { readFloatingLiveCardControl, readFloatingLiveCardOverlayState } from "./protocol";
import { latestMatchingGenerativeCardForAgent } from "./stream";

const progress = (
  title: string,
  value: number,
  target = 3,
): Extract<GenerativeResult, { component: "show_progress" }> => ({
  component: "show_progress",
  value: { title, basis: "given", points: [{ label: "Steps", value, target }] },
});

const source = { serverId: "server-1", agentId: "agent-1" };

const completed = (name: string, value: unknown): StreamItem =>
  ({
    kind: "tool_call",
    id: `${name}-${Math.random()}`,
    timestamp: new Date(0),
    payload: {
      source: "agent",
      data: {
        provider: "claude",
        callId: "call-1",
        name,
        status: "completed",
        error: null,
        detail: {
          type: "unknown",
          input: null,
          output: { type: "shown", component: name, value, note: "shown" },
        },
      },
    },
  }) as unknown as StreamItem;

describe("floating live card throttle", () => {
  it("coalesces routine updates and lets urgent transitions through", () => {
    const throttle = new FloatingLiveCardThrottle(1000);
    expect(throttle.offer(1000)).toEqual({ kind: "now" });
    expect(throttle.holdsPending).toBe(false);
    expect(throttle.offer(1200)).toEqual({ kind: "at", at: 2000 });
    expect(throttle.holdsPending).toBe(true);
    expect(throttle.consumeDue(1900)).toBe(false);
    expect(throttle.consumeDue(2000)).toBe(true);
    expect(throttle.holdsPending).toBe(false);
    expect(throttle.offer(2100, true)).toEqual({ kind: "now" });
    expect(throttle.offer(2200)).toEqual({ kind: "at", at: 3100 });
    throttle.markRendered(500);
    expect(throttle.holdsPending).toBe(false);
  });

  it("treats a finished or failed progress card as urgent", () => {
    const running = progress("Build", 1);
    const stillRunning = progress("Build", 2);
    const done = progress("Build", 3);
    const failed = progress("Build", 4);
    expect(isUrgentLiveCardChange(running, stillRunning)).toBe(false);
    expect(isUrgentLiveCardChange(running, done)).toBe(true);
    expect(isUrgentLiveCardChange(done, failed)).toBe(false);
  });

  it("snaps a dragged card to the nearest corner", () => {
    const container = { width: 400, height: 800 };
    expect(nearestFloatingCardCorner({ x: 80, y: 120 }, container)).toBe("topLeading");
    expect(nearestFloatingCardCorner({ x: 340, y: 120 }, container)).toBe("topTrailing");
    expect(nearestFloatingCardCorner({ x: 80, y: 650 }, container)).toBe("bottomLeading");
    expect(nearestFloatingCardCorner({ x: 340, y: 650 }, container)).toBe("bottomTrailing");
  });
});

describe("floating live card controller", () => {
  it("only floats display cards and toggles by identity", () => {
    const controller = new FloatingLiveCardController({ now: () => 1000 });
    const form: GenerativeResult = {
      component: "show_form",
      value: { title: "Sign in", fields: [{ id: "a", label: "Name", type: "text" }] },
    };
    expect(isFloatEligible(form)).toBe(false);
    expect(controller.float({ result: form, source })).toBe(false);
    expect(controller.getSnapshot().active).toBeNull();

    const step1 = progress("Deploy", 1);
    expect(controller.toggleFloat({ result: step1, source }, 1000)).toBe(true);
    expect(controller.getSnapshot().active?.identity).toBe(liveCardIdentity(step1));
    expect(controller.isFloating({ result: step1, source })).toBe(true);
    expect(controller.isFloating({ result: step1, source: { ...source, agentId: "other" } })).toBe(
      false,
    );
    expect(controller.toggleFloat({ result: step1, source }, 1100)).toBe(false);
    expect(controller.getSnapshot().active).toBeNull();
  });

  it("updates only the matching chat and identity, with pause and urgent behavior", () => {
    let now = 1000;
    const controller = new FloatingLiveCardController({ now: () => now, throttleInterval: 1000 });
    const step1 = progress("Deploy", 1);
    const step2 = progress("Deploy", 2);
    const done = progress("Deploy", 3);
    const other = progress("Other", 1);
    controller.float({ result: step1, source }, now);

    expect(controller.updateIfMatching({ ...source, agentId: "other" }, step2)).toBe(false);
    expect(controller.updateIfMatching(source, other)).toBe(false);
    const snapshot = controller.getSnapshot();
    expect(snapshot.revision).toBe(1);

    // Routine update inside the interval is held and scheduled.
    now = 1200;
    expect(controller.updateIfMatching(source, step2, now)).toBe(true);
    const throttled = controller.getSnapshot();
    expect(throttled.active?.result).toEqual(step2);
    expect(throttled.dueAt).toBe(2000);
    expect(throttled.revision).toBe(1);
    now = 2000;
    expect(controller.advanceDue(now)).toBe(true);
    expect(controller.getSnapshot().revision).toBe(2);
    expect(controller.getSnapshot().dueAt).toBeNull();

    // Urgent done transition renders immediately.
    now = 2100;
    expect(controller.updateIfMatching(source, done, now)).toBe(true);
    expect(controller.getSnapshot().revision).toBe(3);

    // Pause holds updates until resumed.
    controller.setPaused(true, now);
    const later = progress("Deploy", 4);
    expect(controller.updateIfMatching(source, later, now)).toBe(true);
    expect(controller.getSnapshot().active?.result).toEqual(done);
    controller.setPaused(false, now);
    expect(controller.getSnapshot().active?.result).toEqual(later);

    expect(controller.getSnapshot().corner).toBe("bottomTrailing");
    controller.setCorner("topLeading");
    expect(controller.getSnapshot().corner).toBe("topLeading");
    expect(buildFloatingOverlayState(controller.getSnapshot())).toMatchObject({
      card: later,
      source,
      corner: "topLeading",
    });
    controller.dismiss();
    expect(buildFloatingOverlayState(controller.getSnapshot())).toBeNull();
  });
});

describe("floating live card protocol", () => {
  const card = progress("Deploy", 1);

  it("accepts a valid overlay state and rejects unsafe or non-display cards", () => {
    const state = {
      card,
      source,
      paused: false,
      expanded: false,
      corner: "bottomTrailing",
    };
    expect(readFloatingLiveCardOverlayState(state)).toEqual(state);
    expect(readFloatingLiveCardOverlayState({ ...state, corner: "middle" })).toBeNull();
    expect(
      readFloatingLiveCardOverlayState({ ...state, source: { serverId: "", agentId: "a" } }),
    ).toBeNull();
    expect(
      readFloatingLiveCardOverlayState({
        ...state,
        card: { component: "show_form", value: { title: "x", fields: [] } },
      }),
    ).toBeNull();
  });

  it("reads controls, including a snapped corner", () => {
    expect(readFloatingLiveCardControl({ type: "toggle-pause" })).toEqual({
      type: "toggle-pause",
    });
    expect(readFloatingLiveCardControl({ type: "corner", corner: "topTrailing" })).toEqual({
      type: "corner",
      corner: "topTrailing",
    });
    expect(readFloatingLiveCardControl({ type: "corner", corner: "nowhere" })).toBeNull();
    expect(readFloatingLiveCardControl({ type: "run-anything" })).toBeNull();
  });
});

describe("floating live card stream matching", () => {
  it("finds the newest card with the same identity in the source chat only", () => {
    const step1 = progress("Deploy", 1);
    const step2 = progress("Deploy", 2);
    const value = (args: ProgressArgs) => ({ ...args, basis: "given" }) as ProgressArgs;
    const items = [
      completed("show_progress", value(step1.value)),
      completed("show_progress", value(step2.value)),
      completed("show_progress", value({ ...step1.value, title: "Other" })),
    ];
    const match = latestMatchingGenerativeCardForAgent(
      {
        agentStreamHead: new Map([["agent-1", items]]),
        agentStreamTail: new Map([["agent-2", [completed("show_progress", value(step1.value))]]]),
      },
      "agent-1",
      liveCardIdentity(step2),
    );
    expect(match?.result).toEqual(step2);
    expect(
      latestMatchingGenerativeCardForAgent(
        {
          agentStreamTail: new Map([["agent-1", items]]),
        },
        "agent-1",
        liveCardIdentity(progress("Missing", 1)),
      ),
    ).toBeNull();
  });
});
