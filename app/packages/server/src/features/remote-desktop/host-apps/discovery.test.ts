import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HostAppsListResponseSchema, HOST_APPS_MAX } from "@getpaseo/protocol/host-apps";
import { discoverMacApps } from "./macos.js";
import { discoverLinuxApps, linuxApplicationRoots } from "./linux.js";
import { discoveredApp, METADATA_MAX_BYTES, readMetadata } from "./discovery-files.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let root: string;
beforeEach(async () => {
  root = await createTempDir("amble-app-discovery-", { cleanup: "manual" });
});
afterEach(async () => {
  await removeTempDir(root);
});
const signal = () => AbortSignal.timeout(10_000);

async function file(relative: string, contents: string): Promise<string> {
  const path = join(root, relative);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
  return path;
}

function desktop(name: string, extra = ""): string {
  return `[Desktop Entry]\nType=Application\nName=${name}\nExec=example %U\n${extra}`;
}

// Unix filesystem fixtures exercise symlinks and POSIX file modes on Mac/Linux.
describe.skipIf(process.platform === "win32")("Linux application discovery", () => {
  it("honors XDG roots and includes user/system Flatpak and Snap exports", () => {
    expect(
      linuxApplicationRoots(
        { XDG_DATA_HOME: "/custom", XDG_DATA_DIRS: "/one:relative:/two:/one" },
        "/users/me",
      ),
    ).toEqual([
      "/custom/applications",
      "/one/applications",
      "/two/applications",
      "/users/me/.local/share/flatpak/exports/share/applications",
      "/var/lib/flatpak/exports/share/applications",
      "/var/lib/snapd/desktop/applications",
    ]);
    expect(linuxApplicationRoots({ XDG_DATA_HOME: "relative" }, "/users/me").slice(0, 3)).toEqual([
      "/users/me/.local/share/applications",
      "/usr/local/share/applications",
      "/usr/share/applications",
    ]);
  });

  it("discovers localized apps, keeps wrapper apps distinct, and never executes Exec", async () => {
    const sentinel = join(root, "must-not-exist");
    await file(
      "apps/one.desktop",
      `[Desktop Entry]\nType=Application\nName=One\nName[fr]=Un\nExec=/usr/bin/flatpak run one; touch ${sentinel}\n[Desktop Action Ignore]\nName=Wrong\n`,
    );
    await file("apps/two.desktop", desktop("Two", "Exec=/usr/bin/flatpak run two\n"));
    await file(
      "apps/org.example/three.desktop",
      "[Desktop Entry]\nType=Application\nName=Three\\sApp\nDBusActivatable=true\n",
    );
    const apps = await discoverLinuxApps(signal(), {
      roots: [join(root, "apps")],
      env: { LANG: "fr_FR.UTF-8" },
    });
    expect(apps.map((app) => app.name)).toEqual(["Three App", "Two", "Un"]);
    expect(new Set(apps.map((app) => app.id)).size).toBe(3);
    expect(apps.find((app) => app.name === "Un")?.target).toBe(join(root, "apps/one.desktop"));
    await expect(readFile(sentinel)).rejects.toMatchObject({ code: "ENOENT" });
    expect(
      HostAppsListResponseSchema.safeParse({
        type: "host.apps.list.response",
        payload: { requestId: "test", supported: true, apps },
      }).success,
    ).toBe(true);
  });

  it("applies user overrides and hidden tombstones before system entries", async () => {
    await file("user/same.desktop", desktop("User version"));
    await file("system/same.desktop", desktop("System version"));
    await file("user/hide.desktop", "[Desktop Entry]\nHidden=true\n");
    await file("system/hide.desktop", desktop("Hidden system app"));
    const apps = await discoverLinuxApps(signal(), {
      roots: [join(root, "user"), join(root, "system")],
      env: {},
    });
    expect(apps.map((app) => app.name)).toEqual(["User version"]);
  });

  it("respects visibility, desktop environment and executable availability", async () => {
    const exe = await file("bin/existing", "unused");
    await chmod(exe, 0o755);
    for (const [name, extra] of Object.entries({
      hidden: "Hidden=true",
      noDisplay: "NoDisplay=true",
      terminal: "Terminal=true",
      kde: "OnlyShowIn=KDE;",
      gnome: "OnlyShowIn=GNOME;",
      excluded: "NotShowIn=GNOME;",
      missing: "TryExec=missing",
      present: "TryExec=existing",
      nonExecutable: "TryExec=plain",
    }))
      await file(`apps/${name}.desktop`, desktop(name, extra));
    await file("bin/plain", "unused");
    await file(
      "apps/link.desktop",
      "[Desktop Entry]\nType=Link\nName=Link\nURL=https://example.com\n",
    );
    await file("apps/bad.desktop", "not a desktop entry");
    await file("apps/large.desktop", "x".repeat(METADATA_MAX_BYTES + 1));
    const apps = await discoverLinuxApps(signal(), {
      roots: [join(root, "apps")],
      env: { XDG_CURRENT_DESKTOP: "GNOME", PATH: join(root, "bin") },
    });
    expect(apps.map((app) => app.name)).toEqual(["gnome", "present"]);
  });

  it("reads exported launcher symlinks without traversing directory cycles", async () => {
    const exported = await file("export/app.desktop", desktop("Exported app"));
    await mkdir(join(root, "apps"));
    await symlink(exported, join(root, "apps/exported.desktop"));
    await symlink(join(root, "apps"), join(root, "apps/loop"));
    await symlink(join(root, "missing"), join(root, "apps/broken.desktop"));
    const apps = await discoverLinuxApps(signal(), {
      roots: [join(root, "apps"), join(root, "absent")],
      env: {},
    });
    expect(apps.map((app) => app.name)).toEqual(["Exported app"]);
  });

  it("bounds the catalog and honors cancellation", async () => {
    await Promise.all(
      Array.from({ length: HOST_APPS_MAX + 5 }, (_, i) =>
        file(`apps/${i}.desktop`, desktop(`App ${i}`)),
      ),
    );
    expect(await discoverLinuxApps(signal(), { roots: [join(root, "apps")] })).toHaveLength(
      HOST_APPS_MAX,
    );
    await expect(
      discoverLinuxApps(AbortSignal.abort(), { roots: [join(root, "apps")] }),
    ).rejects.toBeDefined();
  });
});

