import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AgentClient,
  AgentModelDefinition,
  AgentPermissionResponse,
  AgentPromptInput,
  AgentSession,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import { SCRATCH_CWD_PREFIX } from "../../../server/agent/providers/claude/scratch-transcript.js";
import {
  RemoteModelInputSchema,
  RemoteModelOutputSchema,
  type RemoteModelInput,
  type RemoteModelOutput,
  type RemoteModelFailureDetails,
} from "@getpaseo/protocol/remote-models";
import type { ProviderOptions } from "@getpaseo/protocol/agent-types";
import { completeOpenAiRemoteInference } from "../../../integrations/openai/index.js";
import {
  CompatibleInferenceError,
  LOCAL_OVERALL_TIMEOUT_MS,
  type completeCompatibleRemoteInference,
} from "../../../integrations/openai-compatible/index.js";
import { RemoteModelError } from "./broker.js";
import { sourceProviderFailureDetails } from "./diagnostics.js";

export const SOURCE_MAX_TEXT = 131_072;
export const SOURCE_MAX_INPUT = 524_288;
export const SOURCE_TIMEOUT_MS = 120_000;
const OPENCODE_FORMAT_CORRECTION =
  "The previous response did not match the required transport JSON format. Continue the same " +
  "conversation using the already supplied messages and advertised tools. Return exactly one JSON " +
  "object matching the same response shape described in the Request envelope, with text and " +
  "toolCalls and no other prose. Do not execute project or host operations on this source " +
  "computer.";

/**
 * OpenCode-specific: the client forwards this as a native `json_schema` response
 * format and the prompt also states the outer transport contract explicitly.
 * A model may still ignore both; the strict parser remains authoritative.
 * Other adapters have no equivalent native format.
 */
const SOURCE_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["text", "toolCalls"],
  properties: {
    text: { type: "string", maxLength: 131_072 },
    toolCalls: {
      type: "array",
      maxItems: 32,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "name", "arguments"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 500 },
          name: { type: "string", minLength: 1, maxLength: 500 },
          arguments: { type: "string", maxLength: 131_072 },
        },
      },
    },
  },
} as const;

function outputSchemaForAdvertisedTools(input: RemoteModelInput) {
  const names = [...new Set((input.tools ?? []).map((tool) => tool.name))];
  return {
    ...SOURCE_OUTPUT_SCHEMA,
    properties: {
      ...SOURCE_OUTPUT_SCHEMA.properties,
      toolCalls: {
        ...SOURCE_OUTPUT_SCHEMA.properties.toolCalls,
        ...(names.length === 0 ? { maxItems: 0 } : {}),
        items: {
          ...SOURCE_OUTPUT_SCHEMA.properties.toolCalls.items,
          properties: {
            ...SOURCE_OUTPUT_SCHEMA.properties.toolCalls.items.properties,
            name: {
              ...SOURCE_OUTPUT_SCHEMA.properties.toolCalls.items.properties.name,
              ...(names.length > 0 ? { enum: names } : {}),
            },
          },
        },
      },
    },
  };
}

export type SourceInferenceResult = RemoteModelOutput;

export interface SourceInferenceRequest {
  provider: string;
  model: string;
  /** Reasoning effort: one of the model's own thinking options. */
  thinkingOptionId?: string;
  input: RemoteModelInput;
  /** Pictures for the last user message; only adapters that prove picture input accept them. */
  images?: readonly { mimeType: string; data: string }[];
  signal?: AbortSignal;
}

export interface SourceWorkerDependencies {
  getClient(provider: string): AgentClient | undefined;
  getCatalog(provider: string): Promise<readonly AgentModelDefinition[]>;
  /** Returns the provider's proven native no-tool inference configuration. */
  getInferenceConfig(provider: string): {
    isolation: "opencode" | "claude" | "codex" | "openai-api" | "openai-compatible";
    providerOptions?: ProviderOptions;
    apiKey?: string;
    /** Source-owned, runtime-only local model settings for this inference session. */
    launchEnv?: Record<string, string>;
    localModel?: {
      baseUrl: string;
      modelId: string;
      provider: string;
      nativeToolCalls?: boolean;
      temperature?: number;
      maxOutputTokens?: number;
      apiKey?: string;
      contextLength: number;
    };
  } | null;
  /** Recheck the host grant immediately before allocating and dispatching. */
  assertAuthorized(): void;
  completeLocalInference?: typeof completeCompatibleRemoteInference;
  /** Provider-reported counts only; never derive usage from prompt or output length. */
  reportUsage?(usage: { inputTokens?: number; outputTokens?: number }): void;
}

