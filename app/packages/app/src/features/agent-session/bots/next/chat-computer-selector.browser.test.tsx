// The computer switcher in the new Bots chat: the conversation header replaces its plain computer
// name with the selector, and a new chat keeps the same selector at the top, never at the bottom.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { ActionRegistryProvider, createActionRegistry, createActionScopeStore } from "@/actions";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { BotsChat } from "./chat";

const hosts = vi.hoisted(() => ({
  value: [] as { serverId: string; label: string }[],
}));

vi.mock("@/runtime/host-runtime", async () => {
  const stub = await import("../../../../../test-stubs/host-runtime");
  return {
    ...stub,
    isHostRuntimeConnected: () => true,
    useHosts: () => hosts.value,
    useHostRuntimeConnectionStatuses: () =>
      new Map([
        ["host", "online"],
        ["studio", "online"],
      ]),
  };
});
vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? "")),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
vi.mock("@/contexts/voice-context", () => ({
  useVoiceOptional: () => null,
  useVoiceTelemetryOptional: () => null,
}));
vi.mock("@/contexts/toast-api-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/toast-api-context")>()),
  useOptionalToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/contexts/toast-context", () => ({
  useOptionalToast: () => ({ show: vi.fn(), error: vi.fn() }),
  useToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));
vi.mock("../start-composer", () => ({
  BotsStartComposer: () =>
    React.createElement("div", { "data-testid": "start-composer" }, "Start composer"),
}));
vi.mock("../conversation-panel", () => ({
  BotsConversationPanel: (props: { computerSelector?: React.ReactNode }) =>
    React.createElement(
      "div",
      { "data-testid": "conversation-panel" },
      React.createElement(
        "div",
        { "data-testid": "panel-computer-selector" },
        props.computerSelector,
      ),
      React.createElement("div", { "data-testid": "conversation-body" }, "Chat body"),
    ),
}));

const writer: Dot = { id: "writer", name: "Writer", instructions: "", spaceId: null };

function device(patch: Partial<DotsData> = {}): DotsData {
  return {
    ...emptyDotsData(),
    dots: [writer],
    ...patch,
  };
}

async function mount(input: { data?: DotsData; dot?: Dot } = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 900);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scopes = createActionScopeStore();
  const actions = createActionRegistry({ scopes });
  await act(async () =>
    root.render(
      <ActionRegistryProvider actions={actions} scopes={scopes}>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <SharedScreenTheme>
            <BotsChat
              data={input.data ?? device()}
              dot={input.dot ?? writer}
              hostId={null}
              size="wide"
              showBotPanel={vi.fn()}
              openBot={vi.fn()}
              openBotChat={vi.fn()}
            />
          </SharedScreenTheme>
        </QueryClientProvider>
      </ActionRegistryProvider>,
    ),
  );
  return {
    container,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  hosts.value = [];
  vi.unstubAllGlobals();
});

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("the computer switcher in a Bot's chat", () => {
  it("puts the selector in the conversation header with no second one at the bottom", async () => {
    hosts.value = [
      { serverId: "host", label: "Main PC" },
      { serverId: "studio", label: "Studio PC" },
    ];
    const mounted = await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
    });
    cleanup = mounted.cleanup;
    await expect.element(page.getByTestId("conversation-panel")).toBeVisible();
    const selectors = mounted.container.querySelectorAll<HTMLElement>(
      '[data-testid="bot-chat-computer"]',
    );
    expect(selectors).toHaveLength(1);
    const selector = selectors[0]!;
    expect(testId("panel-computer-selector")?.contains(selector)).toBe(true);
    expect(selector.textContent).toBe("Main PC");
    expect(selector.getAttribute("aria-label")).toBe("Computer: Main PC");
    // It sits at the top of the conversation, not below the body at the bottom.
    const panel = testId("conversation-panel")!;
    expect(selector.getBoundingClientRect().top - panel.getBoundingClientRect().top).toBeLessThan(
      80,
    );
  });

  it("keeps the selector at the top before a chat has started", async () => {
    hosts.value = [
      { serverId: "host", label: "Main PC" },
      { serverId: "studio", label: "Studio PC" },
    ];
    const mounted = await mount({
      dot: { ...writer, computerBinding: { serverId: "host", workspaceId: null, source: null } },
    });
    cleanup = mounted.cleanup;
    await expect.element(page.getByTestId("start-composer")).toBeVisible();
    const selectors = mounted.container.querySelectorAll<HTMLElement>(
      '[data-testid="bot-chat-computer"]',
    );
    expect(selectors).toHaveLength(1);
    const selector = selectors[0]!;
    expect(selector.textContent).toBe("Main PC");
    const selectorRect = selector.getBoundingClientRect();
    const header = testId("bots-next-chat-header")!;
    const composer = testId("start-composer")!;
    // Under the chat header and above the start composer, never below it.
    expect(selectorRect.top).toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom);
    expect(selectorRect.top - header.getBoundingClientRect().bottom).toBeLessThan(80);
    expect(selectorRect.bottom).toBeLessThan(composer.getBoundingClientRect().top);
  });
});
