import { timelinePage } from "./fixtures";
import { describe, expect, it } from "vitest";
import type { StreamItem } from "@/types/stream";
import {
  artifactScopeKey,
  collectLibraryArtifacts,
  collectArtifactPage,
  DEFAULT_ARTIFACT_FILTERS,
  filterLibraryArtifacts,
  mergeLibraryArtifacts,
  retainArtifactOrder,
  publishedHiddenCounts,
  publishedLibraryArtifact,
  type ArtifactContext,
  type ArtifactFilters,
  type LibraryArtifact,
  type LibraryItem,
} from "./model";

export const context: ArtifactContext = {
  serverId: "mac",
  serverName: "Studio Mac",
  agentId: "agent",
  agentTitle: "Write report",
  projectId: "harbor",
  projectName: "Harbor",
  workspaceId: "review",
  workspaceName: "Review",
  cwd: "/repo",
  archived: false,
};
const message = (text: string, time: number): StreamItem => ({
  kind: "assistant_message",
  id: `message-${time}`,
  text,
  timestamp: new Date(time),
  timelineCursor: { epoch: "epoch", seq: time, anchorSeq: time },
});

describe("artifact library projection", () => {
  it("keeps known cards and their readers stable as newer references arrive, without reviving withdrawn keys", () => {
    const old = collectLibraryArtifacts(context, [message("[Old](old.pdf)", 10)])[0];
    const other = collectLibraryArtifacts(context, [message("[Other](other.pdf)", 15)])[0];
    const recent = collectLibraryArtifacts(context, [message("[New](new.pdf)", 20)])[0];
    const repeated = { ...old, mentionedAt: 30 };
    expect(retainArtifactOrder([recent, repeated, other], [old, other], 2)).toEqual([old, other]);
    expect(retainArtifactOrder([recent, other], [old, other], 2)).toEqual([other, recent]);
  });
  it("merges repeated references using the latest real timestamp, without changing favorite identity", () => {
    const old = collectLibraryArtifacts(context, [message("[Report](report.pdf)", 10)])[0];
    const recent = collectLibraryArtifacts({ ...context, agentId: "new-agent" }, [
      message("[Report](report.pdf)", 30),
    ])[0];
    const entries = new Map<string, LibraryArtifact>();
    mergeLibraryArtifacts(entries, [recent, old]);
    expect([...entries.values()]).toEqual([recent]);
    expect(old.key).toBe(recent.key);
    expect(recent.mentionedAt).toBe(30);
  });

  it("isolates same-named files by host, workspace path and authority", () => {
    const messageWithUpload: StreamItem = {
      kind: "user_message",
      id: "upload",
      text: "",
      timestamp: new Date(1),
      attachments: [
        {
          type: "uploaded_file",
          id: "upload",
          fileName: "report.pdf",
          mimeType: "application/pdf",
          path: "report.pdf",
          size: 1,
        },
      ],
    };
    const entries = new Map<string, LibraryArtifact>();
    mergeLibraryArtifacts(entries, [
      ...collectLibraryArtifacts(context, [message("[Report](report.pdf)", 1)]),
      ...collectLibraryArtifacts({ ...context, serverId: "pc" }, [
        message("[Report](report.pdf)", 1),
      ]),
      ...collectLibraryArtifacts({ ...context, cwd: "/worktree" }, [
        message("[Report](report.pdf)", 1),
      ]),
      ...collectLibraryArtifacts(context, [messageWithUpload]),
    ]);
    expect(entries.size).toBe(4);
  });

  it("combines project, workspace, name, type and favorites filters; sorting is deterministic", () => {
    const entries = collectLibraryArtifacts(context, [
      message("[B](b.pdf)", 20),
      message("[A](a.pdf)", 10),
    ]);
    const filters = {
      ...DEFAULT_ARTIFACT_FILTERS,
      timeFrame: "all" as const,
      query: "HARBOR Review pdf",
      projectId: artifactScopeKey("mac", "harbor"),
      workspaceId: artifactScopeKey("mac", "review"),
    };
    expect(filterLibraryArtifacts(entries, filters, []).map((row) => row.artifact.label)).toEqual([
      "b.pdf",
      "a.pdf",
    ]);
    expect(
      filterLibraryArtifacts(entries, { ...filters, sort: "oldest" }, []).map(
        (row) => row.artifact.label,
      ),
    ).toEqual(["a.pdf", "b.pdf"]);
    expect(
      filterLibraryArtifacts(entries, { ...filters, sort: "name" }, []).map(
        (row) => row.artifact.label,
      ),
    ).toEqual(["a.pdf", "b.pdf"]);
    expect(
      filterLibraryArtifacts(entries, { ...filters, favoritesOnly: true }, [entries[1].key]),
    ).toEqual([entries[1]]);
    expect(filterLibraryArtifacts(entries, { ...filters, kind: "screenshot" }, [])).toEqual([]);
    expect(
      filterLibraryArtifacts(
        entries,
        { ...filters, projectId: artifactScopeKey("pc", "harbor") },
        [],
      ),
    ).toEqual([]);
  });

  it("excludes draft/failed writes and external links, and keeps screenshot bytes out of the catalog", () => {
    const inline: StreamItem = {
      kind: "user_message",
      id: "u",
      text: "",
      timestamp: new Date(12),
      inlineImages: [{ id: "image", mimeType: "image/png", data: "sensitive-bytes" }],
    };
    const entries = collectLibraryArtifacts(context, [
      inline,
      {
        kind: "tool_call",
        id: "failed",
        timestamp: new Date(0),
        payload: {
          source: "agent",
          data: {
            provider: "codex",
            callId: "failed",
            name: "write",
            detail: { type: "write", filePath: "failed.pdf" },
            status: "failed",
            error: "Denied",
          },
        },
      },
      message("[remote](https://example.com/report.pdf) [escape](../secret.pdf)", 15),
    ]);
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries)).not.toContain("sensitive-bytes");
    expect(entries[0].artifact.kind).toBe("screenshot");
  });
});