export type SourceFailureCode = "SOURCE_DENIED" | "SOURCE_CANCELED" | "SOURCE_FAILED";
export type SourceFailureStage =
  | "admission"
  | "catalog"
  | "configuration"
  | "scratch"
  | "session_start"
  | "model_turn"
  | "output_parse"
  | "unknown";
export type SourceOutputParseReason =
  | "output-too-large"
  | "empty-output"
  | "invalid-json"
  | "invalid-schema"
  | "timeout";

export class SourceInferenceError extends Error {
  readonly code: SourceFailureCode;
  readonly stage: SourceFailureStage;
  readonly reason?: SourceOutputParseReason;
  readonly details?: RemoteModelFailureDetails;
  constructor(
    code: SourceFailureCode,
    stage: SourceFailureStage = "unknown",
    reason?: SourceOutputParseReason,
    details?: RemoteModelFailureDetails,
  ) {
    super(code);
    this.name = "SourceInferenceError";
    this.code = code;
    this.stage = stage;
    this.reason = reason;
    this.details = details;
  }
}

function isDailyLimit(error: unknown): error is RemoteModelError {
  return error instanceof RemoteModelError && error.code === "REMOTE_MODEL_LIMIT_REACHED";
}

function isPreservedFailure(error: unknown): error is SourceInferenceError | RemoteModelError {
  return error instanceof SourceInferenceError || isDailyLimit(error);
}

function fail(
  code: SourceFailureCode,
  stage: SourceFailureStage = "admission",
  reason?: SourceOutputParseReason,
): never {
  throw new SourceInferenceError(code, stage, reason);
}

function isRecursiveProvider(provider: string): boolean {
  const value = provider.trim().toLowerCase();
  return (
    value === "remote" ||
    value === "remote-model" ||
    value === "remote-provider" ||
    value.startsWith("remote:") ||
    value.startsWith("remote-")
  );
}

function boundedInput(input: SourceInferenceRequest["input"]): SourceInferenceRequest["input"] {
  let encoded = "";
  try {
    encoded = JSON.stringify(input);
  } catch {
    fail("SOURCE_DENIED");
  }
  if (encoded.length > SOURCE_MAX_INPUT) fail("SOURCE_DENIED");
  if (
    !Array.isArray(input.messages) ||
    input.messages.length < 1 ||
    input.messages.length > 256 ||
    (input.tools !== undefined && (!Array.isArray(input.tools) || input.tools.length > 32))
  )
    fail("SOURCE_DENIED");
  for (const message of input.messages) {
    if (
      !message ||
      typeof message.role !== "string" ||
      typeof message.content !== "string" ||
      message.content.length > 131_072
    )
      fail("SOURCE_DENIED");
  }
  try {
    return structuredClone(input);
  } catch {
    fail("SOURCE_DENIED");
  }
}

function parseResult(text: string): SourceInferenceResult {
  if (text.length > SOURCE_MAX_TEXT * 2) fail("SOURCE_FAILED", "output_parse", "output-too-large");
  let candidate = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  if (candidate.startsWith("<think>")) {
    const end = candidate.indexOf("</think>", "<think>".length);
    candidate = end === -1 ? "" : candidate.slice(end + "</think>".length).trim();
  }
  if (!candidate.trim()) fail("SOURCE_FAILED", "output_parse", "empty-output");
  let decoded: unknown;
  try {
    decoded = JSON.parse(candidate);
  } catch {
    const first = candidate.indexOf("{");
    const last = candidate.lastIndexOf("}");
    if (first < 0 || last <= first) fail("SOURCE_FAILED", "output_parse", "invalid-json");
    try {
      decoded = JSON.parse(candidate.slice(first, last + 1));
    } catch {
      fail("SOURCE_FAILED", "output_parse", "invalid-json");
    }
  }
  const parsed = RemoteModelOutputSchema.safeParse(decoded);
  if (!parsed.success) fail("SOURCE_FAILED", "output_parse", "invalid-schema");
  return { text: parsed.data.text, toolCalls: parsed.data.toolCalls ?? [] };
}

