/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Test-only host and callback seams. */
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import { RemoteDesktopSection } from "@/screens/settings/remote-desktop-section";

vi.mock("@/projects/icons", () => ({
  useProjectIcons: () =>
    new Map([
      [
        "game-view",
        `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#3b82f6"/><path d="M6 12h12M12 6v12" stroke="white" stroke-width="3"/></svg>')}`,
      ],
    ]),
}));

vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [
    {
      viewKey: "game-view",
      projectName: "Game",
      hosts: [{ serverId: "host", projectId: "game", iconWorkingDir: "/projects/game" }],
    },
    {
      projectName: "Tools and shared utilities for the game development project",
      hosts: [{ serverId: "host", projectId: "tools" }],
    },
  ],
  getHostProjectId: (
    project: { hosts: Array<{ serverId: string; projectId: string }> },
    serverId: string,
  ) => project.hosts.find((host) => host.serverId === serverId)?.projectId ?? null,
}));

const fixture = vi.hoisted(() => ({
  apps: [] as HostApp[],
  supported: true,
  client: { listHostApps: vi.fn(), listStreamApps: vi.fn(async () => ({ sources: [] })) },
  patchConfig: vi.fn(async () => {}),
  streamApps: [] as unknown[],
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { remoteDesktop: { streamApps: fixture.streamApps } },
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    useTranslation: () => ({
      t: (key: string, options?: Record<string, unknown>) => {
        const lookup = (path: string) =>
          path
            .split(".")
            .reduce<unknown>(
              (value, part) =>
                value && typeof value === "object"
                  ? (value as Record<string, unknown>)[part]
                  : undefined,
              en,
            );
        const plural = options?.count === 1 ? "_one" : "_other";
        const text = lookup(key) ?? (options?.count === undefined ? key : lookup(key + plural));
        return typeof text === "string"
          ? text.replace(/{{(\w+)}}/g, (_match, name: string) => String(options?.[name] ?? ""))
          : key;
      },
    }),
  };
});
// Keep the real modal and form at both widths; native sheet execution is a separate check.
vi.mock("@/components/adaptive-modal-sheet-layout", async (original) => ({
  ...(await original<typeof import("@/components/adaptive-modal-sheet-layout")>()),
  presentsAsCompactSheet: () => false,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  fixture.patchConfig.mockClear();
  fixture.streamApps = [];
  fixture.supported = true;
  fixture.client.listHostApps.mockImplementation(async () => ({
    supported: fixture.supported,
    apps: fixture.apps,
    ...(!fixture.supported
      ? { reason: "The host could not list its installed applications." }
      : {}),
  }));
  container = document.createElement("div");
  document.body.appendChild(container);
  document.body.style.background = "#101213";
  root = createRegistriesRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.style.background = "";
});

async function openForm() {
  await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
  await page.getByTestId("remote-desktop-app-add-button").click();
  await expect.element(page.getByTestId("remote-desktop-app-browse")).toBeVisible();
}

for (const width of [390, 1280]) {
  for (const platform of ["mac", "linux"]) {
    test(`browses, searches and saves a ${platform} app at ${width}px`, async () => {
      await page.viewport(width, 860);
      const target =
        platform === "mac"
          ? "/Applications/Firefox.app"
          : "/usr/share/applications/org.mozilla.firefox.desktop";
      fixture.apps = [
        { id: "firefox", name: "Firefox", target },
        {
          id: "long",
          name: "Example editor with a long application name and a separate development profile",
          target:
            platform === "mac"
              ? "/Applications/Developer Tools/Example editor.app"
              : "/var/lib/flatpak/exports/share/applications/org.example.Editor.desktop",
        },
      ];
      await openForm();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/app-discovery-form-${platform}-${width}.png`,
      });
      await page.getByTestId("remote-desktop-app-browse").click();
      await expect.element(page.getByTestId("host-app-row-firefox")).toBeVisible();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/app-discovery-picker-${platform}-${width}.png`,
      });
      await page.getByTestId("host-app-picker-search").fill("firefox");
      await expect.element(page.getByTestId("host-app-row-long")).not.toBeInTheDocument();
      await page.getByTestId("host-app-row-firefox").click();
      await expect.element(page.getByTestId("remote-desktop-app-target-input")).toHaveValue(target);
      await expect
        .element(page.getByTestId("remote-desktop-app-label-input"))
        .toHaveValue("Firefox");
      expect(fixture.patchConfig).not.toHaveBeenCalled();
      await page.getByTestId("remote-desktop-app-save").click();
      expect(fixture.patchConfig).toHaveBeenCalledWith({
        remoteDesktop: {
          streamApps: [
            expect.objectContaining({
              targetRef: target,
              displayLabel: "Firefox",
              kind: "unity-project",
            }),
          ],
        },
      });
    });
  }
}

