import { describe, expect, it } from "vitest";
import { botDesktopTimeoutMs, BOT_DESKTOP_START_TIMEOUT_MS } from "./bot-desktop-timeout";

// The host's control-service call waits up to 90 s for a machine to start.
const CONTROL_SERVICE_START_WAIT_MS = 90_000;

describe("bot desktop request timeouts", () => {
  it("waits for a starting request longer than the control service does", () => {
    expect(botDesktopTimeoutMs("ensure")).toBe(BOT_DESKTOP_START_TIMEOUT_MS);
    expect(botDesktopTimeoutMs("ensure")).toBeGreaterThan(CONTROL_SERVICE_START_WAIT_MS);
  });

  it("keeps reads quick", () => {
    for (const action of ["status", "open", "preview", "stop"] as const) {
      expect(botDesktopTimeoutMs(action)).toBeLessThanOrEqual(60_000);
    }
  });
});
