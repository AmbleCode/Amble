import { afterEach, describe, expect, it, vi } from "vitest";
import { HOST_APPS_MAX, HOST_APPS_TOTAL_ICON_MAX_CHARS } from "@getpaseo/protocol/host-apps";
import {
  clearHostAppsCache,
  hostAppId,
  parseWindowsAppCatalog,
  readHostAppsCatalog,
  supportsHostApps,
} from "./catalog.js";

const PNG_ICON = "data:image/png;base64,iVBORw0KGgo=";

afterEach(() => {
  clearHostAppsCache();
});

describe("parseWindowsAppCatalog", () => {
  it("parses an array of entries and keeps the extracted icon", () => {
    const apps = parseWindowsAppCatalog(
      JSON.stringify([
        { name: "Unity", target: "C:\\Unity\\Unity.exe", icon: PNG_ICON },
        { name: "Google Chrome", target: "C:\\Chrome\\chrome.exe", icon: null },
      ]),
    );
    expect(apps.map((app) => app.name)).toEqual(["Google Chrome", "Unity"]);
    expect(apps.find((app) => app.name === "Unity")?.iconDataUrl).toBe(PNG_ICON);
    expect(apps.find((app) => app.name === "Google Chrome")?.iconDataUrl).toBeUndefined();
  });

  it("accepts a single object and rejects malformed output", () => {
    expect(
      parseWindowsAppCatalog(JSON.stringify({ name: "Solo", target: "C:\\solo.exe" })),
    ).toHaveLength(1);
    expect(parseWindowsAppCatalog("not json")).toEqual([]);
    expect(parseWindowsAppCatalog("42")).toEqual([]);
    expect(parseWindowsAppCatalog("")).toEqual([]);
  });

  it("de-duplicates by target and drops entries without a name or target", () => {
    const apps = parseWindowsAppCatalog(
      JSON.stringify([
        { name: "Chrome", target: "C:\\Chrome\\chrome.exe" },
        { name: "Chrome again", target: "c:\\chrome\\CHROME.EXE" },
        { name: "", target: "C:\\blank.exe" },
        { name: "No target", target: "   " },
      ]),
    );
    expect(apps).toHaveLength(1);
    expect(apps[0]?.name).toBe("Chrome");
  });

  it("bounds names and targets, and only accepts PNG data URLs", () => {
    const apps = parseWindowsAppCatalog(
      JSON.stringify([
        { name: "x".repeat(300), target: "C:\\long.exe" },
        { name: "Bad icon", target: "C:\\icon.exe", icon: "data:image/svg+xml;base64,AAAA" },
        {
          name: "Huge icon",
          target: "C:\\huge.exe",
          icon: `data:image/png;base64,${"A".repeat(30_000)}`,
        },
      ]),
    );
    expect(apps.find((app) => app.name.startsWith("x"))?.name).toHaveLength(200);
    expect(apps.find((app) => app.name === "Bad icon")?.iconDataUrl).toBeUndefined();
    expect(apps.find((app) => app.name === "Huge icon")?.iconDataUrl).toBeUndefined();
  });

  it("caps the catalog and drops later icons once the total budget is spent", () => {
    const icon = `data:image/png;base64,${"A".repeat(20_000)}`;
    const count = 60;
    const apps = parseWindowsAppCatalog(
      JSON.stringify(
        Array.from({ length: count }, (_, index) => ({
          name: `App ${String(index).padStart(3, "0")}`,
          target: `C:\\apps\\app-${index}.exe`,
          icon,
        })),
      ),
    );
    expect(apps).toHaveLength(count);
    const withIcons = apps.filter((app) => app.iconDataUrl !== undefined);
    const withoutIcons = apps.filter((app) => app.iconDataUrl === undefined);
    expect(withIcons.length * icon.length).toBeLessThanOrEqual(HOST_APPS_TOTAL_ICON_MAX_CHARS);
    expect(withoutIcons.length).toBeGreaterThan(0);
    // Budget exhaustion only strips the icon; the app stays listed.
    expect(apps.some((app) => app.name.startsWith("App "))).toBe(true);
  });

  it("never returns more than the protocol maximum", () => {
    const apps = parseWindowsAppCatalog(
      JSON.stringify(
        Array.from({ length: HOST_APPS_MAX + 20 }, (_, index) => ({
          name: `App ${index}`,
          target: `C:\\apps\\${index}.exe`,
        })),
      ),
    );
    expect(apps).toHaveLength(HOST_APPS_MAX);
  });
});

