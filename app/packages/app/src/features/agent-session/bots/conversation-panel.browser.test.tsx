import React, { act, useCallback, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsConversationPanel, type BotsConversationSelection } from "./conversation-panel";
import { ChatComputerSelector } from "./computer-move/view";
import { useComposerPurpose } from "@/composer/purpose";
import type { NewWorkspaceConversationDestination } from "@/screens/new-workspace-screen";
import {
  ComposerEditingSessionsProvider,
  type ComposerEditingSession,
} from "@/composer/editing-session";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
// Renders under the query provider the app root supplies around a specialist conversation.
function createFixtureRoot(container: HTMLElement) {
  const root = createRegistriesRoot(container);
  return {
    render: (node: ReactNode) =>
      root.render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>),
    unmount: () => root.unmount(),
  };
}

// This fixture tests the presentation seams only. Both canonical execution
// boundaries are replaced before import; no daemon or provider can be started.
const observed = vi.hoisted(() => ({
  prepare: vi.fn(),
  import: vi.fn(),
  supporting: vi.fn(),
  prepareTimeline: vi.fn(async () => {}),
  timeline: { replaceVisibleAgentIds: vi.fn() },
  otherTimeline: { replaceVisibleAgentIds: vi.fn() },
  hostStatus: "online",
  editors: new Map<string, ComposerEditingSession>(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [{ serverId: "host", label: "Test computer" }],
  getHostRuntimeStore: () => ({ prepareAgentTimeline: observed.prepareTimeline }),
  isHostRuntimeConnected: () => true,
  useHostRuntimeConnectionStatuses: () => new Map([["host", observed.hostStatus]]),
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  // One fixed state, readable both as a hook and as a store that selector hooks subscribe to.
  const state = {
    sessions: {
      host: {
        // A getter, because a test swaps this host's timeline owner between renders.
        get viewedTimelineSync() {
          return observed.timeline;
        },
        workspaces: new Map(),
      },
      other: { viewedTimelineSync: observed.otherTimeline, workspaces: new Map() },
    },
  };
  return {
    ...(await importOriginal<typeof import("@/stores/session-store")>()),
    useSessionStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      {
        getState: () => state,
        getInitialState: () => state,
        subscribe: () => () => undefined,
      },
    ),
  };
});
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
}));
// The shared file viewer is stood in for: it reports which file the modal handed it.
vi.mock("@/panels/file-panel", async () => {
  const { usePaneContext } = await import("@/panels/pane-context");
  function FileViewerStandIn() {
    const pane = usePaneContext();
    const target = pane.target.kind === "file" ? pane.target : null;
    return (
      <div>
        <span>{`viewing ${target?.path}:${target?.lineStart}`}</span>
        <button type="button" onClick={pane.closeCurrentTab}>
          Close file
        </button>
      </div>
    );
  }
  return { filePanelRegistration: { component: FileViewerStandIn } };
});
vi.mock("./computer", () => ({
  createLiveBrowserPorts: () => ({}),
  getBotCloudDesktopPort: () => ({}),
  BotsComputerPane: ({ onClose }: { onClose?: () => void }) => (
    <div data-testid="bot-live-browser">
      live browser
      <button type="button" aria-label="Close computer view" onClick={onClose} />
    </div>
  ),
}));
vi.mock("@/hooks/use-import-session", () => ({
  useImportSession: () => ({ open: observed.import, sheet: null }),
}));
vi.mock("@/screens/new-workspace-screen", () => {
  function NewWorkspaceScreenMock(props: {
    draftId: string;
    activePathname: string;
    isPresentationCurrent(): boolean;
    onOpenConversation(value: NewWorkspaceConversationDestination): void;
  }) {
    const handleSend = useCallback(() => {
      if (!props.isPresentationCurrent()) return;
      observed.prepare(props.draftId, props.activePathname);
      props.onOpenConversation({
        serverId: "host",
        workspaceId: "workspace",
        target: { kind: "draft", draftId: props.draftId },
      });
    }, [props]);
    return (
      <button type="button" onClick={handleSend} data-composer-purpose={useComposerPurpose()}>
        Send prepared draft
      </button>
    );
  }
  return { NewWorkspaceScreen: NewWorkspaceScreenMock };
});
vi.mock("@/panels/provider-subagent-panel", () => ({
  providerSubagentPanelRegistration: { component: () => null, useDescriptor: () => null },
}));
vi.mock("@/panels/agent-panel", async () => {
  const { usePaneContext, usePaneFocus } = await import("@/panels/pane-context");
  const { useRetainedPanelActive } = await import("@/components/retained-panel");
  const { useComposerEditingSession } = await import("@/composer/editing-session");
  return {
    agentPanelRegistration: { component: () => null, useDescriptor: () => null },
    AgentConversationPanel: () => {
      const pane = usePaneContext();
      const focus = usePaneFocus();
      const active = useRetainedPanelActive();
      const editor = useComposerEditingSession("chat");
      if (pane.target.kind === "agent") observed.editors.set(pane.target.agentId, editor);
      const selectAgent = useCallback(
        () => pane.retargetCurrentTab({ kind: "agent", agentId: "agent" }),
        [pane],
      );
      const clearDraft = useCallback(
        () =>
          pane.retargetCurrentTab({
            kind: "draft",
            draftId: "clear-draft",
            setup: {
              provider: "claude",
              cwd: "/repo",
              modeId: null,
              model: null,
              thinkingOptionId: null,
              providerOptions: {},
            },
          }),
        [pane],
      );
      const openResult = useCallback(
        () =>
          pane.openFileInWorkspace({
            location: { path: "/repo/result.md", lineStart: 7 },
            disposition: "main",
          }),
        [pane],
      );
      const openImport = useCallback(() => pane.openImportSheet(), [pane]);
      const openReview = useCallback(
        () => pane.revealWorkspaceSupportingView?.(observed.supporting),
        [pane],
      );
      const openBrowser = useCallback(
        () => pane.openTab({ kind: "browser", browserId: "browser-1" }),
        [pane],
      );
      const openFiles = useCallback(() => pane.openTab({ kind: "files" }), [pane]);
      const openTerminal = useCallback(
        () => pane.openTab({ kind: "terminal", terminalId: "terminal-1" }),
        [pane],
      );
      const closeTab = useCallback(() => pane.closeCurrentTab(), [pane]);
      return (
        <div data-composer-purpose={useComposerPurpose()}>
          <span>{`${pane.workspace.serverId}/${pane.workspace.workspaceId}/${pane.target.kind}/${pane.host}`}</span>
          <span>
            {focus.isInteractive && active ? "Conversation active" : "Conversation hidden"}
          </span>
          <button type="button" onClick={selectAgent}>
            Canonical agent ready
          </button>
          <button type="button" onClick={clearDraft}>
            Canonical clear
          </button>
          <button type="button" onClick={openResult}>
            Open result file
          </button>
          <button type="button" onClick={openImport}>
            Import session
          </button>
          <button type="button" onClick={openReview}>
            Open review attachment
          </button>
          <button type="button" onClick={openBrowser}>
            Open agent browser
          </button>
          <button type="button" onClick={openFiles}>
            Open agent files
          </button>
          <button type="button" onClick={openTerminal}>
            Open agent terminal
          </button>
          <button type="button" onClick={closeTab}>
            Canonical close
          </button>
        </div>
      );
    },
  };
});

