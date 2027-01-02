import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRecordingBackend } from "@/dictation/recording-backend";
import { flushRecordings, setRecordingBackend } from "@/dictation/recording-store";
import { useComposerDictation, useDictationSessions, type DictationComposer } from "./sessions";
import { DictationSessionsHost } from "./sessions-host";
import type { UseDictationResult } from "@/hooks/use-dictation.shared";

const fixture = vi.hoisted(() => ({
  state: { sessions: {} as Record<string, { serverInfo: unknown }> },
  clients: {} as Record<string, unknown>,
  start: vi.fn(),
  stop: vi.fn(),
  release: vi.fn(),
  acquire: vi.fn(),
  overlay: null as null | Record<string, unknown>,
  pcm: (_segment: string) => {},
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(() => null, {
    getState: () => fixture.state,
    subscribe: () => () => {},
  }),
}));
vi.mock("@/hooks/use-dictation-audio-source", () => ({
  useDictationAudioSource: (callbacks: { onPcmSegment: (segment: string) => void }) => {
    fixture.pcm = callbacks.onPcmSegment;
    return { start: fixture.start, stop: fixture.stop, volume: 0, isPaused: false };
  },
}));
vi.mock("@/features/file-previews/device-file-save/save", () => ({ saveFileToDevice: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("@/types/stream", () => ({
  generateMessageId: () => Math.random().toString(36).slice(2),
}));
vi.mock("@/audio/output-mute", () => ({
  outputMute: { isSupported: true, acquire: fixture.acquire },
}));
vi.mock("@/components/dictation-controls", () => ({
  DictationOverlay: (props: Record<string, unknown>) => {
    fixture.overlay = props;
    return <div data-testid="overlay" />;
  },
}));
vi.mock("@/contexts/toast-context", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/hooks/use-settings", () => ({
  useSettings: (select: (settings: unknown) => unknown) =>
    select({ muteAudioWhileDictating: true }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: (serverId: string) => fixture.clients[serverId] ?? null,
}));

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

let client: ReturnType<typeof makeClient>;
let root: ReturnType<typeof createRoot>;
let dom: JSDOM;
const views: Record<string, UseDictationResult> = {};

function composer(overrides: Partial<DictationComposer> = {}): DictationComposer {
  return {
    onScreen: true,
    receiveTranscript: vi.fn(),
    receivePartial: undefined,
    receiveError: vi.fn(),
    canStart: () => true,
    canConfirm: () => true,
    writeToDraft: vi.fn(),
    ...overrides,
  };
}

function Composer({ chat, value }: { chat: string; value: DictationComposer }) {
  views[chat] = useComposerDictation("host", chat, value);
  return null;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flushRecordings();
  });
}

async function render(...composers: Array<[string, DictationComposer]>) {
  act(() =>
    root.render(
      <>
        <DictationSessionsHost />
        {composers.map(([chat, value]) => (
          <Composer key={chat} chat={chat} value={value} />
        ))}
      </>,
    ),
  );
  await settle();
}

async function record(chat: string, segment: string) {
  await act(async () => views[chat].startDictation());
  await act(async () => fixture.pcm(segment));
  await settle();
}

const overlayShown = () => !!document.querySelector('[data-testid="overlay"]');

beforeEach(() => {
  dom = new JSDOM("<html><body></body></html>", { url: "https://fixture.test" });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.state = { sessions: { host: { serverInfo: voiceAllowed() } } };
  client = makeClient();
  fixture.clients = { host: client };
  fixture.start.mockReset().mockResolvedValue(undefined);
  fixture.stop.mockReset().mockResolvedValue(undefined);
  fixture.release.mockReset().mockResolvedValue(undefined);
  fixture.acquire.mockReset().mockReturnValue({ release: fixture.release });
  fixture.overlay = null;
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  setRecordingBackend(createRecordingBackend());
  useDictationSessions.setState({ targets: {}, results: {}, attached: {} });
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  act(() => root.unmount());
  await settle();
  dom.window.close();
  vi.unstubAllGlobals();
});

