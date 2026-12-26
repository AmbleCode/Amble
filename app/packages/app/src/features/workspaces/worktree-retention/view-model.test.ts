import { describe, expect, it } from "vitest";
import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";
import {
  buildWorktreeRow,
  formatWorktreeLastUsed,
  formatWorktreeSize,
  parseKeepCount,
} from "./view-model";

const now = new Date("2026-12-21T12:00:00.000Z");

function entry(patch: Partial<ManagedWorktreeEntry> = {}): ManagedWorktreeEntry {
  return {
    path: "/w/amble/fix-a",
    repoName: "amble",
    branch: "fix-a",
    ownerAgentId: null,
    ownerWorkspaceId: null,
    ownerTitle: null,
    ownedByLiveChat: false,
    lastUsedAt: "2026-12-21T10:00:00.000Z",
    sizeBytes: 1536,
    removable: true,
    notRemovableReason: null,
    ...patch,
  };
}

describe("formatWorktreeSize", () => {
  it.each([
    [null, "-"],
    [-1, "-"],
    [0, "0 B"],
    [1536, "1.5 KB"],
    [20 * 1024 * 1024, "20 MB"],
    [1.5 * 1024 ** 3, "1.5 GB"],
  ])("formats %s as %s", (bytes, expected) => {
    expect(formatWorktreeSize(bytes)).toBe(expected);
  });
});

describe("formatWorktreeLastUsed", () => {
  it("is relative", () => {
    expect(formatWorktreeLastUsed("2026-12-21T10:00:00.000Z", now)).toBe("2h ago");
  });
  it("is null for missing or invalid dates", () => {
    expect(formatWorktreeLastUsed(null, now)).toBeNull();
    expect(formatWorktreeLastUsed("nope", now)).toBeNull();
  });
});

describe("parseKeepCount", () => {
  it.each([
    ["15", 15],
    [" 3 ", 3],
    ["0", null],
    ["-2", null],
    ["1.5", null],
    ["", null],
    ["abc", null],
    ["100001", null],
  ])("parses %j as %s", (text, expected) => {
    expect(parseKeepCount(text)).toBe(expected);
  });
});

describe("buildWorktreeRow", () => {
  it("shows repo and branch, owner, time and size", () => {
    const row = buildWorktreeRow(entry({ ownerTitle: " Fix it " }), now);
    expect(row).toMatchObject({
      title: "amble / fix-a",
      ownerTitle: "Fix it",
      lastUsed: "2h ago",
      size: "1.5 KB",
      canRemove: true,
      disabledReason: null,
    });
  });

  it("falls back for a detached, ownerless, unmeasured worktree", () => {
    const row = buildWorktreeRow(entry({ branch: null, lastUsedAt: null, sizeBytes: null }), now);
    expect(row).toMatchObject({ title: "amble", ownerTitle: null, lastUsed: null, size: "-" });
  });

  it("carries the reason when removal is not allowed", () => {
    const row = buildWorktreeRow(
      entry({ removable: false, notRemovableReason: "Has uncommitted changes" }),
      now,
    );
    expect(row.canRemove).toBe(false);
    expect(row.disabledReason).toBe("Has uncommitted changes");
  });
});
