import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { AgentMemoryChange, AgentMemoryState } from "@getpaseo/protocol/agent-memory";
import { AgentMemoryControls } from "./memory-controls";

const fixture = vi.hoisted(() => ({
  changes: [] as unknown[],
  permissions: ["daemon.manage"] as string[],
  client: {
    getAgentMemory: vi.fn(),
    applyAgentMemoryChange: vi.fn(),
  },
}));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const resolve = (styles: unknown) =>
    typeof styles === "function" ? (styles as (theme: unknown) => object)(lightTheme) : styles;
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: { absoluteFillObject: {}, create: resolve },
    // The theme mapper supplies the colours a component such as Switch needs.
    withUnistyles:
      (Component: React.ElementType, mapper?: (theme: unknown, runtime: unknown) => object) =>
      (props: object) =>
        createElement(Component, { ...(mapper ? mapper(lightTheme, {}) : {}), ...props }),
  };
});
vi.mock("react-i18next", async () => {
  const { agentMemoryResources } = await import("@/i18n/resources/agent-memory");
  const t = (key: string, values?: Record<string, unknown>) => {
    const template = key.startsWith("agentMemory.")
      ? (key
          .split(".")
          .slice(1)
          .reduce<unknown>(
            (value, part) => (value as Record<string, unknown>)[part],
            agentMemoryResources.en,
          ) as string)
      : typeof values?.defaultValue === "string"
        ? values.defaultValue
        : key;
    return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
      String(values?.[name] ?? name),
    );
  };
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeatureAvailabilityMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((serverId) => [serverId, true])),
  useHostFeature: () => true,
  useHostFeatureMap: () => new Map(),
}));
vi.mock("@/stores/session-store", () => ({
  getSessionAgentBase: () => null,
  selectAgentTimelineState: () => null,
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({ sessions: { host: { serverInfo: { permissions: fixture.permissions } } } }),
}));

const store = (target: "memory" | "user", entries: string[]) => ({
  target,
  entries,
  usedChars: entries.join("").length,
  limitChars: 2200,
});
const state: AgentMemoryState = {
  settings: {
    memoryEnabled: true,
    userProfileEnabled: true,
    writeApproval: false,
    reviewEnabled: true,
    sessionSearchEnabled: true,
  },
  stores: [store("memory", ["Node 24 is installed."]), store("user", ["Prefers short answers."])],
  pending: [],
  bots: [
    {
      id: "scout",
      name: "Scout",
      stores: [store("memory", ["Scout watches releases."]), store("user", [])],
      pending: [],
    },
  ],
};

let root: Root | undefined;
let container: HTMLDivElement;

async function show(computerName: string | null = null) {
  fixture.client.getAgentMemory.mockResolvedValue({ state, error: null });
  fixture.client.applyAgentMemoryChange.mockImplementation(async (change: AgentMemoryChange) => {
    fixture.changes.push(change);
    return { state, error: null };
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<AgentMemoryControls serverId="host" computerName={computerName} />),
  );
}

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  fixture.changes.length = 0;
  fixture.permissions = ["daemon.manage"];
});

test("shows each Bot's memory and the switches, not the agents' own entries", async () => {
  await show();
  for (const text of [
    "Scout · Agent notes",
    "Scout watches releases.",
    "About you",
    "Ask before saving",
    "Review chats",
    "Search past chats",
  ])
    expect(container.textContent).toContain(text);
  expect(container.textContent).not.toContain("Node 24 is installed.");
  expect(container.textContent).not.toContain("Prefers short answers.");
});

test("turns memory, profile, approval, review and search on or off", async () => {
  await show();
  const toggles: [string, unknown][] = [
    ["Agent notes", { memoryEnabled: false }],
    ["About you", { userProfileEnabled: false }],
    ["Ask before saving", { writeApproval: true }],
    ["Review chats", { reviewEnabled: false }],
    ["Search past chats", { sessionSearchEnabled: false }],
  ];
  for (const [label] of toggles) {
    const control = container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
    await act(async () => control.click());
  }
  expect(fixture.changes).toEqual(toggles.map(([, settings]) => ({ kind: "settings", settings })));
});

test("approves a Bot's waiting memory change", async () => {
  fixture.client.getAgentMemory.mockResolvedValue({
    state: {
      ...state,
      bots: [
        {
          ...state.bots[0]!,
          pending: [
            {
              id: "p1",
              target: "memory",
              operations: [{ action: "add", content: "Scout checks weekly." }],
            } as never,
          ],
        },
      ],
    },
    error: null,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  fixture.client.applyAgentMemoryChange.mockImplementation(async (change: AgentMemoryChange) => {
    fixture.changes.push(change);
    return { state, error: null };
  });
  await act(async () => root!.render(<AgentMemoryControls serverId="host" />));
  const approve = [...container.querySelectorAll<HTMLElement>("button,[role=button]")].find(
    (node) => node.textContent === "Approve",
  )!;
  await act(async () => approve.click());
  expect(fixture.changes).toEqual([
    { kind: "decide", botId: "scout", pendingId: "p1", approve: true },
  ]);
});

test("shows the computer name above the switches when multiple computers are present", async () => {
  await show("Studio Mac");
  expect(container.textContent).toContain("Memory for regular chats · On Studio Mac");
});

test("shows nothing to someone who is not the owner", async () => {
  fixture.permissions = ["workspace.read"];
  await show();
  expect(container.textContent).toBe("");
});

test("turns one Bot's memory off and undoes a change to its notes", async () => {
  const controlled: AgentMemoryState = {
    ...state,
    bots: [
      {
        ...state.bots[0]!,
        memoryEnabled: true,
        reviewEnabled: true,
        history: [
          {
            id: "h1",
            target: "memory",
            at: 0,
            actor: "review",
            added: ["Scout watches releases."],
            removed: ["Scout watches commits."],
            undone: false,
            canUndo: true,
          },
        ],
      },
    ],
  };
  fixture.client.getAgentMemory.mockResolvedValue({ state: controlled, error: null });
  fixture.client.applyAgentMemoryChange.mockImplementation(async (change: AgentMemoryChange) => {
    fixture.changes.push(change);
    return { state: controlled, error: null };
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<AgentMemoryControls serverId="host" />));
  expect(container.textContent).toContain("Removed: Scout watches commits.");
  for (const label of ["Scout · Look back", "Scout · Memory"])
    await act(async () => container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
  await act(async () =>
    container.querySelector<HTMLElement>('[data-testid="agent-memory-undo-h1"]')!.click(),
  );
  expect(fixture.changes).toEqual([
    { kind: "bot_settings", botId: "scout", reviewEnabled: false },
    { kind: "bot_settings", botId: "scout", memoryEnabled: false },
    { kind: "undo", botId: "scout", historyId: "h1" },
  ]);
});
