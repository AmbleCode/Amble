import { describe, expect, it, vi } from "vitest";
import { discoverAiDocuments, isAiDocument, type DocumentClient } from "./discovery";

vi.mock(
  "@/features/navigation/migration-compatibility",
  async () => import("../../navigation/migration-compatibility/discovery"),
);

function fixture(paths: string[] = []) {
  const listDirectory = vi.fn<DocumentClient["listDirectory"]>().mockResolvedValue({
    path: ".",
    entries: [
      {
        name: "AGENTS.md",
        path: "/untrusted/AGENTS.md",
        kind: "file",
        size: 20,
        modifiedAt: "2026-10-17",
      },
    ],
  });
  const searchFiles = vi.fn<DocumentClient["searchFiles"]>().mockResolvedValue({
    results: paths.map((path) => ({ path })),
    scanned: 20,
    skipped: 0,
    truncated: false,
  });
  return { client: { listDirectory, searchFiles }, listDirectory, searchFiles };
}

describe("project AI document discovery", () => {
  it("merges known/ignored instructions with nested filename results, preserving case and project-relative paths", async () => {
    const { client, searchFiles, listDirectory } = fixture([
      "AGENTS.md",
      "claude.md",
      "packages/app/Agents.md",
      ".claude/skills/review/SKILL.md",
      ".cursor/rules/style.mdc",
      ".github/instructions/typescript.instructions.md",
      "GEMINI.md",
      "README.md",
      ".claude/settings.json",
      ".codex/auth.json",
      ".github/ISSUE_TEMPLATE/bug.md",
      "../../AGENTS.md",
      "/other/CLAUDE.md",
      "C:\\private\\AGENTS.md",
      "a/../AGENTS.md",
    ]);
    const result = await discoverAiDocuments(client, "/approved", () => true);
    expect(result).toMatchObject({ limited: false, unavailable: false });
    expect(result?.paths).toEqual(
      [
        "AGENTS.md",
        "claude.md",
        "GEMINI.md",
        "packages/app/Agents.md",
        ".claude/skills/review/SKILL.md",
        ".cursor/rules/style.mdc",
        ".github/instructions/typescript.instructions.md",
      ].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b)),
    );
    expect(listDirectory).toHaveBeenCalledWith("/approved", ".");
    expect(searchFiles).toHaveBeenCalledOnce();
    const request = searchFiles.mock.calls[0][0];
    expect(request).toMatchObject({
      cwd: "/approved",
      mode: "files",
      regex: true,
      matchCase: false,
      limit: 250,
    });
    expect(request.query.length).toBeLessThanOrEqual(200);
    const pattern = new RegExp(request.query, "i");
    for (const path of result!.paths) expect(pattern.test(path)).toBe(true);
    expect(client).not.toHaveProperty("readFile");
  });

  it("retains known files when an old/denied host cannot search, without exposing host errors", async () => {
    const { client, searchFiles } = fixture();
    searchFiles.mockRejectedValue(new Error("/private/credentials: denied"));
    expect(await discoverAiDocuments(client, "/approved", () => true)).toEqual({
      paths: ["AGENTS.md"],
      limited: false,
      unavailable: true,
    });
  });

  it("distinguishes denied discovery and incomplete search from an empty project", async () => {
    const { client, listDirectory, searchFiles } = fixture();
    listDirectory.mockRejectedValue(new Error("denied"));
    searchFiles.mockResolvedValue({ results: [], scanned: 4000, skipped: 1, truncated: true });
    expect(await discoverAiDocuments(client, "/approved", () => true)).toEqual({
      paths: [],
      limited: true,
      unavailable: true,
    });
  });

  it("does not start search after losing scope during inventory", async () => {
    const { client, listDirectory, searchFiles } = fixture();
    let current = true;
    listDirectory.mockImplementation(async () => {
      current = false;
      return { path: ".", entries: [] };
    });
    expect(await discoverAiDocuments(client, "/approved", () => current)).toBeNull();
    expect(searchFiles).not.toHaveBeenCalled();
  });

  it("drops a late filename response after scope or visibility changes", async () => {
    const { client, searchFiles } = fixture();
    let current = true;
    searchFiles.mockImplementation(async () => {
      current = false;
      return { results: [{ path: "CLAUDE.md" }], scanned: 1, skipped: 0, truncated: false };
    });
    expect(await discoverAiDocuments(client, "/approved", () => current)).toBeNull();
  });

  it.each([
    "../../AGENTS.md",
    "a//AGENTS.md",
    "a/./CLAUDE.md",
    "a/../GEMINI.md",
    "a/AGENTS.md\u0000",
    "/AGENTS.md",
    "C:/AGENTS.md",
    ".env",
    ".claude/settings.json",
  ])("rejects unsafe or unrelated path %s", (path) => {
    expect(isAiDocument(path)).toBe(false);
  });
});
