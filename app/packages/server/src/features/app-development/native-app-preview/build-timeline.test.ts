import { expect, test, vi } from "vitest";
import { createNativeBuildTimeline } from "./build-timeline.js";
import { NativeBuildTimelineSchema } from "@getpaseo/protocol/native-preview-control";

test("host spans retain actual ordering, monotonic durations and one previous attempt", () => {
  let wall = 1000,
    mono = 10;
  const changed = vi.fn();
  const timeline = createNativeBuildTimeline({
    signal: new AbortController().signal,
    authorize: () => true,
    clock: { wallNow: () => wall, monotonicNow: () => mono },
    changed,
  });
  timeline.begin("first", { targetId: "android", revision: 1 });
  timeline.step({ step: "build", phase: "started" });
  mono += 25;
  wall -= 200;
  timeline.step({ step: "install", phase: "started" });
  mono += 5;
  timeline.step({ step: "build", phase: "succeeded" });
  timeline.step({ step: "packager", phase: "skipped", reason: "bundled-mode" });
  timeline.finish("failed");
  expect(timeline.snapshot().current).toMatchObject({
    outcome: "failed",
    targetId: "android",
    steps: [
      { step: "build", status: "succeeded", durationMs: 30 },
      { step: "install", status: "failed", durationMs: 5 },
      { step: "packager", status: "skipped", reason: "bundled-mode" },
    ],
  });
  timeline.begin("second");
  timeline.finish("cancelled");
  timeline.begin("third");
  expect(timeline.snapshot().previous?.id).toBe("second");
  expect(NativeBuildTimelineSchema.safeParse(timeline.snapshot()).success).toBe(true);
  timeline.dispose();
  expect(timeline.snapshot().current).toBeUndefined();
});
test("timeline bounds and authority fence observations without invented missing steps", () => {
  const lease = new AbortController();
  let allowed = true;
  const timeline = createNativeBuildTimeline({
    signal: lease.signal,
    authorize: () => allowed,
    changed: () => {},
  });
  timeline.begin("attempt");
  for (let index = 0; index < 40; index++) {
    timeline.step({ step: "build", phase: "started" });
    timeline.step({ step: "build", phase: "succeeded" });
  }
  expect(timeline.snapshot().current?.steps).toHaveLength(32);
  expect(timeline.snapshot().truncated).toBe(true);
  const before = timeline.snapshot();
  allowed = false;
  timeline.step({ step: "launch", phase: "started" });
  expect(timeline.snapshot()).toEqual(before);
  allowed = true;
  lease.abort();
  timeline.begin("late");
  expect(timeline.snapshot()).toEqual(before);
});
