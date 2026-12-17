// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import { isDaemonOriginAllowed, isWebSocketSameOrigin } from "./websocket-server.js";

describe("isWebSocketSameOrigin", () => {
  test("accepts exact same-origin websocket upgrades", () => {
    expect(isWebSocketSameOrigin("http://localhost:6767", "localhost:6767")).toBe(true);
    expect(isWebSocketSameOrigin("https://paseo.example.com", "paseo.example.com")).toBe(true);
    expect(isWebSocketSameOrigin("http://127.0.0.2:32775", "127.0.0.2:32775")).toBe(true);
  });

  test.each([
    ["http://app.localhost:32775", "app.localhost:32775"],
    ["https://app.localhost:32775", "app.localhost:32775"],
    ["http://app.localhost", "app.localhost"],
    ["http://nested.app.localhost:32775", "nested.app.localhost:32775"],
    ["http://app.localhost:32775", "APP.LocalHost:32775"],
    ["http://APP.LocalHost:32775", "APP.LocalHost:32775"],
    ["http://app.localhost.:32775", "app.localhost.:32775"],
  ])("compares %s via %s as different", (origin, host) => {
    expect(isWebSocketSameOrigin(origin, host)).toBe(false);
  });

  test.each([
    ["http://127.0.0.1:32775", "127.0.0.1:32775"],
    ["http://[::1]:32775", "[::1]:32775"],
    ["http://192.168.1.20:32775", "192.168.1.20:32775"],
    ["http://notlocalhost:32775", "notlocalhost:32775"],
    ["https://localhost.example.com", "localhost.example.com"],
  ])("compares %s via %s as same", (origin, host) => {
    expect(isWebSocketSameOrigin(origin, host)).toBe(true);
  });

  test.each([
    ["ftp://localhost:6767", "localhost:6767"],
    ["custom://localhost:6767", "localhost:6767"],
    ["custom://127.0.0.1:6767", "localhost:6767"],
    ["ws://localhost:6767", "localhost:6767"],
    ["wss://[::1]:6767", "[::1]:6767"],
  ])("compares non-web scheme %s via %s as different", (origin, host) => {
    expect(isWebSocketSameOrigin(origin, host)).toBe(false);
  });

  test("accepts canonical loopback aliases on the same port", () => {
    expect(isWebSocketSameOrigin("http://127.0.0.1:32775", "localhost:32775")).toBe(true);
    expect(isWebSocketSameOrigin("http://localhost:32775", "127.0.0.1:32775")).toBe(true);
    expect(isWebSocketSameOrigin("http://[::1]:32775", "localhost:32775")).toBe(true);
    expect(isWebSocketSameOrigin("http://[0:0:0:0:0:0:0:1]:32775", "localhost:32775")).toBe(true);
    expect(isWebSocketSameOrigin("http://localhost:32775", "[0:0:0:0:0:0:0:1]:32775")).toBe(true);
  });

  test("rejects loopback aliases on different ports", () => {
    expect(isWebSocketSameOrigin("http://127.0.0.1:32775", "localhost:6767")).toBe(false);
  });

  test("rejects non-loopback cross-origin upgrades", () => {
    expect(isWebSocketSameOrigin("http://evil.example:32775", "localhost:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://127.0.0.1:32775", "paseo.example.com:32775")).toBe(false);
  });

  test("rejects .localhost subdomains as loopback aliases", () => {
    expect(isWebSocketSameOrigin("http://evil.localhost:32775", "localhost:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://evil.localhost:32775", "127.0.0.1:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://evil.localhost:32775", "[::1]:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://localhost:32775", "evil.localhost:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://sub1.localhost:32775", "sub2.localhost:32775")).toBe(
      false,
    );
  });

  test("rejects sibling 127.x.y.z addresses as loopback aliases", () => {
    expect(isWebSocketSameOrigin("http://127.0.0.2:32775", "localhost:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://127.0.0.2:32775", "127.0.0.1:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://127.0.0.2:32775", "[::1]:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://localhost:32775", "127.0.0.2:32775")).toBe(false);
    expect(isWebSocketSameOrigin("http://127.0.0.2:32775", "127.0.0.3:32775")).toBe(false);
  });
});

describe("isDaemonOriginAllowed", () => {
  test("rejects .localhost subdomains and sibling 127.x.y.z origins against canonical loopback hosts", () => {
    const defaultAllowedOrigins = new Set(["http://127.0.0.1:32775", "http://localhost:32775"]);
    expect(
      isDaemonOriginAllowed(
        "http://evil.localhost:32775",
        "localhost:32775",
        defaultAllowedOrigins,
      ),
    ).toBe(false);
    expect(
      isDaemonOriginAllowed(
        "http://evil.localhost:32775",
        "127.0.0.1:32775",
        defaultAllowedOrigins,
      ),
    ).toBe(false);
    expect(
      isDaemonOriginAllowed("http://127.0.0.2:32775", "localhost:32775", defaultAllowedOrigins),
    ).toBe(false);
    expect(
      isDaemonOriginAllowed("http://127.0.0.2:32775", "127.0.0.1:32775", defaultAllowedOrigins),
    ).toBe(false);
  });

  test("still allows explicitly configured origins", () => {
    const configured = new Set(["http://evil.localhost:32775", "http://127.0.0.2:32775"]);
    expect(
      isDaemonOriginAllowed("http://evil.localhost:32775", "localhost:32775", configured),
    ).toBe(true);
    expect(isDaemonOriginAllowed("http://127.0.0.2:32775", "127.0.0.1:32775", configured)).toBe(
      true,
    );
  });
});
