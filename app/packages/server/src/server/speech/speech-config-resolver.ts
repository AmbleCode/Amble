// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

import type { PersistedConfig } from "../persisted-config.js";
import type { AmbleOpenAIConfig, AmbleSpeechConfig } from "../bootstrap.js";
import { resolveLocalSpeechConfig } from "./providers/local/config.js";
import {
  hasOpenAiCompatibleTtsServer,
  resolveOpenAiSpeechConfig,
} from "./providers/openai/config.js";
import {
  SpeechProviderIdSchema,
  type RequestedSpeechProvider,
  type RequestedSpeechProviders,
} from "./speech-types.js";

const OptionalSpeechProviderSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(SpeechProviderIdSchema)
  .optional();

const OptionalBooleanFlagSchema = z
  .union([z.boolean(), z.string().trim().toLowerCase()])
  .optional()
  .transform((value) => {
    if (typeof value === "boolean") {
      return value;
    }
    if (value === undefined) {
      return undefined;
    }
    if (["1", "true", "yes", "y", "on"].includes(value)) {
      return true;
    }
    if (["0", "false", "no", "n", "off"].includes(value)) {
      return false;
    }
    return undefined;
  });

const RequestedSpeechProvidersSchema = z.object({
  dictationStt: OptionalSpeechProviderSchema.default("local"),
  voiceTurnDetection: OptionalSpeechProviderSchema.default("local"),
  voiceStt: OptionalSpeechProviderSchema.default("local"),
  voiceTts: OptionalSpeechProviderSchema.default("local"),
});

// Dictation is on unless turned off. Voice mode is opt-in: it downloads its own models and
// runs a hidden agent, so a host only pays for it once someone turns it on.
export const DICTATION_ENABLED_BY_DEFAULT = true;
export const VOICE_MODE_ENABLED_BY_DEFAULT = false;

function resolveOptionalBooleanFlag(value: unknown, fallback: boolean): boolean {
  return OptionalBooleanFlagSchema.parse(value) ?? fallback;
}

interface FeatureProviderInputs {
  configuredValue: string | undefined;
  enabled: boolean;
}

function firstSpeechDefinedValue<T>(values: Array<T | null | undefined>): T | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null) {
      return value;
    }
  }
  return undefined;
}

/** The cloud runtime is configured by LYRE_CLOUD_COMPUTER_ID (see features/cloud/cloud-runtime). */
function isCloudComputer(env: NodeJS.ProcessEnv): boolean {
  return typeof env.LYRE_CLOUD_COMPUTER_ID === "string" && env.LYRE_CLOUD_COMPUTER_ID.length > 0;
}

function buildFeatureProviderInputs(params: {
  env: NodeJS.ProcessEnv;
  persisted: PersistedConfig;
}): Record<keyof RequestedSpeechProviders, FeatureProviderInputs> {
  const voiceModeEnabled = resolveOptionalBooleanFlag(
    firstSpeechDefinedValue<string | boolean>([
      params.env.PASEO_VOICE_MODE_ENABLED,
      params.persisted.features?.voiceMode?.enabled,
    ]),
    VOICE_MODE_ENABLED_BY_DEFAULT,
  );
  // An Amble Cloud computer is headless and small. Local dictation would download and unpack a
  // ~600 MB model on every first boot, which starves a 1 vCPU VM for minutes (measured live on
  // Fly, 2026-11-19: heartbeats, exec and the stop command all stalled). So dictation is off by
  // default there; an explicit env or persisted setting still turns it on.
  const dictationDefault = isCloudComputer(params.env) ? false : DICTATION_ENABLED_BY_DEFAULT;
  return {
    dictationStt: {
      configuredValue: firstSpeechDefinedValue<string>([
        params.env.PASEO_DICTATION_STT_PROVIDER,
        params.persisted.features?.dictation?.stt?.provider,
      ]),
      enabled: resolveOptionalBooleanFlag(
        firstSpeechDefinedValue<string | boolean>([
          params.env.PASEO_DICTATION_ENABLED,
          params.persisted.features?.dictation?.enabled,
        ]),
        dictationDefault,
      ),
    },
    voiceTurnDetection: {
      configuredValue: firstSpeechDefinedValue<string>([
        params.env.PASEO_VOICE_TURN_DETECTION_PROVIDER,
        params.persisted.features?.voiceMode?.turnDetection?.provider,
      ]),
      enabled: voiceModeEnabled,
    },
    voiceStt: {
      configuredValue: firstSpeechDefinedValue<string>([
        params.env.PASEO_VOICE_STT_PROVIDER,
        params.persisted.features?.voiceMode?.stt?.provider,
      ]),
      enabled: voiceModeEnabled,
    },
    voiceTts: {
      configuredValue: firstSpeechDefinedValue<string>([
        params.env.PASEO_VOICE_TTS_PROVIDER,
        params.persisted.features?.voiceMode?.tts?.provider,
      ]),
      enabled: voiceModeEnabled,
    },
  };
}

