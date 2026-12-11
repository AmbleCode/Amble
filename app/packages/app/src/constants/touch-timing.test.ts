// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { resolveTouchTiming } from "./touch-timing";

describe("touch timing per target", () => {
  it("enables touch timing and haptics only on iOS and Android, not on web or Electron", () => {
    expect(resolveTouchTiming({ isNative: true })).toEqual({
      supportsTouchHaptics: true,
      usesTouchLongPressHold: true,
      commitsPressOnPointerDown: false,
    });
    expect(resolveTouchTiming({ isNative: false })).toEqual({
      supportsTouchHaptics: false,
      usesTouchLongPressHold: false,
      commitsPressOnPointerDown: true,
    });
  });
});
