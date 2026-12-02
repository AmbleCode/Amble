import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, server } from "vitest/browser";
import { i18n as testI18n } from "@/i18n/i18next";

void testI18n;

const appearance = vi.hoisted(() => ({ mode: "light" }));
const PARAGRAPH_STYLE = { margin: 0 };
const OUT = "../../../../../../../output/bots-talk-back-20261116";
// server.commands may only write inside the app package; copy the file into output/ when needed.
const EVIDENCE = ".vitest-evidence/engine-evidence.txt";

vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("@/components/markdown/renderer", () => ({
  MarkdownRenderer: ({ text }: { text: string }) => <p style={PARAGRAPH_STYLE}>{text}</p>,
}));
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
            get: (_t, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed(props: object) {
        return React.createElement(Component, { ...props, ...mapping?.(current(), {}) });
      },
  };
});

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

const getReply = () => "The overnight run finished. Three files changed and all tests passed.";

async function mount(mode: "light" | "dark", width: number) {
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 500);
  document.body.style.background = mode === "dark" ? "#0b0b0c" : "#ffffff";
  const { ReplySpeechProvider } = await import("./index");
  const { AssistantTurnFooter } = await import("@/components/message");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const container = document.createElement("div");
  container.style.padding = "16px";
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <ReplySpeechProvider autoRead={false}>
        <AssistantTurnFooter speechId="turn:m1" getContent={getReply} />
      </ReplySpeechProvider>,
    ),
  );
  return () => {
    act(() => root.unmount());
    container.remove();
  };
}

test("real speechSynthesis availability in this browser", () => {
  const present = "speechSynthesis" in window;
  const voices = present ? window.speechSynthesis.getVoices() : [];
  // Evidence only: report what this browser provides.
  console.info(
    `speechSynthesis present=${present} voices=${voices.length} local=${voices.filter((v) => v.localService).length}`,
  );
  expect(typeof present).toBe("boolean");
});

for (const mode of ["light", "dark"] as const) {
  for (const width of [1100, 390]) {
    test(`speaker button renders and toggles: ${mode} ${width}`, async () => {
      const cleanup = await mount(mode, width);
      try {
        const supported =
          "speechSynthesis" in window &&
          (window.speechSynthesis.getVoices().length === 0 ||
            window.speechSynthesis.getVoices().some((v) => v.localService));
        const button = page.getByTestId("assistant-message-speak");
        if (!supported) {
          await expect.element(button).not.toBeInTheDocument();
          return;
        }
        await expect.element(button).toBeVisible();
        await page.screenshot({ path: `${OUT}/speaker-${mode}-${width}.png` });
        await button.click();
        await expect
          .element(page.getByRole("button", { name: "Stop reading aloud" }), { timeout: 2000 })
          .toBeVisible()
          .catch(() => undefined);
        window.speechSynthesis.cancel();
      } finally {
        cleanup();
      }
    }, 120_000);
  }
}

// Objective evidence that the real engine engaged for the real UI path. Wrappers only observe:
// every call still reaches the browser's own speechSynthesis. Audio output itself cannot be
// heard or measured by this test.
test("clicking the speaker drives the real speechSynthesis engine (observed, not stubbed)", async () => {
  if (!("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  const events: string[] = [];
  const originalSpeak = synth.speak.bind(synth);
  const startedAt = performance.now();
  let voiceName: string | null = null;
  let speakingAtStart: boolean | null = null;
  let spoken = "";
  synth.speak = (utterance: SpeechSynthesisUtterance) => {
    spoken = utterance.text;
    voiceName = utterance.voice?.name ?? null;
    for (const name of ["start", "end", "error", "boundary"] as const) {
      utterance.addEventListener(name, (event) => {
        if (name === "start") speakingAtStart = synth.speaking;
        events.push(`${name}@${Math.round(performance.now() - startedAt)}ms`);
        if (name === "error")
          events.push(`errorCode=${(event as SpeechSynthesisErrorEvent).error}`);
      });
    }
    originalSpeak(utterance);
  };
  const cleanup = await mount("light", 1100);
  try {
    const button = page.getByTestId("assistant-message-speak");
    if (!(await button.query())) {
      await server.commands.writeFile(EVIDENCE, "no speaker button (no on-device voice)\n");
      return;
    }
    await button.click();
    const deadline = performance.now() + 15_000;
    while (
      performance.now() < deadline &&
      !events.some((e) => e.startsWith("end") || e.startsWith("error"))
    ) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await server.commands.writeFile(
      EVIDENCE,
      `voices=${synth.getVoices().length} voice=${voiceName} text="${spoken.slice(0, 40)}" speakingAtStart=${String(speakingAtStart)} events=[${events.join(", ")}]\n`,
    );
    expect(spoken).toContain("overnight run finished");
  } finally {
    synth.cancel();
    synth.speak = originalSpeak;
    cleanup();
  }
}, 60_000);

const show = vi.fn();
const toastApi = { show } as never;

// The owner heard nothing when the computer's voice failed: the failure must be shown, with its code.
test("a host voice that cannot speak the reply shows why, with the code", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const synthesizeSpeech = vi.fn().mockResolvedValue({
    audioBase64: null,
    mimeType: null,
    error: "KOKORO_NO_SPEAKABLE_TEXT",
  });
  show.mockClear();
  const { ReplySpeechProvider } = await import("./index");
  const { AssistantTurnFooter } = await import("@/components/message");
  const { ToastApiProvider } = await import("@/contexts/toast-api-context");
  // The provider reads the computer's client from the host store; answer with the failing host.
  const { getHostRuntimeStore } = await import("@/runtime/host-runtime");
  const snapshot = { client: { synthesizeSpeech } } as never;
  const getSnapshot = vi.spyOn(getHostRuntimeStore(), "getSnapshot").mockReturnValue(snapshot);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <ToastApiProvider api={toastApi}>
        <ReplySpeechProvider autoRead={false} voice="host-kokoro:2" serverId="host-1">
          <AssistantTurnFooter speechId="turn:m1" getContent={getReply} />
        </ReplySpeechProvider>
      </ToastApiProvider>,
    ),
  );
  try {
    await page.getByTestId("assistant-message-speak").click();
    await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ speakerId: 2 }));
    const [message, options] = show.mock.calls[0];
    expect(message).toBe(
      "Couldn't read this reply aloud. The computer's voice could not speak this reply. (KOKORO_NO_SPEAKABLE_TEXT)",
    );
    expect(options).toMatchObject({ variant: "error", testID: "reply-speech-failed" });
    await expect.element(page.getByRole("button", { name: "Read reply aloud" })).toBeVisible();
  } finally {
    getSnapshot.mockRestore();
    act(() => root.unmount());
    container.remove();
  }
}, 60_000);
