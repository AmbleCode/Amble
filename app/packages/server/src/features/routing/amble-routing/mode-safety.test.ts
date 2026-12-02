import { expect, test } from "vitest";
import { chooseSafeMode, modeRestrictiveness } from "./mode-safety.js";

const modes = (...ids: string[]) => ids.map((id) => ({ id }));

test.each([
  ["https://agentclientprotocol.com/protocol/session-modes#agent", 3],
  ["https://agentclientprotocol.com/protocol/session-modes#plan", 4],
  ["allow-all", 1],
  ["https://agentclientprotocol.com/protocol/session-modes#autopilot", 1],
  ["dontAsk", 3],
] as const)("classifies provider mode %s as tier %s (F14b)", (id, tier) => {
  expect(modeRestrictiveness({ id })).toBe(tier);
});

test("does not classify arbitrary URLs by their fragment (F14b)", () => {
  expect(modeRestrictiveness({ id: "https://example.invalid/modes#agent" })).toBeNull();
});

test("known mode ids rank by how much they ask before acting", () => {
  expect(modeRestrictiveness({ id: "plan" })).toBe(4);
  expect(modeRestrictiveness({ id: "default" })).toBe(3);
  expect(modeRestrictiveness({ id: "acceptEdits" })).toBe(2);
  expect(modeRestrictiveness({ id: "bypassPermissions" })).toBe(1);
  expect(modeRestrictiveness({ id: "weird", colorTier: "dangerous" })).toBe(1);
  expect(modeRestrictiveness({ id: "weird" })).toBeNull();
});

test("a chat with no mode has nothing to preserve", () => {
  expect(chooseSafeMode(null, modes("auto"))).toEqual({ kind: "keep" });
});

test("the closest equivalent that is at least as restrictive wins", () => {
  // Ask-first stays ask-first rather than the broader auto-edit mode.
  expect(chooseSafeMode({ id: "default" }, modes("full-access", "auto", "on-request"))).toEqual({
    kind: "set",
    modeId: "on-request",
  });
  // A chat that bypassed approvals may land on the least permissive mode at or above that.
  expect(chooseSafeMode({ id: "bypassPermissions" }, modes("full-access", "on-request"))).toEqual({
    kind: "set",
    modeId: "full-access",
  });
});

test("when the target has nothing as strict, or nothing recognisable, the switch is refused", () => {
  expect(chooseSafeMode({ id: "plan" }, modes("default", "full-access"))).toEqual({
    kind: "unmapped",
  });
  expect(chooseSafeMode({ id: "default" }, modes("mystery"))).toEqual({ kind: "unmapped" });
  expect(chooseSafeMode({ id: "default" }, [])).toEqual({ kind: "unmapped" });
});

test("an unknown current mode is treated as ask-first, never as the most permissive", () => {
  expect(chooseSafeMode({ id: "custom" }, modes("full-access", "default"))).toEqual({
    kind: "set",
    modeId: "default",
  });
  expect(chooseSafeMode({ id: "custom" }, modes("full-access", "auto"))).toEqual({
    kind: "unmapped",
  });
});
