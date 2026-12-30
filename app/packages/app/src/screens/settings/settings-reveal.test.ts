import { beforeEach, expect, test, vi } from "vitest";
import {
  clearSettingsReveal,
  getSettingsReveal,
  requestSettingsReveal,
  settingsSearchRevealRequest,
  subscribeSettingsReveal,
} from "./settings-reveal";

beforeEach(() => {
  clearSettingsReveal();
});

test("assigns monotonic ids and notifies subscribers on request and clear", () => {
  const listener = vi.fn();
  const unsubscribe = subscribeSettingsReveal(listener);
  const first = requestSettingsReveal({
    kind: "app",
    section: "appearance",
    anchor: "settings-appearance-fonts",
  });
  const second = requestSettingsReveal({
    kind: "app",
    section: "appearance",
    anchor: "settings-appearance-visual",
  });
  expect(second.id).toBe(first.id + 1);
  expect(getSettingsReveal()?.id).toBe(second.id);
  expect(listener).toHaveBeenCalledTimes(2);
  clearSettingsReveal(second.id);
  expect(getSettingsReveal()).toBeNull();
  expect(listener).toHaveBeenCalledTimes(3);
  unsubscribe();
});

test("a stale owner cannot clear a newer request", () => {
  const first = requestSettingsReveal({ kind: "app", section: "appearance", anchor: "a" });
  const second = requestSettingsReveal({
    kind: "host-section",
    section: "providers",
    serverId: "remote-1",
  });
  clearSettingsReveal(first.id);
  expect(getSettingsReveal()?.id).toBe(second.id);
  clearSettingsReveal(second.id);
  expect(getSettingsReveal()).toBeNull();
});

test("an unconditional clear cancels regardless of id", () => {
  requestSettingsReveal({ kind: "app", section: "appearance" });
  clearSettingsReveal();
  expect(getSettingsReveal()).toBeNull();
});

test("a newer request replaces the previous one and keeps the host scope", () => {
  requestSettingsReveal({
    kind: "app",
    section: "appearance",
    anchor: "settings-appearance-fonts",
  });
  const current = requestSettingsReveal({
    kind: "host-section",
    section: "providers",
    serverId: "remote-1",
    labelText: "Providers",
  });
  expect(getSettingsReveal()).toEqual({
    id: current.id,
    kind: "host-section",
    section: "providers",
    serverId: "remote-1",
    labelText: "Providers",
  });
});

test("a tab label match requests anchored focus even without matched row copy", () => {
  expect(
    settingsSearchRevealRequest({
      kind: "host-section",
      id: "omniroute",
      serverId: "host",
      label: "Routing",
      anchor: "ai-agents-panel-routing",
    }),
  ).toEqual({
    kind: "host-section",
    section: "omniroute",
    serverId: "host",
    labelText: "Routing",
    anchor: "ai-agents-panel-routing",
  });
  expect(
    settingsSearchRevealRequest({
      kind: "app",
      id: "appearance",
      label: "Appearance",
      matchText: "Sidebar",
      anchor: "settings-appearance-sidebar",
    }),
  ).toMatchObject({
    section: "appearance",
    labelText: "Sidebar",
    anchor: "settings-appearance-sidebar",
  });
  // Legacy Appearance sidebar anchors resolve to the standalone Sidebar section.
  expect(
    requestSettingsReveal({
      kind: "app",
      section: "appearance",
      anchor: "settings-appearance-sidebar",
    }),
  ).toMatchObject({ section: "sidebar", anchor: "settings-sidebar-nav" });
  expect(
    settingsSearchRevealRequest({ kind: "host", id: "host", serverId: "host", label: "Studio" }),
  ).toBeNull();
});

test("a saved-tools reveal that names Tools & prompts lands on the MCP tab", () => {
  for (const section of ["tools", "amble-tools"]) {
    const intent = requestSettingsReveal({
      kind: "host-section",
      section,
      serverId: "s1",
      anchor: "mcp-tools-add",
    });
    expect(intent).toMatchObject({ section: "mcp", anchor: "mcp-tools-add", serverId: "s1" });
  }
  // Unrelated Tools & prompts controls stay on their page.
  expect(
    requestSettingsReveal({
      kind: "host-section",
      section: "tools",
      serverId: "s1",
      anchor: "host-page-tools-row",
    }),
  ).toMatchObject({ section: "tools" });
});

test("legacy permission reveals follow their rows without changing the selected computer", () => {
  for (const section of ["tools", "amble-tools", "permissions"]) {
    expect(
      requestSettingsReveal({
        kind: "host-section",
        section,
        serverId: "remote-computer",
        anchor: "host-remote-access-models",
      }),
    ).toMatchObject({
      section: "devices",
      serverId: "remote-computer",
      anchor: "host-remote-access-models",
    });
  }
  for (const section of ["daemon", "host"]) {
    for (const anchor of ["host-wake-setup-toggle", "host-options-settings"]) {
      expect(
        requestSettingsReveal({
          kind: "host-section",
          section,
          serverId: "remote-computer",
          anchor,
        }),
      ).toMatchObject({ section: "permissions", anchor, serverId: "remote-computer" });
    }
  }
});
