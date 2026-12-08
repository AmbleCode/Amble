/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-jsx-as-prop -- Synthetic integration fixture: it wires the real workspace, dock and panel owners to a fake host. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { act, useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { Text, View } from "react-native";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import type { RoutingRowModel } from "@/features/routing/amble-routing/types";
import { ForkHiddenProvider, useForkAllowed } from "@/hooks/fork-chat-destination";
import { withComposerTestDouble } from "../testing/composer-test-double";
import { DotsWorkspace, type BotsConversationControls } from "../workspace";
import { createDotsRepository } from "../repository";
import { emptyDotsData, type DotChat } from "../model";
import type { DotsWorkspaceActions } from "../dot-home";
import { BotDock, BotPanelToggle } from "./dock";
import { BotPanelContainer, resetBotPanelDisclosureForTests } from "./connected-bot-panel";
import { chatToOpen } from "./data";
import { conversationBotPanel } from "./conversation-slot";
import { createBotPanelPreference, type BotPanelPreference } from "./panel-preference";
import type { BotPanelSources } from "./use-bot-panel-sources";
import { CommandCenterProvider } from "@/command-center/provider";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { KeyboardShiftProvider } from "@/keyboard/shift";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const OUT = "../../../../../../../../output/chords-one-chat-20261106";
const NOW = 1_793_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------------------------
// Fake host

interface ClientCall {
  agentId: string;
  provider: string;
  model?: string;
}

interface HarnessOptions {
  continueSupported?: boolean;
  routed?: boolean;
  failWith?: { code: string; message: string } | null;
  preference?: BotPanelPreference;
}

interface Api {
  repository: ReturnType<typeof createDotsRepository>;
  continueCalls: ClientCall[];
  modelCalls: { agentId: string; modelId: string | null }[];
  deleted: DotChat[];
  mounts: { shell: number };
  provider(agentId: string): string;
}

const providers: ProviderSelectorProvider[] = [
  {
    id: "claude",
    label: "Claude Code",
    modelSelection: {
      kind: "models",
      rows: [
        row("claude", "Claude Code", "opus", "Opus 4.7"),
        row("claude", "Claude Code", "sonnet", "Sonnet 4.6"),
      ],
    },
  },
  ...[
    ["cli-account-codex-work", "Codex (Work)", "work-home"],
    ["cli-account-codex-team", "Codex (Team)", "team-home"],
  ].map(
    ([id, label, home]): ProviderSelectorProvider => ({
      id,
      label,
      cliAccountSource: "codex",
      cliAccountKey: home,
      modelSelection: {
        kind: "models",
        rows: [
          row(id, label, "gpt-codex", "GPT-5.5 Codex"),
          row(id, label, "gpt-mini", "GPT-5.5 Mini"),
        ],
      },
    }),
  ),
  {
    id: "direct-key-deepseek-1",
    label: "DeepSeek key",
    directKeySource: "deepseek",
    modelSelection: {
      kind: "models",
      rows: [row("direct-key-deepseek-1", "DeepSeek key", "deepseek-chat", "DeepSeek Chat")],
    },
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    modelSelection: { kind: "error", message: "Sign in to Gemini on this computer to use it." },
  },
];

function row(provider: string, providerLabel: string, modelId: string, modelLabel: string) {
  return { favoriteKey: `${provider}:${modelId}`, provider, providerLabel, modelId, modelLabel };
}

function routingRows(): RoutingRowModel[] {
  const base = {
    enabled: true,
    connectionKind: "login" as const,
    freeTier: false,
    subscription: true,
    manualOnly: false,
    policyNote: null,
    warnings: [],
    modes: [],
    defaultModeId: null,
    offersNoModes: false,
    acceptsProviderDefaultMode: false,
  };
  return [
    {
      ...base,
      entry: { id: "e1", providerId: "claude", modelId: "opus", label: "Claude Opus" },
      modelLabel: "Opus 4.7",
      connectionLabel: "Claude Code",
      serviceLabel: "Claude",
      status: { kind: "active" },
    },
    {
      ...base,
      entry: { id: "e2", providerId: "codex", modelId: "gpt-codex", label: "Codex" },
      modelLabel: "GPT-5.5 Codex",
      connectionLabel: "Codex",
      serviceLabel: "Codex",
      status: { kind: "ready" },
    },
    {
      ...base,
      entry: { id: "e3", providerId: "claude", modelId: "sonnet", label: "Claude Sonnet" },
      modelLabel: "Sonnet 4.6",
      connectionLabel: "Claude Code",
      serviceLabel: "Claude",
      status: { kind: "cooling_down", untilMs: NOW + 2 * HOUR },
    },
  ];
}

const chat = (
  draftId: string,
  dotId: string,
  title: string,
  createdAt: number,
  agentId: string,
): DotChat => ({
  draftId,
  dotId,
  pageId: null,
  title,
  createdAt,
  serverId: "computer",
  workspaceId: "w1",
  agentId,
});

function noop() {}

function ChatShell(props: {
  chat: DotChat;
  controls: BotsConversationControls;
  api: Api;
  agents: Record<string, { provider: string; model: string; routed?: boolean }>;
  notes: Record<string, string[]>;
  sources: BotPanelSources;
  repository: Api["repository"];
  preference: BotPanelPreference;
}) {
  const { chat: current, controls, api, sources, preference } = props;
  const snapshot = useSyncExternalStore(props.repository.subscribe, props.repository.getSnapshot);
  const data = snapshot.data;
  const dot = data.dots.find((entry) => entry.id === current.dotId)!;
  const [draft, setDraft] = useState("");
  const mounted = useRef(false);
  if (!mounted.current) {
    mounted.current = true;
    api.mounts.shell += 1;
  }
  const botPanel = conversationBotPanel({
    dot,
    data,
    chat: current,
    hosts: [{ serverId: "computer", label: "Studio Mac" }],
    fallbackHostLabel: "Saved computer",
    editDot: controls.editDot,
    openPanel: noop,
    openChat: controls.openChat,
    deleteChat: async (target) => {
      api.deleted.push(target);
    },
  });
  const renderPanel = useCallback(
    (input: { compact: boolean; onClose(): void }) => (
      <BotPanelContainer sources={sources} {...botPanel} compact={input.compact} now={NOW} />
    ),
    // The fixture rebuilds the panel inputs on every render, as the screen does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sources, data, current],
  );
  const notes = props.notes[current.agentId!] ?? [];
  return (
    <View style={{ flex: 1, minHeight: 0 }} testID={`shell-chat-${current.draftId}`}>
      <BotDock preference={preference} sheetTitle="Bot panel" renderPanel={renderPanel}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 12,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: "#888" }}>Studio Mac</Text>
          <BotPanelToggle />
        </View>
        <View style={{ flex: 1, padding: 24, gap: 16, maxWidth: 760 }}>
          <Text style={{ fontWeight: "600", color: appearance.mode === "dark" ? "#eee" : "#111" }}>
            {current.title}
          </Text>
          <Bubble who="You">
            Plan the Q4 SEO calendar and flag any gaps against last quarter.
          </Bubble>
          <Bubble who={dot.name}>
            Here is a draft calendar with twelve topics. Three gaps stand out: comparison pages, the
            pricing FAQ and the integrations hub.
          </Bubble>
          {notes.map((note) => (
            <Text key={note} style={{ color: "#888" }} testID="timeline-note">
              {note}
            </Text>
          ))}
        </View>
        <textarea
          aria-label="Message agent..."
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          style={{
            margin: 16,
            minHeight: 56,
            borderRadius: 12,
            padding: 12,
            font: "inherit",
            background: appearance.mode === "dark" ? "#1f1f1f" : "#ffffff",
            color: appearance.mode === "dark" ? "#eee" : "#111",
            border: `1px solid ${appearance.mode === "dark" ? "#333" : "#ddd"}`,
          }}
        />
      </BotDock>
    </View>
  );
}

