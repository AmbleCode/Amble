import { expect, test } from "vitest";
import { FailedStarts } from "./failed-starts.js";

const MINUTE = 60_000;

test("a failed start pauses that entry for that chat only, for longer each time", () => {
  const starts = new FailedStarts();
  starts.note("chat", "e1", 0);
  expect([...starts.paused("chat", MINUTE - 1)]).toEqual(["e1"]);
  expect([...starts.paused("other", 0)]).toEqual([]);
  expect([...starts.paused("chat", MINUTE)]).toEqual([]);
  starts.note("chat", "e1", MINUTE);
  expect([...starts.paused("chat", 3 * MINUTE - 1)]).toEqual(["e1"]);
  expect([...starts.paused("chat", 3 * MINUTE)]).toEqual([]);
});

test("a successful start ends the pause and its growth", () => {
  const starts = new FailedStarts();
  starts.note("chat", "e1", 0);
  starts.note("chat", "e2", 0);
  starts.clear("chat", "e1");
  expect([...starts.paused("chat", 1)]).toEqual(["e2"]);
  starts.note("chat", "e1", 0);
  expect([...starts.paused("chat", MINUTE)]).toEqual([]);
  starts.clear("chat");
  expect([...starts.paused("chat", 1)]).toEqual([]);
});