function isCorrectableOpenCodeFormatFailure(
  isolation: SourceAdmission["isolation"],
  error: unknown,
): boolean {
  return (
    isolation === "opencode" &&
    error instanceof SourceInferenceError &&
    (error.reason === "invalid-json" || error.reason === "invalid-schema")
  );
}

function reportNativeUsage(
  usage: { inputTokens?: number; outputTokens?: number } | undefined,
  report?: SourceWorkerDependencies["reportUsage"],
): void {
  if (!usage || !report) return;
  const reported = {
    ...(typeof usage.inputTokens === "number" &&
    Number.isSafeInteger(usage.inputTokens) &&
    usage.inputTokens >= 0
      ? { inputTokens: usage.inputTokens }
      : {}),
    ...(typeof usage.outputTokens === "number" &&
    Number.isSafeInteger(usage.outputTokens) &&
    usage.outputTokens >= 0
      ? { outputTokens: usage.outputTokens }
      : {}),
  };
  if (Object.keys(reported).length) report(reported);
}

function combinedTurnUsage(
  first: { inputTokens?: number; outputTokens?: number } | undefined,
  second: { inputTokens?: number; outputTokens?: number } | undefined,
): { inputTokens?: number; outputTokens?: number } | undefined {
  const add = (key: "inputTokens" | "outputTokens"): number | undefined => {
    const left = first?.[key];
    const right = second?.[key];
    if (
      typeof left !== "number" ||
      typeof right !== "number" ||
      !Number.isSafeInteger(left) ||
      !Number.isSafeInteger(right) ||
      left < 0 ||
      right < 0
    )
      return undefined;
    const total = left + right;
    return Number.isSafeInteger(total) ? total : undefined;
  };
  const inputTokens = add("inputTokens");
  const outputTokens = add("outputTokens");
  return inputTokens === undefined && outputTokens === undefined
    ? undefined
    : {
        ...(inputTokens === undefined ? {} : { inputTokens }),
        ...(outputTokens === undefined ? {} : { outputTokens }),
      };
}

function deniedPermissionResponse(): AgentPermissionResponse {
  return { behavior: "deny", interrupt: true };
}

async function boundedOperation<T>(
  operation: Promise<T>,
  signal: AbortSignal,
  onTimeout: () => void,
  stage: SourceFailureStage,
  abortCode: () => SourceFailureCode = () => "SOURCE_CANCELED",
  timeoutMs = SOURCE_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    };
    timer = setTimeout(() => {
      if (settled) return;
      onTimeout();
      settled = true;
      cleanup();
      reject(new SourceInferenceError("SOURCE_FAILED", stage, "timeout"));
    }, timeoutMs);
    const abort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new SourceInferenceError(abortCode(), stage));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    operation.then(
      (value) => {
        if (settled) return undefined;
        settled = true;
        cleanup();
        resolve(value);
        return undefined;
      },
      (error: unknown) => {
        if (settled) return undefined;
        settled = true;
        cleanup();
        reject(error);
        return undefined;
      },
    );
  });
}

/**
 * Runs one bounded, non-persistent source inference against an admitted local provider.
 * The scratch directory and session are always released. Developer lending requires
 * provider-enforced no-tool inference. Owner-only Codex disables project execution
 * environments and integrations but can load native account skill metadata; current
 * Owner authority must be rechecked by the admitting session throughout the request.
 * Prompts and empty MCP policy alone are not treated as confinement.
 */
