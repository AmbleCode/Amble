import { expect, test } from "vitest";
import { createWorkspaceFileAttachment } from "@/attachments/workspace-file";
import { resolveWorkspaceFileSplitDrop } from "./file-split-drop";

function payload(path: string, extra = {}) {
  return JSON.stringify({
    version: 1,
    serverId: "host",
    workspaceId: "work",
    attachment: createWorkspaceFileAttachment({ path }),
    ...extra,
  });
}

test.each([
  "report.pdf",
  "images/plot.png",
  "src/main.py",
  "data.csv",
  "README.md",
  "video.mp4",
  "archive.zip",
])("opens %s through the existing file viewer without an extension allowlist", (path) => {
  expect(resolveWorkspaceFileSplitDrop(payload(path), "host", "work")).toEqual({ path });
});

test("preserves source selection and normalizes Windows separators", () => {
  const attachment = createWorkspaceFileAttachment({
    path: "src\\main.py",
    selection: { kind: "line_range", startLine: 3, endLine: 7 },
  });
  expect(resolveWorkspaceFileSplitDrop(payload("unused", { attachment }), "host", "work")).toEqual({
    path: "src/main.py",
    lineStart: 3,
    lineEnd: 7,
  });
});

test.each([
  "../outside.py",
  "src/../../secret",
  "src\\..\\secret",
  "/etc/passwd",
  "C:\\secret.txt",
  "C:secret.txt",
  "\\\\server\\share",
  "https://example.com/file",
  "bad\0path",
])("rejects out-of-workspace path %s", (path) => {
  expect(resolveWorkspaceFileSplitDrop(payload(path), "host", "work")).toBeNull();
});

test("rejects malformed, oversized and foreign payloads", () => {
  for (const raw of [
    "{",
    "null",
    "x".repeat(65537),
    payload("a.py", { serverId: "other" }),
    payload("a.py", { workspaceId: "other" }),
    payload("a.py", { version: 2 }),
  ]) {
    expect(resolveWorkspaceFileSplitDrop(raw, "host", "work")).toBeNull();
  }
});

test("does not turn a captured cross-workspace attachment into a filesystem read", () => {
  const attachment = {
    ...createWorkspaceFileAttachment({ path: "a.py" }),
    capture: {
      serverId: "other",
      workspaceId: "other",
      cwd: "/other",
      content: "captured",
      capturedAt: 1,
    },
  };
  expect(
    resolveWorkspaceFileSplitDrop(payload("unused", { attachment }), "host", "work"),
  ).toBeNull();
});
