import { AiGatewayModelSchema, type AiGatewayModel } from "@getpaseo/protocol/ai-gateway";

/**
 * Host-side probe for a user-owned OpenAI-compatible AI gateway (for example a
 * self-hosted LiteLLM or a similar gateway). The gateway stays with its operator: Amble only asks for its
 * model list and reports reachability. No upstream credential is read, stored or
 * inferred here.
 */

export interface AiGatewayProbeHttpResponse {
  status: number;
  body: string;
}

export interface AiGatewayEnvironment {
  request(input: {
    url: string;
    headers: Record<string, string>;
    timeoutMs: number;
    maxBytes: number;
  }): Promise<AiGatewayProbeHttpResponse>;
}

export interface AiGatewayProbeInput {
  baseUrl: string;
  apiKey?: string;
}

export interface AiGatewayProbeResult {
  status: "reachable" | "unauthorized" | "unreachable";
  resolvedBaseUrl: string;
  models: AiGatewayModelDetail[];
  modelsTruncated: boolean;
  error: string | null;
}

/**
 * Gateway model metadata beyond the OpenAI list shape. Some gateways report context and
 * capability fields; the provider maps them onto agent model definitions. They are not
 * part of the RPC wire contract (the session strips them to `AiGatewayModel`).
 */
export interface AiGatewayModelDetail extends AiGatewayModel {
  contextLength?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  capabilities?: {
    toolCalling?: boolean;
    reasoning?: boolean;
    thinking?: boolean;
  };
}

/** One stalled response should not hold a setup sheet open. */
export const AI_GATEWAY_PROBE_TIMEOUT_MS = 10_000;
/** Enough for a large router catalog, small enough to refuse an unbounded body. */
export const AI_GATEWAY_PROBE_MAX_BYTES = 2 * 1024 * 1024;
/** A snapshot, not a catalog mirror. The count is reported when the list is capped. */
export const AI_GATEWAY_MAX_MODELS = 2000;

const MAX_ERROR_CHARS = 500;
/**
 * Mirrors the `resolvedBaseUrl` bound in the probe response schema. A normalized URL
 * that would not fit the contract is rejected here instead of emitting an unparsable
 * reply.
 */
const MAX_BASE_URL_CHARS = 2000;
/**
 * HTTP header values cannot carry control characters. An invalid key is rejected before
 * any request is built so a fetch/Headers exception can never echo the key back.
 */
function isHeaderSafeValue(value: string): boolean {
  return Array.from(value).every((character) => {
    const code = character.charCodeAt(0);
    return code === 0x09 || (code >= 0x20 && code !== 0x7f);
  });
}

/**
 * Normalize what the user typed into the OpenAI-compatible base URL. Gateways are
 * commonly reachable at their site root, and the OpenAI surface lives under `/v1`;
 * a path that already ends in `/v1` is kept as-is. Query and hash are dropped so a
 * pasted dashboard URL cannot smuggle parameters into the probe.
 */
export function resolveAiGatewayBaseUrl(raw: string): { baseUrl: string } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: "Enter the gateway address." };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return {
      error: "That is not a valid URL. Include the scheme, for example http://127.0.0.1:20128.",
    };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { error: "The gateway address must start with http:// or https://." };
  }
  if (!url.hostname) {
    return { error: "The gateway address needs a host name." };
  }
  const path = url.pathname.replace(/\/+$/u, "");
  const basePath = path.endsWith("/v1") ? path : `${path}/v1`;
  const baseUrl = `${url.protocol}//${url.host}${basePath}`;
  if (baseUrl.length > MAX_BASE_URL_CHARS) {
    return { error: "The gateway address is too long." };
  }
  return { baseUrl };
}

function parseModelList(body: string): AiGatewayModelDetail[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const entries = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { data?: unknown }).data)
      ? (parsed as { data: unknown[] }).data
      : null;
  if (!entries) {
    return null;
  }
  const models: AiGatewayModelDetail[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const model = readModelEntry(entry);
    if (!model || seen.has(model.id)) continue;
    seen.add(model.id);
    models.push(model);
  }
  return models;
}

/**
 * Read one model entry and validate its identity against the shared response schema.
 * Entries the contract cannot carry (for example an over-long id) are dropped instead
 * of truncated or emitted, so a single bad row cannot poison the whole reply. Reported
 * gateway metadata is carried alongside for the provider, bounded to positive integers.
 */
function readModelEntry(entry: unknown): AiGatewayModelDetail | null {
  const candidate = buildModelCandidate(entry);
  if (!candidate) {
    return null;
  }
  const parsed = AiGatewayModelSchema.safeParse(candidate);
  if (!parsed.success) {
    return null;
  }
  return { ...parsed.data, ...readModelMetadata(entry) };
}

function readModelMetadata(entry: unknown): Partial<AiGatewayModelDetail> {
  if (!entry || typeof entry !== "object") {
    return {};
  }
  const record = entry as Record<string, unknown>;
  const metadata: Partial<AiGatewayModelDetail> = {};
  const contextLength = positiveInteger(record.context_length);
  const maxInputTokens = positiveInteger(record.max_input_tokens);
  const maxOutputTokens = positiveInteger(record.max_output_tokens);
  if (contextLength !== undefined) metadata.contextLength = contextLength;
  if (maxInputTokens !== undefined) metadata.maxInputTokens = maxInputTokens;
  if (maxOutputTokens !== undefined) metadata.maxOutputTokens = maxOutputTokens;
  const capabilities = readCapabilities(record.capabilities);
  if (capabilities) metadata.capabilities = capabilities;
  return metadata;
}

