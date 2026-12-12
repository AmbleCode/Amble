import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import { BotIsolationSetting, ChatPerformanceSettings } from "./index";

interface ChatConfig {
  autoArchiveFinishedSubagents?: boolean;
  loadOnlyVisibleChats?: boolean;
  autoUnloadHiddenChats?: boolean;
  hiddenChatUnloadGraceMinutes?: number;
  unloadChatsUnderMemoryPressure?: boolean;
  idleChatUnloadAfterMinutes?: number;
  chordsBotsOnOwnComputer?: boolean;
}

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
const fixture = vi.hoisted(() => ({
  configs: {} as Record<string, ChatConfig>,
  connected: true,
  owner: true,
  isolation: true,
  patch: vi.fn<(id: string, patch: ChatConfig) => Promise<ChatConfig>>(),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: (id: string) => ({
    config: fixture.configs[id],
    patchConfig: (patch: ChatConfig) => fixture.patch(id, patch),
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: fixture.owner ? ["daemon.manage"] : [],
            features: { botIsolation: fixture.isolation },
          },
        },
      },
    }),
}));
let root: Root;
let container: HTMLDivElement;
async function show(children: React.ReactNode) {
  await act(async () => root.render(children));
}
beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.configs = {
    host: {
      autoArchiveFinishedSubagents: false,
      loadOnlyVisibleChats: false,
    },
    other: {},
    old: {},
  };
  fixture.connected = true;
  fixture.owner = true;
  fixture.isolation = true;
  fixture.patch.mockReset();
  fixture.patch.mockImplementation(async (id, patch) => {
    fixture.configs[id] = { ...fixture.configs[id], ...patch };
    return fixture.configs[id]!;
  });
  container = document.createElement("div");
  container.style.cssText = `max-width:720px;margin:auto;padding:24px;background:${darkTheme.colors.surface0};min-height:700px`;
  document.body.style.margin = "0";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

test.each([390, 1100])(
  "hidden runtime settings use actual Performance controls at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    fixture.configs.host = {
      ...fixture.configs.host,
      autoUnloadHiddenChats: true,
      hiddenChatUnloadGraceMinutes: 10,
      unloadChatsUnderMemoryPressure: false,
    };
    await show(<ChatPerformanceSettings serverId="host" />);
    const automatic = page.getByRole("switch", {
      name: "Unload finished hidden chats automatically",
      exact: true,
    });
    await expect.element(automatic).toBeChecked();
    const grace = page.getByRole("button", { name: "Idle minutes before unloading: 10 minutes" });
    await expect.element(grace).toBeVisible();
    await grace.click();
    await page.getByRole("menuitem", { name: "30 minutes", exact: true }).click();
    expect(fixture.patch).toHaveBeenLastCalledWith("host", { hiddenChatUnloadGraceMinutes: 30 });
    await automatic.click();
    expect(fixture.patch).toHaveBeenLastCalledWith("host", { autoUnloadHiddenChats: false });
    await page
      .getByRole("switch", { name: "Also unload idle chats under memory pressure", exact: true })
      .click();
    expect(fixture.patch).toHaveBeenLastCalledWith("host", {
      unloadChatsUnderMemoryPressure: true,
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../output/auto-unload-hidden-chats-20261022/performance-${width}.png`,
    });
  },
);

test.each(["old", "disconnected", "developer", "save-failure"])(
  "unload settings preserve scope and saved state for %s",
  async (reason) => {
    if (reason !== "old")
      fixture.configs.host = {
        ...fixture.configs.host,
        autoUnloadHiddenChats: true,
        hiddenChatUnloadGraceMinutes: 10,
        unloadChatsUnderMemoryPressure: false,
      };
    if (reason === "disconnected") fixture.connected = false;
    if (reason === "developer") fixture.owner = false;
    if (reason === "save-failure") fixture.patch.mockRejectedValue(new Error("offline"));
    await show(<ChatPerformanceSettings serverId="host" />);
    if (reason === "old")
      expect(container.textContent).not.toContain("Unload finished hidden chats automatically");
    else {
      const control = page.getByRole("switch", {
        name: "Unload finished hidden chats automatically",
        exact: true,
      });
      if (reason !== "save-failure") {
        await expect.element(control).toBeDisabled();
        expect(fixture.patch).not.toHaveBeenCalled();
      } else {
        await control.click();
        await expect
          .element(page.getByRole("alert"))
          .toHaveTextContent("CHAT_UNLOAD_SETTING_FAILED");
        await expect.element(control).toBeChecked();
      }
    }
  },
);

test.each([390, 1100])("host performance switches persist independently at %ipx", async (width) => {
  await page.viewport(width, 860);
  await show(<ChatPerformanceSettings serverId="host" />);
  await page.getByRole("switch", { name: "Automatically archive finished subagents" }).click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { autoArchiveFinishedSubagents: true });
  await page.getByRole("switch", { name: "Load only visible chats" }).click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { loadOnlyVisibleChats: true });
  await expect
    .element(page.getByRole("switch", { name: "Automatically archive finished subagents" }))
    .toBeChecked();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../output/chat-continuity-20261014/settings-${width}.png`,
  });
  await show(<ChatPerformanceSettings serverId="old" />);
  expect(container.querySelector('[role="switch"]')).toBeNull();
});

