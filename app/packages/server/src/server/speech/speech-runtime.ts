// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";

import type { PaseoOpenAIConfig, PaseoSpeechConfig } from "../bootstrap.js";
import type { LocalSpeechModelId } from "./providers/local/config.js";
import {
  LocalSpeechModelLibrary,
  type LocalSpeechModelEntry,
} from "./providers/local/model-library.js";
import { DEFAULT_LOCAL_STT_MODEL } from "./providers/local/models.js";
import { initializeLocalSpeechServices } from "./providers/local/runtime.js";
import {
  getOpenAiSpeechAvailability,
  initializeOpenAiSpeechServices,
  validateOpenAiCredentialRequirements,
} from "./providers/openai/runtime.js";
import type { SpeechToTextProvider, TextToSpeechProvider } from "./speech-provider.js";
import type { RequestedSpeechProviders } from "./speech-types.js";
import type { TurnDetectionProvider } from "./turn-detection-provider.js";

const SPEECH_RUNTIME_MONITOR_INTERVAL_MS = 3000;

export function isLocalDictationModelReady(params: {
  model: LocalSpeechModelId;
  missingModelIds: readonly LocalSpeechModelId[];
}): boolean {
  return !params.missingModelIds.includes(params.model);
}

export type SpeechReadinessReasonCode =
  | "ready"
  | "disabled"
  | "model_download_in_progress"
  | "models_missing"
  | "model_download_failed"
  | "turn_detection_unavailable"
  | "stt_unavailable"
  | "tts_unavailable";

export interface SpeechReadinessState {
  enabled: boolean;
  available: boolean;
  reasonCode: SpeechReadinessReasonCode;
  message: string;
  retryable: boolean;
  missingModelIds: LocalSpeechModelId[];
}

export interface SpeechReadinessSnapshot {
  generatedAt: string;
  requiredLocalModelIds: LocalSpeechModelId[];
  missingLocalModelIds: LocalSpeechModelId[];
  download: {
    inProgress: boolean;
    error: string | null;
  };
  realtimeVoice: SpeechReadinessState;
  dictation: SpeechReadinessState;
  voiceFeature: SpeechReadinessState;
}

function resolveRequestedSpeechProviders(
  speechConfig: PaseoSpeechConfig | null,
): RequestedSpeechProviders {
  const defaults: RequestedSpeechProviders = {
    dictationStt: { provider: "local", explicit: false, enabled: true },
    voiceTurnDetection: { provider: "local", explicit: false, enabled: true },
    voiceStt: { provider: "local", explicit: false, enabled: true },
    voiceTts: { provider: "local", explicit: false, enabled: true },
  };

  const fromConfig = speechConfig?.providers;
  if (!fromConfig) {
    return defaults;
  }

  return {
    dictationStt: fromConfig.dictationStt ?? defaults.dictationStt,
    voiceTurnDetection: fromConfig.voiceTurnDetection ?? defaults.voiceTurnDetection,
    voiceStt: fromConfig.voiceStt ?? defaults.voiceStt,
    voiceTts: fromConfig.voiceTts ?? defaults.voiceTts,
  };
}

function joinModelIds(modelIds: LocalSpeechModelId[]): string {
  if (modelIds.length === 0) {
    return "none";
  }
  return modelIds.join(", ");
}

interface LocalModelReadinessBlock {
  missingModelIds: readonly LocalSpeechModelId[];
  downloadInProgress: boolean;
  downloadError: string | null;
}

/**
 * A feature whose local services exist is still unusable while the model that backs it is
 * missing, downloading, or failed. Report that per feature instead of saying "service not
 * ready", so a phone or CarPlay call asks for a download rather than an unexplained failure.
 */
function localModelReadinessBlock(params: {
  feature: string;
  block?: LocalModelReadinessBlock;
}): SpeechReadinessState | null {
  const block = params.block;
  if (!block || block.missingModelIds.length === 0) return null;
  const missingModelIds = [...block.missingModelIds];
  if (block.downloadInProgress) {
    return {
      enabled: true,
      available: false,
      reasonCode: "model_download_in_progress",
      message: `${params.feature} is unavailable while models download in the background (${joinModelIds(missingModelIds)}).`,
      retryable: true,
      missingModelIds,
    };
  }
  if (block.downloadError) {
    return {
      enabled: true,
      available: false,
      reasonCode: "model_download_failed",
      message: `${params.feature} is unavailable: model download failed (${block.downloadError}).`,
      retryable: false,
      missingModelIds,
    };
  }
  return {
    enabled: true,
    available: false,
    reasonCode: "models_missing",
    message: `${params.feature} is unavailable: missing local models (${joinModelIds(missingModelIds)}).`,
    retryable: true,
    missingModelIds,
  };
}

