import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createFilesCommand } from "./index.js";
import { mapSuggestionEntries } from "./find.js";
import { mapSearchMatches } from "./grep.js";
import { parseMaxBytes } from "./read.js";
import {
  assertFilesSearchSupported,
  defaultFilesCwd,
  parseFilesLimit,
  selectWorkspaceDirectory,
} from "./shared.js";

function catchError(run: () => unknown): unknown {
  try {
    run();
    return null;
  } catch (error) {
    return error;
  }
}

describe("files limit", () => {
  it("defaults and accepts the inclusive daemon bound", () => {
    expect(parseFilesLimit(undefined)).toBe(50);
    expect(parseFilesLimit("1")).toBe(1);
    expect(parseFilesLimit(100)).toBe(100);
  });

  it("rejects a zero, oversized, fractional or non-numeric limit", () => {
    for (const value of ["0", "101", "1.5", "many"]) {
      expect(catchError(() => parseFilesLimit(value))).toMatchObject({ code: "INVALID_OPTIONS" });
    }
  });
});

describe("files cwd resolution", () => {
  it("resolves the explicit or fallback directory to an absolute path", () => {
    expect(defaultFilesCwd("sub", "/base")).toBe(resolve("sub"));
    expect(defaultFilesCwd(undefined, "/base/.")).toBe(resolve("/base/."));
  });

  it("selects a workspace directory by id and rejects an unknown id", () => {
    const workspaces = [{ id: "ws-1", workspaceDirectory: "/repo/one" }];
    expect(selectWorkspaceDirectory(workspaces, "ws-1")).toBe("/repo/one");
    expect(catchError(() => selectWorkspaceDirectory(workspaces, "ws-2"))).toMatchObject({
      code: "WORKSPACE_NOT_FOUND",
    });
  });
});

describe("files result mapping", () => {
  it("keeps each suggested path and its kind", () => {
    expect(
      mapSuggestionEntries([
        { path: "src/index.ts", kind: "file" },
        { path: "src", kind: "directory" },
      ]),
    ).toEqual([
      { path: "src/index.ts", kind: "file" },
      { path: "src", kind: "directory" },
    ]);
  });

  it("normalizes optional match fields to null and an empty preview", () => {
    expect(
      mapSearchMatches([{ path: "a.ts" }, { path: "b.ts", line: 4, column: 2, preview: "x" }]),
    ).toEqual([
      { path: "a.ts", line: null, column: null, preview: "" },
      { path: "b.ts", line: 4, column: 2, preview: "x" },
    ]);
  });
});

describe("files read bound", () => {
  it("omits the bound when unset and accepts a positive integer", () => {
    expect(parseMaxBytes(undefined)).toBeUndefined();
    expect(parseMaxBytes("2048")).toBe(2048);
  });

  it("rejects a non-positive or oversized bound", () => {
    expect(catchError(() => parseMaxBytes("0"))).toMatchObject({ code: "INVALID_OPTIONS" });
    expect(catchError(() => parseMaxBytes(String(64 * 1024 * 1024 + 1)))).toMatchObject({
      code: "INVALID_OPTIONS",
    });
  });
});

describe("files search capability gate", () => {
  it("runs only when the host advertises content search", () => {
    expect(catchError(() => assertFilesSearchSupported({ filesSearch: true }))).toBeNull();
  });

  it("asks for a host update on an older or undescribed host", () => {
    for (const features of [undefined, {}, { filesSearch: false }]) {
      expect(catchError(() => assertFilesSearchSupported(features))).toMatchObject({
        code: "DAEMON_UPDATE_REQUIRED",
      });
    }
  });
});

describe("files command surface", () => {
  it("offers find, grep and read with workspace and directory selectors", () => {
    const files = createFilesCommand();
    expect(files.commands.map((command) => command.name())).toEqual(["find", "grep", "read"]);
    for (const command of files.commands) {
      const help = command.helpInformation();
      expect(help).toContain("--cwd <path>");
      expect(help).toContain("--workspace <workspace-id>");
      expect(help).toContain("--host <host>");
    }
    expect(
      files.commands.find((command) => command.name() === "grep")?.helpInformation(),
    ).toContain("--regex");
  });
});
