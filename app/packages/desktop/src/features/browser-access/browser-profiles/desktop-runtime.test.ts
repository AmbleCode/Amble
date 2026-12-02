import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { BrowserWindow, Session, WebContents } from "electron";
import { createDesktopBrowserProfilesRuntime } from "./desktop-runtime.js";
import { cookie } from "./testing.js";

it("composes exact session identity, owned inspector cleanup and live-window deletion guards", async () => {
  const directory = await mkdtemp(join(tmpdir(), "amble-profile-runtime-test-"));
  if (!directory.startsWith(join(tmpdir(), "amble-profile-runtime-test-")))
    throw new Error("Unsafe cleanup");
  const sessions = new Map<string, Session>();
  const live: WebContents[] = [];
  const destroyed = vi.fn();
  const initialize = vi.fn();
  let runtime: Awaited<ReturnType<typeof createDesktopBrowserProfilesRuntime>> | undefined;
  try {
    const fromPartition = (partition: string): Session => {
      if (!sessions.has(partition))
        sessions.set(partition, {
          cookies: { set: async () => {}, flushStore: async () => {} },
          clearStorageData: async () => {},
          clearCache: async () => {},
          clearAuthCache: async () => {},
        } as unknown as Session);
      return sessions.get(partition)!;
    };
    runtime = await createDesktopBrowserProfilesRuntime({
      userDataPath: directory,
      ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
      fromPartition,
      listWebContents: () => live,
      initializePartition: initialize,
      requireCaller: () => ({ id: 1 }),
      chooseCookieFile: async () => null,
      createWindow: (options) => {
        let dead = false;
        const contents = {
          id: 100,
          session: options.webPreferences!.session,
          isDestroyed: () => dead,
          getType: () => "window",
          setWindowOpenHandler: vi.fn(),
          debugger: {
            attach: vi.fn(),
            sendCommand: async () => {
              expect(runtime!.manager.isAllowedPartition("persist:paseo-browser")).toBe(false);
              return { cookies: [] };
            },
          },
        } as unknown as WebContents;
        live.push(contents);
        return {
          webContents: contents,
          loadURL: async () => {},
          isDestroyed: () => dead,
          destroy: () => {
            dead = true;
            destroyed();
          },
        } as unknown as BrowserWindow;
      },
    });
    expect(runtime.profileForSession(fromPartition("persist:private-preview"))).toBeNull();
    expect(runtime.profileForSession(fromPartition("persist:paseo-browser"))?.id).toBe("default");
    const review = runtime.manager.reviewImport(
      1,
      "default",
      JSON.stringify([cookie("example.com")]),
    );
    await runtime.manager.applyImport(1, review.token, ["example.com"]);
    expect(destroyed).toHaveBeenCalledOnce();
    const profile = await runtime.manager.create("Customer");
    live.push({
      id: 200,
      session: fromPartition(profile.partition),
      getType: () => "window",
      isDestroyed: () => false,
    } as unknown as WebContents);
    await expect(runtime.manager.delete(profile.id)).rejects.toMatchObject({
      code: "BROWSER_PROFILE_IN_USE",
    });
    expect(initialize).toHaveBeenCalledTimes(2);
  } finally {
    await runtime?.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});

it("cancels an inspector still loading during disposal and starts no later inspector or catalog mutation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "amble-profile-runtime-test-"));
  if (!directory.startsWith(join(tmpdir(), "amble-profile-runtime-test-")))
    throw new Error("Unsafe cleanup");
  let runtime: Awaited<ReturnType<typeof createDesktopBrowserProfilesRuntime>> | undefined;
  const profileSession = {
    cookies: { set: vi.fn(async () => {}), flushStore: async () => {} },
    clearStorageData: async () => {},
    clearCache: async () => {},
    clearAuthCache: async () => {},
  } as unknown as Session;
  let started!: () => void;
  const opening = new Promise<void>((resolve) => {
    started = resolve;
  });
  let cancelLoad!: (error: Error) => void;
  const attach = vi.fn(),
    command = vi.fn(),
    destroy = vi.fn();
  const createWindow = vi.fn(() => {
    let dead = false;
    return {
      webContents: { setWindowOpenHandler: vi.fn(), debugger: { attach, sendCommand: command } },
      loadURL: async () => {
        started();
        await new Promise<void>((_resolve, reject) => {
          cancelLoad = reject;
        });
      },
      isDestroyed: () => dead,
      destroy: () => {
        dead = true;
        destroy();
        cancelLoad(new Error("native load cancelled"));
      },
    } as unknown as BrowserWindow;
  });
  try {
    runtime = await createDesktopBrowserProfilesRuntime({
      userDataPath: directory,
      ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
      fromPartition: () => profileSession,
      listWebContents: () => [],
      initializePartition: () => {},
      requireCaller: () => ({ id: 1 }),
      chooseCookieFile: async () => null,
      createWindow,
    });
    const cloning = runtime.manager.clone("default", "Disposed clone");
    await opening;
    const disposing = runtime.dispose();
    await expect(cloning).rejects.toThrow("native load cancelled");
    await disposing;
    expect(destroy).toHaveBeenCalledOnce();
    expect(attach).not.toHaveBeenCalled();
    expect(command).not.toHaveBeenCalled();
    expect(profileSession.cookies.set).not.toHaveBeenCalled();
    await expect(runtime.manager.clone("default", "Another clone")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_UNAVAILABLE",
    });
    expect(createWindow).toHaveBeenCalledOnce();
    expect(runtime.profileForSession(profileSession)).toBeNull();
  } finally {
    await runtime?.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
