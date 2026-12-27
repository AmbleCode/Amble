import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { SettingsScrollProvider } from "./settings/settings-scroll";
import ProjectsScreen from "./projects-screen";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readIconUpload } from "@/projects/icon-choice";
import { localProjectIcons, projectIconDataUri } from "@/projects/local-icon-store";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const QueryWrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  connected: true,
  localServerId: "my-computer",
  pickFiles: vi.fn(),
  setProjectIcon: vi.fn(async () => {}),
  toast: { show: vi.fn(), error: vi.fn() },
}));

vi.mock("@/hooks/use-file-picker", () => ({
  useFilePicker: () => ({ pickFiles: fixture.pickFiles }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => fixture.localServerId,
  useIsLocalDaemon: (serverId: string) => serverId === fixture.localServerId,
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
vi.mock("react-i18next", async (importOriginal) => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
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
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => ({ setProjectIcon: fixture.setProjectIcon }),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [{ serverId: "host" }],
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
    withUnistyles: (Component: React.ElementType, themedProps?: (theme: Theme) => object) =>
      ReactModule.forwardRef((props, ref) =>
        ReactModule.createElement(Component, { ...themedProps?.(current()), ...props, ref }),
      ),
  };
});

afterEach(() => {
  cleanup();
  document.body.style.backgroundColor = "";
  document.body.style.padding = "";
  fixture.connected = true;
  fixture.localServerId = "my-computer";
});

const scrollController = { scrollToSection: () => true };

test.each([390, 1280])(
  "Developer Projects retains the list without host controls or a row menu at %ipx",
  async (width) => {
    await page.viewport(width, 844);
    fixture.mode = "dark";
    const view = render(<ProjectsScreen serverId="host" />, { wrapper: QueryWrapper });
    await expect.element(page.getByText("Example project", { exact: true })).toBeVisible();
    expect(view.queryByTestId("settings-projects-workspaces")).toBeNull();
    expect(view.queryByTestId("host-page-auto-archive-merged-workspaces-switch")).toBeNull();
    const row = view.getByTestId("project-row-sample");
    expect(row.querySelector('[role="button"], button')?.getAttribute("aria-disabled")).toBe(
      "true",
    );
    expect(view.queryByRole("button", { name: "Icon for Example project" })).toBeNull();
  },
);

test("Projects displays the icon chosen for a project on this computer", async () => {
  await page.viewport(1280, 900);
  document.body.style.backgroundColor = darkTheme.colors.surface0;
  document.body.style.padding = "24px";
  const bytes = new Uint8Array(
    await (
      await fetch(new URL("../../assets/images/favicon-light.png", import.meta.url))
    ).arrayBuffer(),
  );
  const icon = readIconUpload(bytes);
  await localProjectIcons.set("host", "project", icon);
  const view = render(
    <SettingsScrollProvider value={scrollController}>
      <ProjectsScreen canManageHost serverId="host" />
    </SettingsScrollProvider>,
    { wrapper: QueryWrapper },
  );
  await expect
    .poll(() => view.container.querySelector<HTMLImageElement>("img")?.naturalWidth ?? 0)
    .toBeGreaterThan(0);
  expect(view.container.querySelector("img")?.src).toBe(projectIconDataUri(icon));
  await localProjectIcons.set("host", "project", null);
  await waitFor(() => expect(view.container.querySelector("img")).toBeNull());
  expect(fixture.setProjectIcon).not.toHaveBeenCalled();
});

test.each([1280, 320])("Projects fits at %ipx in both themes", async (width) => {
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
      const view = render(<ProjectsScreen canManageHost serverId="host" />, {
        container,
        wrapper: QueryWrapper,
      });
      await waitFor(() => view.getByTestId("projects-list"));
      // Workspaces settings have their own tab; the project list is the whole page.
      expect(view.queryByTestId("host-page-auto-archive-merged-workspaces-switch")).toBeNull();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      view.unmount();
    } finally {
      container.remove();
    }
  }
});
