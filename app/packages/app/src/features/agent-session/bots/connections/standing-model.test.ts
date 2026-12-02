import { describe, expect, it } from "vitest";
import type { SongConnectionSnapshot } from "@getpaseo/protocol/song-connections";
import {
  standingElsewhere,
  standingFailure,
  standingForTool,
  standingLastUsed,
  standingList,
  standingReference,
  type StandingEntry,
} from "./standing-model";

const entry = (patch: Partial<StandingEntry> = {}): StandingEntry => ({
  id: "s1",
  scope: "always",
  serverName: "mail",
  toolName: "send",
  kind: "send",
  createdAt: 100,
  ...patch,
});
const snapshot = (standing?: SongConnectionSnapshot["standing"]) =>
  ({ standing }) as unknown as SongConnectionSnapshot;

describe("standing approvals list model", () => {
  it("is not drawn when the host sends no list", () => {
    expect(standingList(null)).toEqual({ support: "none" });
    expect(standingList(snapshot())).toEqual({ support: "none" });
  });
  it("tells an unreadable list from an empty one", () => {
    expect(standingList(snapshot({ entries: [], unavailable: true }))).toEqual({
      support: "unavailable",
    });
    expect(standingList(snapshot({ entries: [] }))).toEqual({ support: "listed", entries: [] });
  });
  it("splits entries between the tool on screen and the rest", () => {
    const entries = [
      entry({ id: "a" }),
      entry({ id: "b", scope: "conversation" }),
      entry({ id: "c", toolName: "delete_all" }),
      entry({ id: "d", serverName: "calendar" }),
    ];
    expect(standingForTool(entries, "mail", "send").map((row) => row.id)).toEqual(["a", "b"]);
    expect(
      standingElsewhere(entries, { serverName: "mail", toolNames: ["send"] }).map((row) => row.id),
    ).toEqual(["c", "d"]);
    expect(standingElsewhere(entries, null)).toHaveLength(4);
  });
  it("shows the same short reference the audit list shows, and never invents one", () => {
    expect(standingReference(entry({ runId: "a1b2c3d4-0000-4000-8000-000000000000" }))).toBe(
      "a1b2c3d4",
    );
    expect(standingReference(entry())).toBeNull();
  });
  it("last used is the last run through the answer, empty for one saved before the host kept it", () => {
    expect(standingLastUsed(entry({ lastUsedAt: 100 }))).toBe(100);
    expect(standingLastUsed(entry())).toBeNull();
    expect(standingLastUsed(entry({ lastUsedAt: 250 }))).toBe(250);
  });
  it("a denied turn off is its own state", () => {
    expect(standingFailure("SONG_CONNECTIONS_DENIED")).toBe("denied");
    expect(standingFailure("SONG_CONNECTIONS_UNAVAILABLE")).toBe("failed");
    expect(standingFailure(null)).toBe("failed");
  });
});
