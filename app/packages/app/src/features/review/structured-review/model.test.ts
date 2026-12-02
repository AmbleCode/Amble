import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildStructuredReviewSnapshot,
  buildStructuredReviewScopeKey,
  captureReplacementSuggestion,
  currentReviewProgress,
  formatSuggestionBody,
  getSuggestionStatus,
  hashOriginalLines,
  markReviewProgress,
  readOriginalRange,
  type StructuredReviewSnapshot,
} from "./index";

const scope = {
  serverId: "host",
  workspaceId: "workspace",
  cwd: "/project",
  mode: "base" as const,
  baseRef: "main",
};
export function snapshot(): StructuredReviewSnapshot {
  return buildStructuredReviewSnapshot({
    scope,
    available: true,
    context: { branch: "feature", revision: "a".repeat(64) },
    files: [
      {
        path: "a.ts",
        contentRevision: "b".repeat(64),
        isNew: false,
        isDeleted: false,
        status: "ok",
        additions: 2,
        deletions: 1,
        hunks: [
          {
            oldStart: 1,
            oldCount: 3,
            newStart: 1,
            newCount: 4,
            lines: [
              { type: "header", content: "@@ -1,3 +1,4 @@" },
              { type: "context", content: "+realCode();" },
              { type: "remove", content: "previous();" },
              { type: "add", content: " next();  " },
              { type: "add", content: "" },
              { type: "context", content: "done();" },
            ],
          },
        ],
      },
    ],
  })!;
}
function suggestion(current = snapshot()) {
  return captureReplacementSuggestion({
    snapshot: current,
    filePath: "a.ts",
    side: "new",
    startLine: 2,
    endLine: 3,
    replacement: " replacement();\n",
    note: "Please change this.",
  })!;
}