describe.skipIf(process.platform === "win32")("Mac application discovery", () => {
  const readBundleInfo = async (path: string) => JSON.parse(await readFile(path, "utf8"));
  it("finds app bundles in subfolders, preserves spaced paths and deduplicates aliases", async () => {
    await file(
      "Applications/Notes.app/Contents/Info.plist",
      JSON.stringify({ CFBundleDisplayName: "My Notes", CFBundlePackageType: "APPL" }),
    );
    await file(
      "Applications/Utilities/Tool Box.app/Contents/Info.plist",
      JSON.stringify({ CFBundleName: "Tool Box" }),
    );
    await file(
      "Applications/Notes.app/Contents/Nested.app/Contents/Info.plist",
      JSON.stringify({ CFBundleName: "Internal helper" }),
    );
    await symlink(join(root, "Applications/Notes.app"), join(root, "Applications/Alias.app"));
    const apps = await discoverMacApps(signal(), {
      roots: [join(root, "Applications"), join(root, "missing")],
      readBundleInfo,
    });
    expect(apps.map((app) => app.name)).toEqual(["My Notes", "Tool Box"]);
    expect(apps[1]?.target).toBe(await realpath(join(root, "Applications/Utilities/Tool Box.app")));
  });

  it("uses bundle names as fallback and excludes background/non-application bundles", async () => {
    await file("apps/Fallback.app/Contents/Info.plist", "{}");
    await file(
      "apps/Background.app/Contents/Info.plist",
      JSON.stringify({ LSBackgroundOnly: true }),
    );
    await file(
      "apps/Plugin.app/Contents/Info.plist",
      JSON.stringify({ CFBundlePackageType: "BNDL" }),
    );
    const apps = await discoverMacApps(signal(), { roots: [join(root, "apps")], readBundleInfo });
    expect(apps.map((app) => app.name)).toEqual(["Fallback"]);
  });

  it.runIf(process.platform === "darwin")(
    "reads real binary and XML plists using the installed OS tool",
    async () => {
      const xml =
        '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleName</key><string>Native Fixture</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>';
      const binary = await file("apps/Binary.app/Contents/Info.plist", xml);
      await promisify(execFile)("/usr/bin/plutil", ["-convert", "binary1", binary]);
      await file("apps/XML.app/Contents/Info.plist", xml.replace("Native Fixture", "XML Fixture"));
      await file("apps/Broken.app/Contents/Info.plist", "broken");
      const apps = await discoverMacApps(signal(), { roots: [join(root, "apps")] });
      expect(apps.map((app) => app.name)).toEqual(["Native Fixture", "XML Fixture"]);
    },
  );
});

it("never truncates a target or conflates case-sensitive identities", () => {
  expect(discoveredApp("a", "A", "/" + "a".repeat(500))).toBeNull();
  expect(discoveredApp("a", "A", "/a")?.id).not.toBe(discoveredApp("A", "A", "/A")?.id);
});

it.skipIf(process.platform === "win32")("ignores non-regular and oversized metadata", async () => {
  expect(await readMetadata(root)).toBeNull();
  expect(await readMetadata(await file("large", "x".repeat(METADATA_MAX_BYTES + 1)))).toBeNull();
});
