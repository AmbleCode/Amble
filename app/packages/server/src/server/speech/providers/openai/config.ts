// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isOfficialOpenAiBaseUrl } from "@getpaseo/protocol/speech/openai-endpoint";
import type { OpenAI } from "openai";
import { z } from "zod";

import type { PersistedConfig } from "../../../persisted-config.js";
import type { RequestedSpeechProviders } from "../../speech-types.js";
import type { STTConfig } from "./stt.js";
import type { TTSConfig } from "./tts.js";

export const DEFAULT_OPENAI_STT_MODEL = "gpt-transcribe";
export const DEFAULT_CUSTOM_STT_MODEL = "whisper-1";
export const DEFAULT_OPENAI_TTS_MODEL = "tts-1";
export type OpenAiSttFeature = "dictation" | "voiceMode";
export type OpenAiEndpointKind = "official_openai" | "custom_compatible";

export interface OpenAiClientTarget {
  endpointKind: OpenAiEndpointKind;
  baseUrl: string | undefined;
  apiKey: string | undefined;
}

export interface ResolvedOpenAiEndpoint extends OpenAiClientTarget {
  baseUrlEnv: string | undefined;
  apiKeyEnv: string | undefined;
}

export interface OpenAiSpeechProviderConfig {
  dictationStt?: Partial<STTConfig>;
  stt?: Partial<STTConfig>;
  tts?: Partial<TTSConfig>;
}

const OptionalFiniteNumberSchema = z
  .union([z.number(), z.string().trim().min(1)])
  .pipe(z.coerce.number<string | number>().finite())
  .optional();

export function firstNonEmptyString(...values: (string | undefined)[]): string | undefined {
  return values.map((value) => value?.trim()).find((value) => Boolean(value));
}

function firstEnvValue(
  env: NodeJS.ProcessEnv,
  names: string[],
): { value: string; name: string } | undefined {
  for (const name of names) {
    const trimmed = env[name]?.trim();
    if (trimmed) {
      return { value: trimmed, name };
    }
  }
  return undefined;
}

export function classifyOpenAiBaseUrl(url: string | undefined): OpenAiEndpointKind {
  return isOfficialOpenAiBaseUrl(url) ? "official_openai" : "custom_compatible";
}

export function isGptTranscribeModel(model: string): boolean {
  return model === "gpt-transcribe" || model.startsWith("gpt-transcribe-");
}

export function isRetiringOpenAiSttModel(model: string): boolean {
  if (model === "whisper-1") {
    return true;
  }
  if (model === "gpt-4o-transcribe" || model.startsWith("gpt-4o-transcribe-")) {
    return true;
  }
  if (model === "gpt-4o-mini-transcribe" || model.startsWith("gpt-4o-mini-transcribe-")) {
    return true;
  }
  return false;
}

export function resolveOpenAiSttModel(
  endpointKind: OpenAiEndpointKind,
  configuredModel: string | undefined,
): string {
  const configured = firstNonEmptyString(configuredModel);
  if (endpointKind === "official_openai") {
    if (configured === undefined || isRetiringOpenAiSttModel(configured)) {
      return DEFAULT_OPENAI_STT_MODEL;
    }
    return configured;
  }
  return configured ?? DEFAULT_CUSTOM_STT_MODEL;
}

export function resolveOpenAiClientTarget(site: {
  apiKey?: string;
  baseUrl?: string;
}): OpenAiClientTarget {
  const baseUrl = firstNonEmptyString(site.baseUrl);
  const apiKey = firstNonEmptyString(site.apiKey);
  return {
    endpointKind: classifyOpenAiBaseUrl(baseUrl),
    baseUrl,
    apiKey,
  };
}

export function isOpenAiEndpointUsable(
  site: { apiKey?: string; baseUrl?: string } | undefined,
): boolean {
  if (!site) {
    return false;
  }
  const target = resolveOpenAiClientTarget(site);
  return target.endpointKind === "custom_compatible" || target.apiKey !== undefined;
}

/** Loads the OpenAI SDK and builds the client on the first call; later calls share it. */
export function createOpenAiClient(target: OpenAiClientTarget): () => Promise<OpenAI> {
  let client: Promise<OpenAI> | undefined;
  return () =>
    (client ??= import("openai").then((sdk) => new sdk.OpenAI(openAiClientOptions(target))));
}

function openAiClientOptions(
  target: OpenAiClientTarget,
): NonNullable<ConstructorParameters<typeof OpenAI>[0]> {
  if (target.endpointKind === "custom_compatible") {
    // Never forward host OPENAI_ORG_ID or OPENAI_PROJECT_ID to third-party servers.
    if (target.apiKey === undefined) {
      return {
        apiKey: "unused",
        baseURL: target.baseUrl,
        defaultHeaders: { Authorization: null },
        organization: null,
        project: null,
      };
    }
    return {
      apiKey: target.apiKey,
      baseURL: target.baseUrl,
      organization: null,
      project: null,
    };
  }

  return {
    apiKey: target.apiKey,
    ...(target.baseUrl ? { baseURL: target.baseUrl } : {}),
  };
}

