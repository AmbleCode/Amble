import React, { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { DictationOverlay } from "@/components/dictation-controls";
import { applyDictationTranscript } from "@/composer/input/state";
import type { DictationStreamClient } from "@/dictation/dictation-stream-sender";
import { useDictation } from "./use-dictation";
import type { UseDictationOptions } from "./use-dictation.shared";

const fixture = vi.hoisted(() => ({
  state: { sessions: {} as Record<string, { serverInfo: unknown }> },
  listeners: new Set<() => void>(),
  pcm: (_pcm: string) => {},
  audio: { start: vi.fn(), stop: vi.fn(), volume: 0.4 },
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(() => null, {
    getState: () => fixture.state,
    subscribe: (listener: () => void) => {
      fixture.listeners.add(listener);
      return () => fixture.listeners.delete(listener);
    },
  }),
}));
vi.mock("@/hooks/use-dictation-audio-source", () => ({
  useDictationAudioSource: (callbacks: { onPcmSegment: (pcm: string) => void }) => {
    fixture.pcm = callbacks.onPcmSegment;
    return fixture.audio;
  },
}));
vi.mock("@/features/safety/third-party-ai-consent", () => ({
  isThirdPartyAiAllowed: () => true,
  DICTATION_THIRD_PARTY_AI_MESSAGE: "Consent required",
  useThirdPartyAiConsent: { subscribe: () => () => {} },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "message.dictation.start": "Start dictation",
        "message.dictation.cancel": "Cancel recording",
        "message.dictation.insert": "Insert transcript",
        "message.dictation.insertAndSend": "Insert and send",
        "agentPanel.states.reconnecting": "Reconnecting to host",
      })[key] ?? key,
  }),
}));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("lucide-react-native", async () => {
  const icons = await import("lucide-react");
  return icons;
});

class Client implements DictationStreamClient {
  isConnected = true;
  chunks: Array<{ id: string; seq: number; audio: string }> = [];
  finishes: string[] = [];
  private connections = new Set<(state: { status: string }) => void>();
  private messages = new Set<(message: SessionOutboundMessage) => void>();
  async startDictationStream() {}
  sendDictationStreamChunk(id: string, seq: number, audio: string) {
    this.chunks.push({ id, seq, audio });
    for (const listener of this.messages)
      listener({ type: "dictation_stream_ack", payload: { dictationId: id, ackSeq: seq } });
  }
  async finishDictationStream(id: string) {
    this.finishes.push(id);
    const hasAfter = this.chunks.some((chunk) => chunk.id === id && chunk.audio === "after");
    return {
      dictationId: id,
      text: hasAfter
        ? "spoken before during and after the outage"
        : "spoken before and during the outage",
    };
  }
  cancelDictationStream() {}
  subscribeRawMessages(listener: (message: SessionOutboundMessage) => void) {
    this.messages.add(listener);
    return () => this.messages.delete(listener);
  }
  on(_type: string, listener: (message: SessionOutboundMessage) => void) {
    return this.subscribeRawMessages(listener);
  }
  subscribeConnectionStatus(listener: (state: { status: string }) => void) {
    this.connections.add(listener);
    listener({ status: this.isConnected ? "connected" : "disconnected" });
    return () => this.connections.delete(listener);
  }
  setConnected(connected: boolean) {
    this.isConnected = connected;
    for (const listener of this.connections)
      listener({ status: connected ? "connected" : "disconnected" });
  }
}

function freshAccess() {
  return {
    capabilities: {
      ambleVoice: {
        version: 1,
        code: "ready",
        usage: {
          tier: "free",
          remainingMs: 300000,
          allowed: true,
          maxAudioMs: 120000,
          expiresAt: new Date(Date.now() + 90000).toISOString(),
          resetAt: new Date(Math.floor(Date.now() / 86400000) * 86400000 + 86400000).toISOString(),
        },
      },
    },
  };
}

let dispose = () => {};
afterEach(() => {
  dispose();
  fixture.listeners.clear();
  vi.clearAllMocks();
});

