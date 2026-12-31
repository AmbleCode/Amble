import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { page, userEvent } from "vitest/browser";
import type { DesktopPermissionStatus } from "@/desktop/permissions/desktop-permissions";
import type { TestNotificationState } from "@/desktop/permissions/use-desktop-permissions";
import { NotificationSettings } from "./settings";
import { useNotificationPreferences } from "./preferences";
import { DesktopPermissionsSection } from "@/desktop/components/desktop-permissions-section";

const TRANSLATIONS: Record<string, string> = {
  "settings.sections.notifications": "Notifications",
  "settings.notifications.title": "Notifications",
  "settings.notifications.refreshAccessibility": "Refresh notification permission",
  "settings.notifications.info": "INFO_KEY",
  "settings.notifications.mode.title": "Notify me about",
  "settings.notifications.mode.mine.label": "My prompts only",
  "settings.notifications.mode.all.label": "All activity",
  "settings.notifications.mode.off.label": "Off",
  "settings.notifications.mode.mine.description":
    "Only prompts sent from this device alert you, including queued prompts. Choose which events below.",
  "settings.notifications.mode.all.description":
    "All prompts alert you, plus terminals needing attention and apps that fail to start. Choose which events below.",
  "settings.notifications.mode.off.description":
    "Turns off activity alerts on this device. Updates, errors and permission requests stay visible in Amble.",
  "settings.notifications.scopeHint":
    "Choose what interrupts you on this device. Your other devices keep their own settings.",
  "settings.notifications.digest.title": "Finish summaries",
  "settings.notifications.digest.scopeHint":
    "Routine finished work is grouped on this device. Your other devices keep their own settings.",
  "settings.notifications.digest.enabled.label": "Group finished work",
  "settings.notifications.digest.enabled.hint":
    "Combines finished-agent alerts into one summary. Permission requests, failures and terminal attention always arrive immediately.",
  "settings.notifications.digest.interval.label": "Send summary every",
  "settings.notifications.digest.interval.option": "Every {{minutes}} minutes",
  "settings.notifications.activeDeviceFirst.title":
    "Delay finished and failed alerts on other devices",
  "settings.notifications.activeDeviceFirst.hint":
    "For each computer turned on, the device you used in the last 2 minutes is alerted first. Others wait 90 seconds and are alerted only if the chat is still unread. Permission requests and questions are never delayed.",
  "settings.notifications.sound.title": "Sound & test",
  "settings.notifications.permissionsLink": "Open Permissions",
  "settings.notifications.tone.section": "Sound",
  "settings.notifications.tone.label": "Notification sound",
  "settings.notifications.tone.system": "System sound",
  "settings.notifications.tone.chime": "Chime",
  "settings.notifications.tone.ding": "Ding",
  "settings.notifications.tone.bell": "Bell",
  "settings.notifications.tone.marimba": "Marimba",
  "settings.notifications.tone.bubble": "Bubble",
  "settings.notifications.tone.soft": "Soft",
  "settings.notifications.tone.systemHint": "Your device's usual sound.",
  "settings.notifications.tone.toneHint": "Amble plays this, even in Do Not Disturb.",
  "settings.notifications.tone.mutedHint": "Turn on Play sound to hear it.",
  "settings.notifications.delivery.title": "Delivery status",
  "settings.notifications.delivery.disconnected":
    "Reconnect this computer to apply notification changes.",
  "settings.notifications.delivery.oldHost":
    "Update this computer's Amble host to use notification settings.",
  "settings.permissions.refresh": "Refresh",
  "settings.permissions.refreshing": "Refreshing...",
  "settings.notifications.permission": "Notification permission",
  "settings.notifications.playSound": "Play sound",
  "settings.notifications.playSoundHint": "Play a sound when a desktop notification arrives",
  "settings.notifications.test": "Test notification",
  "settings.notifications.testHint": "Send a notification using these settings",
  "settings.notifications.permissionRequired": "Allow notification access before testing",
  "settings.notifications.send": "Send",
  "settings.notifications.sending": "Sending...",
  "settings.notifications.sentTitle": "Test notification sent",
  "settings.notifications.sentDescription":
    "Amble handed the notification to the operating system.",
  "settings.notifications.sendFailedTitle": "Unable to send test notification",
  "settings.permissions.actions.granted": "Granted",
  "settings.permissions.actions.request": "Allow",
  "settings.permissions.actions.requesting": "Requesting...",
  "settings.permissions.title": "Permissions",
  "settings.permissions.microphone": "Microphone",
  "settings.permissions.refreshAccessibility": "Refresh permissions",
  "settings.groupInfo": "About Notifications",
};

