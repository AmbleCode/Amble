import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import {
  BotIsolationSetting,
  ContextHandoffSettings,
  ChatPerformanceSettings,
  ContextHandoffNotice,
  WorkspaceCleanupSettings,
} from "./index";

interface ChatConfig {
  autoContextHandoff?: boolean;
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
interface Agent {
  id: string;
  workspaceId: string;
  labels: Record<string, string>;
}
const fixture = vi.hoisted(() => ({
  configs: {} as Record<string, ChatConfig>,
  connected: true,
  owner: true,
  isolation: true,
  patch: vi.fn<(id: string, patch: ChatConfig) => Promise<ChatConfig>>(),
  agents: new Map<string, Agent>(),
  update: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: (id: string) => ({
    config: fixture.configs[id],
    patchConfig: (patch: ChatConfig) => fixture.patch(id, patch),
  }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => ({ updateAgent: fixture.update }),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          agents: fixture.agents,
          agentDetails: new Map(),
          serverInfo: {
            permissions: fixture.owner ? ["daemon.manage"] : [],
            features: { botIsolation: fixture.isolation },
          },
        },
      },
    }),
}));
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: fixture.navigate }));
let root: Root;
let container: HTMLDivElement;
async function show(children: React.ReactNode) {
  await act(async () => root.render(children));
}
beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.configs = {
    host: {
      autoContextHandoff: false,
      autoArchiveFinishedSubagents: false,
      loadOnlyVisibleChats: false,
    },
    other: { autoContextHandoff: false },
    old: {},
  };
  fixture.connected = true;
  fixture.owner = true;
  fixture.isolation = true;
  fixture.agents.clear();
  fixture.patch.mockReset();
  fixture.update.mockReset();
  fixture.navigate.mockReset();
  fixture.patch.mockImplementation(async (id, patch) => {
    fixture.configs[id] = { ...fixture.configs[id], ...patch };
    return fixture.configs[id]!;
  });
  container = document.createElement("div");
  container.style.cssText = `max-width:720px;margin:auto;padding:24px;background:${darkTheme.colors.surface0};min-height:700px`;
  document.body.style.margin = "0";
  document.body.append(container);
  root = createRegistriesRoot(container);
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

test.each([390, 1100])(
  "real settings switch and history links remain readable at %ipx",
  async (width) => {
    await page.viewport(width, 780);
    fixture.agents.set("original", {
      id: "original",
      workspaceId: "workspace",
      labels: {
        "amble.context-handoff.state": "continued",
        "amble.context-handoff.next": "new",
      },
    });
    fixture.agents.set("new", {
      id: "new",
      workspaceId: "workspace",
      labels: { "amble.context-handoff.previous": "original" },
    });
    await show(
      <>
        <ContextHandoffSettings serverId="host" />
        <ContextHandoffNotice serverId="host" agentId="original" />
      </>,
    );
    const toggle = page.getByRole("switch", { name: "Automatic context handoff" });
    await expect.element(toggle).not.toBeChecked();
    await toggle.click();
    await expect.element(toggle).toBeChecked();
    expect(fixture.patch).toHaveBeenCalledWith("host", { autoContextHandoff: true });
    await page.getByRole("button", { name: "Open continuing agent" }).click();
    expect(fixture.navigate).toHaveBeenCalledWith({
      serverId: "host",
      agentId: "new",
      workspaceId: "workspace",
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../output/context-handoff-20261005/settings-history-${width}.png`,
    });
    await show(<ContextHandoffNotice serverId="host" agentId="new" />);
    await page.getByRole("button", { name: "Previous conversation" }).click();
    expect(fixture.navigate).toHaveBeenLastCalledWith({
      serverId: "host",
      agentId: "original",
      workspaceId: "workspace",
    });
  },
);
test("old hosts hide the setting; disconnected current hosts cannot send a patch", async () => {
  await show(<ContextHandoffSettings serverId="old" />);
  expect(container.querySelector('[role="switch"]')).toBeNull();
  fixture.connected = false;
  await show(<ContextHandoffSettings serverId="host" />);
  await expect
    .element(page.getByRole("switch", { name: "Automatic context handoff" }))
    .toBeDisabled();
  expect(fixture.patch).not.toHaveBeenCalled();
});
test.each([390, 1100])("host performance switches persist independently at %ipx", async (width) => {
  await page.viewport(width, 860);
  fixture.agents.set("same", {
    id: "same",
    workspaceId: "workspace",
    labels: { "amble.context-handoff.state": "continued_here" },
  });
  await show(
    <>
      <ContextHandoffSettings serverId="host" />
      <ChatPerformanceSettings serverId="host" />
      <WorkspaceCleanupSettings serverId="host" />
      <ContextHandoffNotice serverId="host" agentId="same" />
    </>,
  );
  await page.getByRole("switch", { name: "Automatically archive finished subagents" }).click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { autoArchiveFinishedSubagents: true });
  await page.getByRole("switch", { name: "Load only visible chats" }).click();
  expect(fixture.patch).toHaveBeenLastCalledWith("host", { loadOnlyVisibleChats: true });
  await expect
    .element(page.getByRole("switch", { name: "Automatically archive finished subagents" }))
    .toBeChecked();
  await expect
    .element(page.getByRole("switch", { name: "Automatic context handoff" }))
    .not.toBeChecked();
  expect(container.textContent).toContain("Earlier messages remain in this chat");
  expect(container.querySelector('[role="button"]')).toBeNull();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../output/chat-continuity-20261014/settings-${width}.png`,
  });
  await show(<ChatPerformanceSettings serverId="old" />);
  expect(container.querySelector('[role="switch"]')).toBeNull();
});

