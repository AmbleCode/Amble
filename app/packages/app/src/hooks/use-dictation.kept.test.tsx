import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveDictationDraft } from "@/composer/input/use-live-dictation-draft";
import { takeKeptRecording } from "@/dictation/kept-recordings";
import { useDictation } from "./use-dictation";
import type { UseDictationOptions, UseDictationResult } from "./use-dictation.shared";

const fixture = vi.hoisted(() => ({
  state: { sessions: {} as Record<string, { serverInfo: unknown }> },
  listeners: new Set<() => void>(),
  start: vi.fn(),
  stop: vi.fn(),
  save: vi.fn(),
  pcm: (_segment: string) => {},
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
  useDictationAudioSource: (callbacks: { onPcmSegment: (segment: string) => void }) => {
    fixture.pcm = callbacks.onPcmSegment;
    return { start: fixture.start, stop: fixture.stop, volume: 0, isPaused: false };
  },
}));
vi.mock("@/features/file-previews/device-file-save/save", () => ({
  saveFileToDevice: fixture.save,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));

function voiceAllowed() {
  return {
    capabilities: {
      ambleVoice: {
        version: 1,
        code: "ready",
        usage: {
          tier: "guest",
          remainingMs: 300000,
          allowed: true,
          maxAudioMs: 120000,
          expiresAt: new Date(Date.now() + 90000).toISOString(),
          resetAt: new Date(Date.now() + 86400000).toISOString(),
        },
      },
    },
  };
}

function makeClient() {
  const listeners = new Set<(next: { status: string }) => void>();
  const messages = new Set<(message: unknown) => void>();
  const client = {
    isConnected: true,
    chunks: [] as string[],
    on: () => () => {},
    subscribeRawMessages: (handler: (message: unknown) => void) => {
      messages.add(handler);
      return () => messages.delete(handler);
    },
    subscribeConnectionStatus: (listener: (next: { status: string }) => void) => {
      listeners.add(listener);
      listener({ status: client.isConnected ? "connected" : "disconnected" });
      return () => listeners.delete(listener);
    },
    setConnected(connected: boolean) {
      client.isConnected = connected;
      for (const listener of listeners)
        listener({ status: connected ? "connected" : "disconnected" });
    },
    startDictationStream: vi.fn().mockResolvedValue(undefined),
    sendDictationStreamChunk(dictationId: string, seq: number, audio: string) {
      client.chunks.push(audio);
      for (const handler of messages)
        handler({ type: "dictation_stream_ack", payload: { dictationId, ackSeq: seq } });
    },
    finishDictationStream: vi.fn(async (dictationId: string) => ({
      dictationId,
      text: "kept words",
    })),
    cancelDictationStream: vi.fn(),
  };
  return client;
}

let api: UseDictationResult;
let client: ReturnType<typeof makeClient>;
let transcript: ReturnType<typeof vi.fn<UseDictationOptions["onTranscript"]>>;
let root: ReturnType<typeof createRoot> | null;
let dom: JSDOM;

function Harness({
  serverId,
  chat,
  hostClient,
}: {
  serverId: string;
  chat: string;
  hostClient: unknown;
}) {
  api = useDictation({
    serverId,
    client: hostClient as UseDictationOptions["client"],
    recordingKey: chat,
    onTranscript: transcript,
  });
  return null;
}

function mount(serverId = "host", chat = "chat", hostClient: unknown = client) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  act(() => root!.render(<Harness serverId={serverId} chat={chat} hostClient={hostClient} />));
}

function unmount() {
  act(() => root!.unmount());
  root = null;
}

async function record(...segments: string[]) {
  await act(async () => api.startDictation());
  await act(async () => {
    for (const segment of segments) fixture.pcm(segment);
  });
}

beforeEach(() => {
  dom = new JSDOM("<html><body></body></html>", { url: "https://fixture.test" });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.state = {
    sessions: { host: { serverInfo: voiceAllowed() }, other: { serverInfo: voiceAllowed() } },
  };
  fixture.listeners.clear();
  fixture.start.mockReset().mockResolvedValue(undefined);
  fixture.stop.mockReset().mockResolvedValue(undefined);
  fixture.save.mockReset().mockResolvedValue("browser");
  transcript = vi.fn();
  client = makeClient();
  root = null;
});
afterEach(() => {
  if (root) unmount();
  takeKeptRecording("host\nchat");
  dom.window.close();
  vi.unstubAllGlobals();
});

