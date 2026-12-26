import type { LocalSpeechModel, SpeechSettingsPatch } from "@getpaseo/protocol/speech/rpc-schemas";
import {
  SpeechLocalModelsDeleteRequestSchema,
  SpeechLocalModelsDownloadRequestSchema,
  SpeechLocalModelsListRequestSchema,
  SpeechSettingsGetRequestSchema,
  SpeechSettingsUpdateRequestSchema,
} from "@getpaseo/protocol/speech/rpc-schemas";
import { SpeechSynthesizeRequestSchema } from "@getpaseo/protocol/speech-synthesize";
import {
  WatchLiveRuntimeInstallRequestSchema,
  WatchLiveRuntimeRemoveRequestSchema,
  WatchLiveRuntimeStatusRequestSchema,
} from "@getpaseo/protocol/watch-live-runtime";
import type { Logger } from "pino";

import type { DaemonConfigStore } from "../daemon-config-store.js";
import { LocalSpeechModelIdSchema } from "./providers/local/models.js";
import {
  LocalSpeechModelInUseError,
  type LocalSpeechModelStatus,
  type SpeechService,
} from "./speech-runtime.js";
import type { readSpeechSettings } from "./speech-settings.js";
import { createReadAloudSynthesizer } from "../../features/voice/read-aloud/index.js";
import {
  WatchLiveRuntimeError,
  installWatchLiveRuntime,
  removeWatchLiveRuntime,
  watchLiveRuntimePlatform,
  watchLiveRuntimeStatus,
} from "../../features/voice/watch-live-runtime/index.js";

export type SpeechSettingsRequest =
  | { type: "speech.settings.get.request"; requestId: string }
  | { type: "speech.settings.update.request"; requestId: string; patch: SpeechSettingsPatch }
  | { type: "speech.local_models.list.request"; requestId: string }
  | { type: "speech.local_models.download.request"; requestId: string; modelId: string }
  | { type: "speech.local_models.delete.request"; requestId: string; modelId: string }
  | {
      type: "speech.synthesize.request";
      requestId: string;
      text: string;
      speakerId?: number;
      speed?: number;
      engine?: string;
      voice?: string;
    }
  | {
      type: "speech.watch_runtime.status.request";
      requestId: string;
    }
  | {
      type: "speech.watch_runtime.install.request";
      requestId: string;
      ownerOptIn: true;
    }
  | {
      type: "speech.watch_runtime.remove.request";
      requestId: string;
    };

export const SPEECH_SETTINGS_REQUEST_TYPES: ReadonlySet<string> = new Set([
  "speech.settings.get.request",
  "speech.settings.update.request",
  "speech.local_models.list.request",
  "speech.local_models.download.request",
  "speech.local_models.delete.request",
  "speech.synthesize.request",
  "speech.watch_runtime.status.request",
  "speech.watch_runtime.install.request",
  "speech.watch_runtime.remove.request",
]);

export type SpeechSettingsResponse =
  | {
      type: "speech.settings.get.response" | "speech.settings.update.response";
      payload: {
        requestId: string;
        features: ReturnType<typeof readSpeechSettings>["features"] | null;
        envOverrides: Record<string, string>;
        error: string | null;
      };
    }
  | {
      type: "speech.local_models.list.response";
      payload: { requestId: string; models: LocalSpeechModel[]; error: string | null };
    }
  | {
      type: "speech.synthesize.response";
      payload: {
        requestId: string;
        audioBase64: string | null;
        mimeType: string | null;
        error: string | null;
      };
    }
  | {
      type: "speech.local_models.download.response" | "speech.local_models.delete.response";
      payload: { requestId: string; error: string | null };
    }
  | {
      type:
        | "speech.watch_runtime.status.response"
        | "speech.watch_runtime.install.response"
        | "speech.watch_runtime.remove.response";
      payload: {
        requestId: string;
        status: "ready" | "absent";
        version: string | null;
        installedAt: string | null;
        error: string | null;
      };
    };

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "Speech request failed";
}