function Bubble({ who, children }: { who: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: "#888" }}>{who}</Text>
      <Text style={{ color: appearance.mode === "dark" ? "#ddd" : "#222" }}>{children}</Text>
    </View>
  );
}

async function mount(width: number, mode: "light" | "dark", options: HarnessOptions = {}) {
  await i18n.changeLanguage("en");
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  await AsyncStorage.clear();
  resetBotPanelDisclosureForTests();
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
  repository.change(
    () =>
      ({
        ...emptyDotsData(),
        selectedDotId: null,
        dots: [
          {
            id: "seo",
            name: "Growth: SEO and content",
            instructions: "Plans SEO topics.",
            spaceId: null,
            computerBinding: { serverId: "computer", workspaceId: "w1", source: null },
            authorizedSpaceIds: ["growth"],
          },
          { id: "videos", name: "Growth: daily videos", instructions: "", spaceId: null },
          { id: "job", name: "Job applier", instructions: "", spaceId: null },
        ],
        spaces: [{ id: "growth", name: "Growth plan", description: "" }],
        chats: [
          chat("s4", "seo", "Weekly report draft", NOW - 20 * DAY, "agent-s4"),
          chat("s3", "seo", "Landing page rewrite", NOW - 5 * DAY, "agent-s3"),
          chat("s2", "seo", "Keyword gaps for the blog", NOW - 2 * DAY, "agent-s2"),
          chat("s1", "seo", "Plan the Q4 SEO calendar", NOW - HOUR, "agent-s1"),
          chat("v1", "videos", "Daily video scripts", NOW - 3 * DAY, "agent-v1"),
        ],
      }) as never,
  );
  const preference =
    options.preference ??
    createBotPanelPreference({
      getItem: async () => null,
      setItem: async () => undefined,
      removeItem: async () => undefined,
    });
  const api: Api = {
    repository,
    continueCalls: [],
    modelCalls: [],
    deleted: [],
    mounts: { shell: 0 },
    provider: () => "",
  };
  const container = document.createElement("div");
  Object.assign(container.style, {
    height: "100vh",
    width: "100%",
    display: "flex",
    background: mode === "dark" ? "#171717" : "#ffffff",
  });
  document.body.append(container);
  const root = createRoot(container);

  function Harness() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [selected, setSelected] = useState<string | null>(null);
    const [agents, setAgents] = useState<
      Record<string, { provider: string; model: string; routed?: boolean }>
    >(() =>
      Object.fromEntries(
        repository
          .getSnapshot()
          .data.chats.map((entry) => [
            entry.agentId!,
            { provider: "claude", model: "opus", routed: options.routed === true },
          ]),
      ),
    );
    const [notes, setNotes] = useState<Record<string, string[]>>({});
    api.provider = (agentId) => agents[agentId]?.provider ?? "";
    const client = useMemo(
      () => ({
        continueAgentOnProvider: async (
          agentId: string,
          target: { provider: string; model?: string },
        ) => {
          api.continueCalls.push({ agentId, provider: target.provider, model: target.model });
          if (options.failWith)
            throw Object.assign(
              new Error(`${options.failWith.code}: ${options.failWith.message}`),
              {
                code: options.failWith.code,
              },
            );
          const label = providers.find((entry) => entry.id === target.provider)?.label ?? "";
          setAgents((current) => ({
            ...current,
            // The host takes a chat out of Amble Routing when it is moved by hand (ADR-0096).
            [agentId]: { provider: target.provider, model: target.model ?? "", routed: false },
          }));
          setNotes((current) => ({
            ...current,
            [agentId]: [...(current[agentId] ?? []), `Continued on “${label}”.`],
          }));
          return { provider: target.provider };
        },
        setAgentModel: async (agentId: string, modelId: string | null) => {
          api.modelCalls.push({ agentId, modelId });
          setAgents((current) => ({
            ...current,
            [agentId]: { ...current[agentId], model: modelId ?? "" },
          }));
        },
      }),
      [],
    );
    const selectedChat = snapshot.data.chats.find((entry) => entry.draftId === selected);
    const sources = useMemo<BotPanelSources>(() => {
      const agentId = selectedChat?.agentId ?? "";
      const state = agents[agentId];
      return {
        agent: state
          ? {
              id: agentId,
              provider: state.provider,
              model: state.model,
              status: "idle",
              pendingPermissions: 0,
              labels: (state.routed
                ? { "lyre.routing.enabled": "true", "lyre.routing.entry": "e1" }
                : {}) as Record<string, string>,
            }
          : null,
        providers,
        providersLoading: false,
        continueSupported: options.continueSupported !== false,
        connectionSwitching: true,
        client,
        routing: {
          hostSupported: true,
          optIn: true,
          load: "loaded",
          rows: routingRows(),
          saveError: undefined,
          setEnabled: noop,
          move: noop,
        },
      };
    }, [agents, selectedChat?.agentId, client]);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "created",
          confirm: async () => false,
          prepareChat: noop,
          schedules: noop,
          knowledge: noop,
          selectSpecialist: (dotId: string) => {
            const target = chatToOpen(repository.getSnapshot().data.chats, dotId, null);
            setSelected(target?.draftId ?? null);
          },
          openChat: (target: DotChat) => setSelected(target.draftId),
          deleteChat: async (target: DotChat) => {
            api.deleted.push(target);
          },
        },
        () => repository.getSnapshot().data,
      ),
    );
    const renderConversation = useCallback(
      (controls: BotsConversationControls) => {
        const current = repository
          .getSnapshot()
          .data.chats.find((entry) => entry.draftId === selected);
        const bot = current?.dotId === repository.getSnapshot().data.selectedDotId;
        if (!current || !bot) return undefined;
        return (
          <ChatShell
            key={current.draftId}
            chat={current}
            controls={controls}
            api={api}
            agents={agents}
            notes={notes}
            sources={sources}
            repository={repository}
            preference={preference}
          />
        );
      },
      [selected, agents, notes, sources],
    );
    return (
      <CommandCenterProvider>
        <KeyboardActionDispatcherProvider>
          <KeyboardShiftProvider>
            <ReducedMotionConfig mode={ReduceMotion.Always} />
            <DotsWorkspace
              snapshot={snapshot}
              actions={actions}
              retry={noop}
              copyBackup={noop}
              reloadSaved={noop}
              renderConversation={renderConversation}
              conversationKey={selected}
            />
          </KeyboardShiftProvider>
        </KeyboardActionDispatcherProvider>
      </CommandCenterProvider>
    );
  }
  await act(async () => root.render(<Harness />));
  return {
    api,
    container,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

async function openBot(name: string) {
  // The sidebar always lists the bots; the overview grid is only the first screen.
  const botRow = page.getByRole("button", { name: `Open bot ${name}`, exact: true });
  if (botRow.query()) await botRow.click();
  else await page.getByRole("button", { name: `Open bot: ${name}`, exact: true }).click();
}
const toggle = () => page.getByTestId("bot-panel-toggle");
const selector = () => page.getByTestId("bot-panel-model-selector");

/**
 * Walks the shared model picker: Provider, then Key (only when the provider has more than one),
 * then Model. The picker may open on the current model's list, so a step is clicked only while its
 * rows are not showing.
 */
async function pickModel(path: { provider: string; key?: string; model: string }) {
  await selector().click();
  await expect.element(page.getByTestId(`model-provider-${path.provider}`)).toBeVisible();
  const modelRow = page.getByTestId(`model-row-${path.key ?? path.provider}-${path.model}`);
  if (modelRow.elements().length === 0)
    await page.getByTestId(`model-provider-${path.provider}`).click();
  if (path.key && modelRow.elements().length === 0) {
    await expect.element(page.getByTestId(`model-provider-${path.key}`)).toBeVisible();
    await page.getByTestId(`model-provider-${path.key}`).click();
  }
  await expect.element(modelRow).toBeVisible();
  await modelRow.click();
}

// ---------------------------------------------------------------------------------------------
// One chat per bot

test("selecting a bot opens its current chat; no control starts a second chat", async () => {
  const fixture = await mount(1440, "light");
  try {
    await openBot("Growth: SEO and content");
    await expect.element(page.getByTestId("shell-chat-s1")).toBeVisible();
    // The sidebar stays the main list of bots; no per-bot chat list replaces it.
    await expect.element(page.getByTestId("bot-board")).toBeVisible();
    await expect.element(page.getByTestId("bot-scope-navigation")).not.toBeInTheDocument();
    for (const gone of ["New chat", "Recent chats", "Load more chats"])
      await expect.element(page.getByText(gone, { exact: true })).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "New chat", exact: true }))
      .not.toBeInTheDocument();

    // Another bot opens its own one chat; a bot with no chat shows the landing composer.
    await openBot("Growth: daily videos");
    await expect.element(page.getByTestId("shell-chat-v1")).toBeVisible();
    await page.getByRole("button", { name: "Messages overview", exact: true }).click();
    await page.getByTestId("bot-roster-more-job").click();
    await expect
      .element(page.getByRole("menuitem", { name: /New chat with/ }))
      .not.toBeInTheDocument();
    expect(fixture.api.repository.getSnapshot().data.chats).toHaveLength(5);
  } finally {
    await fixture.cleanup();
  }
});

