import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { wakePhaseText } from "./wake-text";

const t = (key: string) => i18n.t(key);

describe("wakePhaseText", () => {
  it("says nothing while idle", () => {
    expect(wakePhaseText({ kind: "idle" }, t)).toBeNull();
  });

  it("gives a short, translated status for each phase", () => {
    expect(wakePhaseText({ kind: "waking" }, t)).toBe("Sending wake request…");
    expect(wakePhaseText({ kind: "waiting" }, t)).toBe("Waiting for it to connect…");
    expect(wakePhaseText({ kind: "connected" }, t)).toBe("Connected.");
    expect(wakePhaseText({ kind: "timed-out" }, t)).toContain("didn't connect");
  });

  it("maps each typed denial to its own message and never shows a raw key", () => {
    for (const code of [
      "ACCOUNT_AUTH_REQUIRED",
      "WAKE_PERMISSION_DENIED",
      "WAKE_UNAVAILABLE",
      "WAKE_SEND_FAILED",
    ] as const) {
      const text = wakePhaseText({ kind: "denied", code }, t);
      expect(text).toBeTruthy();
      expect(text).not.toContain("remoteDesktopSession");
    }
  });
});
