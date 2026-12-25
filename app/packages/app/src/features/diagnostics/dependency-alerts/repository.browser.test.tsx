import React, { act, createElement, type ElementType } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { DependencyAlertsSnapshot } from "@getpaseo/protocol/dependency-alerts";
import { useSessionStore } from "@/stores/session-store";
import { i18n } from "@/i18n/i18next";
import { RepositoryDependencyAlerts } from "./repository";

const fixture = vi.hoisted(() => ({
  client: { getDependencyAlerts: vi.fn() },
  append: vi.fn(),
  layoutState: { layoutByWorkspace: {} },
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({
      client: fixture.client,
      clientGeneration: 1,
      connectionEpoch: 1,
      connectionStatus: "online",
    }),
  }),
  isHostRuntimeConnected: () => true,
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: { getState: () => fixture.layoutState },
}));
vi.mock("@/features/app-development/app-preview", () => ({ attachAgentNote: fixture.append }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (Component: ElementType, mapping?: (theme: typeof lightTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof lightTheme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
  };
});

let root: Root | null = null;
let container: HTMLDivElement | null = null;
const host = "dependency-repository-host";
const snapshot: DependencyAlertsSnapshot = {
  repository: "example/project",
  fetchedAt: "2026-10-24T12:00:00Z",
  limited: false,
  alerts: [
    {
      number: 42,
      state: "open",
      severity: "high",
      package: "example-package",
      ecosystem: "npm",
      manifest: "package-lock.json",
      scope: "runtime",
      summary: "Check actual dependency use before choosing a fix.",
      advisory: "GHSA-abcd-1234-abcd",
      vulnerableRange: "<2.0.0",
      patchedVersion: "2.0.0",
      updatedAt: "2026-10-24T12:00:00Z",
    },
  ],
};
function permissions(owner: boolean) {
  useSessionStore.getState().updateSessionServerInfo(host, {
    serverId: host,
    hostname: null,
    version: null,
    features: { dependencyAlerts: true },
    permissions: owner ? ["daemon.manage", "workspace.read"] : ["workspace.read"],
  });
}
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  useSessionStore.getState().clearSession(host);
  fixture.client.getDependencyAlerts.mockReset();
  fixture.append.mockReset();
});

test("retains the edited repair draft across Owner denial without reading or appending", async () => {
  await page.viewport(1280, 900);
  fixture.client.getDependencyAlerts.mockResolvedValue(snapshot);
  fixture.append.mockImplementation(
    async (input: {
      isActive(): boolean;
      isTargetAllowed?(target: { kind: "draft"; draftId: string }): boolean;
    }) => input.isActive() && input.isTargetAllowed?.({ kind: "draft", draftId: "unsent" }),
  );
  const store = useSessionStore.getState();
  store.initializeSession(host, null, 1);
  store.setWorkspaces(
    host,
    new Map([
      [
        "workspace",
        {
          id: "workspace",
          projectId: "project",
          projectDisplayName: "Project",
          projectRootPath: "approved",
          workspaceDirectory: "approved",
          projectKind: "git",
          workspaceKind: "directory",
          name: "Workspace",
          status: "done",
          statusEnteredAt: null,
          createdAt: null,
          lastUserMessageAt: null,
          archivingAt: null,
          diffStat: null,
          scripts: [],
        },
      ],
    ]),
  );
  permissions(true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  act(() =>
    root!.render(
      <RepositoryDependencyAlerts serverId={host} workspaceId="workspace" cwd="approved" />,
    ),
  );
  expect(fixture.client.getDependencyAlerts).not.toHaveBeenCalled();
  const refresh = page.getByRole("button", { name: "Refresh alerts", exact: true });
  await refresh.click();
  await page
    .getByRole("option", { name: "Alert 42: example-package, High", exact: true })
    .or(page.getByRole("button", { name: "Alert 42: example-package, High", exact: true }))
    .click();
  await page.getByRole("button", { name: "Prepare repair draft", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Dependency repair draft", exact: true });
  await editor.fill("Keep my edited repair draft through permission changes.");
  const originalEditor = editor.element();
  const originalPanel = page.getByTestId("dependency-alerts").element();
  const refreshElement = refresh.element();
  const applyElement = page
    .getByRole("button", {
      name: "Add to conversation draft",
      exact: true,
    })
    .element();
  expect(fixture.client.getDependencyAlerts).toHaveBeenCalledTimes(2);
  expect(fixture.append).not.toHaveBeenCalled();

  act(() => permissions(false));
  await expect
    .element(
      page.getByText("Dependency alerts require Full Access to this computer and project.", {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(originalEditor).not.toBeVisible();
  await expect.element(originalPanel).not.toBeVisible();
  await expect.element(refreshElement).toBeDisabled();
  await expect.element(applyElement).toBeDisabled();
  // Even programmatic events against the retained hidden controls cannot read or append.
  act(() => {
    refreshElement.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    applyElement.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(fixture.client.getDependencyAlerts).toHaveBeenCalledTimes(2);
  expect(fixture.append).not.toHaveBeenCalled();

  act(() => permissions(true));
  await expect.element(editor).toBeVisible();
  await expect
    .element(editor)
    .toHaveValue("Keep my edited repair draft through permission changes.");
  expect(editor.element()).toBe(originalEditor);
  expect(fixture.client.getDependencyAlerts).toHaveBeenCalledTimes(2);
  expect(fixture.append).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Add to conversation draft", exact: true }).click();
  expect(fixture.client.getDependencyAlerts).toHaveBeenCalledTimes(3);
  expect(fixture.client.getDependencyAlerts).toHaveBeenLastCalledWith({
    workspaceId: "workspace",
    cwd: "approved",
  });
  expect(fixture.append).toHaveBeenCalledWith(
    expect.objectContaining({
      serverId: host,
      workspaceId: "workspace",
      text: "Keep my edited repair draft through permission changes.",
    }),
  );
});
