// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { resolveFilePreviewReadTarget } from "./preview-target";

describe("resolveFilePreviewReadTarget", () => {
  it("uses the workspace cwd for relative paths", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "packages/app/src/message.tsx",
        workspaceRoot: "/Users/test/project",
      }),
    ).toEqual({
      cwd: "/Users/test/project",
      path: "packages/app/src/message.tsx",
    });
  });

  it("sends absolute paths inside the workspace as workspace-relative paths", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "/Users/test/project/packages/app/src/message.tsx",
        workspaceRoot: "/Users/test/project",
      }),
    ).toEqual({
      cwd: "/Users/test/project",
      path: "packages/app/src/message.tsx",
    });
  });

  it("normalizes trailing separators and Windows drive case for inside-workspace paths", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "C:/Repo/src/app.ts",
        workspaceRoot: "C:/Repo/",
      }),
    ).toEqual({
      cwd: "C:/Repo/",
      path: "src/app.ts",
    });

    expect(
      resolveFilePreviewReadTarget({
        path: "c:/repo/src/app.ts",
        workspaceRoot: "C:/repo",
      }),
    ).toEqual({
      cwd: "C:/repo",
      path: "src/app.ts",
    });
  });

  it("reads a slash-prefixed Windows drive path inside the selected workspace", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "/C:/Users/test/project/docs/report.md",
        workspaceRoot: "C:/Users/test/project",
      }),
    ).toEqual({
      cwd: "C:/Users/test/project",
      path: "docs/report.md",
    });
  });

  it("reads a slash-prefixed Windows path outside the workspace from its drive root", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "/C:/Users/test/other/report.md",
        workspaceRoot: "C:/Users/test/project",
      }),
    ).toEqual({
      cwd: "C:/",
      path: "C:/Users/test/other/report.md",
    });
  });

  it.each([
    "/C:/Users/user/Downloads/Amble-v0.1.7-test-3a9edf3f/Amble-Foundation-Setup-0.1.7-x64.exe",
    "/C:/Users/user/Documents/GitHub/AmbleEngineering/evidence/local-windows-v017-20261007/FINAL.md",
  ])("resolves the external delivery link %s on a Windows host", (file) => {
    expect(
      resolveFilePreviewReadTarget({
        path: file,
        workspaceRoot: "C:/Users/user/Documents/GitHub/AmbleCode",
      }),
    ).toEqual({ cwd: "C:/", path: file.slice(1) });
  });

  it("uses the linked drive when a slash-prefixed Windows file is on another drive", () => {
    expect(
      resolveFilePreviewReadTarget({ path: "/D:/Downloads/report.md", workspaceRoot: "C:/Repo" }),
    ).toEqual({ cwd: "D:/", path: "D:/Downloads/report.md" });
  });

  it("preserves slash-prefixed drive-like POSIX names for a POSIX host", () => {
    expect(
      resolveFilePreviewReadTarget({ path: "/C:/reports/file.md", workspaceRoot: "/repo" }),
    ).toEqual({ cwd: "/", path: "/C:/reports/file.md" });
  });

  it("uses the filesystem root for absolute paths outside the workspace", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "/tmp/paseo-preview.txt",
        workspaceRoot: "/Users/test/project",
      }),
    ).toEqual({
      cwd: "/",
      path: "/tmp/paseo-preview.txt",
    });
  });

  it("uses the home root for tilde paths", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "~/.paseo/plans/file-preview.md",
        workspaceRoot: "/Users/test/project",
      }),
    ).toEqual({
      cwd: "~",
      path: "~/.paseo/plans/file-preview.md",
    });
  });

  it("uses the drive root for Windows absolute paths outside the workspace", () => {
    expect(
      resolveFilePreviewReadTarget({
        path: "C:/Users/test/Desktop/file.txt",
        workspaceRoot: "D:/repo",
      }),
    ).toEqual({
      cwd: "C:/",
      path: "C:/Users/test/Desktop/file.txt",
    });
  });

  it("rejects relative paths without an absolute workspace root", () => {
    expect(resolveFilePreviewReadTarget({ path: "src/app.ts" })).toBeNull();
    expect(
      resolveFilePreviewReadTarget({
        path: "src/app.ts",
        workspaceRoot: "relative/root",
      }),
    ).toBeNull();
  });
});
