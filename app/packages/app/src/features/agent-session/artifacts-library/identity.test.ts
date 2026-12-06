import { describe, expect, it } from "vitest";
import type { StreamItem } from "@/types/stream";
import { normalizeArtifactKey } from "./identity";
import {
  collectLibraryArtifacts,
  mergeLibraryArtifacts,
  filterLibraryArtifacts,
  DEFAULT_ARTIFACT_FILTERS,
  type LibraryArtifact,
} from "./model";
import { createArtifactPreferences } from "./preferences";

const context = {
  serverId: "mac",
  serverName: "Mac",
  agentId: "agent",
  agentTitle: "Report",
  projectId: "harbor",
  projectName: "Harbor",
  workspaceId: "workspace",
  workspaceName: "Review",
  cwd: "/repo",
  archived: true,
};

const message = (text: string, seq: number): StreamItem => ({
  kind: "assistant_message",
  id: `message-${seq}`,
  text,
  timestamp: new Date(1000),
  timelineCursor: { epoch: "epoch", seq, anchorSeq: seq },
});

describe("artifact identity", () => {
  it("deduplicates Windows casing, separators and root aliases across conversations without rewriting read targets", () => {
    const older = collectLibraryArtifacts({ ...context, cwd: "C:\\Repo\\" }, [
      message("[Report](./Reports/report.pdf)", 1),
    ])[0];
    const newer = collectLibraryArtifacts(
      { ...context, cwd: "c:/repo", agentId: "another-agent" },
      [message("[Report](reports/REPORT.pdf)", 2)],
    )[0];
    newer.mentionedAt += 1;
    const merged = new Map<string, LibraryArtifact>();
    mergeLibraryArtifacts(merged, [older, newer, older]);
    expect([...merged.values()]).toEqual([newer]);
    expect(newer.artifact).toMatchObject({ cwd: "c:/repo", path: "reports/REPORT.pdf" });
    expect(older.key).toBe(newer.key);
  });

  it("retains separate hosts, workspace authorities, uploads and case-sensitive POSIX paths", () => {
    const keys = [
      ["mac", "workspace", "/repo", "Report.pdf"],
      ["mac", "workspace", "/repo", "report.pdf"],
      ["pc", "workspace", "/repo", "report.pdf"],
      ["mac", "workspace", "/worktree", "report.pdf"],
      ["mac", "upload", "report.pdf"],
      ["mac", "screenshot", "agent-a", "image"],
      ["mac", "screenshot", "agent-b", "image"],
    ].map((key) => normalizeArtifactKey(JSON.stringify(key)));
    expect(new Set(keys).size).toBe(keys.length);
    expect(
      normalizeArtifactKey(
        JSON.stringify(["mac", "workspace", "/repo/", "./reports/../report.pdf"]),
      ),
    ).toBe(keys[1]);
    expect(
      normalizeArtifactKey(JSON.stringify(["pc", "workspace", "C:/../Repo", "report.pdf"])),
    ).toBe(normalizeArtifactKey(JSON.stringify(["pc", "workspace", "C:/Repo", "report.pdf"])));
    expect(
      normalizeArtifactKey(JSON.stringify(["mac", "workspace", "/../repo", "report.pdf"])),
    ).toBe(keys[1]);
  });

  it("keeps the newest canonical cursor when repeated references have equal timestamps", () => {
    const entries = collectLibraryArtifacts(context, [
      message("[Report](report.pdf)", 2),
      message("[Report](report.pdf)", 3),
      message("[Report](report.pdf)", 1),
    ]);
    const merged = new Map<string, LibraryArtifact>();
    mergeLibraryArtifacts(merged, entries);
    expect([...merged.values()][0].cursor?.seq).toBe(3);
  });

  it("migrates and deduplicates persisted favorite aliases without changing other preferences", async () => {
    const old = JSON.stringify(["pc", "workspace", "C:\\Repo\\", "Reports\\Report.pdf"]);
    const canonical = normalizeArtifactKey(old);
    const store = createArtifactPreferences({
      getItem: () => JSON.stringify({ state: { favorites: [old, canonical] }, version: 1 }),
      setItem: () => {},
      removeItem: () => {},
    });
    await store.persist.rehydrate();
    expect(store.getState().favorites).toEqual([canonical]);
    const entries = collectLibraryArtifacts({ ...context, serverId: "pc", cwd: "C:/Repo" }, [
      message("[Report](Reports/Report.pdf)", 1),
    ]);
    expect(
      filterLibraryArtifacts(
        entries,
        { ...DEFAULT_ARTIFACT_FILTERS, timeFrame: "all", favoritesOnly: true },
        [old],
      ),
    ).toEqual(entries);
    store.getState().toggleFavorite(old);
    expect(store.getState().favorites).toEqual([]);
  });
});
