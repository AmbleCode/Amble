import { describe, expect, it } from "vitest";
import {
  AMBLE_UPDATE_FEEDS,
  createOrderedUpdateFeeds,
  isAllowedUpdateFeed,
  isTrustedUpdateInfo,
  type FeedUpdateInfo,
  type UpdateFeed,
} from "./index.js";

type Behaviour = { version: string; files?: unknown; tag?: string } | { status: number };

interface Result {
  isUpdateAvailable: boolean;
  updateInfo: FeedUpdateInfo;
}

const INSTALLED = "0.2.4";

function release(version: string): FeedUpdateInfo {
  return {
    version,
    tag: `v${version}`,
    path: `Amble-Setup-${version}-x64.exe`,
    files: [{ url: `Amble-Setup-${version}-x64.exe`, sha512: "x", size: 1 }],
  };
}

/**
 * Mirrors the electron-updater behaviour the module relies on: setFeedURL swaps the provider,
 * checkForUpdates asks isUpdateSupported before announcing, and a failed check emits "error"
 * with a "Cannot check for updates" message before rejecting.
 */
function fakeUpdater(feeds: Record<string, Behaviour>) {
  const calls: string[] = [];
  const errorEvents: unknown[] = [];
  let onError: (message: unknown) => void = () => undefined;
  let feed: UpdateFeed | null = null;
  const updater = {
    isUpdateSupported: (() => true) as (info: never) => boolean | Promise<boolean>,
    setFeedURL(options: UpdateFeed) {
      feed = options;
    },
    async checkForUpdates(): Promise<Result | null> {
      const key = `${feed?.owner}/${feed?.repo}`;
      calls.push(key);
      const behaviour = feeds[key];
      if (!behaviour || "status" in behaviour) {
        const error = new Error(`HttpError: ${behaviour?.status ?? "ENOTFOUND"}`);
        onError(`Cannot check for updates: ${error.stack}`);
        throw error;
      }
      const info = { ...release(behaviour.version), ...behaviour } as FeedUpdateInfo;
      const supported = await (updater.isUpdateSupported as (i: FeedUpdateInfo) => unknown)(info);
      return { isUpdateAvailable: Boolean(supported), updateInfo: info };
    },
  };
  return {
    updater,
    calls,
    errorEvents,
    listen(isFallThrough: (message: unknown) => boolean) {
      onError = (message) => {
        if (!isFallThrough(message)) errorEvents.push(message);
      };
    },
  };
}

function setup(feeds: Record<string, Behaviour>) {
  const fake = fakeUpdater(feeds);
  const ordered = createOrderedUpdateFeeds({
    updater: fake.updater,
    currentVersion: () => INSTALLED,
  });
  fake.listen((message) => ordered.isFallThroughError(message));
  return { ...fake, ordered };
}