function buildRealtimeVoiceReadiness(params: {
  providers: RequestedSpeechProviders;
  turnDetectionService: TurnDetectionProvider | null;
  sttService: SpeechToTextProvider | null;
  ttsService: TextToSpeechProvider | null;
  localModels?: LocalModelReadinessBlock;
}): SpeechReadinessState {
  const voiceTurnDetectionEnabled = params.providers.voiceTurnDetection.enabled !== false;
  const voiceSttEnabled = params.providers.voiceStt.enabled !== false;
  const voiceTtsEnabled = params.providers.voiceTts.enabled !== false;
  const enabled = voiceTurnDetectionEnabled || voiceSttEnabled || voiceTtsEnabled;
  if (!enabled) {
    return {
      enabled: false,
      available: false,
      reasonCode: "disabled",
      message: "Voice mode is off. Turn it on in Settings > Voice.",
      retryable: false,
      missingModelIds: [],
    };
  }
  const modelsBlocked = localModelReadinessBlock({
    feature: "Realtime voice",
    block: params.localModels,
  });
  if (modelsBlocked) return modelsBlocked;
  if (voiceTurnDetectionEnabled && !params.turnDetectionService) {
    return {
      enabled: true,
      available: false,
      reasonCode: "turn_detection_unavailable",
      message: "Realtime voice is unavailable: turn-detection service is not ready.",
      retryable: false,
      missingModelIds: [],
    };
  }
  if (voiceSttEnabled && !params.sttService) {
    return {
      enabled: true,
      available: false,
      reasonCode: "stt_unavailable",
      message: "Realtime voice is unavailable: speech-to-text service is not ready.",
      retryable: false,
      missingModelIds: [],
    };
  }
  if (voiceTtsEnabled && !params.ttsService) {
    return {
      enabled: true,
      available: false,
      reasonCode: "tts_unavailable",
      message: "Realtime voice is unavailable: text-to-speech service is not ready.",
      retryable: false,
      missingModelIds: [],
    };
  }
  return {
    enabled: true,
    available: true,
    reasonCode: "ready",
    message: "Realtime voice is ready.",
    retryable: false,
    missingModelIds: [],
  };
}

function buildDictationReadiness(params: {
  providers: RequestedSpeechProviders;
  dictationSttService: SpeechToTextProvider | null;
  localModels?: LocalModelReadinessBlock;
}): SpeechReadinessState {
  const enabled = params.providers.dictationStt.enabled !== false;
  if (!enabled) {
    return {
      enabled: false,
      available: false,
      reasonCode: "disabled",
      message: "Dictation is off. Turn it on in Settings > Voice.",
      retryable: false,
      missingModelIds: [],
    };
  }
  const modelsBlocked = localModelReadinessBlock({
    feature: "Dictation",
    block: params.localModels,
  });
  if (modelsBlocked) return modelsBlocked;
  if (!params.dictationSttService) {
    return {
      enabled: true,
      available: false,
      reasonCode: "stt_unavailable",
      message: "Dictation is unavailable: speech-to-text service is not ready.",
      retryable: false,
      missingModelIds: [],
    };
  }
  return {
    enabled: true,
    available: true,
    reasonCode: "ready",
    message: "Dictation is ready.",
    retryable: false,
    missingModelIds: [],
  };
}

