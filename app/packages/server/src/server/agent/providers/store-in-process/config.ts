import { directKeySource } from "@amble/protocol/direct-key-sources";
import { parseSavedLocalModel } from "../../../../features/models/local-model/index.js";
import type { StoreInferenceEndpoint } from "../../../../integrations/store-in-process/index.js";
import { isStoreEndpointAllowed } from "../../../../integrations/store-in-process/index.js";

// These are direct recipients, not a Amble proxy or downloaded provider code.
// Unknown service dialects remain unavailable instead of guessing an endpoint.
const API_ENDPOINTS: Record<
  string,
  Pick<StoreInferenceEndpoint, "baseUrl" | "kind" | "catalog" | "toolTransport">
> = {
  anthropic: { baseUrl: "https://api.anthropic.com/v1", kind: "anthropic", catalog: "models" },
  openai: { baseUrl: "https://api.openai.com/v1", kind: "openai", catalog: "models" },
  deepseek: {
    baseUrl: "https://api.deepseek.com",
    kind: "compatible",
    catalog: "models",
    toolTransport: "json-data",
  },
  google: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    kind: "compatible",
    catalog: "models",
    toolTransport: "json-data",
  },
  mistral: { baseUrl: "https://api.mistral.ai/v1", kind: "compatible", catalog: "models" },
  groq: { baseUrl: "https://api.groq.com/openai/v1", kind: "compatible", catalog: "models" },
  cerebras: { baseUrl: "https://api.cerebras.ai/v1", kind: "compatible", catalog: "models" },
  xai: { baseUrl: "https://api.x.ai/v1", kind: "compatible", catalog: "models" },
  fireworks: {
    baseUrl: "https://api.fireworks.ai/inference/v1",
    kind: "compatible",
    catalog: "configured",
  },
  zai: {
    baseUrl: "https://api.z.ai/api/coding/paas/v4",
    kind: "compatible",
    catalog: "configured",
  },
};

// Xiaomi and MiniMax require provider-specific reasoning replay in tool turns.
// Saved keys remain with their existing owner until that contract is qualified.
// BYOK gateways (OpenRouter, Vercel, Hugging Face) additionally require an exact
// downstream route/recipient policy; a gateway-origin grant is insufficient.

function safeKey(value: string | undefined): string | undefined {
  return value?.trim() && !/[\r\n]|\$\{|\{(?:env|file):/i.test(value) ? value.trim() : undefined;
}

function generationNumber(
  raw: string | undefined,
  max: number,
  integer: boolean,
): number | undefined {
  if (raw === undefined || raw === "") return undefined;
  const value = Number(raw);
  if (
    !Number.isFinite(value) ||
    value < (integer ? 1 : 0) ||
    value > max ||
    (integer && !Number.isInteger(value))
  )
    throw new Error("SOURCE_DENIED");
  return value;
}

export function resolveStoreInferenceEndpoint(input: {
  provider: string;
  baseProvider: string | null;
  params?: Record<string, unknown>;
  env?: Record<string, string>;
}): StoreInferenceEndpoint | null {
  const local = parseSavedLocalModel(input.params, input.env);
  if (local && input.baseProvider === "opencode") {
    if (!isStoreEndpointAllowed(local.model.baseUrl)) return null;
    let url: URL;
    try {
      url = new URL(local.model.baseUrl);
    } catch {
      return null;
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    // Public saved metadata cannot carry a key; only the current host's env owner can.
    const apiKey = safeKey(input.env?.AMBLE_LOCAL_MODEL_API_KEY);
    if (input.env?.AMBLE_LOCAL_MODEL_API_KEY?.trim() && !apiKey) return null;
    try {
      return {
        kind: "compatible",
        baseUrl: url.href.replace(/\/+$/, ""),
        modelPrefix: "local",
        ...(apiKey ? { apiKey } : {}),
        local: {
          provider: local.model.provider,
          modelId: local.model.modelId,
          contextLength: Math.min(
            local.connection.contextLength ?? local.model.contextLength ?? 8192,
            8192,
          ),
          nativeToolCalls:
            local.model.capabilities.tools ??
            ["ollama", "lmstudio", "llamacpp"].includes(local.model.provider),
          temperature: generationNumber(input.env?.AMBLE_LOCAL_MODEL_TEMPERATURE, 2, false),
          maxOutputTokens: generationNumber(
            input.env?.AMBLE_LOCAL_MODEL_MAX_OUTPUT_TOKENS,
            32768,
            true,
          ),
        },
      };
    } catch {
      return null;
    }
  }
  if (!input.provider.startsWith("direct-key-") || input.params?.ambleDirectKey !== true)
    return null;
  const source = directKeySource(String(input.params.ambleDirectKeyProvider ?? ""));
  if (
    !source ||
    source.agent !== input.baseProvider ||
    input.params.ambleDirectModelProvider !== source.modelProvider
  )
    return null;
  const endpoint = API_ENDPOINTS[source.modelProvider];
  const apiKey = safeKey(input.env?.[source.env]);
  if (!endpoint || !apiKey) return null;
  // A saved custom URL must not be silently replaced by a first-party recipient.
  if (
    ["OPENAI_BASE_URL", "ANTHROPIC_BASE_URL"].some(
      (name) =>
        input.env?.[name]?.trim() && input.env[name]!.replace(/\/+$/, "") !== endpoint.baseUrl,
    )
  )
    return null;
  return { ...endpoint, modelPrefix: source.modelProvider, apiKey };
}
