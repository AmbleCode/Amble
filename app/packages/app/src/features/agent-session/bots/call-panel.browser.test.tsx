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
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("react-native-reanimated", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useReducedMotion: () => motion.reduced,
}));
vi.mock("@/contexts/voice-context", () => ({
  useVoiceOptional: () => voiceState.value,
  useVoiceTelemetryOptional: () => ({ volume: 0.4, isSpeaking: true, segmentDuration: 1 }),
}));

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
    expect(view.container.querySelector('[data-testid="bot-call-orb-speaking"]')).not.toBeNull();
    expect(
      view.container.querySelector('[data-testid="bot-call-turn-you"]')?.textContent,
    ).toContain("What is on today?");
    expect(view.container.querySelector('[data-testid="bot-call-turn-bot"]')).not.toBeNull();
    const actions = view.container.querySelector('[data-testid="bot-call-panel-actions"]');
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
  expect(view.container.querySelector('[data-testid="bot-call-orb-muted"]')).not.toBeNull();
  expect(view.container.textContent).toContain("Microphone muted");
  view.cleanup();

  voiceState.value = { ...voiceState.value, phase: "disabled", callStartedAt: null };
  view = await render(420, 760);
  expect(view.container.querySelector('[data-testid="bot-call-orb-ended"]')).not.toBeNull();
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
  expect(view.container.querySelector('[data-testid="bot-call-panel-voice-notice"]')).toBeNull();
  view.cleanup();

  // The computer did not confirm it: say the default voice is speaking, inside the pane.
  voiceState.value = { ...base, botVoiceStatus: "default" };
  view = await render(width, height, kokoro);
  const note = view.container.querySelector('[data-testid="bot-call-panel-voice-notice"]');
  expect(note?.textContent).toContain("default voice");
  expect(note!.getBoundingClientRect().right).toBeLessThanOrEqual(width + 40);
  view.cleanup();

  // A voice installed on this device alone cannot carry into the call.
  voiceState.value = { ...base, botVoiceStatus: "none" };
  view = await render(width, height, { ...dot, voice: "com.apple.voice.Samantha" });
  expect(
    view.container.querySelector('[data-testid="bot-call-panel-voice-notice"]')?.textContent,
  ).toContain("this device only");
  view.cleanup();

  // No bot voice chosen: no note, and an ended call shows none either.
  voiceState.value = { ...base, botVoiceStatus: "none" };
  view = await render(width, height, dot);
  expect(view.container.querySelector('[data-testid="bot-call-panel-voice-notice"]')).toBeNull();
  view.cleanup();
  voiceState.value = { ...base, phase: "disabled", callStartedAt: null, botVoiceStatus: "none" };
  view = await render(width, height, { ...dot, voice: "com.apple.voice.Samantha" });
  expect(view.container.querySelector('[data-testid="bot-call-panel-voice-notice"]')).toBeNull();
  view.cleanup();
});

test.each([
  ["starting", "Connecting"],
  ["listening", "Listening"],
  ["waiting", "Thinking"],
  ["playing", "Speaking"],
  ["disabled", "Call ended"],
])("the %s phase is announced as %s in a polite live region", async (phase, label) => {
  voiceState.value = {
    ...voiceState.value,
    phase,
    isMuted: false,
    callStartedAt: phase === "disabled" || phase === "starting" ? null : 1_000,
  };
  const view = await render(390, 800);
  try {
    const status = view.container.querySelector('[data-testid="bot-call-panel-status"]');
    expect(status?.textContent).toContain(label);
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.getAttribute("role")).toBe("status");
    expect(view.container.querySelector('[data-testid="bot-call-panel-timer"]') !== null).toBe(
      phase !== "disabled" && phase !== "starting",
    );
  } finally {
    view.cleanup();
  }
});

