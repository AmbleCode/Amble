import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { useSessionStore } from "@/stores/session-store";
import { BotsConversationHeaderControls } from "./conversation-header-controls";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const voiceState = vi.hoisted(() => ({
  value: null as null | {
    phase: string;
    activeServerId: string | null;
    activeAgentId: string | null;
    isVoiceMode: boolean;
    isVoiceSwitching: boolean;
    startVoice: ReturnType<typeof vi.fn>;
    stopVoice: ReturnType<typeof vi.fn>;
  },
  consent: true,
}));
type ServerInfoStub = { features: Record<string, boolean>; permissions: string[] } | null;
/** The header reads capabilities from the real session store, so a test sets them there. */
function setServerInfo(serverInfo: ServerInfoStub) {
  useSessionStore.setState({ sessions: { s1: { serverInfo } } as never });
}
const OUT = "../../../../../../../output/bot-header-controls-20261117";

vi.mock("@/contexts/voice-context", () => ({ useVoiceOptional: () => voiceState.value }));
vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ error: vi.fn() }),
  useOptionalToast: () => ({ error: vi.fn() }),
}));
vi.mock("@/features/safety/third-party-ai-consent", () => ({
  useThirdPartyAiAllowed: () => voiceState.consent,
}));
vi.mock("@/utils/server-info-capabilities", () => ({
  resolveVoiceUnavailableMessage: () => null,
}));

function idle() {
  return {
    phase: "disabled",
    activeServerId: null,
    activeAgentId: null,
    isVoiceMode: false,
    isVoiceSwitching: false,
    startVoice: vi.fn(async () => undefined),
    stopVoice: vi.fn(async () => undefined),
  };
}

const queryClient = new QueryClient();
const calls = { newTask: 0, panel: [] as string[] };
const isCurrent = () => true;
const onNewTask = () => {
  calls.newTask += 1;
};
const openPanel = (kind: "computer" | "call" | "transcript", id: string) =>
  calls.panel.push(`${kind}:${id}`);