test.each([390, 1100])("idle chat unloading control saves Off and waits at %ipx", async (width) => {
  await page.viewport(width, 900);
  fixture.configs.host = { ...fixture.configs.host, idleChatUnloadAfterMinutes: 2 };
  await show(<ChatPerformanceSettings serverId="host" />);
  const select = page.getByRole("button", { name: "Unload idle chats: 2 min" });
  await expect.element(select).toBeVisible();
  await expect
    .element(page.getByText("Saved chats resume on your next message.", { exact: false }))
    .toBeVisible();
  await select.click();
  await page.getByRole("menuitem", { name: "10 min", exact: true }).click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { idleChatUnloadAfterMinutes: 10 });
  await page.getByRole("button", { name: "Unload idle chats: 10 min" }).click();
  await page.getByRole("menuitem", { name: "Off", exact: true }).click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { idleChatUnloadAfterMinutes: 0 });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
});

test("idle chat unloading control stays hidden for a host without the setting and is disabled for non-owners", async () => {
  await show(<ChatPerformanceSettings serverId="old" />);
  expect(container.textContent).not.toContain("Unload idle chats");
  fixture.configs.host = { ...fixture.configs.host, idleChatUnloadAfterMinutes: 2 };
  fixture.owner = false;
  await show(<ChatPerformanceSettings serverId="host" />);
  await expect
    .element(page.getByRole("button", { name: "Unload idle chats: 2 min" }))
    .toBeDisabled();
  expect(fixture.patch).not.toHaveBeenCalled();
});

test("Bot isolation moved from Performance to Settings > Bots", async () => {
  fixture.configs.host = { ...fixture.configs.host, idleChatUnloadAfterMinutes: 2 };
  await show(<ChatPerformanceSettings serverId="host" />);
  expect(container.textContent).not.toContain("Run Bots on their own computer");
});

test("Bot isolation is on by default and saves an explicit off", async () => {
  fixture.configs.host = { ...fixture.configs.host };
  await show(<BotIsolationSetting serverId="host" />);
  const isolate = page.getByRole("switch", {
    name: "Run Bots on their own computer",
    exact: true,
  });
  await expect.element(isolate).toBeChecked();
  await isolate.click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { chordsBotsOnOwnComputer: false });
});

test("Bot isolation is disabled with an explanation on a host without the feature", async () => {
  fixture.isolation = false;
  await show(<BotIsolationSetting serverId="host" />);
  const isolate = page.getByRole("switch", {
    name: "Run Bots on their own computer",
    exact: true,
  });
  await expect.element(isolate).toBeDisabled();
  await expect.element(page.getByText(/needs a newer Amble/)).toBeVisible();
  expect(fixture.patch).not.toHaveBeenCalled();
});

test("Bot isolation tells a non-owner only the owner can change it", async () => {
  fixture.owner = false;
  await show(<BotIsolationSetting serverId="host" />);
  const isolate = page.getByRole("switch", {
    name: "Run Bots on their own computer",
    exact: true,
  });
  await expect.element(isolate).toBeDisabled();
  await expect.element(page.getByText("Only the computer owner can change this.")).toBeVisible();
  await expect.element(page.getByText(/needs a newer Amble/)).not.toBeInTheDocument();
});