const isAlwaysCurrent = () => true;
const ignore = () => {};

test("the app-owned editing registry retains caret and fullscreen across specialist unmount/remount", async () => {
  observed.editors.clear();
  destination.mockClear();
  close.mockClear();
  open.mockClear();
  current = true;
  function Fixture({ selection }: { selection: BotsConversationSelection }) {
    return (
      <ComposerEditingSessionsProvider>
        <BotsConversationPanel
          key={selection.draftId}
          selection={selection}
          active
          isCurrent={isCurrent}
          onDestination={destination}
          onClose={close}
          openCompanion={open}
        />
      </ComposerEditingSessionsProvider>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createFixtureRoot(container);
  try {
    await act(async () => root.render(<Fixture selection={agentFirstSelection} />));
    const editor = observed.editors.get("first")!;
    editor.retainEditor({ selection: { start: 4, end: 12 }, focused: true });
    editor.setFullscreen(true);
    await act(async () => root.render(<Fixture selection={writerSelection} />));
    expect(observed.editors.get("second")).not.toBe(editor);
    expect(observed.editors.get("second")!.getFullscreen()).toBe(false);
    await act(async () => root.render(<Fixture selection={agentFirstSelection} />));
    expect(observed.editors.get("first")).toBe(editor);
    expect(observed.editors.get("first")!.getFullscreen()).toBe(true);
    expect(observed.editors.get("first")!.takeEditor()).toEqual({
      selection: { start: 4, end: 12 },
      focused: true,
    });
    expect(open).not.toHaveBeenCalled();
    expect(destination).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

const prepared: BotsConversationSelection = {
  dotId: "dot",
  draftId: "saved-draft",
  serverId: "host",
  workspaceId: null,
  target: null,
};
const agentFirstSelection: BotsConversationSelection = {
  ...prepared,
  workspaceId: "workspace",
  target: { kind: "agent", agentId: "first" },
};
const writerSelection: BotsConversationSelection = {
  ...agentFirstSelection,
  dotId: "writer",
  draftId: "writer-draft",
  target: { kind: "agent", agentId: "second" },
};
const draftSelection: BotsConversationSelection = {
  ...agentFirstSelection,
  target: { kind: "draft", draftId: prepared.draftId },
};
const secondAgentSelection: BotsConversationSelection = {
  ...agentFirstSelection,
  target: { kind: "agent", agentId: "second" },
};
const otherHostSelection: BotsConversationSelection = {
  ...agentFirstSelection,
  serverId: "other",
};
const destination = vi.fn();
const close = vi.fn();
const open = vi.fn();
const callback = vi.fn();
let current = true;
const isCurrent = () => current;

test("Bots registers only the current visible chat and releases its exact host source", async () => {
  const originalTimeline = observed.timeline;
  observed.timeline.replaceVisibleAgentIds.mockClear();
  observed.otherTimeline.replaceVisibleAgentIds.mockClear();
  observed.prepareTimeline.mockClear();
  current = true;
  callback.mockClear();
  function Fixture({ selection = agentFirstSelection, active = true }) {
    return (
      <BotsConversationPanel
        selection={selection}
        active={active}
        isCurrent={isCurrent}
        onDestination={callback}
        onClose={callback}
        openCompanion={callback}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createFixtureRoot(container);
  let finalSourceId: string | undefined;
  try {
    await act(async () => root.render(<Fixture selection={prepared} />));
    expect(container.querySelector('[data-composer-purpose="assistant"]')).toBeTruthy();
    expect(observed.timeline.replaceVisibleAgentIds).not.toHaveBeenCalled();
    expect(observed.prepareTimeline).not.toHaveBeenCalled();
    await act(async () => root.render(<Fixture selection={draftSelection} />));
    expect(observed.timeline.replaceVisibleAgentIds.mock.lastCall![1]).toEqual([]);
    expect(observed.prepareTimeline).not.toHaveBeenCalled();
    await act(async () => root.render(<Fixture />));
    expect(container.querySelector('[data-composer-purpose="assistant"]')).toBeTruthy();
    const sourceId = observed.timeline.replaceVisibleAgentIds.mock.lastCall![0];
    expect(JSON.parse(sourceId)[0]).toBe("bot-conversation");
    expect(observed.timeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, ["first"]);
    expect(observed.prepareTimeline).toHaveBeenLastCalledWith("host", "first");

    await act(async () => root.render(<Fixture active={false} />));
    expect(observed.timeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, []);
    expect(observed.prepareTimeline).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<Fixture />));
    expect(observed.timeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, ["first"]);
    expect(observed.prepareTimeline).toHaveBeenCalledTimes(2);

    await act(async () => root.render(<Fixture selection={secondAgentSelection} />));
    expect(observed.timeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, ["second"]);
    expect(observed.prepareTimeline).toHaveBeenLastCalledWith("host", "second");
    current = false;
    await act(async () => root.render(<Fixture selection={secondAgentSelection} active={false} />));
    await act(async () => root.render(<Fixture selection={secondAgentSelection} />));
    expect(observed.timeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, []);
    expect(observed.prepareTimeline).toHaveBeenCalledTimes(3);

    current = true;
    observed.timeline = observed.otherTimeline;
    await act(async () => root.render(<Fixture selection={secondAgentSelection} />));
    expect(originalTimeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, []);
    expect(observed.otherTimeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, [
      "second",
    ]);
    expect(originalTimeline.replaceVisibleAgentIds.mock.invocationCallOrder.at(-1)!).toBeLessThan(
      observed.otherTimeline.replaceVisibleAgentIds.mock.invocationCallOrder.at(-1)!,
    );
    const callsBeforeHostChange = observed.otherTimeline.replaceVisibleAgentIds.mock.calls.length;
    await act(async () => root.render(<Fixture selection={otherHostSelection} />));
    expect(originalTimeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(sourceId, []);
    const otherSource = observed.otherTimeline.replaceVisibleAgentIds.mock.lastCall![0];
    finalSourceId = otherSource;
    expect(otherSource).not.toBe(sourceId);
    expect(observed.otherTimeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(otherSource, [
      "first",
    ]);
    expect(
      observed.otherTimeline.replaceVisibleAgentIds.mock.calls.slice(callsBeforeHostChange),
    ).toEqual([
      [sourceId, []],
      [otherSource, ["first"]],
    ]);
    expect(observed.prepareTimeline).toHaveBeenLastCalledWith("other", "first");
  } finally {
    await act(async () => root.unmount());
    observed.timeline = originalTimeline;
    container.remove();
  }
  expect(observed.otherTimeline.replaceVisibleAgentIds).toHaveBeenLastCalledWith(finalSourceId, []);
});

test.each([1440, 390])(
  "prepared draft becomes the exact canonical pane inside Bots at %s",
  async (width) => {
    await page.viewport(width, 900);
    observed.prepare.mockClear();
    observed.import.mockClear();
    observed.supporting.mockClear();
    const revealSupporting = vi.fn((reveal: () => void) => reveal());
    const openCompanion = vi.fn();
    const closeCanonical = vi.fn();
    function Fixture({ active = true }: { active?: boolean }) {
      const [selection, setSelection] = useState(prepared);
      const isActive = useCallback(() => active, [active]);
      const receiveDestination = useCallback((value: NewWorkspaceConversationDestination) => {
        if (value.target.kind === "draft" || value.target.kind === "agent") {
          const target = value.target;
          setSelection((previous) => ({ ...previous, ...value, target }));
        }
      }, []);
      return (
        <BotsConversationPanel
          selection={selection}
          active={active}
          isCurrent={isActive}
          onDestination={receiveDestination}
          onClose={closeCanonical}
          openCompanion={openCompanion}
          openSupportingWorkspace={revealSupporting}
          headerActions={selection.target?.kind === "agent" ? conversationHeaderAction : undefined}
          headerNotice={selection.target?.kind === "agent" ? conversationHeaderNotice : undefined}
        />
      );
    }
    const container = document.createElement("div");
    Object.assign(container.style, { display: "flex", height: "100vh" });
    document.body.append(container);
    const root = createFixtureRoot(container);
    try {
      await act(async () => root.render(<Fixture />));
      expect(observed.prepare).not.toHaveBeenCalled();
      expect(container.textContent).not.toContain("Conversation header action");
      await page.getByRole("button", { name: "Send prepared draft", exact: true }).click();
      expect(observed.prepare).toHaveBeenCalledExactlyOnceWith("saved-draft", "/dots");
      await expect
        .element(page.getByText("host/workspace/draft/main", { exact: true }))
        .toBeVisible();
      await page.getByRole("button", { name: "Canonical agent ready", exact: true }).click();
      await expect
        .element(page.getByText("host/workspace/agent/main", { exact: true }))
        .toBeVisible();
      expect(openCompanion).not.toHaveBeenCalled();
      await expect
        .element(page.getByText("Conversation header action", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("Conversation header notice", { exact: true }))
        .toBeVisible();
      await page.getByRole("button", { name: "Open review attachment", exact: true }).click();
      expect(revealSupporting).toHaveBeenCalledOnce();
      expect(observed.supporting).toHaveBeenCalledOnce();
      expect(
        page.getByRole("button", { name: "Open workspace", exact: true }).elements(),
      ).toHaveLength(0);
      await page.getByRole("button", { name: "Open result file", exact: true }).click();
      // A linked file opens over the Bots tab, never in the workspace.
      await expect
        .element(page.getByText("viewing /repo/result.md:7", { exact: true }))
        .toBeVisible();
      expect(openCompanion).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Close file", exact: true }).click();
      await expect
        .element(page.getByText("viewing /repo/result.md:7", { exact: true }))
        .not.toBeInTheDocument();
      await page.getByRole("button", { name: "Import session", exact: true }).click();
      expect(observed.import).toHaveBeenCalledOnce();
      await page.getByRole("button", { name: "Canonical clear", exact: true }).click();
      // A replacement draft stays in the Bots conversation instead of navigating away.
      await expect
        .element(page.getByText("host/workspace/draft/main", { exact: true }))
        .toBeVisible();
      expect(openCompanion).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Canonical close", exact: true }).click();
      expect(closeCanonical).toHaveBeenCalledOnce();
      await act(async () => root.render(<Fixture active={false} />));
      await expect.element(page.getByText("Conversation hidden", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Open review attachment", exact: true }).click();
      expect(observed.supporting).toHaveBeenCalledOnce();
      expect(openCompanion).not.toHaveBeenCalled();
      expect(observed.prepare).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

const conversationHeaderAction = <span>Conversation header action</span>;
const conversationHeaderNotice = <span>Conversation header notice</span>;
const conversationHeaderComputers = [
  { serverId: "host", label: "Main PC" },
  { serverId: "studio", label: "Studio PC" },
];
const conversationHeaderSelector = (
  <ChatComputerSelector
    hosts={conversationHeaderComputers}
    serverId="host"
    disabled={false}
    onSelect={ignore}
  />
);

test("the conversation header shows the computer switcher instead of the plain computer name", async () => {
  current = true;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createFixtureRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsConversationPanel
          selection={agentFirstSelection}
          active
          isCurrent={isCurrent}
          onDestination={destination}
          onClose={close}
          computerSelector={conversationHeaderSelector}
        />,
      ),
    );
    await expect.element(page.getByTestId("bot-chat-computer")).toHaveTextContent("Main PC");
    expect(page.getByText("Test computer", { exact: true }).query()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the bot browser opens inside its own chat and closes from the view", async () => {
  current = true;
  const closeBrowser = vi.fn();
  function Fixture() {
    return (
      <BotsConversationPanel
        selection={agentFirstSelection}
        active
        isCurrent={isCurrent}
        onDestination={destination}
        onClose={close}
        companion={{ kind: "computer", tab: "screen" }}
        onCloseCompanion={closeBrowser}
      />
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createFixtureRoot(container);
  try {
    await act(async () => root.render(<Fixture />));
    expect(container.querySelector('[data-testid="bot-conversation-browser"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="bot-live-browser"]')).toBeTruthy();
    await page.getByRole("button", { name: "Close computer view", exact: true }).click();
    expect(closeBrowser).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the Files companion opens beside the chat and closes from its own view", async () => {
  current = true;
  const closeCompanion = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createFixtureRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsConversationPanel
          selection={agentFirstSelection}
          active
          isCurrent={isCurrent}
          onDestination={destination}
          onClose={close}
          companion={{ kind: "files" }}
          onCloseCompanion={closeCompanion}
        />,
      ),
    );
    expect(container.querySelector('[data-testid="bot-conversation-files"]')).toBeTruthy();
    await expect.element(page.getByTestId("bots-files-pane")).toBeVisible();
    await page.getByTestId("bots-files-close").click();
    expect(closeCompanion).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the canonical chat opens its browser, files and terminal inside Bots companions", async () => {
  current = true;
  const openCompanion = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createFixtureRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsConversationPanel
          selection={agentFirstSelection}
          active
          isCurrent={isCurrent}
          onDestination={destination}
          onClose={close}
          openCompanion={openCompanion}
        />,
      ),
    );
    await page.getByRole("button", { name: "Open agent browser", exact: true }).click();
    expect(openCompanion).toHaveBeenLastCalledWith({ kind: "computer", tab: "screen" });
    await page.getByRole("button", { name: "Open agent files", exact: true }).click();
    expect(openCompanion).toHaveBeenLastCalledWith({ kind: "files" });
    await page.getByRole("button", { name: "Open agent terminal", exact: true }).click();
    expect(openCompanion).toHaveBeenLastCalledWith({
      kind: "computer",
      tab: "terminal",
      terminalId: "terminal-1",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a chat on a switched-off computer says it is offline and loads when the computer returns", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createFixtureRoot(container);
  const selection: BotsConversationSelection = {
    dotId: "dot",
    draftId: "draft-offline",
    serverId: "host",
    workspaceId: "workspace",
    target: { kind: "agent", agentId: "agent" },
  };
  const show = (status: string) =>
    act(async () => {
      observed.hostStatus = status;
      root.render(
        <BotsConversationPanel
          selection={{ ...selection }}
          active
          isCurrent={isAlwaysCurrent}
          onDestination={ignore}
          onClose={ignore}
        />,
      );
    });
  const offline = () => container.querySelector('[data-testid="bot-conversation-offline"]');
  try {
    await show("error");
    expect(offline()?.textContent).toContain("is offline");
    expect(container.textContent).not.toContain("Conversation active");
    // A retry against a computer that is still off keeps the message in place.
    await show("connecting");
    expect(offline()).not.toBeNull();
    await show("online");
    expect(offline()).toBeNull();
    expect(container.textContent).toContain("host/workspace/agent/main");
  } finally {
    observed.hostStatus = "online";
    await act(async () => root.unmount());
    container.remove();
  }
});