function renderComposer() {
  fixture.state = { sessions: { host: { serverInfo: freshAccess() } } };
  fixture.audio.start.mockResolvedValue(undefined);
  fixture.audio.stop.mockResolvedValue(undefined);
  const client = new Client();
  const sent: string[] = [];
  const container = document.createElement("div");
  container.style.cssText = "width:100%;padding:16px;box-sizing:border-box;background:#18181b";
  document.body.append(container);
  const root = createRoot(container);
  function Composer() {
    const [draft, setDraft] = useState("typed context");
    const sendAfterTranscript = useRef(false);
    const dictation = useDictation({
      serverId: "host",
      client: client as unknown as UseDictationOptions["client"],
      canConfirm: () => client.isConnected,
      onTranscript: (text) => {
        applyDictationTranscript(text, {
          value: draft,
          defaultSendBehavior: "interrupt",
          isAgentRunning: false,
          onQueue: undefined,
          onSubmit: (payload) => sent.push(payload.text),
          replaceText: setDraft,
          attachments: [],
          cwd: "/fixture",
          autoSend: sendAfterTranscript.current,
        });
        sendAfterTranscript.current = false;
      },
    });
    const { startDictation, cancelDictation, confirmDictation } = dictation;
    const onStart = useCallback(() => void startDictation(), [startDictation]);
    const onCancel = useCallback(() => void cancelDictation(), [cancelDictation]);
    const onAccept = useCallback(() => {
      sendAfterTranscript.current = false;
      void confirmDictation();
    }, [confirmDictation]);
    const onAcceptAndSend = useCallback(() => {
      sendAfterTranscript.current = true;
      void confirmDictation();
    }, [confirmDictation]);
    return (
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <button type="button" onClick={onStart}>
          Start dictation
        </button>
        <output aria-label="Draft">{draft}</output>
        <DictationOverlay
          volume={dictation.volume}
          duration={dictation.duration}
          isRecording={dictation.isRecording}
          isProcessing={dictation.isProcessing}
          status={dictation.status}
          onCancel={onCancel}
          onAccept={onAccept}
          onAcceptAndSend={onAcceptAndSend}
        />
      </>
    );
  }
  flushSync(() => root.render(<Composer />));
  dispose = () => {
    flushSync(() => root.unmount());
    container.remove();
  };
  return { client, sent, container };
}

