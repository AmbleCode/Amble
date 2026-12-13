// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Speech settings travel in their own additive RPCs
// (docs/adr/0098-speech-settings.md) so existing daemon-config payloads stay unchanged.
import { z } from "zod";

// Per-site settings mirror config.json. Unknown providers remain parseable by older
// clients; the feature UI decides whether it knows how to edit them.
const ModelFields = { model: z.string().optional() };
const OpenAiReadFields = {
  ...ModelFields,
  hasApiKey: z.boolean(),
  baseUrl: z.string().optional(),
};
const SttReadFields = {
  language: z.string().optional(),
  confidenceThreshold: z.number().optional(),
};
const LocalTtsFields = { speakerId: z.number().int().optional(), speed: z.number().optional() };

const LiveVoiceProviderIdList = ["gemini", "qwen", "grok"] as const;

export const LiveVoiceProviderSettingsSchema = z
  .object({
    hasApiKey: z.boolean(),
    model: z.string().optional(),
    voice: z.string().optional(),
  })
  .passthrough();

export const LiveVoiceSettingsSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(LiveVoiceProviderIdList).nullable(),
    providers: z.record(z.string(), LiveVoiceProviderSettingsSchema),
  })
  .passthrough();

export const LiveVoiceSettingsPatchSchema = z
  .object({
    enabled: z.boolean().nullable().optional(),
    provider: z.enum(LiveVoiceProviderIdList).nullable().optional(),
    providers: z
      .record(
        z.string(),
        z
          .object({
            apiKey: z.string().nullable().optional(),
            model: z.string().nullable().optional(),
            voice: z.string().nullable().optional(),
            endpoint: z.string().nullable().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

export const SpeechSttSettingsSchema = z.union([
  z
    .object({ provider: z.literal("local"), ...ModelFields, language: z.string().optional() })
    .passthrough(),
  z.object({ provider: z.literal("openai"), ...OpenAiReadFields, ...SttReadFields }).passthrough(),
  z.object({ provider: z.string(), ...ModelFields }).passthrough(),
]);
export const SpeechTtsSettingsSchema = z.union([
  z.object({ provider: z.literal("local"), ...ModelFields, ...LocalTtsFields }).passthrough(),
  z
    .object({ provider: z.literal("openai"), ...OpenAiReadFields, voice: z.string().optional() })
    .passthrough(),
  z.object({ provider: z.string(), ...ModelFields }).passthrough(),
]);

export const SpeechSettingsSchema = z
  .object({
    dictation: z.object({ enabled: z.boolean(), stt: SpeechSttSettingsSchema }).passthrough(),
    voiceMode: z
      .object({
        enabled: z.boolean(),
        stt: SpeechSttSettingsSchema,
        tts: SpeechTtsSettingsSchema,
        llm: z
          .object({ provider: z.string().optional(), model: z.string().optional() })
          .passthrough()
          .optional(),
        turnDetection: z.object({ provider: z.string().optional() }).passthrough().optional(),
      })
      .passthrough(),
    // A speech-to-speech call at a provider. Additive: an older host omits it and the page
    // shows no live option. Keys are never reported, only whether each provider has one.
    liveVoice: LiveVoiceSettingsSchema.optional(),
  })
  .passthrough();

const ModelPatchFields = { model: z.string().nullable().optional() };
const OpenAiPatchFields = {
  ...ModelPatchFields,
  apiKey: z.string().nullable().optional(),
  baseUrl: z.string().nullable().optional(),
};
const SttPatchFields = {
  language: z.string().nullable().optional(),
  confidenceThreshold: z.number().nullable().optional(),
};
const LocalTtsPatchFields = {
  speakerId: z.number().int().nullable().optional(),
  speed: z.number().nullable().optional(),
};
const SpeechSttSettingsPatchSchema = z.union([
  z
    .object({
      provider: z.literal("local"),
      ...ModelPatchFields,
      language: z.string().nullable().optional(),
    })
    .passthrough(),
  z
    .object({ provider: z.literal("openai"), ...OpenAiPatchFields, ...SttPatchFields })
    .passthrough(),
  z.object({ provider: z.string().nullable() }).passthrough(),
  z
    .object({ provider: z.undefined().optional(), ...OpenAiPatchFields, ...SttPatchFields })
    .passthrough(),
]);
const SpeechTtsSettingsPatchSchema = z.union([
  z
    .object({ provider: z.literal("local"), ...ModelPatchFields, ...LocalTtsPatchFields })
    .passthrough(),
  z
    .object({
      provider: z.literal("openai"),
      ...OpenAiPatchFields,
      voice: z.string().nullable().optional(),
    })
    .passthrough(),
  z.object({ provider: z.string().nullable() }).passthrough(),
  z
    .object({
      provider: z.undefined().optional(),
      ...OpenAiPatchFields,
      ...LocalTtsPatchFields,
      voice: z.string().nullable().optional(),
    })
    .passthrough(),
]);
export const SpeechSettingsPatchSchema = z
  .object({
    dictation: z
      .object({
        enabled: z.boolean().nullable().optional(),
        stt: SpeechSttSettingsPatchSchema.optional(),
      })
      .passthrough()
      .optional(),
    voiceMode: z
      .object({
        enabled: z.boolean().nullable().optional(),
        stt: SpeechSttSettingsPatchSchema.optional(),
        tts: SpeechTtsSettingsPatchSchema.optional(),
        llm: z
          .object({
            provider: z.string().nullable().optional(),
            model: z.string().nullable().optional(),
          })
          .passthrough()
          .optional(),
        turnDetection: z
          .object({ provider: z.string().nullable().optional() })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
    liveVoice: LiveVoiceSettingsPatchSchema.optional(),
  })
  .passthrough();

export type SpeechSettings = z.infer<typeof SpeechSettingsSchema>;
export type SpeechSettingsPatch = z.infer<typeof SpeechSettingsPatchSchema>;

// ---------------------------------------------------------------------------
// Local speech models: catalog, install state, download, delete.
// ---------------------------------------------------------------------------

export const LocalSpeechModelSchema = z
  .object({
    id: z.string(),
    // "stt" or "tts".
    kind: z.string(),
    label: z.string(),
    description: z.string(),
    languages: z.array(z.string()),
    downloadSizeBytes: z.number(),
    isDefault: z.boolean(),
    // Selected by an enabled feature; the daemon keeps it installed.
    inUse: z.boolean(),
    // "installed" | "not_installed" | "downloading" | "extracting" | "failed".
    status: z.string(),
    receivedBytes: z.number().optional(),
    totalBytes: z.number().optional(),
    error: z.string().optional(),
  })
  .passthrough();

export type LocalSpeechModel = z.infer<typeof LocalSpeechModelSchema>;

export const SpeechLocalModelsListRequestSchema = z.object({
  type: z.literal("speech.local_models.list.request"),
  requestId: z.string(),
});

export const SpeechLocalModelsDownloadRequestSchema = z.object({
  type: z.literal("speech.local_models.download.request"),
  requestId: z.string(),
  modelId: z.string(),
});

export const SpeechLocalModelsDeleteRequestSchema = z.object({
  type: z.literal("speech.local_models.delete.request"),
  requestId: z.string(),
  modelId: z.string(),
});

export const SpeechLocalModelsListResponseSchema = z.object({
  type: z.literal("speech.local_models.list.response"),
  payload: z.object({
    requestId: z.string(),
    models: z.array(LocalSpeechModelSchema),
    error: z.string().nullable(),
  }),
});

// Resolves once the download starts; poll the list for progress.
export const SpeechLocalModelsDownloadResponseSchema = z.object({
  type: z.literal("speech.local_models.download.response"),
  payload: z.object({
    requestId: z.string(),
    error: z.string().nullable(),
  }),
});

export const SpeechLocalModelsDeleteResponseSchema = z.object({
  type: z.literal("speech.local_models.delete.response"),
  payload: z.object({
    requestId: z.string(),
    error: z.string().nullable(),
  }),
});

// ---------------------------------------------------------------------------
// Speech settings: read and update (additive; gated by server_info.features.speechSettings).
// ---------------------------------------------------------------------------

export const SpeechSettingsGetRequestSchema = z.object({
  type: z.literal("speech.settings.get.request"),
  requestId: z.string(),
});

export const SpeechSettingsUpdateRequestSchema = z.object({
  type: z.literal("speech.settings.update.request"),
  requestId: z.string(),
  patch: SpeechSettingsPatchSchema,
});

const SpeechSettingsResponsePayloadSchema = z.object({
  requestId: z.string(),
  // Null only when `error` is set. Credentials are never returned, only `hasApiKey`.
  features: SpeechSettingsSchema.nullable(),
  // Setting path -> environment variable that currently overrides it.
  envOverrides: z.record(z.string(), z.string()),
  error: z.string().nullable(),
});

export const SpeechSettingsGetResponseSchema = z.object({
  type: z.literal("speech.settings.get.response"),
  payload: SpeechSettingsResponsePayloadSchema,
});

export const SpeechSettingsUpdateResponseSchema = z.object({
  type: z.literal("speech.settings.update.response"),
  payload: SpeechSettingsResponsePayloadSchema,
});