test("failed save retains the saved value and shows recovery without duplicate requests", async () => {
  let reject!: (reason: Error) => void;
  fixture.patch.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  await show(<ContextHandoffSettings serverId="host" />);
  const toggle = page.getByRole("switch", { name: "Automatic context handoff" });
  await toggle.click();
  await expect.element(toggle).toBeDisabled();
  await expect.element(toggle).not.toBeChecked();
  expect(fixture.patch).toHaveBeenCalledOnce();
  await act(async () => reject(new Error("private host failure")));
  await expect.element(page.getByText(/CONTEXT_HANDOFF_SETTING_FAILED/)).toBeVisible();
  await expect.element(toggle).not.toBeChecked();
  expect(container.textContent).not.toContain("private host failure");
});
test("late save failure cannot replace a newly selected host's state", async () => {
  let reject!: (reason: Error) => void;
  fixture.patch.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  await show(<ContextHandoffSettings serverId="host" />);
  await page.getByRole("switch", { name: "Automatic context handoff" }).click();
  await show(<ContextHandoffSettings serverId="other" />);
  await act(async () => reject(new Error("old host offline")));
  await expect
    .element(page.getByRole("switch", { name: "Automatic context handoff" }))
    .not.toBeChecked();
  expect(container.textContent).not.toContain("CONTEXT_HANDOFF_SETTING_FAILED");
  expect(fixture.patch).toHaveBeenCalledOnce();
});
test("cancel uses existing metadata authority and retains other labels", async () => {
  fixture.agents.set("original", {
    id: "original",
    workspaceId: "workspace",
    labels: {
      personal: "keep",
      "amble.context-handoff.state": "preparing",
    },
  });
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  await page.getByRole("button", { name: "Cancel handoff" }).click();
  expect(fixture.update).toHaveBeenCalledWith("original", {
    labels: {
      "amble.context-handoff.state": "canceled",
    },
  });
});
test("failure exposes a retained successor but never navigates to another workspace", async () => {
  fixture.agents.set("original", {
    id: "original",
    workspaceId: "workspace",
    labels: {
      "amble.context-handoff.state": "failed",
      "amble.context-handoff.next": "new",
    },
  });
  fixture.agents.set("new", {
    id: "new",
    workspaceId: "another-project",
    labels: { "amble.context-handoff.previous": "original" },
  });
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  expect(container.querySelector('[role="button"]')).toBeNull();
  fixture.agents.get("new")!.workspaceId = "workspace";
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  await page.getByRole("button", { name: "Open new agent" }).click();
  expect(fixture.navigate).toHaveBeenCalledWith({
    serverId: "host",
    agentId: "new",
    workspaceId: "workspace",
  });
});

