// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: use Amble in product-facing text; retain compatibility identifiers.
import { readAmbleEnv } from "../../../../utils/amble-env.js";
import { availableParallelism } from "node:os";
import pino from "pino";

import type { StreamingTranscriptionSession } from "../../speech-provider.js";
import type { TurnDetectionSession } from "../../turn-detection-provider.js";
import { getLocalSpeechModelDir, type LocalSttModelId, type LocalTtsModelId } from "./models.js";
import { getLocalSttEngine } from "./sherpa/model-catalog.js";
import { SherpaOfflineRecognizerEngine } from "./sherpa/sherpa-offline-recognizer.js";
import { SherpaOnnxParakeetSTT } from "./sherpa/sherpa-parakeet-stt.js";
import { SherpaParakeetRealtimeTranscriptionSession } from "./sherpa/sherpa-parakeet-realtime-session.js";
import {
  createLocalKokoroTTS,
  isCleanKokoroModelReady,
  type KokoroModelId,
  type KokoroTTS,
} from "./kokoro/index.js";
import {
  ensureSileroVadModel,
  SherpaSileroTurnDetectionProvider,
} from "./sherpa/silero-vad-provider.js";
import { enterSherpaModelsDir } from "./worker-paths.js";
import type {
  LocalSpeechWorkerConfig,
  LocalSpeechWorkerRequest,
  LocalSpeechWorkerToParentMessage,
} from "./worker-protocol.js";
import { bufferToWorkerBytes, workerBytesToBuffer } from "./worker-bytes.js";

process.title = "Amble Voice";

type LocalSttEngine = SherpaOfflineRecognizerEngine;

const logger = pino({
  level: readAmbleEnv(process.env, "LOG_LEVEL") ?? "info",
}).child({ module: "speech", component: "local-worker" });

const sttEngines = new Map<string, LocalSttEngine>();
const sttProviders = new Map<string, SherpaOnnxParakeetSTT>();
const ttsProviders = new Map<string, KokoroTTS>();
const sessions = new Map<string, StreamingTranscriptionSession | TurnDetectionSession>();
const unsubscribeBySessionId = new Map<string, Array<() => void>>();
let ipcClosing = false;

function sendToParent(message: LocalSpeechWorkerToParentMessage): void {
  if (ipcClosing || !process.connected || !process.send) {
    return;
  }
  try {
    process.send(message, (error) => {
      if (error) {
        ipcClosing = true;
      }
    });
  } catch {
    ipcClosing = true;
  }
}

function sttModelId(
  config: LocalSpeechWorkerConfig,
  model: "voice" | "dictation",
): LocalSttModelId {
  return (model === "voice" ? config.voiceSttModel : config.dictationSttModel) as LocalSttModelId;
}

function ttsModelId(config: LocalSpeechWorkerConfig): LocalTtsModelId {
  return config.voiceTtsModel as LocalTtsModelId;
}

function sttEngineKey(config: LocalSpeechWorkerConfig, modelId: LocalSttModelId): string {
  return `${config.modelsDir}:${modelId}`;
}

function ttsKey(config: LocalSpeechWorkerConfig): string {
  return [
    config.modelsDir,
    config.voiceTtsModel,
    config.voiceTtsSpeakerId ?? 0,
    config.voiceTtsSpeed ?? 1,
  ].join(":");
}

// The recognizer was pinned to 2 threads on every machine. Parakeet decodes
// faster with more, up to about 4; leave the rest of the cores to the app.
const DICTATION_STT_THREADS = (() => {
  const configured = Number.parseInt(readAmbleEnv(process.env, "STT_THREADS") ?? "", 10);
  if (Number.isFinite(configured) && configured > 0) return configured;
  return Math.min(4, Math.max(2, Math.floor(availableParallelism() / 2)));
})();

function getSttEngine(
  config: LocalSpeechWorkerConfig,
  model: "voice" | "dictation",
): LocalSttEngine {
  const modelId = sttModelId(config, model);
  const key = sttEngineKey(config, modelId);
  const existing = sttEngines.get(key);
  if (existing) {
    return existing;
  }
  const modelDir = enterSherpaModelsDir(
    config.modelsDir,
    getLocalSpeechModelDir(config.modelsDir, modelId),
  );
  const created = new SherpaOfflineRecognizerEngine(
    {
      modelDir,
      engine: getLocalSttEngine(modelId),
      catalogId: modelId,
      numThreads: DICTATION_STT_THREADS,
      debug: 0,
    },
    logger,
  );
  sttEngines.set(key, created);
  return created;
}