test("earlier conversations stay reachable from the panel", async () => {
  const fixture = await mount(1440, "light");
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    await page.getByTestId("bot-panel-section-chat-toggle").click();
    await page.getByTestId("bot-panel-earlier-toggle").click();
    for (const earlier of ["s2", "s3", "s4"])
      await expect.element(page.getByTestId(`bot-panel-earlier-${earlier}`)).toBeVisible();
    await expect.element(page.getByTestId("bot-panel-earlier-s1")).not.toBeInTheDocument();

    await page.getByTestId("bot-panel-earlier-s3").click();
    await expect.element(page.getByTestId("shell-chat-s3")).toBeVisible();
    // The chat that was current is now one of the earlier ones; nothing was removed.
    await expect.element(page.getByTestId("bot-panel-earlier-s1")).toBeVisible();
    expect(fixture.api.repository.getSnapshot().data.chats).toHaveLength(5);
  } finally {
    await fixture.cleanup();
  }
});

test("the delete menu reaches earlier chats from the panel", async () => {
  const fixture = await mount(1440, "light");
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    await page.getByTestId("bot-panel-section-chat-toggle").click();
    await page.getByTestId("bot-panel-earlier-toggle").click();
    await page.getByTestId("bot-panel-earlier-options-s2").click();
    await page.getByTestId("bot-panel-earlier-delete-s2").click();
    expect(fixture.api.deleted.map((entry) => entry.draftId)).toEqual(["s2"]);
  } finally {
    await fixture.cleanup();
  }
});

