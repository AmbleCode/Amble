import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AgentVoiceOverlay } from "./overlay";

const fixture = vi.hoisted(() => ({
  enabled: true,
  send: vi.fn(async (_input: unknown) => undefined),
  cancelled: vi.fn(),
  sessions: {
    host: {
      focusedAgentId: null,
      serverInfo: null,
      agents: new Map([
        ["agent", { id: "agent", title: "Fix the build", lastActivityAt: new Date(1) }],
      ]),
    },
  },
}));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const resolve = (styles: unknown) =>
    typeof styles === "function" ? (styles as (theme: unknown) => object)(lightTheme) : styles;
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    StyleSheet: { create: resolve, absoluteFillObject: {} },
    withUnistyles: (Component: React.ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) {
        return React.createElement(Component, { ...props, ...uniProps?.(lightTheme) });
      },
  };
});
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { remoteDesktopAgentVoice: fixture.enabled, sendBehavior: "steer" },
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) => select({ sessions: fixture.sessions }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ isConnected: true }),
  useHosts: () => [],
}));
vi.mock("@/utils/server-info-capabilities", () => ({
  resolveVoiceUnavailableMessage: () => null,
}));
vi.mock("./send", () => ({ sendVoiceMessage: fixture.send }));
vi.mock("./agent-picker", () => ({
  AgentPicker: ({ target }: { target: { title: string } | null }) => (
    <span>{target?.title ?? "none"}</span>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: React.ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/hooks/use-dictation", () => ({
  useDictation: ({ onTranscript }: { onTranscript(text: string): void }) => {
    const [isRecording, setRecording] = useState(false);
    return {
      isRecording,
      isProcessing: false,
      status: isRecording ? "recording" : "idle",
      startError: null,
      error: null,
      volume: 0.5,
      duration: 3,
      startDictation: async () => setRecording(true),
      confirmDictation: async () => {
        setRecording(false);
        onTranscript("  run the tests  ");
      },
      cancelDictation: async () => {
        fixture.cancelled();
        setRecording(false);
      },
      retryFailedDictation: async () => undefined,
      discardFailedDictation: () => undefined,
    };
  },
}));

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  fixture.enabled = true;
  fixture.send.mockClear();
  fixture.cancelled.mockClear();
});

const contextAgent = { serverId: "host", agentId: "agent" };

function render(active = true) {
  if (!root) {
    const container = document.createElement("div");
    container.style.cssText = "position:relative;width:600px;height:400px;display:flex";
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() =>
    root?.render(
      <AgentVoiceOverlay
        viewedServerId="host"
        contextAgent={contextAgent}
        active={active}
        pickerAvailable
      />,
    ),
  );
}

const mic = () => page.getByTestId("remote-desktop-agent-voice-mic");

test("shows nothing while the setting is off", async () => {
  fixture.enabled = false;
  render();
  expect(document.querySelector('[data-testid="remote-desktop-agent-voice"]')).toBeNull();
});

test("records, then sends the transcript to the chat the viewer was opened from", async () => {
  render();
  await expect.element(page.getByText("Fix the build")).toBeVisible();
  await mic().click();
  await mic().click();
  await expect.element(page.getByText("remoteDesktopAgentVoice.sent")).toBeVisible();
  expect(fixture.send).toHaveBeenCalledWith(
    expect.objectContaining({
      text: "run the tests",
      sendBehavior: "steer",
      target: expect.objectContaining({ serverId: "host", agentId: "agent" }),
    }),
  );
});

test("keeps the words when sending fails and sends the same message again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  fixture.send.mockRejectedValueOnce(new Error("offline"));
  render();
  await mic().click();
  await mic().click();
  await expect.element(page.getByText("run the tests")).toBeVisible();
  await page.getByText("common.actions.retry").click();
  await expect.element(page.getByText("remoteDesktopAgentVoice.sent")).toBeVisible();
  const [first, second] = fixture.send.mock.calls.map(
    ([input]) => (input as { messageId: string }).messageId,
  );
  expect(second).toBe(first);
});

test("a viewer that gets hidden stops recording and sends nothing", async () => {
  render();
  await mic().click();
  render(false);
  await vi.waitFor(() => expect(fixture.cancelled).toHaveBeenCalled());
  expect(fixture.send).not.toHaveBeenCalled();
});
