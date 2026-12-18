import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { SettingsScrollProvider } from "./settings/settings-scroll";
import ProjectsScreen from "./projects-screen";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { localProjectIcons, localIconKey, projectIconDataUri } from "@/projects/local-icon-store";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const QueryWrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  connected: true,
  localServerId: "my-computer",
  saved: false,
  patchConfig: vi.fn(async (_patch: { autoArchiveAfterMerge: boolean }) => {}),
  scrollToSection: vi.fn(() => true),
  pickFiles: vi.fn(),
  setProjectIcon: vi.fn(async () => {}),
  toast: { show: vi.fn(), error: vi.fn() },
}));

vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("@/hooks/use-file-picker", () => ({
  useFilePicker: () => ({ pickFiles: fixture.pickFiles }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: fixture.localServerId }),
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => fixture.toast };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => ({
    projects: [
      {
        viewKey: "sample",
        projectName: "Example project",
        hosts: [
          {
            serverId: "host",
            projectId: "project",
            projectName: "Example project",
            repoRoot: "/example",
            workspaces: [],
          },
        ],
      },
    ],
    hostErrors: [],
    isLoading: false,
  }),
}));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    useTranslation: () => ({
      t: (key: string) => {
        const value = key
          .split(".")
          .reduce<unknown>(
            (node, part) =>
              node && typeof node === "object"
                ? (node as Record<string, unknown>)[part]
                : undefined,
            en,
          );
        return typeof value === "string" ? value : key;
      },
    }),
  };
});
vi.mock("@/projects/icons", async () => {
  const store = await import("@/projects/local-icon-store");
  return {
    useProjectIcons: () => {
      const icons = store.useLocalProjectIcons();
      return new Map([
        ["sample", store.projectIconDataUri(icons[store.localIconKey("host", "project")])],
      ]);
    },
  };
});
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ setProjectIcon: fixture.setProjectIcon }),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [{ serverId: "host" }],
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { autoArchiveAfterMerge: fixture.saved },
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const ReactModule = await import("react");
  const palettes = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, themedProps: (theme: Theme) => object) =>
      ReactModule.forwardRef((props, ref) =>
        ReactModule.createElement(Component, { ...themedProps(current()), ...props, ref }),
      ),
  };
});

afterEach(() => {
  cleanup();
  document.body.style.backgroundColor = "";
  document.body.style.padding = "";
  fixture.patchConfig.mockClear();
  fixture.scrollToSection.mockClear();
  fixture.connected = true;
  fixture.localServerId = "my-computer";
  fixture.saved = false;
});

const scrollController = { scrollToSection: fixture.scrollToSection };

test.each([390, 1280])(
  "Developer Projects retains the list and personal icons without host controls at %ipx",
  async (width) => {
    await page.viewport(width, 844);
    fixture.mode = "dark";
    fixture.localServerId = "host";
    await localProjectIcons.set("host", "project", null);
    const iconBytes = new Uint8Array(
      await (
        await fetch(new URL("../../assets/images/favicon-light.png", import.meta.url))
      ).arrayBuffer(),
    );
    fixture.pickFiles.mockResolvedValue([
      { fileName: "personal.png", readBytes: async () => iconBytes },
    ]);
    const view = render(<ProjectsScreen serverId="host" />, { wrapper: QueryWrapper });
    await expect.element(page.getByText("Example project", { exact: true })).toBeVisible();
    expect(view.queryByTestId("settings-projects-workspaces")).toBeNull();
    expect(view.queryByTestId("host-page-auto-archive-merged-workspaces-switch")).toBeNull();
    expect(view.getByTestId("project-row-sample").getAttribute("aria-disabled")).toBe("true");
    await page.getByRole("button", { name: "Icon for Example project" }).click();
    await expect
      .element(page.getByText("App icon on this computer", { exact: true }))
      .toBeVisible();
    await page.getByText("Choose app icon…", { exact: true }).click();
    await waitFor(() =>
      expect(localProjectIcons.getSnapshot()[localIconKey("host", "project")]).toBeDefined(),
    );
    expect(fixture.patchConfig).not.toHaveBeenCalled();
    expect(fixture.setProjectIcon).not.toHaveBeenCalled();
  },
);