test("Fork is not offered while a chat is a bot's one running chat", async () => {
  function Probe({ readOnly }: { readOnly: boolean }) {
    return <Text testID="allowed">{String(useForkAllowed(readOnly))}</Text>;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Probe readOnly={false} />));
    await expect.element(page.getByTestId("allowed")).toHaveTextContent("true");
    await act(async () =>
      root.render(
        <ForkHiddenProvider value>
          <Probe readOnly={false} />
        </ForkHiddenProvider>,
      ),
    );
    await expect.element(page.getByTestId("allowed")).toHaveTextContent("false");
    await act(async () => root.render(<Probe readOnly />));
    await expect.element(page.getByTestId("allowed")).toHaveTextContent("false");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

// ---------------------------------------------------------------------------------------------
// The panel beside the chat

test("the panel toggle is remembered, keeps the draft and never remounts the chat", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
  const first = await mount(1440, "light", { preference: createBotPanelPreference(storage) });
  try {
    await openBot("Growth: SEO and content");
    await expect.element(page.getByTestId("bot-panel")).not.toBeInTheDocument();
    const draft = page.getByRole("textbox", { name: "Message agent...", exact: true });
    await draft.fill("Keep this unsent draft");
    const mounts = first.api.mounts.shell;
    await toggle().click();
    await expect.element(page.getByTestId("bot-panel")).toBeVisible();
    await toggle().click();
    await expect.element(page.getByTestId("bot-panel")).not.toBeInTheDocument();
    await toggle().click();
    await expect.element(draft).toHaveValue("Keep this unsent draft");
    expect(first.api.mounts.shell).toBe(mounts);
    expect(values.get("amble-chords-bot-panel-v1")).toBe(JSON.stringify({ docked: true }));
  } finally {
    await first.cleanup();
  }
  // A new launch on the same device finds the panel open.
  const second = await mount(1440, "light", { preference: createBotPanelPreference(storage) });
  try {
    await openBot("Growth: SEO and content");
    await expect.element(page.getByTestId("bot-panel")).toBeVisible();
  } finally {
    await second.cleanup();
  }
});

