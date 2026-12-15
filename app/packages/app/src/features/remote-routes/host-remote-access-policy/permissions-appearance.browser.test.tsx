import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { HostRemoteAccessPolicy } from "./section";

const fixture = vi.hoisted(() => ({
  mode: "light" as "light" | "dark",
  config: {
    features: {
      remoteAccess: {
        desktop: { enabled: true, minimumRole: "viewer" },
        models: { enabled: false, minimumRole: "owner" },
      },
    },
  } as { features: { remoteAccess: Record<string, { enabled: boolean; minimumRole: string }> } },
  patch: vi.fn(
    async (patch: {
      features: { remoteAccess: Record<string, { enabled: boolean; minimumRole: string }> };
    }) => {
      fixture.config.features.remoteAccess = {
        ...fixture.config.features.remoteAccess,
        ...patch.features.remoteAccess,
      };
      return fixture.config;
    },
  ),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: () => true,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } } }),
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: fixture.config, isLoading: false, patchConfig: fixture.patch }),
}));
vi.mock("./viewer-grants", () => ({ ViewerDesktopGrants: () => null }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const themes = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? themes.darkTheme : themes.lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

let container: HTMLDivElement;
let root: Root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
for (const mode of ["light", "dark"] as const) {
  for (const width of [320, 1200]) {
    test(`real Permissions controls retain state and scope in ${mode} at ${width}px`, async () => {
      fixture.mode = mode;
      fixture.patch.mockClear();
      fixture.config = {
        features: {
          remoteAccess: {
            desktop: { enabled: true, minimumRole: "viewer" },
            models: { enabled: false, minimumRole: "owner" },
          },
        },
      };
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      await page.viewport(width, 1100);
      document.body.style.margin = "0";
      document.body.style.backgroundColor = (
        mode === "dark" ? darkTheme : lightTheme
      ).colors.surface0;
      container = document.createElement("div");
      Object.assign(container.style, {
        maxWidth: "760px",
        margin: "16px auto",
        padding: "16px",
        boxSizing: "border-box",
      });
      document.body.appendChild(container);
      root = createRoot(container);
      await act(async () =>
        root.render(
          <HostRemoteAccessPolicy
            serverId="host"
            hostLabel="Main computer with a long name"
            capabilities={["desktop", "models", "orchestration", "shareApp", "publish"]}
          />,
        ),
      );
      const tasks = page.getByRole("switch", {
        name: "Allow cross-computer tasks from connected computers",
      });
      await expect.element(tasks).toHaveAttribute("aria-checked", "true");
      await expect
        .element(page.getByTestId("host-remote-access-enabled-models"))
        .toHaveAttribute("aria-checked", "false");
      expect(container.textContent).not.toMatch(/On · .* or higher/);
      expect(container.textContent).toContain("Viewers can only use shared apps.");
      // The Developer role is retired: no role threshold control is offered. A legacy Viewer or
      // Developer grant is read as Full Access (never widened) with no write on read.
      expect(container.querySelector('[data-testid="host-remote-access-role-desktop"]')).toBeNull();
      expect(container.textContent).toContain("Full Access");
      expect(container.textContent).not.toContain("Developer access");
      expect(container.textContent).toContain("Approved projects only");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await new Promise((resolve) => setTimeout(resolve, 250));
      await page.screenshot({
        path: `../../../../../../../output/desktop-control-permission-20261013/permissions-${mode}-${width}.png`,
      });
      await tasks.click();
      await expect.element(tasks).toHaveAttribute("aria-checked", "false");
      expect(fixture.patch).toHaveBeenCalledExactlyOnceWith({
        features: { remoteAccess: { orchestration: { enabled: false, minimumRole: "owner" } } },
      });
      expect(fixture.config.features.remoteAccess.desktop).toEqual({
        enabled: true,
        minimumRole: "viewer",
      });
      expect(fixture.config.features.remoteAccess.models.enabled).toBe(false);
    });
  }
}
