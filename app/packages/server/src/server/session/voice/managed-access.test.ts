import { EventEmitter } from "node:events";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { SessionDelivery } from "../owned-subscriptions/index.js";
import { VoiceSessions } from "./index.js";
import type { SessionInboundMessage } from "../../messages.js";

function fixture() {
  let allowed = false;
  let retired: (() => void) | undefined;
  const streams: Array<EventEmitter & { close: ReturnType<typeof vi.fn> }> = [];
  const createSession = vi.fn(() => {
    const stream = Object.assign(new EventEmitter(), {
      requiredSampleRate: 16000,
      connect: vi.fn().mockResolvedValue(undefined),
      appendPcm16: vi.fn(),
      commit: vi.fn(),
      clear: vi.fn(),
      close: vi.fn(),
    });
    streams.push(stream);
    return stream;
  });
  const emit = vi.fn();
  // A refusal is delivered to the requesting source, not through the shared session emitter.
  const sent: unknown[] = [];
  const delivery = new SessionDelivery((_source, message) => {
    sent.push(message);
  });
  const prepare = vi.fn(async () => allowed);
  const releaseDemand = vi.fn();
  const trackDemand = vi.fn(() => releaseDemand);
  const voice = new VoiceSessions(
    {
      sessionId: "voice-policy-fixture",
      logger: pino({ enabled: false }),
      managedVoice: {
        prepare,
        trackDemand,
        allowed: () => allowed,
        status: () => ({ version: 1, usage: null, code: "VOICE_AUTH_REQUIRED" }),
        onRetire(listener) {
          retired = listener;
          return () => {
            retired = undefined;
          };
        },
      },
      host: {
        emit,
        loadAgent: vi.fn(),
        reloadAgentSession: vi.fn(),
        sendSpokenInput: vi.fn(),
        interruptAgentIfRunning: vi.fn(),
        hasActiveAgentRun: () => false,
      },
      stt: { id: "amble", createSession },
      tts: null,
      dictation: { stt: { id: "amble", createSession } },
    },
    delivery,
    () => {},
  );
  return {
    voice,
    delivery,
    createSession,
    emit,
    sent,
    streams,
    prepare,
    trackDemand,
    releaseDemand,
    allow() {
      allowed = true;
    },
    deny() {
      allowed = false;
    },
    revoke() {
      allowed = false;
      retired?.();
    },
  };
}

test("first input and queued chunks wait for fresh admission, with source-owned demand", async () => {
  const f = fixture();
  f.allow();
  let admit!: (allowed: boolean) => void;
  f.prepare.mockReturnValueOnce(
    new Promise<boolean>((resolve) => {
      admit = resolve;
    }),
  );
  const source = {};
  f.delivery.attach(source, true);
  const start = {
    type: "dictation_stream_start" as const,
    dictationId: "fresh",
    format: "audio/pcm;rate=16000;bits=16",
  };
  const chunk = {
    type: "dictation_stream_chunk" as const,
    dictationId: "fresh",
    seq: 0,
    audio: "AAAAAA==",
    format: start.format,
  };
  const started = f.delivery.request(source, start, () => f.voice.handleMessage(start));
  const queued = f.delivery.request(source, chunk, () => f.voice.handleMessage(chunk));
  await Promise.resolve();
  await Promise.resolve();
  expect(f.prepare).toHaveBeenCalledTimes(1);
  expect(f.createSession).not.toHaveBeenCalled();
  expect(f.trackDemand).toHaveBeenCalledTimes(1);
  admit(true);
  await Promise.all([started, queued]);
  expect(f.createSession).toHaveBeenCalledTimes(1);
  await f.delivery.detach(source);
  expect(f.releaseDemand).toHaveBeenCalledTimes(1);
  f.voice.dispose();
});

