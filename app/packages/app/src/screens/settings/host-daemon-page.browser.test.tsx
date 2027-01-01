import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed(props: Record<string, unknown>) {
        return React.createElement(Component, { ...props, ...mapping?.(lightTheme) });
      },
  };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  useHosts: () => [{ serverId: "host", label: "Host" }],
  useHostRuntimeClient: () => ({}),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ connectionStatus: "online", activeConnection: null }),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: { serverInfo: { version: null, features: { terminalsSurviveRestart: true } } },
      },
    }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { updateWhenIdle: false },
    isLoading: false,
    patchConfig: async () => null,
  }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-is-local-daemon")>()),
  useIsLocalDaemon: () => false,
  useLocalDaemonServerId: () => null,
}));
vi.mock("expo-router/react-navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("expo-router/react-navigation")>()),
  useIsFocused: () => true,
}));
vi.mock("./host-wake-section", () => ({ HostWakeSection: () => null }));
vi.mock("@/features/remote-routes/public-links", () => ({
  PublicLinkMigrationNotice: () => null,
}));
vi.mock("@/features/host-presence/update-when-idle/setting-row", () => ({
  UpdateWhenIdleRow: () => <div data-testid="idle-row">Wait for agents</div>,
}));
vi.mock("react-i18next", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("react-i18next");
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const t = (key: string) =>
    key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en) ??
    key;
  return { ...actual, useTranslation: () => ({ t }) };
});

import { HostDaemonPage } from "./host-page";

let root: ReturnType<typeof createRegistriesRoot> | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

async function renderPage() {
  await page.viewport(900, 600);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () => root!.render(<HostDaemonPage serverId="host" />));
}

const box = (testId: string) =>
  container!.querySelector(`[data-testid="${testId}"]`)!.getBoundingClientRect();

test("the two restart buttons are named apart, titled, and equally wide", async () => {
  await renderPage();

  await expect.element(page.getByRole("button", { name: "Restart", exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Restart and close terminals", exact: true }))
    .toBeVisible();
  expect(container!.textContent).toContain("Restart and close terminals");
  expect(box("host-page-restart-close-terminals-button").width).toBe(
    box("host-page-restart-button").width,
  );
});

test("with no update to offer, the first card follows the status pills", async () => {
  const consoleError = vi.spyOn(console, "error");
  await renderPage();
  expect(consoleError).not.toHaveBeenCalledWith(
    expect.stringContaining("two children with the same key"),
    expect.anything(),
  );

  // One section gap below the pills; an empty update block would double it.
  const gap = box("idle-row").top - box("host-page-identity").bottom;
  expect(gap).toBeLessThan(32);
});
