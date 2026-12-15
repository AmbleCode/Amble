import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { LockedHostSettingsSection, type LockedHostState } from "./settings-section";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});

void i18n;
const fixture = vi.hoisted(() => ({
  state: {
    enabled: false,
    desktopEnabled: false,
    locked: false,
    observedAt: null,
  } as LockedHostState,
  failed: false,
}));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({
    remoteOwner: {
      lockedHost: async (input?: { enabled: boolean } | { desktopEnabled: boolean }) => {
        if (fixture.failed) throw new Error("unavailable");
        fixture.state = { ...fixture.state, ...input };
        return fixture.state;
      },
    },
  }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => true,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: () => null,
}));

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  fixture.failed = false;
});

test.each([390, 1100])(
  "real settings controls remain readable and save desktop consent at %ipx",
  async (width) => {
    await page.viewport(width, 780);
    fixture.state = { enabled: false, desktopEnabled: false, locked: false, observedAt: null };
    const container = document.createElement("div");
    container.style.cssText = `max-width:720px;margin:auto;padding:24px;background:${darkTheme.colors.surface0};min-height:700px`;
    document.body.style.margin = "0";
    document.body.append(container);
    const root = createRoot(container);
    dispose = () => {
      act(() => root.unmount());
      container.remove();
    };
    await act(async () => root.render(<LockedHostSettingsSection serverId="macbook" />));
    await expect
      .element(page.getByText("Allow remote desktop while locked", { exact: true }))
      .toBeVisible();
    const desktop = page.getByRole("switch", { name: "Allow remote desktop while locked" });
    await desktop.click();
    await expect.element(desktop).toBeChecked();
    expect(fixture.state).toMatchObject({ enabled: false, desktopEnabled: true });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    const expectedTrack = document.createElement("span");
    expectedTrack.style.color = darkTheme.colors.accent;
    await expect
      .poll(
        () =>
          getComputedStyle(container.querySelector('[data-testid="locked-desktop-toggle"] > div')!)
            .backgroundColor,
      )
      .toBe(expectedTrack.style.color);
    await page.screenshot({ path: `../../../../output/locked-desktop/settings-${width}.png` });
    fixture.failed = true;
    await desktop.click();
    await expect.element(page.getByText("PREVIEW_HOST_UNAVAILABLE", { exact: true })).toBeVisible();
    await expect.element(desktop).toBeChecked();
  },
);
