import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useNotificationPreferences } from "@/features/navigation/notifications/preferences";
import { useSessionStore } from "@/stores/session-store";
import type { DotChat } from "../model";
import { useBotStatusPort, useKeepMutedBotsQuiet } from "./use-bot-status-port";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));

afterEach(() => {
  cleanup();
  useSessionStore.setState({ sessions: {} });
  useNotificationPreferences.setState({ agentMutes: {}, mutedBots: {} });
});

const chat = (agentId: string, createdAt = 1): DotChat =>
  ({
    draftId: agentId,
    dotId: "bot",
    title: "",
    createdAt,
    serverId: "host",
    workspaceId: "w",
    agentId,
  }) as DotChat;

const dot = { id: "bot" };
const openActivity = () => undefined;

function computer(features: Record<string, boolean>) {
  useSessionStore.setState({
    sessions: { host: { serverInfo: { features }, agents: new Map() } } as never,
  });
}

test("Nothing mutes this Bot's chats, new ones too, and Everything resumes them", () => {
  computer({ agentNotificationPreferences: true });
  const first = [chat("one")];
  const port = renderHook(
    ({ chats }) => {
      useKeepMutedBotsQuiet(chats);
      return useBotStatusPort({ dot, chats, serverId: "host", openActivity });
    },
    { initialProps: { chats: first } },
  );
  act(() => {
    port.result.current.notifications?.setLevel("none");
  });
  expect(port.result.current.notifications?.level).toBe("none");
  const later = [...first, chat("two", Date.now() + 1000)];
  port.rerender({ chats: later });
  expect(useNotificationPreferences.getState().agentMutes.host).toEqual({ one: null, two: null });
  // One chat turned back on by hand stays on when the Bot's chats change again.
  act(() => {
    useNotificationPreferences.getState().resumeAgent("host", "one");
  });
  port.rerender({ chats: [...later] });
  expect(useNotificationPreferences.getState().agentMutes.host).toEqual({ two: null });
  act(() => {
    port.result.current.notifications?.setLevel("all");
  });
  expect(port.result.current.notifications?.level).toBe("all");
  expect(useNotificationPreferences.getState().agentMutes.host).toEqual({});
});

test("a computer that cannot mute a chat gets no Notifications row", () => {
  computer({});
  const chats = [chat("one")];
  const port = renderHook(() => useBotStatusPort({ dot, chats, serverId: "host", openActivity }));
  expect(port.result.current.notifications).toBeUndefined();
});
