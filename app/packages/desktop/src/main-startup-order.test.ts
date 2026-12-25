import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// main.ts cannot be imported without Electron, so the cold-start ordering is pinned on the
// source of bootstrap(): what the first window needs comes first, background work after it.
const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "main.ts"), "utf8");
const start = source.indexOf("async function bootstrap(): Promise<void> {");
const end = source.indexOf("void runDesktopStartup(", start);
const bootstrap = source.slice(start, end);

function at(needle: string): number {
  const index = bootstrap.indexOf(needle);
  expect(index, `${needle} must be present in bootstrap()`).toBeGreaterThan(-1);
  return index;
}

describe("desktop cold-start ordering", () => {
  it("restores folder grants before anything else the window depends on", () => {
    expect(at("await folderGrants?.restore()")).toBeLessThan(
      at("createDesktopBrowserProfilesRuntime"),
    );
    expect(at("await folderGrants?.restore()")).toBeLessThan(at("registerDialogHandlers("));
  });

  it("opens the browser-profile catalog without blocking, and joins it before the first window", () => {
    expect(bootstrap).toContain(
      "browserProfilesRuntime = await features.browserProfiles.createDesktopBrowserProfilesRuntime",
    );
    const catalogStarts = at("const browserProfilesStarted = (async () => {");
    const joined = at("await browserProfilesStarted;");
    // Registration of the other IPC surfaces overlaps the catalog open.
    expect(catalogStarts).toBeLessThan(at("registerDaemonManager("));
    expect(catalogStarts).toBeLessThan(at("registerWindowManager("));
    expect(joined).toBeGreaterThan(at("registerDetachedPanels("));
    expect(joined).toBeLessThan(at("desktopWindowOwner.openPrimary("));
  });

  it("starts host-lock reporting, mDNS browsing and peer enrollment only after the first window", () => {
    const opened = at("desktopWindowOwner.openPrimary(");
    const deferred = at("startPostWindowServices(");
    expect(deferred).toBeGreaterThan(opened);
    // Each starter appears exactly once, inside the deferred list.
    for (const call of [
      "startHostLockStateReporting",
      "startNearbyBrowser()",
      "startDesktopManagerPeerEnrollment(",
    ]) {
      expect(bootstrap.split(call).length - 1, call).toBe(1);
      expect(at(call)).toBeGreaterThan(deferred);
    }
  });

  it("releases second-instance launches only after the window is shown", () => {
    expect(at("bootstrapIsComplete = true;")).toBeGreaterThan(
      at("desktopWindowOwner.openPrimary("),
    );
  });
});
