import { describe, expect, it, vi } from "vitest";
import {
  COMPATIBILITY_SCAN_LIMITS,
  discoverProjectConfiguration,
  type MigrationCompatibilityClient,
} from "./discovery";

type Directory = Awaited<ReturnType<MigrationCompatibilityClient["listDirectory"]>>;
function entry(
  name: string,
  kind: "file" | "directory" = "file",
  path = `/host/${name}`,
): Directory["entries"][number] {
  return { name, kind, path, size: 0, modifiedAt: "2026-10-01T00:00:00Z" };
}
function fixture(tree: Record<string, Directory["entries"]>) {
  const listDirectory = vi.fn(async (_cwd: string, path: string) => {
    const entries = tree[path];
    if (!entries) throw new Error("Denied: /private/account/credentials.json");
    return { path, entries };
  });
  return { client: { listDirectory }, listDirectory };
}

describe("project configuration discovery", () => {
  it("lists only bounded project metadata through the existing gateway and never reads configuration contents", async () => {
    const { client, listDirectory } = fixture({
      ".": [
        entry("AGENTS.md"),
        entry("CLAUDE.md"),
        entry(".mcp.json"),
        entry("opencode.jsonc"),
        entry(".claude", "directory"),
        entry(".agents", "directory"),
        entry(".codex", "directory"),
        entry("node_modules", "directory"),
        entry(".env"),
      ],
      ".claude": [
        entry("CLAUDE.md"),
        entry("settings.local.json"),
        entry("rules", "directory"),
        entry("skills", "directory"),
        entry("commands", "directory"),
      ],
      ".agents": [entry("skills", "directory")],
      ".codex": [entry("config.toml"), entry("auth.json")],
      ".claude/rules": [entry("style.md"), entry("frontend", "directory")],
      ".claude/rules/frontend": [entry("react.md")],
      ".claude/skills": [entry("design", "directory")],
      ".claude/skills/design": [entry("SKILL.md"), entry("run.sh"), entry("image.png")],
      ".claude/commands": [entry("review.md")],
      ".agents/skills": [entry("SKILL.md")],
    });
    const report = await discoverProjectConfiguration(client, "/approved/project");
    expect(report?.issues).toEqual([]);
    expect(report?.limited).toBe(false);
    expect(report?.files).toContainEqual({
      path: ".claude/rules/frontend/react.md",
      kind: "rules",
      origin: "claude",
    });
    expect(report?.files).toContainEqual({
      path: ".agents/skills/SKILL.md",
      kind: "skills",
      origin: "shared",
    });
    expect(report?.files).toContainEqual({
      path: ".codex/config.toml",
      kind: "configuration",
      origin: "codex",
    });
    expect(report?.files.map((file) => file.path)).not.toContain(".codex/auth.json");
    expect(
      listDirectory.mock.calls.every(
        ([cwd, path]) => cwd === "/approved/project" && !path.includes(".."),
      ),
    ).toBe(true);
    expect(listDirectory.mock.calls.map(([, path]) => path)).not.toContain("node_modules");
    expect(client).not.toHaveProperty("readFile");
  });

  it("ignores absolute response paths and malicious names instead of widening project scope", async () => {
    const { client, listDirectory } = fixture({
      ".": [
        entry("AGENTS.md", "file", "/other-project/AGENTS.md"),
        entry("../../.claude", "directory"),
        entry(".claude/../private", "directory"),
        entry("C:\\private", "directory"),
        entry(".claude\u0000", "directory"),
        entry(".", "directory"),
        entry("..", "directory"),
      ],
    });
    const report = await discoverProjectConfiguration(client, "/approved/project");
    expect(report?.files).toEqual([{ path: "AGENTS.md", kind: "instructions", origin: "shared" }]);
    expect(listDirectory).toHaveBeenCalledExactlyOnceWith("/approved/project", ".");
  });

  it("retains found root files while denied directories remain not checked with a redacted diagnostic", async () => {
    const { client, listDirectory } = fixture({
      ".": [entry("AGENTS.md"), entry(".claude", "directory")],
    });
    const report = await discoverProjectConfiguration(client, "/approved/project");
    expect(report?.files).toHaveLength(1);
    expect(report?.issues).toEqual([
      { path: ".claude", code: "COMPATIBILITY_DIRECTORY_UNAVAILABLE" },
    ]);
    expect(JSON.stringify(report)).not.toContain("credentials");
    expect(listDirectory.mock.calls.map(([, path]) => path)).toEqual([".", ".claude"]);
  });

  it("does not turn a denied root into a successful empty discovery", async () => {
    const { client } = fixture({});
    const report = await discoverProjectConfiguration(client, "/approved/project");
    expect(report?.checkedDirectories).toEqual([]);
    expect(report?.issues).toEqual([{ path: ".", code: "COMPATIBILITY_DIRECTORY_UNAVAILABLE" }]);
  });

  it("caps directory requests, entries and returned files and discloses incomplete discovery", async () => {
    const entries = [
      ...Array.from({ length: 120 }, (_, index) => entry(`rule-${index}.md`)),
      ...Array.from({ length: 280 }, (_, index) => entry(`folder-${index}`, "directory")),
      entry("not-inspected.md"),
    ];
    const listDirectory = vi.fn(async (_cwd: string, path: string) => {
      if (path === ".") return { path, entries: [entry(".claude", "directory")] };
      if (path === ".claude") return { path, entries: [entry("rules", "directory")] };
      return {
        path,
        entries,
      };
    });
    const report = await discoverProjectConfiguration({ listDirectory }, "/approved/project");
    expect(listDirectory).toHaveBeenCalledTimes(COMPATIBILITY_SCAN_LIMITS.directories);
    expect(report?.files).toHaveLength(COMPATIBILITY_SCAN_LIMITS.files);
    expect(report?.limited).toBe(true);
    expect(report?.files.some((file) => file.path.endsWith("not-inspected.md"))).toBe(false);
  });

  it("bounds recursive rules and skills inspection depth", async () => {
    const { client, listDirectory } = fixture({
      ".": [entry(".claude", "directory")],
      ".claude": [entry("rules", "directory")],
      ".claude/rules": [entry("a", "directory")],
      ".claude/rules/a": [entry("b", "directory")],
      ".claude/rules/a/b": [entry("c", "directory")],
      ".claude/rules/a/b/c": [entry("d", "directory"), entry("found.md")],
    });
    const report = await discoverProjectConfiguration(client, "/approved/project");
    expect(report?.limited).toBe(true);
    expect(report?.files.map((file) => file.path)).toEqual([".claude/rules/a/b/c/found.md"]);
    expect(listDirectory.mock.calls.map(([, path]) => path)).not.toContain(".claude/rules/a/b/c/d");
  });

  it("stops issuing follow-up requests when an in-flight scan loses its scope", async () => {
    let current = true;
    let finish!: (value: Directory) => void;
    const listDirectory = vi.fn(
      () =>
        new Promise<Directory>((resolve) => {
          finish = resolve;
        }),
    );
    const pending = discoverProjectConfiguration(
      { listDirectory },
      "/approved/project",
      () => current,
    );
    current = false;
    finish({ path: ".", entries: [entry(".claude", "directory")] });
    expect(await pending).toBeNull();
    expect(listDirectory).toHaveBeenCalledOnce();
  });
});
