// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";

import { readAmbleEnv } from "../../../../utils/amble-env.js";

import type { PaseoSpeechConfig } from "../../../bootstrap.js";
import type { SpeechToTextProvider, TextToSpeechProvider } from "../../speech-provider.js";
import type { RequestedSpeechProviders } from "../../speech-types.js";
import type { TurnDetectionProvider } from "../../turn-detection-provider.js";
import {
  DEFAULT_LOCAL_STT_MODEL,
  DEFAULT_LOCAL_TTS_MODEL,
  LocalSttModelIdSchema,
  LocalTtsModelIdSchema,
  type LocalSpeechModelId,
  type LocalSttModelId,
  type LocalTtsModelId,
} from "./models.js";
import {
  LocalSpeechWorkerClient,
  WorkerBackedSpeechToTextProvider,
  WorkerBackedTextToSpeechProvider,
  WorkerBackedTurnDetectionProvider,
} from "./worker-client.js";

interface ResolvedLocalModels {
  dictationLocalSttModel: LocalSttModelId;
  voiceLocalSttModel: LocalSttModelId;
  voiceLocalTtsModel: LocalTtsModelId;
}

interface LocalSpeechAvailability {
  configured: boolean;
  modelsDir: string | null;
}

export interface InitializedLocalSpeech {
  turnDetectionService: TurnDetectionProvider | null;
  sttService: SpeechToTextProvider | null;
  ttsService: TextToSpeechProvider | null;
  dictationSttService: SpeechToTextProvider | null;
  localVoiceTtsProvider: TextToSpeechProvider | null;
  /** Local Kokoro for bot read-aloud; built whenever local speech is configured. */
  localReadAloudTtsProvider: TextToSpeechProvider | null;
  localModelConfig: {
    modelsDir: string;
    defaultModelIds: LocalSpeechModelId[];
    /** Local models dictation needs; empty when dictation uses another provider. */
    dictationModelIds?: LocalSpeechModelId[];
    /** Local models realtime voice needs; empty for features using another provider. */
    voiceModelIds?: LocalSpeechModelId[];
  } | null;
  availability: LocalSpeechAvailability;
  cleanup: () => void;
}

function resolveConfiguredLocalModels(speechConfig: PaseoSpeechConfig | null): ResolvedLocalModels {
  return {
    dictationLocalSttModel: LocalSttModelIdSchema.parse(
      speechConfig?.local?.models.dictationStt ?? DEFAULT_LOCAL_STT_MODEL,
    ),
    voiceLocalSttModel: LocalSttModelIdSchema.parse(
      speechConfig?.local?.models.voiceStt ?? DEFAULT_LOCAL_STT_MODEL,
    ),
    voiceLocalTtsModel: LocalTtsModelIdSchema.parse(
      speechConfig?.local?.models.voiceTts ?? DEFAULT_LOCAL_TTS_MODEL,
    ),
  };
}

// A worker idle this long is shut down to free the model's memory. Dictation is
// used in bursts, and a cold start (process fork, model load) costs far more
// than the memory, so keep it loaded longer when local dictation is enabled.
const DICTATION_WORKER_IDLE_TTL_MS = 30 * 60 * 1000;
const DICTATION_WARMUP_DELAY_MS = 3000;

function resolveDictationIdleTtlMs(): number {
  const minutes = Number.parseFloat(readAmbleEnv(process.env, "STT_IDLE_MINUTES") ?? "");
  return Number.isFinite(minutes) && minutes > 0
    ? minutes * 60 * 1000
    : DICTATION_WORKER_IDLE_TTL_MS;
}

function dictationWorkerOptions(providers: RequestedSpeechProviders): { idleTtlMs?: number } {
  return isLocalProviderEnabled(providers.dictationStt)
    ? { idleTtlMs: resolveDictationIdleTtlMs() }
    : {};
}

// Load the dictation model in the background shortly after startup so the
// first dictation does not wait for it. STT_WARMUP=0 turns this off.
// Returns what cancels a warm-up that has not started.
function scheduleDictationWarmup(
  workerClient: LocalSpeechWorkerClient | null,
  dictationSttService: SpeechToTextProvider | null,
  logger: Logger,
): () => void {
  if (!workerClient || !dictationSttService || readAmbleEnv(process.env, "STT_WARMUP") === "0") {
    return () => undefined;
  }
  const timer = setTimeout(() => {
    workerClient.warmupDictationStt().catch((err: unknown) => {
      // Usually the model is not downloaded yet; the first dictation loads it.
      logger.debug({ err }, "Local dictation warm-up skipped");
    });
  }, DICTATION_WARMUP_DELAY_MS);
  timer.unref?.();
  return () => clearTimeout(timer);
}

export function getLocalSpeechAvailability(
  speechConfig: PaseoSpeechConfig | null,
): LocalSpeechAvailability {
  const localConfig = speechConfig?.local ?? null;
  return {
    configured: Boolean(localConfig),
    modelsDir: localConfig?.modelsDir ?? null,
  };
}

