import type {
  LocalModelCapabilities,
  LocalModelCatalogResult,
  LocalModelConnection,
  LocalModelDiagnostic,
  LocalModelEntry,
  LocalModelProvider,
  LocalModelServer,
} from "@getpaseo/protocol/local-model-catalog";
import { requestLocalModelJson, type LocalModelJsonResponse } from "./http.js";
export { pullPinnedOllamaModel, hasPinnedOllamaModel } from "./managed-ollama-pull.js";
export type { PinnedOllamaModel, OllamaPullProgress } from "./managed-ollama-pull.js";

export interface LocalModelRequestOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
}
interface Connection extends LocalModelConnection {
  rootUrl: string;
  baseUrl: string;
  location: "computer" | "network";
}
const DEFAULT_PORTS = [11434, 1234, 8080, 8000] as const;
/** Shared with model-server LAN discovery so both paths probe the same inference ports. */
export const LOCAL_MODEL_DEFAULT_PORTS: readonly number[] = DEFAULT_PORTS;
const DISCOVERY_TIMEOUT = 1800;
const MAX_MODELS = 500;
const names = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
  openai: "OpenAI-compatible server",
};
export function getLocalModelProviderLabel(provider: LocalModelProvider): string {
  return names[provider];
}
function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function text(value: unknown, max = 1000): string | undefined {
  return typeof value === "string" &&
    value.trim() &&
    value.length <= max &&
    // eslint-disable-next-line no-control-regex -- reject protocol control bytes in untrusted metadata.
    !/[\u0000-\u001f]/.test(value)
    ? value.trim()
    : undefined;
}
function positive(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}
function diag(code: string, message: string, status?: number): LocalModelDiagnostic {
  return { code: `LOCAL_MODEL_${code}`, message, ...(status ? { details: `HTTP ${status}` } : {}) };
}
function friendlyName(id: string): string {
  const basename = id.split(/[\\/]/).pop() ?? id;
  return (
    basename
      .replace(/\.gguf$/i, "")
      .replace(/[-:]?(?:[iq]\d[_\w-]*|fp16|f16|bf16)$/i, "")
      .replace(/:latest$/i, "")
      .replace(/[-_:]+/g, " ")
      .replace(/([a-z])(?=\d)/gi, "$1 ")
      .replace(/\b\w/g, (part) => part.toUpperCase())
      .trim()
      .slice(0, 200) || id.slice(0, 200)
  );
}
export function normalizeLocalModelConnection(input: LocalModelConnection): Connection {
  const address = input.address.trim();
  const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `http://${address}`);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Use an HTTP or HTTPS server address without credentials, a query, or a fragment.",
    );
  }
  const hostname = url.hostname.toLowerCase();
  const location = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname)
    ? "computer"
    : "network";
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "") || "/";
  const rootUrl = url.toString().replace(/\/$/, "");
  return { ...input, rootUrl, baseUrl: `${rootUrl}/v1`, location };
}
function request(
  connection: Connection,
  endpoint: string,
  options?: LocalModelRequestOptions,
  body?: unknown,
  inference = false,
) {
  return requestLocalModelJson({
    url: `${connection.rootUrl}${endpoint}`,
    apiKey: connection.apiKey,
    body,
    fetch: options?.fetch,
    timeoutMs:
      options?.timeoutMs ?? (inference ? (connection.timeoutMs ?? 120000) : DISCOVERY_TIMEOUT),
  });
}
function isOk(result: LocalModelJsonResponse): boolean {
  return result.status >= 200 && result.status < 300 && !result.error;
}
function failure(result: LocalModelJsonResponse): LocalModelDiagnostic {
  if (result.status === 401 || result.status === 403)
    return diag("AUTH_REQUIRED", "This model server needs an API key.", result.status);
  if (result.status === 404 || result.status === 405)
    return diag(
      "DISCOVERY_UNAVAILABLE",
      "Connected, but this server doesn't support automatic model discovery.",
      result.status,
    );
  if (result.error) return result.error;
  return diag("SERVER_ERROR", "The model server couldn't complete the request.", result.status);
}
function entry(
  connection: Connection,
  provider: LocalModelProvider,
  id: string,
  extra: Partial<LocalModelEntry> = {},
): LocalModelEntry {
  return {
    key: `${connection.baseUrl}#${id}`,
    modelId: id,
    displayName: friendlyName(id),
    provider,
    baseUrl: connection.baseUrl,
    location: connection.location,
    capabilities: {},
    status: "available",
    ...(connection.name ? { serverName: connection.name } : {}),
    ...extra,
  };
}
function server(
  connection: Connection,
  provider: LocalModelProvider,
  status: LocalModelServer["status"],
  diagnostic?: LocalModelDiagnostic,
): LocalModelServer {
  return {
    provider,
    baseUrl: connection.baseUrl,
    location: connection.location,
    status,
    ...(diagnostic ? { diagnostic } : {}),
  };
}
function nativeCapabilities(value: unknown): LocalModelCapabilities {
  const record = object(value);
  if (record)
    return {
      ...(typeof record.vision === "boolean" ? { vision: record.vision } : {}),
      ...(typeof record.trained_for_tool_use === "boolean"
        ? { tools: record.trained_for_tool_use }
        : {}),
      ...(object(record.reasoning) ? { reasoning: true } : {}),
    };
  if (!Array.isArray(value)) return {};
  const supported = new Set(value.filter((item): item is string => typeof item === "string"));
  return {
    text: supported.has("completion"),
    embeddings: supported.has("embedding"),
    vision: supported.has("vision"),
    tools: supported.has("tools"),
    reasoning: supported.has("thinking") || supported.has("reasoning"),
  };
}
function ollamaRows(connection: Connection, rows: unknown[]): LocalModelEntry[] {
  return rows.slice(0, MAX_MODELS).flatMap((row) => {
    const data = object(row);
    const id = text(data?.name) ?? text(data?.model);
    if (
      !data ||
      !id ||
      data.remote_host ||
      data.remote_model ||
      data.remote === true ||
      data.cloud === true
    )
      return [];
    return [
      entry(connection, "ollama", id, {
        sizeBytes: positive(data.size),
        quantization: text(object(data.details)?.quantization_level, 100),
      }),
    ];
  });
}
function compatibleRows(
  connection: Connection,
  rows: unknown[],
  provider: LocalModelProvider,
): LocalModelEntry[] {
  const unique = new Map<string, LocalModelEntry>();
  for (const row of rows.slice(0, MAX_MODELS)) {
    const id = text(object(row)?.id);
    if (id) unique.set(id, entry(connection, provider, id));
  }
  return [...unique.values()];
}
function lmMetadata(
  models: LocalModelEntry[],
  native: Record<string, unknown>,
  v0: boolean,
): LocalModelEntry[] {
  const rows = (v0 ? native.data : native.models) as unknown[];
  return models.map((model) => {
    const match = rows
      .map(object)
      .find(
        (row) =>
          row &&
          (row.key === model.modelId ||
            row.id === model.modelId ||
            (Array.isArray(row.loaded_instances) &&
              row.loaded_instances.some((instance) => object(instance)?.id === model.modelId))),
      );
    if (!match) return model;
    const instances = Array.isArray(match.loaded_instances) ? match.loaded_instances : undefined;
    const loadedInstance = instances
      ?.map(object)
      .find((instance) => instance?.id === model.modelId);
    const isEmbedding = match.type === "embedding" || match.type === "embeddings";
    const isText = match.type === "llm" || match.type === "vlm";
    return {
      ...model,
      displayName: text(match.display_name, 200) ?? model.displayName,
      sizeBytes: positive(match.size_bytes),
      contextLength:
        positive(object(loadedInstance?.config)?.context_length) ??
        positive(match.max_context_length),
      quantization: text(object(match.quantization)?.name ?? match.quantization, 100),
      // eslint-disable-next-line no-nested-ternary -- metadata has two mutually exclusive loaded-state formats.
      ...(instances
        ? { loaded: instances.length > 0 }
        : match.state === "loaded" || match.state === "not-loaded"
          ? { loaded: match.state === "loaded" }
          : {}),
      capabilities: {
        ...nativeCapabilities(match.capabilities),
        ...(isEmbedding || isText ? { text: isText, embeddings: isEmbedding } : {}),
        ...(match.type === "vlm" ? { vision: true } : {}),
      },
    };
  });
}
// eslint-disable-next-line complexity -- one bounded evidence decision owns this adapter boundary.
export async function connectLocalModels(
  input: LocalModelConnection,
  options?: LocalModelRequestOptions,
): Promise<LocalModelCatalogResult> {
  let connection: Connection;
  try {
    connection = normalizeLocalModelConnection(input);
  } catch {
    return {
      models: [],
      servers: [],
      diagnostic: diag(
        "INVALID_ADDRESS",
        "Enter an HTTP or HTTPS server address without a password, query, or fragment.",
      ),
    };
  }
  // Identification uses API evidence, not the port. Every request remains on the
  // explicitly selected authority, without following redirects.
  const [tags, catalog, native, props] = await Promise.all([
    request(connection, "/api/tags", options),
    request(connection, "/v1/models", options),
    request(connection, "/api/v1/models", options),
    request(connection, "/props", options),
  ]);
  if (isOk(tags) && Array.isArray(tags.body?.models))
    return {
      models: ollamaRows(connection, tags.body.models),
      servers: [server(connection, "ollama", "connected")],
    };
  let lm = native;
  let v0 = false;
  if (!isOk(native) && (native.status === 404 || native.status === 405)) {
    lm = await request(connection, "/api/v0/models", options);
    v0 = true;
  }
  const lmRows = v0 ? lm.body?.data : lm.body?.models;
  const lmIdentified =
    isOk(lm) &&
    Array.isArray(lmRows) &&
    lmRows.every((row) => {
      const data = object(row);
      return (
        !!data &&
        (v0
          ? typeof data.id === "string" && typeof data.type === "string"
          : typeof data.key === "string" && ["llm", "embedding"].includes(String(data.type)))
      );
    });
  const llamaIdentified =
    /llama[. -]?cpp/i.test(catalog.headers.get("server") ?? "") ||
    (isOk(props) &&
      !!object(props.body?.default_generation_settings) &&
      typeof props.body?.total_slots === "number");
  let provider: LocalModelProvider = "openai";
  if (lmIdentified) provider = "lmstudio";
  else if (llamaIdentified) provider = "llamacpp";
  if (isOk(catalog) && Array.isArray(catalog.body?.data)) {
    let models = compatibleRows(connection, catalog.body.data, provider);
    if (lmIdentified && lm.body) models = lmMetadata(models, lm.body, v0);
    return { models, servers: [server(connection, provider, "connected")] };
  }
  const auth = [catalog, tags, native].find(
    (result) => result.status === 401 || result.status === 403,
  );
  const selected = auth ?? catalog;
  // eslint-disable-next-line no-nested-ternary -- status maps the two transport states after auth precedence.
  const status = auth
    ? "authentication-required"
    : selected.status === 0
      ? "offline"
      : "discovery-unavailable";
  const diagnostic = isOk(selected)
    ? diag("INVALID_RESPONSE", "The model server returned an invalid model list.")
    : failure(selected);
  return { models: [], servers: [server(connection, provider, status, diagnostic)] };
}
export async function discoverLocalModels(
  options?: LocalModelRequestOptions,
): Promise<LocalModelCatalogResult> {
  const results = await Promise.all(
    DEFAULT_PORTS.map(async (port) => {
      const ipv4 = await connectLocalModels({ address: `http://127.0.0.1:${port}` }, options);
      if (ipv4.servers[0]?.status !== "offline") return ipv4;
      return connectLocalModels({ address: `http://[::1]:${port}` }, options);
    }),
  );
  // eslint-disable-next-line complexity -- inference response validation intentionally handles transport and provider failures here.
  return {
    models: results.flatMap((result) => result.models),
    servers: results.flatMap((result) => result.servers),
  };
}
// eslint-disable-next-line complexity -- inference response validation intentionally handles transport and provider failures here.
async function testInference(
  connection: Connection,
  model: LocalModelEntry,
  options?: LocalModelRequestOptions,
): Promise<LocalModelEntry> {
  const result = await request(
    connection,
    "/v1/chat/completions",
    options,
    {
      model: model.modelId,
      messages: [{ role: "user", content: "Hi" }],
      max_tokens: 1,
      stream: false,
    },
    true,
  );
  const choices = result.body?.choices;
  if (
    isOk(result) &&
    !result.body?.error &&
    Array.isArray(choices) &&
    choices.some((choice) => {
      const message = object(object(choice)?.message);
      return (
        message &&
        (typeof message.content === "string" ||
          typeof message.reasoning_content === "string" ||
          Array.isArray(message.tool_calls))
      );
    })
  )
    return {
      ...model,
      status: "ready",
      validation: "inference",
      capabilities: { ...model.capabilities, text: true },
      diagnostic: undefined,
    };
  const error = object(result.body?.error);
  const memory = /out of memory|insufficient memory|not enough.*memory|cuda.*memory/i.test(
    String(error?.message ?? ""),
  );
  let inferenceDiagnostic: LocalModelDiagnostic;
  if (memory)
    inferenceDiagnostic = diag(
      "MEMORY",
      "There wasn't enough available memory to load this model.",
    );
  else if (result.status === 404)
    inferenceDiagnostic = diag("MISSING", "This model is no longer available on the server.");
  else if (result.status === 401 || result.status === 403) inferenceDiagnostic = failure(result);
  else
    inferenceDiagnostic =
      result.error ??
      diag("INFERENCE_FAILED", "We couldn't start this model. Try again.", result.status);
  return {
    ...model,
    status: result.status === 0 ? "offline" : "error",
    diagnostic: inferenceDiagnostic,
  };
}
// eslint-disable-next-line complexity -- selected inspection combines metadata and optional inference validation.
export async function inspectLocalModel(
  input: LocalModelConnection,
  modelId: string,
  options: LocalModelRequestOptions & { inference?: boolean } = {},
): Promise<LocalModelEntry> {
  const connection = normalizeLocalModelConnection(input);
  const result = await connectLocalModels(input, options);
  const host = result.servers[0];
  let model = result.models.find((item) => item.modelId === modelId);
  if (!model) {
    const fallback = entry(connection, host?.provider ?? input.provider ?? "openai", modelId, {
      status: host?.status === "offline" ? "offline" : "missing",
      diagnostic:
        host?.diagnostic ??
        result.diagnostic ??
        diag("MISSING", "This model is no longer available on the server."),
    });
    // Only unavailable inventory permits testing an explicitly supplied ID.
    // Auth/transport/invalid metadata never become permission to infer.
    if (host?.diagnostic?.code === "LOCAL_MODEL_DISCOVERY_UNAVAILABLE")
      return testInference(connection, fallback, options);
    return fallback;
  }
  if (model.provider === "ollama") {
    const shown = await request(connection, "/api/show", options, { model: modelId });
    if (!isOk(shown) || !shown.body)
      return {
        ...model,
        status: shown.status === 404 ? "missing" : "error",
        diagnostic: failure(shown),
      };
    if (shown.body.remote_host || shown.body.remote_model)
      return {
        ...model,
        status: "error",
        diagnostic: diag(
          "REMOTE_MODEL",
          "This Ollama entry runs through a cloud service. Choose a model stored on this computer.",
        ),
      };
    const info = object(shown.body.model_info);
    const context = info
      ? Object.entries(info).find(([key]) => key.endsWith(".context_length"))?.[1]
      : undefined;
    model = {
      ...model,
      capabilities: nativeCapabilities(shown.body.capabilities),
      contextLength: positive(context),
      quantization: text(object(shown.body.details)?.quantization_level, 100) ?? model.quantization,
    };
  }
  if (model.capabilities.text === false)
    return {
      ...model,
      status: "error",
      diagnostic: diag(
        "NOT_CHAT",
        "This model creates embeddings. Choose a text model to use it with an agent.",
      ),
    };
  if (options.inference) return testInference(connection, model, options);
  return { ...model, status: "ready", validation: "metadata" };
}