async function mount(opts: {
  mode: "light" | "dark";
  width: number;
  agentId: string | null;
  coordinatesRoom?: boolean;
  savedVoice?: string;
}) {
  appearance.mode = opts.mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(opts.width, 400);
  document.body.style.background = opts.mode === "dark" ? "#0b0b0c" : "#ffffff";
  calls.newTask = 0;
  calls.panel = [];
  const container = document.createElement("div");
  Object.assign(container.style, { width: `${opts.width}px`, padding: "12px" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <BotsConversationHeaderControls
          active
          isCurrent={isCurrent}
          serverId="s1"
          agentId={opts.agentId}
          onNewTask={onNewTask}
          dotId="bot1"
          savedVoice={opts.savedVoice}
          openPanel={openPanel}
          coordinatesRoom={opts.coordinatesRoom}
        />
      </QueryClientProvider>,
    ),
  );
  return {
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

test("task and computer buttons call their owners", async () => {
  voiceState.value = idle();
  voiceState.consent = true;
  const view = await mount({ mode: "light", width: 700, agentId: "a1" });
  try {
    await page.getByTestId("bot-header-new-task").click();
    await page.getByTestId("bot-header-computer").click();
    expect(calls.newTask).toBe(1);
    expect(calls.panel).toEqual(["computer:bot1"]);
  } finally {
    await view.cleanup();
  }
}, 60_000);

test("the call button starts a call for this bot and ends it, with a live dot", async () => {
  const voice = idle();
  voiceState.value = voice;
  const first = await mount({ mode: "light", width: 700, agentId: "a1" });
  try {
    await page.getByTestId("bot-header-call").click();
    expect(voice.startVoice).toHaveBeenCalledWith("s1", "a1");
  } finally {
    await first.cleanup();
  }
  voiceState.value = {
    ...voice,
    phase: "listening",
    activeServerId: "s1",
    activeAgentId: "a1",
    isVoiceMode: true,
  };
  const second = await mount({ mode: "dark", width: 700, agentId: "a1" });
  try {
    await expect.element(page.getByTestId("bot-header-call-live")).toBeVisible();
    await page.screenshot({ path: `${OUT}/header-in-call-dark-700.png` });
    await page.getByTestId("bot-header-call").click();
    expect(voice.stopVoice).toHaveBeenCalled();
  } finally {
    await second.cleanup();
  }
}, 60_000);

test("the call asks for the bot's computer voice, and never for a device-only one", async () => {
  voiceState.consent = true;
  for (const [saved, expected] of [
    ["host-kokoro:5", { voice: { engine: "local", speakerId: 5 } }],
    ["host-openai:nova", { voice: { engine: "openai", voice: "nova" } }],
    ["com.apple.voice.Samantha", undefined],
  ] as const) {
    const voice = idle();
    voiceState.value = voice;
    const view = await mount({ mode: "light", width: 390, agentId: "a1", savedVoice: saved });
    try {
      await page.getByTestId("bot-header-call").click();
      if (expected) expect(voice.startVoice).toHaveBeenCalledWith("s1", "a1", expected);
      else expect(voice.startVoice).toHaveBeenCalledWith("s1", "a1");
    } finally {
      await view.cleanup();
    }
  }
}, 60_000);

test("the call button is disabled before the chat has an agent, or without consent", async () => {
  voiceState.value = idle();
  voiceState.consent = true;
  const draft = await mount({ mode: "light", width: 700, agentId: null });
  try {
    await expect.element(page.getByTestId("bot-header-call")).toBeDisabled();
  } finally {
    await draft.cleanup();
  }
  voiceState.consent = false;
  const blocked = await mount({ mode: "light", width: 700, agentId: "a1" });
  try {
    await expect.element(page.getByTestId("bot-header-call")).toBeDisabled();
    expect(voiceState.value?.startVoice).not.toHaveBeenCalled();
  } finally {
    await blocked.cleanup();
  }
}, 60_000);

const OWNER_WITH_TRANSCRIPT = {
  features: { botRoomTranscript: true },
  permissions: ["daemon.manage"],
};

test("a project Coordinator on a host with the transcript gets a button that opens it", async () => {
  voiceState.value = idle();
  setServerInfo(OWNER_WITH_TRANSCRIPT);
  const view = await mount({ mode: "light", width: 700, agentId: "a1", coordinatesRoom: true });
  try {
    await page.getByTestId("bot-header-transcript").click();
    expect(calls.panel).toEqual(["transcript:bot1"]);
  } finally {
    setServerInfo(null);
    await view.cleanup();
  }
}, 60_000);

test("no transcript button for another Bot, an older host or a session without Owner authority", async () => {
  voiceState.value = idle();
  const cases: Array<[ServerInfoStub, boolean]> = [
    [OWNER_WITH_TRANSCRIPT, false],
    [{ features: {}, permissions: ["daemon.manage"] }, true],
    [{ features: { botRoomTranscript: true }, permissions: ["workspace.read"] }, true],
    [null, true],
  ];
  for (const [serverInfo, coordinatesRoom] of cases) {
    setServerInfo(serverInfo);
    const view = await mount({ mode: "light", width: 700, agentId: "a1", coordinatesRoom });
    try {
      expect(document.querySelector('[data-testid="bot-header-transcript"]')).toBeNull();
    } finally {
      await view.cleanup();
    }
  }
  setServerInfo(null);
}, 60_000);

for (const mode of ["light", "dark"] as const) {
  for (const width of [700, 360]) {
    test(`header controls ${mode} ${width}`, async () => {
      voiceState.value = idle();
      voiceState.consent = true;
      const view = await mount({ mode, width, agentId: "a1" });
      try {
        await expect.element(page.getByTestId("bot-header-controls")).toBeVisible();
        await page.screenshot({ path: `${OUT}/header-${mode}-${width}.png` });
      } finally {
        await view.cleanup();
      }
    }, 60_000);
  }
}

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
    "SvgXml",
  ].map((name) => {
    const tag = name === "ClipPath" ? "clipPath" : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  return { ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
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
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key === "common.actions.close"
        ? "Close"
        : key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name]),
  }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));
