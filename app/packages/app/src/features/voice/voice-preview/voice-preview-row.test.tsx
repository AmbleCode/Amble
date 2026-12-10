/**
 * @vitest-environment jsdom
 */
import React, { type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoicePreviewRow } from "./voice-preview-row";
import { VOICE_PREVIEW_SAMPLE } from "./preview-plan";
import { useVoiceTestMessageStore } from "./test-message";
import type { VoicePreviewSelection } from "./preview-plan";

const { host, signals } = vi.hoisted(() => ({
  host: {
    connected: true,
    client: {
      synthesizeSpeech: vi.fn(async (_request: { text: string }) => ({
        audioBase64: "UklGRg==",
        mimeType: "audio/wav",
        error: null,
      })),
    },
  },
  signals: [] as AbortSignal[],
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => host.client,
  useHostRuntimeIsConnected: () => host.connected,
}));
vi.mock("@/features/voice/reply-speech/playback/index", () => ({
  // Plays until stopped.
  playAudioBase64: (_base64: string, _mimeType: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<void>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("Playback stopped")));
    });
  },
}));
vi.mock("./change-test-message-row", () => ({ ChangeTestMessageRow: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("lucide-react-native", () => ({ Play: () => null, Square: () => null }));
vi.mock("@/components/settings", () => ({
  SettingsRow: (props: { hint?: string; error?: string | null; children?: ReactNode }) => (
    <div>
      <span>{props.hint}</span>
      <span>{props.error}</span>
      {props.children}
    </div>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: (props: {
    testID: string;
    disabled?: boolean;
    onPress: () => void;
    children?: ReactNode;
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

const SELECTION: VoicePreviewSelection = { engine: "openai", voice: "nova", needsSave: false };
// Equal values in a new object, as a parent re-render passes them.
const SAME_SELECTION: VoicePreviewSelection = { ...SELECTION };

async function startPlaying() {
  const view = render(<VoicePreviewRow serverId="a" visible selection={SELECTION} />);
  await act(async () => {
    fireEvent.click(screen.getByTestId("voice-preview-play"));
  });
  expect(screen.getByText("voicePreview.playing")).toBeTruthy();
  return view;
}

describe("VoicePreviewRow", () => {
  afterEach(() => {
    cleanup();
    useVoiceTestMessageStore.setState({ message: null });
    host.client.synthesizeSpeech.mockClear();
    host.connected = true;
    signals.length = 0;
  });

  it("offers Stop while playing and returns to Play", async () => {
    await startPlaying();
    await act(async () => {
      fireEvent.click(screen.getByTestId("voice-preview-stop"));
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(screen.getByTestId("voice-preview-play")).toBeTruthy();
  });

  it.each([
    ["the sheet closes", { serverId: "a", visible: false, selection: SELECTION }],
    ["the computer changes", { serverId: "b", visible: true, selection: SELECTION }],
    [
      "the voice changes",
      { serverId: "a", visible: true, selection: { ...SELECTION, voice: "onyx" } },
    ],
  ])("stops when %s", async (_name, props) => {
    const view = await startPlaying();
    await act(async () => {
      view.rerender(<VoicePreviewRow {...props} />);
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(screen.queryByTestId("voice-preview-stop")).toBeNull();
  });

  it("keeps playing through an unrelated re-render", async () => {
    const view = await startPlaying();
    view.rerender(<VoicePreviewRow serverId="a" visible selection={SAME_SELECTION} />);
    expect(signals[0]?.aborted).toBe(false);
  });

  it("stops when it is removed", async () => {
    const view = await startPlaying();
    view.unmount();
    expect(signals[0]?.aborted).toBe(true);
  });

  it("disables Play and says why while the computer is offline", () => {
    host.connected = false;
    render(<VoicePreviewRow serverId="a" visible selection={SELECTION} />);
    expect(screen.getByText("voicePreview.blocked.offline")).toBeTruthy();
    expect((screen.getByTestId("voice-preview-play") as HTMLButtonElement).disabled).toBe(true);
  });

  it("speaks the default message until one is saved, then the saved one", async () => {
    const view = await startPlaying();
    expect(host.client.synthesizeSpeech).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: VOICE_PREVIEW_SAMPLE }),
    );
    view.unmount();
    useVoiceTestMessageStore.setState({ message: "Testing one two three" });
    await startPlaying();
    expect(host.client.synthesizeSpeech).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: "Testing one two three" }),
    );
  });
});
