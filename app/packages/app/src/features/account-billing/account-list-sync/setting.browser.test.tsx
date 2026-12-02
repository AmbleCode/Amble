import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { SettingsCard } from "@/components/settings";
import { AccountListSyncSetting } from "./setting";
import { useAccountListSyncStore } from "./store";
import { useSyncStorageStatusStore } from "./storage-status";
import { useSidebarSyncStatus } from "./sidebar-sync/store";
// Side-effect import that initialises i18n before the row reads any resource.
import * as i18n from "@/i18n/i18next";

beforeAll(() => {
  // Referencing the namespace keeps the initialiser from looking unused.
  expect(i18n).toBeTypeOf("object");
});
vi.mock("react-native-unistyles", async (original) => {
  const actual = await original<typeof import("react-native-unistyles")>();
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const selected = () => (theme.value === "light" ? lightTheme : darkTheme);
  return {
    ...actual,
    withUnistyles: (
      Component: React.ComponentType<Record<string, unknown>>,
      mapper?: (value: Theme) => Record<string, unknown>,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (value: Theme) => Record<string, unknown>;
      }) {
        return <Component {...props} {...mapper?.(selected())} {...uniProps?.(selected())} />;
      },
    StyleSheet: {
      ...actual.StyleSheet,
      create: (styles: unknown) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(selected())[key] })
          : styles,
    },
  };
});
const theme = vi.hoisted(() => ({ value: "dark" }));
const mounted: Array<{ root: ReturnType<typeof createRoot>; host: HTMLElement }> = [];
afterEach(async () => {
  for (const { root, host } of mounted.splice(0)) {
    await act(async () => root.unmount());
    host.remove();
  }
  useSidebarSyncStatus.setState({ storageFailed: false, phase: "checking" });
});