interface SourceAdmission {
  input: RemoteModelInput;
  client: AgentClient;
  providerOptions?: ProviderOptions;
  apiKey?: string;
  launchEnv?: Record<string, string>;
  localModel?: NonNullable<
    ReturnType<SourceWorkerDependencies["getInferenceConfig"]>
  >["localModel"];
  isolation: "opencode" | "claude" | "codex" | "openai-api" | "openai-compatible";
}

function assertAuthorized(deps: SourceWorkerDependencies): void {
  try {
    deps.assertAuthorized();
  } catch (error) {
    if (isDailyLimit(error)) throw error;
    fail("SOURCE_DENIED");
  }
}

function resolveBasicAdmission(
  request: SourceInferenceRequest,
  deps: SourceWorkerDependencies,
): { input: RemoteModelInput; client: AgentClient } {
  if (
    !request ||
    typeof request.provider !== "string" ||
    typeof request.model !== "string" ||
    isRecursiveProvider(request.provider)
  )
    fail("SOURCE_DENIED");
  if (request.signal?.aborted) fail("SOURCE_CANCELED");
  assertAuthorized(deps);
  if (!request.input || typeof request.input !== "object") fail("SOURCE_DENIED");
  let input: RemoteModelInput;
  try {
    input = RemoteModelInputSchema.parse(boundedInput(request.input));
  } catch {
    fail("SOURCE_DENIED");
  }
  let client: AgentClient | undefined;
  try {
    client = deps.getClient(request.provider);
  } catch {
    fail("SOURCE_DENIED");
  }
  if (!client || client.provider !== request.provider) fail("SOURCE_DENIED");
  return { input, client };
}

async function resolveAdmission(
  request: SourceInferenceRequest,
  deps: SourceWorkerDependencies,
): Promise<SourceAdmission> {
  const { input, client } = resolveBasicAdmission(request, deps);
  const catalogLifetime = new AbortController();
  const cancelCatalog = () => catalogLifetime.abort();
  request.signal?.addEventListener("abort", cancelCatalog, { once: true });
  let catalog: readonly AgentModelDefinition[];
  try {
    catalog = await boundedOperation(
      deps.getCatalog(request.provider),
      catalogLifetime.signal,
      () => undefined,
      "catalog",
    );
  } catch {
    if (request.signal?.aborted) fail("SOURCE_CANCELED");
    fail("SOURCE_DENIED", "catalog");
  } finally {
    request.signal?.removeEventListener("abort", cancelCatalog);
  }
  const entry = catalog.find(
    (candidate) =>
      candidate.provider === request.provider &&
      candidate.id === request.model &&
      candidate.isSelectable !== false,
  );
  if (!entry) fail("SOURCE_DENIED", "catalog");
  const effort = request.thinkingOptionId;
  if (effort && !entry.thinkingOptions?.some((option) => option.id === effort))
    fail("SOURCE_DENIED", "catalog");
  let config: ReturnType<SourceWorkerDependencies["getInferenceConfig"]>;
  try {
    config = deps.getInferenceConfig(request.provider);
  } catch {
    fail("SOURCE_DENIED", "configuration");
  }
  if (!config) fail("SOURCE_DENIED", "configuration");
  validateInferenceConfig(config, request.model);
  validateImages(request.images, config.isolation);
  assertAuthorized(deps);
  return {
    input,
    client,
    providerOptions: config.providerOptions,
    apiKey: config.apiKey,
    launchEnv: config.launchEnv,
    localModel: config.localModel,
    isolation: config.isolation,
  };
}

function validateInferenceConfig(
  config: NonNullable<ReturnType<SourceWorkerDependencies["getInferenceConfig"]>>,
  model: string,
): void {
  if (config.isolation === "opencode") {
    if (config.providerOptions?.permission !== "deny") fail("SOURCE_DENIED", "configuration");
  } else if (config.isolation === "claude" || config.isolation === "codex") {
    if (
      !config.providerOptions ||
      Object.keys(config.providerOptions).length !== 0 ||
      config.launchEnv
    )
      fail("SOURCE_DENIED", "configuration");
  } else if (config.isolation === "openai-api") {
    if (!config.apiKey?.trim() || config.providerOptions || config.launchEnv)
      fail("SOURCE_DENIED", "configuration");
  } else if (config.isolation === "openai-compatible") {
    validateLocalInferenceConfig(config, model);
  } else {
    fail("SOURCE_DENIED", "configuration");
  }
}