function buildVoiceFeatureReadiness(params: {
  realtimeVoice: SpeechReadinessState;
  dictation: SpeechReadinessState;
  missingLocalModelIds: LocalSpeechModelId[];
  backgroundDownloadInProgress: boolean;
  backgroundDownloadError: string | null;
}): SpeechReadinessState {
  const enabled = params.realtimeVoice.enabled || params.dictation.enabled;
  if (!enabled) {
    return {
      enabled: false,
      available: false,
      reasonCode: "disabled",
      message: "Voice features are disabled in daemon config.",
      retryable: false,
      missingModelIds: [],
    };
  }

  if (params.missingLocalModelIds.length > 0) {
    const missingModelIds = [...params.missingLocalModelIds];
    if (params.backgroundDownloadInProgress) {
      return {
        enabled: true,
        available: false,
        reasonCode: "model_download_in_progress",
        message: `Voice features are unavailable while models download in the background (${joinModelIds(missingModelIds)}).`,
        retryable: true,
        missingModelIds,
      };
    }
    if (params.backgroundDownloadError) {
      return {
        enabled: true,
        available: false,
        reasonCode: "model_download_failed",
        message: `Voice features are unavailable: model download failed (${params.backgroundDownloadError}).`,
        retryable: false,
        missingModelIds,
      };
    }
    return {
      enabled: true,
      available: false,
      reasonCode: "models_missing",
      message: `Voice features are unavailable: missing local models (${joinModelIds(missingModelIds)}).`,
      retryable: true,
      missingModelIds,
    };
  }

  return {
    enabled: true,
    available: true,
    reasonCode: "ready",
    message: "Voice features are ready.",
    retryable: false,
    missingModelIds: [],
  };
}

function describeRequestedProviders(providers: RequestedSpeechProviders): {
  dictationStt: { provider: string; enabled: boolean; explicit: boolean };
  voiceTurnDetection: { provider: string; enabled: boolean; explicit: boolean };
  voiceStt: { provider: string; enabled: boolean; explicit: boolean };
  voiceTts: { provider: string; enabled: boolean; explicit: boolean };
} {
  return {
    dictationStt: {
      provider: providers.dictationStt.provider,
      enabled: providers.dictationStt.enabled !== false,
      explicit: providers.dictationStt.explicit,
    },
    voiceTurnDetection: {
      provider: providers.voiceTurnDetection.provider,
      enabled: providers.voiceTurnDetection.enabled !== false,
      explicit: providers.voiceTurnDetection.explicit,
    },
    voiceStt: {
      provider: providers.voiceStt.provider,
      enabled: providers.voiceStt.enabled !== false,
      explicit: providers.voiceStt.explicit,
    },
    voiceTts: {
      provider: providers.voiceTts.provider,
      enabled: providers.voiceTts.enabled !== false,
      explicit: providers.voiceTts.explicit,
    },
  };
}

function resolveVoiceTtsLabel(
  ttsService: TextToSpeechProvider | null,
  localVoiceTtsProvider: TextToSpeechProvider | null,
): "unavailable" | "local" | "openai" {
  if (!ttsService) return "unavailable";
  if (ttsService === localVoiceTtsProvider) return "local";
  return "openai";
}

function resolveEffectiveProviderIds(params: {
  turnDetectionService: TurnDetectionProvider | null;
  sttService: SpeechToTextProvider | null;
  ttsService: TextToSpeechProvider | null;
  dictationSttService: SpeechToTextProvider | null;
  localVoiceTtsProvider: TextToSpeechProvider | null;
}): {
  dictationStt: string;
  voiceTurnDetection: string;
  voiceStt: string;
  voiceTts: string;
} {
  return {
    dictationStt: params.dictationSttService?.id ?? "unavailable",
    voiceTurnDetection: params.turnDetectionService?.id ?? "unavailable",
    voiceStt: params.sttService?.id ?? "unavailable",
    voiceTts: resolveVoiceTtsLabel(params.ttsService, params.localVoiceTtsProvider),
  };
}

export interface LocalSpeechModelStatus extends LocalSpeechModelEntry {
  // Selected by an enabled feature, so the runtime keeps it installed.
  inUse: boolean;
}

export class LocalSpeechModelInUseError extends Error {
  constructor(public readonly modelId: LocalSpeechModelId) {
    super(`${modelId} is selected for dictation or voice mode. Choose another model first.`);
    this.name = "LocalSpeechModelInUseError";
  }
}

export interface SpeechServiceConfig {
  openaiConfig?: PaseoOpenAIConfig;
  speechConfig?: PaseoSpeechConfig;
}

