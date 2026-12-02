import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import type { DirectKeySource } from "@getpaseo/protocol/direct-key-sources";
import {
  createAiGatewayFetchEnvironment,
  type AiGatewayEnvironment,
} from "../../features/routing/ai-gateway/index.js";

function keyModelEndpoint(base: "claude" | "codex", env: Record<string, string>): URL | null {
  const defaultUrl =
    base === "codex" ? "https://api.openai.com/v1" : "https://api.anthropic.com/v1";
  const configuredUrl = base === "codex" ? env.OPENAI_BASE_URL : env.ANTHROPIC_BASE_URL;
  const endpoint = new URL(configuredUrl?.trim() || defaultUrl);
  if (
    !/^https?:$/.test(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    return null;
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, "")}/models`;
  return endpoint;
}

/** Credential-only GET routes: public model lists are deliberately excluded. */
export async function checkDirectProviderKey(
  source: DirectKeySource,
  env: Record<string, string>,
  environment: AiGatewayEnvironment = createAiGatewayFetchEnvironment(),
): Promise<Pick<ProviderSetupState, "auth" | "instructions">> {
  const apiKey = env[source.env]?.trim();
  if (
    !apiKey ||
    Array.from(apiKey).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  ) {
    return { auth: "required", instructions: "Enter a valid API key. (PROVIDER_KEY_INVALID)" };
  }
  const routes: Record<string, string> = {
    openrouter: "https://openrouter.ai/api/v1/key",
    huggingface: "https://huggingface.co/api/whoami-v2",
    deepseek: "https://api.deepseek.com/user/balance",
  };
  const url = routes[source.modelProvider];
  if (!url)
    return {
      auth: "unknown",
      instructions:
        "Key saved, but this source has no supported nonbillable credential check. A model list does not verify the key. (PROVIDER_KEY_UNVERIFIED)",
    };
  try {
    const response = await environment.request({
      url,
      headers: { Authorization: `Bearer ${apiKey}` },
      timeoutMs: 10_000,
      maxBytes: 2 * 1024 * 1024,
    });
    if (response.status === 401 || response.status === 403)
      return {
        auth: "required",
        instructions: "This API key was rejected. Replace it and try again. (PROVIDER_KEY_INVALID)",
      };
    if (response.status !== 200) throw new Error("PROVIDER_KEY_CHECK_FAILED");
    const body: unknown = JSON.parse(response.body);
    if (!hasCredentialMetadata(source.modelProvider, body))
      throw new Error("PROVIDER_KEY_CHECK_FAILED");
    return {
      auth: "authenticated",
      instructions: "API key accepted. Amble will refresh this source's models.",
    };
  } catch {
    return {
      auth: "unknown",
      instructions:
        "The API key could not be checked. Reconnect and try again. (PROVIDER_KEY_CHECK_FAILED)",
    };
  }
}

function hasCredentialMetadata(provider: string, value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const body = value as Record<string, unknown>;
  if (provider === "huggingface")
    return (
      typeof body.name === "string" && !!body.name && (body.type === "user" || body.type === "org")
    );
  if (provider === "deepseek")
    return typeof body.is_available === "boolean" && Array.isArray(body.balance_infos);
  if (provider === "openrouter") {
    if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) return false;
    const data = body.data as Record<string, unknown>;
    return (
      typeof data.label === "string" &&
      typeof data.usage === "number" &&
      data.is_management_key !== true &&
      data.is_provisioning_key !== true
    );
  }
  return false;
}

function hasModels(body: unknown): boolean {
  if (!body || typeof body !== "object" || !Array.isArray((body as { data?: unknown }).data))
    return false;
  return (body as { data: unknown[] }).data.some(
    (model) =>
      model && typeof model === "object" && typeof (model as { id?: unknown }).id === "string",
  );
}

/** Probe the configured key without CLI login, inference or returning provider output. */
export async function checkNativeProviderKey(
  base: "claude" | "codex",
  env: Record<string, string>,
  environment: AiGatewayEnvironment = createAiGatewayFetchEnvironment(),
): Promise<Pick<ProviderSetupState, "auth" | "instructions">> {
  const apiKey = env[base === "codex" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"]?.trim();
  const failed = (auth: "required" | "unknown", message: string) => ({
    auth,
    instructions: message,
  });
  if (
    !apiKey ||
    Array.from(apiKey).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    })
  )
    return failed("required", "Enter a valid API key. (PROVIDER_KEY_INVALID)");
  try {
    const endpoint = keyModelEndpoint(base, env);
    if (!endpoint)
      return failed(
        "unknown",
        "The provider endpoint could not be checked. (PROVIDER_KEY_CHECK_FAILED)",
      );
    const protectedEndpoint =
      base === "codex" ? "https://api.openai.com/v1/models" : "https://api.anthropic.com/v1/models";
    if (endpoint.toString() !== protectedEndpoint)
      return failed(
        "unknown",
        "This custom endpoint has no supported credential check. A model list does not verify its key. (PROVIDER_KEY_UNVERIFIED)",
      );
    const headers: Record<string, string> =
      base === "codex"
        ? { Authorization: `Bearer ${apiKey}` }
        : { "x-api-key": apiKey, "anthropic-version": "2023-06-01" };
    const response = await environment.request({
      url: endpoint.toString(),
      headers,
      timeoutMs: 10_000,
      maxBytes: 2 * 1024 * 1024,
    });
    if (response.status === 401 || response.status === 403)
      return failed(
        "required",
        "This API key was rejected. Replace it and try again. (PROVIDER_KEY_INVALID)",
      );
    if (response.status < 200 || response.status >= 300)
      return failed(
        "unknown",
        "The API key could not be checked right now. Try again. (PROVIDER_KEY_CHECK_FAILED)",
      );
    const body: unknown = JSON.parse(response.body);
    if (!hasModels(body))
      return failed(
        "unknown",
        "This key reports no available models. Check its access and try again. (PROVIDER_KEY_CHECK_FAILED)",
      );
    return {
      auth: "authenticated",
      instructions: "API key verified. Amble will refresh this provider's models.",
    };
  } catch {
    return failed(
      "unknown",
      "The API key could not be checked. Reconnect and try again. (PROVIDER_KEY_CHECK_FAILED)",
    );
  }
}
