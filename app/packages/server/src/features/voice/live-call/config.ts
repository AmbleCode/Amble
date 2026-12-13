// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import {
  LIVE_CALL_PROVIDER_IDS,
  type LiveCallProviderId,
  type LiveCallRequest,
} from "@getpaseo/protocol/live-voice";

import { DEFAULT_LIVE_CALL_MODELS } from "./protocols.js";
import type { LiveCallResolvedConfig } from "./types.js";

/**
 * `features.liveVoice` in the computer's config. Absent, `enabled` false or a provider with no
 * key all mean a live call is not offered; nothing is enabled by installing the app.
 */
export const LiveVoiceProviderConfigSchema = z
  .object({
    apiKey: z.string().trim().min(1).optional(),
    model: z.string().trim().min(1).max(120).optional(),
    voice: z.string().trim().min(1).max(60).optional(),
    /** A provider or self-hosted gateway address, when it is not the provider's own. */
    endpoint: z.string().trim().url().optional(),
  })
  .strict();

export const FeatureLiveVoiceSchema = z
  .object({
    enabled: z.boolean().optional(),
    /** The provider the app offers first; the app may ask for another one it was given a key for. */
    provider: z.enum(LIVE_CALL_PROVIDER_IDS).optional(),
    providers: z
      .object({
        gemini: LiveVoiceProviderConfigSchema.optional(),
        qwen: LiveVoiceProviderConfigSchema.optional(),
        grok: LiveVoiceProviderConfigSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type FeatureLiveVoice = z.infer<typeof FeatureLiveVoiceSchema>;

const ENV_KEYS: Record<LiveCallProviderId, readonly string[]> = {
  gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
  qwen: ["DASHSCOPE_API_KEY", "QWEN_API_KEY"],
  grok: ["XAI_API_KEY"],
};

const ENV_ENDPOINTS: Record<LiveCallProviderId, string> = {
  gemini: "AMBLE_LIVE_GEMINI_URL",
  qwen: "AMBLE_LIVE_QWEN_URL",
  grok: "AMBLE_LIVE_GROK_URL",
};

export interface LiveVoiceProviderSnapshot {
  provider: LiveCallProviderId;
  hasKey: boolean;
  model: string;
  voice: string | null;
}

export interface LiveVoiceSnapshot {
  enabled: boolean;
  provider: LiveCallProviderId | null;
  providers: LiveVoiceProviderSnapshot[];
}

/** What the settings screen reads: whether the feature is on and which providers have a key. */
export function readLiveVoiceSnapshot(params: {
  config: FeatureLiveVoice | undefined;
  env: NodeJS.ProcessEnv;
}): LiveVoiceSnapshot {
  const { config, env } = params;
  return {
    enabled: config?.enabled === true,
    provider: config?.provider ?? null,
    providers: LIVE_CALL_PROVIDER_IDS.map((provider) => ({
      provider,
      hasKey: resolveApiKey(provider, config, env) !== null,
      model: config?.providers?.[provider]?.model ?? DEFAULT_LIVE_CALL_MODELS[provider],
      voice: config?.providers?.[provider]?.voice ?? null,
    })),
  };
}

function resolveApiKey(
  provider: LiveCallProviderId,
  config: FeatureLiveVoice | undefined,
  env: NodeJS.ProcessEnv,
): { key: string; source: "config" | "env" } | null {
  const configured = config?.providers?.[provider]?.apiKey?.trim();
  if (configured) return { key: configured, source: "config" };
  for (const name of ENV_KEYS[provider]) {
    const value = env[name]?.trim();
    if (value) return { key: value, source: "env" };
  }
  return null;
}

export type LiveCallResolution =
  | { ok: true; config: LiveCallResolvedConfig; endpoint?: string }
  | { ok: false; code: "off" | "provider_off" | "missing_key"; message: string };

/**
 * Resolves one call's provider, model, voice and key. The key comes from the computer's own
 * config or its environment and is never sent to the app.
 */
export function resolveLiveCall(params: {
  config: FeatureLiveVoice | undefined;
  env: NodeJS.ProcessEnv;
  request: LiveCallRequest;
}): LiveCallResolution {
  const { config, env, request } = params;
  if (config?.enabled !== true) {
    return {
      ok: false,
      code: "off",
      message: "Live voice calls are off. Turn them on in Settings > Voice.",
    };
  }
  const providerConfig = config.providers?.[request.provider];
  const credentials = resolveApiKey(request.provider, config, env);
  if (!credentials) {
    return {
      ok: false,
      code: "missing_key",
      message: `Add a ${request.provider} key on this computer to start a live call.`,
    };
  }
  const endpoint =
    providerConfig?.endpoint?.trim() || env[ENV_ENDPOINTS[request.provider]]?.trim() || undefined;
  const voice = request.voice ?? providerConfig?.voice ?? undefined;
  return {
    ok: true,
    config: {
      provider: request.provider,
      model: request.model ?? providerConfig?.model ?? DEFAULT_LIVE_CALL_MODELS[request.provider],
      ...(voice ? { voice } : {}),
      apiKey: credentials.key,
      keySource: credentials.source,
    },
    ...(endpoint ? { endpoint } : {}),
  };
}

/**
 * What the provider is told about this call. A live call in this build runs at the provider
 * with no tools, so the brief says so plainly rather than letting the model pretend it can
 * act: work the user wants done belongs to the chat.
 */
export function buildLiveCallInstructions(params: {
  botName?: string;
  language?: string;
}): string {
  const name = params.botName?.trim() || "Amble";
  const language = params.language?.trim();
  return [
    `You are ${name}, speaking with the user by voice through Amble.`,
    "Keep replies short and natural: this is a spoken conversation, so never read out code, tables, lists or file paths.",
    "You have no tools and cannot run anything, read the user's files, or change their computer on this call. If they ask for work like that, say it needs a message in the chat and offer to hear it now anyway.",
    "Never claim you did, sent, booked or checked something.",
    ...(language ? [`Speak ${language} unless the user switches language.`] : []),
  ].join(" ");
}