describe("ordered Amble update feeds", () => {
  it("checks AmbleCode/Amble first and takes its newer release", async () => {
    const { ordered, calls, errorEvents } = setup({
      "AmbleCode/Amble": { version: "0.2.5" },
      "AmbleCode/amble-releases": { version: "0.2.5" },
    });
    const result = await ordered.check();
    expect(result?.isUpdateAvailable).toBe(true);
    expect(result?.updateInfo.version).toBe("0.2.5");
    expect(calls).toEqual(["AmbleCode/Amble"]);
    expect(errorEvents).toEqual([]);
  });

  it("falls back to amble-releases when the primary is private or missing (404)", async () => {
    const { ordered, calls, errorEvents } = setup({
      "AmbleCode/Amble": { status: 404 },
      "AmbleCode/amble-releases": { version: "0.2.5" },
    });
    const result = await ordered.check();
    expect(result?.updateInfo.version).toBe("0.2.5");
    expect(calls).toEqual(["AmbleCode/Amble", "AmbleCode/amble-releases"]);
    expect(errorEvents).toEqual([]);
  });

  it("falls back when the primary release is older than the installed version, never downgrading", async () => {
    const { ordered, calls } = setup({
      "AmbleCode/Amble": { version: "0.2.3" },
      "AmbleCode/amble-releases": { version: "0.2.3" },
    });
    const result = await ordered.check();
    expect(result?.isUpdateAvailable).toBe(false);
    expect(calls).toEqual(["AmbleCode/Amble", "AmbleCode/amble-releases"]);
  });

  it("takes a newer fallback release when the primary has nothing newer", async () => {
    const { ordered } = setup({
      "AmbleCode/Amble": { version: "0.2.4" },
      "AmbleCode/amble-releases": { version: "0.2.6" },
    });
    expect((await ordered.check())?.updateInfo.version).toBe("0.2.6");
  });

  it("reports one failure when both feeds are unreachable", async () => {
    const { ordered, calls, errorEvents } = setup({});
    await expect(ordered.check()).rejects.toThrow("ENOTFOUND");
    expect(calls).toEqual(["AmbleCode/Amble", "AmbleCode/amble-releases"]);
    expect(errorEvents).toHaveLength(1);
  });

  it("reports no update, not an error, when the primary answered and the fallback is down", async () => {
    const { ordered, errorEvents } = setup({ "AmbleCode/Amble": { version: "0.2.4" } });
    expect((await ordered.check())?.isUpdateAvailable).toBe(false);
    expect(errorEvents).toEqual([]);
  });

  it("shares one check between concurrent callers so feeds are not swapped mid-check", async () => {
    const { ordered, calls } = setup({
      "AmbleCode/Amble": { status: 404 },
      "AmbleCode/amble-releases": { version: "0.2.5" },
    });
    const [a, b] = await Promise.all([ordered.check(), ordered.check()]);
    expect(a).toBe(b);
    expect(calls).toEqual(["AmbleCode/Amble", "AmbleCode/amble-releases"]);
  });

  it("refuses to start with a feed from any other owner or repository", () => {
    const { updater } = fakeUpdater({});
    const make = (feeds: UpdateFeed[]) => () =>
      createOrderedUpdateFeeds({ updater, currentVersion: () => INSTALLED, feeds });
    const base = AMBLE_UPDATE_FEEDS[0];
    expect(make([{ ...base, owner: "Evil" }])).toThrow();
    expect(make([{ ...base, repo: "amble" }])).toThrow();
    expect(make([{ ...base, private: true } as unknown as UpdateFeed])).toThrow();
    expect(make([{ ...base, host: "evil.example" } as unknown as UpdateFeed])).toThrow();
    expect(make([])).toThrow();
    expect(make([...AMBLE_UPDATE_FEEDS])).not.toThrow();
  });

  it("rejects a release whose files point into another repository, then falls back", async () => {
    const { ordered, calls } = setup({
      "AmbleCode/Amble": {
        version: "0.2.5",
        files: [
          { url: "../../../../Evil/amble/releases/download/v9/Amble-Setup.exe", sha512: "x" },
        ],
      },
      "AmbleCode/amble-releases": { version: "0.2.4" },
    });
    expect((await ordered.check())?.isUpdateAvailable).toBe(false);
    expect(calls).toEqual(["AmbleCode/Amble", "AmbleCode/amble-releases"]);
  });
});

describe("feed allowlist and release checks", () => {
  it("lists exactly the two AmbleCode feeds, Amble first", () => {
    expect(AMBLE_UPDATE_FEEDS.map((f) => `${f.owner}/${f.repo}`)).toEqual([
      "AmbleCode/Amble",
      "AmbleCode/amble-releases",
    ]);
    expect(AMBLE_UPDATE_FEEDS.every(isAllowedUpdateFeed)).toBe(true);
    expect(isAllowedUpdateFeed({ ...AMBLE_UPDATE_FEEDS[0], owner: "amblecode" })).toBe(false);
    expect(isAllowedUpdateFeed(null)).toBe(false);
  });

  it("accepts the real 0.2.3 feed shape", () => {
    expect(
      isTrustedUpdateInfo(
        {
          version: "0.2.5",
          tag: "v0.2.5",
          path: "Amble-0.2.5-arm64.zip",
          files: [{ url: "Amble-0.2.5-arm64.zip" }, { url: "Amble-0.2.5-arm64.dmg" }],
        },
        INSTALLED,
      ),
    ).toBe(true);
  });

  it.each([
    ["absolute URL", { files: [{ url: "https://evil.example/Amble-Setup.exe" }] }],
    ["protocol-relative URL", { files: [{ url: "//evil.example/x.exe" }] }],
    ["nested path", { files: [{ url: "a/Amble-Setup.exe" }] }],
    ["backslash path", { files: [{ url: "..\\x.exe" }] }],
    ["encoded separator", { files: [{ url: "%2e%2e%2fx.exe" }] }],
    ["query", { files: [{ url: "x.exe?y" }] }],
    ["unsafe path", { path: "../x.exe" }],
    ["unsafe tag", { tag: "../../Evil" }],
    ["unsafe package path", { packages: { x64: { path: "https://evil.example/p.7z" } } }],
    ["no files", { files: [] }],
    ["same version", { version: INSTALLED }],
    ["older version", { version: "0.2.3" }],
    ["invalid version", { version: "latest" }],
  ])("rejects %s", (_label, override) => {
    expect(isTrustedUpdateInfo({ ...release("0.2.5"), ...override }, INSTALLED)).toBe(false);
  });
});