test("names the Bot above the orb while the call is placed and once it is live", async () => {
  voiceState.value = {
    ...voiceState.value,
    phase: "starting",
    isMuted: false,
    callStartedAt: null,
  };
  let view = await render(390, 800);
  try {
    const heading = view.container.querySelector('[role="heading"]');
    expect(heading?.textContent).toBe("Calling Outreach…");
    const orb = view.container.querySelector('[data-testid="bot-call-orb-connecting"]');
    expect(orb).not.toBeNull();
    // The live call's title sits above the orb, like the phone call screen.
    expect(heading!.compareDocumentPosition(orb!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(view.container.querySelector('[data-testid="bot-call-panel-timer"]')).toBeNull();
  } finally {
    view.cleanup();
  }
  voiceState.value = { ...voiceState.value, phase: "listening", callStartedAt: 1_000 };
  view = await render(390, 800);
  try {
    expect(view.container.querySelector('[role="heading"]')?.textContent).toBe("Outreach");
    expect(view.container.querySelector('[data-testid="bot-call-panel-timer"]')).not.toBeNull();
  } finally {
    view.cleanup();
  }
});

test("mute and sound are labelled toggles that report their pressed state", async () => {
  const toggleMute = vi.fn();
  const toggleOutputMute = vi.fn();
  voiceState.value = {
    ...voiceState.value,
    phase: "listening",
    isMuted: false,
    isOutputMuted: true,
    callStartedAt: 1_000,
    toggleMute,
    toggleOutputMute,
  };
  const view = await render(390, 800);
  try {
    const mute = view.container.querySelector<HTMLElement>('[aria-label="Mute"]');
    const sound = view.container.querySelector<HTMLElement>('[aria-label="Sound off"]');
    expect(mute?.getAttribute("aria-pressed")).toBe("false");
    expect(sound?.getAttribute("aria-pressed")).toBe("true");
    expect(view.container.querySelector('[aria-label="End call"]')?.textContent).toContain(
      "End call",
    );
    await act(async () => mute!.click());
    await act(async () => sound!.click());
    expect(toggleMute).toHaveBeenCalledTimes(1);
    expect(toggleOutputMute).toHaveBeenCalledTimes(1);
  } finally {
    view.cleanup();
  }
});

test("a muted call marks Unmute as pressed", async () => {
  voiceState.value = {
    ...voiceState.value,
    phase: "listening",
    isMuted: true,
    isOutputMuted: false,
  };
  const view = await render(390, 800);
  try {
    expect(
      view.container.querySelector('[aria-label="Unmute"]')?.getAttribute("aria-pressed"),
    ).toBe("true");
  } finally {
    view.cleanup();
  }
});

test("the transcript collapses to the last heard line and opens again", async () => {
  voiceState.value = {
    ...voiceState.value,
    phase: "playing",
    isMuted: false,
    callStartedAt: 1_000,
  };
  const view = await render(390, 800);
  try {
    const toggle = () =>
      view.container.querySelector<HTMLElement>('[data-testid="bot-call-transcript-toggle"]')!;
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(view.container.querySelector('[data-testid="bot-call-turn-bot"]')).not.toBeNull();
    await act(async () => toggle().click());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(view.container.querySelector('[data-testid="bot-call-turn-bot"]')).toBeNull();
    expect(
      view.container.querySelector('[data-testid="bot-call-last-heard"]')?.textContent,
    ).toContain("The outreach batch at nine");
    await act(async () => toggle().click());
    expect(view.container.querySelector('[data-testid="bot-call-turn-bot"]')).not.toBeNull();
  } finally {
    view.cleanup();
  }
});

test("an ended call keeps its length, offers Call again and Close, and has no End call", async () => {
  voiceState.value = { ...voiceState.value, phase: "disabled", callStartedAt: null };
  const view = await render(390, 800);
  try {
    expect(view.container.querySelector('[aria-label="End call"]')).toBeNull();
    expect(view.container.querySelector('[aria-label="Call again"]')).not.toBeNull();
    expect(view.container.querySelector('[aria-label="Close"]')).not.toBeNull();
    expect(view.container.textContent).toContain("Call ended");
  } finally {
    view.cleanup();
  }
});

test("reduced motion is honoured by the orb and the level meter", async () => {
  // Reanimated reads the system setting once as it loads, so the preference is set on its hook.
  motion.reduced = true;
  voiceState.value = {
    ...voiceState.value,
    phase: "playing",
    isMuted: false,
    callStartedAt: 1_000,
  };
  const view = await render(390, 800);
  try {
    const orb = view.container.querySelector('[data-testid="bot-call-orb-speaking"]');
    expect(orb?.getAttribute("data-motion")).toBe("reduced");
    // Bars stay at rest height while motion is reduced.
    const bars = view.container.querySelectorAll('[data-testid="bot-call-level"] > div');
    expect(bars.length).toBe(5);
    for (const bar of bars) expect(Math.round(bar.getBoundingClientRect().height)).toBe(4);
    const canvas = view.container.querySelector<HTMLCanvasElement>(
      '[data-testid="bot-orb-canvas"]',
    );
    expect(canvas).not.toBeNull();
    const first = canvas!.toDataURL();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(canvas!.toDataURL()).toBe(first);
  } finally {
    view.cleanup();
    motion.reduced = false;
  }
});

test("full motion drives the level meter from the voice level", async () => {
  voiceState.value = {
    ...voiceState.value,
    phase: "playing",
    isMuted: false,
    callStartedAt: 1_000,
  };
  const view = await render(390, 800);
  try {
    expect(
      view.container
        .querySelector('[data-testid="bot-call-orb-speaking"]')
        ?.getAttribute("data-motion"),
    ).toBe("full");
    const bars = view.container.querySelectorAll('[data-testid="bot-call-level"] > div');
    expect(Math.round(bars[2]!.getBoundingClientRect().height)).toBeGreaterThan(4);
    const canvas = view.container.querySelector<HTMLCanvasElement>(
      '[data-testid="bot-orb-canvas"]',
    );
    expect(canvas).not.toBeNull();
    const first = canvas!.toDataURL();
    await vi.waitFor(() => expect(canvas!.toDataURL()).not.toBe(first));
  } finally {
    view.cleanup();
  }
});

// Review screenshots of the call panel's orb, written only when a folder is given.
const SHOT_DIR = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
test.skipIf(!SHOT_DIR).each([
  ["desktop", 420, 760],
  ["phone", 390, 800],
] as const)("the call orb screenshot (%s)", async (name, width, height) => {
  voiceState.value = {
    ...voiceState.value,
    phase: "playing",
    isMuted: false,
    callStartedAt: 1_000,
  };
  const view = await render(width, height);
  try {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await page.screenshot({ path: `${SHOT_DIR}/call-panel-orb-${name}.png` });
  } finally {
    view.cleanup();
  }
});