test.each([1440, 390, 320])(
  "offline Send survives reconnect at %ipx with one complete transcript",
  async (width) => {
    await page.viewport(width, 750);
    const { client, sent, container } = renderComposer();
    await page.getByRole("button", { name: "Start dictation" }).click();
    flushSync(() => fixture.pcm("before"));
    await vi.waitFor(() => expect(client.chunks).toHaveLength(1));
    flushSync(() => client.setConnected(false));
    flushSync(() => fixture.pcm("during"));
    await page.getByRole("button", { name: "Insert and send" }).click();
    await expect.element(page.getByText("Reconnecting to host")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cancel recording" })).toBeEnabled();
    expect(client.finishes).toHaveLength(0);
    expect(sent).toHaveLength(0);
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    const waiting = page.getByText("Reconnecting to host").element().getBoundingClientRect();
    const cancel = page.getByRole("button", { name: "Cancel recording" }).element();
    const overlay = cancel.parentElement!.getBoundingClientRect();
    expect(waiting.top).toBeGreaterThanOrEqual(overlay.top);
    expect(waiting.bottom).toBeLessThanOrEqual(overlay.bottom);
    if (width === 390)
      await page.screenshot({
        path: "../../../../../output/dictation-reconnect-20261005/waiting-390.png",
      });
    flushSync(() => client.setConnected(true));
    expect(client.chunks).toHaveLength(1);
    flushSync(() => {
      fixture.state.sessions.host.serverInfo = freshAccess();
      for (const listener of fixture.listeners) listener();
    });
    await vi.waitFor(() =>
      expect(sent).toEqual(["typed context spoken before and during the outage"]),
    );
    const replayId = client.finishes[0];
    expect(client.finishes).toHaveLength(1);
    expect(
      client.chunks.filter((chunk) => chunk.id === replayId).map((chunk) => chunk.audio),
    ).toEqual(["before", "during"]);
    await expect.element(page.getByLabelText("Draft")).toHaveTextContent(sent[0]);
    await expect.element(page.getByText("Reconnecting to host")).not.toBeInTheDocument();
  },
);

test("Cancel remains available while waiting and discards the queued recording", async () => {
  await page.viewport(390, 750);
  const { client, sent } = renderComposer();
  await page.getByRole("button", { name: "Start dictation" }).click();
  flushSync(() => fixture.pcm("before"));
  flushSync(() => client.setConnected(false));
  await page.getByRole("button", { name: "Insert and send" }).click();
  await expect.element(page.getByText("Reconnecting to host")).toBeVisible();
  await page.getByRole("button", { name: "Cancel recording" }).click();
  await expect.element(page.getByText("Reconnecting to host")).not.toBeInTheDocument();
  flushSync(() => {
    client.setConnected(true);
    fixture.state.sessions.host.serverInfo = freshAccess();
    for (const listener of fixture.listeners) listener();
  });
  expect(client.finishes).toHaveLength(0);
  expect(sent).toHaveLength(0);
  await expect.element(page.getByLabelText("Draft")).toHaveTextContent("typed context");
});

test("offline Insert restores the complete text as a draft without sending a message", async () => {
  await page.viewport(390, 750);
  const { client, sent } = renderComposer();
  await page.getByRole("button", { name: "Start dictation" }).click();
  flushSync(() => fixture.pcm("before"));
  flushSync(() => client.setConnected(false));
  flushSync(() => fixture.pcm("during"));
  await page.getByRole("button", { name: "Insert transcript" }).click();
  await expect.element(page.getByText("Reconnecting to host")).toBeVisible();
  flushSync(() => {
    client.setConnected(true);
    fixture.state.sessions.host.serverInfo = freshAccess();
    for (const listener of fixture.listeners) listener();
  });
  await expect
    .element(page.getByLabelText("Draft"))
    .toHaveTextContent("typed context spoken before and during the outage");
  expect(sent).toHaveLength(0);
  expect(client.finishes).toHaveLength(1);
});

test("recording never pauses or restarts while speech buffers through the PC reconnect", async () => {
  await page.viewport(390, 750);
  const { client, sent } = renderComposer();
  await page.getByRole("button", { name: "Start dictation" }).click();
  flushSync(() => fixture.pcm("before"));
  await vi.waitFor(() => expect(client.chunks).toHaveLength(1));
  flushSync(() => client.setConnected(false));
  flushSync(() => fixture.pcm("during"));
  await expect.element(page.getByRole("button", { name: "Insert and send" })).toBeEnabled();
  expect(fixture.audio.start).toHaveBeenCalledTimes(1);
  expect(fixture.audio.stop).not.toHaveBeenCalled();
  flushSync(() => {
    client.setConnected(true);
    fixture.state.sessions.host.serverInfo = freshAccess();
    for (const listener of fixture.listeners) listener();
  });
  await vi.waitFor(() => expect(client.chunks).toHaveLength(3));
  expect(fixture.audio.start).toHaveBeenCalledTimes(1);
  expect(fixture.audio.stop).not.toHaveBeenCalled();
  await expect.element(page.getByRole("button", { name: "Insert and send" })).toBeEnabled();
  flushSync(() => fixture.pcm("after"));
  await page.getByRole("button", { name: "Insert and send" }).click();
  await vi.waitFor(() =>
    expect(sent).toEqual(["typed context spoken before during and after the outage"]),
  );
  expect(fixture.audio.stop).toHaveBeenCalledTimes(1);
  expect(client.finishes).toHaveLength(1);
  expect(
    client.chunks.filter((chunk) => chunk.id === client.finishes[0]).map((chunk) => chunk.audio),
  ).toEqual(["before", "during", "after"]);
});