describe("structured replacement review", () => {
  it("hashes the actual reviewed original with line boundaries, code prefixes and whitespace intact", () => {
    const current = snapshot();
    expect(readOriginalRange(current.files[0]!, "new", 1, 3)).toEqual([
      "+realCode();",
      " next();  ",
      "",
    ]);
    const artifact = suggestion(current);
    expect(artifact.originalLines).toEqual([" next();  ", ""]);
    expect(artifact.originalHash).toBe(
      createHash("sha256").update(JSON.stringify(artifact.originalLines)).digest("hex"),
    );
    expect(hashOriginalLines(["a\nb"])).not.toBe(hashOriginalLines(["a", "b"]));
    expect(getSuggestionStatus(artifact, current)).toBe("current");
  });
  it("rejects old-side, missing, hidden, partial, invalid and oversized ranges", () => {
    const current = snapshot();
    expect(
      captureReplacementSuggestion({
        snapshot: current,
        filePath: "a.ts",
        side: "old",
        startLine: 2,
        endLine: 2,
        replacement: "",
      }),
    ).toBeNull();
    for (const [start, end] of [
      [0, 2],
      [3, 2],
      [2, 9],
      [1, 201],
      [1, NaN],
    ]) {
      expect(readOriginalRange(current.files[0]!, "new", start!, end!)).toBeNull();
    }
    expect(
      readOriginalRange({ ...current.files[0]!, status: "too_large" }, "new", 1, 1),
    ).toBeNull();
    const missingHash = {
      ...current,
      files: [{ ...current.files[0]!, contentRevision: undefined }],
    };
    expect(
      captureReplacementSuggestion({
        snapshot: missingHash,
        filePath: "a.ts",
        side: "new",
        startLine: 2,
        endLine: 2,
        replacement: "",
      }),
    ).toBeNull();
    expect(
      captureReplacementSuggestion({
        snapshot: current,
        filePath: "a.ts",
        side: "new",
        startLine: 2,
        endLine: 2,
        replacement: "x".repeat(65537),
      }),
    ).toBeNull();
  });
  it("requires both snapshot revision and original hashes; changed or unbound data is never current", () => {
    const current = snapshot(),
      artifact = suggestion(current);
    expect(getSuggestionStatus(artifact, { ...current, revision: "c".repeat(64) })).toBe("stale");
    expect(
      getSuggestionStatus(artifact, {
        ...current,
        files: [{ ...current.files[0]!, contentRevision: "d".repeat(64) }],
      }),
    ).toBe("stale");
    expect(getSuggestionStatus({ ...artifact, originalHash: "0".repeat(64) }, current)).toBe(
      "stale",
    );
    expect(getSuggestionStatus({ ...artifact, originalLines: ["changed", ""] }, current)).toBe(
      "stale",
    );
    const changed = structuredClone(current);
    changed.files[0]!.hunks[0]!.lines[3]!.content = "changed();";
    expect(getSuggestionStatus(artifact, changed)).toBe("stale");
    expect(getSuggestionStatus(artifact, null)).toBe("unavailable");
    expect(getSuggestionStatus({ ...artifact, bindingAvailable: false }, current)).toBe(
      "unavailable",
    );
  });
  it("isolates every host/project/workspace/branch/comparison dimension", () => {
    const key = buildStructuredReviewScopeKey(scope, "feature");
    for (const changed of [
      { serverId: "other" },
      { cwd: "/other" },
      { workspaceId: "other" },
      { mode: "uncommitted" as const },
      { baseRef: "other" },
    ]) {
      expect(buildStructuredReviewScopeKey({ ...scope, ...changed }, "feature")).not.toBe(key);
    }
    expect(buildStructuredReviewScopeKey(scope, "other")).not.toBe(key);
    expect(buildStructuredReviewScopeKey({ ...scope, workspaceId: "x:y" }, "feature")).not.toBe(
      buildStructuredReviewScopeKey({ ...scope, workspaceId: "x", cwd: "y" }, "feature"),
    );
  });
  it("does not infer identity from old peers, unavailable or denied snapshots", () => {
    expect(
      buildStructuredReviewSnapshot({ scope, files: snapshot().files, available: true }),
    ).toBeNull();
    expect(
      buildStructuredReviewSnapshot({
        scope,
        files: snapshot().files,
        context: { branch: "feature", revision: "a".repeat(64) },
        available: false,
      }),
    ).toBeNull();
    expect(currentReviewProgress(null, {}).total).toBe(0);
    expect(
      markReviewProgress({
        snapshot: null,
        filePath: "a.ts",
        records: {},
        reviewed: true,
        now: "2026-10-16T12:00:00Z",
      }),
    ).toBeNull();
  });
  it("marks only explicit current file reviews; suggestions and legacy marks do not imply completion", () => {
    const current = snapshot();
    const records = markReviewProgress({
      snapshot: current,
      filePath: "a.ts",
      records: {},
      reviewed: true,
      now: "2026-10-16T12:00:00Z",
    })!;
    expect(currentReviewProgress(current, records)).toMatchObject({ reviewed: 1, total: 1 });
    expect(currentReviewProgress({ ...current, revision: "c".repeat(64) }, records).reviewed).toBe(
      0,
    );
    expect(currentReviewProgress({ ...current, scopeKey: "other" }, records).reviewed).toBe(0);
    expect(currentReviewProgress(current, {}).reviewed).toBe(0);
    const cleared = markReviewProgress({
      snapshot: current,
      filePath: "a.ts",
      records,
      reviewed: false,
      now: "2026-10-16T12:01:00Z",
    })!;
    expect(currentReviewProgress(current, cleared).reviewed).toBe(0);
    expect(currentReviewProgress(current, records).reviewed).toBe(1);
  });
  it("exports complete replacement artifacts as ordinary comments without broken code fences", () => {
    const artifact = { ...suggestion(), replacement: "```\n  keep spacing\n" };
    const body = formatSuggestionBody(" note ", artifact);
    expect(body).toContain("````suggestion\n```\n  keep spacing\n\n````");
    expect(body).toContain(artifact.originalHash);
    expect(body).toContain(artifact.revision);
    expect(body.startsWith("note\n\n")).toBe(true);
  });
});
