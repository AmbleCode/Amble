import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { beforeEach, expect, test, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { page } from "vitest/browser";
import { PreviewTargetsPanel } from "./panel";
import { usePreviewSets } from "./store";
import { defaultPreviewSet, previewProjectKey } from "./model";
import { openProjectSettings } from "@/navigation/settings-navigation";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: <T,>(styles: T | ((value: typeof theme) => T)) =>
        typeof styles === "function" ? (styles as (value: typeof theme) => T)(theme) : styles,
    },
    useUnistyles: () => ({ theme, rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light" },
    withUnistyles: <T,>(component: T) => component,
  };
});

const fixture = vi.hoisted(() => ({
  local: true,
  open: vi.fn(),
  remoteOpen: vi.fn(),
  features: {} as Record<string, boolean>,
  client: {
    listWorkspaceScripts: vi.fn(),
    startWorkspaceScript: vi.fn(),
    listStreamApps: vi.fn(async (): Promise<{ sources: StreamSource[] }> => ({ sources: [] })),
    getDesktopStatus: vi.fn(async () => ({
      availability: { available: false, protocol: null, reason: "not-configured" },
    })),
  },
  workspace: {
    projectId: "project-a",
    scripts: [
      {
        scriptName: "preview",
        type: "service",
        lifecycle: "running",
        health: "healthy",
        port: 4173,
        hostname: "localhost",
      },
    ] as WorkspaceScriptPayload[],
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ activeConnection: null }),
}));
vi.mock("@/features/remote-desktop/whole-desktop", async () => {
  const { DesktopEntry } = await import("@/features/remote-desktop/whole-desktop/entry");
  return { DesktopEntry };
});
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) => fixture.features[feature] === true,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => fixture.local,
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => fixture.local,
  useLocalDaemonServerId: () => null,
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), dismissTo: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => fixture.workspace,
  useWorkspaceStructure: () => ({ projects: [] }),
}));
vi.mock("./open", () => ({
  usePreviewTargetOpener: () => fixture.open,
  usePreviewTargetStarter: () => () => null,
  useRemoteAppOpener: () => fixture.remoteOpen,
}));
vi.mock("../terminal-placement", () => ({ revealPreviewTerminal: vi.fn() }));
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (
        styles: object | ((theme: typeof darkTheme, rt: { breakpoint: string }) => object),
      ) => (typeof styles === "function" ? styles(darkTheme, { breakpoint: "md" }) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof darkTheme, rt: { breakpoint: string }) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme, { breakpoint: "md" }),
        });
      },
  };
});

beforeEach(() => {
  fixture.local = true;
  fixture.features = {};
  fixture.workspace.scripts = fixture.workspace.scripts.slice(0, 1);
  fixture.client.listStreamApps.mockClear();
  fixture.client.getDesktopStatus.mockClear();
});