let draft: ReturnType<typeof useLiveDictationDraft>;
let text: string;

function DraftHarness({ recording }: { recording: boolean }) {
  draft = useLiveDictationDraft({
    enabled: true,
    getDraft: () => text,
    replaceText: (next) => {
      text = next;
    },
    isDictating: recording,
    isProcessing: false,
    status: recording ? "recording" : "idle",
    messages: { started: "", done: () => "", failedKept: "", failedNothing: "" },
    resumeKey: "host\nchat",
  });
  return null;
}

describe("kept dictation recordings", () => {
  it("leaves live words in the draft and lets the retried transcript replace them", () => {
    const container = document.createElement("div");
    root = createRoot(container);
    text = "Note:";
    act(() => root!.render(<DraftHarness recording />));
    act(() => draft.onPartialTranscript("kept wor"));
    unmount();
    expect(text).toBe("Note: kept wor");
    root = createRoot(container);
    act(() => root!.render(<DraftHarness recording={false} />));
    expect(draft.settle("kept words")).toBe("Note:");
  });

  it("returns a recording to its chat and sends it only when retried", async () => {
    mount();
    await record("AAAA");
    unmount();
    const sentBefore = client.chunks.length;
    mount();
    expect(api.status).toEqual({ kind: "failed", kept: true });
    expect(client.chunks).toHaveLength(sentBefore);
    await act(async () => api.retryFailedDictation());
    expect(client.chunks.slice(sentBefore)).toEqual(["AAAA"]);
    expect(transcript).toHaveBeenCalledWith("kept words", expect.anything());
    unmount();
    mount();
    expect(api.status.kind).toBe("idle");
  });

  it("keeps audio that arrives while the microphone closes", async () => {
    mount();
    await record("AAAA");
    unmount();
    fixture.pcm("BBBB");
    expect(takeKeptRecording("host\nchat")).toEqual(["AAAA", "BBBB"]);
  });

  it("never offers or sends a recording to another computer or chat", async () => {
    mount();
    await record("AAAA");
    const other = makeClient();
    mount("other", "chat", other);
    expect(api.status.kind).toBe("idle");
    mount("other", "another chat", other);
    expect(api.status.kind).toBe("idle");
    expect(other.chunks).toEqual([]);
    mount();
    expect(api.status).toEqual({ kind: "failed", kept: true });
    expect(other.chunks).toEqual([]);
  });

  it("does not record over a recording that is waiting for a decision", async () => {
    mount();
    await record("AAAA");
    unmount();
    mount();
    await act(async () => api.startDictation());
    expect(fixture.start).toHaveBeenCalledTimes(1);
    expect(api.canSaveRecording).toBe(true);
    await act(async () => api.discardFailedDictation());
    await act(async () => api.startDictation());
    expect(fixture.start).toHaveBeenCalledTimes(2);
  });

  it("keeps the recording when voice access is lost", async () => {
    mount();
    await record("AAAA");
    await act(async () => {
      fixture.state.sessions.host.serverInfo = {};
      for (const listener of fixture.listeners) listener();
    });
    expect(api.status).toEqual({ kind: "failed", kept: true });
    expect(api.isRecording).toBe(false);
    expect(fixture.stop).toHaveBeenCalled();
  });

  it("records while the computer is unreachable and saves a WAV file", async () => {
    mount();
    await act(async () => client.setConnected(false));
    await record("AAAA");
    expect(api.isRecording).toBe(true);
    await act(async () => {
      void api.confirmDictation();
    });
    expect(api.status.kind).toBe("waiting");
    expect(client.chunks).toEqual([]);
    await act(async () => api.saveRecording());
    const [bytes, name] = fixture.save.mock.calls[0];
    expect(name).toMatch(/^dictation-.*\.wav$/);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF");
    expect(bytes.byteLength).toBe(44 + 3);

    await act(async () => {
      client.setConnected(true);
      fixture.state.sessions.host.serverInfo = voiceAllowed();
      for (const listener of fixture.listeners) listener();
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(client.chunks).toEqual(["AAAA"]);
    expect(transcript).toHaveBeenCalledWith("kept words", expect.anything());
  });
});