it.each([
  ["last30", [0, 30]],
  ["last60", [0, 30, 31, 60]],
  ["last90", [0, 30, 31, 60, 61, 90]],
  ["all", [0, 30, 31, 60, 61, 90, 91]],
] as const)("filters %s by saved-reference dates, inclusively", (timeFrame, expectedDays) => {
  const now = Date.parse("2026-10-08T12:00:00Z");
  const entries = [0, 30, 31, 60, 61, 90, 91].flatMap((days) =>
    collectLibraryArtifacts(context, [
      message(`[Report](report-${days}.pdf)`, now - days * 86_400_000),
    ]),
  );
  expect(
    filterLibraryArtifacts(entries, { ...DEFAULT_ARTIFACT_FILTERS, timeFrame }, [], now).map(
      (entry) => entry.artifact.label,
    ),
  ).toEqual(expectedDays.map((days) => `report-${days}.pdf`));
  expect(
    filterLibraryArtifacts(
      entries,
      { ...DEFAULT_ARTIFACT_FILTERS, timeFrame, query: "report-30", favoritesOnly: true },
      [entries[1].key],
      now,
    ),
  ).toEqual([entries[1]]);
});

it("retains exact source cursors when one reply is split across canonical entries", () => {
  const first = timelinePage(1, { type: "assistant_message", text: "[Report](report.pdf)" });
  const second = timelinePage(2, { type: "assistant_message", text: "[Notes](notes.md)" });
  const entries = collectArtifactPage(context, {
    ...first,
    entries: [...first.entries, ...second.entries],
  });
  expect(entries.map((entry) => [entry.artifact.label, entry.cursor?.seq])).toEqual([
    ["report.pdf", 1],
    ["notes.md", 2],
  ]);
});

