import path from "node:path";
import os from "node:os";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  appVersionArgument,
  configureDesktopStorage,
  prepareDesktopProfile,
  resolveDesktopProductIdentity,
} from "./product-identity.js";

describe("Amble desktop identity", () => {
  test("passes the installed version to the renderer as a launch argument", () => {
    expect(appVersionArgument("0.1.4")).toBe("--amble-app-version=0.1.4");
  });
  test("an explicit profile does not require access to the OS account profile", () => {
    expect(
      resolveDesktopProductIdentity({
        appDataPath: () => {
          throw new Error("OS account profile unavailable");
        },
        userDataOverride: "/isolated-profile",
      }).userDataPath,
    ).toBe("/isolated-profile");
  });
  test("shows Amble while the installed product name stays unchanged", () => {
    const identity = resolveDesktopProductIdentity({ appDataPath: "/profiles" });
    expect(identity.displayName).toBe("Amble");
    expect(identity.appName).toBe("Lyre Studio");
  });
  test("resolves the OS profile lazily when no override is supplied", () => {
    expect(
      resolveDesktopProductIdentity({
        appDataPath: () => "/profiles",
      }).userDataPath,
    ).toBe(path.join("/profiles", "Amble Desktop"));
  });
  test("keeps cookies, cache and logs under the selected profile before host configuration", () => {
    const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "amble-storage-test-"));
    try {
      const selectedProfile = path.join(temporaryRoot, "selected");
      const calls: [string, string][] = [];
      configureDesktopStorage(
        {
          setPath(name, value) {
            expect(statSync(value).isDirectory()).toBe(true);
            calls.push([name, value]);
          },
          setAppLogsPath(value) {
            expect(statSync(value).isDirectory()).toBe(true);
            calls.push(["logs", value]);
          },
        },
        selectedProfile,
      );
      expect(calls).toEqual([
        ["userData", selectedProfile],
        ["sessionData", selectedProfile],
        ["logs", path.join(selectedProfile, "logs")],
      ]);
    } finally {
      rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
  test("creates a missing profile and preserves existing profile contents", () => {
    const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "amble-profile-test-"));
    try {
      const profilePath = path.join(temporaryRoot, "profiles", "Lyre Foundation");
      expect(prepareDesktopProfile(profilePath)).toBe(profilePath);
      expect(statSync(profilePath).isDirectory()).toBe(true);
      const sentinelPath = path.join(profilePath, "existing-settings.json");
      writeFileSync(sentinelPath, "preserved", "utf8");
      expect(prepareDesktopProfile(profilePath)).toBe(profilePath);
      expect(readFileSync(sentinelPath, "utf8")).toBe("preserved");
    } finally {
      rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
  test("names the profile folder to move and does not reuse another product's", () => {
    const identity = resolveDesktopProductIdentity({ appDataPath: "/profiles" });
    expect(identity.appName).toBe("Lyre Studio");
    expect(identity.userDataPath).toBe(path.join("/profiles", "Amble Desktop"));
    expect(identity.previousUserDataPath).toBe(path.join("/profiles", "Lyre Foundation"));
    expect(identity.userDataPath).not.toBe(path.join("/profiles", "Paseo"));
    expect(identity.userDataPath).not.toBe(path.join("/profiles", "Lyre"));
  });
  test("separates worktree profiles while retaining the foundation identity", () => {
    const identity = resolveDesktopProductIdentity({
      appDataPath: "/profiles",
      worktreeName: "feature-a",
    });
    expect(identity.userDataPath).toBe(path.join("/profiles", "Amble Desktop-feature-a"));
    expect(identity.previousUserDataPath).toBe(path.join("/profiles", "Lyre Foundation-feature-a"));
  });
  test("explicit profile selection takes precedence over worktree selection", () => {
    const identity = resolveDesktopProductIdentity({
      appDataPath: "/profiles",
      worktreeName: "feature-a",
      userDataOverride: " /test-profile ",
    });
    expect(identity.userDataPath).toBe("/test-profile");
  });
  test("test app-name isolation remains supported", () => {
    const identity = resolveDesktopProductIdentity({
      appDataPath: "/profiles",
      appNameOverride: " Test App ",
    });
    expect(identity.appName).toBe("Test App");
    expect(identity.userDataPath).toBe(path.join("/profiles", "Test App"));
  });
});