test("on a compact screen the panel is a sheet that does not persist", async () => {
  const fixture = await mount(390, "light");
  try {
    await openBot("Growth: SEO and content");
    await expect.element(page.getByTestId("shell-chat-s1")).toBeVisible();
    await expect.element(page.getByTestId("bot-panel")).not.toBeInTheDocument();
    await toggle().click();
    await expect.element(page.getByTestId("bot-panel")).toBeVisible();
    await expect.element(page.getByTestId("bot-panel-sheet")).toBeVisible();
  } finally {
    await fixture.cleanup();
  }
});

// ---------------------------------------------------------------------------------------------
// Continue on another provider, in the same chat

const claude = { provider: "claude" } as const;
const codexWork = {
  provider: "direct-key-source:cli:codex",
  key: "cli-account-codex-work",
} as const;
const codexTeam = {
  provider: "direct-key-source:cli:codex",
  key: "cli-account-codex-team",
} as const;

test("moving a chat switches at once without asking, and keeps the same chat", async () => {
  const fixture = await mount(1440, "light");
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    const draft = page.getByRole("textbox", { name: "Message agent...", exact: true });
    await draft.fill("Half written reply");

    // The move starts straight from the pick; nothing asks first.
    await pickModel({ ...codexWork, model: "gpt-codex" });
    await expect.element(page.getByText("Continue on Codex?")).not.toBeInTheDocument();
    await expect.poll(() => fixture.api.continueCalls.length).toBe(1);
    expect(fixture.api.continueCalls[0]).toEqual({
      agentId: "agent-s1",
      provider: "cli-account-codex-work",
      model: "gpt-codex",
    });
    await expect.poll(() => fixture.api.provider("agent-s1")).toBe("cli-account-codex-work");
    await expect.element(page.getByTestId("timeline-note")).toHaveTextContent("Continued on");
    // The same chat stays open with its draft; nothing navigated or restarted.
    await expect.element(page.getByTestId("shell-chat-s1")).toBeVisible();
    await expect.element(draft).toHaveValue("Half written reply");
    expect(fixture.api.repository.getSnapshot().data.chats).toHaveLength(5);

    // Another key of the same provider.
    await pickModel({ ...codexTeam, model: "gpt-mini" });
    await expect.poll(() => fixture.api.continueCalls.length).toBe(2);
    expect(fixture.api.continueCalls[1].provider).toBe("cli-account-codex-team");
    await expect.element(page.getByText("Continue on Codex?")).not.toBeInTheDocument();

    // Back to Claude, then to Codex again.
    await pickModel({ ...claude, model: "opus" });
    await expect.element(page.getByText("Continue on Claude Code?")).not.toBeInTheDocument();
    await expect.poll(() => fixture.api.continueCalls.length).toBe(3);

    await pickModel({ ...codexWork, model: "gpt-mini" });
    await expect.poll(() => fixture.api.continueCalls.length).toBe(4);
    await expect.element(page.getByText("Continue on Codex?")).not.toBeInTheDocument();
    expect(fixture.api.continueCalls.every((call) => call.agentId === "agent-s1")).toBe(true);
    await expect.element(page.getByTestId("shell-chat-s1")).toBeVisible();
  } finally {
    await fixture.cleanup();
  }
});