const desktop = vi.hoisted(() => ({
  current: {
    isDesktopApp: false,
    snapshot: null as {
      checkedAt: number;
      notifications: DesktopPermissionStatus;
      microphone: DesktopPermissionStatus;
    } | null,
    isRefreshing: false,
    requestingPermission: null as "notifications" | "microphone" | null,
    testNotificationState: { status: "idle" } as TestNotificationState,
    refreshPermissions: vi.fn(async () => {}),
    requestPermission: vi.fn(async () => {}),
    sendTestNotification: vi.fn(async () => {}),
  },
}));

vi.mock("@/desktop/permissions/use-desktop-permissions", () => ({
  useDesktopPermissions: () => desktop.current,
}));

const appSettings = vi.hoisted(() => ({
  current: {
    settings: {
      notifications: { enabled: true },
    },
    isLoading: false,
    updateSettings: vi.fn(async (_updates: unknown) => {}),
  },
}));

vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAppSettings: () => appSettings.current,
}));

const desktopSettings = vi.hoisted(() => ({
  current: {
    settings: { notifications: { playSound: true } },
    isLoading: false,
    isSaving: false,
    error: null as unknown,
    updateSettings: vi.fn(async () => {}),
  },
}));

vi.mock("@/desktop/settings/desktop-settings", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDesktopSettings: () => desktopSettings.current,
}));

const hostRuntime = vi.hoisted(() => ({
  current: {
    hosts: [{ serverId: "host", label: "Home Mac" }] as Array<{ serverId: string; label: string }>,
    statuses: new Map([["host", "online"]]) as ReadonlyMap<string, string>,
    features: new Map([["host", true]]) as ReadonlyMap<string, boolean>,
  },
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeConnectionStatus: () => "online",
  useHosts: () => hostRuntime.current.hosts,
  useHostRuntimeConnectionStatuses: () => hostRuntime.current.statuses,
}));

const activeDeviceConfig = vi.hoisted(() => ({
  current: {
    config: { notifyActiveClientFirst: false } as { notifyActiveClientFirst?: boolean } | null,
    patchConfig: vi.fn(async (patch: { notifyActiveClientFirst?: boolean }) => ({
      notifyActiveClientFirst: patch.notifyActiveClientFirst === true,
    })),
  },
}));

vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => activeDeviceConfig.current,
}));

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => false,
  useHostFeatureAvailabilityMap: () => new Map([["host", true]]),
  useHostFeatureMap: () => hostRuntime.current.features,
}));

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("expo-router", () => ({
  router: { push: routerPush },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useRouter: () => ({ push: routerPush }),
}));
vi.mock("@/utils/host-routes", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildSettingsSectionRoute: (section: string) => `/settings/${section}`,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  // Interpolates like the real instance so a cadence label renders its minutes.
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      Object.entries(options ?? {}).reduce(
        (text, [name, value]) => text.replaceAll(`{{${name}}}`, String(value)),
        TRANSLATIONS[key] ?? key,
      ),
  }),
}));
// This fixture exercises the real switch's presses and state; animation frames need the native transform.
vi.mock("react-native-reanimated", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-reanimated")>();
  const { View } = await import("react-native");
  return {
    ...actual,
    default: { ...actual.default, View },
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (value: () => unknown) => ({ value: value() }),
    withTiming: (value: unknown) => value,
  };
});
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: {
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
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

const GRANTED: DesktopPermissionStatus = { state: "granted", detail: "Notifications allowed" };
const DENIED: DesktopPermissionStatus = {
  state: "denied",
  detail: "Blocked by the operating system",
};

async function mount(): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  container.style.cssText = "padding:16px;background:#121212;color:white;";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NotificationSettings />
      </QueryClientProvider>,
    );
  });
  return { container, root };
}

async function unmount(container: HTMLElement, root: Root): Promise<void> {
  await act(async () => root.unmount());
  container.remove();
}