export function resolveOpenAiEndpoint(
  role: "stt" | "tts",
  site: { apiKey?: string; baseUrl?: string } | undefined,
  env: NodeJS.ProcessEnv,
): ResolvedOpenAiEndpoint {
  const siteBaseUrl = firstNonEmptyString(site?.baseUrl);
  const siteApiKey = firstNonEmptyString(site?.apiKey);
  const envBaseUrl =
    siteBaseUrl === undefined
      ? firstEnvValue(env, [`OPENAI_${role.toUpperCase()}_BASE_URL`, "OPENAI_BASE_URL"])
      : undefined;
  const baseUrl = siteBaseUrl ?? envBaseUrl?.value;
  const endpointKind = classifyOpenAiBaseUrl(baseUrl);
  const official = endpointKind === "official_openai";
  const sharedBaseUrl = env.OPENAI_BASE_URL?.trim();
  const roleBaseUrl = env[`OPENAI_${role.toUpperCase()}_BASE_URL`]?.trim();
  // A custom baseUrl saved on a site never inherits host OpenAI keys, unless the
  // environment names that same address.
  const takesRoleKey =
    official ||
    siteBaseUrl === undefined ||
    siteBaseUrl === roleBaseUrl ||
    siteBaseUrl === sharedBaseUrl;
  // The shared OPENAI_API_KEY belongs to OpenAI, or to the address set beside it in the
  // environment. Another server gets only a key of its own.
  const takesSharedKey = official || baseUrl === sharedBaseUrl;
  const keyNames = [
    ...(takesRoleKey ? [`OPENAI_${role.toUpperCase()}_API_KEY`] : []),
    ...(takesSharedKey ? ["OPENAI_API_KEY"] : []),
  ];
  const envApiKey = siteApiKey === undefined ? firstEnvValue(env, keyNames) : undefined;

  return {
    endpointKind,
    baseUrl,
    baseUrlEnv: envBaseUrl?.name,
    apiKey: siteApiKey ?? envApiKey?.value,
    apiKeyEnv: envApiKey?.name,
  };
}

type Features = NonNullable<PersistedConfig["features"]>;
type SttSite = NonNullable<NonNullable<Features["dictation"]>["stt"]>;
type TtsSite = NonNullable<NonNullable<Features["voiceMode"]>["tts"]>;

function resolveStt(
  site: SttSite | undefined,
  env: NodeJS.ProcessEnv,
): Partial<STTConfig> | undefined {
  const config = site?.provider === "openai" ? site : undefined;
  const endpoint = resolveOpenAiEndpoint("stt", config, env);
  if (!isOpenAiEndpointUsable(endpoint)) {
    return undefined;
  }
  const model = resolveOpenAiSttModel(
    endpoint.endpointKind,
    firstNonEmptyString(env.STT_MODEL, config?.model),
  );
  const confidenceThreshold = OptionalFiniteNumberSchema.parse(
    firstNonEmptyString(env.STT_CONFIDENCE_THRESHOLD) ?? config?.confidenceThreshold,
  );
  return {
    ...(endpoint.apiKey ? { apiKey: endpoint.apiKey } : {}),
    ...(endpoint.baseUrl ? { baseUrl: endpoint.baseUrl } : {}),
    model,
    ...(confidenceThreshold !== undefined ? { confidenceThreshold } : {}),
  };
}

function resolveTtsBaseUrl(site: TtsSite | undefined, env: NodeJS.ProcessEnv): string | undefined {
  const config = site?.provider === "openai" ? site : undefined;
  return firstNonEmptyString(config?.baseUrl, env.OPENAI_TTS_BASE_URL, env.OPENAI_BASE_URL);
}

/**
 * OpenAI's own speech output was removed. The "openai" voice engine now means an
 * OpenAI-compatible server, so it needs an address other than OpenAI's.
 */
export function hasOpenAiCompatibleTtsServer(
  site: TtsSite | undefined,
  env: NodeJS.ProcessEnv,
): boolean {
  return !isOfficialOpenAiBaseUrl(resolveTtsBaseUrl(site, env));
}

function resolveTts(
  site: TtsSite | undefined,
  env: NodeJS.ProcessEnv,
): Partial<TTSConfig> | undefined {
  const config = site?.provider === "openai" ? site : undefined;
  const endpoint = resolveOpenAiEndpoint("tts", config, env);
  if (!isOpenAiEndpointUsable(endpoint) || !hasOpenAiCompatibleTtsServer(site, env)) {
    return undefined;
  }
  return {
    ...(endpoint.apiKey ? { apiKey: endpoint.apiKey } : {}),
    ...(endpoint.baseUrl ? { baseUrl: endpoint.baseUrl } : {}),
    model: firstNonEmptyString(env.TTS_MODEL, config?.model) ?? DEFAULT_OPENAI_TTS_MODEL,
    voice: firstNonEmptyString(env.TTS_VOICE, config?.voice) ?? "alloy",
    responseFormat: "pcm",
  };
}

export function resolveOpenAiSpeechConfig(params: {
  env: NodeJS.ProcessEnv;
  persisted: PersistedConfig;
  providers: RequestedSpeechProviders;
}): OpenAiSpeechProviderConfig | undefined {
  const { env, persisted } = params;
  const dictationStt = resolveStt(persisted.features?.dictation?.stt, env);
  const stt = resolveStt(persisted.features?.voiceMode?.stt, env);
  const tts = resolveTts(persisted.features?.voiceMode?.tts, env);
  if (!dictationStt && !stt && !tts) return undefined;
  return {
    ...(dictationStt ? { dictationStt } : {}),
    ...(stt ? { stt } : {}),
    ...(tts ? { tts } : {}),
  };
}
