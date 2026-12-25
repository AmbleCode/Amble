import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IncomingBotCalls } from "./incoming-host";
import { BOT_CALL_REQUEST_LABEL, type IncomingCallSetting } from "./incoming";
import { useIncomingCallPrefsStore } from "./incoming-store";

/**
 * The rule: a Bot's call request never opens the microphone by itself. Audio connects only through
 * `startVoice`, and `startVoice` runs only when the person presses Answer.
 */
const f = vi.hoisted(() => ({
  startVoice: vi.fn(async () => {}),
  updateAgent: vi.fn(async () => {}),
  labels: {} as Record<string, string>,
  closeModal: () => {},
}));

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
  Modal: ({ children, onRequestClose }: { children: unknown; onRequestClose: () => void }) => {
    f.closeModal = onRequestClose;
    return <div>{children as React.ReactNode}</div>;
  },
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("expo-router", () => ({ router: { push: () => {} } }));
vi.mock("expo-haptics", () => ({
  notificationAsync: async () => {},
  NotificationFeedbackType: { Warning: "warning" },
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/button", () => ({
  Button: (props: {
    children: React.ReactNode;
    onPress: () => void;
    testID: string;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      data-testid={props.testID}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      {props.children}
    </button>
  ),
}));
vi.mock("@/constants/platform", () => ({ isNative: false }));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => ({ error: () => {} }) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/contexts/voice-context", () => {
  const voice = { phase: "disabled", startVoice: f.startVoice };
  return { useVoiceOptional: () => voice };
});
vi.mock("@/features/account-billing/age-assurance", () => ({ useAgeAssuranceAccess: () => true }));
vi.mock("@/features/voice/reply-speech", () => ({
  liveCallVoiceFor: () => ({ voice: undefined }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({
      connectionStatus: "online",
      client: {
        getLastServerInfoMessage: () => ({ permissions: ["workspace.write"] }),
        updateAgent: f.updateAgent,
      },
    }),
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({
      sessions: {
        "host-a": {
          serverInfo: null,
          agents: new Map([["agent-scout", { id: "agent-scout", labels: f.labels }]]),
        },
      },
    }),
  },
}));
vi.mock("@/utils/server-info-capabilities", () => ({
  resolveVoiceUnavailableMessage: () => null,
}));
vi.mock("../device-store", () => {
  const snapshot = {
    ready: true,
    data: {
      dots: [{ id: "scout", name: "Scout" }],
      chats: [{ dotId: "scout", serverId: "host-a", agentId: "agent-scout" }],
    },
  };
  return {
    dotsRepository: {
      subscribe: () => () => {},
      getSnapshot: () => snapshot,
      load: async () => {},
    },
  };
});

const requestId = "0b3c5e1a-1111-4222-8333-944455556666";
let dom: JSDOM;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: "http://localhost" });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(dom.window.document.getElementById("root")!);
  f.startVoice.mockClear();
  f.updateAgent.mockClear();
  f.labels = { [BOT_CALL_REQUEST_LABEL]: `1:${requestId}:${Date.now() + 45_000}` };
});

