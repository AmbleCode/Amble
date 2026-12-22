import { describe, expect, it } from "vitest";

import {
  DEFAULT_WORKTREE_ASK_BEFORE_DELETE,
  DEFAULT_WORKTREE_AUTO_CLEANUP,
  DEFAULT_WORKTREE_KEEP_COUNT,
  resolveWorktreeRetentionSettings,
} from "./settings.js";

describe("resolveWorktreeRetentionSettings", () => {
  it("defaults to off, 15 and ask", () => {
    expect(DEFAULT_WORKTREE_AUTO_CLEANUP).toBe(false);
    expect(DEFAULT_WORKTREE_KEEP_COUNT).toBe(15);
    expect(DEFAULT_WORKTREE_ASK_BEFORE_DELETE).toBe(true);
    expect(resolveWorktreeRetentionSettings(undefined)).toEqual({
      autoCleanup: false,
      keepCount: 15,
      askBeforeDelete: true,
    });
  });

  it("keeps stored values", () => {
    expect(
      resolveWorktreeRetentionSettings({ autoCleanup: true, keepCount: 3, askBeforeDelete: false }),
    ).toEqual({ autoCleanup: true, keepCount: 3, askBeforeDelete: false });
  });

  it("falls back to the default for a zero or fractional count", () => {
    expect(resolveWorktreeRetentionSettings({ keepCount: 0 }).keepCount).toBe(15);
    expect(resolveWorktreeRetentionSettings({ keepCount: 2.5 }).keepCount).toBe(15);
  });
});
