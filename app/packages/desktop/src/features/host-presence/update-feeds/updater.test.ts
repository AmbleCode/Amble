import { EventEmitter } from "node:events";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { withAmbleUpdateFeeds, type FeedUpdateInfo, type UpdateFeed } from "./index.js";

type Behaviour = FeedUpdateInfo | { status: number };
type Support = (info: FeedUpdateInfo) => boolean | Promise<boolean>;

function release(version: string): FeedUpdateInfo {
  return {
    version,
    tag: `v${version}`,
    path: `Amble-Setup-${version}-x64.exe`,
    files: [{ url: `Amble-Setup-${version}-x64.exe` }],
  };
}

/**
 * The parts of electron-updater 6.8 the wrapper drives: an EventEmitter, setFeedURL replacing the
 * provider, isUpdateSupported consulted before an update is announced, and a failed check emitting
 * "error" with a "Cannot check for updates" message before rejecting.
 */
class FakeAppUpdater extends EventEmitter {
  readonly currentVersion = { version: "0.2.4" };
  readonly feedCalls: UpdateFeed[] = [];
  private feed: UpdateFeed | null = null;
  private support: Support = () => true;

  constructor(private readonly feeds: Record<string, Behaviour>) {
    super();
  }

  get isUpdateSupported(): Support {
    return this.support;
  }

  set isUpdateSupported(value: Support) {
    if (value) this.support = value;
  }

  setFeedURL(feed: UpdateFeed): void {
    this.feed = feed;
    this.feedCalls.push(feed);
  }

  async checkForUpdates() {
    const behaviour = this.feeds[`${this.feed?.owner}/${this.feed?.repo}`];
    if (!behaviour || "status" in behaviour) {
      const error = new Error(`HttpError: ${behaviour ? behaviour.status : "ENOTFOUND"}`);
      this.emit("error", error, `Cannot check for updates: ${error.stack}`);
      throw error;
    }
    const supported = await this.support(behaviour);
    return { isUpdateAvailable: Boolean(supported), updateInfo: behaviour };
  }
}

function wrap(feeds: Record<string, Behaviour>) {
  const raw = new FakeAppUpdater(feeds);
  const updater = withAmbleUpdateFeeds(raw);
  const onError = vi.fn();
  updater.on("error", onError);
  return { raw, updater, onError };
}

const AMBLE = {
  provider: "github",
  owner: "AmbleCode",
  repo: "Amble",
  private: false,
  releaseType: "release",
};
const RELEASES = { ...AMBLE, repo: "amble-releases" };