test("Projects chooses, displays and resets a personal icon without mutating its remote host", async () => {
  await page.viewport(1280, 900);
  document.body.style.backgroundColor = darkTheme.colors.surface0;
  document.body.style.padding = "24px";
  await localProjectIcons.set("host", "project", null);
  const bytes = new Uint8Array(
    await (
      await fetch(new URL("../../assets/images/favicon-light.png", import.meta.url))
    ).arrayBuffer(),
  );
  fixture.pickFiles.mockResolvedValue([{ fileName: "icon.png", readBytes: async () => bytes }]);
  const view = render(
    <SettingsScrollProvider value={scrollController}>
      <ProjectsScreen canManageHost serverId="host" />
    </SettingsScrollProvider>,
    { wrapper: QueryWrapper },
  );
  await page.getByRole("button", { name: "Icon for Example project" }).click();
  await page.getByText("Choose app icon…", { exact: true }).click();
  await waitFor(() =>
    expect(localProjectIcons.getSnapshot()[localIconKey("host", "project")]).toBeDefined(),
  );
  const chosen = projectIconDataUri(
    localProjectIcons.getSnapshot()[localIconKey("host", "project")],
  );
  await expect
    .poll(() => view.container.querySelector<HTMLImageElement>("img")?.naturalWidth ?? 0)
    .toBeGreaterThan(0);
  expect(view.container.querySelector("img")?.src).toBe(chosen);
  expect(fixture.setProjectIcon).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Icon for Example project" }).click();
  await expect.element(page.getByText("Use original icon", { exact: true })).toBeVisible();
  // Reanimated schedules its entering keyframe after placement; let both frames commit.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await Promise.all(document.getAnimations().map((animation) => animation.finished));
  await expect
    .poll(() => document.getAnimations().some((animation) => animation.playState === "running"))
    .toBe(false);
  await expect
    .poll(() => {
      const menu = document.querySelector('[data-testid="project-icon-menu"]');
      return menu ? getComputedStyle(menu).opacity : "0";
    })
    .toBe("1");
  await page.screenshot({
    path: "../../../../../output/viewer-ui-20261003/icon-projects-menu.png",
  });
  await page.getByText("Use original icon", { exact: true }).click();
  await waitFor(() =>
    expect(localProjectIcons.getSnapshot()[localIconKey("host", "project")]).toBeUndefined(),
  );
  expect(view.container.querySelector("img")).toBeNull();
  expect(fixture.setProjectIcon).not.toHaveBeenCalled();
});

test.each([1280, 320])("Projects and Workspaces fit at %ipx in both themes", async (width) => {
  await page.viewport(width, 900);
  for (const mode of ["dark", "light"] as const) {
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.boxSizing = "border-box";
    container.style.padding = "16px";
    document.body.append(container);
    try {
      fixture.mode = mode;
      container.style.backgroundColor =
        mode === "dark" ? darkTheme.colors.surface0 : lightTheme.colors.surface0;
      const view = render(
        <SettingsScrollProvider value={scrollController}>
          <ProjectsScreen canManageHost serverId="host" />
        </SettingsScrollProvider>,
        { container, wrapper: QueryWrapper },
      );
      const section = await waitFor(() => view.getByTestId("settings-projects-workspaces"));
      expect(document.activeElement).not.toBe(section);
      expect(getComputedStyle(section).outlineWidth).toBe("0px");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      const listBounds = view.getByTestId("projects-list").getBoundingClientRect();
      expect(section.getBoundingClientRect().top - listBounds.bottom).toBeGreaterThanOrEqual(24);
      expect(section.textContent).toContain("Workspaces");
      expect(section.textContent).toContain("Archive merged PR workspaces");
      await page.screenshot({
        path: `../../../.vitest-screenshots/projects-workspaces-${mode}-${width}.png`,
        fullPage: false,
      });
      view.rerender(
        <SettingsScrollProvider value={scrollController}>
          <ProjectsScreen canManageHost serverId="host" revealWorkspaces />
        </SettingsScrollProvider>,
      );
      await waitFor(() => expect(document.activeElement).toBe(section));
      expect(fixture.scrollToSection).toHaveBeenCalledWith("workspaces", expect.any(Number));
      await waitFor(() => expect(getComputedStyle(section).outlineWidth).toBe("2px"));
      await page.screenshot({
        path: `../../../.vitest-screenshots/projects-workspaces-focused-${mode}-${width}.png`,
        fullPage: false,
      });
      fireEvent.pointerDown(section);
      await waitFor(() => expect(getComputedStyle(section).outlineWidth).toBe("0px"));
      if (mode === "dark") {
        fireEvent.click(view.getByTestId("host-page-auto-archive-merged-workspaces-switch"));
        expect(fixture.patchConfig).toHaveBeenCalledWith({ autoArchiveAfterMerge: true });
        view.rerender(
          <SettingsScrollProvider value={scrollController}>
            <ProjectsScreen canManageHost serverId="host" />
          </SettingsScrollProvider>,
        );
        const callsBeforeReturn = fixture.scrollToSection.mock.calls.length;
        view.rerender(
          <SettingsScrollProvider value={scrollController}>
            <ProjectsScreen canManageHost serverId="host" revealWorkspaces />
          </SettingsScrollProvider>,
        );
        await waitFor(() =>
          expect(fixture.scrollToSection.mock.calls.length).toBeGreaterThan(callsBeforeReturn),
        );
      }
      view.unmount();
    } finally {
      container.remove();
    }
  }
});
