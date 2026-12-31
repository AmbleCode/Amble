// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_DESKTOP_SETTINGS,
  type DesktopSettings,
  createDesktopSettingsStore,
} from "./desktop-settings";
import { discordPresenceAvailable } from "../features/discord-presence/settings";

async function createTempUserDataDir(): Promise<string> {
  return await mkdtemp(path.join(os.tmpdir(), "paseo-desktop-settings-"));
}

function settingsFilePath(userDataPath: string): string {
  return path.join(userDataPath, "desktop-settings.json");
}

describe("desktop-settings", () => {
  const directories = new Set<string>();

  afterEach(async () => {
    await Promise.all(
      [...directories].map(async (directory) => {
        await rm(directory, { recursive: true, force: true });
      }),
    );
    directories.clear();
  });

  it("persists default settings for new users", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    const settings = await store.get();
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8")) as {
      settings: DesktopSettings;
    };

    expect(settings).toEqual(DEFAULT_DESKTOP_SETTINGS);
    expect(persisted.settings).toEqual(DEFAULT_DESKTOP_SETTINGS);
  });

  it("accepts only explicit boolean Discord opt-ins when configured", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });
    await store.patch({ discordPresence: { enabled: "true", shareAgentCount: 1 } });
    expect((await store.get()).discordPresence).toEqual({ enabled: false, shareAgentCount: false });

    await store.patch({ discordPresence: { enabled: true } });
    await store.patch({ discordPresence: { shareAgentCount: true } });
    const reloaded = await createDesktopSettingsStore({ userDataPath }).get();
    expect(reloaded.discordPresence).toEqual({
      enabled: discordPresenceAvailable,
      shareAgentCount: discordPresenceAvailable,
    });
  });

  it("handles concurrent first-launch reads without racing the settings write", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    const settings = await Promise.all(Array.from({ length: 20 }, () => store.get()));
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8")) as {
      settings: DesktopSettings;
    };
    const files = await readdir(userDataPath);

    expect(settings).toEqual(Array.from({ length: 20 }, () => DEFAULT_DESKTOP_SETTINGS));
    expect(persisted.settings).toEqual(DEFAULT_DESKTOP_SETTINGS);
    expect(files).toEqual(["desktop-settings.json"]);
  });

  it("coerces invalid persisted values back to safe defaults", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: {
          releaseChannel: "weekly",
          daemon: {
            manageBuiltInDaemon: "sometimes",
            keepRunningAfterQuit: false,
          },
        },
      }),
    );
    const store = createDesktopSettingsStore({ userDataPath });

    const settings = await store.get();

    expect(settings).toEqual({
      releaseChannel: "stable",
      updates: { mode: "automatic" },
      notifications: { playSound: true },
      daemon: {
        manageBuiltInDaemon: true,
        keepRunningAfterQuit: false,
      },
      browser: { useRealProfile: false },
      background: DEFAULT_DESKTOP_SETTINGS.background,
      screenAsk: DEFAULT_DESKTOP_SETTINGS.screenAsk,
      discordPresence: DEFAULT_DESKTOP_SETTINGS.discordPresence,
      interfaceZoom: DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
    });
  });

  it("keeps a turned-off shortcut and refuses keys that typing could set off", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });
    const seen: unknown[] = [];
    store.subscribe((settings) => seen.push(settings.background));

    await store.patch({ background: { quickAskShortcut: null, keepRunningWhenClosed: false } });
    await store.patch({ background: { quickAskShortcut: "Shift+A" } });

    const expected = {
      keepRunningWhenClosed: false,
      quickAskShortcut: null,
      keepAwakeWhileAgents: false,
      quickAskModel: null,
    };
    expect((await createDesktopSettingsStore({ userDataPath }).get()).background).toEqual(expected);
    expect(seen).toEqual([expected, expected]);
  });

  it("saves the Quick Ask model until it is put back to the default", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });
    const quickAskModel = { provider: "claude", model: "m1", thinkingOptionId: null };
    const saved = async () =>
      (await createDesktopSettingsStore({ userDataPath }).get()).background.quickAskModel;

    await store.patch({ background: { quickAskModel } });
    await store.patch({ background: { quickAskModel: { provider: "" } as never } });
    expect(await saved()).toEqual(quickAskModel);
    await store.patch({ background: { quickAskModel: null } });
    expect(await saved()).toBeNull();
  });

  it("defaults keep awake while agents work off and persists an explicit choice", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });
    expect((await store.get()).background.keepAwakeWhileAgents).toBe(false);

    await store.patch({ background: { keepAwakeWhileAgents: true } });
    expect((await createDesktopSettingsStore({ userDataPath }).get()).background).toEqual({
      ...DEFAULT_DESKTOP_SETTINGS.background,
      keepAwakeWhileAgents: true,
    });
  });

  it("persists an explicit update download mode across restarts", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    await store.patch({ updates: { mode: "notify" } });

    expect((await createDesktopSettingsStore({ userDataPath }).get()).updates).toEqual({
      mode: "notify",
    });
  });

  it("keeps a stored Beta preference", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: { releaseChannel: "beta", updates: { mode: "notify" } },
        migrations: {
          legacyRendererSettingsImported: true,
          daemonStopOnQuitDefaultApplied: true,
        },
      }),
    );
    const store = createDesktopSettingsStore({ userDataPath });

    const migrated = await store.get();
    const chosen = await store.patch({ releaseChannel: "beta" });
    const reloaded = await createDesktopSettingsStore({ userDataPath }).get();

    expect(migrated.releaseChannel).toBe("beta");
    expect(migrated.updates.mode).toBe("notify");
    expect(chosen.releaseChannel).toBe("beta");
    expect(chosen.updates.mode).toBe("notify");
    expect(reloaded.releaseChannel).toBe("beta");
    expect(reloaded.updates.mode).toBe("notify");
  });

  it("patches nested settings and leaves no temp files behind", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    await store.get();
    const next = await store.patch({
      releaseChannel: "beta",
      updates: { mode: "notify" },
      daemon: { keepRunningAfterQuit: false },
    });
    const files = await readdir(userDataPath);

    expect(next).toEqual({
      releaseChannel: "beta",
      updates: { mode: "notify" },
      notifications: { playSound: true },
      daemon: {
        manageBuiltInDaemon: true,
        keepRunningAfterQuit: false,
      },
      browser: { useRealProfile: false },
      background: DEFAULT_DESKTOP_SETTINGS.background,
      screenAsk: DEFAULT_DESKTOP_SETTINGS.screenAsk,
      discordPresence: DEFAULT_DESKTOP_SETTINGS.discordPresence,
      interfaceZoom: DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
    });
    expect(files).toEqual(["desktop-settings.json"]);
  });

  it("defaults updates.mode to automatic and persists explicit choices across restarts", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: {
          releaseChannel: "stable",
          updates: { mode: "invalid" },
        },
        migrations: {
          legacyRendererSettingsImported: true,
          daemonStopOnQuitDefaultApplied: true,
        },
      }),
    );

    const defaulted = await createDesktopSettingsStore({ userDataPath }).get();
    expect(defaulted.updates.mode).toBe("automatic");

    await createDesktopSettingsStore({ userDataPath }).patch({ updates: { mode: "off" } });
    const persisted = await createDesktopSettingsStore({ userDataPath }).get();
    expect(persisted.updates.mode).toBe("off");
  });

  it("adopts the default for a legacy automaticDownload value", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: {
          releaseChannel: "stable",
          updates: { automaticDownload: false },
        },
        migrations: {
          legacyRendererSettingsImported: true,
          daemonStopOnQuitDefaultApplied: true,
        },
      }),
    );

    expect((await createDesktopSettingsStore({ userDataPath }).get()).updates.mode).toBe(
      "automatic",
    );
  });

  it("serializes overlapping patches so neither update mode nor release channel is lost", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    const [offResult, betaResult] = await Promise.all([
      store.patch({ updates: { mode: "off" } }),
      store.patch({ releaseChannel: "beta" }),
    ]);

    expect(offResult.updates.mode).toBe("off");
    expect(betaResult.updates.mode).toBe("off");
    expect(betaResult.releaseChannel).toBe("beta");

    const reloaded = await createDesktopSettingsStore({ userDataPath }).get();
    expect(reloaded.updates.mode).toBe("off");
    expect(reloaded.releaseChannel).toBe("beta");
  });

  it("waits for an in-flight patch before resolving get() from cache", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    await store.patch({ updates: { mode: "off" } });
    const patchPromise = store.patch({ updates: { mode: "automatic" } });
    const readDuringPatch = store.get();

    const [patched, read] = await Promise.all([patchPromise, readDuringPatch]);
    expect(patched.updates.mode).toBe("automatic");
    expect(read.updates.mode).toBe("automatic");
  });

  it("defaults notification sounds on for existing settings documents", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: {
          releaseChannel: "stable",
          daemon: {
            manageBuiltInDaemon: true,
            keepRunningAfterQuit: false,
          },
        },
        migrations: {
          legacyRendererSettingsImported: true,
          daemonStopOnQuitDefaultApplied: true,
        },
      }),
    );

    const settings = await createDesktopSettingsStore({ userDataPath }).get();

    expect(settings.notifications.playSound).toBe(true);
  });

  it("keeps an explicit notification sound choice across restarts", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);

    await createDesktopSettingsStore({ userDataPath }).patch({
      notifications: { playSound: false },
    });

    const settings = await createDesktopSettingsStore({ userDataPath }).get();

    expect(settings.notifications.playSound).toBe(false);
  });

  it("does not let stale legacy renderer settings override an explicit desktop patch", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    const patched = await store.patch({
      daemon: {
        manageBuiltInDaemon: false,
      },
    });
    const migrated = await store.migrateLegacyRendererSettings({
      manageBuiltInDaemon: true,
      releaseChannel: "beta",
    });
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8")) as {
      migrations: { legacyRendererSettingsImported: boolean };
      settings: DesktopSettings;
    };

    expect(patched.daemon.manageBuiltInDaemon).toBe(false);
    expect(migrated.daemon.manageBuiltInDaemon).toBe(false);
    expect(migrated.releaseChannel).toBe("stable");
    expect(persisted.migrations.legacyRendererSettingsImported).toBe(true);
    expect(persisted.settings.daemon.manageBuiltInDaemon).toBe(false);
  });

  it("does not rewrite migrated settings while reading them", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const raw = JSON.stringify({
      version: 1,
      settings: {
        releaseChannel: "stable",
        daemon: {
          manageBuiltInDaemon: false,
          keepRunningAfterQuit: true,
        },
      },
      migrations: {
        legacyRendererSettingsImported: false,
        daemonStopOnQuitDefaultApplied: true,
      },
    });
    await writeFile(settingsFilePath(userDataPath), raw);
    const store = createDesktopSettingsStore({ userDataPath });

    const settings = await store.get();
    const persisted = await readFile(settingsFilePath(userDataPath), "utf8");

    expect(settings.daemon.manageBuiltInDaemon).toBe(false);
    expect(persisted).toBe(raw);
  });

  it("persists the stop-on-quit migration on the first read", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: {
          releaseChannel: "stable",
          daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: true },
        },
        futureSetting: { value: 7 },
      }),
    );
    const store = createDesktopSettingsStore({ userDataPath });

    const settings = await store.get();

    expect(settings.daemon.keepRunningAfterQuit).toBe(false);
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8"));
    expect(persisted).toMatchObject({
      settings: { daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: false } },
      migrations: { daemonStopOnQuitDefaultApplied: true },
      futureSetting: { value: 7 },
    });
  });

  it("keeps an explicit keep-running choice across restarts", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: {
          releaseChannel: "stable",
          daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: true },
        },
        migrations: { legacyRendererSettingsImported: true },
      }),
    );
    await createDesktopSettingsStore({ userDataPath }).patch({
      daemon: { keepRunningAfterQuit: true },
    });

    const settings = await createDesktopSettingsStore({ userDataPath }).get();

    expect(settings.daemon.keepRunningAfterQuit).toBe(true);
  });

  it("migrates desktop-owned values from legacy renderer settings once", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    await store.patch({
      daemon: {
        keepRunningAfterQuit: false,
      },
    });

    const migrated = await store.migrateLegacyRendererSettings({
      releaseChannel: "beta",
      manageBuiltInDaemon: false,
      theme: "dark",
    });
    const ignoredSecondMigration = await store.migrateLegacyRendererSettings({
      releaseChannel: "stable",
      manageBuiltInDaemon: true,
    });

    expect(migrated).toEqual({
      releaseChannel: "beta",
      updates: { mode: "automatic" },
      notifications: { playSound: true },
      daemon: {
        manageBuiltInDaemon: false,
        keepRunningAfterQuit: false,
      },
      browser: { useRealProfile: false },
      background: DEFAULT_DESKTOP_SETTINGS.background,
      screenAsk: DEFAULT_DESKTOP_SETTINGS.screenAsk,
      discordPresence: DEFAULT_DESKTOP_SETTINGS.discordPresence,
      interfaceZoom: DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
    });
    expect(ignoredSecondMigration).toEqual(migrated);
  });

  it("keeps keys written by another build across a patch", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        futureDocumentKey: "kept",
        settings: {
          releaseChannel: "beta",
          tray: { enabled: true },
          daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: false, futureFlag: 7 },
        },
        migrations: {
          legacyRendererSettingsImported: true,
          daemonStopOnQuitDefaultApplied: true,
          futureMigrationApplied: true,
        },
      }),
    );
    const store = createDesktopSettingsStore({ userDataPath });

    const next = await store.patch({ notifications: { playSound: false } });
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8")) as {
      futureDocumentKey: string;
      settings: {
        releaseChannel: string;
        tray: unknown;
        updates: Record<string, unknown>;
        daemon: Record<string, unknown>;
      };
      migrations: Record<string, boolean>;
    };

    expect(persisted.settings.tray).toEqual({ enabled: true });
    expect(persisted.settings.daemon.futureFlag).toBe(7);
    expect(persisted.migrations.futureMigrationApplied).toBe(true);
    expect(persisted.futureDocumentKey).toBe("kept");
    expect(persisted.settings.releaseChannel).toBe("beta");
    expect(next).toEqual({
      releaseChannel: "beta",
      updates: { mode: "automatic" },
      notifications: { playSound: false },
      daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: false },
      browser: { useRealProfile: false },
      background: DEFAULT_DESKTOP_SETTINGS.background,
      screenAsk: DEFAULT_DESKTOP_SETTINGS.screenAsk,
      discordPresence: DEFAULT_DESKTOP_SETTINGS.discordPresence,
      interfaceZoom: DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
    });
  });

  it("keeps the real browser profile off by default and only accepts a boolean", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    expect((await store.get()).browser.useRealProfile).toBe(false);
    expect((await store.patch({ browser: { useRealProfile: "yes" } })).browser.useRealProfile).toBe(
      false,
    );
    expect((await store.patch({ browser: { useRealProfile: true } })).browser.useRealProfile).toBe(
      true,
    );
    expect(
      (await store.patch({ notifications: { playSound: false } })).browser.useRealProfile,
    ).toBe(true);
  });

  it("keeps keys written by another build across the legacy renderer migration", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: { tray: { enabled: true } },
        migrations: { legacyRendererSettingsImported: false, daemonStopOnQuitDefaultApplied: true },
      }),
    );
    const store = createDesktopSettingsStore({ userDataPath });

    await store.migrateLegacyRendererSettings({ releaseChannel: "beta" });
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8")) as {
      settings: { releaseChannel: string; tray: unknown };
    };

    expect(persisted.settings.tray).toEqual({ enabled: true });
    expect(persisted.settings.releaseChannel).toBe("beta");
  });

  it("replaces an unusable modelled value on the write path", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: { releaseChannel: "weekly", tray: { enabled: true } },
        migrations: { legacyRendererSettingsImported: true, daemonStopOnQuitDefaultApplied: true },
      }),
    );
    const store = createDesktopSettingsStore({ userDataPath });

    await store.patch({ notifications: { playSound: false } });
    const persisted = JSON.parse(await readFile(settingsFilePath(userDataPath), "utf8")) as {
      settings: { releaseChannel: string; tray: unknown };
    };

    expect(persisted.settings.releaseChannel).toBe("stable");
    expect(persisted.settings.tray).toEqual({ enabled: true });
  });

  it("defaults interface zoom to 100 for new users", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    expect((await store.get()).interfaceZoom).toBe(100);
  });

  it("coerces an unlisted persisted interface zoom back to 100", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    await writeFile(
      settingsFilePath(userDataPath),
      JSON.stringify({
        version: 1,
        settings: { interfaceZoom: 137 },
        migrations: {
          legacyRendererSettingsImported: true,
          daemonStopOnQuitDefaultApplied: true,
        },
      }),
    );

    const settings = await createDesktopSettingsStore({ userDataPath }).get();

    expect(settings.interfaceZoom).toBe(100);
  });

  it("persists a valid interface zoom across restarts and ignores invalid patches", async () => {
    const userDataPath = await createTempUserDataDir();
    directories.add(userDataPath);
    const store = createDesktopSettingsStore({ userDataPath });

    const next = await store.patch({ interfaceZoom: 150 });
    const afterInvalid = await store.patch({ interfaceZoom: 137 });

    expect(next.interfaceZoom).toBe(150);
    expect(afterInvalid.interfaceZoom).toBe(150);
    expect((await createDesktopSettingsStore({ userDataPath }).get()).interfaceZoom).toBe(150);
  });
});
