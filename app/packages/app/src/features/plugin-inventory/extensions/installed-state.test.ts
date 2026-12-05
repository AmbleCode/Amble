import type { PluginListItem } from "@getpaseo/protocol/messages";
import { expect, test } from "vitest";
import { builtExtensions } from "./built-catalog";
import {
  hostPluginsNotice,
  INSTALLED_BADGES,
  installedAddonVersion,
  resolveAddonUpdate,
  resolveInstalledStatus,
  type HostPluginsState,
} from "./installed-state";

function plugin(overrides: Partial<PluginListItem>): PluginListItem {
  return { id: "video-editor", path: "/p", enabled: true, status: "running", ...overrides };
}
function ready(...plugins: PluginListItem[]): HostPluginsState {
  return { kind: "ready", plugins: new Map(plugins.map((item) => [item.id, item])) };
}

test("install state follows the computer's report and never guesses", () => {
  expect(resolveInstalledStatus(ready(plugin({})), "video-editor").kind).toBe("enabled");
  expect(
    resolveInstalledStatus(ready(plugin({ enabled: false, status: "disabled" })), "video-editor")
      .kind,
  ).toBe("disabled");
  expect(
    resolveInstalledStatus(ready(plugin({ status: "failed", error: "x" })), "video-editor").kind,
  ).toBe("failed");
  // A failed worker is not described as enabled merely because its switch is on.
  expect(
    resolveInstalledStatus(ready(plugin({ enabled: true, status: "failed" })), "video-editor").kind,
  ).toBe("failed");
  expect(resolveInstalledStatus(ready(plugin({ id: "other" })), "video-editor").kind).toBe(
    "not-installed",
  );
  expect(resolveInstalledStatus(ready(), "video-editor").kind).toBe("not-installed");
});

test("an unreadable computer yields no install claim, only one notice", () => {
  for (const kind of ["no-host", "loading", "offline", "unsupported", "unavailable"] as const) {
    const state = { kind } as HostPluginsState;
    expect(resolveInstalledStatus(state, "video-editor")).toEqual({ kind: "unknown" });
  }
  expect(INSTALLED_BADGES.unknown).toBeNull();
  expect(hostPluginsNotice({ kind: "no-host" })).toBeNull();
  expect(hostPluginsNotice({ kind: "loading" })).toBeNull();
  expect(hostPluginsNotice(ready())).toBeNull();
  for (const kind of ["offline", "unsupported", "unavailable"] as const) {
    expect(hostPluginsNotice({ kind })).toEqual(expect.any(String));
  }
});

test("badges name state in words, not only color", () => {
  expect(INSTALLED_BADGES.enabled?.label).toContain("Enabled");
  expect(INSTALLED_BADGES.disabled?.label).toContain("Disabled");
  expect(INSTALLED_BADGES.failed?.variant).toBe("error");
  expect(INSTALLED_BADGES["not-installed"]?.label).toBe("Not installed");
});

test("reads an installed add-on's version only from the host's release install folder", () => {
  const at = (path: string, source?: PluginListItem["source"]) =>
    installedAddonVersion(plugin({ id: "amble-teams", path, source }), "amble-teams");
  expect(at("/home/u/.amble/addons/amble-teams-0.1.0-preview.6-0a1b2c3d")).toBe("0.1.0-preview.6");
  expect(at("C:\\Users\\u\\.amble\\addons\\amble-teams-0.2.0-0a1b2c3d", "directory")).toBe("0.2.0");
  // Other installations are never offered an update from the catalogue.
  expect(at("/home/u/.amble/plugins/amble-teams")).toBeNull();
  expect(at("/home/u/src/amble-teams-0.1.0-0a1b2c3d")).toBeNull();
  expect(at("/home/u/.amble/addons/amble-teams-latest-0a1b2c3d")).toBeNull();
  expect(at("/home/u/.amble/addons/amble-teams-0.1.0-XYZ12345")).toBeNull();
  expect(at("/home/u/.amble/addons/amble-teams-0.1.0-0a1b2c3d", "git")).toBeNull();
  expect(
    installedAddonVersion(
      plugin({ id: "amble", path: "/h/addons/amble-teams-0.1.0-0a1b2c3d" }),
      "amble",
    ),
  ).toBeNull();
});

test("an update is available only for an older release install on a readable computer", () => {
  const installed = (path: string, overrides: Partial<PluginListItem> = {}) =>
    resolveInstalledStatus(ready(plugin({ id: "amble-teams", path, ...overrides })), "amble-teams");
  const old = "/h/.amble/addons/amble-teams-0.1.0-preview.6-0a1b2c3d";
  expect(resolveAddonUpdate(installed(old), "amble-teams", "0.1.0")).toEqual({
    installedVersion: "0.1.0-preview.6",
    version: "0.1.0",
  });
  // Turned off or failing still gets the offer; the person decides.
  expect(
    resolveAddonUpdate(
      installed(old, { enabled: false, status: "disabled" }),
      "amble-teams",
      "0.1.0",
    ),
  ).not.toBeNull();
  expect(resolveAddonUpdate(installed(old), "amble-teams", "0.1.0-preview.6")).toBeNull();
  expect(resolveAddonUpdate(installed(old), "amble-teams", "0.1.0-preview.5")).toBeNull();
  expect(
    resolveAddonUpdate(installed("/h/plugins/amble-teams"), "amble-teams", "9.0.0"),
  ).toBeNull();
  expect(
    resolveAddonUpdate(resolveInstalledStatus(ready(), "amble-teams"), "amble-teams", "9.0.0"),
  ).toBeNull();
  expect(resolveAddonUpdate({ kind: "unknown" }, "amble-teams", "9.0.0")).toBeNull();
});

test("a bundled add-on offers an update from the version its host reports", () => {
  const bundled = (overrides: Partial<PluginListItem>) =>
    resolveInstalledStatus(
      ready(
        plugin({
          id: "amble-design",
          path: "/Applications/Amble.app/Contents/Resources/addons/amble-design",
          source: "directory",
          ...overrides,
        }),
      ),
      "amble-design",
    );
  // The shipped copy has no version in its path; the host reports it.
  expect(resolveAddonUpdate(bundled({ addonVersion: "0.1.0" }), "amble-design", "0.2.0")).toEqual({
    installedVersion: "0.1.0",
    version: "0.2.0",
  });
  expect(
    resolveAddonUpdate(bundled({ addonVersion: "0.2.0" }), "amble-design", "0.2.0"),
  ).toBeNull();
  // A newer release install the host keeps is never offered an older catalogue version.
  expect(
    resolveAddonUpdate(bundled({ addonVersion: "0.3.0" }), "amble-design", "0.2.0"),
  ).toBeNull();
  // An older host does not report it, so nothing is offered for the shipped copy.
  expect(resolveAddonUpdate(bundled({}), "amble-design", "0.2.0")).toBeNull();
  expect(
    resolveAddonUpdate(bundled({ addonVersion: "not-a-version" }), "amble-design", "0.2.0"),
  ).toBeNull();
  for (const id of ["amble-design", "video-editor"]) {
    const entry = builtExtensions.find((candidate) => candidate.id === id)!;
    expect(entry.category).toBe("addon");
    expect(entry.status).not.toBe("held");
  }
});
