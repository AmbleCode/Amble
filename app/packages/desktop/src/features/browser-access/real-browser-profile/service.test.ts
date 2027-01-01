import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer, type WebSocket } from "ws";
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

  it("deletes copies left behind when it starts with the setting off, and keeps them when on", async () => {
    const { root, env } = setup("ChromeHTML");
    const snapshotRoot = path.join(root, "snap");
    mkdirSync(path.join(snapshotRoot, "chrome"), { recursive: true });
    let enabled = true;
    const service = new RealProfileService({
      isEnabled: () => enabled,
      env,
      snapshotRoot,
      backup: async () => {},
      launch: async () => {
        throw new Error("must not launch");
      },
    });
    await service.sweep();
    expect(existsSync(snapshotRoot)).toBe(true);
    enabled = false;
    await service.sweep();
    expect(existsSync(snapshotRoot)).toBe(false);
  });

  it("starts a new browser after the managed one has exited", async () => {
    const { root, env } = setup("ChromeHTML");
    let launches = 0;
    let exited = false;
    const service = new RealProfileService({
      isEnabled: () => true,
      env,
      snapshotRoot: path.join(root, "snap"),
      backup: async () => {},
      launch: async () => {
        launches += 1;
        return {
          httpUrl: "http://127.0.0.1:9222",
          port: 9222,
          exited: () => exited,
          stop: async () => {},
        };
      },
    });
    await service.ensure();
    await service.ensure();
    expect(launches).toBe(1);
    exited = true;
    await service.ensure();
    expect(launches).toBe(2);
  });

  it("closes a browser that outlived a crash before deleting its copy", async () => {
    const { root, env } = setup("ChromeHTML");
    const methods: string[] = [];
    const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    const answer = (socket: WebSocket) => (data: unknown) => {
      const { id, method } = JSON.parse(String(data));
      methods.push(method);
      socket.send(JSON.stringify({ id, result: {} }));
    };
    server.on("connection", (socket) => socket.on("message", answer(socket)));
    await new Promise((resolve) => server.once("listening", resolve));
    const copy = path.join(root, "snap", "chrome");
    mkdirSync(copy, { recursive: true });
    const { port } = server.address() as AddressInfo;
    writeFileSync(path.join(copy, "DevToolsActivePort"), `${port}\n/devtools/browser/x`);
    const service = new RealProfileService({
      isEnabled: () => false,
      env,
      snapshotRoot: path.join(root, "snap"),
      backup: async () => {},
      launch: async () => {
        throw new Error("must not launch");
      },
    });
    await service.sweep();
    server.close();
    expect(methods).toEqual(["Browser.close"]);
    expect(existsSync(copy)).toBe(false);
  });
});