describe("dictation sessions", () => {
  it("keeps recording after the composer closes and writes the transcript to the draft", async () => {
    const chat = composer();
    await render(["a", chat]);
    await record("a", "AAAA");
    expect(overlayShown()).toBe(false);
    await render();
    await act(async () => fixture.pcm("BBBB"));
    expect(fixture.stop).not.toHaveBeenCalled();
    expect(overlayShown()).toBe(true);
    expect(fixture.overlay?.onAcceptAndSend).toBeUndefined();
    const accept = fixture.overlay!.onAccept as () => void;
    await act(async () => accept());
    await settle();
    expect(client.chunks).toEqual(["AAAA", "BBBB"]);
    expect(chat.writeToDraft).toHaveBeenCalledWith("kept words");
    expect(chat.receiveTranscript).not.toHaveBeenCalled();
    expect(await createRecordingBackend().list()).toEqual([]);
    expect(overlayShown()).toBe(false);
  });

  it("writes a chat's transcript to its own draft after its composer moves to another", async () => {
    const first = composer();
    const second = composer();
    const show = async (chat: string, value: DictationComposer) => {
      act(() =>
        root.render(
          <>
            <DictationSessionsHost />
            <Composer key="same" chat={chat} value={value} />
          </>,
        ),
      );
      await settle();
    };
    await show("a", first);
    await record("a", "AAAA");
    await show("b", second);
    const accept = fixture.overlay!.onAccept as () => void;
    await act(async () => accept());
    await settle();
    expect(first.writeToDraft).toHaveBeenCalledWith("kept words");
    expect(second.writeToDraft).not.toHaveBeenCalled();
    expect(second.receiveTranscript).not.toHaveBeenCalled();
  });

  it("stops and keeps the recording when its chat goes away with its draft", async () => {
    await render(["d", composer({ writeToDraft: undefined })]);
    await record("d", "AAAA");
    await render();
    await settle();
    expect(fixture.stop).toHaveBeenCalled();
    expect(fixture.overlay?.status).toEqual({ kind: "failed", kept: true });
    expect(fixture.overlay?.onRetry).toBeUndefined();
    expect(await createRecordingBackend().list()).toHaveLength(1);
  });

  it("keeps recording on a chat switch, muted, and refuses a second microphone", async () => {
    const first = composer();
    const second = composer();
    await render(["a", first], ["b", second]);
    await record("a", "AAAA");
    expect(fixture.acquire).toHaveBeenCalledTimes(1);
    await render(["a", { ...first, onScreen: false }], ["b", second]);
    expect(views.a.isRecording).toBe(true);
    expect(overlayShown()).toBe(true);
    await act(async () => views.b.startDictation());
    expect(fixture.start).toHaveBeenCalledTimes(1);
    expect(second.receiveError).toHaveBeenCalled();
    await act(async () => views.a.cancelDictation());
    await settle();
    expect(fixture.release).toHaveBeenCalledTimes(1);
  });

  it("offers a recording from before a reload, with no composer open, and never sends it", async () => {
    const backend = createRecordingBackend();
    await backend.append({ id: "1", serverId: "host", chatKey: "c", createdAt: 1 }, 0, "AAAA");
    await render();
    expect(overlayShown()).toBe(true);
    expect(fixture.overlay?.status).toEqual({ kind: "failed", kept: true });
    expect(fixture.overlay?.onRetry).toBeUndefined();
    expect(client.chunks).toEqual([]);
    const chat = composer();
    await render(["c", chat]);
    expect(overlayShown()).toBe(false);
    await act(async () => views.c.retryFailedDictation());
    await settle();
    expect(client.chunks).toEqual(["AAAA"]);
    expect(chat.receiveTranscript).toHaveBeenCalledWith("kept words");
    expect(await backend.list()).toEqual([]);
  });
});
