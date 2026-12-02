import { afterEach, describe, expect, test, vi } from "vitest";
import { join, resolve } from "node:path";

const fixtures = vi.hoisted(() => ({
  access: vi.fn(async () => undefined),
  readdir: vi.fn(async () => [] as unknown[]),
  readShortcutLink: vi.fn(),
  extractEmbedded: vi.fn(async (): Promise<string | null> => null),
  getFileIcon: vi.fn(async () => ({
    isEmpty: () => false,
    resize: () => ({ toPNG: () => Buffer.from("png") }),
  })),
}));

vi.mock("node:fs/promises", () => ({ access: fixtures.access, readdir: fixtures.readdir }));
vi.mock("electron", () => ({
  app: { getFileIcon: fixtures.getFileIcon },
  shell: { readShortcutLink: fixtures.readShortcutLink },
}));
vi.mock("./windows-app-icon.js", () => ({
  extractWindowsExecutableIcon: fixtures.extractEmbedded,
}));

import { resolveConfiguredAppIcon } from "./app-icons.js";

afterEach(() => {
  fixtures.access.mockClear();
  fixtures.getFileIcon.mockClear();
  fixtures.readdir.mockReset();
  fixtures.readShortcutLink.mockReset();
  fixtures.extractEmbedded.mockReset();
  fixtures.extractEmbedded.mockResolvedValue(null);
  vi.unstubAllEnvs();
});

describe("configured app icons", () => {
  test.skipIf(process.platform !== "win32")(
    "prefers an executable's embedded logo to a generic shell icon",
    async () => {
      fixtures.extractEmbedded.mockResolvedValue("data:image/png;base64,aWNvbg==");
      const targetRef = resolve("Unity.exe");
      expect(
        await resolveConfiguredAppIcon({ id: "unity", kind: "unity-project", targetRef }),
      ).toBe("data:image/png;base64,aWNvbg==");
      expect(fixtures.extractEmbedded).toHaveBeenCalledWith(targetRef);
      expect(fixtures.getFileIcon).not.toHaveBeenCalled();
    },
  );
  test("extracts a bounded PNG from an installed executable", async () => {
    const targetRef = resolve("Unity.exe");
    expect(await resolveConfiguredAppIcon({ id: "unity", kind: "file", targetRef })).toBe(
      "data:image/png;base64,cG5n",
    );
    expect(fixtures.getFileIcon).toHaveBeenCalledWith(targetRef, { size: "large" });
  });

  test("does not use relative paths for a saved file", async () => {
    expect(
      await resolveConfiguredAppIcon({ id: "file", kind: "file", targetRef: "other.exe" }),
    ).toBeNull();
    expect(fixtures.getFileIcon).not.toHaveBeenCalled();
  });

  test.skipIf(process.platform !== "win32")(
    "reads a GUI command's installed shortcut icon without launching it",
    async () => {
      vi.stubEnv("PATH", "");
      vi.stubEnv("APPDATA", resolve("user-menu"));
      vi.stubEnv("ProgramData", "");
      const entry = (name: string, directory = false) => ({
        name,
        isSymbolicLink: () => false,
        isDirectory: () => directory,
        isFile: () => !directory,
      });
      fixtures.readdir
        .mockResolvedValueOnce([entry("GitHub, Inc", true)])
        .mockResolvedValueOnce([entry("GitHub Desktop.lnk")]);
      const executable = resolve("GitHubDesktop.exe");
      fixtures.readShortcutLink.mockReturnValue({
        target: resolve("Update.exe"),
        icon: executable,
      });
      expect(
        await resolveConfiguredAppIcon({
          id: "github",
          kind: "command",
          targetRef: "github-desktop",
        }),
      ).toBe("data:image/png;base64,cG5n");
      expect(fixtures.readShortcutLink).toHaveBeenCalledWith(
        join(
          resolve("user-menu"),
          "Microsoft",
          "Windows",
          "Start Menu",
          "Programs",
          "GitHub, Inc",
          "GitHub Desktop.lnk",
        ),
      );
      expect(fixtures.getFileIcon).toHaveBeenCalledWith(executable, { size: "large" });
    },
  );

  test.skipIf(process.platform !== "win32")(
    "does not guess between duplicate command shortcuts",
    async () => {
      vi.stubEnv("PATH", "");
      vi.stubEnv("APPDATA", resolve("user-menu"));
      vi.stubEnv("ProgramData", "");
      fixtures.readdir.mockResolvedValueOnce(
        ["GitHub Desktop.lnk", "github-desktop.lnk"].map((name) => ({
          name,
          isSymbolicLink: () => false,
          isDirectory: () => false,
          isFile: () => true,
        })),
      );
      expect(
        await resolveConfiguredAppIcon({
          id: "github",
          kind: "command",
          targetRef: "github-desktop",
        }),
      ).toBeNull();
      expect(fixtures.readShortcutLink).not.toHaveBeenCalled();
    },
  );
});