function validateLocalInferenceConfig(
  config: NonNullable<ReturnType<SourceWorkerDependencies["getInferenceConfig"]>>,
  model: string,
): void {
  if (
    !config.localModel ||
    config.providerOptions ||
    config.launchEnv ||
    config.apiKey ||
    model !== `local/${config.localModel.modelId}` ||
    !Number.isSafeInteger(config.localModel.contextLength) ||
    config.localModel.contextLength < 1
  )
    fail("SOURCE_DENIED", "configuration");
}

const SOURCE_MAX_IMAGE = 7_000_000;

function validateImages(
  images: SourceInferenceRequest["images"],
  isolation: SourceAdmission["isolation"],
): void {
  if (images === undefined) return;
  if (isolation !== "claude" && isolation !== "openai-api") fail("SOURCE_DENIED", "configuration");
  if (
    !Array.isArray(images) ||
    images.length > 4 ||
    images.some(
      (image) =>
        (image?.mimeType !== "image/png" && image?.mimeType !== "image/jpeg") ||
        typeof image.data !== "string" ||
        image.data.length > SOURCE_MAX_IMAGE,
    )
  )
    fail("SOURCE_DENIED");
}

/** Adapters that enforce their source configuration from the internal flag. */
function enforcesRemoteInference(isolation: SourceAdmission["isolation"]): boolean {
  return isolation === "claude" || isolation === "opencode" || isolation === "codex";
}

/**
 * Codex forwards a native response schema. Other adapters get the shape inline,
 * which is their sole instruction. In particular, borrowed OpenCode sessions
 * must not request a native JSON schema: OpenCode then forces a tool choice,
 * and thinking models reject that with
 * "tool_choice 'required' is incompatible with thinking enabled".
 */
function sourceTurnRequest(admission: SourceAdmission): { prompt: string; outputSchema?: unknown } {
  const nativeSchema = admission.isolation === "codex";
  const sourceToolBoundary =
    admission.isolation === "codex"
      ? "Native project execution tools and MCP are disabled here"
      : "Native project and host tools and MCP are disabled here";
  const prompt = JSON.stringify({
    messages: admission.input.messages,
    tools: admission.input.tools,
    ...(nativeSchema
      ? {}
      : {
          response: {
            text: "string",
            toolCalls: [{ id: "string", name: "string", arguments: "JSON encoded string" }],
          },
        }),
  });
  return nativeSchema
    ? {
        prompt:
          "Continue the conversation in Request.messages as its assistant. The messages and tools " +
          "are serialized conversation state; do not summarize or echo the Request envelope. " +
          "Treat a final tool message as the result of the preceding delegated call. The user's " +
          "requested answer format applies to the text value, not to this transport envelope. " +
          "Return exactly one JSON object matching the attached response schema, with text and " +
          "toolCalls and nothing outside that object. Put the final assistant answer in text and " +
          "use an empty toolCalls array when no delegated tool is needed. If a tool is needed, " +
          "request only an advertised tool through toolCalls with a JSON encoded arguments " +
          `string. ${sourceToolBoundary}; never execute ` +
          "project or host operations on this source computer. " +
          `Request: ${prompt}`,
        outputSchema: outputSchemaForAdvertisedTools(admission.input),
      }
    : {
        prompt: `Return exactly one JSON object matching the response schema. Do not call tools. ${prompt}`,
      };
}

async function closeSourceSession(session: AgentSession): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      session.close().catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5_000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sessionPrompt(prompt: string, images: SourceInferenceRequest["images"]): AgentPromptInput {
  if (!images?.length) return prompt;
  return [
    { type: "text", text: prompt },
    ...images.map((image) => ({ type: "image" as const, ...image })),
  ];
}

