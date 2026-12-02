import { expect, test } from "vitest";
import { allowsDesktopRelay } from "./relay-access.js";

test("direct connections reach the desktop on every tier", () => {
  expect(allowsDesktopRelay("direct", null)).toBe(true);
  expect(allowsDesktopRelay("direct", "free")).toBe(true);
});

test("Free and unknown tiers cannot open the desktop away from the local network", () => {
  expect(allowsDesktopRelay("relay", "free")).toBe(false);
  expect(allowsDesktopRelay("hub", "free")).toBe(false);
  expect(allowsDesktopRelay("relay", null)).toBe(false);
  expect(allowsDesktopRelay("relay", "forged")).toBe(false);
  expect(allowsDesktopRelay("hub", undefined)).toBe(false);
});

test("paid tiers keep desktop access through the relay", () => {
  expect(allowsDesktopRelay("relay", "premium")).toBe(true);
  expect(allowsDesktopRelay("hub", "ai")).toBe(true);
  expect(allowsDesktopRelay(undefined, "premium")).toBe(false);
});