function computeRequiredLocalModelIds(params: {
  providers: RequestedSpeechProviders;
  models: ResolvedLocalModels;
  /** True when the voice input override transcribes with the local dictation model. */
  voiceSttUsesLocalDictation?: boolean;
}): {
  dictation: LocalSpeechModelId[];
  voice: LocalSpeechModelId[];
  all: LocalSpeechModelId[];
} {
  const dictation: LocalSpeechModelId[] = [];
  if (
    params.providers.dictationStt.enabled !== false &&
    params.providers.dictationStt.provider === "local"
  ) {
    dictation.push(params.models.dictationLocalSttModel);
  }
  const voice: LocalSpeechModelId[] = [];
  if (
    params.providers.voiceStt.enabled !== false &&
    params.providers.voiceStt.provider === "local"
  ) {
    voice.push(params.models.voiceLocalSttModel);
  }
  if (
    params.voiceSttUsesLocalDictation &&
    params.providers.dictationStt.enabled !== false &&
    params.providers.dictationStt.provider === "local"
  ) {
    voice.push(params.models.dictationLocalSttModel);
  }
  if (
    params.providers.voiceTts.enabled !== false &&
    params.providers.voiceTts.provider === "local"
  ) {
    voice.push(params.models.voiceLocalTtsModel);
  }
  const dictationIds = Array.from(new Set(dictation));
  const voiceIds = Array.from(new Set(voice));
  return {
    dictation: dictationIds,
    voice: voiceIds,
    all: Array.from(new Set([...dictationIds, ...voiceIds])),
  };
}

function isLocalProviderEnabled(provider: { enabled?: boolean; provider: string }): boolean {
  return provider.enabled !== false && provider.provider === "local";
}

function warnLocalConfigMissing(logger: Logger, feature: string): void {
  logger.warn(
    { configured: false },
    `Local ${feature} selected but local provider config is missing; ${feature} will be unavailable`,
  );
}

function initializeLocalTurnDetection(params: {
  client: LocalSpeechWorkerClient;
}): TurnDetectionProvider {
  const { client } = params;
  return new WorkerBackedTurnDetectionProvider(client);
}

function initializeLocalVoiceStt(params: {
  client: LocalSpeechWorkerClient;
}): SpeechToTextProvider {
  const { client } = params;
  return new WorkerBackedSpeechToTextProvider(client, "voiceStt");
}

function initializeLocalDictationStt(params: {
  client: LocalSpeechWorkerClient;
}): SpeechToTextProvider {
  const { client } = params;
  return new WorkerBackedSpeechToTextProvider(client, "dictationStt");
}

function initializeLocalVoiceTts(params: {
  client: LocalSpeechWorkerClient;
}): TextToSpeechProvider {
  const { client } = params;
  return new WorkerBackedTextToSpeechProvider(client);
}

export async function initializeLocalSpeechServices(params: {
  providers: RequestedSpeechProviders;
  speechConfig: PaseoSpeechConfig | null;
  logger: Logger;
  voiceSttUsesLocalDictation?: boolean;
}): Promise<InitializedLocalSpeech> {
  const { providers, logger, speechConfig } = params;
  const localConfig = speechConfig?.local ?? null;
  const localModels = resolveConfiguredLocalModels(speechConfig);

  let sttService: SpeechToTextProvider | null = null;
  let ttsService: TextToSpeechProvider | null = null;
  let dictationSttService: SpeechToTextProvider | null = null;
  let turnDetectionService: TurnDetectionProvider | null = null;
  let localVoiceTtsProvider: TextToSpeechProvider | null = null;

  const requiredLocalModelIds = computeRequiredLocalModelIds({
    providers,
    models: localModels,
    voiceSttUsesLocalDictation: params.voiceSttUsesLocalDictation,
  });

  const workerClient = localConfig
    ? new LocalSpeechWorkerClient({
        logger,
        ...dictationWorkerOptions(providers),
        config: {
          modelsDir: localConfig.modelsDir,
          voiceSttModel: localModels.voiceLocalSttModel,
          dictationSttModel: localModels.dictationLocalSttModel,
          voiceTtsModel: localModels.voiceLocalTtsModel,
          voiceTtsSpeakerId: speechConfig?.local?.models.voiceTtsSpeakerId,
          voiceTtsSpeed: speechConfig?.local?.models.voiceTtsSpeed,
        },
      })
    : null;

  if (isLocalProviderEnabled(providers.voiceTurnDetection)) {
    if (workerClient) {
      turnDetectionService = initializeLocalTurnDetection({ client: workerClient });
    } else {
      warnLocalConfigMissing(logger, "turn detection");
    }
  }

  if (isLocalProviderEnabled(providers.voiceStt)) {
    if (workerClient) {
      sttService = initializeLocalVoiceStt({ client: workerClient });
    } else {
      warnLocalConfigMissing(logger, "voice STT");
    }
  }

  if (isLocalProviderEnabled(providers.dictationStt)) {
    if (workerClient) {
      dictationSttService = initializeLocalDictationStt({ client: workerClient });
    } else {
      warnLocalConfigMissing(logger, "dictation STT");
    }
  }

  if (isLocalProviderEnabled(providers.voiceTts)) {
    if (workerClient) {
      localVoiceTtsProvider = initializeLocalVoiceTts({ client: workerClient });
    } else {
      warnLocalConfigMissing(logger, "voice TTS");
    }
    if (localVoiceTtsProvider) {
      ttsService = localVoiceTtsProvider;
    }
  }

  const localReadAloudTtsProvider =
    localVoiceTtsProvider ??
    (workerClient ? initializeLocalVoiceTts({ client: workerClient }) : null);

  const cancelWarmup = scheduleDictationWarmup(workerClient, dictationSttService, logger);

  const cleanup = () => {
    cancelWarmup();
    workerClient?.shutdown();
  };

  return {
    turnDetectionService,
    sttService,
    ttsService,
    dictationSttService,
    localVoiceTtsProvider,
    localReadAloudTtsProvider,
    localModelConfig: localConfig
      ? {
          modelsDir: localConfig.modelsDir,
          defaultModelIds: requiredLocalModelIds.all,
          dictationModelIds: requiredLocalModelIds.dictation,
          voiceModelIds: requiredLocalModelIds.voice,
        }
      : null,
    availability: getLocalSpeechAvailability(speechConfig),
    cleanup,
  };
}