describe("hostAppId", () => {
  it("is stable across case and surrounding whitespace", () => {
    expect(hostAppId("C:\\Chrome\\chrome.exe")).toBe(hostAppId(" c:\\chrome\\CHROME.EXE "));
    expect(hostAppId("C:\\a.exe")).not.toBe(hostAppId("C:\\b.exe"));
  });
});

describe("readHostAppsCatalog", () => {
  it("reports unsupported on hosts that cannot enumerate applications", async () => {
    const runPowerShell = vi.fn();
    const catalog = await readHostAppsCatalog({ platform: "freebsd", runPowerShell });
    expect(catalog.supported).toBe(false);
    expect(catalog.reason).toBeTruthy();
    expect(catalog.apps).toEqual([]);
    expect(runPowerShell).not.toHaveBeenCalled();
  });

  it("enumerates once and serves the cached catalog until it expires", async () => {
    const runPowerShell = vi.fn(async () =>
      JSON.stringify([{ name: "Unity", target: "C:\\Unity\\Unity.exe", icon: PNG_ICON }]),
    );
    const first = await readHostAppsCatalog({ platform: "win32", runPowerShell });
    const second = await readHostAppsCatalog({ platform: "win32", runPowerShell });
    expect(first.supported).toBe(true);
    expect(first.apps).toHaveLength(1);
    expect(second.apps).toHaveLength(1);
    expect(runPowerShell).toHaveBeenCalledTimes(1);
  });

  it("does not cache a failed pass, so a retry runs again", async () => {
    const runPowerShell = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("powershell failed"))
      .mockResolvedValueOnce(
        JSON.stringify([{ name: "Chrome", target: "C:\\Chrome\\chrome.exe" }]),
      );
    const failed = await readHostAppsCatalog({ platform: "win32", runPowerShell });
    expect(failed.supported).toBe(false);
    expect(failed.reason).toBeTruthy();
    const retried = await readHostAppsCatalog({ platform: "win32", runPowerShell });
    expect(retried.supported).toBe(true);
    expect(retried.apps[0]?.name).toBe("Chrome");
  });

  it("shares one pass between concurrent callers", async () => {
    let resolvePass!: (value: string) => void;
    const runPowerShell = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolvePass = resolve;
        }),
    );
    const first = readHostAppsCatalog({ platform: "win32", runPowerShell });
    const second = readHostAppsCatalog({ platform: "win32", runPowerShell });
    resolvePass(JSON.stringify([{ name: "Unity", target: "C:\\Unity\\Unity.exe" }]));
    const [a, b] = await Promise.all([first, second]);
    expect(runPowerShell).toHaveBeenCalledTimes(1);
    expect(a.apps).toEqual(b.apps);
  });
});

describe("platform discovery", () => {
  it.each(["win32", "darwin", "linux"] as const)("advertises app browsing for %s", (platform) => {
    expect(supportsHostApps(platform)).toBe(true);
  });
  it("keeps unsupported platforms gated", () => {
    expect(supportsHostApps("freebsd")).toBe(false);
  });
  it.each(["darwin", "linux"] as const)(
    "caches successful %s discovery and retries failure",
    async (platform) => {
      const app = { id: "app-test", name: "Notes", target: "/apps/Notes" };
      const discover = vi
        .fn()
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockResolvedValue([app]);
      const runPowerShell = vi.fn();
      const options = { platform, discoverMac: discover, discoverLinux: discover, runPowerShell };
      expect((await readHostAppsCatalog(options)).supported).toBe(false);
      expect((await readHostAppsCatalog(options)).apps).toEqual([app]);
      expect((await readHostAppsCatalog(options)).apps).toEqual([app]);
      expect(discover).toHaveBeenCalledTimes(2);
      expect(runPowerShell).not.toHaveBeenCalled();
    },
  );
  it("keeps platform catalogs separate", async () => {
    const mac = { id: "mac", name: "Mac app", target: "/Applications/App.app" };
    const linux = { id: "linux", name: "Linux app", target: "/usr/share/applications/app.desktop" };
    expect(
      (await readHostAppsCatalog({ platform: "darwin", discoverMac: async () => [mac] })).apps,
    ).toEqual([mac]);
    expect(
      (await readHostAppsCatalog({ platform: "linux", discoverLinux: async () => [linux] })).apps,
    ).toEqual([linux]);
  });
});
