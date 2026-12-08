import { withComposerTestDouble } from "./testing/composer-test-double";
import React, { act, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DotsWorkspace, type BotsConversationControls } from "./workspace";
import { createDotsRepository } from "./repository";
import { addDot, addPage, addSpace, editPage, removeDot } from "./actions";
import { MASCOT_CHOICES } from "./mascot-characters";
import { emptyDotsData, type Dot, type DotsData, type Page } from "./model";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { CommandCenterProvider } from "@/command-center/provider";
import { FormTextInput } from "@/components/ui/form-field";
import { useRetainedPanelActive } from "@/components/retained-panel";
import type { DotsWorkspaceActions } from "./dot-home";
import { BotSettingsToggle } from "./bot-settings-pane";

/** Reanimated web teardown races overlay animations; the repo menu tests use the same reduced-motion config. */
function MotionlessWorkspace(props: React.ComponentProps<typeof DotsWorkspace>) {
  return (
    // The workspace's shortcuts and menus come from the app's command center.
    <CommandCenterProvider>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      <DotsWorkspace {...props} />
    </CommandCenterProvider>
  );
}
const appearance = vi.hoisted(() => ({ mode: "light" }));
/** The Bots overview's own row menus; the sidebar list has a separate roster menu per Bot. */
const overview = () => page.getByTestId("bots-overview");
const retainedFormHeader = { title: "Retained form" };