export interface SpeechService {
  resolveStt: () => SpeechToTextProvider | null;
  resolveSttLanguage: () => string;
  resolveTts: () => TextToSpeechProvider | null;
  /** Local Kokoro for bot read-aloud, independent of voice mode; null without local speech. */
  resolveLocalReadAloudTts: () => TextToSpeechProvider | null;
  resolveTurnDetection: () => TurnDetectionProvider | null;
  resolveDictationStt: () => SpeechToTextProvider | null;
  resolveLocalDictationStt?: () => SpeechToTextProvider | null;
  resolveDictationSttLanguage: () => string | undefined;
  getReadiness: () => SpeechReadinessSnapshot;
  onReadinessChange: (listener: (snapshot: SpeechReadinessSnapshot) => void) => () => void;
  // Applies new provider/model settings without restarting the daemon.
  reconfigure: (config: SpeechServiceConfig) => void;
  listLocalModels: () => Promise<LocalSpeechModelStatus[]>;
  downloadLocalModel: (
    modelId: LocalSpeechModelId,
    options?: { replaceRetained?: boolean },
  ) => void;
  deleteLocalModel: (modelId: LocalSpeechModelId) => Promise<void>;
  start: () => void;
  stop: () => Promise<void>;
  ready: Promise<void>;
}