function readCapabilities(value: unknown): AiGatewayModelDetail["capabilities"] | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const capabilities: NonNullable<AiGatewayModelDetail["capabilities"]> = {};
  if (typeof record.tool_calling === "boolean") capabilities.toolCalling = record.tool_calling;
  if (typeof record.reasoning === "boolean") capabilities.reasoning = record.reasoning;
  if (typeof record.thinking === "boolean") capabilities.thinking = record.thinking;
  return Object.keys(capabilities).length > 0 ? capabilities : undefined;
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function buildModelCandidate(entry: unknown): AiGatewayModel | Record<string, unknown> | null {
  if (typeof entry === "string") {
    const id = entry.trim();
    return id ? { id } : null;
  }
  if (!entry || typeof entry !== "object") {
    return null;
  }
  const record = entry as Record<string, unknown>;
  const rawId = typeof record.id === "string" ? record.id : record.model;
  if (typeof rawId !== "string" || !rawId.trim()) {
    return null;
  }
  const ownedBy =
    typeof record.owned_by === "string"
      ? record.owned_by
      : typeof record.ownedBy === "string"
        ? record.ownedBy
        : undefined;
  return { id: rawId.trim(), ...(ownedBy?.trim() ? { ownedBy: ownedBy.trim() } : {}) };
}

/** Redact any supplied secret from an error before it can reach the client. */
function describeError(error: unknown, secrets: readonly string[] = []): string {
  let message = error instanceof Error ? error.message : String(error);
  for (const secret of secrets) {
    if (secret) {
      message = message.split(secret).join("[redacted]");
    }
  }
  const trimmed = message.trim() || "Unknown error";
  return trimmed.length > MAX_ERROR_CHARS ? `${trimmed.slice(0, MAX_ERROR_CHARS)}…` : trimmed;
}

/**
 * Probe the gateway's model list. Never throws: an unreachable or unparseable gateway
 * is a result the setup flow renders, not an error that kills the RPC.
 */
export async function probeAiGateway(
  environment: AiGatewayEnvironment,
  input: AiGatewayProbeInput,
): Promise<AiGatewayProbeResult> {
  const resolved = resolveAiGatewayBaseUrl(input.baseUrl);
  if ("error" in resolved) {
    return {
      status: "unreachable",
      resolvedBaseUrl: input.baseUrl.trim(),
      models: [],
      modelsTruncated: false,
      error: resolved.error,
    };
  }

  const headers: Record<string, string> = { accept: "application/json" };
  const apiKey = input.apiKey?.trim();
  if (apiKey) {
    if (!isHeaderSafeValue(apiKey)) {
      return {
        status: "unreachable",
        resolvedBaseUrl: resolved.baseUrl,
        models: [],
        modelsTruncated: false,
        error:
          "The gateway key contains characters that cannot be sent in a request header. Check the key in the gateway.",
      };
    }
    headers.authorization = `Bearer ${apiKey}`;
  }

  let response: AiGatewayProbeHttpResponse;
  try {
    response = await environment.request({
      url: `${resolved.baseUrl}/models`,
      headers,
      timeoutMs: AI_GATEWAY_PROBE_TIMEOUT_MS,
      maxBytes: AI_GATEWAY_PROBE_MAX_BYTES,
    });
  } catch (error) {
    return {
      status: "unreachable",
      resolvedBaseUrl: resolved.baseUrl,
      models: [],
      modelsTruncated: false,
      error: `Could not reach the gateway. ${describeError(error, apiKey ? [apiKey] : [])}`,
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      status: "unauthorized",
      resolvedBaseUrl: resolved.baseUrl,
      models: [],
      modelsTruncated: false,
      error:
        response.status === 401
          ? "The gateway rejected the key. Check the key in the gateway, or leave it empty if the gateway does not need one."
          : "The gateway refused this request. Check the key's permissions in the gateway.",
    };
  }

  if (response.status < 200 || response.status >= 300) {
    return {
      status: "unreachable",
      resolvedBaseUrl: resolved.baseUrl,
      models: [],
      modelsTruncated: false,
      error: `The address answered HTTP ${response.status}, so it is not serving a model list right now.`,
    };
  }

  const models = parseModelList(response.body);
  if (!models) {
    return {
      status: "unreachable",
      resolvedBaseUrl: resolved.baseUrl,
      models: [],
      modelsTruncated: false,
      error:
        "The address answered, but not with an OpenAI-compatible model list. Check that it is the gateway root or its /v1 endpoint.",
    };
  }

  return {
    status: "reachable",
    resolvedBaseUrl: resolved.baseUrl,
    models: models.slice(0, AI_GATEWAY_MAX_MODELS),
    modelsTruncated: models.length > AI_GATEWAY_MAX_MODELS,
    error: null,
  };
}
