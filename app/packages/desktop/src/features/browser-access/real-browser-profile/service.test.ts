import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { BrowserEnvironment } from "./browsers.js";
import { RealProfileService } from "./service.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function setup(progId: string) {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-svc-"));
  roots.push(root);
  const local = path.join(root, "Local");
  const profile = path.join(local, "Google", "Chrome", "User Data", "Default");
  mkdirSync(profile, { recursive: true });
  writeFileSync(path.join(profile, "Preferences"), "{}");
  const exe = path.join(root, "chrome.exe");
  writeFileSync(exe, "");
  const env: BrowserEnvironment = {
    platform: "win32",
    env: { LOCALAPPDATA: local, PROGRAMFILES: root },
    homedir: root,
    isDirectory: (p) => existsSync(p),
    isFile: (p) => p === exe || existsSync(p),
    which: () => null,
    runStdout: async () => `    ProgId    REG_SZ    ${progId}\n`,
  };
  // chromiumExecutable looks under Program Files\Google\Chrome\Application.
  mkdirSync(path.join(root, "Google", "Chrome", "Application"), { recursive: true });
  writeFileSync(path.join(root, "Google", "Chrome", "Application", "chrome.exe"), "");
  return { root, env };
}

describe("RealProfileService", () => {
  it("is refused and clears copies while the setting is off", async () => {
    const { root, env } = setup("ChromeHTML");
    const snapshotRoot = path.join(root, "snap");
    mkdirSync(snapshotRoot);
    const service = new RealProfileService({
      isEnabled: () => false,
      env,
      snapshotRoot,
      backup: async () => {},
      launch: async () => {
        throw new Error("must not launch");
      },
    });
    expect(await service.ensure()).toMatchObject({ ok: false, code: "REAL_PROFILE_DISABLED" });
    expect(existsSync(snapshotRoot)).toBe(false);
  });

  it("fails clearly for a non-Chromium or pre-release default", async () => {
    for (const [progId, code] of [
      ["FirefoxURL", "REAL_PROFILE_UNSUPPORTED_BROWSER"],
      ["ChromeBHTML", "REAL_PROFILE_CHANNEL_UNSUPPORTED"],
    ] as const) {
      const { root, env } = setup(progId);
      const service = new RealProfileService({
        isEnabled: () => true,
        env,
        snapshotRoot: path.join(root, "snap"),
        backup: async () => {},
        launch: async () => {
          throw new Error("must not launch");
        },
      });
      expect(await service.ensure()).toMatchObject({ ok: false, code });
    }
  });

  it("launches once on the snapshot and revoke stops it and deletes the copy", async () => {
    const { root, env } = setup("ChromeHTML");
    const snapshotRoot = path.join(root, "snap");
    let launches = 0;
    let stopped = 0;
    const service = new RealProfileService({
      isEnabled: () => true,
      env,
      snapshotRoot,
      backup: async () => {},
      launch: async ({ userDataDir }) => {
        launches += 1;
        expect(userDataDir).toBe(path.join(snapshotRoot, "chrome"));
        return {
          httpUrl: "http://127.0.0.1:9222",
          port: 9222,
          stop: async () => void (stopped += 1),
        };
      },
    });
    const [a, b] = await Promise.all([service.ensure(), service.ensure()]);
    expect(a).toMatchObject({ ok: true, browser: "chrome", httpUrl: "http://127.0.0.1:9222" });
    expect(b).toMatchObject({ ok: true });
    expect(launches).toBe(1);
    await service.revoke();
    expect(stopped).toBe(1);
    expect(existsSync(snapshotRoot)).toBe(false);
  });
});