afterEach(async () => {
  await act(async () => root.unmount());
  useIncomingCallPrefsStore.setState({ settings: {} });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(setting: string) {
  useIncomingCallPrefsStore.setState({
    settings: { scout: setting as IncomingCallSetting },
  });
  await act(async () => root.render(<IncomingBotCalls />));
}
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const button = (id: string) =>
  dom.window.document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
const press = (id: string) =>
  act(async () => {
    button(id)!.click();
  });

test.each(["ring", "answer-3", "answer-5", "answer-10", "answer"])(
  "a saved %s setting never connects audio without a press on Answer",
  async (setting) => {
    await mount(setting);
    await wait(60_000);
    expect(f.startVoice).not.toHaveBeenCalled();
  },
);

test("audio connects once, only when the person presses Answer", async () => {
  await mount("ring");
  await wait(20_000);
  expect(button("incoming-bot-call-answer")).not.toBeNull();
  expect(f.startVoice).not.toHaveBeenCalled();
  await press("incoming-bot-call-answer");
  expect(f.startVoice.mock.calls).toEqual([["host-a", "agent-scout"]]);
  await wait(30_000);
  expect(f.startVoice).toHaveBeenCalledTimes(1);
});

test("a tap on Answer in the first second connects nothing; after it, Answer works", async () => {
  await mount("ring");
  await press("incoming-bot-call-answer");
  expect(f.startVoice).not.toHaveBeenCalled();
  expect(button("incoming-bot-call-answer")!.disabled).toBe(true);
  expect(dom.window.document.body.textContent).toContain("You can answer in a moment.");
  await wait(900);
  await press("incoming-bot-call-answer");
  expect(f.startVoice).not.toHaveBeenCalled();
  expect(button("incoming-bot-call-answer")).not.toBeNull();
  await wait(100);
  expect(button("incoming-bot-call-answer")!.disabled).toBe(false);
  expect(dom.window.document.body.textContent).toContain("Answer to talk by voice.");
  await press("incoming-bot-call-answer");
  expect(f.startVoice).toHaveBeenCalledTimes(1);
});

test("Decline works at once, and each new request waits again before Answer works", async () => {
  await mount("ring");
  expect(button("incoming-bot-call-decline")!.disabled).toBe(false);
  await wait(5_000);
  // A newer request replaces the one on screen while Answer is already active.
  f.labels = {
    [BOT_CALL_REQUEST_LABEL]: `1:33333333-1111-4222-8333-944455556666:${Date.now() + 45_000}`,
  };
  await wait(1_000);
  expect(button("incoming-bot-call-answer")!.disabled).toBe(true);
  await press("incoming-bot-call-decline");
  expect(button("incoming-bot-call-answer")).toBeNull();
  f.labels = {
    [BOT_CALL_REQUEST_LABEL]: `1:44444444-1111-4222-8333-944455556666:${Date.now() + 45_000}`,
  };
  await wait(1_000);
  expect(button("incoming-bot-call-answer")!.disabled).toBe(true);
  await press("incoming-bot-call-answer");
  expect(f.startVoice).not.toHaveBeenCalled();
});

test("declining, closing the ring screen and letting it expire connect nothing", async () => {
  await mount("ring");
  await press("incoming-bot-call-decline");
  await wait(60_000);
  expect(button("incoming-bot-call-answer")).toBeNull();

  const next = (id: string) => {
    f.labels = { [BOT_CALL_REQUEST_LABEL]: `1:${id}:${Date.now() + 45_000}` };
  };
  next("11111111-1111-4222-8333-944455556666");
  await wait(1_000);
  await act(async () => f.closeModal());
  await wait(60_000);

  next("22222222-1111-4222-8333-944455556666");
  await wait(1_000);
  expect(button("incoming-bot-call-answer")).not.toBeNull();
  await wait(60_000);
  expect(button("incoming-bot-call-answer")).toBeNull();
  expect(f.startVoice).not.toHaveBeenCalled();
});

test("the Watch is told when the phone rings, and the Watch answering ends the phone ring without audio", async () => {
  const { onBotCallRing, onBotCallPhoneEnded, announceBotCallWatchHandled } =
    await import("@/features/mobile-viewer/watch-companion/bot-call-ring");
  const rings: unknown[] = [];
  const ended: string[] = [];
  const stopRing = onBotCallRing((ring) => rings.push(ring));
  const stopEnded = onBotCallPhoneEnded((id) => ended.push(id));
  try {
    await mount("ring");
    expect(rings).toEqual([
      {
        requestId,
        serverId: "host-a",
        agentId: "agent-scout",
        expiresAt: Date.now() + 45_000,
      },
    ]);
    expect(button("incoming-bot-call")).toBeNull();
    await act(async () => announceBotCallWatchHandled(requestId));
    // The request is marked handled for the person's other devices, and nothing starts a call.
    expect(f.updateAgent).toHaveBeenCalledWith("agent-scout", {
      labels: { [BOT_CALL_REQUEST_LABEL]: `handled:${requestId}` },
    });
    expect(f.startVoice).not.toHaveBeenCalled();
    expect(button("incoming-bot-call-answer")).toBeNull();
    expect(ended).toEqual([requestId]);
  } finally {
    stopRing();
    stopEnded();
  }
});

test("a Watch answer for a request that is not on screen changes nothing", async () => {
  const { announceBotCallWatchHandled } =
    await import("@/features/mobile-viewer/watch-companion/bot-call-ring");
  await mount("ring");
  await act(async () => announceBotCallWatchHandled("someone-else"));
  expect(f.updateAgent).not.toHaveBeenCalled();
  expect(button("incoming-bot-call-answer")).not.toBeNull();
});
