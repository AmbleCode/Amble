import { describe, expect, test } from "vitest";
import type { FileGitStatusEntry, FileGitStatusSnapshot } from "@getpaseo/protocol/file-git-status";
import { fileGitStatusKind, normalizeFileGitPath, projectFileGitStatus } from "./project";

const entry = (
  path: string,
  indexStatus: FileGitStatusEntry["indexStatus"] = "M",
  workingStatus: FileGitStatusEntry["workingStatus"] = " ",
): FileGitStatusEntry => ({
  path,
  indexStatus,
  workingStatus,
  conflicted: false,
});
const snapshot = (
  files: FileGitStatusEntry[],
  extra: Partial<FileGitStatusSnapshot> = {},
): FileGitStatusSnapshot => ({
  cwd: "/repo",
  pathStyle: "posix",
  files,
  revision: "one",
  state: "ready",
  omitted: 0,
  generatedAt: "2026-10-16T00:00:00Z",
  ...extra,
});

describe("Files Git decoration projection", () => {
  test.each([
    ["M", " ", "modified"],
    ["A", "M", "added"],
    [" ", "D", "deleted"],
    ["?", "?", "untracked"],
    ["R", " ", "renamed"],
    ["C", " ", "added"],
    ["T", " ", "modified"],
    ["A", "D", "deleted"],
    ["U", "U", "conflicted"],
  ] as const)("classifies %s%s as %s", (x, y, kind) => {
    expect(fileGitStatusKind(entry("file.ts", x, y))).toBe(kind);
  });

  test("counts unique changed paths in each exact ancestor and prioritizes conflicts", () => {
    const files = [
      entry("src/a.ts"),
      entry("src/nested/b.ts", "U", "U"),
      entry("src/deleted.ts", " ", "D"),
      entry("src/a.ts"),
      entry("src-sibling/x.ts"),
    ];
    const projected = projectFileGitStatus(snapshot(files));
    expect(projected.files.size).toBe(4);
    expect(projected.directories.get("src")).toEqual({
      kind: "conflicted",
      count: 3,
      directory: true,
    });
    expect(projected.directories.get(".")?.count).toBe(4);
    expect(projected.directories.get("src-sibling")?.count).toBe(1);
    // Deleted paths stay metadata: projection does not create filesystem entries.
    expect(projected.files.get("src/deleted.ts")?.kind).toBe("deleted");
  });

  test("does not double count rename sources or collapse POSIX literal backslashes", () => {
    const projected = projectFileGitStatus(
      snapshot([
        { ...entry("src/new.ts", "R"), originalPath: "src/old.ts" },
        entry("literal\\file.ts"),
        entry("literal/file.ts"),
      ]),
    );
    expect(projected.directories.get("src")?.count).toBe(1);
    expect(projected.files.has("src/old.ts")).toBe(false);
    expect(projected.files.has("literal\\file.ts")).toBe(true);
    expect(projected.files.has("literal/file.ts")).toBe(true);
  });

  test("normalizes Windows separators without folding case or traversal", () => {
    expect(normalizeFileGitPath("src\\Name.ts", "windows")).toBe("src/Name.ts");
    expect(normalizeFileGitPath("src\\..\\secret.ts", "windows")).toBeNull();
    expect(normalizeFileGitPath("src\\Name.ts", "posix")).toBe("src\\Name.ts");
    expect(projectFileGitStatus(snapshot([entry("A.ts"), entry("a.ts")])).files.size).toBe(2);
  });

  test("limited results retain known changes, unavailable results never imply changes", () => {
    expect(
      projectFileGitStatus(snapshot([entry("a.ts")], { state: "limited", omitted: 12 })).files.size,
    ).toBe(1);
    for (const state of ["unavailable", "not-git"] as const) {
      expect(projectFileGitStatus(snapshot([entry("a.ts")], { state })).files.size).toBe(0);
    }
    expect(projectFileGitStatus(null).files.size).toBe(0);
  });
});
