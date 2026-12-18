import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { darkTheme, lightTheme } from "@/styles/theme";
import { WebAccessSettingsSection } from "./settings-section";

const fixture = vi.hoisted(() => ({
  local: true,
  enabled: true,
  mode: "dark" as "dark" | "light",
  read: vi.fn<() => Promise<{ enabled: boolean }>>(),
}));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({ remoteOwner: { webAccess: fixture.read } }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => fixture.local,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: { host: { serverInfo: { features: { webAccess: { enabled: fixture.enabled } } } } },
    }),
}));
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

let root: Root | null = null;
let container: HTMLDivElement | null = null;
async function render() {
  container = document.createElement("div");
  Object.assign(container.style, { maxWidth: "760px", margin: "16px auto", padding: "16px" });
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <I18nextProvider i18n={i18n}>
        <WebAccessSettingsSection serverId="host" />
      </I18nextProvider>,
    ),
  );
}
beforeEach(async () => {
  fixture.local = true;
  fixture.enabled = true;
  fixture.mode = "dark";
  fixture.read.mockReset().mockImplementation(async () => ({ enabled: fixture.enabled }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
});

for (const mode of ["dark", "light"] as const) {
  for (const width of [390, 1200]) {
    test(`describes allowed permission without promising reachability in ${mode} at ${width}px`, async () => {
      fixture.mode = mode;
      await page.viewport(width, 700);
      document.body.style.backgroundColor = (
        mode === "dark" ? darkTheme : lightTheme
      ).colors.surface0;
      document.body.style.margin = "0";
      // Older owner endpoints return permission only; this does not prove reachability.
      await render();
      await expect
        .element(page.getByTestId("web-access-settings"))
        .toHaveTextContent("Web Access is allowed.");
      expect(container!.textContent).toContain(
        "Relay availability depends on this computer's settings and connection.",
      );
      expect(container!.textContent).not.toContain("can be reached");
      await expect
        .element(page.getByRole("switch", { name: "Web Access" }))
        .toHaveAttribute("aria-checked", "true");
      expect(fixture.read).toHaveBeenCalledTimes(1);
      expect(fixture.read).toHaveBeenCalledWith(undefined);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      // The real switch animates for 180ms; capture its settled visual state.
      await new Promise((resolve) => setTimeout(resolve, 250));
      await page.screenshot({
        path: `../../../../../../../output/web-access-single-switch-20261010/web-access-permission-${mode}-${width}.png`,
      });
    });
  }
}

for (const mode of ["dark", "light"] as const) {
  for (const width of [390, 1200]) {
    test(`recovers a configured-off web connection in ${mode} at ${width}px`, async () => {
      fixture.mode = mode;
      await page.viewport(width, 750);
      document.body.style.backgroundColor = (
        mode === "dark" ? darkTheme : lightTheme
      ).colors.surface0;
      fixture.read.mockImplementation(async (input?: { enabled: boolean }) => ({
        enabled: true,
        relayConfigured: input?.enabled === true,
      }));
      await render();
      await expect
        .element(page.getByTestId("web-access-settings"))
        .toHaveTextContent("Web connections are disabled");
      await expect
        .element(page.getByRole("switch", { name: "Web Access" }))
        .toHaveAttribute("aria-checked", "false");
      expect(fixture.read).toHaveBeenCalledExactlyOnceWith(undefined);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await new Promise((resolve) => setTimeout(resolve, 250));
      await page.screenshot({
        path: `../../../../../../../output/web-access-single-switch-20261010/web-access-recovery-${mode}-${width}.png`,
      });
      expect(container!.textContent).not.toContain("Enable web connections");
      await page.getByRole("switch", { name: "Web Access" }).click();
      await expect
        .element(page.getByTestId("web-access-settings"))
        .not.toHaveTextContent("Web connections are disabled");
      expect(fixture.read).toHaveBeenLastCalledWith({ enabled: true });
      await expect
        .element(page.getByRole("switch", { name: "Web Access" }))
        .toHaveAttribute("aria-checked", "true");
      expect(container!.textContent).not.toContain("Connected to the web");
    });
  }
}

test("paired clients see allowed permission without claiming an active connection or accessing the owner endpoint", async () => {
  fixture.local = false;
  await render();
  await expect
    .element(page.getByTestId("web-access-read-only"))
    .toHaveTextContent("Web Access allowed");
  expect(container!.querySelector('[role="switch"]')).toBeNull();
  expect(container!.textContent).not.toContain("Connected to the web");
  expect(fixture.read).not.toHaveBeenCalled();
});

test("a blocked gate describes Amble relay denial without claiming all other connection methods are unavailable", async () => {
  fixture.local = false;
  fixture.enabled = false;
  await render();
  await expect
    .element(page.getByTestId("web-access-read-only"))
    .toHaveTextContent("Web Access blocked");
  expect(container!.textContent).toContain(
    "Amble relay connections to this computer are disabled.",
  );
  expect(fixture.read).not.toHaveBeenCalled();
});
