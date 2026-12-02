import { describe, expect, test, vi } from "vitest";
import { ambleUpdateUnavailableReason } from "./amble-update-policy.js";

const platformFlag = {
  darwin: "ambleMacUpdates",
  win32: "ambleWindowsUpdates",
  linux: "ambleLinuxUpdates",
} as const;

describe("Amble per-platform update opt-in", () => {
  test("Store edition cannot enable an inherited direct update feed", () => {
    expect(
      ambleUpdateUnavailableReason({
        platform: "darwin",
        isPackaged: true,
        readMetadata: () => ({ ambleEdition: "mac-app-store-host", ambleMacUpdates: true }),
      }),
    ).toBe("Update Amble through the Mac App Store.");
  });
  test.each(Object.entries(platformFlag))(
    "enables the packaged %s release-configuration build",
    (platform, flag) => {
      expect(
        ambleUpdateUnavailableReason({
          platform: platform as keyof typeof platformFlag,
          isPackaged: true,
          readMetadata: () => ({ [flag]: true }),
        }),
      ).toBeUndefined();
    },
  );

  test.each(Object.entries(platformFlag))(
    "ordinary or malformed build metadata stays unavailable on %s",
    (platform, flag) => {
      for (const metadata of [null, {}, { [flag]: false }, { [flag]: "true" }]) {
        expect(
          ambleUpdateUnavailableReason({
            platform: platform as keyof typeof platformFlag,
            isPackaged: true,
            readMetadata: () => metadata,
          }),
        ).toContain("not configured");
      }
    },
  );

  test.each(Object.entries(platformFlag))(
    "a %s build ignores the other platforms' flags",
    (platform, flag) => {
      const others = Object.values(platformFlag).filter((value) => value !== flag);
      expect(
        ambleUpdateUnavailableReason({
          platform: platform as keyof typeof platformFlag,
          isPackaged: true,
          readMetadata: () => Object.fromEntries(others.map((name) => [name, true])),
        }),
      ).toContain("not configured");
    },
  );

  test.each(["win32", "linux", "darwin"] as const)(
    "unpackaged builds never read opt-in metadata: %s",
    (platform) => {
      const readMetadata = vi.fn(() => ({ [platformFlag[platform]]: true }));
      expect(
        ambleUpdateUnavailableReason({
          platform,
          isPackaged: false,
          readMetadata,
        }),
      ).toContain("not configured");
      expect(readMetadata).not.toHaveBeenCalled();
    },
  );

  test("unknown platforms stay unavailable", () => {
    const readMetadata = vi.fn(() => ({ ambleMacUpdates: true }));
    expect(
      ambleUpdateUnavailableReason({
        platform: "freebsd" as NodeJS.Platform,
        isPackaged: true,
        readMetadata,
      }),
    ).toContain("not configured");
    expect(readMetadata).not.toHaveBeenCalled();
  });

  test("unreadable metadata fails closed without exposing its error", () => {
    expect(
      ambleUpdateUnavailableReason({
        platform: "win32",
        isPackaged: true,
        readMetadata: () => {
          throw new Error("private file path");
        },
      }),
    ).toBe("Amble updates are unavailable: the Amble release channel is not configured.");
  });
});
