import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import type { LocalPublishSnapshot } from "@getpaseo/protocol/local-publish";
import { LocalPublishPanel } from "./local-publish-panel";
import { WorkspacePreviewPicker } from "@/features/app-development/app-preview/targets/index";
import { i18n } from "@/i18n/i18next";

// Components read copy through the real i18n instance.
void i18n;

const fixture = vi.hoisted(() => ({
  mode: "light" as "dark" | "light",
  connected: true,
  width: 1280,
  snapshot: null as LocalPublishSnapshot | null,
  localPublish: vi.fn(),
  opened: vi.fn(),
  share: vi.fn(),
  closed: vi.fn(),
  canManage: true,
  buildsSupported: true,
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [],
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: {
          serverInfo: {
            features: {
              localPublish: fixture.buildsSupported,
              storePublish: true,
              storePublishWeb: true,
            },
            permissions: fixture.canManage ? ["publish.manage"] : [],
          },
        },
      },
    }),
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({
    projectId: "project",
    projectDisplayName: "Field Notes",
    scripts: [],
  }),
}));
vi.mock("@/features/app-development/app-preview/targets/panel", () => ({
  PreviewTargetsPanel: () => <div>Development views</div>,
}));
vi.mock("@/features/app-development/app-preview/targets/metadata", () => ({
  usePreviewTargetName: () => null,
  parsePreviewViewport: () => null,
}));
vi.mock("@/features/store-publishing/store-publish/saved-source", () => ({
  loadSavedPublishSource: async () => null,
  savePublishSource: async () => undefined,
}));
vi.mock("@/features/pairing/pair-device", () => ({
  useShareAppSheet: () => ({ canShare: true, openSheet: fixture.share, sheet: null }),
}));
vi.mock("@/features/app-development/app-preview/viewing/index", () => ({
  openStudioPreview: fixture.opened,
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  const responsive = (value: object): object =>
    Object.fromEntries(
      Object.entries(value).map(([name, style]) => {
        if (!style || typeof style !== "object") return [name, style];
        return [
          name,
          Object.fromEntries(
            Object.entries(style).map(([key, item]) => {
              if (
                !item ||
                typeof item !== "object" ||
                !("xs" in item || "sm" in item || "md" in item)
              )
                return [key, item];
              const entries = item as Record<string, unknown>;
              let selected = entries.xs;
              for (const [breakpoint, min] of [
                ["sm", 576],
                ["md", 720],
                ["lg", 1024],
                ["xl", 1440],
              ] as const)
                if (fixture.width >= min && breakpoint in item) selected = entries[breakpoint];
              return [key, selected];
            }),
          ),
        ];
      }),
    );
  const breakpoint = () => {
    if (fixture.width < 576) return "xs";
    if (fixture.width < 720) return "sm";
    return "md";
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: { themeName: fixture.mode, setTheme: () => undefined },
    withUnistyles: (Component: unknown) => Component,
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
      create: (factory: object | ((theme: Theme) => object)) => {
        const values = new Map<string, object>();
        return new Proxy(
          {},
          {
            get: (_target, key) => {
              const cached = values.get(`${fixture.mode}:${fixture.width}`);
              if (cached) return Reflect.get(cached, key);
              const resolved = responsive(
                typeof factory === "function" ? factory(current()) : factory,
              );
              values.set(`${fixture.mode}:${fixture.width}`, resolved);
              return Reflect.get(resolved, key);
            },
          },
        );
      },
    },
  };
});
const appName = "Field Notes for the international research and operations team";
function snapshot(): LocalPublishSnapshot {
  return {
    workspaceId: "workspace",
    revision: 4,
    suggestions: [],
    apps: [
      {
        config: {
          appId: "notes",
          name: appName,
          mode: "static",
          outputDirectory: "dist",
          buildCommand: { command: "npm", args: ["run", "build"] },
          cadence: { kind: "interval", minutes: 360 },
        },
        revision: 2,
        target: { workspaceId: "workspace", scriptName: "amble-local-publish:notes" },
        currentReleaseId: "r",
        history: [
          {
            releaseId: "r",
            createdAt: "2026-10-01T10:00:00.000Z",
            mode: "static",
            fileCount: 12,
            totalBytes: 32100,
          },
        ],
        lastBuild: {
          runId: "bad",
          status: "failed",
          startedAt: "2026-10-01T11:00:00.000Z",
          finishedAt: "2026-10-01T11:01:00.000Z",
          code: "LOCAL_PUBLISH_BUILD_FAILED",
        },
        serving: { state: "running", releaseId: "r" },
        automaticBuildsPaused: false,
        nextBuildAt: "2026-10-01T16:00:00.000Z",
      },
    ],
  };
}