export function createSpeechService(
  params: SpeechServiceConfig & {
    logger: Logger;
    /** Managed input replaces cloud STT; local dictation may be retained as a fallback. */
    inputOverride?: SpeechToTextProvider;
    retainLocalInput?: boolean;
  },
): SpeechService {
  const logger = params.logger.child({ module: "speech-runtime" });
  let speechConfig = params.speechConfig ?? null;
  let openaiConfig = params.openaiConfig;
  let providers = resolveRequestedSpeechProviders(speechConfig);
  const computeInitializationProviders = (): RequestedSpeechProviders =>
    params.inputOverride
      ? {
          ...providers,
          dictationStt: {
            ...providers.dictationStt,
            enabled:
              params.retainLocalInput === true &&
              providers.dictationStt.provider === "local" &&
              providers.dictationStt.enabled !== false,
          },
          voiceStt: { ...providers.voiceStt, enabled: false },
        }
      : providers;
  let initializationProviders = computeInitializationProviders();
  let requestedProviders = describeRequestedProviders(providers);
  // The models directory is fixed for the daemon's lifetime; settings changes only pick
  // which of its models are used.
  const modelLibrary = speechConfig
    ? new LocalSpeechModelLibrary(speechConfig.localModelsDir, logger)
    : null;

  const logReconciliationStart = (): void => {
    validateOpenAiCredentialRequirements({
      providers: initializationProviders,
      openaiConfig,
      logger,
    });
    logger.info(
      {
        requestedProviders,
        availability: {
          openai: getOpenAiSpeechAvailability(openaiConfig),
        },
      },
      "Speech provider reconciliation started",
    );
  };
  logReconciliationStart();

  let sttService: SpeechToTextProvider | null = null;
  let ttsService: TextToSpeechProvider | null = null;
  let dictationSttService: SpeechToTextProvider | null = null;
  let localDictationSttService: SpeechToTextProvider | null = null;
  let turnDetectionService: TurnDetectionProvider | null = null;
  let localModelConfig: {
    modelsDir: string;
    defaultModelIds: LocalSpeechModelId[];
    dictationModelIds?: LocalSpeechModelId[];
    voiceModelIds?: LocalSpeechModelId[];
  } | null = null;
  let localCleanup = () => {};
  let localVoiceTtsProvider: TextToSpeechProvider | null = null;
  let localReadAloudTtsProvider: TextToSpeechProvider | null = null;

  let missingLocalModelIds: LocalSpeechModelId[] = [];
  let backgroundDownloadInProgress = false;
  let backgroundDownloadPromise: Promise<void> | null = null;
  let backgroundDownloadError: string | null = null;
  let stopped = false;
  let monitorTimeout: ReturnType<typeof setTimeout> | null = null;
  let reconcileQueue: Promise<void> = Promise.resolve();
  const readinessListeners = new Set<(snapshot: SpeechReadinessSnapshot) => void>();
  let lastReadinessFingerprint: string | null = null;
  let lastPublishedReadinessSnapshot: SpeechReadinessSnapshot | null = null;
  let started = false;
  let readySettled = false;
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  const computeReadinessSnapshot = (): SpeechReadinessSnapshot => {
    const missingFor = (modelIds: readonly LocalSpeechModelId[] | undefined) =>
      modelIds ? missingLocalModelIds.filter((id) => modelIds.includes(id)) : [];
    const modelBlock = (
      modelIds: readonly LocalSpeechModelId[] | undefined,
    ): LocalModelReadinessBlock => ({
      missingModelIds: missingFor(modelIds),
      downloadInProgress: backgroundDownloadInProgress,
      downloadError: backgroundDownloadError,
    });
    const realtimeVoice = buildRealtimeVoiceReadiness({
      providers,
      turnDetectionService,
      sttService,
      ttsService,
      localModels: modelBlock(localModelConfig?.voiceModelIds),
    });
    const dictation = buildDictationReadiness({
      providers,
      dictationSttService,
      localModels: modelBlock(localModelConfig?.dictationModelIds),
    });
    const voiceFeature = buildVoiceFeatureReadiness({
      realtimeVoice,
      dictation,
      missingLocalModelIds,
      backgroundDownloadInProgress,
      backgroundDownloadError,
    });
    return {
      generatedAt: new Date().toISOString(),
      requiredLocalModelIds: localModelConfig?.defaultModelIds ?? [],
      missingLocalModelIds: [...missingLocalModelIds],
      download: {
        inProgress: backgroundDownloadInProgress,
        error: backgroundDownloadError,
      },
      realtimeVoice: {
        ...realtimeVoice,
      },
      dictation: {
        ...dictation,
      },
      voiceFeature: {
        ...voiceFeature,
      },
    };
  };

  const readinessFingerprint = (snapshot: SpeechReadinessSnapshot): string =>
    JSON.stringify({
      ...snapshot,
      generatedAt: "",
    });

  const publishReadinessIfChanged = (): void => {
    const snapshot = computeReadinessSnapshot();
    const fingerprint = readinessFingerprint(snapshot);
    if (fingerprint === lastReadinessFingerprint) {
      return;
    }
    lastReadinessFingerprint = fingerprint;
    lastPublishedReadinessSnapshot = snapshot;
    for (const listener of readinessListeners) {
      try {
        listener(snapshot);
      } catch (error) {
        logger.warn({ err: error }, "Speech readiness listener threw an error");
      }
    }
  };

  const subscribeSpeechReadiness = (
    listener: (snapshot: SpeechReadinessSnapshot) => void,
  ): (() => void) => {
    readinessListeners.add(listener);
    const snapshot = lastPublishedReadinessSnapshot ?? computeReadinessSnapshot();
    if (!lastPublishedReadinessSnapshot) {
      lastPublishedReadinessSnapshot = snapshot;
      lastReadinessFingerprint = readinessFingerprint(snapshot);
    }
    try {
      listener(snapshot);
    } catch (error) {
      logger.warn({ err: error }, "Speech readiness listener threw an error during subscribe");
    }
    return () => {
      readinessListeners.delete(listener);
    };
  };

  const refreshMissingLocalModels = async (): Promise<void> => {
    missingLocalModelIds =
      localModelConfig && modelLibrary
        ? await modelLibrary.listMissing(localModelConfig.defaultModelIds)
        : [];
  };

  const reconcileServices = async (): Promise<void> => {
    const nextLocalSpeech = await initializeLocalSpeechServices({
      providers: initializationProviders,
      speechConfig,
      logger,
      voiceSttUsesLocalDictation: Boolean(params.inputOverride && params.retainLocalInput),
    });
    const nextOpenAiSpeech = initializeOpenAiSpeechServices({
      providers: initializationProviders,
      openaiConfig,
      existing: {
        turnDetectionService: nextLocalSpeech.turnDetectionService,
        sttService: nextLocalSpeech.sttService,
        ttsService: nextLocalSpeech.ttsService,
        dictationSttService: nextLocalSpeech.dictationSttService,
      },
      logger,
    });

    const previousLocalCleanup = localCleanup;
    turnDetectionService = nextOpenAiSpeech.turnDetectionService;
    sttService = params.inputOverride ?? nextOpenAiSpeech.sttService;
    ttsService = nextOpenAiSpeech.ttsService;
    dictationSttService = params.inputOverride ?? nextOpenAiSpeech.dictationSttService;
    localDictationSttService = nextLocalSpeech.dictationSttService;
    localModelConfig = nextLocalSpeech.localModelConfig;
    localVoiceTtsProvider = nextLocalSpeech.localVoiceTtsProvider;
    localReadAloudTtsProvider = nextLocalSpeech.localReadAloudTtsProvider ?? null;
    localCleanup = nextLocalSpeech.cleanup;
    previousLocalCleanup();

    await refreshMissingLocalModels();

    const effectiveProviders = resolveEffectiveProviderIds({
      turnDetectionService,
      sttService,
      ttsService,
      dictationSttService,
      localVoiceTtsProvider,
    });
    const unavailableFeatures = [
      providers.dictationStt.enabled !== false && !dictationSttService ? "dictation.stt" : null,
      providers.voiceTurnDetection.enabled !== false && !turnDetectionService
        ? "voice.turnDetection"
        : null,
      providers.voiceStt.enabled !== false && !sttService ? "voice.stt" : null,
      providers.voiceTts.enabled !== false && !ttsService ? "voice.tts" : null,
    ].filter((feature): feature is string => feature !== null);

    if (unavailableFeatures.length > 0) {
      logger.warn(
        {
          requestedProviders,
          effectiveProviders,
          unavailableFeatures,
          missingLocalModelIds,
        },
        "Speech provider reconciliation completed with unavailable features",
      );
    } else {
      logger.info(
        {
          requestedProviders,
          effectiveProviders,
        },
        "Speech provider reconciliation completed",
      );
    }
  };

  // Reconciles run one after another, and each starts after it was requested, so a
  // reconfigure that lands mid-reconcile is applied instead of joining the stale run.
  const runReconcile = async (): Promise<void> => {
    const next = reconcileQueue.catch(() => undefined).then(reconcileServices);
    reconcileQueue = next;
    await next;
    publishReadinessIfChanged();
  };

  const scheduleMonitor = (): void => {
    if (stopped || monitorTimeout) {
      return;
    }
    monitorTimeout = setTimeout(() => {
      monitorTimeout = null;
      void runMonitorTick();
    }, SPEECH_RUNTIME_MONITOR_INTERVAL_MS);
  };

  const startBackgroundDownload = (): void => {
    if (stopped || backgroundDownloadInProgress || !modelLibrary) {
      return;
    }
    const modelsDir = modelLibrary.getModelsDir();
    const modelIds = [...missingLocalModelIds];
    if (modelIds.length === 0) {
      return;
    }

    backgroundDownloadInProgress = true;
    backgroundDownloadError = null;
    publishReadinessIfChanged();

    logger.info(
      {
        modelsDir,
        modelIds,
      },
      "Starting background download for missing local speech models",
    );

    backgroundDownloadPromise = (async () => {
      try {
        await Promise.all(modelIds.map((modelId) => modelLibrary.download(modelId)));
        await runReconcile();
        backgroundDownloadError = null;
      } catch (error) {
        backgroundDownloadError = error instanceof Error ? error.message : String(error);
        publishReadinessIfChanged();
        logger.error(
          {
            err: error,
            modelIds,
          },
          "Background local speech model download failed",
        );
      } finally {
        backgroundDownloadInProgress = false;
        await refreshMissingLocalModels().catch((error) => {
          logger.warn({ err: error }, "Failed to refresh local speech model status after download");
        });
        publishReadinessIfChanged();
        scheduleMonitor();
      }
    })();
  };

  const runMonitorTick = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    try {
      await refreshMissingLocalModels();
      const snapshot = computeReadinessSnapshot();
      if (
        snapshot.voiceFeature.enabled &&
        !snapshot.voiceFeature.available &&
        missingLocalModelIds.length === 0 &&
        !backgroundDownloadInProgress
      ) {
        await runReconcile();
      }

      if (
        missingLocalModelIds.length > 0 &&
        !backgroundDownloadInProgress &&
        !backgroundDownloadError
      ) {
        startBackgroundDownload();
      }
    } catch (error) {
      logger.warn({ err: error }, "Speech runtime monitor tick failed");
    } finally {
      publishReadinessIfChanged();
      scheduleMonitor();
    }
  };

  const reconcileAndFetchMissingModels = async (): Promise<void> => {
    await runReconcile();
    const snapshot = computeReadinessSnapshot();
    if (snapshot.voiceFeature.enabled && !snapshot.voiceFeature.available) {
      if (missingLocalModelIds.length > 0) {
        startBackgroundDownload();
      }
      scheduleMonitor();
    }
  };

  const reconfigure = (next: SpeechServiceConfig): void => {
    speechConfig = next.speechConfig ?? null;
    openaiConfig = next.openaiConfig;
    providers = resolveRequestedSpeechProviders(speechConfig);
    initializationProviders = computeInitializationProviders();
    requestedProviders = describeRequestedProviders(providers);
    // A failure for the previous selection must not block downloading the new one.
    backgroundDownloadError = null;
    logReconciliationStart();
    if (!started || stopped) {
      return;
    }
    void reconcileAndFetchMissingModels().catch((error) => {
      logger.error({ err: error }, "Speech runtime failed to apply new configuration");
    });
  };

  const requireModelLibrary = (): LocalSpeechModelLibrary => {
    if (!modelLibrary) {
      throw new Error("Local speech models are unavailable on this daemon");
    }
    return modelLibrary;
  };

  const listLocalModels = async (): Promise<LocalSpeechModelStatus[]> => {
    const inUse = new Set(localModelConfig?.defaultModelIds ?? []);
    const entries = await requireModelLibrary().list();
    return entries.map(({ spec, state }) => ({ spec, state, inUse: inUse.has(spec.id) }));
  };

  const downloadLocalModel = (
    modelId: LocalSpeechModelId,
    options?: { replaceRetained?: boolean },
  ): void => {
    void requireModelLibrary()
      .download(modelId, options)
      .then(() => runMonitorTick())
      .catch((error) => {
        logger.warn({ err: error, modelId }, "Local speech model download failed");
      });
  };

  const deleteLocalModel = async (modelId: LocalSpeechModelId): Promise<void> => {
    if (localModelConfig?.defaultModelIds.includes(modelId)) {
      throw new LocalSpeechModelInUseError(modelId);
    }
    await requireModelLibrary().delete(modelId);
  };

  const start = (): void => {
    if (started || stopped) {
      return;
    }
    started = true;
    void (async () => {
      try {
        await reconcileAndFetchMissingModels();
        if (!readySettled) {
          readySettled = true;
          resolveReady();
        }
      } catch (error) {
        if (!readySettled) {
          readySettled = true;
          rejectReady(error);
        }
        logger.error({ err: error }, "Speech runtime failed during initial reconcile");
      }
    })();
  };

  const stop = async (): Promise<void> => {
    stopped = true;
    if (monitorTimeout) {
      clearTimeout(monitorTimeout);
      monitorTimeout = null;
    }
    localCleanup();
    await modelLibrary?.stop();
    await backgroundDownloadPromise?.catch(() => undefined);
    backgroundDownloadPromise = null;
  };

  return {
    resolveTurnDetection: () => turnDetectionService,
    resolveStt: () => sttService,
    resolveSttLanguage: () => speechConfig?.sttLanguages?.voice ?? "en",
    resolveTts: () => ttsService,
    resolveLocalReadAloudTts: () => localReadAloudTtsProvider,
    resolveDictationStt: () => dictationSttService,
    resolveLocalDictationStt: () =>
      !stopped &&
      isLocalDictationModelReady({
        model: speechConfig?.local?.models.dictationStt ?? DEFAULT_LOCAL_STT_MODEL,
        missingModelIds: missingLocalModelIds,
      })
        ? localDictationSttService
        : null,
    resolveDictationSttLanguage: () => speechConfig?.sttLanguages?.dictation,
    getReadiness: () => lastPublishedReadinessSnapshot ?? computeReadinessSnapshot(),
    onReadinessChange: subscribeSpeechReadiness,
    reconfigure,
    listLocalModels,
    downloadLocalModel,
    deleteLocalModel,
    start,
    stop,
    ready,
  };
}