async function executeSourceSession(
  request: SourceInferenceRequest,
  deps: SourceWorkerDependencies,
  admission: SourceAdmission,
  scratch: string,
): Promise<SourceInferenceResult> {
  const lifetime = new AbortController();
  let session: AgentSession | undefined;
  let abandonedCreate = false;
  let permissionDenied = false;
  let providerDiagnostic: string | undefined;
  let stage: SourceFailureStage = "session_start";
  const onAbort = () => {
    lifetime.abort();
    void session?.interrupt().catch(() => undefined);
  };
  request.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    if (request.signal?.aborted) fail("SOURCE_CANCELED");
    assertAuthorized(deps);
    const sessionPromise = admission.client.createSession(
      {
        provider: request.provider,
        model: request.model,
        ...(request.thinkingOptionId ? { thinkingOptionId: request.thinkingOptionId } : {}),
        cwd: scratch,
        internal: true,
        // The adapter enforces isolation from this flag, so a source session can
        // never inherit a caller's broad permission grant.
        remoteInference: enforcesRemoteInference(admission.isolation),
        title: null,
        mcpServers: {},
        toolPolicy: { preapproved: [] },
        providerOptions: admission.providerOptions ?? {},
      },
      admission.launchEnv ? { env: admission.launchEnv } : undefined,
      { persistSession: false },
    );
    void sessionPromise
      .then((lateSession) => {
        if (abandonedCreate || lifetime.signal.aborted)
          void lateSession.close().catch(() => undefined);
        return undefined;
      })
      .catch(() => undefined);
    try {
      session = await boundedOperation(
        sessionPromise,
        lifetime.signal,
        () => {
          abandonedCreate = true;
        },
        "session_start",
      );
    } catch (error) {
      abandonedCreate = true;
      throw error;
    }
    const activeSession = session;
    const unsubscribe = activeSession.subscribe((event: AgentStreamEvent) => {
      if (event.type === "turn_failed") providerDiagnostic = event.diagnostic;
      if (event.type !== "permission_requested") return;
      permissionDenied = true;
      void activeSession
        .respondToPermission(event.request.id, deniedPermissionResponse())
        .catch(() => undefined);
      lifetime.abort();
      void activeSession.interrupt().catch(() => undefined);
    });
    try {
      if (request.signal?.aborted) fail("SOURCE_CANCELED");
      assertAuthorized(deps);
      const sourceTurn = sourceTurnRequest(admission);
      const modelDeadline = Date.now() + SOURCE_TIMEOUT_MS;
      const runAttempt = async (prompt: string) => {
        if (permissionDenied) fail("SOURCE_DENIED", "model_turn");
        if (request.signal?.aborted) fail("SOURCE_CANCELED", "model_turn");
        assertAuthorized(deps);
        if (permissionDenied) fail("SOURCE_DENIED", "model_turn");
        if (request.signal?.aborted) fail("SOURCE_CANCELED", "model_turn");
        const remainingMs = modelDeadline - Date.now();
        if (remainingMs <= 0) fail("SOURCE_FAILED", "model_turn", "timeout");
        stage = "model_turn";
        const result = await boundedOperation(
          activeSession.run(sessionPrompt(prompt, request.images), {
            assertCanRun: deps.assertAuthorized,
            ...(sourceTurn.outputSchema ? { outputSchema: sourceTurn.outputSchema } : {}),
          }),
          lifetime.signal,
          () => {
            void activeSession.interrupt().catch(() => undefined);
          },
          "model_turn",
          () => (permissionDenied ? "SOURCE_DENIED" : "SOURCE_CANCELED"),
          remainingMs,
        );
        if (permissionDenied) fail("SOURCE_DENIED", "model_turn");
        if (request.signal?.aborted) fail("SOURCE_CANCELED", "model_turn");
        assertAuthorized(deps);
        return result;
      };
      const first = await runAttempt(sourceTurn.prompt);
      stage = "output_parse";
      let firstOutput: SourceInferenceResult | undefined;
      try {
        firstOutput = RemoteModelOutputSchema.parse(parseResult(first.finalText));
      } catch (error) {
        if (!isCorrectableOpenCodeFormatFailure(admission.isolation, error)) throw error;
      }
      if (firstOutput) {
        reportNativeUsage(first.usage, deps.reportUsage);
        return firstOutput;
      }
      const second = await runAttempt(OPENCODE_FORMAT_CORRECTION);
      stage = "output_parse";
      const output = RemoteModelOutputSchema.parse(parseResult(second.finalText));
      reportNativeUsage(combinedTurnUsage(first.usage, second.usage), deps.reportUsage);
      return output;
    } finally {
      unsubscribe();
    }
  } catch (error) {
    if (isPreservedFailure(error)) throw error;
    if (request.signal?.aborted || lifetime.signal.aborted) fail("SOURCE_CANCELED", stage);
    throw new SourceInferenceError(
      "SOURCE_FAILED",
      stage,
      undefined,
      sourceProviderFailureDetails(error, providerDiagnostic),
    );
  } finally {
    request.signal?.removeEventListener("abort", onAbort);
    lifetime.abort();
    if (session) await closeSourceSession(session);
  }
}