function noWorkspaceAction() {}
test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "an unnamed bot opens its settings, and no New chat is offered at %s %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    let stored: string | null = null;
    const repository = createDotsRepository({
      getItem: async () => stored,
      setItem: async (_key, value) => {
        stored = value;
      },
      removeItem: async () => {
        stored = null;
      },
    });
    await repository.load();
    repository.change(() => ({
      ...emptyDotsData(),
      dots: [
        { id: "writer", name: "Writer", instructions: "", spaceId: null },
        { id: "unnamed", name: "   ", instructions: "", spaceId: null, composerDraftId: "draft" },
      ],
      selectedDotId: "writer",
      tasks: { unnamed: "Keep this unfinished task" },
      chats: [
        {
          draftId: "saved",
          dotId: "writer",
          pageId: null,
          title: "Existing conversation",
          createdAt: 1,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
      ],
    }));
    const before = repository.getSnapshot().data;
    const prepareChat = vi.fn();
    const settingsDot = vi.fn();
    function Fixture() {
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      const [actions] = useState<DotsWorkspaceActions>(() =>
        withComposerTestDouble(
          {
            change: repository.change,
            createId: () => "created",
            confirm: async () => false,
            prepareChat,
            settingsDot,
          },
          () => repository.getSnapshot().data,
        ),
      );
      return (
        <MotionlessWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noWorkspaceAction}
          copyBackup={noWorkspaceAction}
          reloadSaved={noWorkspaceAction}
        />
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    Object.assign(container.style, { height: "100vh", display: "flex" });
    const root = createRoot(container);
    const openNavigation = async () => {
      if (width < 900)
        await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
    };
    const openBots = async () => {
      // A phone has no sidebar: its menu button shows the Bots overview, and pressed again on
      // the overview it opens the app's main menu, so press it only away from the overview.
      if (width < 900) {
        if (!overview().query()) await openNavigation();
      } else await page.getByRole("button", { name: "Messages overview", exact: true }).click();
      await expect.element(overview()).toBeVisible();
    };
    try {
      await act(async () => root.render(<Fixture />));
      await overview()
        .getByRole("button", { name: "More actions for Unnamed bot", exact: true })
        .click();
      // A bot has one running chat, so no menu offers to start another.
      await expect
        .element(page.getByRole("menuitem", { name: /New chat with/ }))
        .not.toBeInTheDocument();
      await page.getByRole("menuitem", { name: "Edit Unnamed bot settings", exact: true }).click();
      await expect.element(page.getByRole("textbox", { name: "Specialist name" })).toBeVisible();
      expect(settingsDot).toHaveBeenLastCalledWith("unnamed");
      expect(repository.getSnapshot().data.dots[1].composerDraftId).toBe("draft");
      await page.screenshot({
        path: `../../../../../../../output/specialist-settings-20261022/unnamed-${width}-${mode}.png`,
      });
      await page.getByRole("textbox", { name: "Specialist name" }).fill("Researcher");
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await openBots();
      await expect
        .element(page.getByRole("button", { name: "New chat", exact: true }))
        .not.toBeInTheDocument();
      await openBots();
      await overview()
        .getByRole("button", { name: "More actions for Researcher", exact: true })
        .click();
      await expect
        .element(page.getByRole("menuitem", { name: /New chat with/ }))
        .not.toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      await openBots();
      // New bot asks for a name first; nothing is made until Create.
      await overview().getByRole("button", { name: "New bot", exact: true }).click();
      await expect.element(page.getByRole("textbox", { name: "Bot name" })).toHaveValue("");
      expect(repository.getSnapshot().data.dots).toHaveLength(2);
      await page.getByRole("textbox", { name: "Bot name" }).fill("Analyst");
      await page.getByTestId("bot-create-bot-submit").click();
      await vi.waitFor(() => expect(repository.getSnapshot().data.dots).toHaveLength(3));
      expect(repository.getSnapshot().data.dots[2]).toMatchObject({
        id: "created",
        name: "Analyst",
      });
      // The new Bot opens; its settings stay closed until asked for.
      expect(settingsDot).not.toHaveBeenCalledWith("created");
      expect(repository.getSnapshot().data.tasks).toEqual(before.tasks);
      expect(repository.getSnapshot().data.chats).toEqual(before.chats);
      expect(prepareChat).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("footer items open as popups over the work, not pages", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 900);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
    chats: [
      {
        draftId: "writer-chat",
        dotId: "writer",
        pageId: null,
        title: "Draft",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  }));
  const loadMemories = vi.fn(async () => [
    {
      id: "m1",
      title: "Tone of voice",
      text: "Keep it plain and short.",
      revision: 1,
      enabled: true,
      deleted: false,
      origin: { method: "manual", agentId: "agent", createdAt: 1 },
      updatedAt: 1,
    },
  ]);
  const settingsDot = vi.fn();
  const schedules = vi.fn();
  const knowledge = vi.fn();
  const schedulesFor = vi.fn();
  const knowledgeFor = vi.fn();
  function Fixture() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [footerActions] = useState(() => ({ schedulesFor, knowledgeFor }));
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "created",
          confirm: async () => true,
          prepareChat: noWorkspaceAction,
          settingsDot,
          schedules,
          knowledge,
          loadMemories: loadMemories as unknown as DotsWorkspaceActions["loadMemories"],
        },
        () => repository.getSnapshot().data,
      ),
    );
    return (
      <MotionlessWorkspace
        snapshot={snapshot}
        actions={actions}
        retry={noWorkspaceAction}
        copyBackup={noWorkspaceAction}
        reloadSaved={noWorkspaceAction}
        footerActions={footerActions}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  Object.assign(container.style, { height: "100vh", display: "flex" });
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture />));
    await page.getByRole("button", { name: "Open bot Writer", exact: true }).click();
    // Each footer item opens as a popup with a Close button, never a page.
    await page.getByRole("button", { name: "Scheduled & activity", exact: true }).click();
    await expect.element(page.getByTestId("bot-activity-page")).toBeVisible();
    await expect.element(page.getByTestId("bot-activity-bot-writer")).toBeVisible();
    await expect.element(page.getByTestId("bot-board")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByTestId("bot-activity-page")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Memories & research", exact: true }).click();
    await expect.element(page.getByTestId("bot-memories-page")).toBeVisible();
    await expect.element(page.getByText("Tone of voice")).toBeVisible();
    expect(loadMemories).toHaveBeenCalledWith("host", "agent");
    await expect
      .element(
        page.getByText("No removed bots. A bot you remove appears here so you can restore it."),
      )
      .toBeVisible();
    // Opening a memory closes the popup first, so the Bot's memories open in plain view.
    await page.getByTestId("bot-memory-m1").click();
    expect(knowledgeFor).toHaveBeenCalledWith("writer");
    knowledgeFor.mockClear();
    await expect.element(page.getByTestId("bot-memories-page")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Bots settings", exact: true }).click();
    await expect.element(page.getByTestId("bot-utility-settings")).toBeVisible();
    await expect.element(page.getByText("Defaults for all bots")).toBeVisible();
    // Backup lives in the Advanced drawer, not on the page itself.
    await expect.element(page.getByTestId("chords-settings-advanced")).toBeVisible();
    expect(settingsDot).not.toHaveBeenCalled();
    expect(schedules).not.toHaveBeenCalled();
    expect(knowledge).not.toHaveBeenCalled();
    expect(schedulesFor).not.toHaveBeenCalled();
    expect(knowledgeFor).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByTestId("bot-utility-settings")).not.toBeInTheDocument();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

// The toggle lives in the conversation header, so the fixture renders only that control.
function renderToggleOnly(controls: BotsConversationControls) {
  return controls.botSettings ? (
    <BotSettingsToggle open={controls.botSettings.open} toggle={controls.botSettings.toggle} />
  ) : undefined;
}

test("the right-panel icon opens bot settings beside the chat and closes them", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 900);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
  }));
  const settingsDot = vi.fn();
  const memoriesFor = vi.fn();
  const knowledgeFor = vi.fn();
  function Fixture() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [footerActions] = useState(() => ({
      memoriesFor,
      knowledgeFor,
    }));
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "created",
          confirm: async () => true,
          prepareChat: noWorkspaceAction,
          settingsDot,
        },
        () => repository.getSnapshot().data,
      ),
    );
    return (
      <MotionlessWorkspace
        snapshot={snapshot}
        actions={actions}
        retry={noWorkspaceAction}
        copyBackup={noWorkspaceAction}
        reloadSaved={noWorkspaceAction}
        renderConversation={renderToggleOnly}
        footerActions={footerActions}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  Object.assign(container.style, { height: "100vh", display: "flex" });
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture />));
    // No bot is open on the overview, so there is nothing to configure yet.
    await expect.element(page.getByTestId("bot-settings-toggle")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Open bot Writer", exact: true }).click();
    const toggle = page.getByRole("button", { name: "Open bot settings", exact: true });
    // Icon only: no visible text label.
    expect(toggle.element().textContent).toBe("");
    await toggle.click();
    await expect.element(page.getByTestId("bot-settings-pane")).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Specialist name", exact: true }))
      .toHaveValue("Writer");
    await vi.waitFor(() => expect(settingsDot).toHaveBeenLastCalledWith("writer"));
    for (const group of ["What it works on", "Permissions"])
      await expect.element(page.getByRole("heading", { name: group, exact: true })).toBeVisible();
    // Memories & research is one row that opens the combined panel.
    await page.getByTestId("bot-settings-memories-open").click();
    expect(memoriesFor).toHaveBeenCalledWith("writer");
    // The removed Activity and Backups sections leave no drawer behind without a chat.
    expect(page.getByTestId("bot-settings-schedules").query()).toBeNull();
    expect(page.getByTestId("bot-settings-backups").query()).toBeNull();
    // The bar keeps a models row; the composer offers model choice beside it.
    await expect
      .element(page.getByRole("heading", { name: "Model", exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Models & profiles", { exact: true })).toBeVisible();
    // The palette button opens a scrollable menu attached to it with every icon; picking saves.
    await page.getByRole("button", { name: "Change icon", exact: true }).click();
    await expect.element(page.getByTestId("bot-icon-automatic")).toBeVisible();
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-testid^="bot-icon-"]')].filter(
      (node) => /^bot-icon-(?!automatic|picker|choices)/.test(node.dataset.testid ?? ""),
    );
    expect(tiles).toHaveLength(MASCOT_CHOICES.length);
    expect(MASCOT_CHOICES.length).toBeGreaterThanOrEqual(32);
    const penguin = page.getByTestId("bot-icon-creature-penguin");
    await penguin.element().scrollIntoView();
    await penguin.click();
    await vi.waitFor(() =>
      expect(repository.getSnapshot().data.dots[0].mascot).toBe("creature-penguin"),
    );
    await page.getByRole("button", { name: "Change icon", exact: true }).click();
    await page.getByTestId("bot-icon-automatic").click();
    await vi.waitFor(() => expect(repository.getSnapshot().data.dots[0].mascot).toBeUndefined());
    // The main sidebar stays; no per-bot sidebar replaces it.
    await expect.element(page.getByTestId("bot-board")).toBeVisible();
    await page.getByRole("button", { name: "Close bot settings", exact: true }).first().click();
    await expect.element(page.getByTestId("bot-settings-pane")).not.toBeInTheDocument();
    await vi.waitFor(() => expect(settingsDot).toHaveBeenLastCalledWith(null));
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

function withPreviousComputerVersion(item: Page): Page {
  return {
    ...item,
    sharedBase: {
      serverId: "host",
      spaceId: "remote",
      revision: 3,
      title: "Old computer title",
      content: "Old content",
      parentId: null,
    },
  };
}
test.each([
  [1440, "light"],
  [390, "dark"],
] as const)("source draft and read-only page reconciliation at %s %s", async (width, mode) => {
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [
      { id: "researcher", name: "Researcher", instructions: "", spaceId: null },
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
    ],
    selectedDotId: "researcher",
    tasks: { researcher: "Investigate this source" },
    chats: [
      {
        draftId: "bound",
        dotId: "researcher",
        pageId: null,
        title: "Saved conversation",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  }));
  const prepareChat = vi.fn();
  const fetchAgent = vi.fn(async () => ({
    agent: { id: "agent", workspaceId: "workspace", title: "Current conversation" },
  }));
  const metadataClient = { fetchAgent };
  const readLatestPage = vi.fn(async () => ({
    id: "page",
    spaceId: "remote",
    parentId: null,
    title: "Computer page",
    content: "Computer content",
    revision: 4,
    updatedAt: 3,
    source: null,
  }));
  const loadLatestPage = vi.fn(async () => {});
  const reconcileSpace = vi.fn(async () => ({
    spaceId: "local",
    serverId: "host",
    hostSpaceId: "remote",
    changedPageIds: [],
    conflictPageIds: ["page"],
    missingPageIds: ["missing"],
    pendingPageIds: ["page"],
  }));
  const fixtureActions: DotsWorkspaceActions = withComposerTestDouble(
    {
      change: repository.change,
      createId: () => "new",
      prepareChat,
      confirm: async () => true,
      hosts: [{ serverId: "host", label: "Computer", available: true }],
      reconcileSpace,
      chatSyncPorts: { current: () => true, client: () => metadataClient, online: () => true },
      readLatestPage,
      loadLatestPage,
    },
    () => repository.getSnapshot().data,
  );
  function Fixture({ active = true }: { active?: boolean }) {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [actions] = useState(() => fixtureActions);
    const noop = useCallback(() => undefined, []);
    return (
      <MotionlessWorkspace
        active={active}
        snapshot={snapshot}
        actions={actions}
        retry={noop}
        copyBackup={noop}
        reloadSaved={noop}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  Object.assign(container.style, { height: "100vh", display: "flex" });
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture active={false} />));
    expect(fetchAgent).not.toHaveBeenCalled();
    await act(async () => root.render(<Fixture />));
    // The sidebar no longer syncs chat titles; only an open bot's own view does.
    expect(fetchAgent).not.toHaveBeenCalled();
    if (width < 900) {
      await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
      // The toggle returns to the overview; there is no sheet to close.
    }
    await page.getByRole("button", { name: "Open bot: Researcher", exact: true }).click();
    await page.getByRole("button", { name: "Add source page link", exact: true }).click();
    await page.getByRole("textbox", { name: "Source page URL", exact: true }).fill("https://");
    await expect
      .element(page.getByRole("button", { name: "Prepare chat", exact: true }))
      .toBeDisabled();
    await vi.waitFor(() =>
      expect(repository.getSnapshot().data.taskSources?.researcher).toBe("https://"),
    );
    await act(async () =>
      repository.change((current) => ({ ...current, selectedDotId: "writer" })),
    );
    await act(async () =>
      repository.change((current) => ({ ...current, selectedDotId: "researcher" })),
    );
    await expect
      .element(page.getByRole("textbox", { name: "Source page URL", exact: true }))
      .toHaveValue("https://");
    await page
      .getByRole("textbox", { name: "Source page URL", exact: true })
      .fill("https://example.com/report");
    await expect
      .element(page.getByRole("button", { name: "Prepare chat", exact: true }))
      .toBeEnabled();
    expect(prepareChat).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Remove source", exact: true }).click();
    await vi.waitFor(() => expect(repository.getSnapshot().data.taskSources?.researcher).toBe(""));
    expect(repository.getSnapshot().data.tasks.researcher).toBe("Investigate this source");
    await act(async () =>
      repository.change((current) => ({
        ...current,
        tab: "spaces",
        selectedSpaceId: "local",
        selectedPageId: null,
        spaces: [
          {
            id: "local",
            name: "Notes",
            description: "",
            hostBinding: { serverId: "host", spaceId: "remote" },
          },
        ],
        pages: [
          {
            id: "page",
            spaceId: "local",
            parentId: null,
            title: "Retained page",
            content: "Unshared device draft",
            revision: 2,
            updatedAt: 2,
          },
        ],
      })),
    );
    await vi.waitFor(() => expect(reconcileSpace).toHaveBeenCalledOnce());
    await expect
      .element(page.getByTestId("bot-page-sync-status"))
      .toHaveTextContent("1 page conflicts");
    await expect
      .element(page.getByTestId("bot-page-sync-status"))
      .toHaveTextContent("missing on the computer");
    expect(repository.getSnapshot().data.pages[0].content).toBe("Unshared device draft");
    await act(async () =>
      repository.change((current) => ({
        ...current,
        selectedPageId: "page",
        pages: current.pages.map(withPreviousComputerVersion),
      })),
    );
    await page.getByRole("button", { name: "More page actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Load computer version", exact: true }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Computer content"),
    );
    await act(async () => root.render(<Fixture active={false} />));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(loadLatestPage).not.toHaveBeenCalled();
    expect(repository.getSnapshot().data.pages[0].content).toBe("Unshared device draft");
    await expect
      .element(page.getByRole("button", { name: "Refresh pages", exact: true }))
      .toBeDisabled();
    await page.screenshot({
      path: `../../../../../../../output/bot-parity-team-20261019/page-source-${width}-${mode}.png`,
    });
  } catch (error) {
    // Evidence, not the verdict: a page already out of time cannot hide the real failure.
    await page
      .screenshot({
        path: `../../../../../../../output/bot-parity-team-20261019/conflict-consumer-${width}-${mode}-failure.png`,
      })
      .catch(() => undefined);
    throw error;
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "specialist creation, local chat search and retained settings at %s %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    let stored: string | null = null;
    const repository = createDotsRepository({
      getItem: async () => stored,
      setItem: async (_key, value) => {
        stored = value;
      },
      removeItem: async () => {
        stored = null;
      },
    });
    await repository.load();
    const longInstructions = Array.from(
      { length: 35 },
      (_, index) => `Instruction line ${index + 1}.`,
    ).join("\n");
    repository.change(() => ({
      ...emptyDotsData(),
      selectedDotId: "writer",
      dots: [
        { id: "writer", name: "Writer", instructions: longInstructions, spaceId: null },
        { id: "researcher", name: "Researcher", instructions: "", spaceId: null },
      ],
      tasks: { writer: "Keep writing", researcher: "Keep researching" },
      taskSources: { writer: "https://example.com/source" },
      chats: [
        {
          draftId: "writer-chat",
          dotId: "writer",
          pageId: null,
          title: "Writing draft",
          createdAt: 1,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
        {
          draftId: "research-chat",
          dotId: "researcher",
          pageId: null,
          title: "Budget sources",
          createdAt: 2,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
      ],
    }));
    const before = repository.getSnapshot().data;
    const openChat = vi.fn(() =>
      expect(repository.getSnapshot().data.selectedDotId).toBe("researcher"),
    );
    const selectSpecialist = vi.fn();
    const prepareChat = vi.fn();
    let counter = 0;
    function CatalogProbe() {
      const active = useRetainedPanelActive();
      return (
        <div data-catalog-active={String(active)}>
          <FormTextInput
            accessibilityLabel="Retained catalog draft"
            initialValue=""
            onChangeText={noWorkspaceAction}
          />
        </div>
      );
    }
    function createActions(): DotsWorkspaceActions {
      return withComposerTestDouble(
        {
          change: repository.change,
          createId: () => `new-${++counter}`,
          confirm: async () => false,
          prepareChat,
          openChat,
          selectSpecialist,
          policyReady: true,
          renderModelPicker: () => <CatalogProbe />,
        },
        () => repository.getSnapshot().data,
      );
    }
    function Fixture() {
      const [actions] = useState(createActions);
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      return (
        <MotionlessWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noWorkspaceAction}
          copyBackup={noWorkspaceAction}
          reloadSaved={noWorkspaceAction}
        />
      );
    }
    const container = document.createElement("div");
    Object.assign(container.style, { height: "100vh", display: "flex" });
    document.body.append(container);
    const root = createRoot(container);
    // Back to the Bots overview: the sidebar's button on a wide screen, the menu button on a phone.
    const openOverview = async () => {
      if (width < 900)
        await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
      else await page.getByRole("button", { name: "Messages overview", exact: true }).click();
      await expect.element(overview()).toBeVisible();
    };
    try {
      await act(async () => root.render(<Fixture />));
      // One board list: opening a bot keeps the main sidebar, with no per-bot chat list. A phone
      // has no sidebar and opens Bots from the overview's cards.
      await page
        .getByRole("button", {
          name: width < 900 ? "Open bot: Researcher" : "Open bot Researcher",
          exact: true,
        })
        .click();
      expect(selectSpecialist).toHaveBeenCalledExactlyOnceWith("researcher");
      await expect
        .element(page.getByRole("textbox", { name: "Search chats" }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Back to Bots", exact: true }))
        .not.toBeInTheDocument();
      expect(repository.getSnapshot().data.tasks).toEqual(before.tasks);
      expect(repository.getSnapshot().data.taskSources).toEqual(before.taskSources);
      await openOverview();
      // New bot asks for a name first: closing it makes nothing and keeps every draft.
      await overview().getByRole("button", { name: "New bot", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Bot name", exact: true }))
        .toHaveValue("");
      await userEvent.keyboard("{Escape}");
      await expect
        .element(page.getByRole("textbox", { name: "Bot name", exact: true }))
        .not.toBeInTheDocument();
      expect(repository.getSnapshot().data.dots).toEqual(before.dots);
      expect(repository.getSnapshot().data.tasks).toEqual(before.tasks);
      expect(repository.getSnapshot().data.chats).toEqual(before.chats);
      expect(prepareChat).not.toHaveBeenCalled();
      expect(container.textContent).not.toContain("Instruction line 1.");
      expect(await page.getByRole("button", { name: "Show instructions" }).query()).toBeNull();
      // The settings sheet from the overview menu keeps the model catalog (the bar beside a chat
      // on a wide screen leaves model choice to the composer).
      await overview()
        .getByRole("button", { name: "More actions for Researcher", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Edit Researcher settings", exact: true }).click();
      expect(document.querySelector("[data-catalog-active]")).toBeNull();
      await page.getByTestId("bot-settings-models-toggle").click();
      await expect
        .poll(() =>
          document.querySelector("[data-catalog-active]")?.getAttribute("data-catalog-active"),
        )
        .toBe("true");
      await page
        .getByRole("textbox", { name: "Retained catalog draft" })
        .fill("Preserve this draft through collapse");
      await page.getByTestId("bot-settings-models-toggle").click();
      await expect
        .poll(() =>
          document.querySelector("[data-catalog-active]")?.getAttribute("data-catalog-active"),
        )
        .toBe("false");
      await page.getByTestId("bot-settings-models-toggle").click();
      await expect
        .element(page.getByRole("textbox", { name: "Retained catalog draft" }))
        .toHaveValue("Preserve this draft through collapse");
      await page.getByTestId("bot-settings-models-toggle").click();
      await page.screenshot({
        path: `../../../../../../../output/bot-discovery-20261022/settings-${width}-${mode}.png`,
      });
      await page.getByRole("button", { name: "Done", exact: true }).click();
      expect(repository.getSnapshot().data.tasks).toEqual(before.tasks);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "settings reveal failures and fence late delete completion at %s %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    let stored: string | null = null;
    const repository = createDotsRepository({
      getItem: async () => stored,
      setItem: async (_key, value) => {
        stored = value;
      },
      removeItem: async () => {
        stored = null;
      },
    });
    await repository.load();
    repository.change(() => ({
      ...emptyDotsData(),
      selectedDotId: "writer",
      dots: [
        { id: "writer", name: "Writer", instructions: "", spaceId: "notes" },
        { id: "reviewer", name: "Reviewer", instructions: "", spaceId: null },
      ],
      spaces: [
        {
          id: "notes",
          name: "Notes",
          description: "",
          hostBinding: { serverId: "host", spaceId: "remote" },
        },
      ],
      tasks: { writer: "Retained writing draft", reviewer: "Retained review draft" },
      chats: [
        {
          draftId: "saved",
          dotId: "writer",
          pageId: null,
          title: "Saved chat",
          createdAt: 1,
          serverId: "host",
          workspaceId: "workspace",
          agentId: "agent",
        },
      ],
    }));
    const before = repository.getSnapshot().data;
    let rejectAccess!: (error: Error) => void;
    const access = new Promise<void>((_resolve, reject) => {
      rejectAccess = reject;
    });
    const setSpaceAccess = vi.fn(() => access);
    const deleteSpecialist = vi.fn(async (_dot: Dot): Promise<void> => {
      throw Error("private delete detail");
    });
    function createActions(): DotsWorkspaceActions {
      return withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "unused",
          confirm: async () => true,
          prepareChat: noWorkspaceAction,
          policyReady: true,
          setSpaceAccess,
          deleteSpecialist,
        },
        () => repository.getSnapshot().data,
      );
    }
    function Fixture() {
      const [actions] = useState(createActions);
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      return (
        <MotionlessWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noWorkspaceAction}
          copyBackup={noWorkspaceAction}
          reloadSaved={noWorkspaceAction}
        />
      );
    }
    const container = document.createElement("div");
    Object.assign(container.style, { height: "100vh", display: "flex" });
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<Fixture />));
      await overview()
        .getByRole("button", { name: "More actions for Writer", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Edit Writer settings", exact: true }).click();
      const doneControl = page.getByRole("button", { name: "Done", exact: true }).element();
      const deleteControl = page.getByRole("button", { name: "Delete bot", exact: true }).element();
      expect(
        doneControl.compareDocumentPosition(deleteControl) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect((deleteControl as HTMLElement).tabIndex).toBe(0);
      expect(deleteControl.querySelector("svg")).not.toBeNull();
      // Control geometry: md is 32 for a fine pointer (44 on touch), see control-geometry.ts.
      expect(deleteControl.getBoundingClientRect().width).toBeGreaterThanOrEqual(32);
      expect(deleteControl.getBoundingClientRect().height).toBeGreaterThanOrEqual(32);
      await page.getByTestId("bot-settings-spaces-toggle").click();
      await page.getByRole("switch", { name: "Allow Space: Notes", exact: true }).click();
      await page.getByTestId("bot-settings-spaces-toggle").click();
      await expect
        .element(page.getByTestId("bot-settings-spaces-toggle"))
        .toHaveAttribute("aria-expanded", "false");
      await act(async () => rejectAccess(Error("private access detail")));
      await expect
        .element(page.getByTestId("bot-settings-spaces-toggle"))
        .toHaveAttribute("aria-expanded", "true");
      await expect
        .element(
          page.getByText(
            "Could not update existing chat access. Reconnect the linked computers before retrying. DOTS_GRANT_FAILED",
            { exact: true },
          ),
        )
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Delete bot", exact: true }))
        .toBeEnabled();
      await page.getByRole("button", { name: "Delete bot", exact: true }).click();
      // The delete failure is a translated string now; this suite's translator shows its key.
      await expect
        .element(page.getByText("botsActions.deleteSpecialistFailed", { exact: true }))
        .toBeVisible();
      expect(repository.getSnapshot().data.dots).toHaveLength(2);
      expect(document.body.textContent).not.toContain("private delete detail");
      expect(document.body.textContent).not.toContain("private access detail");
      await page.screenshot({
        path: `../../../../../../../output/bot-discovery-20261022/settings-error-${width}-${mode}.png`,
      });
      let completeDelete!: () => void;
      const deleting = new Promise<void>((resolve) => {
        completeDelete = resolve;
      });
      deleteSpecialist.mockImplementationOnce(async (dot) => {
        await deleting;
        repository.change((data) => removeDot(data, dot.id));
      });
      await expect
        .element(page.getByRole("button", { name: "Delete bot", exact: true }))
        .toBeEnabled();
      await page.getByRole("button", { name: "Delete bot", exact: true }).click();
      await page.getByRole("button", { name: "Done", exact: true }).click();
      // A phone's menu button shows the Bots overview; a wide screen has the sidebar's button.
      if (width < 900)
        await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
      else await page.getByRole("button", { name: "Messages overview", exact: true }).click();
      await overview()
        .getByRole("button", { name: "More actions for Reviewer", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Edit Reviewer settings", exact: true }).click();
      await act(async () => completeDelete());
      await expect
        .element(page.getByRole("textbox", { name: "Specialist name", exact: true }))
        .toHaveValue("Reviewer");
      expect(repository.getSnapshot().data.dots.map((dot) => dot.id)).toEqual(["reviewer"]);
      expect(repository.getSnapshot().data.tasks.reviewer).toBe(before.tasks.reviewer);
      expect(repository.getSnapshot().data.chats).toEqual(before.chats);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

// Render Lucide's actual paths through DOM SVG primitives in the RN-web harness.
// The shared Vitest alias stubs every icon to null, which leaves icon-only controls (the chat
// search clear button, the specialist/refresh buttons) empty and 0x0, so a user-level click on
// them is rejected as not visible. Render the real icons, as the other appearance fixtures do.
// lucide-react has no `Summary` icon, which the chat stream imports from the native package.
vi.mock("lucide-react-native", async () => ({
  ...(await import("lucide-react")),
  Summary: () => null,
}));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
  ].map((name) => {
    const tag = name === "ClipPath" ? "clipPath" : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgXml and others).
  // The global alias points react-native-svg at this stand-in, so a plain import here resolves back
  // to this mock and never settles; read the real stand-in instead.
  const stub = await vi.importActual<Record<string, unknown>>(
    "../../../../test-stubs/react-native-svg",
  );
  return { ...stub, ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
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
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
// Schedule controls have their own browser test and pull in the schedule form.
vi.mock("./utility-pages/schedule-controls", () => ({ BotScheduleControls: () => null }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key === "common.actions.close"
        ? "Close"
        : (values.defaultValue ?? key).replace(
            /\{\{(\w+)\}\}/gu,
            (_match, name: string) => values[name],
          ),
  }),
}));

test.each([true, false])(
  "sheet keepMounted=%s preserves only opted-in drafts and pauses hidden work",
  async (keepMounted) => {
    appearance.mode = "light";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(1440, 1000);
    let mounts = 0;
    let unmounts = 0;
    let ticks = 0;
    const activity: boolean[] = [];
    const dismissed = vi.fn();
    const closed = vi.fn();
    function Form() {
      const [text, setText] = useState("");
      const active = useRetainedPanelActive();
      useEffect(() => {
        mounts++;
        return () => {
          unmounts++;
        };
      }, []);
      useEffect(() => {
        activity.push(active);
        if (!active) return;
        const timer = setInterval(() => {
          ticks++;
        }, 25);
        return () => clearInterval(timer);
      }, [active]);
      return (
        <FormTextInput
          accessibilityLabel="Retained regression draft"
          initialValue={text}
          onChangeText={setText}
        />
      );
    }
    function Fixture({ visible }: { visible: boolean }) {
      return (
        <>
          <button type="button" data-outside-sheet>
            Outside sheet
          </button>
          <AdaptiveModalSheet
            keepMounted={keepMounted}
            visible={visible}
            onClose={closed}
            onDismiss={dismissed}
            header={retainedFormHeader}
          >
            <Form />
          </AdaptiveModalSheet>
        </>
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<Fixture visible />));
      await page
        .getByRole("textbox", { name: "Retained regression draft", exact: true })
        .fill("Preserve this unfinished note");
      expect(mounts).toBe(1);
      await act(async () => root.render(<Fixture visible={false} />));
      if (keepMounted) {
        expect(activity.at(-1)).toBe(false);
        expect(document.querySelector('[aria-label="Retained regression draft"]')).not.toBeNull();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        const stopped = ticks;
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(ticks).toBe(stopped);
        expect(unmounts).toBe(0);
      } else {
        await expect.poll(() => unmounts).toBe(1);
        expect(document.querySelector('[aria-label="Retained regression draft"]')).toBeNull();
      }
      await expect.poll(() => dismissed.mock.calls.length).toBe(1);
      const outside = container.querySelector<HTMLButtonElement>("[data-outside-sheet]")!;
      outside.focus();
      expect(document.activeElement).toBe(outside);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(closed).not.toHaveBeenCalled();
      await act(async () => root.render(<Fixture visible />));
      const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        '[aria-label="Retained regression draft"]',
      )!;
      expect(field.value).toBe(keepMounted ? "Preserve this unfinished note" : "");
      expect(mounts).toBe(keepMounted ? 1 : 2);
      expect(activity.at(-1)).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  [1440, "light"],
  [1440, "dark"],
  [390, "light"],
  [390, "dark"],
  [320, "dark"],
] as const)(
  "Bots edits and prepares a page-backed specialist chat at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const values = new Map<string, string>();
    const storage = {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: vi.fn(async (key: string, value: string) => {
        values.set(key, value);
      }),
      removeItem: async () => {},
    };
    const repository = createDotsRepository(storage);
    await repository.load();
    repository.change((data) => {
      const next = addDot(
        editPage(
          addPage(addSpace(data, "s"), "p", "s", null, 1),
          "p",
          {
            title: "Launch brief with a long descriptive title for a small screen",
            content: "# Launch brief\n\nKeep this draft when changing views.",
          },
          2,
        ),
        "d",
        {
          name: "Research and writing specialist",
          instructions: "Use the selected brief and cite sources.",
        },
      );
      return {
        ...next,
        tab: "spaces",
        dots: [{ ...next.dots[0], spaceId: "s" }],
        tasks: { d: "Review the launch brief" },
      };
    });
    await repository.flush();
    const prepareChat = vi.fn<(dot: Dot, task: string, page: Page | null) => void>();
    const confirm = vi.fn(async () => false);
    const openChat = vi.fn();
    const continuePageChat = vi.fn();
    const knowledge = vi.fn();
    const connections = vi.fn();
    const computer = vi.fn();
    const history = vi.fn();
    const schedules = vi.fn();
    const mainMenu = vi.fn();
    const copyBackup = vi.fn();
    let counter = 0;
    const fixtureActions = withComposerTestDouble(
      {
        change: repository.change,
        createId: () => `new-${++counter}`,
        confirm,
        prepareChat,
        openChat,
        continuePageChat,
        knowledge,
        connections,
        computer,
        history,
        schedules,
        mainMenu,
      },
      () => repository.getSnapshot().data,
    );
    function Fixture() {
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      const [actions] = useState(() => fixtureActions);
      const retry = useCallback(() => void repository.flush(), []);
      const reloadSaved = useCallback(() => void repository.reloadSaved(), []);
      return (
        <MotionlessWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={retry}
          copyBackup={copyBackup}
          reloadSaved={reloadSaved}
        />
      );
    }
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: "100%",
      height: "100vh",
      display: "flex",
      backgroundColor: mode === "dark" ? "#151a19" : "#fff",
    });
    document.body.append(container);
    const root = createRoot(container);
    const click = async (label: string) => {
      const candidates = [
        ...document.querySelectorAll<HTMLElement>('[role="button"], [role="menuitem"], button'),
      ];
      const button = candidates.find(
        (node) => node.textContent === label || node.getAttribute("aria-label") === label,
      );
      const labels = candidates
        .map((node) => node.getAttribute("aria-label") ?? node.textContent?.trim())
        .filter(Boolean)
        .slice(0, 40);
      expect(
        button,
        `${label}: ${container.textContent?.slice(0, 350)} | buttons: ${labels.join(" / ")}`,
      ).toBeDefined();
      await act(async () => button!.click());
    };
    const openNavigation = async () => {
      if (width < 900) await click("Toggle Bots navigation");
      const navigation = document.querySelector('[data-testid="bot-navigation-footer"]')!;
      const choices = [...navigation.querySelectorAll('[role="button"], button')];
      const labels = choices.map((entry) => entry.getAttribute("aria-label"));
      expect(labels).not.toContain("More Bots tools");
      expect(labels).toContain("Bots settings");
      for (const choice of choices) {
        const rect = choice.getBoundingClientRect();
        expect(rect.height).toBeGreaterThanOrEqual(44);
        expect(rect.right).toBeLessThanOrEqual(width);
      }
      expect(
        document.querySelector(
          width < 900 ? '[data-testid="bots-overview"]' : '[data-testid="bot-navigation"]',
        )?.textContent,
      ).toContain(width < 900 ? "Your Bots" : "Messages");
      if (width >= 900)
        expect(document.querySelector('[data-testid="bot-navigation"]')?.textContent).not.toContain(
          "SPACES",
        );
    };
    // The footer icons open their destinations directly; there is no group sheet.
    const openGroup = async (_label: string) => openNavigation();
    try {
      await act(async () => root.render(<Fixture />));
      expect(container.textContent).not.toMatch(/OpenDots|\bDots\b/);
      // The page is already in view at compact; the toggle would replace it with the overview.
      if (width >= 900) await openNavigation();
      await click("More page actions");
      await click("Markdown source");
      await page
        .getByRole("textbox", { name: "Page content", exact: true })
        .fill("# Updated brief\n\nA preserved, device-local draft.");
      await click("More page actions");
      await click("New subpage");
      await page
        .getByRole("textbox", { name: "Page title", exact: true })
        .fill("Supporting evidence");
      await click("More page actions");
      await click("Markdown source");
      await page
        .getByRole("textbox", { name: "Page content", exact: true })
        .fill("Source notes for the writer.");
      await click("Chat about this page");
      await click("Toggle page outline");
      expect(container.querySelector('[aria-current="page"]')?.textContent).toContain(
        "Supporting evidence",
      );
      expect(container.textContent).toContain("New page");
      await click("Close page outline");
      await click("Prepare page chat");
      expect(prepareChat).toHaveBeenCalledWith(
        expect.objectContaining({ id: "d" }),
        "Review the launch brief",
        expect.objectContaining({
          title: "Supporting evidence",
          content: "Source notes for the writer.",
        }),
      );
      const pageId = repository.getSnapshot().data.selectedPageId!;
      await act(async () =>
        repository.change((data) => ({
          ...data,
          chats: [
            {
              draftId: "draft",
              dotId: "d",
              pageId,
              title: "Saved page conversation",
              createdAt: 1,
              serverId: "host",
              workspaceId: "workspace",
              agentId: "agent",
            },
          ],
        })),
      );
      await click("Continue page chat");
      expect(continuePageChat).toHaveBeenCalledWith(
        expect.objectContaining({ draftId: "draft", pageId }),
        expect.objectContaining({ id: "d" }),
        expect.objectContaining({ id: pageId, content: "Source notes for the writer." }),
        "Review the launch brief",
      );
      expect(openChat).not.toHaveBeenCalled();
      await click("New page chat");
      expect(prepareChat).toHaveBeenCalledTimes(2);
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/document-${width}-${mode}.png`,
        element: container,
      });
      await click("All pages");
      await page.getByRole("textbox", { name: "Search pages", exact: true }).fill("Supporting");
      expect(container.textContent).toContain("Search results");
      await click("Clear search");
      await click("List");
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/library-${width}-${mode}.png`,
        element: container,
      });
      await click("Open page: Supporting evidence");
      expect(container.querySelector('[aria-label="Page content"]')?.textContent).toContain(
        "Source notes for the writer.",
      );
      const editor = page.getByRole("textbox", { name: "Page content", exact: true });
      await editor.fill("Editable evidence");
      await userEvent.keyboard("{Control>}a{/Control}");
      await click("Bold");
      expect(
        repository.getSnapshot().data.pages.find((item) => item.title === "Supporting evidence")
          ?.content,
      ).toContain("**Editable evidence**");
      await click("Undo");
      expect(
        repository.getSnapshot().data.pages.find((item) => item.title === "Supporting evidence")
          ?.content,
      ).not.toContain("**");
      await click("Redo");
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/visual-editor-${width}-${mode}.png`,
        element: container,
      });
      expect(container.querySelectorAll("svg").length).toBeGreaterThan(2);
      await click("More page actions");
      await click("Delete page");
      expect(confirm).toHaveBeenCalled();
      expect(repository.getSnapshot().data.pages).toHaveLength(2);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/spaces-${width}-${mode}.png`,
        element: container,
      });
      await openNavigation();
      if (width < 900) await click("Toggle Bots navigation");
      else await click("Messages overview");
      await click("Open bot: Research and writing specialist");
      expect(container.querySelector('[data-testid="bot-current-title"]')?.textContent).toBe(
        "Research and writing specialist",
      );
      // Prompt suggestions and "Continue recent conversation" are no longer offered.
      for (const removed of [
        "Help me think this through",
        "Research a public page",
        "Make a plan I can follow",
        "Continue recent conversation",
      ])
        expect(container.textContent).not.toContain(removed);
      const preparedBeforeTyping = prepareChat.mock.calls.length;
      await page
        .getByRole("textbox", { name: "Specialist task", exact: true })
        .fill("Make a plan I can follow");
      expect(repository.getSnapshot().data.tasks.d).toBe("Make a plan I can follow");
      expect(prepareChat).toHaveBeenCalledTimes(preparedBeforeTyping);
      await click("Edit specialist");
      await page
        .getByRole("textbox", { name: "Specialist name", exact: true })
        .fill("Editorial specialist");
      await page
        .getByRole("textbox", { name: "Specialist instructions", exact: true })
        .fill("Keep citations with the brief.");
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/settings-${width}-${mode}.png`,
      });
      await click("Delete bot");
      expect(repository.getSnapshot().data.dots).toHaveLength(1);
      await click("Done");
      expect(container.textContent).toContain("Editorial specialist");
      expect(
        container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Specialist task"]')
          ?.value,
      ).toBe("Make a plan I can follow");
      await openGroup("More");
      await click("Memories & research");
      await expect.element(page.getByTestId("bot-memories-page")).toBeVisible();
      expect(knowledge).not.toHaveBeenCalled();
      await click("Close");
      // The bottom list has no Tools entries; they live in settings.
      await openGroup("More");
      for (const label of ["Connections", "Bot computer"]) {
        await expect
          .element(page.getByRole("button", { name: label, exact: true }))
          .not.toBeInTheDocument();
      }
      await click("Bots settings");
      await click("Choose what Bots can use");
      expect(connections).toHaveBeenCalledOnce();
      // Choosing a computer's connections closes the popup before the page opens under it.
      await openGroup("More");
      await click("Bots settings");
      expect(computer).not.toHaveBeenCalled();
      await click("Close");
      await openGroup("Activity");
      await click("Scheduled & activity");
      await expect.element(page.getByTestId("bot-activity-page")).toBeVisible();
      expect(schedules).not.toHaveBeenCalled();
      await click("Close");
      await openGroup("Activity");
      await expect
        .element(page.getByRole("button", { name: "Conversation history", exact: true }))
        .not.toBeInTheDocument();
      expect(history).not.toHaveBeenCalled();
      await openGroup("More");
      await expect
        .element(page.getByRole("button", { name: "Conversation history", exact: true }))
        .not.toBeInTheDocument();
      await click("Bots settings");
      expect(container.textContent + document.body.textContent).toContain("Public research");
      await click("Close");
      if (width < 900) {
        await openNavigation();
        // From the overview the same menu button opens the app's main menu.
        await click("Toggle Bots navigation");
        expect(mainMenu).toHaveBeenCalled();
        expect(
          container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Specialist task"]')
            ?.value,
        ).toBe("Make a plan I can follow");
      }
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/dots-${width}-${mode}.png`,
        element: container,
      });
      await repository.flush();
      const restarted = createDotsRepository(storage);
      await restarted.load();
      expect(restarted.getSnapshot().data.pages).toHaveLength(2);
      const fullChats = Array.from({ length: 512 }, (_, i) => ({
        draftId: `full-${i}`,
        dotId: "d",
        pageId: null,
        title: `Saved ${i}`,
        createdAt: i,
        serverId: null,
        workspaceId: null,
        agentId: null,
      }));
      await act(async () => repository.change((data) => ({ ...data, chats: fullChats })));
      const prepares = prepareChat.mock.calls.length;
      await click("Prepare chat");
      expect(prepareChat).toHaveBeenCalledTimes(prepares);
      expect(container.textContent).toContain("512 saved chat links are full");
      // The root list no longer carries Recent chats; Clear chat links lives in Chords settings.
      await openNavigation();
      await expect.element(page.getByLabelText("Clear chat links…")).not.toBeInTheDocument();
      await click("Bots settings");
      await page.getByTestId("chords-settings-advanced-toggle").click();
      await click("Clear chat links…");
      expect(repository.getSnapshot().data.chats).toHaveLength(512);
      confirm.mockResolvedValueOnce(true);
      await click("Clear chat links…");
      expect(repository.getSnapshot().data.chats).toHaveLength(0);
      await click("Close");
      storage.setItem.mockRejectedValueOnce(new Error("private storage detail"));
      await act(async () => {
        repository.change((data) => ({ ...data, tasks: { d: "Still here after failed save" } }));
        await repository.flush();
      });
      expect(container.textContent).toContain("Could not save Bots");
      expect(container.textContent).not.toContain("private storage detail");
      await click("Retry");
      expect(repository.getSnapshot().status).toBe("saved");
      const storedKey = [...values.keys()][0];
      values.set(
        storedKey,
        JSON.stringify({ ...repository.getSnapshot().data, query: "Other window" }),
      );
      await act(async () => {
        repository.change((data) => ({ ...data, query: "Local conflict" }));
        await repository.flush();
      });
      expect(container.textContent).toContain("Bots changed in another window");
      await click("Copy all Bots data");
      expect(copyBackup).toHaveBeenCalledOnce();
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/conflict-${width}-${mode}.png`,
      });
      await click("Load saved version");
      expect(repository.getSnapshot().data.query).toBe("Other window");
      await act(async () => {
        repository.change(() => emptyDotsData());
        await repository.flush();
      });
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/empty-${width}-${mode}.png`,
        element: container,
      });
      await click("New bot");
      // New bot asks for a name first and makes nothing until Create.
      await expect
        .element(page.getByRole("textbox", { name: "Bot name", exact: true }))
        .toHaveValue("");
      await page.getByRole("textbox", { name: "Bot name" }).fill("New Bot");
      await page.getByTestId("bot-create-bot-submit").click();
      await vi.waitFor(() => expect(repository.getSnapshot().data.dots).toHaveLength(1));
      expect(repository.getSnapshot().data.dots[0]).toMatchObject({
        name: "New Bot",
        instructions: "",
      });
      await openNavigation();
      // Spaces are no longer listed in the sidebar; the Spaces landing owns creation.
      await act(async () => repository.change((data) => ({ ...data, tab: "spaces" as const })));
      await click("Create Space");
      await page.getByRole("textbox", { name: "Space name", exact: true }).fill("Working notes");
      await click("Done");
      await click("New page");
      await page
        .getByRole("textbox", { name: "Page title", exact: true })
        .fill("Preserve extended Markdown");
      await act(async () =>
        repository.change((data) =>
          editPage(
            data,
            data.selectedPageId!,
            {
              content:
                "<script>window.dotsUnsafe=true</script>\n\n![image](https://invalid.example/private.png)",
            },
            5,
          ),
        ),
      );
      expect(
        container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Page content"]')?.value,
      ).toContain("<script>");
      expect(container.querySelector(".ProseMirror")).toBeNull();
      expect("dotsUnsafe" in window).toBe(false);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([1440, 390] as const)(
  "a saved conversation opens without an intro frame, and the intro stays for empty specialists at %s",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    const repository = createDotsRepository({
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    });
    await repository.load();
    repository.change(() => ({
      ...emptyDotsData(),
      dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
      selectedDotId: "writer",
    }));
    function Fixture({ restoring, opened }: { restoring: boolean; opened: boolean }) {
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      const [actions] = useState<DotsWorkspaceActions>(() =>
        withComposerTestDouble(
          {
            change: repository.change,
            createId: () => "created",
            confirm: async () => false,
            prepareChat: vi.fn(),
          },
          () => repository.getSnapshot().data,
        ),
      );
      const renderConversation = useCallback(
        () => (opened ? <div data-testid="saved-conversation">Saved conversation</div> : undefined),
        [opened],
      );
      return (
        <MotionlessWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noWorkspaceAction}
          copyBackup={noWorkspaceAction}
          reloadSaved={noWorkspaceAction}
          restoring={restoring}
          renderConversation={renderConversation}
        />
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    Object.assign(container.style, { height: "100vh", display: "flex" });
    const root = createRoot(container);
    let introFrames = 0;
    const observer = new MutationObserver(() => {
      if (container.querySelector('[data-testid="bot-conversation-landing"]')) introFrames += 1;
    });
    observer.observe(container, { childList: true, subtree: true });
    try {
      // Known workspace: neutral state first, then the conversation, never the intro.
      await act(async () => root.render(<Fixture restoring opened={false} />));
      await expect.element(page.getByTestId("bot-restoring")).toBeVisible();
      expect(container.querySelector('[data-testid="bot-conversation-landing"]')).toBeNull();
      await page.screenshot({
        path: `../../../../../../../output/bot-agent-flash-20261029/restoring-${width}.png`,
      });
      await act(async () => root.render(<Fixture restoring={false} opened />));
      await expect.element(page.getByTestId("saved-conversation")).toBeVisible();
      expect(container.querySelector('[data-testid="bot-restoring"]')).toBeNull();
      expect(introFrames).toBe(0);
      // Confirmed empty specialist (or settled failed restore): the intro is shown.
      await act(async () => root.render(<Fixture restoring={false} opened={false} />));
      await expect.element(page.getByTestId("bot-conversation-landing")).toBeVisible();
      expect(container.querySelector('[data-testid="bot-restoring"]')).toBeNull();
      await page.screenshot({
        path: `../../../../../../../output/bot-agent-flash-20261029/intro-${width}.png`,
      });
    } finally {
      observer.disconnect();
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "named Bots grid preserves context and opens existing owners at %s %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    const repository = createDotsRepository({
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    });
    await repository.load();
    repository.change(() => ({
      ...emptyDotsData(),
      selectedDotId: "researcher",
      dots: [
        {
          id: "researcher",
          name: "Market researcher",
          instructions: "Find sources and keep the evidence with the work.",
          spaceId: "notes",
        },
        {
          id: "writer",
          name: "Writer with a longer name that stays readable on a phone",
          instructions: "Turn the brief into a clear first draft.",
          spaceId: null,
        },
        {
          id: "reviewer",
          name: "Reviewer",
          instructions: "Check the claims and return specific feedback.",
          spaceId: null,
        },
      ],
      spaces: [{ id: "notes", name: "Product research", description: "" }],
      tasks: { researcher: "Keep this unsent request" },
      chats: [
        {
          draftId: "claim-check",
          dotId: "reviewer",
          pageId: null,
          title: "Claim check",
          createdAt: 1,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
        {
          draftId: "market-scan",
          dotId: "researcher",
          pageId: null,
          title: "Market scan",
          createdAt: 2,
          serverId: "host",
          workspaceId: "workspace",
          agentId: "agent",
        },
      ],
    }));
    const selectSpecialist = vi.fn();
    const confirm = vi.fn(async () => true);
    const before = repository.getSnapshot().data;
    function Fixture() {
      const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
      const [actions] = useState<DotsWorkspaceActions>(() =>
        withComposerTestDouble(
          {
            change: repository.change,
            createId: () => "new",
            confirm,
            prepareChat: vi.fn(),
            selectSpecialist,
          },
          () => repository.getSnapshot().data,
        ),
      );
      return (
        <MotionlessWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noWorkspaceAction}
          copyBackup={noWorkspaceAction}
          reloadSaved={noWorkspaceAction}
        />
      );
    }
    const container = document.createElement("div");
    Object.assign(container.style, { height: "100vh", display: "flex" });
    document.body.append(container);
    const root = createRoot(container);
    const navigate = async (label: string) => {
      if (width < 900) {
        if (!page.getByTestId("bots-overview").query())
          await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
        if (label === "Messages overview") return;
      }
      await page.getByRole("button", { name: label, exact: true }).click();
    };
    try {
      await act(async () => root.render(<Fixture />));
      await expect.element(page.getByTestId("bots-overview")).toBeVisible();
      await expect.element(page.getByTestId("bot-conversation-landing")).not.toBeInTheDocument();
      const rows = [
        ...container.querySelectorAll<HTMLElement>(
          '[data-testid="bot-roster"] [data-testid^="bot-"]:not([data-testid^="bot-facts-"]):not([data-testid^="bot-settings-"]):not([data-testid^="bot-selector"]):not([data-testid^="bot-hub-"])',
        ),
      ];
      expect(rows).toHaveLength(3);
      expect(rows[0].textContent).toContain("Market researcher");
      expect(rows[0].textContent).toContain("Draft: Keep this unsent request");
      expect(rows[1].textContent).toContain("Writer with a longer name");
      expect(rows[1].textContent).toContain("Start a conversation");
      expect(rows[2].textContent).toContain("Claim check");
      expect(rows[0].textContent).not.toMatch(/Running|Complete|Ready/);
      rows.forEach((row) => {
        const rect = row.getBoundingClientRect();
        expect(rect.width).toBeGreaterThan(200);
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(width);
      });
      // The grid lays rows out side by side when they fit; no two may overlap.
      const rects = rows.map((row) => row.getBoundingClientRect());
      for (let a = 0; a < rects.length; a += 1)
        for (let b = a + 1; b < rects.length; b += 1) {
          const first = rects[a]!;
          const second = rects[b]!;
          const overlaps =
            first.left < second.right &&
            second.left < first.right &&
            first.top < second.bottom &&
            second.top < first.bottom;
          expect(overlaps).toBe(false);
        }
      await page.screenshot({
        path: `../../../../../../../output/bots-20261031/bots-${width}-${mode}.png`,
      });
      await overview()
        .getByRole("button", { name: "More actions for Market researcher", exact: true })
        .click();
      for (const name of ["View Market researcher's workspace", "Edit Market researcher settings"])
        await expect.element(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
      // One running chat per bot: the row menu no longer starts another.
      await expect
        .element(page.getByRole("menuitem", { name: "New chat with Market researcher" }))
        .not.toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      await overview()
        .getByRole("button", { name: "More actions for Reviewer", exact: true })
        .click();
      await expect
        .element(page.getByRole("menuitem", { name: "View Reviewer's workspace", exact: true }))
        .not.toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      await page.getByRole("button", { name: "Open bot: Market researcher", exact: true }).click();
      expect(selectSpecialist).toHaveBeenCalledExactlyOnceWith("researcher");
      await expect.element(page.getByTestId("bot-conversation-landing")).toBeVisible();
      expect(repository.getSnapshot().data.tasks).toEqual(before.tasks);
      if (width >= 900) {
        // A new project asks first and makes its own Space; this person says yes.
        confirm.mockResolvedValueOnce(true);
        await navigate("Add bot or project");
        await page.getByRole("menuitem", { name: "New project", exact: true }).click();
        // The settings sheet opens over the board; Escape dismisses it without discarding the project.
        await userEvent.keyboard("{Escape}");
        expect(repository.getSnapshot().data.projects).toHaveLength(1);
        await expect
          .element(page.getByRole("button", { name: "New project", exact: true }).first())
          .toBeVisible();
      }
      if (width < 900)
        await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
      await page.getByRole("button", { name: "Bots settings", exact: true }).click();
      await page.getByTestId("bot-utility-settings").getByRole("button", { name: "Close" }).click();
      await navigate("Messages overview");
      expect(repository.getSnapshot().data.chats).toEqual(before.chats);
      expect(repository.getSnapshot().data.dots).toEqual(before.dots);
      await overview()
        .getByRole("button", { name: "More actions for Market researcher", exact: true })
        .click();
      await page
        .getByRole("menuitem", { name: "Edit Market researcher settings", exact: true })
        .click();
      await expect
        .element(page.getByRole("textbox", { name: "Specialist name", exact: true }))
        .toHaveValue("Market researcher");
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("overview retains conversation drafts, pauses its owner and yields to external selections", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 900);
  const repository = createDotsRepository({
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
  }));
  let mounts = 0;
  function Conversation({ active }: { active: boolean }) {
    const retained = useRetainedPanelActive();
    useEffect(() => {
      mounts++;
    }, []);
    return (
      <div data-testid="retained-overview-conversation" data-active={String(active && retained)}>
        <FormTextInput
          accessibilityLabel="Canonical conversation draft"
          initialValue=""
          onChangeText={noWorkspaceAction}
        />
      </div>
    );
  }
  function Fixture({ identity }: { identity: string }) {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "new",
          confirm: async () => false,
          prepareChat: noWorkspaceAction,
        },
        () => repository.getSnapshot().data,
      ),
    );
    const renderConversation = useCallback(
      (controls: BotsConversationControls) => <Conversation active={controls.active} />,
      [],
    );
    return (
      <MotionlessWorkspace
        snapshot={snapshot}
        actions={actions}
        retry={noWorkspaceAction}
        copyBackup={noWorkspaceAction}
        reloadSaved={noWorkspaceAction}
        conversationKey={identity}
        renderConversation={renderConversation}
      />
    );
  }
  const container = document.createElement("div");
  Object.assign(container.style, { height: "100vh", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture identity="first" />));
    await page
      .getByRole("textbox", { name: "Canonical conversation draft" })
      .fill("Retain this in-progress draft");
    await page.getByRole("button", { name: "Messages overview", exact: true }).click();
    await expect.element(page.getByTestId("bots-overview")).toBeVisible();
    expect(
      container
        .querySelector('[data-testid="retained-overview-conversation"]')
        ?.getAttribute("data-active"),
    ).toBe("false");
    expect(mounts).toBe(1);
    await page.getByRole("button", { name: "Add bot or project", exact: true }).click();
    await page.getByRole("menuitem", { name: "New project", exact: true }).click();
    // Choosing closes the plus menu; the declined confirmation opens nothing.
    await expect
      .element(page.getByRole("menuitem", { name: "New project", exact: true }))
      .not.toBeInTheDocument();
    expect(mounts).toBe(1);
    await act(async () => root.render(<Fixture identity="external-selection" />));
    await expect
      .element(page.getByRole("textbox", { name: "Canonical conversation draft" }))
      .toHaveValue("Retain this in-progress draft");
    await expect
      .element(page.getByRole("textbox", { name: "Canonical conversation draft" }))
      .toBeVisible();
    expect(
      container
        .querySelector('[data-testid="retained-overview-conversation"]')
        ?.getAttribute("data-active"),
    ).toBe("true");
    expect(mounts).toBe(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("template suggestions fill the live composer owner when one is available", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 900);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
  }));
  const insertComposerText = vi.fn();
  const prepareChat = vi.fn();
  function Fixture() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "unused",
          confirm: async () => false,
          prepareChat,
          insertComposerText,
        },
        () => repository.getSnapshot().data,
      ),
    );
    return (
      <MotionlessWorkspace
        snapshot={snapshot}
        actions={actions}
        retry={noWorkspaceAction}
        copyBackup={noWorkspaceAction}
        reloadSaved={noWorkspaceAction}
      />
    );
  }
  const container = document.createElement("div");
  Object.assign(container.style, {
    width: "100%",
    height: "100vh",
    display: "flex",
  });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture />));
    expect(repository.getSnapshot().ready).toBe(true);
    const open = [...container.querySelectorAll<HTMLElement>('[role="button"], button')].find(
      (node) => node.getAttribute("aria-label") === "Open bot: Writer",
    );
    expect(open).toBeDefined();
    await act(async () => open!.click());
    expect(repository.getSnapshot().data.selectedDotId).toBe("writer");
    expect(container.textContent).not.toContain("Make a plan I can follow");
    expect(insertComposerText).not.toHaveBeenCalled();
    expect(prepareChat).not.toHaveBeenCalled();
    expect(
      container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Specialist task"]')?.value,
    ).toBe("");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