/** The workspace header menu opens the sheet in the app; a plain button stands in for it here. */
function PreviewPickerHarness() {
  const [visible, setVisible] = React.useState(false);
  return (
    <>
      <button type="button" data-testid="open-preview-picker" onClick={() => setVisible(true)}>
        Open previews
      </button>
      <WorkspacePreviewPicker
        serverId="host"
        workspaceId="workspace"
        visible={visible}
        onVisibleChange={setVisible}
      />
    </>
  );
}

test.each([320, 1280])(
  "Previews retains built app drafts through source switching and dismissal at %ipx",
  async (width) => {
    fixture.width = width;
    fixture.connected = true;
    fixture.canManage = true;
    fixture.buildsSupported = true;
    fixture.mode = width === 320 ? "light" : "dark";
    fixture.snapshot = snapshot();
    fixture.localPublish.mockReset().mockResolvedValue({ snapshot: fixture.snapshot });
    fixture.opened.mockReset().mockResolvedValue(undefined);
    await page.viewport(width, 1100);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<PreviewPickerHarness />));
      await page.getByTestId("open-preview-picker").click();
      await expect
        .element(page.getByText("Built apps are recommended for faster viewing."))
        .toBeVisible();
      const tabs = [...document.querySelectorAll('[data-testid^="preview-source-"]')];
      expect(tabs[0]?.getAttribute("data-testid")).toBe("preview-source-builds");
      await expect
        .element(page.getByRole("button", { name: "Open app", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Open app", exact: true }))
        .toBeEnabled();
      await page.screenshot({
        path: `../../../../../../../output/viewer-app-choice-20261003/previews-builds-${width}.png`,
        fullPage: true,
      });
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: "Edit settings", exact: true }).click();
      const name = page.getByRole("textbox", { name: "App name", exact: true });
      await userEvent.fill(name, "Build draft retained across preview choices");
      await page.getByTestId("preview-source-development").click();
      await expect.element(page.getByText("Development views")).toBeVisible();
      await expect.element(page.getByTestId("local-publish-panel")).not.toBeVisible();
      await page.getByTestId("preview-source-builds").click();
      await expect.element(name).toHaveValue("Build draft retained across preview choices");
      await page.getByRole("button", { name: /close/i }).click();
      await expect.element(page.getByTestId("workspace-preview-picker-sheet")).not.toBeVisible();
      const inspections = fixture.localPublish.mock.calls.length;
      await page.getByTestId("open-preview-picker").click();
      await expect.element(name).toHaveValue("Build draft retained across preview choices");
      expect(
        fixture.localPublish.mock.calls.every(([input]) => input.operation === "inspect"),
      ).toBe(true);
      expect(fixture.localPublish.mock.calls.length).toBeGreaterThanOrEqual(inspections);
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.getByRole("button", { name: "Open app", exact: true }).click();
      await expect.poll(() => fixture.opened.mock.calls.length).toBe(1);
      expect(fixture.opened).toHaveBeenCalledWith(
        expect.objectContaining({
          remoteTarget: {
            serverId: "host",
            workspaceId: "workspace",
            scriptName: "amble-local-publish:notes",
          },
        }),
      );
      await expect.element(page.getByTestId("workspace-preview-picker-sheet")).not.toBeVisible();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each(["permission", "feature"])(
  "Previews omits built app management without the %s",
  async (missing) => {
    fixture.width = 1280;
    fixture.canManage = missing !== "permission";
    fixture.buildsSupported = missing !== "feature";
    fixture.localPublish.mockReset();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<PreviewPickerHarness />));
      await page.getByTestId("open-preview-picker").click();
      await expect.element(page.getByText("Development views")).toBeVisible();
      expect(document.querySelector('[data-testid="preview-source-builds"]')).toBeNull();
      expect(fixture.localPublish).not.toHaveBeenCalled();
    } finally {
      fixture.canManage = true;
      fixture.buildsSupported = true;
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
test.each([320, 360, 390, 1280])(
  "settled local build UI retains drafts and exact opening at %ipx",
  async (width) => {
    fixture.mode = width === 390 || width === 1280 ? "dark" : "light";
    fixture.connected = true;
    fixture.snapshot = snapshot();
    fixture.localPublish
      .mockReset()
      .mockImplementation(async () => ({ snapshot: fixture.snapshot }));
    fixture.opened.mockReset().mockResolvedValue(undefined);
    fixture.width = width;
    await page.viewport(width, 980);
    document.body.style.margin = "0";
    document.body.style.background = fixture.mode === "dark" ? "#09090b" : "#ffffff";
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const render = () =>
      root.render(
        <LocalPublishPanel
          serverId="host"
          workspaceId="workspace"
          workspaceKey="key"
          hostLabel="Research team's desktop computer"
          projectName="Field Notes"
          active
        />,
      );
    try {
      await act(async () => render());
      await expect
        .element(page.getByRole("button", { name: "Open app", exact: true }))
        .toBeVisible();
      expect(container.textContent).toContain("The current build remains available.");
      await userEvent.click(page.getByRole("button", { name: "Open app", exact: true }));
      expect(fixture.opened).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "",
          remoteTarget: {
            serverId: "host",
            workspaceId: "workspace",
            scriptName: "amble-local-publish:notes",
          },
        }),
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/local-publish-ui-20261001/running-failed-${fixture.mode}-${width}.png`,
        fullPage: true,
      });
      await userEvent.click(page.getByRole("button", { name: "Edit settings", exact: true }));
      await userEvent.fill(
        page.getByRole("textbox", { name: "App name", exact: true }),
        "My retained draft",
      );
      await userEvent.click(page.getByRole("button", { name: "Refresh", exact: true }));
      await expect
        .element(page.getByRole("textbox", { name: "App name", exact: true }))
        .toHaveValue("My retained draft");
      await expect
        .element(page.getByRole("textbox", { name: "App ID", exact: true }))
        .toHaveAttribute("readonly");
      await expect
        .element(page.getByTestId("local-publish-invocation"))
        .toHaveTextContent('Exact build invocation: executable "npm"; arguments ["run","build"]');
      await page.screenshot({
        path: `../../../../../../../output/local-publish-ui-20261001/settings-${fixture.mode}-${width}.png`,
        fullPage: true,
      });
      fixture.connected = false;
      await act(async () => render());
      await expect.element(page.getByText(/Offline · Last known state/)).toBeVisible();
      await page.screenshot({
        path: `../../../../../../../output/local-publish-ui-20261001/offline-${fixture.mode}-${width}.png`,
        fullPage: true,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test.each([
  { recipe: "static" as const, release: "files" as const },
  { recipe: "server" as const, release: "files" as const },
  { recipe: "files" as const, release: "static" as const },
])(
  "current $release release keeps its action after a $recipe recipe edit",
  async ({ recipe, release }) => {
    fixture.connected = true;
    fixture.width = 1280;
    fixture.snapshot = snapshot();
    const app = fixture.snapshot.apps[0];
    const common = {
      appId: "notes",
      name: appName,
      outputDirectory: "dist",
      cadence: { kind: "manual" as const },
    };
    app.config =
      recipe === "server"
        ? {
            ...common,
            mode: "server",
            startCommand: { command: "node", args: ["server.mjs", "{{port}}", "{{host}}"] },
          }
        : { ...common, mode: recipe };
    for (const entry of app.history) entry.mode = release;
    fixture.localPublish.mockReset().mockResolvedValue({ snapshot: fixture.snapshot, files: [] });
    fixture.opened.mockReset().mockResolvedValue(undefined);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <LocalPublishPanel
            serverId="host"
            workspaceId="workspace"
            workspaceKey="key"
            hostLabel="Host"
            projectName="Notes"
            active
          />,
        ),
      );
      const action = release === "files" ? "View files" : "Open app";
      await userEvent.click(page.getByRole("button", { name: action, exact: true }));
      if (release === "files") {
        await expect.element(page.getByText("No build files available.")).toBeVisible();
        expect(fixture.opened).not.toHaveBeenCalled();
      } else {
        expect(fixture.opened).toHaveBeenCalledWith(
          expect.objectContaining({
            remoteTarget: {
              serverId: "host",
              workspaceId: "workspace",
              scriptName: "amble-local-publish:notes",
            },
          }),
        );
      }
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("rollback to a files release keeps the future Website recipe and reveals View files", async () => {
  fixture.connected = true;
  fixture.width = 1280;
  fixture.snapshot = snapshot();
  fixture.snapshot.apps[0].history.push({
    ...fixture.snapshot.apps[0].history[0],
    releaseId: "old-files",
    mode: "files",
  });
  fixture.localPublish.mockReset().mockImplementation(async (input: { operation: string }) => {
    if (input.operation === "rollback") {
      fixture.snapshot!.revision++;
      fixture.snapshot!.apps[0].currentReleaseId = "old-files";
      fixture.snapshot!.apps[0].serving = { state: "running", releaseId: "old-files" };
    }
    return { snapshot: fixture.snapshot, files: [] };
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <LocalPublishPanel
          serverId="host"
          workspaceId="workspace"
          workspaceKey="key"
          hostLabel="Host"
          projectName="Notes"
          active
        />,
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Previous builds", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Use this build", exact: true }));
    await expect
      .element(page.getByRole("button", { name: "View files", exact: true }))
      .toBeVisible();
    expect(fixture.snapshot.apps[0].config.mode).toBe("static");
    expect(fixture.localPublish).toHaveBeenCalledWith({
      operation: "rollback",
      workspaceId: "workspace",
      appId: "notes",
      releaseId: "old-files",
    });
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test.each(["scope", "hide", "newer"] as const)(
  "a retired %s Open cannot close or report an error in the active sheet",
  async (retirement) => {
    fixture.connected = true;
    fixture.width = 1280;
    fixture.snapshot = snapshot();
    fixture.localPublish
      .mockReset()
      .mockImplementation(async () => ({ snapshot: fixture.snapshot }));
    fixture.closed.mockReset();
    let finish!: () => void;
    let fail!: (error: Error) => void;
    fixture.opened
      .mockReset()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            finish = resolve;
            fail = reject;
          }),
      )
      .mockResolvedValue(undefined);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const render = (workspaceId = "workspace", active = true) =>
      root.render(
        <LocalPublishPanel
          key={workspaceId}
          serverId="host"
          workspaceId={workspaceId}
          workspaceKey={workspaceId}
          hostLabel="Host"
          projectName={workspaceId}
          active={active}
          onOpened={fixture.closed}
        />,
      );
    try {
      await act(async () => render());
      await userEvent.click(page.getByRole("button", { name: "Open app", exact: true }));
      if (retirement === "scope") {
        fixture.snapshot = { ...snapshot(), workspaceId: "next-workspace" };
        await act(async () => render("next-workspace"));
        await expect
          .element(page.getByText(/Keep a built version of next-workspace/))
          .toBeVisible();
      } else if (retirement === "hide") {
        await act(async () => render("workspace", false));
        await act(async () => render());
      } else {
        await userEvent.click(page.getByRole("button", { name: "Open app", exact: true }));
        expect(fixture.closed).toHaveBeenCalledOnce();
      }
      await act(async () => finish());
      expect(fixture.closed).toHaveBeenCalledTimes(retirement === "newer" ? 1 : 0);
      // Repeat with a pending failure, then retire it by hiding the panel.
      fixture.opened.mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            fail = reject;
          }),
      );
      await userEvent.click(page.getByRole("button", { name: "Open app", exact: true }));
      const selected = retirement === "scope" ? "next-workspace" : "workspace";
      await act(async () => render(selected, false));
      await act(async () => render(selected));
      await act(async () => fail(new Error("late failure")));
      expect(container.textContent).not.toContain("Could not open this build");
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);
