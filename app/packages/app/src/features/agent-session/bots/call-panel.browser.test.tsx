/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Test fixture. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";

const voiceState = vi.hoisted(() => ({
  value: {
    phase: "playing",
    isVoiceMode: true,
    isVoiceSwitching: false,
    isMuted: false,
    isOutputMuted: false,
    callStartedAt: 1_000,
    userCaption: "What is on today?",
    assistantCaption: "The outreach batch at nine, and one approval waiting.",
    activeServerId: "srv",
    activeAgentId: "agent",
    startVoice: async () => undefined,
    stopVoice: async () => undefined,
    isVoiceModeForAgent: () => true,
    toggleMute: () => undefined,
    toggleOutputMute: () => undefined,
  } as Record<string, unknown>,
}));
vi.mock("@/contexts/voice-context", () => ({
  useVoiceOptional: () => voiceState.value,
  useVoiceTelemetryOptional: () => ({ volume: 0.4, isSpeaking: true, segmentDuration: 1 }),
}));
vi.mock("lucide-react-native", async (original) => {
  const icon = () =>
    function Icon() {
      return <svg width={16} height={16} />;
    };
  return {
    ...(await original<Record<string, unknown>>()),
    Mic: icon(),
    MicOff: icon(),
    Phone: icon(),
    PhoneOff: icon(),
    Volume2: icon(),
    VolumeX: icon(),
  };
});

import { BotsCallPanel } from "./call-panel";

const dot = { id: "bot-1", name: "Outreach", instructions: "", spaceId: null };

async function render(width: number, height: number, botDot: object = dot) {
  await page.viewport(width + 40, height + 40);
  const container = document.createElement("div");
  container.style.cssText = `width:${width}px;height:${height}px;display:flex;flex-direction:column`;
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<BotsCallPanel dot={botDot as never} onClose={() => undefined} />),
  );
  return {
    container,
    cleanup: () => {
      root.unmount();
      container.remove();
    },
  };
}

test.each([
  ["desktop pane", 420, 760],
  ["phone", 390, 800],
  ["wide window", 720, 800],
])("the live call lays out in a %s", async (_name, width, height) => {
  voiceState.value = { ...voiceState.value, phase: "playing", isMuted: false };
  const view = await render(width, height);
  try {
    expect(view.container.querySelector('[data-testid="song-call-orb-speaking"]')).not.toBeNull();
    expect(
      view.container.querySelector('[data-testid="song-call-turn-you"]')?.textContent,
    ).toContain("What is on today?");
    expect(view.container.querySelector('[data-testid="song-call-turn-bot"]')).not.toBeNull();
    const actions = view.container.querySelector('[data-testid="song-call-panel-actions"]');
    expect(actions?.textContent).toContain("End call");
    // The dock stays inside the pane at every size.
    const box = actions!.getBoundingClientRect();
    expect(box.bottom).toBeLessThanOrEqual(height + 40);
    expect(box.width).toBeLessThanOrEqual(width);
  } finally {
    view.cleanup();
  }
});

test("a muted call shows its state, and an ended call offers Call again", async () => {
  voiceState.value = { ...voiceState.value, phase: "listening", isMuted: true };
  let view = await render(420, 760);
  expect(view.container.querySelector('[data-testid="song-call-orb-muted"]')).not.toBeNull();
  expect(view.container.textContent).toContain("Microphone muted");
  view.cleanup();

  voiceState.value = { ...voiceState.value, phase: "disabled", callStartedAt: null };
  view = await render(420, 760);
  expect(view.container.querySelector('[data-testid="song-call-orb-ended"]')).not.toBeNull();
  expect(view.container.textContent).toContain("Call again");
  view.cleanup();
});

test.each([
  ["desktop pane", 420, 760],
  ["phone", 390, 800],
])("the call's voice note is truthful in a %s", async (_name, width, height) => {
  const base = { ...voiceState.value, phase: "listening", isMuted: false };
  const kokoro = { ...dot, voice: "host-kokoro:3" };

  // The computer confirmed the bot's voice: nothing to explain.
  voiceState.value = { ...base, botVoiceStatus: "applied" };
  let view = await render(width, height, kokoro);
  expect(view.container.querySelector('[data-testid="song-call-panel-voice-notice"]')).toBeNull();
  view.cleanup();

  // The computer did not confirm it: say the default voice is speaking, inside the pane.
  voiceState.value = { ...base, botVoiceStatus: "default" };
  view = await render(width, height, kokoro);
  const note = view.container.querySelector('[data-testid="song-call-panel-voice-notice"]');
  expect(note?.textContent).toContain("default voice");
  expect(note!.getBoundingClientRect().right).toBeLessThanOrEqual(width + 40);
  view.cleanup();

  // A voice installed on this device alone cannot carry into the call.
  voiceState.value = { ...base, botVoiceStatus: "none" };
  view = await render(width, height, { ...dot, voice: "com.apple.voice.Samantha" });
  expect(
    view.container.querySelector('[data-testid="song-call-panel-voice-notice"]')?.textContent,
  ).toContain("this device only");
  view.cleanup();

  // No bot voice chosen: no note, and an ended call shows none either.
  voiceState.value = { ...base, botVoiceStatus: "none" };
  view = await render(width, height, dot);
  expect(view.container.querySelector('[data-testid="song-call-panel-voice-notice"]')).toBeNull();
  view.cleanup();
  voiceState.value = { ...base, phase: "disabled", callStartedAt: null, botVoiceStatus: "none" };
  view = await render(width, height, { ...dot, voice: "com.apple.voice.Samantha" });
  expect(view.container.querySelector('[data-testid="song-call-panel-voice-notice"]')).toBeNull();
  view.cleanup();
});