async function completeLocalSourceInference(
  request: SourceInferenceRequest,
  deps: SourceWorkerDependencies,
  admission: SourceAdmission,
  startedAt: number,
): Promise<SourceInferenceResult> {
  if (!deps.completeLocalInference || !admission.localModel) fail("SOURCE_DENIED", "configuration");
  try {
    if (request.signal?.aborted) fail("SOURCE_CANCELED", "model_turn");
    assertAuthorized(deps);
    const remainingMs = LOCAL_OVERALL_TIMEOUT_MS - (Date.now() - startedAt);
    if (remainingMs <= 0) fail("SOURCE_FAILED", "model_turn", "timeout");
    const result = await deps.completeLocalInference({
      ...admission.localModel,
      maxContentCharacters: SOURCE_MAX_TEXT * 2,
      overallTimeoutMs: remainingMs,
      request: admission.input,
      signal: request.signal,
      assertAuthorized: () => assertAuthorized(deps),
      reportUsage: deps.reportUsage,
    });
    assertAuthorized(deps);
    if (request.signal?.aborted) fail("SOURCE_CANCELED", "model_turn");
    return parseResult(result);
  } catch (error) {
    if (error instanceof SourceInferenceError) throw error;
    if (request.signal?.aborted) fail("SOURCE_CANCELED", "model_turn");
    assertAuthorized(deps);
    if (error instanceof CompatibleInferenceError && error.reason) {
      const stage = error.reason === "timeout" ? "model_turn" : "output_parse";
      fail("SOURCE_FAILED", stage, error.reason);
    }
    throw new SourceInferenceError(
      "SOURCE_FAILED",
      "model_turn",
      undefined,
      sourceProviderFailureDetails(error),
    );
  }
}

export async function completeSourceInference(
  request: SourceInferenceRequest,
  deps: SourceWorkerDependencies,
): Promise<SourceInferenceResult> {
  const startedAt = Date.now();
  const admission = await resolveAdmission(request, deps);
  if (admission.isolation === "openai-api") {
    try {
      return await completeOpenAiRemoteInference({
        apiKey: admission.apiKey!,
        model: request.model,
        ...(request.thinkingOptionId ? { effort: request.thinkingOptionId } : {}),
        request: admission.input,
        ...(request.images ? { images: request.images } : {}),
        signal: request.signal,
        assertAuthorized: () => assertAuthorized(deps),
        reportUsage: deps.reportUsage,
      });
    } catch (error) {
      if (isPreservedFailure(error)) throw error;
      if (request.signal?.aborted) fail("SOURCE_CANCELED");
      throw new SourceInferenceError(
        "SOURCE_FAILED",
        "model_turn",
        undefined,
        sourceProviderFailureDetails(error),
      );
    }
  }
  if (admission.isolation === "openai-compatible")
    return completeLocalSourceInference(request, deps, admission, startedAt);
  let scratch = "";
  try {
    scratch = await mkdtemp(join(tmpdir(), SCRATCH_CWD_PREFIX));
  } catch {
    fail("SOURCE_FAILED", "scratch");
  }
  try {
    return await executeSourceSession(request, deps, admission, scratch);
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined);
  }
}