test("a middle handoff keeps both earlier history and later continuation reachable", async () => {
  fixture.agents.set("previous", {
    id: "previous",
    workspaceId: "workspace",
    labels: { "amble.context-handoff.next": "middle" },
  });
  fixture.agents.set("middle", {
    id: "middle",
    workspaceId: "workspace",
    labels: {
      "amble.context-handoff.state": "continued",
      "amble.context-handoff.next": "new",
      "amble.context-handoff.previous": "previous",
    },
  });
  fixture.agents.set("new", {
    id: "new",
    workspaceId: "workspace",
    labels: { "amble.context-handoff.previous": "middle" },
  });
  await show(<ContextHandoffNotice serverId="host" agentId="middle" />);
  await page.getByRole("button", { name: "Previous conversation" }).click();
  expect(fixture.navigate).toHaveBeenLastCalledWith({
    serverId: "host",
    agentId: "previous",
    workspaceId: "workspace",
  });
  await page.getByRole("button", { name: "Open continuing agent" }).click();
  expect(fixture.navigate).toHaveBeenLastCalledWith({
    serverId: "host",
    agentId: "new",
    workspaceId: "workspace",
  });
});

test.each([390, 1100])("a task-boundary suggestion is reachable at %ipx", async (width) => {
  await page.viewport(width, 800);
  fixture.agents.set("original", {
    id: "original",
    workspaceId: "workspace",
    labels: {
      "amble.context-handoff.suggestion": "research-to-implementation",
      "amble.context-handoff.suggestion-id": "research-to-implementation|turn-1|||plan",
    },
  });
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  expect(container.textContent).toContain("Research finished");
  expect(container.textContent).not.toContain("PRIVATE");
  await page.getByRole("button", { name: "Start handoff" }).click();
  expect(fixture.update).toHaveBeenCalledWith("original", {
    labels: {
      "amble.context-handoff.accept": "research-to-implementation|turn-1|||plan",
    },
  });
  await page.getByRole("button", { name: "Dismiss" }).click();
  expect(fixture.update).toHaveBeenLastCalledWith("original", {
    labels: {
      "amble.context-handoff.suggestion": "",
      "amble.context-handoff.suggestion-id": "",
      "amble.context-handoff.suggestion-dismissed": "research-to-implementation|turn-1|||plan",
    },
  });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../output/context-handoff-20261024/suggestion-${width}.png`,
  });
});

test("a failed suggestion request shows recovery without losing the suggestion", async () => {
  fixture.agents.set("original", {
    id: "original",
    workspaceId: "workspace",
    labels: {
      "amble.context-handoff.suggestion": "milestone-review",
      "amble.context-handoff.suggestion-id": "milestone-review|turn-2|||debug",
    },
  });
  fixture.update.mockRejectedValueOnce(new Error("private host failure"));
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  await page.getByRole("button", { name: "Start handoff" }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("CONTEXT_HANDOFF_SUGGESTION_FAILED");
  expect(container.textContent).not.toContain("private host failure");
  expect(container.textContent).toContain("Milestone or review finished");
});

test.each([390, 1100])("the preserved handoff record stays readable at %ipx", async (width) => {
  await page.viewport(width, 900);
  fixture.agents.set("original", {
    id: "original",
    workspaceId: "workspace",
    labels: {
      "amble.context-handoff.state": "continued_here",
      "amble.context-handoff.summary": "Objective: ship the phase handoff.",
      "amble.context-handoff.plan": "- add boundary evidence",
      "amble.context-handoff.assignments": "- worker: notice and tests",
      "amble.context-handoff.pending-checks": "- compact browser flow",
    },
  });
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  expect(container.textContent).toContain("Preserved handoff");
  expect(container.textContent).toContain("Objective: ship the phase handoff.");
  expect(container.textContent).toContain("Plan: - add boundary evidence");
  expect(container.textContent).toContain("Assignments: - worker: notice and tests");
  expect(container.textContent).toContain("Pending checks: - compact browser flow");
  expect(container.textContent).toContain("Full handoff text remains in this conversation.");
  expect(container.querySelector('[role="button"]')).toBeNull();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../output/context-handoff-20261024/preserved-${width}.png`,
  });
  fixture.agents.clear();
  await show(<ContextHandoffNotice serverId="host" agentId="original" />);
  expect(container.textContent).toBe("");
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
