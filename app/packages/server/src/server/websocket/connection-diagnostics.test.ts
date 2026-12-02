import { describe, expect, it, vi } from "vitest";
import type pino from "pino";
import {
  ConnectionDiagnostics,
  connectionClientClass,
  connectionFailureReason,
} from "./connection-diagnostics";

describe("connection diagnostics", () => {
  it("separates local causes and probe clients without changing errors", () => {
    for (const reason of [
      "decrypt_auth_failure",
      "malformed_frame",
      "closed_during_handshake",
      "handshake_mismatch",
    ]) {
      const error = Object.assign(new Error("E2EE_PROTOCOL_ERROR"), { e2eeReason: reason });
      const before = Object.getOwnPropertyDescriptors(error);
      expect(connectionFailureReason(error)).toBe(reason);
      expect(Object.getOwnPropertyDescriptors(error)).toEqual(before);
      expect(error.message).toBe("E2EE_PROTOCOL_ERROR");
    }
    expect(connectionFailureReason(new Error("E2EE_UPDATE_REQUIRED"))).toBe("version_mismatch");
    expect(connectionFailureReason(new Error("OWNER_CONNECTION_FAILED"), true)).toBe(
      "closed_during_handshake",
    );
    expect(connectionClientClass("cid_probe_123")).toBe("probe");
    expect(connectionClientClass("cid_real")).toBe("client");
    expect(connectionClientClass()).toBe("unknown");
    expect(connectionClientClass("relay_random_id")).toBe("unknown");
  });
  it("limits identical events across child loggers and summarizes suppressed lines", () => {
    let now = 0;
    const limiter = new ConnectionDiagnostics(() => now, 100);
    const warn = vi.fn();
    const log = { warn } as unknown as pino.Logger;
    const second = { warn: vi.fn() } as unknown as pino.Logger;
    const emit = (reason = "malformed_frame", clientClass: "client" | "probe" = "client") =>
      limiter.log(log, "warn", "relay_e2ee_error", reason, clientClass);
    emit();
    emit();
    limiter.log(second, "warn", "relay_e2ee_error", "malformed_frame", "client");
    expect(second.warn).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    emit("decrypt_auth_failure");
    emit("malformed_frame", "probe");
    expect(warn).toHaveBeenCalledTimes(3);
    now = 100;
    emit();
    expect(warn).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reason: "malformed_frame",
        suppressedCount: 2,
        clientClass: "client",
      }),
      "relay_e2ee_error",
    );
    now = 200;
    emit();
    expect(warn).toHaveBeenLastCalledWith(
      expect.objectContaining({ suppressedCount: 0 }),
      "relay_e2ee_error",
    );
  });
  it("attempts every first key, bounds retained keys, and never throws from a failed sink", () => {
    const limiter = new ConnectionDiagnostics(() => 0);
    const info = vi.fn();
    const log = { info } as unknown as pino.Logger;
    for (let index = 0; index < 256; index++)
      limiter.log(log, "info", `event_${index}`, "transport_closed", "client");
    expect(info).toHaveBeenCalledTimes(256);
    // Eviction makes old keys first occurrences again rather than silently suppressing them.
    limiter.log(log, "info", "event_0", "transport_closed", "client");
    expect(info).toHaveBeenCalledTimes(257);
    expect(
      (limiter as unknown as { repeats: Map<string, unknown> }).repeats.size,
    ).toBeLessThanOrEqual(128);
    const broken = {
      warn: () => {
        throw new Error("sink closed");
      },
    } as unknown as pino.Logger;
    expect(() => limiter.log(broken, "warn", "first", "transport_closed", "probe")).not.toThrow();
    const badClock = new ConnectionDiagnostics(() => {
      throw new Error("clock unavailable");
    });
    expect(() => badClock.log(log, "info", "first", "transport_closed", "client")).not.toThrow();
    expect(info).toHaveBeenCalledTimes(258);
  });
});
