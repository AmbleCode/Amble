import { platform as getPlatform } from "node:os";
import { expect, test } from "vitest";
import { resolveDaemonPlatform, sanitizeHostPlatform } from "./host-platform.js";

test("maps known OS platform identifiers to the bounded display set", () => {
  expect(sanitizeHostPlatform("darwin")).toBe("macos");
  expect(sanitizeHostPlatform("win32")).toBe("windows");
  expect(sanitizeHostPlatform("linux")).toBe("linux");
  expect(sanitizeHostPlatform("  Darwin  ")).toBe("macos");
});

test("returns null for anything outside the set, never a raw string", () => {
  expect(sanitizeHostPlatform("android")).toBeNull();
  expect(sanitizeHostPlatform("ios")).toBeNull();
  expect(sanitizeHostPlatform("freebsd")).toBeNull();
  expect(sanitizeHostPlatform("")).toBeNull();
  expect(sanitizeHostPlatform("x".repeat(200))).toBeNull();
  expect(sanitizeHostPlatform(undefined)).toBeNull();
  expect(sanitizeHostPlatform(null)).toBeNull();
});

test("the daemon reports its platform only when the OS maps to the set", () => {
  expect(resolveDaemonPlatform()).toBe(sanitizeHostPlatform(getPlatform()));
});
