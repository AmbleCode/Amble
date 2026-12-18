import { describe, expect, it, vi } from "vitest";
import {
  COMPOSER_PILL_MIN_HEIGHT,
  resolveComposerPillClearance,
  resolveComposerTrackControlClearance,
  resolveComposerTrackTailClearance,
} from "./pill-styles";

// Phones are where the rail covered the end of the transcript.
vi.mock("@/constants/platform", () => ({ isWeb: false, isNative: true }));

describe.each([true, false])("composer pill rail clearance (compact: %s)", (isCompact) => {
  const oneLineRail = COMPOSER_PILL_MIN_HEIGHT + resolveComposerPillClearance(isCompact);

  it("ends the transcript above the rail with a gap, before the rail is measured", () => {
    expect(resolveComposerTrackTailClearance(isCompact)).toBeGreaterThan(oneLineRail);
    expect(resolveComposerTrackControlClearance(isCompact)).toBeGreaterThan(oneLineRail);
  });

  it("holds the same space while there are no pills", () => {
    const emptyRail = resolveComposerPillClearance(isCompact);
    expect(resolveComposerTrackTailClearance(isCompact, emptyRail)).toBe(
      resolveComposerTrackTailClearance(isCompact, oneLineRail),
    );
  });

  it("follows a rail that measures taller than one line of pills", () => {
    expect(resolveComposerTrackTailClearance(isCompact, 70)).toBeGreaterThan(70);
    expect(resolveComposerTrackControlClearance(isCompact, 70)).toBeGreaterThan(70);
  });
});