function getSttProvider(
  config: LocalSpeechWorkerConfig,
  model: "voice" | "dictation",
): SherpaOnnxParakeetSTT {
  const modelId = sttModelId(config, model);
  const key = sttEngineKey(config, modelId);
  const existing = sttProviders.get(key);
  if (existing) {
    return existing;
  }
  const created = new SherpaOnnxParakeetSTT({ engine: getSttEngine(config, model) }, logger);
  sttProviders.set(key, created);
  return created;
}

/** The model every install already has; a newly selectable model falls back to it. */
const KOKORO_FALLBACK_MODEL: KokoroModelId = "kokoro-en-v0_19";

async function getTtsProvider(config: LocalSpeechWorkerConfig): Promise<KokoroTTS> {
  const key = ttsKey(config);
  const existing = ttsProviders.get(key);
  if (existing) {
    return existing;
  }
  const selected = ttsModelId(config);
  let preset: KokoroModelId = selected;
  let modelDir = getLocalSpeechModelDir(config.modelsDir, selected);
  let speakerId = config.voiceTtsSpeakerId;
  // Readiness hashes the model once per process, so the always-installed default skips the check
  // and keeps its first-utterance latency. A newer model that was never downloaded falls back to
  // the shipped voice instead of failing the utterance.
  if (selected !== KOKORO_FALLBACK_MODEL) {
    const fallbackDir = getLocalSpeechModelDir(config.modelsDir, KOKORO_FALLBACK_MODEL);
    const selectedReady = await isCleanKokoroModelReady(modelDir, selected);
    if (!selectedReady && (await isCleanKokoroModelReady(fallbackDir, KOKORO_FALLBACK_MODEL))) {
      logger.warn(
        { modelId: selected },
        "Selected voice model is not installed; speaking with the shipped Kokoro model",
      );
      preset = KOKORO_FALLBACK_MODEL;
      modelDir = fallbackDir;
      // The saved speaker id belongs to the selected model's voice list.
      speakerId = undefined;
    }
  }
  const created = createLocalKokoroTTS({
    preset,
    modelDir,
    speakerId,
    speed: config.voiceTtsSpeed,
    modelsDir: config.modelsDir,
  });
  ttsProviders.set(key, created);
  return created;
}

function cleanupSession(sessionId: string): void {
  const unsubscribe = unsubscribeBySessionId.get(sessionId);
  if (unsubscribe) {
    for (const fn of unsubscribe) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }
  unsubscribeBySessionId.delete(sessionId);
  const session = sessions.get(sessionId);
  sessions.delete(sessionId);
  try {
    session?.close();
  } catch {
    // ignore
  }
}

