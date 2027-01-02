import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { WelcomeScreen } from "./welcome-screen";
import { AddHostFlowHost, AddHostProvider } from "@/hosts/add-host";
import { ToastApiProvider } from "@/contexts/toast-api-context";

vi.mock("react-native-svg", async (importOriginal) => {
  const { createElement } = await import("react");
  return {
    ...(await importOriginal<object>()),
    default: ({ accessible, ...props }: React.SVGProps<SVGSVGElement> & { accessible?: boolean }) =>
      createElement("svg", { ...props, "aria-hidden": accessible === false }),
    Path: (props: React.SVGProps<SVGPathElement>) => createElement("path", props),
    Circle: (props: React.SVGProps<SVGCircleElement>) => createElement("circle", props),
  };
});
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
// The shared native-only alias renders no modal; exercise the installed web sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../test-stubs/host-runtime")),
  useHosts: () => [],
  getHostRuntimeStore: () => ({ subscribeAll: () => () => undefined, getSnapshot: () => null }),
  isHostRuntimeConnected: () => false,
  useHostMutations: () => ({
    beginLinkPairing: () => ({ submit: async () => ({ status: "cancelled" }) }),
    probeAndUpsertDirectConnection: async () => undefined,
  }),
}));
// Only the chooser and the direct form matter here; the other steps stay out of the bundle.
vi.mock("@/features/pairing/pair-device", () => ({ BrowserAccountComputers: () => null }));
vi.mock("@/hosts/add-host/internal/nearby-search-modal", () => ({ NearbySearchModal: () => null }));
vi.mock("@/hosts/add-host/internal/pair-code-modal", () => ({ PairCodeModal: () => null }));
vi.mock("@/hosts/add-host/internal/pair-link-modal", () => ({ PairLinkModal: () => null }));
vi.mock("@/hosts/add-host/internal/add-remote-ssh-host-modal", () => ({
  AddRemoteSshHostModal: () => null,
}));
vi.mock("@/hosts/add-host/internal/scan", () => ({ PairScanContent: () => null }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(darkTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

const toast = { show: vi.fn(), copied: vi.fn(), error: vi.fn() };

let root: Root, container: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it.each([1100, 390])(
  "the first-run Direct connection button opens the direct form, not the method chooser at %spx",
  async (width) => {
    await page.viewport(width, 900);
    await act(async () =>
      root.render(
        <GestureHandlerRootView>
          <BottomSheetModalProvider>
            <ToastApiProvider api={toast}>
              <AddHostProvider>
                <WelcomeScreen />
                <AddHostFlowHost />
              </AddHostProvider>
            </ToastApiProvider>
          </BottomSheetModalProvider>
        </GestureHandlerRootView>,
      ),
    );
    await page.getByTestId("welcome-direct-connection").click();
    await expect.element(page.getByTestId("add-host-modal")).toBeVisible();
    await expect.element(page.getByTestId("direct-host-input")).toBeVisible();
    expect(document.querySelector('[data-testid="add-host-method-modal"]')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(document.querySelector('[data-testid="add-host-modal"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="add-host-method-modal"]')).toBeNull();
    expect(document.body.textContent).not.toContain("Add connection");
  },
);

it("offers no Your shared chats entry: saved shared chats live on the Shared page", async () => {
  await page.viewport(390, 900);
  await act(async () =>
    root.render(
      <GestureHandlerRootView>
        <BottomSheetModalProvider>
          <ToastApiProvider api={toast}>
            <AddHostProvider>
              <WelcomeScreen />
            </AddHostProvider>
          </ToastApiProvider>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await expect.element(page.getByTestId("welcome-open-settings")).toBeVisible();
  expect(document.querySelector('[data-testid="welcome-shared-chats"]')).toBeNull();
  expect(document.body.textContent).not.toContain("Your shared chats");
});

it("shows one install method at a time above the connect buttons", async () => {
  await page.viewport(390, 900);
  await act(async () =>
    root.render(
      <GestureHandlerRootView>
        <BottomSheetModalProvider>
          <ToastApiProvider api={toast}>
            <AddHostProvider>
              <WelcomeScreen />
            </AddHostProvider>
          </ToastApiProvider>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await expect.element(page.getByTestId("welcome-install-steps-npm")).toBeVisible();
  await expect
    .element(page.getByTestId("welcome-install-steps-docker"))
    .toHaveAttribute("aria-hidden", "true");
  await page.getByTestId("welcome-install-docker").click();
  // The web renderer drops a false aria-hidden, so the shown panel is the one that can be seen.
  await expect.element(page.getByTestId("welcome-install-steps-docker")).toBeVisible();
  await expect
    .element(page.getByTestId("welcome-install-steps-npm"))
    .toHaveAttribute("aria-hidden", "true");
  await expect.element(page.getByTestId("welcome-direct-connection")).toBeVisible();
});
