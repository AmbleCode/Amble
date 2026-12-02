import { describe, expect, it } from "vitest";
import {
  COMPACT_REPOSITORY_LAYOUT_WIDTH,
  compactBranchLabel,
  compactSyncLabel,
  isCompactRepositoryLayout,
} from "./compact-layout";

describe("compact repository layout", () => {
  it("switches to the compact layout below the wide rail breakpoint", () => {
    expect(isCompactRepositoryLayout(COMPACT_REPOSITORY_LAYOUT_WIDTH - 1)).toBe(true);
    expect(isCompactRepositoryLayout(COMPACT_REPOSITORY_LAYOUT_WIDTH)).toBe(false);
  });

  it("shows ahead and behind direction without the long upstream sentence", () => {
    expect(compactSyncLabel(0, 181)).toBe("0↑ 181↓");
    expect(compactSyncLabel(3, 0)).toBe("3↑ 0↓");
  });

  it("bounds a long branch for the pinned commit button", () => {
    expect(compactBranchLabel("main")).toBe("main");
    expect(compactBranchLabel("feature/a-very-long-authentication-branch")).toBe(
      "feature/a-very-…",
    );
    expect(compactBranchLabel(null)).toBeNull();
  });
});
