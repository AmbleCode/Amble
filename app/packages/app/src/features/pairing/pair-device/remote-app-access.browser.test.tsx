import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { RemoteAppAccessSection } from "./remote-app-access";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  client: { getPreviewAccessState: vi.fn(), revokePreviewAccess: vi.fn() },
  workspaces: new Map([
    [
      "ws-1",
      {
        id: "ws-1",
        name: "marketing-site",
        title: null,
        projectDisplayName: "Marketing",
        projectCustomName: null,
      },
    ],
    [
      "ws-2",
      {
        id: "ws-2",
        name: "admin-dashboard",
        title: null,
        projectDisplayName: "Admin",
        projectCustomName: null,
      },
    ],
  ]),
  state: {
    remotePreview: true,
    targets: [
      { workspaceId: "ws-1", scriptName: "preview", title: "preview", available: true },
      { workspaceId: "ws-2", scriptName: "preview", title: "preview", available: true },
      { workspaceId: "ws-1", scriptName: "backend", title: "backend", available: true },
    ],
    nativeTargets: [],
    selections: [],
    streamSources: [],
    devices: [
      { id: "phone-1", label: "Alex's phone", scriptName: "preview" },
      { id: "tablet-1", label: "Family iPad", scriptName: "backend" },
    ],
  },
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: ["access.manage"],
            features: { previewAccessManagement: true },
          },
          workspaces: fixture.workspaces,
        },
      },
    }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("./share-app", () => ({
  ShareAppButton: ({
    label,
    accessibilityLabel,
  }: {
    label: string;
    accessibilityLabel?: string;
  }) => (
    <button type="button" aria-label={accessibilityLabel ?? label}>
      {label}
    </button>
  ),
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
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
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: ReturnType<typeof current>) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        }),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  { width: 390, mode: "light", scale: 1 },
  { width: 390, mode: "dark", scale: 1.35 },
  { width: 1100, mode: "dark", scale: 1 },
])(
  "lists apps and grants on one calm card rail at $width px in $mode at $scale font scale",
  async ({ width, mode, scale }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.mode = mode;
    fixture.scale = scale;
    fixture.client.getPreviewAccessState.mockResolvedValue(fixture.state);
    await i18n.changeLanguage("en");
    await page.viewport(width, 900);
    document.body.style.backgroundColor = mode === "dark" ? "#121214" : "#fafafa";
    const container = document.createElement("div");
    Object.assign(container.style, { width: "100%", maxWidth: "720px", margin: "0 auto" });
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<RemoteAppAccessSection serverId="host" />));
      await expect.element(page.getByTestId("remote-app-access-apps")).toBeVisible();
      await expect.element(page.getByTestId("remote-app-access-app-ws-1-preview")).toBeVisible();

      const duplicateTitles = page
        .getByTestId("remote-app-access-apps")
        .getByText("preview", { exact: true });
      expect(duplicateTitles.elements()).toHaveLength(2);
      await expect
        .element(
          page
            .getByTestId("remote-app-access-app-ws-1-preview")
            .getByText("marketing-site · Marketing"),
        )
        .toBeVisible();
      await expect
        .element(
          page
            .getByTestId("remote-app-access-app-ws-2-preview")
            .getByText("admin-dashboard · Admin"),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("button", {
            name: "Share preview, marketing-site · Marketing",
          }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("button", {
            name: "Share preview, admin-dashboard · Admin",
          }),
        )
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Refresh apps and devices" }))
        .toBeVisible();
      await expect.element(page.getByText("Devices with app access")).toBeVisible();
      await expect.element(page.getByText("2 app access grants")).toBeVisible();

      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      for (const card of [
        page.getByTestId("remote-app-access-apps").element(),
        page.getByTestId("remote-app-access-devices").element(),
      ]) {
        expect(card.getBoundingClientRect().width).toBeLessThanOrEqual(720);
        for (const child of card.querySelectorAll<HTMLElement>(
          "[data-testid^='remote-app-access-app-']",
        )) {
          expect(child.scrollWidth).toBeLessThanOrEqual(child.clientWidth + 1);
        }
      }
      await page.screenshot({
        path: `../../../../../../../output/devices-ui/app-access-${mode}-${width}-${scale}.png`,
        element: container,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.backgroundColor = "";
    }
  },
  30_000,
);
