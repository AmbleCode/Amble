// Adapted from Pairlet (MIT), https://github.com/heypandax/pairlet at 60c1b87,
// Copyright (c) 2026 cc-pocket authors. Licence: legal/licenses/pairlet-60c1b87-MIT.txt.
import { beforeEach, describe, expect, it } from "vitest";
import { APPROVAL_ARRIVAL_GUARD_MS, ApprovalArrivalGuard } from "./model";

const window = APPROVAL_ARRIVAL_GUARD_MS;

describe("approval arrival guard", () => {
  let now = 0;
  let guard: ApprovalArrivalGuard;
  beforeEach(() => {
    now = 0;
    guard = new ApprovalArrivalGuard(() => now);
  });

  it("holds for 400 ms", () => {
    expect(window).toBe(400);
  });

  it("holds a fresh arrival on an empty surface", () => {
    guard.noteKnown("a");
    now = 30;
    expect(guard.show("s", "a")).toBe(30 + window);
  });

  it("holds a request first learned of by being drawn", () => {
    now = 5000;
    expect(guard.show("s", "a")).toBe(5000 + window);
  });

  it("holds the next card of a burst however long it was queued", () => {
    guard.noteKnown("a");
    guard.noteKnown("b");
    guard.show("s", "a");
    now = 10_000;
    expect(guard.show("s", "b")).toBe(10_000 + window);
  });

  it("leaves a long-waiting request opened on purpose live", () => {
    guard.noteKnown("a");
    now = window;
    expect(guard.show("s", "a")).toBe(window);
  });

  it("counts the exemption from arrival, not from first draw", () => {
    guard.noteKnown("a");
    now = window - 1;
    expect(guard.show("s", "a")).toBe(window - 1 + window);
  });

  it("treats a surface that went empty as empty", () => {
    guard.noteKnown("a");
    guard.noteKnown("b");
    guard.show("s", "a");
    guard.leave("s", "a");
    now = 2000;
    expect(guard.show("s", "b")).toBe(2000);
  });

  it("keeps the instant of the same request on the same surface", () => {
    now = 100;
    const armedAt = guard.show("s", "a");
    now = 900;
    expect(guard.show("s", "a")).toBe(armedAt);
    guard.leave("s", "a");
    now = 950;
    expect(guard.show("s", "a")).toBe(armedAt);
  });

  it("keeps a successor's window when the card it replaced leaves late", () => {
    guard.show("s", "a");
    now = 1000;
    const successor = guard.show("s", "b");
    guard.leave("s", "a");
    now = 1100;
    expect(guard.show("s", "b")).toBe(successor);
  });

  it("keeps surfaces independent", () => {
    guard.show("s1", "a");
    now = 5000;
    guard.noteKnown("b");
    now = 6000;
    expect(guard.show("s2", "b")).toBe(6000);
    expect(guard.show("s1", "b")).toBe(6000 + window);
  });

  it("does not count a repeated announcement as a new arrival", () => {
    guard.noteKnown("a");
    now = 3000;
    guard.noteKnown("a");
    expect(guard.show("s", "a")).toBe(3000);
  });
});