async function mountWorkspace(
  data: Partial<DotsData>,
  options: {
    width?: number;
    footerActions?: Record<string, unknown>;
    actions?: Partial<DotsWorkspaceActions>;
  } = {},
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(options.width ?? 1440, 900);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_key, value) => {
      stored = value;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(() => ({ ...emptyDotsData(), ...data }));
  let nextId = 0;
  function Fixture() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => `created-${++nextId}`,
          confirm: async () => true,
          prepareChat: noWorkspaceAction,
          ...options.actions,
        },
        () => repository.getSnapshot().data,
      ),
    );
    const [footerActions] = useState(() => options.footerActions ?? {});
    return (
      <MotionlessWorkspace
        snapshot={snapshot}
        actions={actions}
        retry={noWorkspaceAction}
        copyBackup={noWorkspaceAction}
        reloadSaved={noWorkspaceAction}
        renderConversation={renderToggleOnly}
        footerActions={footerActions}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  Object.assign(container.style, { height: "100vh", display: "flex" });
  const root = createRoot(container);
  await act(async () => root.render(<Fixture />));
  return {
    repository,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

test("a removed Bot is listed in Memories & research and Restore brings it back", async () => {
  const removed = (id: string, name: string, removedAt: number) => ({
    dot: { id, name, instructions: "Kept instructions.", spaceId: null },
    removedAt,
  });
  const { repository, cleanup } = await mountWorkspace({
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    removedDots: [removed("helper", "Old helper", 2), removed("scout", "Scout", 1)],
  });
  try {
    await page.getByRole("button", { name: "Memories & research", exact: true }).click();
    await expect.element(page.getByTestId("bot-removed-bot-helper")).toBeVisible();
    await expect.element(page.getByTestId("bot-removed-bot-scout")).toBeVisible();
    await page.getByRole("button", { name: "Restore Old helper", exact: true }).click();
    await vi.waitFor(() =>
      expect(repository.getSnapshot().data.dots.map((dot) => dot.id)).toEqual(["writer", "helper"]),
    );
    const data = repository.getSnapshot().data;
    expect(data.dots[1]).toMatchObject({ name: "Old helper", instructions: "Kept instructions." });
    expect(data.removedDots?.map((entry) => entry.dot.id)).toEqual(["scout"]);
    // A restored Bot is kept: automatic cleanup leaves it alone from now on.
    expect(data.keptDotIds).toEqual(["helper"]);
    await expect.element(page.getByTestId("bot-removed-bot-helper")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("bot-removed-bot-scout")).toBeVisible();
  } finally {
    await cleanup();
  }
});

test("Edit Bot > Projects adds the Bot to a project, makes a new one, and removes it again", async () => {
  const { repository, cleanup } = await mountWorkspace({
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
    projects: [{ id: "launch", name: "Launch", spaceId: null, dotIds: [] }],
  });
  const projects = () =>
    (repository.getSnapshot().data.projects ?? []).map((project) => [project.name, project.dotIds]);
  try {
    await page.getByRole("button", { name: "Open bot Writer", exact: true }).click();
    await page.getByRole("button", { name: "Open bot settings", exact: true }).click();
    await expect
      .element(page.getByTestId("bot-settings-projects"))
      .toHaveTextContent(/botsHeadings\.none/);
    await page.getByTestId("bot-settings-projects-toggle").click();
    await page.getByRole("switch", { name: "botsHeadings.inProject", exact: true }).first().click();
    await vi.waitFor(() => expect(projects()).toEqual([["Launch", ["writer"]]]));
    await page
      .getByRole("textbox", { name: "botsHeadings.newProject", exact: true })
      .fill("Research");
    await page.getByTestId("bots-new-project-add").click();
    await vi.waitFor(() =>
      expect(projects()).toEqual([
        ["Launch", ["writer"]],
        ["Research", ["writer"]],
      ]),
    );
    await expect
      .element(page.getByTestId("bot-settings-projects"))
      .toHaveTextContent(/Launch, Research/);
    await page.getByRole("switch", { name: "botsHeadings.inProject", exact: true }).first().click();
    await vi.waitFor(() =>
      expect(projects()).toEqual([
        ["Launch", []],
        ["Research", ["writer"]],
      ]),
    );
  } finally {
    await cleanup();
  }
});

test("Bot settings save as you type, Done keeps them, and Delete asks first and runs once", async () => {
  let answer = false;
  const confirm = vi.fn(async () => answer);
  let finish: () => void = () => undefined;
  const deleteSpecialist = vi.fn(
    (_dot: Dot) =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const { repository, cleanup } = await mountWorkspace(
    {
      dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
      selectedDotId: "writer",
      tasks: { writer: "An unsent task" },
    },
    { actions: { confirm, deleteSpecialist } },
  );
  try {
    await page.getByRole("button", { name: "Open bot Writer", exact: true }).click();
    await page.getByRole("button", { name: "Open bot settings", exact: true }).click();
    for (const group of ["What it works on", "How it speaks", "Permissions"])
      await expect.element(page.getByRole("heading", { name: group, exact: true })).toBeVisible();
    // Every edit is saved straight away; there is no Save button.
    await page.getByRole("textbox", { name: "Specialist name", exact: true }).fill("Editor");
    await vi.waitFor(() => expect(repository.getSnapshot().data.dots[0]!.name).toBe("Editor"));
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect.element(page.getByTestId("bot-settings-pane")).not.toBeInTheDocument();
    expect(repository.getSnapshot().data.dots[0]!.name).toBe("Editor");
    expect(repository.getSnapshot().data.tasks).toEqual({ writer: "An unsent task" });

    // Declining the confirmation deletes nothing.
    await page.getByRole("button", { name: "Open bot settings", exact: true }).click();
    const remove = page.getByRole("button", { name: "Delete bot", exact: true });
    await remove.click();
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(deleteSpecialist).not.toHaveBeenCalled();

    // Confirmed: the host removal runs once, and the button stays off while it runs.
    answer = true;
    await remove.click();
    await vi.waitFor(() => expect(deleteSpecialist).toHaveBeenCalledTimes(1));
    await expect.element(remove).toBeDisabled();
    await act(async () => finish());
    expect(deleteSpecialist).toHaveBeenCalledTimes(1);
    expect(deleteSpecialist.mock.calls[0]![0]).toMatchObject({ id: "writer" });
    await expect.element(page.getByTestId("bot-settings-pane")).not.toBeInTheDocument();
  } finally {
    await cleanup();
  }
});

test("Delete without a reachable computer keeps the Bot and says why", async () => {
  const { repository, cleanup } = await mountWorkspace({
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
  });
  try {
    await page.getByRole("button", { name: "Open bot Writer", exact: true }).click();
    await page.getByRole("button", { name: "Open bot settings", exact: true }).click();
    await page.getByRole("button", { name: "Delete bot", exact: true }).click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("botsActions.deleteSpecialistFailed");
    expect(repository.getSnapshot().data.dots.map((dot) => dot.id)).toEqual(["writer"]);
    await expect.element(page.getByTestId("bot-settings-pane")).toBeVisible();
  } finally {
    await cleanup();
  }
});

test("Bots settings > Advanced clears chat links after asking and imports computer Spaces", async () => {
  let answer = false;
  const confirm = vi.fn(async () => answer);
  const importHostSpaces = vi.fn(async (serverId: string) => {
    if (serverId !== "host") throw new Error("unreachable");
  });
  const { repository, cleanup } = await mountWorkspace(
    {
      dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
      tasks: { writer: "An unsent task" },
      chats: [
        {
          draftId: "saved",
          dotId: "writer",
          pageId: null,
          title: "Saved",
          createdAt: 1,
          serverId: "host",
          workspaceId: "workspace",
          agentId: "agent",
        },
      ],
    },
    {
      actions: {
        confirm,
        importHostSpaces,
        hosts: [{ serverId: "host", label: "Studio PC", available: true }],
      } as Partial<DotsWorkspaceActions>,
    },
  );
  try {
    await page.getByRole("button", { name: "Bots settings", exact: true }).click();
    await page.getByTestId("chords-settings-advanced-toggle").click();
    await page.getByTestId("bot-settings-clear-links").click();
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    // Declined: every link stays.
    expect(repository.getSnapshot().data.chats).toHaveLength(1);
    answer = true;
    await page.getByTestId("bot-settings-clear-links").click();
    await vi.waitFor(() => expect(repository.getSnapshot().data.chats).toEqual([]));
    // The links go; the Bot and its unsent draft stay.
    expect(repository.getSnapshot().data.dots.map((dot) => dot.id)).toEqual(["writer"]);
    expect(repository.getSnapshot().data.tasks).toEqual({ writer: "An unsent task" });
    await expect.element(page.getByTestId("bot-settings-clear-links")).not.toBeInTheDocument();

    const importButton = page.getByRole("button", { name: "Import computer Spaces", exact: true });
    await expect.element(importButton).toBeDisabled();
    await page.getByText("Choose a computer", { exact: true }).click();
    await page.getByText("Studio PC", { exact: true }).last().click();
    await importButton.click();
    expect(importHostSpaces).toHaveBeenCalledWith("host");
    await expect.element(page.getByText(/Computer Space links imported/)).toBeVisible();
  } finally {
    await cleanup();
  }
});
