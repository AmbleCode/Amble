import { describe, expect, it } from "vitest";
import { optionalTrailingFits, resolveComposerPillCompact } from "./track-fit";

const BASE = {
  viewportWidth: 300,
  contentWidth: 320,
  ownWidth: null,
  fullWidth: 200,
  compactWidth: 80,
  compact: false,
} as const;

describe("optionalTrailingFits", () => {
  it("admits the control only when every measurement is known and the row fits", () => {
    expect(optionalTrailingFits(300, 120, 40, 4)).toBe(true);
    expect(optionalTrailingFits(300, 280, 40, 4)).toBe(false);
    expect(optionalTrailingFits(null, 120, 40, 4)).toBe(false);
    expect(optionalTrailingFits(300, 120, null, 4)).toBe(false);
  });
});

describe("resolveComposerPillCompact", () => {
  it("drops the labels once the labelled row is wider than the rail", () => {
    expect(resolveComposerPillCompact(BASE)).toBe(true);
  });

  it("keeps the labels while the labelled row fits", () => {
    expect(resolveComposerPillCompact({ ...BASE, contentWidth: 280, viewportWidth: 300 })).toBe(
      false,
    );
  });

  it("stays collapsed while the labels still would not fit, even though they are gone", () => {
    // The compact row measures 240; the 200-wide labelled form has to be put back before deciding,
    // which is what stops the pill from expanding the moment it collapses.
    expect(
      resolveComposerPillCompact({
        ...BASE,
        compact: true,
        contentWidth: 240,
        viewportWidth: 300,
      }),
    ).toBe(true);
  });

  it("expands when the rail can hold the labelled form again", () => {
    expect(
      resolveComposerPillCompact({
        ...BASE,
        compact: true,
        contentWidth: 240,
        viewportWidth: 500,
      }),
    ).toBe(false);
  });

  it("collapses a squeezed pill even when the row never reports overflow", () => {
    // A row whose children shrink stays the width of the rail; the squeezed pill is the signal.
    expect(
      resolveComposerPillCompact({
        ...BASE,
        contentWidth: 300,
        ownWidth: { compact: false, width: 150 },
      }),
    ).toBe(true);
  });

  it("does not treat a full-width pill as squeezed", () => {
    expect(
      resolveComposerPillCompact({
        ...BASE,
        contentWidth: 300,
        ownWidth: { compact: false, width: 200 },
        viewportWidth: 300,
      }),
    ).toBe(false);
  });

  it("keeps its form until the rail has been measured", () => {
    expect(resolveComposerPillCompact({ ...BASE, viewportWidth: null, compact: true })).toBe(true);
    expect(resolveComposerPillCompact({ ...BASE, contentWidth: null, compact: false })).toBe(false);
  });
});