test("a pick on the chat's own key is an ordinary model change", async () => {
  const fixture = await mount(1440, "light");
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    await pickModel({ ...claude, model: "sonnet" });
    await expect.poll(() => fixture.api.modelCalls.length).toBe(1);
    expect(fixture.api.modelCalls[0]).toEqual({ agentId: "agent-s1", modelId: "sonnet" });
    expect(fixture.api.continueCalls).toHaveLength(0);
    await expect.element(page.getByText("Continue on Claude Code?")).not.toBeInTheDocument();
  } finally {
    await fixture.cleanup();
  }
});

test("a provider with one key skips the key step; one with several shows it", async () => {
  const fixture = await mount(1440, "light");
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    await selector().click();
    await page.getByTestId("model-provider-direct-key-deepseek-1").click();
    await expect
      .element(page.getByTestId("model-row-direct-key-deepseek-1-deepseek-chat"))
      .toBeVisible();
    await page.getByTestId("model-provider-direct-key-source:cli:codex").click();
    await expect.element(page.getByTestId("model-provider-cli-account-codex-work")).toBeVisible();
    await expect.element(page.getByTestId("model-provider-cli-account-codex-team")).toBeVisible();
    expect(fixture.api.continueCalls).toHaveLength(0);
  } finally {
    await fixture.cleanup();
  }
});

test("a host without provider continuation disables the move and says to update", async () => {
  const fixture = await mount(1440, "light", { continueSupported: false });
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    await expect.element(page.getByTestId("bot-panel-switch-unsupported")).toBeVisible();
    await selector().click();
    await page.getByTestId("model-provider-direct-key-source:cli:codex").click();
    await page.getByTestId("model-provider-cli-account-codex-work").click();
    // Another connection explains that this host needs an update instead of listing its models.
    await expect.element(page.getByText("Needs a computer update")).toBeVisible();
    await expect
      .element(page.getByTestId("model-row-cli-account-codex-work-gpt-codex"))
      .not.toBeInTheDocument();
    // The chat's own provider still changes models in place.
    await page.getByTestId("model-provider-claude").click();
    await page.getByTestId("model-row-claude-sonnet").click();
    await expect.poll(() => fixture.api.modelCalls.length).toBe(1);
    expect(fixture.api.continueCalls).toHaveLength(0);
  } finally {
    await fixture.cleanup();
  }
});