test.each([320, 390])(
  "preview picker runs a set and saves a custom entry at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    fixture.client.listWorkspaceScripts.mockResolvedValue({ scripts: fixture.workspace.scripts });
    fixture.open.mockResolvedValue(undefined);
    await page.viewport(width, 900);
    document.body.style.margin = "0";
    await usePreviewSets.persist.rehydrate();
    usePreviewSets.setState({ byProject: {} });
    const container = document.createElement("div");
    container.style.padding = "12px";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const props = { serverId: "host-a", workspaceId: "workspace-a", active: true };
    try {
      await act(async () => root.render(<PreviewTargetsPanel {...props} />));
      await page.getByRole("button", { name: "Run set", exact: true }).click();
      await expect.poll(() => fixture.open.mock.calls.length).toBe(2);
      expect(fixture.open.mock.calls.map(([target]) => target.viewport.width)).toEqual([390, 1366]);
      expect(fixture.client.startWorkspaceScript).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "New set", exact: true }).click();
      const save = page.getByRole("button", { name: "Save set", exact: true }).element();
      for (const label of [
        "Preview set name",
        "Preview 1 name",
        "Preview 1 width",
        "Preview 1 height",
      ]) {
        const field = page.getByRole("textbox", { name: label, exact: true }).element();
        expect(field.parentElement!.getBoundingClientRect().height).toBe(
          save.getBoundingClientRect().height,
        );
      }
      await page.screenshot({
        path: `../../../../../../../../output/preview-size-consistency-20261017/editor-${width}.png`,
      });
      await page
        .getByRole("textbox", { name: "Preview set name", exact: true })
        .fill("Review layouts");
      await page.getByRole("textbox", { name: "Preview 1 name", exact: true }).fill("Tablet");
      await page.getByRole("textbox", { name: "Preview 1 width", exact: true }).fill("820");
      await page.getByRole("button", { name: "Save set", exact: true }).click();
      await expect.element(page.getByText("Tablet", { exact: true })).toBeVisible();
      const saved = usePreviewSets.getState().byProject[previewProjectKey("host-a", "project-a")];
      expect(saved.sets).toHaveLength(2);
      expect(saved.sets[1].targets[0]).toMatchObject({
        name: "Tablet",
        scriptName: "preview",
        viewport: { width: 820, height: 768 },
      });
      expect(
        usePreviewSets.getState().byProject[previewProjectKey("host-b", "project-a")],
      ).toBeUndefined();
      await act(async () => root.render(<PreviewTargetsPanel {...props} active={false} />));
      await act(async () => root.render(<PreviewTargetsPanel {...props} />));
      await expect.element(page.getByText("Tablet", { exact: true })).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("Edit command opens the project's command editor", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  await page.viewport(390, 900);
  await usePreviewSets.persist.rehydrate();
  usePreviewSets.setState({ byProject: {} });
  fixture.client.listWorkspaceScripts.mockResolvedValue({ scripts: fixture.workspace.scripts });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<PreviewTargetsPanel serverId="host-a" workspaceId="workspace-a" active />),
    );
    await page.getByRole("button", { name: "Edit set", exact: true }).click();
    await page.getByTestId("preview-target-edit-command-0").click();
    expect(openProjectSettings).toHaveBeenCalledWith("host-a", "project-a");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([true, false])(
  "host/client targets preserve their roles when local is %s",
  async (local) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    fixture.local = local;
    await page.viewport(390, 900);
    await usePreviewSets.persist.rehydrate();
    usePreviewSets.setState({ byProject: {} });
    // An unedited saved set from before native targets existed must pick up the fix.
    const legacy = defaultPreviewSet(fixture.workspace.scripts)!;
    usePreviewSets.getState().save(previewProjectKey("host-a", "project-a"), legacy);
    fixture.workspace.scripts.push({
      ...fixture.workspace.scripts[0],
      scriptName: "desktop",
      type: "script",
      lifecycle: "stopped",
      health: null,
      port: null,
    });
    fixture.client.listWorkspaceScripts.mockResolvedValue({ scripts: fixture.workspace.scripts });
    fixture.client.startWorkspaceScript.mockResolvedValue({ terminalId: "desktop-terminal" });
    fixture.open.mockResolvedValue(undefined);
    const container = document.createElement("div");
    container.style.padding = "12px";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(<PreviewTargetsPanel serverId="host-a" workspaceId="workspace-a" active />),
      );
      const desktopButton = page.getByRole("button", { name: "Run Desktop", exact: true });
      if (local) await expect.element(desktopButton).toBeEnabled();
      else await expect.element(desktopButton).toBeDisabled();
      await page.getByRole("button", { name: "Run set", exact: true }).click();
      await expect.poll(() => fixture.open.mock.calls.length).toBe(1);
      expect(fixture.open.mock.lastCall?.[0]).toMatchObject({
        name: "Mobile",
        scriptName: "preview",
      });
      if (local) {
        await expect.poll(() => fixture.client.startWorkspaceScript.mock.calls.length).toBe(1);
        expect(fixture.client.startWorkspaceScript).toHaveBeenCalledWith("workspace-a", "desktop");
      } else expect(fixture.client.startWorkspaceScript).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Edit set", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Desktop command (desktop)", exact: true }))
        .toBeVisible();
      expect(container.querySelector('[aria-label="Preview 1 width"]')).toBeNull();
      await page.getByRole("button", { name: "View type (Desktop app)", exact: true }).click();
      await page.getByRole("button", { name: "Browser app", exact: true }).click();
      await page.getByRole("textbox", { name: "Preview 1 width", exact: true }).fill("1280");
      await page.getByRole("button", { name: "Save set", exact: true }).click();
      expect(
        usePreviewSets.getState().byProject[previewProjectKey("host-a", "project-a")].sets[0]
          .targets[0],
      ).toMatchObject({ runtime: "browser", scriptName: "preview", viewport: { width: 1280 } });
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("offers the host's configured apps beside the preview sets", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.features.streamRemoteApp = true;
  fixture.client.listStreamApps.mockResolvedValue({
    sources: [{ sourceId: "notes", kind: "file", title: "Notes" }],
  });
  await page.viewport(390, 900);
  await usePreviewSets.persist.rehydrate();
  usePreviewSets.setState({ byProject: {} });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<PreviewTargetsPanel serverId="host-a" workspaceId="workspace-a" active />),
    );
    await expect.element(page.getByText("Notes")).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("offers a remote desktop entry that explains an unsupported host", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  await page.viewport(390, 900);
  await usePreviewSets.persist.rehydrate();
  usePreviewSets.setState({ byProject: {} });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<PreviewTargetsPanel serverId="host-a" workspaceId="workspace-a" active />),
    );
    expect(container.querySelector('[data-testid="remote-desktop-section"]')).not.toBeNull();
    await expect.element(page.getByText(/isn't available on this computer's host/)).toBeVisible();
    expect(page.getByLabelText("Start Remote Desktop").elements()).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
