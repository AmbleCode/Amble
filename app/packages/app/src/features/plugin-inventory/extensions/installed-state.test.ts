import type { PluginListItem } from "@getpaseo/protocol/messages";
import { expect, test } from "vitest";
import {
  hostPluginsNotice,
  INSTALLED_BADGES,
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
