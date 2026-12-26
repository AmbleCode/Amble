import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { PreviewIdleSettingsSection } from "./settings";
import * as i18n from "@/i18n/i18next";

const state = vi.hoisted(() => ({
  config: { previewIdle: { localMinutes: 120, relayMinutes: 30 } } as {
    previewIdle?: { localMinutes: number; relayMinutes: number };
  },
  connected: true,
  owner: true,
  patch: vi.fn(),
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: state.config, isLoading: false, patchConfig: state.patch }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => state.connected,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (
    selector: (value: {
      sessions: Record<string, { serverInfo: { permissions: string[] } }>;
    }) => unknown,
  ) =>
    selector({
      sessions: { computer: { serverInfo: { permissions: state.owner ? ["daemon.manage"] : [] } } },
    }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});
beforeAll(() => expect(i18n).toBeTypeOf("object"));
let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.restoreAllMocks();
});
async function mount(width = 390) {
  await page.viewport(width, 844);
  state.config = { previewIdle: { localMinutes: 120, relayMinutes: 30 } };
  state.connected = true;
  state.owner = true;
  state.patch.mockReset();
  state.patch.mockImplementation(async (patch: { previewIdle: Record<string, number> }) => {
    state.config = { previewIdle: { ...state.config.previewIdle!, ...patch.previewIdle } };
    return state.config;
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () =>
    root?.render(
      <PreviewIdleSettingsSection
        serverId="computer"
        computerName="Studio computer with a long name"
      />,
    ),
  );
}

for (const width of [390, 1200]) {
  test(`General Preview uses the requested menu and persists Never at ${width}px`, async () => {
    await mount(width);
    const lan = page.getByRole("button", { name: "LAN idle time limit: 2 hours" });
    await expect.element(lan).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Relay idle time limit: 30 minutes" }))
      .toBeVisible();
    await lan.click();
    for (const label of [
      "5 minutes",
      "10 minutes",
      "15 minutes",
      "20 minutes",
      "25 minutes",
      "30 minutes",
      "45 minutes",
      "1 hour",
      "2 hours",
      "3 hours",
      "4 hours",
      "5 hours",
      "Never",
    ]) {
      expect(document.body.textContent).toContain(label);
    }
    await page.getByRole("menuitem", { name: "Never", exact: true }).click();
    await expect
      .poll(() => state.patch.mock.calls)
      .toEqual([[{ previewIdle: { localMinutes: 0 } }]]);
    await expect
      .element(page.getByRole("button", { name: "LAN idle time limit: Never" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Relay idle time limit: 30 minutes" }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../output/preview-idle-settings-20261017/general-${width}.png`,
    });
  });
}

test("failed save retains the current value and offers a concrete retry", async () => {
  await mount();
  state.patch.mockRejectedValue(new Error("unavailable"));
  await page.getByRole("button", { name: "LAN idle time limit: 2 hours" }).click();
  await page.getByRole("menuitem", { name: "Never", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Could not save Preview time limits");
  await expect
    .element(page.getByRole("button", { name: "LAN idle time limit: 2 hours" }))
    .toBeVisible();
});

test.each(["old-host", "disconnected", "developer"])(
  "%s explains why settings cannot be saved",
  async (reason) => {
    await mount();
    if (reason === "old-host") state.config = {};
    if (reason === "disconnected") state.connected = false;
    if (reason === "developer") state.owner = false;
    await act(async () =>
      root?.render(
        <PreviewIdleSettingsSection
          serverId="computer"
          computerName="Studio computer with a long name"
        />,
      ),
    );
    const lan = page.getByRole("button", { name: "LAN idle time limit: 2 hours" });
    await expect.element(lan).toBeDisabled();
    expect(state.patch).not.toHaveBeenCalled();
    expect(container?.textContent).toContain(
      reason === "old-host"
        ? "Update Amble"
        : reason === "disconnected"
          ? "Connect to"
          : "Only people with Full Access",
    );
  },
);
