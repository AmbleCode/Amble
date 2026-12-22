import { mkdirSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { discoverInstalledApps } from "./app-discovery.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];

function makeRoot(files: string[], dirs: string[] = []): string {
  const root = createTempDirSync("amble-apps-", { cleanup: "manual" });
  roots.push(root);
  for (const dir of dirs) mkdirSync(path.join(root, dir), { recursive: true });
  for (const file of files) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), "");
  }
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

describe("discoverInstalledApps", () => {
  it("lists macOS bundles by name, including one folder down, without opening bundles", async () => {
    const root = makeRoot(
      ["Notes.app/Contents/Helper.app/x"],
      ["Google Chrome.app", "Utilities/Terminal.app"],
    );
    const apps = await discoverInstalledApps({ platform: "darwin", roots: [root] });
    expect(apps).toEqual(["Google Chrome", "Notes", "Terminal"]);
  });

  it("lists Windows Start Menu shortcuts and drops uninstallers and readmes", async () => {
    const root = makeRoot([
      "Notepad++.lnk",
      "Git/Git Bash.lnk",
      "Git/Uninstall Git.lnk",
      "Tool/Readme.lnk",
      "notes.txt",
    ]);
    const apps = await discoverInstalledApps({ platform: "win32", roots: [root] });
    expect(apps).toEqual(["Git Bash", "Notepad++"]);
  });

  it("folds duplicate names that differ only by case and survives a missing folder", async () => {
    const root = makeRoot([], ["Safari.app", "SAFARI.app"]);
    const apps = await discoverInstalledApps({
      platform: "darwin",
      roots: [path.join(root, "does-not-exist"), root],
    });
    expect(apps).toHaveLength(1);
  });

  it("offers nothing on Linux, where launcher file names are identifiers", async () => {
    const root = makeRoot(["org.gnome.Calculator.desktop"]);
    await expect(discoverInstalledApps({ platform: "linux", roots: [root] })).resolves.toEqual([]);
  });
});
