import { hostname as getHostname } from "node:os";
import { beforeEach, expect, test, vi } from "vitest";
import { getHostName } from "../server/host-name.js";
import {
  HOST_DISPLAY_NAME_ENV,
  UNKNOWN_COMPUTER_NAME,
  resolveDaemonDiscoveryLabel,
  resolveDaemonHostDisplayName,
  sanitizeHostDisplayName,
} from "./host-display-name.js";

vi.mock("../server/host-name.js", () => ({ getHostName: vi.fn() }));
beforeEach(() => vi.mocked(getHostName).mockReturnValue(getHostname()));

test("the user-visible OS name is sanitized and explicit names retain precedence", () => {
  vi.mocked(getHostName).mockReturnValue(" Studio\u0000 Mac ");
  expect(resolveDaemonHostDisplayName("")).toBe("Studio Mac");
  expect(resolveDaemonHostDisplayName("", "Saved Mac")).toBe("Saved Mac");
  expect(resolveDaemonHostDisplayName("Container", "Saved Mac")).toBe("Container");
  vi.mocked(getHostName).mockReturnValue(" \n");
  expect(resolveDaemonHostDisplayName("")).toBe(
    sanitizeHostDisplayName(getHostname()) ?? UNKNOWN_COMPUTER_NAME,
  );
});

test("sanitizes an OS hostname for display and logs", () => {
  expect(sanitizeHostDisplayName("  WORKSTN-7K2Q9D4  ")).toBe("WORKSTN-7K2Q9D4");
  expect(sanitizeHostDisplayName("Office\u0000\nPC\t")).toBe("Office PC");
  expect(sanitizeHostDisplayName("x".repeat(200))).toHaveLength(80);
});

test("returns null when the hostname has nothing usable", () => {
  expect(sanitizeHostDisplayName("")).toBeNull();
  expect(sanitizeHostDisplayName(" \t\n")).toBeNull();
  expect(sanitizeHostDisplayName(undefined)).toBeNull();
  expect(sanitizeHostDisplayName(null)).toBeNull();
});

test("the daemon reports its OS hostname, falling back only when empty", () => {
  expect(resolveDaemonHostDisplayName(undefined)).toBe(
    sanitizeHostDisplayName(getHostname()) ?? UNKNOWN_COMPUTER_NAME,
  );
  expect(resolveDaemonHostDisplayName(undefined)).not.toBe("");
});

test("an explicit display-name override wins over the OS hostname", () => {
  expect(resolveDaemonHostDisplayName("Play Reviewer Computer")).toBe("Play Reviewer Computer");
  expect(HOST_DISPLAY_NAME_ENV).toBe("AMBLE_HOST_DISPLAY_NAME");
});

test("an override still goes through the sanitizer and falls back when unusable", () => {
  expect(resolveDaemonHostDisplayName("  Play\u0000 Reviewer   Computer  ")).toBe(
    "Play Reviewer Computer",
  );
  expect(resolveDaemonHostDisplayName("x".repeat(200))).toHaveLength(80);
  expect(resolveDaemonHostDisplayName("")).toBe(
    sanitizeHostDisplayName(getHostname()) ?? UNKNOWN_COMPUTER_NAME,
  );
  expect(resolveDaemonHostDisplayName(" \t\n")).toBe(
    sanitizeHostDisplayName(getHostname()) ?? UNKNOWN_COMPUTER_NAME,
  );
});

test("a saved name is used when no override exists, and the override stays first", () => {
  expect(resolveDaemonHostDisplayName(undefined, "Robinson's MacBook")).toBe("Robinson's MacBook");
  expect(resolveDaemonHostDisplayName(undefined, "  Studio\u0000 PC  ")).toBe("Studio PC");
  expect(resolveDaemonHostDisplayName("Container Host", "Robinson's MacBook")).toBe(
    "Container Host",
  );
  expect(resolveDaemonHostDisplayName(undefined, " \t\n")).toBe(
    sanitizeHostDisplayName(getHostname()) ?? UNKNOWN_COMPUTER_NAME,
  );
});

test("discovery advertises an explicit name alone and keeps the suffix only for the OS default", () => {
  expect(resolveDaemonDiscoveryLabel("Robinson's MacBook")).toBe("Robinson's MacBook");
  expect(resolveDaemonDiscoveryLabel(" \t\n")).toBe(
    `${sanitizeHostDisplayName(getHostname()) ?? UNKNOWN_COMPUTER_NAME} (${getHostname()})`,
  );
});
