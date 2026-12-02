import { describe, expect, it } from "vitest";
import {
  resolveTerminalConnectionPhase,
  TERMINAL_CONNECTION_LABEL_KEYS,
  type TerminalConnectionInput,
} from "./terminal-connection-status";

const base: TerminalConnectionInput = {
  hasClient: true,
  isConnected: true,
  isAttaching: false,
  hasStreamError: false,
  rendererReady: true,
};

describe("resolveTerminalConnectionPhase", () => {
  it("reports connected only when the client, host socket and renderer are all ready", () => {
    expect(resolveTerminalConnectionPhase(base)).toBe("connected");
  });

  it("reports disconnected when there is no client", () => {
    expect(resolveTerminalConnectionPhase({ ...base, hasClient: false })).toBe("disconnected");
  });

  it("reports disconnected when the host socket is down, even if a client is cached", () => {
    expect(resolveTerminalConnectionPhase({ ...base, isConnected: false })).toBe("disconnected");
  });

  it("prefers the connection error over an attaching spinner", () => {
    expect(
      resolveTerminalConnectionPhase({ ...base, hasStreamError: true, isAttaching: true }),
    ).toBe("error");
  });

  it("reports connecting while attaching or before the renderer is ready", () => {
    expect(resolveTerminalConnectionPhase({ ...base, isAttaching: true })).toBe("connecting");
    expect(resolveTerminalConnectionPhase({ ...base, rendererReady: false })).toBe("connecting");
  });

  it("maps each phase to a distinct translation key", () => {
    const keys = Object.values(TERMINAL_CONNECTION_LABEL_KEYS);
    expect(new Set(keys).size).toBe(keys.length);
    expect(TERMINAL_CONNECTION_LABEL_KEYS.disconnected).toBe("workspace.terminal.hostDisconnected");
  });
});
