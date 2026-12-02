import { describe, expect, it } from "vitest";
import { classifyChatFileDestination } from "./dispatch";

const CWD = "/Users/test/project";

describe("classifyChatFileDestination", () => {
  it("resolves a workspace-relative file to a workspace location and keeps line references", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "src/app.ts:12-20", path: "src/app.ts", lineStart: 12, lineEnd: 20 },
        cwd: CWD,
      }),
    ).toEqual({
      kind: "workspaceFile",
      location: { path: "src/app.ts", lineStart: 12, lineEnd: 20 },
    });
  });

  it("converts an absolute path under the workspace cwd to a workspace-relative location", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: `${CWD}/src/app.ts`, path: `${CWD}/src/app.ts` },
        cwd: CWD,
      }),
    ).toEqual({ kind: "workspaceFile", location: { path: "src/app.ts" } });
  });

  it("routes image paths to the image media destination", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "output/screenshot.png", path: "output/screenshot.png" },
        cwd: CWD,
      }),
    ).toEqual({ kind: "media", media: "image", path: "output/screenshot.png" });
  });

  it("routes video paths to the video media destination", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "output/demo.MP4", path: "output/demo.MP4" },
        cwd: CWD,
      }),
    ).toEqual({ kind: "media", media: "video", path: "output/demo.MP4" });
  });

  it("routes audio recordings to the audio media destination", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "output/voice.MP3", path: "output/voice.MP3" },
        cwd: CWD,
      }),
    ).toEqual({ kind: "media", media: "audio", path: "output/voice.MP3" });
  });

  it("keeps a foreign absolute host path as an absolute file location", () => {
    expect(
      classifyChatFileDestination({
        target: {
          raw: "C:/work/test-20260913b/ANDROID-STATUS.md",
          path: "C:/work/test-20260913b/ANDROID-STATUS.md",
        },
        cwd: CWD,
      }),
    ).toEqual({
      kind: "workspaceFile",
      location: { path: "C:/work/test-20260913b/ANDROID-STATUS.md" },
    });
  });

  it("routes a foreign absolute image to the image media destination", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "C:/work/test/shot.png", path: "C:/work/test/shot.png" },
        cwd: CWD,
      }),
    ).toEqual({ kind: "media", media: "image", path: "C:/work/test/shot.png" });
  });

  it("keeps a home-relative host path as an absolute file location", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "~/.paseo/plans/file-preview.md", path: "~/.paseo/plans/file-preview.md" },
        cwd: CWD,
      }),
    ).toEqual({
      kind: "workspaceFile",
      location: { path: "~/.paseo/plans/file-preview.md" },
    });
  });

  it("keeps the Windows path inside its own drive workspace when the cwd matches", () => {
    expect(
      classifyChatFileDestination({
        target: {
          raw: "C:/work/test-20260913b/ANDROID-STATUS.md",
          path: "C:/work/test-20260913b/ANDROID-STATUS.md",
        },
        cwd: "C:/work/test-20260913b",
      }),
    ).toEqual({ kind: "workspaceFile", location: { path: "ANDROID-STATUS.md" } });
  });

  it("reports a directory target without a file component", () => {
    expect(
      classifyChatFileDestination({
        target: { raw: "src/components/", path: "src/components/" },
        cwd: CWD,
      }),
    ).toEqual({ kind: "directory", directory: "src/components" });
  });

  it("ignores an empty target", () => {
    expect(classifyChatFileDestination({ target: { raw: "", path: "" }, cwd: CWD })).toBeNull();
  });
});