test("sidebar save failures stay visible when sync is off and do not hide account capacity", async () => {
  await page.viewport(1280, 844);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useAccountListSyncStore.setState({ enabled: false, phase: "disabled" });
  useSyncStorageStatusStore.setState({ status: { state: "idle" } });
  useSidebarSyncStatus.setState({ storageFailed: true, phase: "unavailable" });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, host });
  await act(async () =>
    root.render(
      <SettingsCard>
        <AccountListSyncSetting />
      </SettingsCard>,
    ),
  );
  await expect
    .element(
      page.getByText(
        "Couldn't save chat/workspace list changes on this device. Keep Amble open to retain them.",
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(host.querySelector('[data-testid="settings-account-list-sync-status"]')).toBeNull();
  await act(async () => {
    useSidebarSyncStatus.setState({ storageFailed: false });
    useAccountListSyncStore.setState({ enabled: true, phase: "capacity" });
  });
  await expect
    .element(
      page.getByText(
        "Sync storage is full. Changes stay on this device. Reconnecting won't free space.",
        { exact: true },
      ),
    )
    .toBeVisible();
});
for (const width of [320, 390, 1280])
  for (const appearance of ["dark", "light"]) {
    test(`account list sync fits ${width}px in ${appearance}`, async () => {
      theme.value = appearance;
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      await page.viewport(width, 844);
      useAccountListSyncStore.setState({ enabled: true, userId: null, phase: "signed-out" });
      const host = document.createElement("div");
      host.style.width = "100%";
      host.style.backgroundColor = appearance === "light" ? "#ffffff" : "#161616";
      document.body.appendChild(host);
      const root = createRoot(host);
      mounted.push({ root, host });
      await act(async () =>
        root.render(
          <SettingsCard>
            <AccountListSyncSetting />
          </SettingsCard>,
        ),
      );
      await expect
        .element(page.getByText("Sync chat and workspace lists", { exact: true }))
        .toBeVisible();
      await expect
        .element(
          page.getByText(
            "Sign in to sync pins and list order. Chat tabs sync through connected hosts.",
            { exact: true },
          ),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByText(
            "Connected computers sync open and closed chats. Your account syncs pins and list order. Drafts and pane layout stay on this device. Project and workspace order, expanded sections, grouping and filters follow you between connected devices. Offline edits sync after reconnection. Requires the updated Host daemon.",
            { exact: true },
          ),
        )
        .toBeVisible();
      const control = page.getByRole("switch", { name: "Sync chat and workspace lists" });
      const described = host.querySelector('[role="switch"]')?.getAttribute("aria-describedby");
      expect(described).toBeTruthy();
      const description = document.getElementById(described!);
      expect(description?.textContent).toContain("your signed-in account syncs pins");
      // Normal states share one explanation, without repeated sign-in/off guidance.
      for (const phase of ["signed-out", "checking", "synced"] as const) {
        await act(async () => useAccountListSyncStore.setState({ phase }));
        expect(description?.parentElement?.children).toHaveLength(1);
        expect(host.querySelector('[data-testid="settings-account-list-sync-status"]')).toBeNull();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      }
      await page.getByTestId("settings-account-list-sync").screenshot({
        path: `../../../../../../../output/sync-settings-copy-20261017/${appearance}-${width}.png`,
      });
      await act(async () => useAccountListSyncStore.setState({ phase: "signed-out" }));
      await act(async () => control.click());
      expect(useAccountListSyncStore.getState().enabled).toBe(false);
      // The off state takes priority even while the account is signed out.
      await expect
        .element(
          page.getByText("Off on this device. Your other devices are not affected.", {
            exact: true,
          }),
        )
        .toBeVisible();
      await act(async () => useAccountListSyncStore.setState({ phase: "disabled" }));
      await expect
        .element(
          page.getByText("Off on this device. Your other devices are not affected.", {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await act(async () =>
        useAccountListSyncStore.setState({ enabled: true, phase: "unavailable" }),
      );
      // A transient fault. The copy must not promise that reconnecting resolves every
      // case, because some conditions (capacity) are permanent.
      await expect
        .element(
          page.getByText(
            "Can't sync right now. Changes stay on this device; keep working locally.",
            { exact: true },
          ),
        )
        .toBeVisible();
      await page.getByTestId("settings-account-list-sync").screenshot({
        path: `../../../../../../../output/account-list-sync-${appearance}-${width}.png`,
      });
    });

    test(`capacity is announced in ${appearance} and offers no recovery yet`, async () => {
      theme.value = appearance;
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      await page.viewport(width, 844);
      useAccountListSyncStore.setState({ enabled: true, userId: null, phase: "capacity" });
      const host = document.createElement("div");
      host.style.width = "100%";
      document.body.appendChild(host);
      const root = createRoot(host);
      mounted.push({ root, host });
      await act(async () =>
        root.render(
          <SettingsCard>
            <AccountListSyncSetting />
          </SettingsCard>,
        ),
      );
      // Capacity is permanent, so the copy must say so and must not promise a fix.
      await expect
        .element(
          page.getByText(
            "Sync storage is full. Changes stay on this device. Reconnecting won't free space.",
            { exact: true },
          ),
        )
        .toBeVisible();
      const status = host.querySelector('[data-testid="settings-account-list-sync-status"]');
      // Announced politely, like the other actionable states.
      expect(status?.getAttribute("aria-live")).toBe("polite");
      // No recovery affordance until a real recovery path exists: a control that cannot
      // work is worse than none. The row's only interactive element is the enable switch.
      const buttons = Array.from(document.querySelectorAll("button"));
      expect(buttons).toHaveLength(0);
      // Turning sync off still wins, exactly as for the other states.
      await act(async () => useAccountListSyncStore.setState({ enabled: false }));
      await expect
        .element(
          page.getByText("Off on this device. Your other devices are not affected.", {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    });

    test(`a local save failure is shown in every sync state in ${appearance}`, async () => {
      theme.value = appearance;
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      await page.viewport(width, 844);
      const host = document.createElement("div");
      host.style.width = "100%";
      document.body.appendChild(host);
      const root = createRoot(host);
      mounted.push({ root, host });
      const render = async () => {
        await act(async () =>
          root.render(
            <SettingsCard>
              <AccountListSyncSetting />
            </SettingsCard>,
          ),
        );
      };

      // Whether this device can save is independent of whether it is exchanging, so the
      // warning must appear while off, while signed out, and in every phase.
      for (const syncState of [
        { enabled: true, userId: null, phase: "signed-out" as const },
        { enabled: false, userId: null, phase: "disabled" as const },
        { enabled: true, userId: null, phase: "unavailable" as const },
        { enabled: true, userId: null, phase: "capacity" as const },
      ]) {
        useAccountListSyncStore.setState(syncState);
        useSyncStorageStatusStore.setState({ status: { state: "idle" } });
        await render();
        // Clean state: no warning.
        expect(host.querySelector('[data-testid="settings-account-list-sync-storage"]')).toBeNull();

        useSyncStorageStatusStore.setState({
          status: { state: "rejected", reason: "aggregate" },
        });
        await render();
        const warning = host.querySelector('[data-testid="settings-account-list-sync-storage"]');
        expect(warning?.textContent).toBe(
          "List storage is full on this device. Changes are unsaved; keep Amble open.",
        );
        // Announced, since it can appear with no other visible change.
        expect(warning?.getAttribute("aria-live")).toBe("polite");
        // The capacity and unavailable lines both promise changes are kept, so they must be
        // replaced rather than shown beside a warning saying they are not.
        expect(host.querySelector('[data-testid="settings-account-list-sync-status"]')).toBeNull();

        useSyncStorageStatusStore.setState({
          status: { state: "failed", reason: "backing" },
        });
        await render();
        expect(
          host.querySelector('[data-testid="settings-account-list-sync-storage"]')?.textContent,
        ).toBe(
          "Couldn't save chat/workspace list changes on this device. Keep Amble open to retain them.",
        );
      }

      // A successful write clears the warning by itself.
      useSyncStorageStatusStore.setState({ status: { state: "idle" } });
      await render();
      expect(host.querySelector('[data-testid="settings-account-list-sync-storage"]')).toBeNull();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    });
  }