test("a source created by a non-input message cannot bypass first-input admission", async () => {
  const f = fixture();
  f.allow();
  let admit!: (allowed: boolean) => void;
  f.prepare.mockReturnValueOnce(
    new Promise<boolean>((resolve) => {
      admit = resolve;
    }),
  );
  const source = {};
  f.delivery.attach(source, true);
  const played = { type: "audio_played" as const, id: "unknown" };
  const start = {
    type: "dictation_stream_start" as const,
    dictationId: "after-played",
    format: "audio/pcm;rate=16000;bits=16",
  };
  const control = f.delivery.request(source, played, () => f.voice.handleMessage(played));
  const starting = f.delivery.request(source, start, () => f.voice.handleMessage(start));
  await Promise.resolve();
  await Promise.resolve();
  expect(f.prepare).toHaveBeenCalledTimes(1);
  expect(f.createSession).not.toHaveBeenCalled();
  admit(true);
  await Promise.all([control, starting]);
  expect(f.createSession).toHaveBeenCalledTimes(1);
  await f.delivery.detach(source);
  expect(f.releaseDemand).toHaveBeenCalledTimes(1);
  f.voice.dispose();
});

test("revoked first-input admission never starts speech and releases demand", async () => {
  const f = fixture();
  f.allow();
  f.prepare.mockImplementationOnce(async () => {
    f.deny();
    return false;
  });
  const source = {};
  f.delivery.attach(source, true);
  const message = {
    type: "dictation_stream_start" as const,
    dictationId: "denied",
    format: "audio/pcm;rate=16000;bits=16",
  };
  await f.delivery.request(source, message, () => f.voice.handleMessage(message));
  await Promise.resolve();
  expect(f.createSession).not.toHaveBeenCalled();
  expect(JSON.stringify(f.sent)).toContain("VOICE_AUTH_REQUIRED");
  expect(f.releaseDemand).toHaveBeenCalledTimes(1);
  f.voice.dispose();
});

test("disconnect while first-input admission is pending cannot start speech later", async () => {
  const f = fixture();
  f.allow();
  let admit!: (allowed: boolean) => void;
  f.prepare.mockReturnValueOnce(
    new Promise<boolean>((resolve) => {
      admit = resolve;
    }),
  );
  const source = {};
  f.delivery.attach(source, true);
  const message = {
    type: "dictation_stream_start" as const,
    dictationId: "retired",
    format: "audio/pcm;rate=16000;bits=16",
  };
  const starting = f.delivery.request(source, message, () => f.voice.handleMessage(message));
  await Promise.resolve();
  await Promise.resolve();
  const detached = f.delivery.detach(source);
  admit(true);
  await Promise.all([starting, detached]);
  expect(f.createSession).not.toHaveBeenCalled();
  expect(f.releaseDemand).toHaveBeenCalledTimes(1);
  f.voice.dispose();
});
test("every audio input RPC is denied before speech or per-source work starts", async () => {
  const f = fixture();
  const source = {};
  f.delivery.attach(source, true);
  const requests = [
    { type: "set_voice_mode", enabled: true, agentId: "agent", requestId: "request" },
    { type: "dictation_stream_start", dictationId: "d", format: "audio/pcm;rate=16000;bits=16" },
    {
      type: "dictation_stream_chunk",
      dictationId: "d",
      seq: 0,
      audio: "AAAA",
      format: "audio/pcm;rate=16000;bits=16",
    },
    { type: "dictation_stream_finish", dictationId: "d", finalSeq: 0 },
    { type: "voice_audio_chunk", audio: "AAAA", format: "audio/pcm;rate=16000;bits=16" },
  ] as SessionInboundMessage[];
  for (const message of requests)
    await f.delivery.request(source, message, () =>
      f.voice.handleMessage(message as Parameters<VoiceSessions["handleMessage"]>[0]),
    );
  expect(f.createSession).not.toHaveBeenCalled();
  expect(f.voice.hasDemand).toBe(false);
  expect(f.sent).toHaveLength(requests.length);
  expect(JSON.stringify(f.sent)).toContain("VOICE_AUTH_REQUIRED");
  f.voice.dispose();
  await f.delivery.close();
});
test("revocation synchronously cancels every socket's active stream", async () => {
  const f = fixture();
  f.allow();
  for (const dictationId of ["first", "second"]) {
    const source = {};
    f.delivery.attach(source, true);
    const message = {
      type: "dictation_stream_start" as const,
      dictationId,
      format: "audio/pcm;rate=16000;bits=16",
    };
    await f.delivery.request(source, message, () => f.voice.handleMessage(message));
  }
  expect(f.streams).toHaveLength(2);
  f.revoke();
  for (const stream of f.streams) expect(stream.close).toHaveBeenCalled();
  await f.delivery.close();
  expect(f.voice.hasDemand).toBe(false);
  f.voice.dispose();
});
