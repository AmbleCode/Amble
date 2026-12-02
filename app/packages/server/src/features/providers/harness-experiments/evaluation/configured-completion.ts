import type {
  AgentClient,
  AgentModelDefinition,
  AgentSession,
  AgentUsage,
} from "../../../../server/agent/agent-sdk-types.js";
import type { HarnessAgentSessionOptions } from "../../../../server/agent/providers/remote/harness/agent-session.js";
import {
  completeSourceInference,
  SourceInferenceError,
  type SourceWorkerDependencies,
} from "../../../models/remote-models/index.js";
import { EvaluationCompletionFailure } from "./types.js";

export interface ConfiguredEvaluationCompletionOptions {
  /** Already configured and authorized source; credentials remain with its owner. */
  readonly client: AgentClient;
  readonly model: string;
  readonly thinkingOptionId?: string;
  readonly getCatalog: () => Promise<readonly AgentModelDefinition[]>;
  readonly getInferenceConfig: SourceWorkerDependencies["getInferenceConfig"];
  readonly assertCurrent: () => void;
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/** One isolated native source turn for each managed-loop completion. No correction retry. */
export function createConfiguredEvaluationCompletion(
  options: ConfiguredEvaluationCompletionOptions,
): NonNullable<HarnessAgentSessionOptions["complete"]> {
  const provider = options.client.provider;
  const model = options.model;
  const thinkingOptionId = options.thinkingOptionId;
  if (
    !provider ||
    provider.trim() !== provider ||
    provider.length > 256 ||
    hasControlCharacter(provider) ||
    !model ||
    model.trim() !== model ||
    model.length > 512 ||
    hasControlCharacter(model) ||
    typeof options.getInferenceConfig !== "function"
  )
    throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE: An explicit configured source is required");
  if (
    thinkingOptionId !== undefined &&
    (!thinkingOptionId ||
      thinkingOptionId.trim() !== thinkingOptionId ||
      thinkingOptionId.length > 256 ||
      hasControlCharacter(thinkingOptionId))
  )
    throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE: The selected reasoning option is invalid");
  return async (request, signal) => {
    options.assertCurrent();
    signal.throwIfAborted();
    let captured: AgentUsage | undefined;
    // Decorate the existing client rather than constructing another provider/runtime.
    const client: AgentClient = {
      provider,
      capabilities: options.client.capabilities,
      fetchCatalog: (...args) => options.client.fetchCatalog(...args),
      isAvailable: (...args) => options.client.isAvailable(...args),
      createSession: async (config, launch, createOptions) =>
        captureUsage(
          await options.client.createSession(
            {
              ...config,
              ...(thinkingOptionId ? { thinkingOptionId } : {}),
            },
            launch,
            createOptions,
          ),
          (usage) => {
            captured = usage;
          },
        ),
      resumeSession: (...args) => options.client.resumeSession(...args),
    };
    const result = await completeSourceInference(
      {
        provider,
        model,
        signal,
        input: {
          messages: request.messages.map((message) => ({
            role: message.role,
            content: message.content,
            ...(message.toolCalls
              ? {
                  toolCalls: message.toolCalls.map((call) => ({
                    id: call.vendorId ?? call.id,
                    name: call.name,
                    arguments: call.arguments,
                  })),
                }
              : {}),
            ...(message.toolCallId
              ? { toolCallId: message.vendorToolCallId ?? message.toolCallId }
              : {}),
          })),
          tools: request.tools,
        },
      },
      {
        getClient: (requested) => (requested === provider ? client : undefined),
        getCatalog: async () => {
          const catalog = await options.getCatalog();
          if (
            thinkingOptionId &&
            !catalog.some(
              (entry) =>
                entry.provider === provider &&
                entry.id === model &&
                entry.thinkingOptions?.some((option) => option.id === thinkingOptionId),
            )
          )
            throw new SourceInferenceError("SOURCE_DENIED", "catalog");
          return catalog;
        },
        getInferenceConfig: options.getInferenceConfig,
        assertAuthorized: options.assertCurrent,
      },
    )
      .then((output) => {
        options.assertCurrent();
        signal.throwIfAborted();
        return {
          ...output,
          ...(captured
            ? {
                usage: {
                  inputTokens: captured.inputTokens,
                  outputTokens: captured.outputTokens,
                },
                costUsd: captured.totalCostUsd,
              }
            : {}),
        };
      })
      .catch((error: unknown) => {
        const providerBlocked =
          error instanceof SourceInferenceError &&
          (error.code === "SOURCE_DENIED" ||
            (error.code === "SOURCE_FAILED" &&
              error.stage !== "output_parse" &&
              error.reason !== "timeout"));
        let diagnostic = "HARNESS_EVALUATION_COMPLETION_FAILED";
        if (signal.aborted) diagnostic = "HARNESS_EVALUATION_CANCELED";
        else if (providerBlocked) diagnostic = "HARNESS_EVALUATION_PROVIDER_BLOCKED";
        throw new EvaluationCompletionFailure(
          diagnostic,
          {
            inputTokens: captured?.inputTokens ?? null,
            outputTokens: captured?.outputTokens ?? null,
            costUsd: captured?.totalCostUsd ?? null,
          },
          error,
        );
      });
    return result;
  };
}

/** Capture the returned turn receipt before transport JSON parsing can reject it. */
function captureUsage(
  session: AgentSession,
  report: (usage: AgentUsage | undefined) => void,
): AgentSession {
  let dispatched = false;
  return new Proxy(session, {
    get(target, key) {
      if (key === "run")
        return async (...args: Parameters<AgentSession["run"]>) => {
          // The shared OpenCode source may request a JSON repair turn. One ledger
          // admission owns one native turn; reject that repair before dispatch.
          if (dispatched)
            throw new SourceInferenceError("SOURCE_FAILED", "output_parse", "invalid-json");
          dispatched = true;
          const result = await target.run(...args);
          report(result.usage);
          return result;
        };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