async function mountPermissions(): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  container.style.cssText = "padding:16px;background:#121212;color:white;";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => {
    root.render(<DesktopPermissionsSection />);
  });
  return { container, root };
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  desktop.current.isDesktopApp = false;
  desktop.current.snapshot = null;
  desktop.current.isRefreshing = false;
  desktop.current.requestingPermission = null;
  desktop.current.testNotificationState = { status: "idle" };
  desktop.current.refreshPermissions.mockClear();
  desktop.current.requestPermission.mockClear();
  desktop.current.sendTestNotification.mockClear();
  desktopSettings.current.settings.notifications.playSound = true;
  desktopSettings.current.isSaving = false;
  desktopSettings.current.updateSettings.mockClear();
  appSettings.current.settings.notifications.enabled = true;
  appSettings.current.isLoading = false;
  appSettings.current.updateSettings.mockClear();
  hostRuntime.current.hosts = [{ serverId: "host", label: "Home Mac" }];
  hostRuntime.current.statuses = new Map([["host", "online"]]);
  hostRuntime.current.features = new Map([["host", true]]);
  activeDeviceConfig.current.config = { notifyActiveClientFirst: false };
  activeDeviceConfig.current.patchConfig.mockClear();
  routerPush.mockClear();
  await vi.waitFor(() => expect(useNotificationPreferences.persist.hasHydrated()).toBe(true));
  useNotificationPreferences.getState().setMode("all");
  useNotificationPreferences.getState().setCompletionDigestEnabled(false);
  useNotificationPreferences.getState().setCompletionDigestIntervalMinutes(15);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([390, 1024])("merged Notifications section renders one header at %ipx", async (width) => {
  await page.viewport(width, 844);
  const { container, root } = await mount();
  try {
    const headers = page.getByText("Notifications", { exact: true }).elements();
    expect(headers).toHaveLength(1);
    expect(page.getByTestId("ntfy-settings").elements()).toHaveLength(0);
    expect(page.getByRole("switch", { name: "Use ntfy", exact: true }).elements()).toHaveLength(0);
    // The mode choices are accessible radio rows with an accessible group name, not a select.
    const group = page.getByRole("radiogroup", { name: "Notify me about", exact: true });
    await expect.element(group).toBeVisible();
    await expect
      .element(page.getByRole("radio", { name: "My prompts only", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("radio", { name: "All activity", exact: true }))
      .toBeVisible();
    await expect.element(page.getByRole("radio", { name: "Off", exact: true })).toBeVisible();
    // The device scope is visible copy (not tooltip-only), and the old redundant row is gone.
    await expect
      .element(
        page.getByText(
          "Choose what interrupts you on this device. Your other devices keep their own settings.",
          { exact: true },
        ),
      )
      .toBeVisible();
    expect(page.getByText("Included notifications", { exact: true }).elements()).toHaveLength(0);
    // Desktop-only groups stay out of the merged section off desktop.
    expect(page.getByText("Notification permission", { exact: true }).elements()).toHaveLength(0);
    expect(page.getByText("Test notification sent", { exact: true }).elements()).toHaveLength(0);
    expect(page.getByText("Sound & test", { exact: true }).elements()).toHaveLength(0);
    expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    await page.screenshot({
      path: `../../../../../../../output/ntfy-removal-20261017/settings-${width}.png`,
    });
  } finally {
    await unmount(container, root);
  }
});

test("notify-about radio rows still switch the mode", async () => {
  await page.viewport(390, 844);
  const { container, root } = await mount();
  try {
    // The persisted default is "all"; its row is checked.
    await expect
      .element(page.getByRole("radio", { name: "All activity", exact: true }))
      .toHaveAttribute("aria-checked", "true");
    for (const [label, value] of [
      ["My prompts only", "mine"],
      ["Off", "off"],
      ["All activity", "all"],
    ] as const) {
      await page.getByRole("radio", { name: label, exact: true }).click();
      expect(useNotificationPreferences.getState().mode).toBe(value);
      await expect
        .element(page.getByRole("radio", { name: label, exact: true }))
        .toHaveAttribute("aria-checked", "true");
    }
  } finally {
    await unmount(container, root);
  }
});

test("the mode choice is the one master control: Off saves the shared notification switch off", async () => {
  await page.viewport(390, 844);
  const { container, root } = await mount();
  try {
    await page.getByRole("radio", { name: "Off", exact: true }).click();
    expect(useNotificationPreferences.getState().mode).toBe("off");
    expect(appSettings.current.updateSettings).toHaveBeenCalledTimes(1);
    const update = appSettings.current.updateSettings.mock.calls[0]?.[0] as (
      current: typeof appSettings.current.settings,
    ) => { notifications: { enabled: boolean } };
    expect(update(appSettings.current.settings).notifications.enabled).toBe(false);

    await page.getByRole("radio", { name: "All activity", exact: true }).click();
    expect(useNotificationPreferences.getState().mode).toBe("all");
    expect(appSettings.current.updateSettings).toHaveBeenCalledTimes(2);
    const restore = appSettings.current.updateSettings.mock.calls[1]?.[0] as (
      current: typeof appSettings.current.settings,
    ) => { notifications: { enabled: boolean } };
    expect(restore(appSettings.current.settings).notifications.enabled).toBe(true);
  } finally {
    await unmount(container, root);
  }
});

test("a saved notification switch off stays off until the mode is changed", async () => {
  await page.viewport(390, 844);
  appSettings.current.settings.notifications.enabled = false;
  useNotificationPreferences.getState().setMode("all");
  const { container, root } = await mount();
  try {
    await expect
      .element(page.getByRole("radio", { name: "Off", exact: true }))
      .toHaveAttribute("aria-checked", "true");
    await vi.waitFor(() => expect(useNotificationPreferences.getState().mode).toBe("off"));
  } finally {
    await unmount(container, root);
  }
});

test("notify-about radio rows rove with arrow/Home/End and keep one tab stop", async () => {
  await page.viewport(1024, 844);
  const { container, root } = await mount();
  try {
    const group = document.querySelector<HTMLElement>('[data-testid="notification-mode-radio"]');
    expect(group).not.toBeNull();
    const mine = page.getByRole("radio", { name: "My prompts only", exact: true });
    const all = page.getByRole("radio", { name: "All activity", exact: true });
    const off = page.getByRole("radio", { name: "Off", exact: true });
    // One tab stop: only the checked row is tabbable.
    expect(mine.element().getAttribute("tabindex")).toBe("-1");
    expect(all.element().getAttribute("tabindex")).toBe("0");
    expect(off.element().getAttribute("tabindex")).toBe("-1");

    all.element().focus();
    await act(async () => {
      group!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(useNotificationPreferences.getState().mode).toBe("off");
    expect(document.activeElement).toBe(off.element());

    await act(async () => {
      group!.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    });
    expect(useNotificationPreferences.getState().mode).toBe("mine");
    expect(document.activeElement).toBe(mine.element());

    await act(async () => {
      group!.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(useNotificationPreferences.getState().mode).toBe("off");
    expect(document.activeElement).toBe(off.element());

    await act(async () => {
      group!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    expect(useNotificationPreferences.getState().mode).toBe("all");
  } finally {
    await unmount(container, root);
  }
});

test("the active-device-first section names each computer and updates its setting", async () => {
  await page.viewport(390, 844);
  const { container, root } = await mount();
  try {
    const title = "Delay finished and failed alerts on other devices";
    const section = page.getByTestId("notification-active-device-first");
    await expect.element(section.getByText(title, { exact: true })).toBeVisible();
    // The explanation belongs to the section, once; the row is only the computer's name.
    expect(
      section.getByText(TRANSLATIONS["settings.notifications.activeDeviceFirst.hint"]).elements(),
    ).toHaveLength(1);
    await expect
      .element(page.getByTestId("notification-active-device-first-host"))
      .toHaveTextContent(/^Home Mac$/);
    const toggle = page.getByRole("switch", { name: `${title}: Home Mac`, exact: true });
    await expect.element(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await vi.waitFor(() =>
      expect(activeDeviceConfig.current.patchConfig).toHaveBeenCalledWith({
        notifyActiveClientFirst: true,
      }),
    );
  } finally {
    await unmount(container, root);
  }
});

test("desktop rows keep the sound toggle and test action in the behavior section", async () => {
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: GRANTED, microphone: GRANTED };
  const { container, root } = await mount();
  try {
    expect(page.getByText("Notifications", { exact: true }).elements()).toHaveLength(1);
    // The OS grant lives in Permissions, not here.
    expect(page.getByText("Notification permission", { exact: true }).elements()).toHaveLength(0);
    expect(
      page.getByRole("button", { name: "Refresh notification permission", exact: true }).elements(),
    ).toHaveLength(0);

    const playSound = page.getByRole("switch", { name: "Play sound" });
    await expect.element(playSound).toBeVisible();
    await expect.element(playSound).toHaveAttribute("aria-checked", "true");
    await playSound.click();
    expect(desktopSettings.current.updateSettings).toHaveBeenCalledWith({
      notifications: { playSound: false },
    });

    await page.getByRole("button", { name: "Send", exact: true }).click();
    expect(desktop.current.sendTestNotification).toHaveBeenCalledTimes(1);

    // The desktop rows live in their own visibly named group.
    await expect.element(page.getByText("Sound & test", { exact: true })).toBeVisible();
    // A supported, connected host needs no delivery region.
    expect(page.getByText("Delivery status", { exact: true }).elements()).toHaveLength(0);

    expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  } finally {
    await unmount(container, root);
  }
});

test.each([
  ["browser", false, 390],
  ["desktop app", true, 1024],
])("the %s offers the notification sounds and keeps the pick", async (_name, isApp, width) => {
  await page.viewport(width, 844);
  localStorage.removeItem("amble-notification-sound-v1");
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  desktop.current.isDesktopApp = isApp;
  desktop.current.snapshot = { checkedAt: 1, notifications: GRANTED, microphone: GRANTED };
  const { container, root } = await mount();
  try {
    await page.getByRole("button", { name: "Notification sound: System sound" }).click();
    for (const name of ["Chime", "Ding", "Bell", "Marimba", "Bubble", "Soft"]) {
      await expect.element(page.getByText(name, { exact: true })).toBeVisible();
    }
    await page.getByText("Marimba", { exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Notification sound: Marimba" }))
      .toBeVisible();
    expect(localStorage.getItem("amble-notification-sound-v1")).toBe("marimba");
    expect(play).toHaveBeenCalledTimes(1);
  } finally {
    play.mockRestore();
    localStorage.removeItem("amble-notification-sound-v1");
    await unmount(container, root);
  }
});

test("the sound can still be picked while Play sound is off, with a note that it is muted", async () => {
  desktop.current.isDesktopApp = true;
  desktopSettings.current.settings.notifications.playSound = false;
  const { container, root } = await mount();
  try {
    await expect.element(page.getByText("Turn on Play sound to hear it.")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Notification sound: System sound" }))
      .toBeEnabled();
  } finally {
    await unmount(container, root);
  }
});

test("delivery status groups disconnected and older hosts in one region", async () => {
  await page.viewport(390, 844);
  hostRuntime.current.hosts = [
    { serverId: "offline", label: "Studio Mac with a very long computer name" },
    { serverId: "old", label: "Build box" },
    { serverId: "ready", label: "Home Mac" },
  ];
  hostRuntime.current.statuses = new Map([
    ["offline", "offline"],
    ["old", "online"],
    ["ready", "online"],
  ]);
  hostRuntime.current.features = new Map([
    ["offline", true],
    ["old", false],
    ["ready", true],
  ]);
  const { container, root } = await mount();
  try {
    await expect.element(page.getByText("Delivery status", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Studio Mac with a very long computer name")).toBeVisible();
    await expect
      .element(
        page.getByText("Reconnect this computer to apply notification changes.", { exact: true }),
      )
      .toBeVisible();
    await expect.element(page.getByText("Build box", { exact: true })).toBeVisible();
    await expect
      .element(
        page.getByText("Update this computer's Amble host to use notification settings.", {
          exact: true,
        }),
      )
      .toBeVisible();
    // The supported host is not listed, and the whole region stays within the viewport.
    const delivery = page.getByTestId("notification-delivery");
    expect(delivery.getByText("Home Mac", { exact: true }).elements()).toHaveLength(0);
    expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  } finally {
    await unmount(container, root);
  }
});

test("finish summaries stay off until this device opts in, then reveal their cadence", async () => {
  await page.viewport(390, 844);
  const { container, root } = await mount();
  try {
    // The opt-in is off by default, and the cadence stays hidden until it applies.
    await expect.element(page.getByText("Finish summaries", { exact: true })).toBeVisible();
    const groupDigest = page.getByRole("switch", { name: "Group finished work", exact: true });
    await expect.element(groupDigest).toHaveAttribute("aria-checked", "false");
    expect(page.getByTestId("notification-digest-interval").elements()).toHaveLength(0);

    await groupDigest.click();
    expect(useNotificationPreferences.getState().completionDigest).toEqual({
      enabled: true,
      intervalMinutes: 15,
    });
    await expect.element(groupDigest).toHaveAttribute("aria-checked", "true");
    const cadence = page.getByRole("button", { name: "Send summary every: Every 15 minutes" });
    await expect.element(cadence).toBeVisible();

    await cadence.click();
    await page.getByRole("menuitem", { name: "Every 5 minutes", exact: true }).click();
    expect(useNotificationPreferences.getState().completionDigest.intervalMinutes).toBe(5);
    await expect
      .element(page.getByRole("button", { name: "Send summary every: Every 5 minutes" }))
      .toBeVisible();

    // The cadence belongs to this choice: turning summaries off withdraws it.
    await groupDigest.click();
    expect(useNotificationPreferences.getState().completionDigest).toEqual({
      enabled: false,
      intervalMinutes: 5,
    });
    expect(page.getByTestId("notification-digest-interval").elements()).toHaveLength(0);
    // The existing per-device mode choice is untouched by the digest.
    expect(useNotificationPreferences.getState().mode).toBe("all");
    expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  } finally {
    await unmount(container, root);
  }
});

test("the digest switch waits for preferences just like the notify-about rows", async () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  const { container, root } = await mount();
  try {
    await expect
      .element(page.getByRole("switch", { name: "Group finished work", exact: true }))
      .toHaveAttribute("aria-checked", "true");
    await expect
      .element(page.getByRole("button", { name: "Send summary every: Every 15 minutes" }))
      .toBeVisible();
    expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  } finally {
    await unmount(container, root);
  }
});

test("permissions link is keyboard reachable and navigates without requesting a grant", async () => {
  await page.viewport(1024, 844);
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: DENIED, microphone: GRANTED };
  const { container, root } = await mount();
  try {
    const link = page.getByTestId("desktop-notifications-permissions-link");
    await expect.element(link).toBeVisible();
    link.element().focus();
    expect(document.activeElement).toBe(link.element());
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(routerPush).toHaveBeenCalledWith("/settings/notifications"));
    // A navigation link never requests the OS grant.
    expect(desktop.current.requestPermission).not.toHaveBeenCalled();
    // The test action stays disabled while access is missing.
    await expect.element(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  } finally {
    await unmount(container, root);
  }
});

test("test result message renders inside the merged section", async () => {
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: GRANTED, microphone: GRANTED };
  desktop.current.testNotificationState = { status: "success" };
  const { container, root } = await mount();
  try {
    await expect.element(page.getByTestId("desktop-notifications-test-success")).toBeVisible();
    await expect.element(page.getByText("Test notification sent", { exact: true })).toBeVisible();
  } finally {
    await unmount(container, root);
  }
});

test.each([
  [
    "denied",
    { state: "denied", detail: "Blocked by the operating system" } as DesktopPermissionStatus,
  ],
  ["unknown", { state: "unknown", detail: "Not checked yet" } as DesktopPermissionStatus],
])("permission state %s keeps the test action disabled", async (_state, status) => {
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: status, microphone: GRANTED };
  const { container, root } = await mount();
  try {
    expect(page.getByText("Granted", { exact: true }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  } finally {
    await unmount(container, root);
  }
});

test("Permissions section owns microphone and notification grants", async () => {
  await page.viewport(1024, 844);
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: GRANTED, microphone: DENIED };
  const { container, root } = await mountPermissions();
  try {
    // The section heading is hidden (heading={false}) where it is embedded; its refresh
    // control identifies it.
    await expect
      .element(page.getByRole("button", { name: "Refresh permissions", exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("Microphone", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Notifications", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Granted", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText("Blocked by the operating system", { exact: true }))
      .toBeVisible();
    expect(container.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  } finally {
    await unmount(container, root);
  }
});

test("Permissions section requests the matching grant", async () => {
  await page.viewport(1024, 844);
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: DENIED, microphone: DENIED };
  const { container, root } = await mountPermissions();
  try {
    const allowButtons = page.getByRole("button", { name: "Allow", exact: true });
    expect(allowButtons.elements()).toHaveLength(2);
    await allowButtons.nth(0).click();
    expect(desktop.current.requestPermission).toHaveBeenCalledWith("microphone");
    await allowButtons.nth(1).click();
    expect(desktop.current.requestPermission).toHaveBeenCalledWith("notifications");
  } finally {
    await unmount(container, root);
  }
});

test("Permissions section refresh asks for the full snapshot", async () => {
  await page.viewport(1024, 844);
  desktop.current.isDesktopApp = true;
  desktop.current.snapshot = { checkedAt: 1, notifications: GRANTED, microphone: GRANTED };
  const { container, root } = await mountPermissions();
  try {
    await page.getByRole("button", { name: "Refresh permissions", exact: true }).click();
    expect(desktop.current.refreshPermissions).toHaveBeenCalledTimes(1);
  } finally {
    await unmount(container, root);
  }
});