function buildRequestedFeatureProvider(
  inputs: FeatureProviderInputs,
  parsedValue: z.infer<typeof SpeechProviderIdSchema>,
): RequestedSpeechProvider {
  return {
    provider: parsedValue,
    explicit: inputs.configuredValue !== undefined,
    enabled: inputs.enabled,
  };
}

/** The saved or environment choice is OpenAI's removed speech output. */
export function picksRetiredOpenAiVoice(params: {
  env: NodeJS.ProcessEnv;
  persisted: PersistedConfig;
}): boolean {
  const site = params.persisted.features?.voiceMode?.tts;
  const provider = params.env.PASEO_VOICE_TTS_PROVIDER ?? site?.provider;
  return (
    provider?.trim().toLowerCase() === "openai" && !hasOpenAiCompatibleTtsServer(site, params.env)
  );
}

export function resolveRequestedSpeechProviders(params: {
  env: NodeJS.ProcessEnv;
  persisted: PersistedConfig;
}): RequestedSpeechProviders {
  const featureProviders = buildFeatureProviderInputs(params);

  const parsed = RequestedSpeechProvidersSchema.parse({
    dictationStt: featureProviders.dictationStt.configuredValue ?? "local",
    voiceTurnDetection: featureProviders.voiceTurnDetection.configuredValue ?? "local",
    voiceStt: featureProviders.voiceStt.configuredValue ?? "local",
    voiceTts: picksRetiredOpenAiVoice(params)
      ? "local"
      : (featureProviders.voiceTts.configuredValue ?? "local"),
  });

  return {
    dictationStt: buildRequestedFeatureProvider(featureProviders.dictationStt, parsed.dictationStt),
    voiceTurnDetection: buildRequestedFeatureProvider(
      featureProviders.voiceTurnDetection,
      parsed.voiceTurnDetection,
    ),
    voiceStt: buildRequestedFeatureProvider(featureProviders.voiceStt, parsed.voiceStt),
    voiceTts: buildRequestedFeatureProvider(featureProviders.voiceTts, parsed.voiceTts),
  };
}

export function resolveSpeechConfig(params: {
  paseoHome: string;
  env: NodeJS.ProcessEnv;
  persisted: PersistedConfig;
}): {
  openai: AmbleOpenAIConfig | undefined;
  speech: AmbleSpeechConfig;
} {
  const providers = resolveRequestedSpeechProviders({
    env: params.env,
    persisted: params.persisted,
  });

  const local = resolveLocalSpeechConfig({
    paseoHome: params.paseoHome,
    env: params.env,
    persisted: params.persisted,
    providers,
  });

  const openai = resolveOpenAiSpeechConfig({
    env: params.env,
    persisted: params.persisted,
    providers,
  });

  return {
    openai,
    speech: {
      providers,
      localModelsDir: local.modelsDir,
      sttLanguages: local.sttLanguages,
      ...(local.local ? { local: local.local } : {}),
    },
  };
}
