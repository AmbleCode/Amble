// The reply's React menu and chips, and the computer-control line with Stop, in a real browser.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ComputerControlLine } from "@/features/safety/computer-use/control-line";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import { ChatReactionsProvider } from "./provider";
import { ReplyReactions, SentMessageReactions } from "./views";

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

const fixture = vi.hoisted(() => {
  const state = {
    status: "running",
    features: {} as Record<string, unknown>,
  };
  const client = {
    on: vi.fn(() => () => undefined),
    getMessageReactions: vi.fn(),
    setMessageReaction: vi.fn(),
    getComputerControl: vi.fn(),
    stopComputerControl: vi.fn(),
  };
  return { state, client };
});
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          agents: new Map([["a1", { id: "a1", status: fixture.state.status }]]),
          agentDetails: new Map(),
          serverInfo: { hostname: "Studio PC", features: fixture.state.features },
        },
      },
    }),
}));

let root: Root;
let container: HTMLDivElement;

async function show(children: React.ReactNode) {
  const queries = new QueryClient();
  await act(async () =>
    root.render(<QueryClientProvider client={queries}>{children}</QueryClientProvider>),
  );
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  fixture.state.status = "running";
  fixture.state.features = {
    messageReactions: true,
    computerControlStop: true,
    computerUse: { enabled: true },
  };
  for (const mock of Object.values(fixture.client)) mock.mockClear();
  container = document.createElement("div");
  container.style.cssText = `padding:240px 16px 16px;background:${darkTheme.colors.surface0}`;
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const chat = (readOnly = false) => (
  <ChatReactionsProvider serverId="host" agentId="a1" readOnly={readOnly}>
    <SentMessageReactions messageId="ask" />
    <ReplyReactions messageId="reply" />
  </ChatReactionsProvider>
);

test.each([390, 1100])("a reaction is picked and taken back at %ipx", async (width) => {
  await page.viewport(width, 700);
  const at = "2026-11-28T00:00:00.000Z";
  const agents = { messageId: "ask", emoji: "❤️", by: "agent", at };
  fixture.client.getMessageReactions.mockResolvedValue({ reactions: [agents], error: null });
  fixture.client.setMessageReaction.mockImplementation(
    async (_agent: string, messageId: string, emoji: string | null) => ({
      reactions: emoji ? [agents, { messageId, emoji, by: "person", at }] : [agents],
      error: null,
    }),
  );
  await show(chat());
  await expect.element(page.getByLabelText("The agent’s reaction: ❤️")).toBeVisible();
  await page.getByTestId("reply-react-trigger").click();
  await page.getByTestId("reply-react-thumbsUp").click();
  expect(fixture.client.setMessageReaction).toHaveBeenCalledWith("a1", "reply", "👍");
  await page.getByLabelText("Your reaction: 👍").click();
  expect(fixture.client.setMessageReaction).toHaveBeenLastCalledWith("a1", "reply", null);
  await expect.element(page.getByLabelText("Your reaction: 👍")).not.toBeInTheDocument();
});

test("a reaction the host did not save is put back", async () => {
  fixture.client.getMessageReactions.mockResolvedValue({ reactions: [], error: null });
  fixture.client.setMessageReaction.mockResolvedValue({
    reactions: [],
    error: "MESSAGE_REACTION_UNAVAILABLE",
  });
  await show(chat());
  await page.getByTestId("reply-react-trigger").click();
  await page.getByTestId("reply-react-heart").click();
  await expect.element(page.getByTestId("reaction-chip")).not.toBeInTheDocument();
});

test("a read-only chat and an older host offer no reaction", async () => {
  fixture.client.getMessageReactions.mockResolvedValue({ reactions: [], error: null });
  await show(chat(true));
  expect(container.querySelector('[data-testid="reply-react-trigger"]')).toBeNull();
  fixture.state.features = {};
  fixture.client.getMessageReactions.mockClear();
  await show(chat());
  expect(container.querySelector('[data-testid="reply-react-trigger"]')).toBeNull();
  expect(fixture.client.getMessageReactions).not.toHaveBeenCalled();
});

test.each([390, 1100])("Stop takes the control line away at %ipx", async (width) => {
  await page.viewport(width, 700);
  fixture.client.getComputerControl.mockResolvedValue({ app: "TextEdit", error: null });
  fixture.client.stopComputerControl.mockImplementation(async () => {
    fixture.client.getComputerControl.mockResolvedValue({ app: null, error: null });
    return { stopped: true, error: null };
  });
  await show(<ComputerControlLine serverId="host" agentId="a1" />);
  await expect
    .element(page.getByText("This agent is controlling TextEdit on Studio PC"))
    .toBeVisible();
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await page.getByTestId("computer-control-stop").click();
  await expect.element(page.getByTestId("computer-control-line")).not.toBeInTheDocument();
  expect(fixture.client.stopComputerControl).toHaveBeenCalledWith("a1");
});

test("a Stop that did not arrive brings the line back saying so", async () => {
  fixture.client.getComputerControl.mockResolvedValue({ app: "TextEdit", error: null });
  fixture.client.stopComputerControl.mockRejectedValue(new Error("offline"));
  await show(<ComputerControlLine serverId="host" agentId="a1" />);
  await page.getByTestId("computer-control-stop").click();
  await expect.element(page.getByText("Couldn’t stop it. Try again.")).toBeVisible();
});

test("nothing is asked between turns or while computer use is off", async () => {
  fixture.state.status = "idle";
  await show(<ComputerControlLine serverId="host" agentId="a1" />);
  fixture.state.status = "running";
  fixture.state.features = { computerControlStop: true, computerUse: { enabled: false } };
  await show(<ComputerControlLine serverId="host" agentId="a1" />);
  expect(fixture.client.getComputerControl).not.toHaveBeenCalled();
});
