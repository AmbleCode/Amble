// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";

import { shouldProbeFrameProduction, shouldRecoverFromFrameStall } from ".";

describe("compositor-watchdog", () => {
  describe("shouldRecoverFromFrameStall", () => {
    const recoverable = {
      stalledChecks: 3,
      recovering: false,
      msSinceLastRecovery: 120_000,
      consecutiveRecoveries: 0,
    };

    it("recovers once the stall threshold is reached", () => {
      expect(shouldRecoverFromFrameStall(recoverable)).toBe(true);
    });

    it("waits until the stall threshold is reached", () => {
      expect(shouldRecoverFromFrameStall({ ...recoverable, stalledChecks: 2 })).toBe(false);
    });

    it("does not recover while a recovery is already in progress", () => {
      expect(shouldRecoverFromFrameStall({ ...recoverable, recovering: true })).toBe(false);
    });

    it("respects the cooldown between recoveries", () => {
      expect(shouldRecoverFromFrameStall({ ...recoverable, msSinceLastRecovery: 30_000 })).toBe(
        false,
      );
    });

    it("stops recovering after the consecutive-recovery cap", () => {
      expect(shouldRecoverFromFrameStall({ ...recoverable, consecutiveRecoveries: 3 })).toBe(false);
    });
  });

  describe("shouldProbeFrameProduction", () => {
    const active = {
      destroyed: false,
      recovering: false,
      screenLocked: false,
      suspended: false,
      visible: true,
      minimized: false,
      focused: true,
    };

    it("probes a visible focused window", () => {
      expect(shouldProbeFrameProduction(active)).toBe(true);
    });

    it.each([
      ["minimized", { minimized: true }],
      ["hidden", { visible: false }],
      ["occluded or unfocused", { focused: false }],
      ["locked", { screenLocked: true }],
      ["sleeping", { suspended: true }],
      ["already recovering", { recovering: true }],
      ["destroyed", { destroyed: true }],
    ])("does not probe a %s window", (_label, change) => {
      expect(shouldProbeFrameProduction({ ...active, ...change })).toBe(false);
    });
  });
});