function toWireModel(entry: LocalSpeechModelStatus): LocalSpeechModel {
  const { spec, state, inUse } = entry;
  return {
    id: spec.id,
    kind: spec.kind === "tts" ? "tts" : "stt",
    label: spec.label,
    description: spec.description,
    languages: [...spec.languages],
    downloadSizeBytes: spec.downloadSizeBytes,
    isDefault: spec.defaultFor !== undefined,
    inUse,
    status: state.status,
    ...(state.status === "downloading"
      ? { receivedBytes: state.receivedBytes, totalBytes: state.totalBytes }
      : {}),
    ...(state.status === "failed"
      ? { error: state.error, ...(state.replaceable ? { replaceable: true } : {}) }
      : {}),
  };
}

/**
 * Host-owned speech settings and local model management. The caller (the session)
 * has already admitted the operation for an owner/admin principal; nothing here
 * enables a feature, selects a provider or downloads a model unless the request
 * names it.
 */
export function createSpeechSettingsService(params: {
  store: Pick<DaemonConfigStore, "get" | "patch">;
  speech: SpeechService | null;
  /** The daemon home; the optional watch runtime installs under it. */
  paseoHome: string;
  logger: Logger;
}) {
  const { store, speech, paseoHome, logger } = params;
  const synthesize = createReadAloudSynthesizer({
    logger,
    resolveLocalTts: () => speech?.resolveLocalReadAloudTts() ?? null,
    resolveConfiguredTts: () => speech?.resolveTts() ?? null,
  });
  const settingsResponse = (
    type: "speech.settings.get.response" | "speech.settings.update.response",
    requestId: string,
    error: string | null,
  ): SpeechSettingsResponse => {
    try {
      const read = store.get();
      return {
        type,
        payload: {
          requestId,
          // COMPAT(speechSettingsOptional): the config type allows hosts without speech settings;
          // this host always reports both (the speech owner fills them), anything else is null.
          features:
            read.features?.dictation && read.features.voiceMode
              ? (read.features as NonNullable<typeof read.features> &
                  Required<Pick<NonNullable<typeof read.features>, "dictation" | "voiceMode">>)
              : null,
          envOverrides: read.envOverrides ?? {},
          error,
        },
      };
    } catch (readError) {
      logger.warn({ err: readError }, "Speech settings read failed");
      return {
        type,
        payload: { requestId, features: null, envOverrides: {}, error: describeError(readError) },
      };
    }
  };

  async function handle(raw: SpeechSettingsRequest): Promise<SpeechSettingsResponse> {
    switch (raw.type) {
      case "speech.settings.get.request": {
        const msg = SpeechSettingsGetRequestSchema.parse(raw);
        return settingsResponse("speech.settings.get.response", msg.requestId, null);
      }
      case "speech.settings.update.request": {
        const msg = SpeechSettingsUpdateRequestSchema.parse(raw);
        let error: string | null = null;
        try {
          // The store resolves and validates the patch before persisting and applies it to the
          // speech owner, so a rejected value cannot poison the next startup.
          await store.patch({ features: msg.patch });
        } catch (updateError) {
          logger.warn({ err: updateError }, "Speech settings update failed");
          error = describeError(updateError);
        }
        return settingsResponse("speech.settings.update.response", msg.requestId, error);
      }
      case "speech.local_models.list.request": {
        const msg = SpeechLocalModelsListRequestSchema.parse(raw);
        try {
          const models = (await requireModels().list()).map(toWireModel);
          return {
            type: "speech.local_models.list.response",
            payload: { requestId: msg.requestId, models, error: null },
          };
        } catch (listError) {
          return {
            type: "speech.local_models.list.response",
            payload: { requestId: msg.requestId, models: [], error: describeError(listError) },
          };
        }
      }
      case "speech.local_models.download.request": {
        const msg = SpeechLocalModelsDownloadRequestSchema.parse(raw);
        const parsed = LocalSpeechModelIdSchema.safeParse(msg.modelId);
        if (!parsed.success) return download(msg.requestId, "Unknown local speech model");
        const modelId = parsed.data;
        try {
          const models = requireModels();
          // Resolves once the transfer starts; progress is read from the list.
          const options = { replaceRetained: msg.replaceRetained === true };
          void Promise.resolve(models.download(modelId, options)).catch((downloadError) => {
            logger.warn({ err: downloadError, modelId }, "Local speech model download failed");
          });
          return download(msg.requestId, null);
        } catch (downloadError) {
          return download(msg.requestId, describeError(downloadError));
        }
      }
      case "speech.synthesize.request": {
        const msg = SpeechSynthesizeRequestSchema.parse(raw);
        return synthesize(msg);
      }
      case "speech.watch_runtime.status.request": {
        const msg = WatchLiveRuntimeStatusRequestSchema.parse(raw);
        return watchRuntimeResponse("speech.watch_runtime.status.response", msg.requestId);
      }
      case "speech.watch_runtime.install.request": {
        const msg = WatchLiveRuntimeInstallRequestSchema.parse(raw);
        let error: string | null = null;
        try {
          await installWatchLiveRuntime({
            modelsDir: paseoHome,
            ownerOptIn: msg.ownerOptIn === true,
            platform: watchLiveRuntimePlatform(),
          });
        } catch (installError) {
          error =
            installError instanceof WatchLiveRuntimeError
              ? installError.message
              : "The watch voice runtime could not be installed.";
          logger.warn({ err: installError }, "Watch live runtime install failed");
        }
        return watchRuntimeResponse("speech.watch_runtime.install.response", msg.requestId, error);
      }
      case "speech.watch_runtime.remove.request": {
        const msg = WatchLiveRuntimeRemoveRequestSchema.parse(raw);
        let error: string | null = null;
        try {
          await removeWatchLiveRuntime(paseoHome);
        } catch (removeError) {
          error = "The watch voice runtime could not be removed.";
          logger.warn({ err: removeError }, "Watch live runtime removal failed");
        }
        return watchRuntimeResponse("speech.watch_runtime.remove.response", msg.requestId, error);
      }
      case "speech.local_models.delete.request": {
        const msg = SpeechLocalModelsDeleteRequestSchema.parse(raw);
        const parsed = LocalSpeechModelIdSchema.safeParse(msg.modelId);
        if (!parsed.success) return remove(msg.requestId, "Unknown local speech model");
        try {
          await requireModels().delete(parsed.data);
          return remove(msg.requestId, null);
        } catch (deleteError) {
          return remove(
            msg.requestId,
            deleteError instanceof LocalSpeechModelInUseError
              ? deleteError.message
              : describeError(deleteError),
          );
        }
      }
    }
  }

  async function watchRuntimeResponse(
    type:
      | "speech.watch_runtime.status.response"
      | "speech.watch_runtime.install.response"
      | "speech.watch_runtime.remove.response",
    requestId: string,
    error: string | null = null,
  ): Promise<SpeechSettingsResponse> {
    const current = await watchLiveRuntimeStatus(paseoHome);
    return {
      type,
      payload: {
        requestId,
        status: current.status,
        version: current.status === "ready" ? current.state.version : null,
        installedAt: current.status === "ready" ? current.state.installedAt : null,
        error,
      },
    };
  }

  function download(requestId: string, error: string | null): SpeechSettingsResponse {
    return { type: "speech.local_models.download.response", payload: { requestId, error } };
  }

  function remove(requestId: string, error: string | null): SpeechSettingsResponse {
    return { type: "speech.local_models.delete.response", payload: { requestId, error } };
  }

  function requireModels() {
    if (!speech?.listLocalModels || !speech.downloadLocalModel || !speech.deleteLocalModel) {
      throw new Error("Local speech models are unavailable on this computer");
    }
    return {
      list: speech.listLocalModels,
      download: speech.downloadLocalModel,
      delete: speech.deleteLocalModel,
    };
  }

  return { handle };
}

export type SpeechSettingsService = ReturnType<typeof createSpeechSettingsService>;
