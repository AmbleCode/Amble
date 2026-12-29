import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { AgentMemoryState } from "@getpaseo/protocol/agent-memory";
import type { DotsData } from "../model";
import { BotsMemoriesPage } from "./memories-page";

const fixture = vi.hoisted(() => ({
  client: { getAgentMemory: vi.fn(), applyAgentMemoryChange: vi.fn() },
  hosts: [{ serverId: "host", label: "Studio" }],
}));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const resolve = (styles: unknown) =>
    typeof styles === "function" ? (styles as (theme: unknown) => object)(lightTheme) : styles;
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: { absoluteFillObject: {}, create: resolve },
    withUnistyles:
      (Component: React.ElementType, mapper?: (theme: unknown, runtime: unknown) => object) =>
      (props: object) =>
        createElement(Component, { ...(mapper ? mapper(lightTheme, {}) : {}), ...props }),
  };
});
vi.mock("react-i18next", async () => {
  const { agentMemoryResources } = await import("@/i18n/resources/agent-memory");
  const copy = agentMemoryResources.en as unknown as Record<string, string>;
  const t = (key: string, values?: Record<string, unknown>) =>
    key.startsWith("agentMemory.")
      ? copy[key.slice("agentMemory.".length)]
      : ((values?.defaultValue as string | undefined) ?? key);
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHosts: () => fixture.hosts,
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  getSessionAgentBase: () => null,
  selectAgentTimelineState: () => null,
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({ sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } } }),
}));

const off: AgentMemoryState = {
  settings: {
    memoryEnabled: false,
    userProfileEnabled: false,
    writeApproval: false,
    reviewEnabled: false,
    sessionSearchEnabled: false,
  },
  stores: [],
  pending: [],
  bots: [],
};

const noBots = { dots: [], chats: [] } as unknown as DotsData;
const noop = () => undefined;

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

test("offers the regular-chat memory switches, off, when there are no Bots", async () => {
  fixture.client.getAgentMemory.mockResolvedValue({ state: off, error: null });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<BotsMemoriesPage data={noBots} active restoreBot={noop} openMemories={noop} />),
  );

  await vi.waitFor(() => {
    expect(container!.textContent).toContain("Memory for regular chats");
    const switches = [...container!.querySelectorAll('[role="switch"]')];
    expect(switches.length).toBe(5);
    expect(switches.every((node) => node.getAttribute("aria-checked") !== "true")).toBe(true);
  });
  expect(container.textContent).not.toContain("Memories & research by bot");
});
