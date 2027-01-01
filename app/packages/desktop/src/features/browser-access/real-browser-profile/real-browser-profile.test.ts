import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  classifyDarwinBundle,
  classifyLinuxDesktop,
  classifyWindowsProgId,
  launchServicesHttpsHandler,
  UNSUPPORTED_CHANNEL,
} from "./browsers.js";
import { cleanupRealProfileSnapshots, isIgnored, snapshotRealProfile } from "./snapshot.js";
import { nodeSqliteBackup } from "./sqlite-backup.js";

describe("default browser classification", () => {
  it("maps stable Chromium browsers and fails closed on channels and non-Chromium", () => {
    expect(classifyWindowsProgId("ChromeHTML.ABC")).toBe("chrome");
    expect(classifyWindowsProgId("MSEdgeHTM")).toBe("edge");
    expect(classifyWindowsProgId("BraveOHTML")).toBe("brave-origin");
    expect(classifyWindowsProgId("BraveHTML")).toBe("brave");
    expect(classifyWindowsProgId("ChromeBHTML")).toBe(UNSUPPORTED_CHANNEL);
    expect(classifyWindowsProgId("FirefoxURL-308046B0AF4A39CB")).toBeNull();
    expect(classifyLinuxDesktop("brave-origin.desktop")).toBe("brave-origin");
    expect(classifyLinuxDesktop("google-chrome-beta.desktop")).toBe(UNSUPPORTED_CHANNEL);
    expect(classifyLinuxDesktop("firefox.desktop")).toBeNull();
    expect(classifyDarwinBundle("com.google.Chrome")).toBe("chrome");
    expect(classifyDarwinBundle("com.google.Chrome.beta")).toBe(UNSUPPORTED_CHANNEL);
    expect(classifyDarwinBundle("com.apple.Safari")).toBeNull();
  });

  it("reads the https handler, ignoring version numbers and other schemes", () => {
    const dump = `(
      { LSHandlerRoleAll = "com.apple.safari"; LSHandlerURLScheme = http; },
      { LSHandlerPreferredVersions = { LSHandlerRoleAll = "7559.97"; };
        LSHandlerRoleAll = "com.google.chrome"; LSHandlerURLScheme = https; }
    )`;
    expect(launchServicesHttpsHandler(dump)).toBe("com.google.chrome");
  });
});

