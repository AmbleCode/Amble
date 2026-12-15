import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { AgentMemoryChange, AgentMemoryState } from "@getpaseo/protocol/agent-memory";
import { AgentMemorySettingsSection } from "./settings-section";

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
  const t = (key: string) =>
    key
      .split(".")
      .slice(1)
      .reduce<unknown>(
        (value, part) => (value as Record<string, unknown>)[part],
        agentMemoryResources.en,
      );
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/runtime/host-features", () => ({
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

async function show() {
  fixture.client.getAgentMemory.mockResolvedValue({ state, error: null });
  fixture.client.applyAgentMemoryChange.mockImplementation(async (change: AgentMemoryChange) => {
    fixture.changes.push(change);
    return { state, error: null };
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<AgentMemorySettingsSection serverId="host" />));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  fixture.changes.length = 0;
  fixture.permissions = ["daemon.manage"];
});

test("shows the owner what is stored, their own and each Bot's", async () => {
  await show();
  for (const text of [
    "Node 24 is installed.",
    "Prefers short answers.",
    "Scout · Agent notes",
    "Scout watches releases.",
    "Review chats",
    "Search past chats",
  ])
    expect(container.textContent).toContain(text);
});

test("turns the review and past-chat search off", async () => {
  await show();
  for (const label of ["Review chats", "Search past chats"]) {
    const control = container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
    await act(async () => control.click());
  }
  expect(fixture.changes).toEqual([
    { kind: "settings", settings: { reviewEnabled: false } },
    { kind: "settings", settings: { sessionSearchEnabled: false } },
  ]);
});

test("shows nothing to someone who is not the owner", async () => {
  fixture.permissions = ["workspace.read"];
  await show();
  expect(container.textContent).toBe("");
});