test("shows enumeration failure with Retry and a truthful empty result after recovery", async () => {
  await page.viewport(390, 860);
  fixture.apps = [];
  fixture.supported = false;
  await openForm();
  await page.getByTestId("remote-desktop-app-browse").click();
  await expect.element(page.getByTestId("host-app-picker-unsupported")).toBeVisible();
  await page.screenshot({ path: "../../../../.vitest-screenshots/app-discovery-unavailable.png" });
  fixture.supported = true;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.element(page.getByTestId("host-app-picker-empty")).toBeVisible();
  await page.screenshot({ path: "../../../../.vitest-screenshots/app-discovery-empty.png" });
});

for (const width of [390, 1280]) {
  test(`assigns an app to several projects and keeps the selection through All projects at ${width}px`, async () => {
    await page.viewport(width, 860);
    await openForm();
    await page.getByTestId("remote-desktop-app-target-input").fill("/Applications/Unity.app");
    await page.getByRole("button", { name: "Selected projects", exact: true }).click();
    await page.getByTestId("remote-desktop-app-save").click();
    expect(fixture.patchConfig).not.toHaveBeenCalled();
    await page.getByTestId("stream-app-project-game").click();
    await page.getByTestId("stream-app-project-tools").click();
    expect(
      document.querySelector('[data-testid="stream-app-project-game"] [data-icon="Check"]'),
    ).not.toBeNull();
    await page.getByRole("button", { name: "All projects", exact: true }).click();
    await page.getByRole("button", { name: "Selected projects", exact: true }).click();
    await expect
      .element(page.getByTestId("stream-app-project-game"))
      .toHaveAttribute("aria-checked", "true");
    await expect
      .element(page.getByTestId("stream-app-project-tools"))
      .toHaveAttribute("aria-checked", "true");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/stream-app-projects-${width}.png`,
    });
    await page.getByTestId("remote-desktop-app-save").click();
    expect(fixture.patchConfig).toHaveBeenCalledWith({
      remoteDesktop: {
        streamApps: [
          expect.objectContaining({
            projectIds: ["game", "tools"],
            targetRef: "/Applications/Unity.app",
          }),
        ],
      },
    });
  });
}

for (const width of [390, 1280]) {
  test(`saved app rows show their project scope without raw ids at ${width}px`, async () => {
    await page.viewport(width, 640);
    fixture.streamApps = [
      { id: "notes", kind: "file", targetRef: "/Users/me/Notes.txt", displayLabel: "Notes" },
      {
        id: "unity",
        kind: "unity-project",
        targetRef: "/Applications/Unity.app",
        displayLabel: "Unity Editor for the shared game development workspace",
        projectIds: ["game", "tools"],
      },
      {
        id: "stale",
        kind: "command",
        targetRef: "design-tool",
        projectIds: ["game", "removed-project"],
      },
    ];
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    await expect
      .element(page.getByTestId("remote-desktop-app-projects-notes"))
      .toHaveTextContent("All projects");
    await expect
      .element(page.getByTestId("remote-desktop-app-projects-unity"))
      .toHaveTextContent("Game, Tools and shared utilities for the game development project");
    await expect
      .element(page.getByTestId("remote-desktop-app-projects-stale"))
      .toHaveTextContent("Game· 1 unavailable project");
    expect(container.textContent).not.toContain("removed-project");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/stream-app-project-rows-${width}.png`,
    });
    await page.getByTestId("remote-desktop-app-edit-stale").click();
    await expect
      .element(page.getByTestId("stream-app-project-removed-project"))
      .toHaveAttribute("aria-checked", "true");
    await expect
      .element(page.getByTestId("stream-app-project-removed-project"))
      .toHaveTextContent("Unavailable project");
    await page.getByTestId("stream-app-project-search").fill("unavailable");
    await expect
      .element(page.getByTestId("stream-app-project-removed-project"))
      .toHaveAttribute("aria-checked", "true");
    expect(container.querySelector('[data-testid="stream-app-project-tools"]')).toBeNull();
    await page.getByTestId("stream-app-project-search").fill("");
    page
      .getByTestId("stream-app-project-removed-project")
      .element()
      .scrollIntoView({ block: "center" });
    await page.screenshot({
      path: `../../../../.vitest-screenshots/stream-app-project-unavailable-${width}.png`,
    });
  });
}