function trackTranscriptionSession(
  sessionId: string,
  session: StreamingTranscriptionSession,
): void {
  session.on("committed", (payload) => {
    sendToParent({ type: "session.committed", sessionId, payload });
  });
  session.on("transcript", (payload) => {
    sendToParent({ type: "session.transcript", sessionId, payload });
  });
  session.on("error", (err) => {
    sendToParent({
      type: "session.error",
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
  unsubscribeBySessionId.set(sessionId, []);
}

function trackTurnDetectionSession(sessionId: string, session: TurnDetectionSession): void {
  session.on("speech_started", () => {
    sendToParent({ type: "session.speech_started", sessionId });
  });
  session.on("speech_stopped", () => {
    sendToParent({ type: "session.speech_stopped", sessionId });
  });
  session.on("error", (err) => {
    sendToParent({
      type: "session.error",
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
  unsubscribeBySessionId.set(sessionId, []);
}

async function createSession(
  message: Extract<LocalSpeechWorkerRequest, { type: "session.create" }>,
) {
  cleanupSession(message.sessionId);
  if (message.kind === "vad") {
    let vadModelPath: string | undefined;
    try {
      vadModelPath = enterSherpaModelsDir(
        message.config.modelsDir,
        await ensureSileroVadModel(message.config.modelsDir, logger),
      );
    } catch (err) {
      logger.warn({ err }, "Failed to provision Silero VAD model, falling back to bundled");
    }
    const provider = new SherpaSileroTurnDetectionProvider({ modelPath: vadModelPath }, logger);
    const session = provider.createSession({ logger });
    trackTurnDetectionSession(message.sessionId, session);
    await session.connect();
    sessions.set(message.sessionId, session);
    return { requiredSampleRate: session.requiredSampleRate };
  }

  const model = message.kind === "voiceStt" ? "voice" : "dictation";
  const engine = getSttEngine(message.config, model);
  const session =
    message.kind === "voiceStt"
      ? getSttProvider(message.config, "voice").createSession({ logger })
      : new SherpaParakeetRealtimeTranscriptionSession({ engine });
  trackTranscriptionSession(message.sessionId, session);
  await session.connect();
  sessions.set(message.sessionId, session);
  return { requiredSampleRate: session.requiredSampleRate };
}

function sendOk(requestId: string, result?: unknown): void {
  sendToParent({ type: "response", requestId, ok: true, result });
}

type LocalSpeechWorkerSessionRequest = Extract<
  LocalSpeechWorkerRequest,
  {
    type:
      | "session.append"
      | "session.commit"
      | "session.clear"
      | "session.flush"
      | "session.reset"
      | "session.close";
  }
>;

function handleSessionRequest(message: LocalSpeechWorkerSessionRequest): void {
  if (message.type === "session.close") {
    cleanupSession(message.sessionId);
    sendOk(message.requestId);
    return;
  }

  const session = sessions.get(message.sessionId);
  switch (message.type) {
    case "session.append":
      session?.appendPcm16(workerBytesToBuffer(message.audio));
      break;
    case "session.commit":
      if (session && "commit" in session) {
        session.commit();
      }
      break;
    case "session.clear":
      if (session && "clear" in session) {
        session.clear();
      }
      break;
    case "session.flush":
      if (session && "flush" in session) {
        session.flush();
      }
      break;
    case "session.reset":
      if (session && "reset" in session) {
        session.reset();
      }
      break;
  }
  sendOk(message.requestId);
}

async function handleRequest(message: LocalSpeechWorkerRequest): Promise<void> {
  if (message.type === "tts.synthesize") {
    const result = await (
      await getTtsProvider(message.config)
    ).synthesizeSpeech(message.text, message.voice);
    const chunks: Buffer[] = [];
    for await (const chunk of result.stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    sendOk(message.requestId, {
      audio: bufferToWorkerBytes(Buffer.concat(chunks)),
      format: result.format,
    });
    return;
  }

  if (message.type === "stt.transcribe") {
    const result = await getSttProvider(message.config, message.model).transcribeAudio(
      workerBytesToBuffer(message.audio),
      message.format,
    );
    sendOk(message.requestId, result);
    return;
  }

  if (message.type === "stt.warmup") {
    const startedAt = Date.now();
    const engine = getSttEngine(message.config, message.model);
    const loadedMs = Date.now() - startedAt;
    // The first decode allocates runtime buffers; do it now on silence.
    const stream = engine.createStream();
    try {
      engine.acceptWaveform(stream, engine.sampleRate, new Float32Array(engine.sampleRate / 2));
      engine.recognizer.decode(stream);
    } finally {
      try {
        stream.free?.();
      } catch {
        // ignore
      }
    }
    logger.info(
      { model: message.model, loadedMs, totalMs: Date.now() - startedAt },
      "Local STT warmed up",
    );
    sendOk(message.requestId);
    return;
  }

  if (message.type === "session.create") {
    const result = await createSession(message);
    sendOk(message.requestId, result);
    return;
  }

  handleSessionRequest(message);
}

process.on("message", (message: LocalSpeechWorkerRequest) => {
  void handleRequest(message).catch((error: unknown) => {
    sendToParent({
      type: "response",
      requestId: message.requestId,
      ok: false,
      error: error instanceof Error ? error.message : "Local speech worker request failed",
    });
  });
});

process.once("disconnect", () => {
  ipcClosing = true;
  for (const sessionId of Array.from(sessions.keys())) {
    cleanupSession(sessionId);
  }
  for (const tts of ttsProviders.values()) {
    try {
      tts.free();
    } catch {
      // ignore
    }
  }
  for (const engine of sttEngines.values()) {
    engine.free();
  }
});
