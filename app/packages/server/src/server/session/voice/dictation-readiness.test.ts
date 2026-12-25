import { EventEmitter } from "node:events";
import pino from "pino";
import { expect, test } from "vitest";
import { SessionDelivery } from "../owned-subscriptions/index.js";
import { VoiceSessions } from "./index.js";
import type { SpeechReadinessSnapshot, SpeechReadinessState } from "../../speech/speech-runtime.js";
import type { SessionOutboundMessage } from "../../messages.js";

const ready: SpeechReadinessState = {
  enabled: true,
  available: true,
  reasonCode: "ready",
  message: "Ready",
  retryable: false,
  missingModelIds: [],
};
const missingTts: SpeechReadinessState = {
  enabled: true,
  available: false,
  reasonCode: "models_missing",
  message: "Speech output model missing",
  retryable: true,
  missingModelIds: ["kokoro-en-v0_19"],
};

test.each([
  {
    name: "managed dictation with missing TTS",
    managed: true,
    allowed: true,
    mode: "dictation",
    dictation: ready,
    connections: 1,
  },
  {
    name: "disabled dictation",
    managed: true,
    allowed: true,
    mode: "dictation",
    dictation: { ...ready, enabled: false, available: false, reasonCode: "disabled" as const },
    connections: 0,
  },
  {
    name: "missing dictation service",
    managed: true,
    allowed: true,
    mode: "dictation",
    dictation: { ...ready, available: false, reasonCode: "stt_unavailable" as const },
    connections: 0,
  },
  {
    name: "unavailable guest owner",
    managed: true,
    allowed: false,
    mode: "dictation",
    dictation: ready,
    connections: 0,
  },
  {
    name: "unmanaged dictation keeps aggregate readiness",
    managed: false,
    allowed: true,
    mode: "dictation",
    dictation: ready,
    connections: 0,
  },
  {
    name: "realtime voice still requires TTS",
    managed: true,
    allowed: true,
    mode: "voice",
    dictation: ready,
    connections: 0,
  },
])("$name", async ({ managed, allowed, mode, dictation, connections }) => {
  let connected = 0;
  let closed = 0;
  const emitted: SessionOutboundMessage[] = [];
  const stt = {
    id: "amble",
    createSession() {
      return Object.assign(new EventEmitter(), {
        requiredSampleRate: 16000,
        async connect() {
          connected++;
        },
        appendPcm16() {},
        commit() {},
        clear() {},
        close() {
          closed++;
        },
      });
    },
  };
  const snapshot: SpeechReadinessSnapshot = {
    generatedAt: new Date().toISOString(),
    requiredLocalModelIds: ["kokoro-en-v0_19"],
    missingLocalModelIds: ["kokoro-en-v0_19"],
    download: { inProgress: false, error: null },
    realtimeVoice: missingTts,
    dictation,
    voiceFeature: missingTts,
  };
  const delivery = new SessionDelivery((_source, message) => emitted.push(message));
  const voice = new VoiceSessions(
    {
      sessionId: "readiness-fixture",
      logger: pino({ enabled: false }),
      stt,
      tts: null,
      dictation: { stt, getSpeechReadiness: () => snapshot },
      managedVoice: managed
        ? {
            allowed: () => allowed,
            status: () => ({ version: 1, usage: null, code: "VOICE_UNAVAILABLE" }),
            onRetire: () => () => {},
          }
        : undefined,
      host: {
        emit: (message) => emitted.push(message),
        async loadAgent() {
          throw new Error("No provider may start in readiness tests");
        },
        async reloadAgentSession() {
          throw new Error("No provider may start in readiness tests");
        },
        async sendSpokenInput() {
          throw new Error("No provider may start in readiness tests");
        },
        async interruptAgentIfRunning() {},
        hasActiveAgentRun: () => false,
      },
    },
    delivery,
    () => {},
  );
  const source = {};
  delivery.attach(source, true);
  const request =
    mode === "dictation"
      ? {
          type: "dictation_stream_start" as const,
          dictationId: "fixture",
          format: "audio/pcm;rate=16000;bits=16",
        }
      : {
          type: "set_voice_mode" as const,
          enabled: true,
          agentId: "11111111-1111-4111-8111-111111111111",
          requestId: "fixture",
        };
  try {
    await delivery.request(source, request, () => voice.handleMessage(request));
    expect(connected).toBe(connections);
    expect(
      emitted.some(
        (message) =>
          message.type === "dictation_stream_error" || message.type === "set_voice_mode_response",
      ),
    ).toBe(connections === 0);
  } finally {
    voice.dispose();
    await delivery.close();
  }
  expect(closed).toBe(connections);
});