describe("withAmbleUpdateFeeds (the auto-updater call site)", () => {
  it("sets AmbleCode/Amble, then AmbleCode/amble-releases, exactly", async () => {
    const { raw, updater, onError } = wrap({
      "AmbleCode/Amble": { status: 404 },
      "AmbleCode/amble-releases": release("0.2.6"),
    });
    const result = await updater.checkForUpdates();
    expect(raw.feedCalls).toEqual([AMBLE, RELEASES]);
    expect(result?.updateInfo.version).toBe("0.2.6");
    expect(onError).not.toHaveBeenCalled();
  });

  it("stops at the primary when it has a newer release", async () => {
    const { raw, updater } = wrap({
      "AmbleCode/Amble": release("0.2.5"),
      "AmbleCode/amble-releases": release("0.2.6"),
    });
    expect((await updater.checkForUpdates())?.updateInfo.version).toBe("0.2.5");
    expect(raw.feedCalls).toEqual([AMBLE]);
  });

  it("reports one error to listeners when both feeds are down, and removeListener still works", async () => {
    const { updater, onError } = wrap({});
    await expect(updater.checkForUpdates()).rejects.toThrow("ENOTFOUND");
    expect(onError).toHaveBeenCalledTimes(1);
    updater.removeListener("error", onError);
    await expect(updater.checkForUpdates()).rejects.toThrow();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("passes other errors, such as download failures, through unchanged", () => {
    const { raw, onError } = wrap({});
    const error = new Error("sha512 checksum mismatch");
    raw.emit("error", error, error.stack);
    expect(onError).toHaveBeenCalledWith(error, error.stack);
  });
});

describe("the feed guard cannot be bypassed", () => {
  it("guards the updater as soon as it is wrapped, before any ordered check", async () => {
    const raw = new FakeAppUpdater({});
    withAmbleUpdateFeeds(raw);
    // A check that skips the wrapper still meets the guard.
    expect(await raw.isUpdateSupported({ ...release("0.2.9"), files: [{ url: "../x.exe" }] })).toBe(
      false,
    );
    expect(await raw.isUpdateSupported(release("0.2.3"))).toBe(false);
    expect(await raw.isUpdateSupported(release("0.2.9"))).toBe(true);
  });

  it("refuses checkForUpdatesAndNotify, which would skip the feed order", async () => {
    const { raw, updater } = wrap({ "AmbleCode/amble-releases": release("0.2.9") });
    const notify = (updater as unknown as { checkForUpdatesAndNotify(): Promise<unknown> })
      .checkForUpdatesAndNotify;
    await expect(notify()).rejects.toThrow(/ADR-0407/);
    expect(raw.feedCalls).toEqual([]);
  });

  it.each([
    ['import { autoUpdater } from "electron-updater";', true],
    ["import updater from 'electron-updater'", true],
    ['const m = await import("electron-updater");', true],
    ['const m = await import ( "electron-updater" );', true],
    ['const { autoUpdater } = require("electron-updater");', true],
    ['createRequire(__filename)("electron-updater")', true],
    ['type T = typeof import("electron-updater").autoUpdater;', false],
    ["// electron-updater logs errors", false],
  ])("the source scan treats %s as a load: %s", (text, loads) => {
    expect(LOAD.test(text)).toBe(loads);
  });

  const escaping: FeedUpdateInfo = {
    ...release("0.2.9"),
    files: [{ url: "../../../../Evil/amble/releases/download/v9/Amble-Setup.exe" }],
  };

  it("keeps the guard in front when isUpdateSupported is assigned through the updater", async () => {
    const { updater } = wrap({
      "AmbleCode/Amble": escaping,
      "AmbleCode/amble-releases": release("0.2.4"),
    });
    const inner = vi.fn(() => true);
    (updater as unknown as { isUpdateSupported: Support }).isUpdateSupported = inner;
    expect((await updater.checkForUpdates())?.isUpdateAvailable).toBe(false);
    expect(inner).not.toHaveBeenCalled();
  });

  it("still calls an assigned check for trusted releases, and honours its refusal", async () => {
    const { updater } = wrap({
      "AmbleCode/Amble": release("0.2.5"),
      "AmbleCode/amble-releases": release("0.2.5"),
    });
    const inner = vi.fn(() => false);
    (updater as unknown as { isUpdateSupported: Support }).isUpdateSupported = inner;
    expect((await updater.checkForUpdates())?.isUpdateAvailable).toBe(false);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it("re-applies the guard when the unwrapped updater is assigned directly", async () => {
    const { raw, updater } = wrap({
      "AmbleCode/Amble": escaping,
      "AmbleCode/amble-releases": escaping,
    });
    await updater.checkForUpdates();
    raw.isUpdateSupported = () => true;
    expect((await updater.checkForUpdates())?.isUpdateAvailable).toBe(false);
  });

  it("never offers a downgrade or reinstall even if an assigned check says yes", async () => {
    const { updater } = wrap({
      "AmbleCode/Amble": release("0.2.3"),
      "AmbleCode/amble-releases": release("0.2.4"),
    });
    (updater as unknown as { isUpdateSupported: Support }).isUpdateSupported = () => true;
    expect((await updater.checkForUpdates())?.isUpdateAvailable).toBe(false);
  });

  it("is the only way desktop source reaches electron-updater's feed, check and support hooks", () => {
    const src = path.resolve(__dirname, "../../..");
    const here = path.resolve(__dirname);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) {
          if (name !== "node_modules") walk(file);
          continue;
        }
        if (!/\.(ts|tsx|js|cjs|mjs)$/.test(name) || /\.test\.[jt]sx?$/.test(name)) continue;
        if (file.startsWith(here)) continue;
        const text = readFileSync(file, "utf8");
        if (/isUpdateSupported|setFeedURL|checkForUpdatesAndNotify/.test(text)) {
          offenders.push(path.relative(src, file));
        }
        if (LOAD.test(text) && !text.includes(CALL_SITE)) {
          offenders.push(`${path.relative(src, file)} loads electron-updater unwrapped`);
        }
      }
    };
    walk(src);
    expect(offenders).toEqual([]);
    const autoUpdater = readFileSync(path.join(src, "features/auto-updater.ts"), "utf8");
    expect(autoUpdater).toContain(CALL_SITE);
    expect(autoUpdater.match(new RegExp(LOAD.source, "g"))).toHaveLength(1);
  });
});

// A runtime load of electron-updater; `typeof import(...)` type positions are not loads.
// Static imports, dynamic import() and require-style calls all load it; only `typeof import(...)`
// in a type position does not.
const LOAD = new RegExp(
  [
    String.raw`\bfrom\s*["']electron-updater["']`,
    String.raw`(?<!typeof\s*)\bimport\s*\(\s*["']electron-updater["']`,
    String.raw`(?<!import\s*)\(\s*["']electron-updater["']\s*\)`,
  ].join("|"),
);
const CALL_SITE = 'withAmbleUpdateFeeds(createRequire(__filename)("electron-updater").autoUpdater)';
