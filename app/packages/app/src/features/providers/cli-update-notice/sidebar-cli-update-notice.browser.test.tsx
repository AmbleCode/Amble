import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { SidebarCliUpdateNotice } from "./sidebar-cli-update-notice";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({
  dark: true,
  reduced: false,
  phase: null as "installing" | "activating" | "installed" | "error" | null,
  updated: false,
  finishStart: null as null | (() => void),
  client: {
    providerInstallStatus: async (inspect: boolean) => ({
      recipes: [
        {
          id: "codex",
          label: "Codex",
          version: "0.154.0",
          ...(inspect
            ? {
                installedVersion: fixture.updated ? "0.154.0" : "0.100.0",
                source: fixture.updated ? "managed" : "system",
                updateAvailable: !fixture.updated,
              }
            : {}),
        },
      ],
      job: fixture.phase
        ? {
            providerId: "codex",
            serverId: "host",
            phase: fixture.phase,
            message:
              fixture.phase === "error"
                ? "The installed version did not match. Try the update again."
                : "Installing Node.js and npm…",
            code: null,
          }
        : null,
    }),
    providerInstallStart: async () => {
      await new Promise<void>((resolve) => {
        fixture.finishStart = resolve;
      });
      fixture.phase = "installing";
      return fixture.client.providerInstallStatus(false);
    },
    providerInstallCancel: async () => {
      fixture.phase = "error";
      return fixture.client.providerInstallStatus(false);
    },
  },
  refresh: async () => {},
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {} },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ serverId: "host" }],
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useActiveWorkspaceSelection: () => ({ serverId: "host" }),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } } }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ refresh: fixture.refresh }),
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => true }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => fixture.reduced }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const palettes = await import("@/styles/theme");
  const theme = () => (fixture.dark ? palettes.darkTheme : palettes.lightTheme);
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (factory: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        typeof factory === "function"
          ? new Proxy({}, { get: (_target, key) => factory(theme())[String(key)] })
          : factory,
    },
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    withUnistyles: (Component: React.ElementType) => Component,
  };
});

test.each([280, 360])("CLI update notice fits a %ipx dark sidebar", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 700);
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.background = darkTheme.colors.surface0;
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SidebarCliUpdateNotice />));
    await expect.element(page.getByText("Codex update available")).toBeVisible();
    await expect
      .element(page.getByText("Installed 0.100.0; Amble supports v0.154.0."))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Update now" })).toBeVisible();
    expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/cli-update-notice-${width}.png`,
      element: container,
    });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([
  { width: 280, dark: true, reduced: false },
  { width: 360, dark: true, reduced: true },
  { width: 280, dark: false, reduced: true },
  { width: 360, dark: false, reduced: false },
])(
  "update remains visible through completion at $width px, dark=$dark reduced=$reduced",
  async ({ width, dark, reduced }) => {
    fixture.dark = dark;
    fixture.reduced = reduced;
    fixture.phase = null;
    fixture.updated = false;
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 700);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.background = (dark ? darkTheme : lightTheme).colors.surface0;
    document.body.append(container);
    const root = createRoot(container);
    const capture = async (stage: string) => {
      expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
      await page.screenshot({
        path: `../../../../../../output/cli-update-progress-20261018/${dark ? "dark" : "light"}-${width}-${stage}.png`,
        element: container,
      });
    };
    try {
      await act(async () => root.render(<SidebarCliUpdateNotice />));
      await expect.element(page.getByRole("button", { name: "Update now" })).toBeVisible();
      await page.getByRole("button", { name: "Update now" }).click();
      await expect.element(page.getByText("Starting CLI update…")).toBeVisible();
      await expect.element(page.getByRole("progressbar", { name: "Updating Codex" })).toBeVisible();
      expect(container.querySelector('[role="progressbar"]')?.hasAttribute("aria-valuenow")).toBe(
        false,
      );
      await capture("starting");
      await act(async () => fixture.finishStart?.());
      await expect.element(page.getByText("Installing Node.js and npm…")).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Cancel" })).toBeVisible();
      await capture("installing");
      fixture.phase = "activating";
      await expect.element(page.getByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
      await expect.element(page.getByRole("progressbar")).toBeVisible();
      fixture.phase = "installed";
      fixture.updated = true;
      await expect.element(page.getByText("Codex updated")).toBeVisible();
      await expect
        .element(page.getByText("Verified v0.154.0. New agent sessions will use this version."))
        .toBeVisible();
      await expect.element(page.getByRole("progressbar")).not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Update now" }))
        .not.toBeInTheDocument();
      await capture("complete");
      await page.getByTestId("sidebar-cli-update-notice-dismiss").click();
      await expect.element(page.getByText("Codex updated")).not.toBeInTheDocument();
    } finally {
      act(() => root.unmount());
      container.remove();
      fixture.phase = null;
      fixture.updated = false;
      fixture.dark = true;
      vi.unstubAllGlobals();
    }
  },
);
