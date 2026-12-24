import { requestAddDevice } from "./add-device-request";
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { i18n } from "@/i18n/i18next";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PairedDevicesPage } from "./page";

const queryClient = new QueryClient();

void i18n;

function safeAreaMetrics(width: number) {
  return {
    frame: { x: 0, y: 0, width, height: 1600 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

const fixture = vi.hoisted(() => ({ mode: "dark", state: "paired" }));
const manage = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => true,
  useLocalDaemonServerId: () => null,
  useLocalDaemonServerIdState: () => ({ status: "ready", serverId: null }),
}));
vi.mock("@/stores/session-store", () => ({
  getSessionAgentBase: () => null,
  selectAgentTimelineState: () => null,
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        "remote-pc": {
          serverInfo: {
            permissions: ["access.manage", "daemon.manage", "permissions.manage"],
            features: { pairedDeviceManagement: false },
          },
        },
      },
    }),
}));
// This fixture exercises the real legacy page and device owner. Updated/local
// presentation keeps its separate section browser coverage.
vi.mock("./section", () => ({
  PairDeviceAccessSection: () => null,
  LocalPairDeviceAccessSection: () => null,
}));
vi.mock("./remote-app-access", () => ({
  RemoteAppAccessSection: () => <div data-testid="unexpected-app-catalogue">App catalogue</div>,
}));
vi.mock("./owner-host-manager", () => ({ managePairedOwnerHost: manage }));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => null,
  isElectronRuntime: () => false,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => true,
  useHosts: () => [{ serverId: "remote-pc", label: "Robinson's PC" }],
}));
vi.mock("@/features/remote-routes/host-remote-access-policy", () => ({
  ViewerDesktopGrants: () => null,
}));
vi.mock("@/features/pairing/client-identity/ui", () => ({ updateSavedPairings: async () => null }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/features/remote-routes/remote-access/owner-invitation-qr", () => ({
  OwnerInvitationQr: () => null,
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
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

test.each([320, 390, 1100])("legacy device list fits %ipx in both themes", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  manage.mockReset().mockImplementation(async ({ action }) => {
    if (fixture.state === "failed") throw new Error("OWNER_ACCOUNT_DENIED");
    if (action === "approve")
      return {
        type: "lyre.owner.managed",
        action: "approve",
        invitation: {
          kind: "amble-owner-v1",
          code: "OWNER-123456",
          permissions: ["access.manage"],
          offer: {
            serverId: "remote-pc",
            daemonPublicKeyB64: "key",
            relayEndpoint: "relay.example:443",
            relayUseTls: true,
          },
        },
      };
    return {
      type: "lyre.owner.managed",
      action: "list",
      serverId: "remote-pc",
      principals:
        fixture.state === "empty"
          ? []
          : [
              {
                id: "owner",
                label: "Robinson's second laptop with a long computer name",
                pairedBy: "This computer",
                pairedAt: 1,
                lastSeenAt: 2,
              },
              { id: "self", label: "This laptop", self: true },
            ],
      users:
        fixture.state === "empty"
          ? []
          : [{ id: "user", label: "Alex's phone", workspaceId: "notes", scriptName: "dev" }],
    };
  });
  await page.viewport(width, 1600);
  const container = document.createElement("div");
  container.style.width = `${width - 32}px`;
  container.style.maxWidth = "756px";
  container.style.margin = "16px auto";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const initialMetrics = safeAreaMetrics(width);
  const render = async (key: string) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <SafeAreaProvider initialMetrics={initialMetrics}>
            <GestureHandlerRootView>
              <BottomSheetModalProvider>
                <PairedDevicesPage key={key} serverId="remote-pc" />
              </BottomSheetModalProvider>
            </GestureHandlerRootView>
          </SafeAreaProvider>
        </QueryClientProvider>,
      ),
    );
  try {
    for (const mode of ["dark", "light"]) {
      fixture.mode = mode;
      fixture.state = "paired";
      document.body.style.backgroundColor = mode === "dark" ? "#121214" : "#fafafa";
      await render(mode);
      expect(page.getByTestId("unexpected-app-catalogue").elements()).toHaveLength(0);
      expect(page.getByText("Pair and manage devices.", { exact: true }).elements()).toHaveLength(
        0,
      );
      expect(
        page.getByText("Invite people to use your apps.", { exact: true }).elements(),
      ).toHaveLength(0);
      for (const key of ["owner:owner", "owner:self", "user:user"]) {
        await expect.element(page.getByTestId(`access-row-${key}`)).toBeVisible();
      }
      await expect.element(page.getByTestId("access-row-user:user")).toBeVisible();
      await expect.element(page.getByText(/^This device/)).toBeVisible();
      await page.getByRole("button", { name: "Select", exact: true }).click();
      await expect
        .element(
          page.getByRole("checkbox", {
            name: "Select Robinson's second laptop with a long computer name · owner",
          }),
        )
        .toBeVisible();
      // The centre of a selectable row is its checkbox; press the leading edge to open the row.
      await page.getByTestId("access-row-owner:owner-toggle").click({ position: { x: 8, y: 8 } });
      expect(page.getByRole("button", { name: "Add a device" }).elements()).toHaveLength(0);
      expect(page.getByRole("button", { name: "Create pairing link" }).elements()).toHaveLength(0);
      expect(page.getByRole("button", { name: "Change permissions" }).elements()).toHaveLength(0);
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      const bounds = container.getBoundingClientRect();
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        const rect = button.getBoundingClientRect();
        expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
      await page.screenshot({
        path: `../../../../.vitest-screenshots/remote-devices-${mode}-${width}.png`,
        element: container,
      });
      await expect.element(page.getByTestId("access-actions-owner:owner")).toBeVisible();
      const ownerActions = page
        .getByTestId("access-actions-owner:owner")
        .element()
        .getBoundingClientRect();
      const ownerRow = page.getByTestId("access-row-owner:owner").element().getBoundingClientRect();
      expect(ownerActions.right).toBeCloseTo(ownerRow.right, 0);
      // The shared Vitest config intentionally stubs the native bottom-sheet provider.
      // Exercise the real web dialog here; native sheet acceptance remains a release gate.
      if (width >= 500) {
        const approvalsBeforeOpening = manage.mock.calls.filter(
          ([input]) => input.action === "approve",
        ).length;
        await act(async () => requestAddDevice());
        await expect
          .element(page.getByRole("textbox", { name: "Full Access device name" }))
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Create pairing link" }))
          .toBeDisabled();
        const subtitle = page.getByText("Robinson's PC", { exact: true }).element();
        expect(getComputedStyle(subtitle).color).toBe(
          mode === "dark" ? "rgb(176, 176, 172)" : "rgb(98, 98, 94)",
        );
        expect(manage.mock.calls.filter(([input]) => input.action === "approve")).toHaveLength(
          approvalsBeforeOpening,
        );
        await act(async () =>
          page.getByRole("textbox", { name: "Full Access device name" }).fill("My phone"),
        );
        await expect
          .element(page.getByRole("button", { name: "Create pairing link" }))
          .toBeEnabled();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/remote-invitation-${mode}-${width}.png`,
        });
        await act(async () => page.getByRole("button", { name: "Create pairing link" }).click());
        await expect.element(page.getByText("Pairing code: OWNER-123456")).toBeVisible();
        await expect.element(page.getByRole("button", { name: "Copy pairing link" })).toBeVisible();
        expect(manage).toHaveBeenCalledWith({
          serverId: "remote-pc",
          action: "approve",
          label: "My phone",
        });
        await page.screenshot({
          path: `../../../../.vitest-screenshots/remote-owner-issued-${mode}-${width}.png`,
        });
      }

      fixture.state = "empty";
      await render(`${mode}-empty`);
      await expect.element(page.getByText("No devices paired yet", { exact: true })).toBeVisible();
      fixture.state = "failed";
      await render(`${mode}-failed`);
      await expect.element(page.getByText(/saved Full Access connection/)).toBeVisible();
      expect(page.getByText("No devices paired yet", { exact: true }).elements()).toHaveLength(0);
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    document.body.style.backgroundColor = "";
  }
});
