import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import type { MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { ProviderUpdatesSettingsSection } from "./settings-section";

interface FixtureConfig {
  autoUpdateProviderClis?: boolean;
  autoUpdateProviderClisStatus?: {
    lastCheckedAt: string;
    result: "updated";
    checked: number;
    updated: string[];
    failures: never[];
  };
}

const fixture = vi.hoisted(() => ({
  supported: true,
  owner: true,
  config: null as FixtureConfig | null,
  patch: vi.fn<(patch: MutableDaemonConfigPatch) => Promise<FixtureConfig | undefined>>(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => fixture.supported,
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: false,
    patchConfig: fixture.patch,
  }),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : ["daemon.read"] },
        },
      },
    }),
}));

let root: Root;
let container: HTMLDivElement;
async function render() {
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <ProviderUpdatesSettingsSection serverId="host" />
      </I18nextProvider>,
    ),
  );
}
const toggle = () => page.getByRole("switch", { name: "Automatically update provider CLIs" });
const section = () => container.querySelector('[data-testid="provider-updates-settings"]');

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.supported = fixture.owner = true;
  fixture.config = { autoUpdateProviderClis: false };
  fixture.patch.mockReset().mockImplementation(async (patch) => {
    fixture.config = { ...fixture.config, ...(patch as FixtureConfig) };
    return fixture.config;
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

test("the owner turns automatic updates on and off", async () => {
  await render();
  await expect.element(toggle()).not.toBeChecked();
  await act(async () => toggle().click());
  expect(fixture.patch).toHaveBeenLastCalledWith({ autoUpdateProviderClis: true });
  await render();
  await expect.element(toggle()).toBeChecked();
});

test("says when it checks and shows the last result", async () => {
  fixture.config = {
    autoUpdateProviderClis: true,
    autoUpdateProviderClisStatus: {
      lastCheckedAt: "2026-12-22T10:00:00.000Z",
      result: "updated",
      checked: 1,
      updated: ["claude"],
      failures: [],
    },
  };
  await render();
  expect(container.textContent).toContain("every 5 hours");
  expect(container.textContent).toContain("Last checked");
  expect(container.textContent).toContain("Updated Claude Code.");
});

test("a failed save is reported", async () => {
  fixture.patch.mockRejectedValue(new Error("offline"));
  await render();
  await act(async () => toggle().click());
  expect(container.textContent).toContain("PROVIDER_AUTO_UPDATE_SAVE_FAILED");
});

test.each(["older host", "host without the setting", "non-owner"])("hidden for %s", async (who) => {
  if (who === "older host") fixture.supported = false;
  if (who === "host without the setting") fixture.config = {};
  if (who === "non-owner") fixture.owner = false;
  await render();
  expect(section()).toBeNull();
});