describe("snapshotRealProfile", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  function makeSource() {
    const root = mkdtempSync(path.join(os.tmpdir(), "amble-rp-"));
    roots.push(root);
    const source = path.join(root, "User Data");
    const profile = path.join(source, "Profile 2");
    mkdirSync(path.join(profile, "Network"), { recursive: true });
    mkdirSync(path.join(profile, "Extensions"), { recursive: true });
    mkdirSync(path.join(profile, "Local Storage"), { recursive: true });
    writeFileSync(path.join(profile, "Extensions", "big.bin"), "x");
    writeFileSync(path.join(profile, "Local Storage", "leveldb.ldb"), "ls");
    writeFileSync(path.join(profile, "Preferences"), "{}");
    const db = new DatabaseSync(path.join(profile, "Network", "Cookies"));
    db.exec(
      "CREATE TABLE cookies (host TEXT, value TEXT); INSERT INTO cookies VALUES ('a.test','1')",
    );
    db.close();
    writeFileSync(
      path.join(source, "Local State"),
      JSON.stringify({
        profile: {
          last_used: "Profile 2",
          info_cache: { "Profile 2": { name: "Me" }, Default: { name: "Old" } },
        },
      }),
    );
    return { root, source, copy: path.join(root, "copy", "chrome") };
  }

  it("copies the last-used profile into Default with cookies, skipping extensions", async () => {
    const { source, copy } = makeSource();
    const result = await snapshotRealProfile({
      browserLabel: "Google Chrome",
      sourceDir: source,
      copyDir: copy,
      platform: process.platform,
      backup: nodeSqliteBackup,
    });
    expect(result).toMatchObject({ ok: true, dir: copy, reusedPrevious: false });
    const copied = new DatabaseSync(path.join(copy, "Default", "Network", "Cookies"), {
      readOnly: true,
    });
    expect(copied.prepare("SELECT host FROM cookies").all()).toEqual([{ host: "a.test" }]);
    copied.close();
    expect(existsSync(path.join(copy, "Default", "Extensions"))).toBe(false);
    expect(existsSync(path.join(copy, "Default", "Local Storage", "leveldb.ldb"))).toBe(true);
    const state = JSON.parse(readFileSync(path.join(copy, "Local State"), "utf8"));
    expect(state.profile.last_used).toBe("Default");
    expect(state.profile.info_cache).toEqual({ Default: { name: "Me" } });
  });

  it("refreshes cookies on a second run", async () => {
    const { source, copy } = makeSource();
    const run = () =>
      snapshotRealProfile({
        browserLabel: "Google Chrome",
        sourceDir: source,
        copyDir: copy,
        platform: process.platform,
        backup: nodeSqliteBackup,
      });
    await run();
    const live = new DatabaseSync(path.join(source, "Profile 2", "Network", "Cookies"));
    live.exec("INSERT INTO cookies VALUES ('b.test','2')");
    live.close();
    await run();
    const copied = new DatabaseSync(path.join(copy, "Default", "Network", "Cookies"), {
      readOnly: true,
    });
    expect(copied.prepare("SELECT count(*) AS n FROM cookies").get()).toEqual({ n: 2 });
    copied.close();
  });

  it("fails closed when the pinned profile is missing or the cookie backup fails", async () => {
    const { source, copy } = makeSource();
    const base = {
      browserLabel: "Chrome",
      sourceDir: source,
      copyDir: copy,
      platform: process.platform,
    };
    expect(
      await snapshotRealProfile({ ...base, pin: "Profile 9", backup: nodeSqliteBackup }),
    ).toMatchObject({ ok: false, code: "REAL_PROFILE_PIN_MISSING" });
    expect(
      await snapshotRealProfile({ ...base, pin: "../../escape", backup: nodeSqliteBackup }),
    ).toMatchObject({ ok: false, code: "REAL_PROFILE_PIN_MISSING" });
    const locked = await snapshotRealProfile({
      ...base,
      backup: async () => {
        throw new Error("locked");
      },
    });
    expect(locked).toMatchObject({ ok: false, code: "REAL_PROFILE_AUTH_UNAVAILABLE" });
  });

  it("removes every copy on cleanup and ignores auth databases in the tree copy", async () => {
    const { copy, source } = makeSource();
    await snapshotRealProfile({
      browserLabel: "Chrome",
      sourceDir: source,
      copyDir: copy,
      platform: process.platform,
      backup: nodeSqliteBackup,
    });
    await cleanupRealProfileSnapshots(path.dirname(copy));
    expect(existsSync(copy)).toBe(false);
    expect(isIgnored("Cookies")).toBe(true);
    expect(isIgnored("GPUCache")).toBe(true);
    expect(isIgnored("Preferences")).toBe(false);
  });

  it("refuses and deletes a Windows copy whose cookies are app-bound, and keeps older ones", async () => {
    const { source, copy } = makeSource();
    const live = path.join(source, "Profile 2", "Network", "Cookies");
    const setValue = (hex: string) => {
      const db = new DatabaseSync(live);
      db.exec(`DROP TABLE cookies; CREATE TABLE cookies (host TEXT, encrypted_value BLOB);
        INSERT INTO cookies VALUES ('a.test', x'${hex}')`);
      db.close();
    };
    const run = (platform: NodeJS.Platform) =>
      snapshotRealProfile({
        browserLabel: "Google Chrome",
        sourceDir: source,
        copyDir: copy,
        platform,
        backup: nodeSqliteBackup,
      });
    setValue("763130aa"); // "v10"
    expect(await run("win32")).toMatchObject({ ok: true });
    setValue("763230aa"); // "v20"
    expect(await run("win32")).toMatchObject({
      ok: false,
      code: "REAL_PROFILE_COOKIES_UNREADABLE",
    });
    expect(existsSync(copy)).toBe(false);
    expect(await run("darwin")).toMatchObject({ ok: true });
  });
});
