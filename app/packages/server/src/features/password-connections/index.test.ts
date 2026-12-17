import { describe, expect, it, vi } from "vitest";
import {
  refusesDirectSocket,
  requirePasswordForNetworkHttp,
  survivesPasswordChange,
} from "./index.js";

const pipeHandle = { constructor: { name: "Pipe" } };
/** A peer with an address, or a pipe connection when there is none. */
const peer = (remoteAddress: string | undefined) =>
  remoteAddress === undefined ? { _handle: pipeHandle } : { remoteAddress };

const socket = (remoteAddress: string | undefined, passwordConfigured: boolean, bearer = false) =>
  refusesDirectSocket({
    socket: peer(remoteAddress),
    passwordConfigured,
    hasBearerProtocol: bearer,
  });

function http(remoteAddress: string, path: string, hash?: string) {
  const next = vi.fn();
  const json = vi.fn();
  const res = { status: vi.fn(() => ({ json })) };
  requirePasswordForNetworkHttp(() => hash)(
    { path, socket: { remoteAddress } } as never,
    res as never,
    next,
  );
  return next.mock.calls.length === 1;
}

describe("direct network access", () => {
  it("is refused without a daemon password", () => {
    expect(socket("192.168.1.20", false)).toBe(true);
    expect(socket("::ffff:100.64.0.2", false)).toBe(true);
    expect(http("192.168.1.20", "/api/status")).toBe(false);
    expect(http("192.168.1.20", "/mcp/agents")).toBe(false);
  });

  it("is left to the password check once one is set", () => {
    expect(socket("192.168.1.20", true, true)).toBe(false);
    expect(http("192.168.1.20", "/api/status", "hash")).toBe(true);
  });

  it("never changes this computer's own access", () => {
    expect(socket("127.0.0.1", false)).toBe(false);
    expect(socket("::1", false)).toBe(false);
    expect(socket(undefined, false)).toBe(false);
    expect(socket("127.0.0.1", false, true)).toBe(true);
    expect(http("127.0.0.1", "/api/status")).toBe(true);
  });

  it("keeps health checks reachable", () => {
    expect(http("172.17.0.1", "/api/health")).toBe(true);
  });
});

describe("password change", () => {
  it("ends password and open sessions but never paired ones", () => {
    for (const method of ["password", "header_bearer", "unprotected"]) {
      expect(survivesPasswordChange(method)).toBe(false);
    }
    for (const method of ["paired", "local_credential", "hub", "plugin"]) {
      expect(survivesPasswordChange(method)).toBe(true);
    }
  });
});
