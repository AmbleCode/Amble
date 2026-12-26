import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativePreviewStartPanel } from "./native-panel";

const fixture = vi.hoisted(() => ({
  compact: false,
  runtime: null as unknown,
  localControl: vi.fn(),
  remoteControl: vi.fn(),
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => fixture.runtime,
  useHostRuntimeClient: (serverId: string) => ({
    nativePreview: {
      control: serverId === "studio-mac" ? fixture.remoteControl : fixture.localControl,
    },
  }),
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => false,
  useHostFeatureAvailability: () => false,
  useHostFeatureAvailabilityMap: (hosts: string[]) => new Map(hosts.map((host) => [host, true])),
  useHostFeatureMap: () => new Map(),
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({
    project: { projectKey: "remote:github.com/acme/app" },
    gitRuntime: { currentBranch: "main" },
  }),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useFocusEffect: () => undefined,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getNativeSimulatorBridge: () => undefined,
  getClientPreviewBridge: () => undefined,
  connectSimulatorBridge: vi.fn(),
  SimulatorView: () => null,
  usePairLinkIntake: () => ({}),
}));
vi.mock("./native-preview-toolbar", () => ({ NativePreviewToolbar: () => null }));
vi.mock("./native-connected-target-tools", () => ({ NativeConnectedTargetTools: () => null }));
vi.mock("@/components/ui/alert", () => ({
  Alert: ({ title }: { title?: string }) => <div role="alert">{title}</div>,
}));
vi.mock("react-native-unistyles", async (original) => {
  const actual = await original<Record<string, unknown>>();
  const { darkTheme } = await import("@/styles/theme");
  return {
    ...actual,
    useUnistyles: () => ({ theme: darkTheme, rt: { breakpoint: fixture.compact ? "xs" : "lg" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      ...(actual.StyleSheet as object),
      create: (value: object | ((theme: typeof darkTheme) => object)) =>
        typeof value === "function" ? value(darkTheme) : value,
    },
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

const devices = [
  { id: "iphone-16-pro", platform: "ios" as const, label: "iPhone 16 Pro / iOS 27.0" },
  { id: "iphone-17-pro", platform: "ios" as const, label: "iPhone 17 Pro / iOS 27.0" },
];
const requirements = [
  { id: "xcode", platform: "ios" as const, label: "Xcode", status: "ready" as const, detail: "" },
];

function client(serverId: string, label: string, platform: string) {
  return {
    getConnectionState: () => ({ status: "connected" }),
    getLastServerInfoMessage: () => ({
      serverId,
      platform,
      permissions: ["workspace.read", "workspace.write"],
      features: {
        nativePreviewTabs: true,
        nativePreviewHostDevices: true,
        connectedBuild: true,
        nativeBuildDiagnostics: true,
      },
    }),
    fetchWorkspaces: async () => ({
      entries: [
        {
          id: `${serverId}-workspace`,
          projectId: `${serverId}-project`,
          projectDisplayName: label,
          name: "main",
          title: "main",
          projectRootPath: `/Users/${serverId}/App`,
          workspaceDirectory: `/Users/${serverId}/App`,
          gitRuntime: { currentBranch: "main" },
          project: { projectKey: "remote:github.com/acme/app" },
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    }),
    nativePreview: {
      control: serverId === "studio-mac" ? fixture.remoteControl : fixture.localControl,
    },
  };
}

test.each([
  { width: 390, compact: true, name: "phone" },
  { width: 1280, compact: false, name: "desktop" },
])(
  "connected host simulators appear in the main Native picker at $name width (fake hosts)",
  async ({ width, compact, name }) => {
    fixture.compact = compact;
    fixture.localControl.mockReset();
    fixture.remoteControl.mockReset();
    fixture.localControl.mockImplementation(
      async ({ workspaceId, action }: { workspaceId: string; action: { kind: string } }) => {
        if (action.kind === "inspect")
          return {
            ok: true,
            inventory: {
              targets: [
                {
                  id: "ios-local",
                  platform: "ios",
                  label: "Apple / App / iPhone 16 Pro / iOS 27.0",
                  variants: [],
                  schemes: ["App"],
                },
              ],
              requirements,
              setupRequired: false,
            },
          };
        if (action.kind === "devices") return { ok: true, devices: [devices[0]] };
        return {
          ok: true,
          state: {
            projectId: "mac-local-project",
            workspaceId,
            targetId: "ios-local",
            revision: 1,
            phase: "stopped",
          },
        };
      },
    );
    fixture.remoteControl.mockImplementation(
      async ({ workspaceId, action }: { workspaceId: string; action: { kind: string } }) => {
        if (action.kind === "devices") return { ok: true, devices };
        if (action.kind === "inspect")
          return {
            ok: true,
            inventory: {
              targets: [
                {
                  id: "ios-remote",
                  platform: "ios",
                  label: "Apple / App / iPhone 17 Pro / iOS 27.0",
                  variants: [],
                  schemes: ["App"],
                },
              ],
              requirements,
              setupRequired: false,
            },
          };
        return {
          ok: true,
          state: {
            projectId: "studio-mac-project",
            workspaceId,
            targetId: "ios-remote",
            revision: 1,
            phase: "stopped",
          },
        };
      },
    );
    const local = client("mac-local", "MacBook Pro", "macos");
    const remote = client("studio-mac", "Studio Mac", "macos");
    fixture.runtime = {
      getHosts: () => [
        { serverId: "mac-local", label: "MacBook Pro" },
        { serverId: "studio-mac", label: "Studio Mac" },
      ],
      getClient: (serverId: string) => (serverId === "studio-mac" ? remote : local),
      subscribeHostList: () => () => {},
      subscribe: () => () => {},
    };
    await page.viewport(width, 720);
    const previousMargin = document.body.style.margin;
    const previousBackground = document.body.style.background;
    document.body.style.margin = "0";
    document.body.style.background = "#131617";
    const container = document.createElement("div");
    container.style.cssText = `width:100%;height:720px;background:#131617`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => {
        root.render(
          <NativePreviewStartPanel
            serverId="mac-local"
            workspaceId="mac-local-workspace"
            projectId="mac-local-project"
          />,
        );
      });
      await expect
        .poll(() => document.body.textContent ?? "")
        .toContain("Apple / App / iPhone 16 Pro / iOS 27.0 · MacBook Pro");
      if (!compact) {
        await page.getByRole("button", { name: /^Native preview target/ }).click();
        await expect
          .element(
            page
              .getByRole("option", {
                name: "Apple / App / iPhone 16 Pro / iOS 27.0 · MacBook Pro",
                exact: true,
              })
              .or(
                page.getByRole("button", {
                  name: "Apple / App / iPhone 16 Pro / iOS 27.0 · MacBook Pro",
                  exact: true,
                }),
              ),
          )
          .toBeVisible();
        await expect
          .element(
            page
              .getByRole("option", {
                name: "Apple / App / iPhone 17 Pro / iOS 27.0 · Studio Mac",
                exact: true,
              })
              .or(
                page.getByRole("button", {
                  name: "Apple / App / iPhone 17 Pro / iOS 27.0 · Studio Mac",
                  exact: true,
                }),
              ),
          )
          .toBeVisible();
      }
      await expect
        .element(page.getByRole("button", { name: "Build on a Mac" }))
        .not.toBeInTheDocument();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/native-preview-host-simulators/after-${name}.png`,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.margin = previousMargin;
      document.body.style.background = previousBackground;
    }
  },
);