describe("published artifacts in the one list", () => {
  const now = Date.parse("2026-11-29T12:00:00.000Z");
  const published = (
    id: string,
    patch: Partial<Parameters<typeof publishedLibraryArtifact>[1]> = {},
    serverId = "mac",
  ) =>
    publishedLibraryArtifact(
      { serverId, serverName: serverId === "mac" ? "Studio Mac" : "Office PC" },
      {
        id,
        kind: "markdown",
        title: id,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-20T00:00:00.000Z",
        archivedAt: null,
        versionCount: 1,
        currentVersionId: `${id}-v1`,
        currentVersion: 1,
        currentContentHash: "a".repeat(64),
        contentBytes: 10,
        ...patch,
      },
    );
  const linked = collectLibraryArtifacts(context, [
    message("[Report](report.pdf)", Date.parse("2026-11-25T00:00:00.000Z")),
  ])[0];
  const all: ArtifactFilters = { ...DEFAULT_ARTIFACT_FILTERS, timeFrame: "all" };
  const labels = (
    entries: LibraryItem[],
    filters: Partial<ArtifactFilters> = {},
    favorites: string[] = [],
  ) =>
    filterLibraryArtifacts(entries, { ...all, ...filters }, favorites, now).map((entry) =>
      "published" in entry ? entry.published.title : entry.artifact.label,
    );

  it("dates by the latest update and keeps one identity per computer", () => {
    const mac = published("Plan");
    expect(mac.mentionedAt).toBe(Date.parse("2026-11-20T00:00:00.000Z"));
    expect(published("Plan", {}, "pc").key).not.toBe(mac.key);
    expect(mac.key).not.toBe(linked.key);
  });

  it("sorts published and saved references together by date and name", () => {
    const entries = [
      published("Zeta", { updatedAt: "2026-11-28T00:00:00.000Z" }),
      linked,
      published("Alpha"),
    ];
    expect(labels(entries)).toEqual(["Zeta", "report.pdf", "Alpha"]);
    expect(labels(entries, { sort: "oldest" })).toEqual(["Alpha", "report.pdf", "Zeta"]);
    expect(labels(entries, { sort: "name" })).toEqual(["Alpha", "report.pdf", "Zeta"]);
  });

  it("searches title and computer, and filters by computer and favorites", () => {
    const mac = published("Quarterly plan");
    const pc = published("Budget", {}, "pc");
    expect(labels([mac, pc], { query: "quarterly studio" })).toEqual(["Quarterly plan"]);
    expect(labels([mac, pc], { serverId: "pc" })).toEqual(["Budget"]);
    expect(labels([mac, pc, linked], { favoritesOnly: true }, [pc.key])).toEqual(["Budget"]);
  });

  it("leaves published items out of project and workspace filters because they have neither", () => {
    const entries = [published("Plan"), linked];
    expect(labels(entries, { projectId: artifactScopeKey("mac", "harbor") })).toEqual([
      "report.pdf",
    ]);
    expect(labels(entries, { workspaceId: artifactScopeKey("mac", "review") })).toEqual([
      "report.pdf",
    ]);
  });

  it("separates published types from saved reference types", () => {
    const entries = [published("Plan"), published("Page", { kind: "html" }), linked];
    expect(labels(entries, { kind: "published", sort: "name" })).toEqual(["Page", "Plan"]);
    expect(labels(entries, { kind: "published:html" })).toEqual(["Page"]);
    expect(labels(entries, { kind: linked.artifact.kind })).toEqual(["report.pdf"]);
  });

  it("hides archived published items until asked", () => {
    const entries = [
      published("Current"),
      published("Retired", { archivedAt: "2026-11-21T00:00:00.000Z" }),
    ];
    expect(labels(entries)).toEqual(["Current"]);
    expect(labels(entries, { showArchived: true, sort: "name" })).toEqual(["Current", "Retired"]);
  });

  it("applies the time frame and counts what the filters hide", () => {
    const entries = [
      published("Recent"),
      published("Old", { updatedAt: "2026-08-01T00:00:00.000Z" }),
      published("Old retired", {
        updatedAt: "2026-08-01T00:00:00.000Z",
        archivedAt: "2026-08-01T00:00:00.000Z",
      }),
    ];
    expect(labels(entries, { timeFrame: "last30" })).toEqual(["Recent"]);
    expect(publishedHiddenCounts(entries, { ...all, timeFrame: "last30" }, [], now)).toEqual({
      outsideTimeFrame: 1,
      unlinked: 0,
    });
    const scoped = { ...all, projectId: artifactScopeKey("mac", "harbor") };
    expect(publishedHiddenCounts(entries, { ...scoped, timeFrame: "last30" }, [], now)).toEqual({
      outsideTimeFrame: 0,
      unlinked: 1,
    });
    expect(publishedHiddenCounts(entries, all, [], now)).toEqual({
      outsideTimeFrame: 0,
      unlinked: 0,
    });
  });
});