test("a refused move leaves the chat on its provider and explains why", async () => {
  const fixture = await mount(1440, "light", {
    failWith: {
      code: "AGENT_PROVIDER_CONTINUATION_BUSY",
      message: "Wait for the current reply before switching.",
    },
  });
  try {
    await openBot("Growth: SEO and content");
    await toggle().click();
    await pickModel({ ...codexWork, model: "gpt-codex" });
    await page.getByRole("button", { name: "Switch to Codex", exact: true }).click();
    await expect
      .element(page.getByTestId("bot-panel-switch-error"))
      .toHaveTextContent("Wait for the current reply to finish");
    expect(fixture.api.provider("agent-s1")).toBe("claude");
    await expect.element(page.getByTestId("shell-chat-s1")).toBeVisible();
  } finally {
    await fixture.cleanup();
  }
});

// ---------------------------------------------------------------------------------------------
// Captures for the owner

async function shot(name: string, width: number, mode: string) {
  // Park the pointer on neutral chrome; an open sheet covers it, and then there is no hover to park.
  await page
    .getByTestId("bot-current-title")
    .hover({ timeout: 1000 })
    .catch(() => undefined);
  await page.screenshot({ path: `${OUT}/one-chat-${name}-${width}-${mode}.png` });
}

test.each([
  [1440, "light"],
  [1440, "dark"],
  [390, "light"],
  [390, "dark"],
] as const)("captures the integrated Bots screen at %s %s", async (width, mode) => {
  const fixture = await mount(width, mode, { routed: true });
  const compact = width < 900;
  try {
    if (compact) {
      await openBot("Growth: SEO and content");
      await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
      await shot("c-sidebar-chat-only", width, mode);
      await page.getByRole("button", { name: "Close Bots navigation", exact: true }).click();
    } else {
      await openBot("Growth: SEO and content");
      await shot("c-sidebar-chat-only", width, mode);
    }
    await toggle().click();
    await expect.element(page.getByTestId("bot-panel")).toBeVisible();
    await shot("a-panel-open", width, mode);

    await page.getByTestId("bot-panel-section-chat-toggle").click();
    await page.getByTestId("bot-panel-earlier-toggle").click();
    (page.getByTestId("bot-panel-earlier-s4").element() as HTMLElement).scrollIntoView({
      block: "end",
    });
    await shot("c-earlier-conversations", width, mode);

    await selector().click();
    await shot("d1-selector-providers", width, mode);
    await page.getByTestId("model-provider-direct-key-source:cli:codex").click();
    await shot("d2-selector-keys", width, mode);
    await page.getByTestId("model-provider-cli-account-codex-work").click();
    await shot("d3-selector-models", width, mode);
    await page.getByTestId("model-row-cli-account-codex-work-gpt-codex").click();
    await expect.poll(() => fixture.api.provider("agent-s1")).toBe("cli-account-codex-work");
    await expect.element(page.getByTestId("timeline-note")).toBeVisible();
    await shot("f-switched", width, mode);

    if (compact)
      await page.getByRole("button", { name: "Close Bots navigation", exact: true }).click();
    else await toggle().click();
    await shot("b-panel-closed", width, mode);
  } finally {
    await fixture.cleanup();
  }
});

vi.mock("lucide-react-native", async () => await import("lucide-react"));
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
    "LinearGradient",
    "RadialGradient",
    "Stop",
  ].map((name) => {
    const tag = name === "Svg" ? "svg" : name.charAt(0).toLowerCase() + name.slice(1);
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  const XmlSvg = ({ xml, width, height }: { xml: string; width?: number; height?: number }) =>
    react.createElement("img", {
      src: `data:image/svg+xml,${encodeURIComponent(xml)}`,
      width,
      height,
      alt: "",
    });
  return { ...components, SvgXml: XmlSvg, SvgCss: XmlSvg, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record && "md" in record) return window.innerWidth < 720 ? record.xs : record.md;
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, responsive(entry)]),
    );
  };
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              responsive(typeof styles === "function" ? styles(current())[key] : styles[key]),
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
// Native Gorhom sheets need the separate device harness; the web dialog presentation stands in.
vi.mock("@/components/adaptive-modal-sheet-layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  presentsAsCompactSheet: () => false,
}));
