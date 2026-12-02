import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type {
  OwnedSubscription,
  SessionDelivery,
} from "../../../server/session/owned-subscriptions/index.js";
import type { ProviderSnapshotManager } from "../../../server/agent/provider-snapshot-manager.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import {
  RemoteModelOutputSchema,
  remoteModelFailureMessage,
  type RemoteModelFailureDetails,
} from "@getpaseo/protocol/remote-models";
import { readRemoteSelections, saveRemoteSelections, remoteProviderId } from "./settings.js";
import {
  completeSourceInference,
  SourceInferenceError,
  type SourceFailureStage,
  type SourceOutputParseReason,
  type SourceWorkerDependencies,
} from "./source.js";
import { RemoteModelError, type RemoteModelFailureCode } from "./broker.js";
import { buildLocalModelProfile, parseSavedLocalModel } from "../local-model/index.js";
import type { ModelLendingService } from "../model-lending/index.js";
import { completeCompatibleRemoteInference } from "../../../integrations/openai-compatible/index.js";

const REMOTE_LOCAL_MODEL_CONTEXT_LIMIT = 8192;
const SOURCE_TERMINAL_FLUSH_TIMEOUT_MS = 10_000;

/** Reuse the canonical no-tool native source owner for explicitly admitted host workflows. */
export function createConfiguredSourceWorker(options: {
  providers: Pick<
    ProviderSnapshotManager,
    "getAgentManagerProviderState" | "remoteModelSourceIsolation" | "remoteModelSourceOpenAiKey"
  >;
  store: Pick<DaemonConfigStore, "get">;
  owner(): boolean;
  assertAuthorized(): void;
}): SourceWorkerDependencies {
  const { providers, store } = options;
  return {
    getClient: (provider) => providers.getAgentManagerProviderState().clients[provider],
    getCatalog: async (provider) => {
      const client = providers.getAgentManagerProviderState().clients[provider];
      return client ? (await client.fetchCatalog({ scope: "global", force: false })).models : [];
    },
    getInferenceConfig: (provider) => {
      const isolation = providers.remoteModelSourceIsolation(provider, { owner: options.owner() });
      const key = providers.remoteModelSourceOpenAiKey(provider);
      const local =
        isolation === "opencode" ? remoteLocalModelInferenceConfig(store, provider) : null;
      if (local) return local;
      if (isolation === "opencode") return { isolation, providerOptions: { permission: "deny" } };
      if (isolation === "claude") return { isolation, providerOptions: {} };
      if (key) return { isolation: "openai-api", apiKey: key };
      return isolation === "codex" ? { isolation, providerOptions: {} } : null;
    },
    assertAuthorized: options.assertAuthorized,
    completeLocalInference: completeCompatibleRemoteInference,
  };
}

/** Finish queued output authorization before normal release; revocation still wins. */
async function flushSourceTerminal(owner: OwnedSubscription): Promise<boolean> {
  if (owner.signal.aborted) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      (
        (owner as OwnedSubscription & { flush?(): Promise<void> }).flush?.() ?? Promise.resolve()
      ).then(
        () => !owner.signal.aborted,
        () => false,
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), SOURCE_TERMINAL_FLUSH_TIMEOUT_MS);
        onAbort = () => resolve(false);
        owner.signal.addEventListener("abort", onAbort, { once: true });
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (onAbort) owner.signal.removeEventListener("abort", onAbort);
  }
}

function savedRemoteLocalModel(store: Pick<DaemonConfigStore, "get">, provider: string) {
  const override = store.get().providers[provider];
  if (override?.extends !== "opencode") return null;
  const params =
    override.params && typeof override.params === "object" && !Array.isArray(override.params)
      ? (override.params as Record<string, unknown>)
      : undefined;
  const env =
    override.env &&
    typeof override.env === "object" &&
    !Array.isArray(override.env) &&
    Object.values(override.env).every((value) => typeof value === "string")
      ? (override.env as Record<string, string>)
      : undefined;
  const saved = parseSavedLocalModel(params, env);
  if (!saved) return null;
  const contextLength = Math.min(
    saved.connection.contextLength ?? saved.model.contextLength ?? REMOTE_LOCAL_MODEL_CONTEXT_LIMIT,
    REMOTE_LOCAL_MODEL_CONTEXT_LIMIT,
  );
  return { saved, contextLength, env };
}

function savedGenerationNumber(
  value: string | undefined,
  min: number,
  max: number,
  integer = false,
): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (
    !value.trim() ||
    !Number.isFinite(parsed) ||
    parsed < min ||
    parsed > max ||
    (integer && !Number.isSafeInteger(parsed))
  ) {
    throw new SourceInferenceError("SOURCE_DENIED", "configuration");
  }
  return parsed;
}

/** Source-owned saved profile, never derived from the remote request. */
export function remoteLocalModelInferenceConfig(
  store: Pick<DaemonConfigStore, "get">,
  provider: string,
) {
  const local = savedRemoteLocalModel(store, provider);
  if (!local) return null;
  return {
    isolation: "openai-compatible" as const,
    localModel: {
      baseUrl: local.saved.model.baseUrl,
      modelId: local.saved.model.modelId,
      provider: local.saved.model.provider,
      ...(local.saved.model.capabilities.tools !== undefined
        ? { nativeToolCalls: local.saved.model.capabilities.tools }
        : {}),
      apiKey: local.saved.connection.apiKey,
      contextLength: local.contextLength,
      temperature: savedGenerationNumber(local.env?.LYRE_LOCAL_MODEL_TEMPERATURE, 0, 2),
      maxOutputTokens: savedGenerationNumber(
        local.env?.LYRE_LOCAL_MODEL_MAX_OUTPUT_TOKENS,
        1,
        32768,
        true,
      ),
    },
  };
}

/** Runtime-only OpenCode config; the saved model profile and Ollama defaults remain intact. */
export function remoteLocalModelLaunchEnv(
  store: Pick<DaemonConfigStore, "get">,
  provider: string,
): Record<string, string> | undefined {
  const local = savedRemoteLocalModel(store, provider);
  if (!local) return undefined;
  return buildLocalModelProfile(
    { ...local.saved.connection, contextLength: local.contextLength },
    local.saved.model,
  ).env;
}

/** Only cross-host local-model workers receive this per-session context cap. */
export function crossHostLocalWorkerEnv(
  store: Pick<DaemonConfigStore, "get">,
  provider: string,
  env: Record<string, string> | undefined,
  crossHostOrchestration: boolean,
): Record<string, string> | undefined {
  if (!crossHostOrchestration) return env;
  const bounded = remoteLocalModelLaunchEnv(store, provider);
  return bounded ? { ...env, ...bounded } : env;
}

/** Keep only locally typed failure codes on the wire; provider errors may contain secrets. */
export function remoteModelFailureCode(error: unknown): RemoteModelFailureCode {
  if (error instanceof RemoteModelError) return error.code;
  if (error instanceof SourceInferenceError) {
    if (error.code === "SOURCE_DENIED") return "REMOTE_MODEL_DENIED";
    if (error.code === "SOURCE_CANCELED") return "REMOTE_MODEL_CANCELED";
  }
  return "REMOTE_MODEL_FAILED";
}

export function remoteModelFailureDetails(error: unknown): RemoteModelFailureDetails | undefined {
  if (error instanceof RemoteModelError) return error.failure;
  if (!(error instanceof SourceInferenceError) || error.code !== "SOURCE_FAILED") return undefined;
  if (error.details) return error.details;
  const explanations: Record<SourceOutputParseReason, string> = {
    "invalid-json":
      "The provider returned a response that Amble could not read as JSON. Retry the request; if it persists, report a remote model response-format issue.",
    "invalid-schema":
      "The provider's response did not match Amble's remote model format. Retry the request; if it persists, report a remote model response-format issue.",
    "empty-output":
      "The provider returned no answer. Check the provider on the source computer and retry.",
    "output-too-large":
      "The provider's response exceeded the remote model size limit. Request a shorter response.",
    timeout:
      "The provider did not finish before the remote model timeout. Check the provider on the source computer and retry.",
  };
  return {
    message: error.reason
      ? explanations[error.reason]
      : `The shared model failed during ${error.stage.replaceAll("_", " ")}. Check the provider logs on the source computer.`,
    diagnostic: `Source stage: ${error.stage}${error.reason ? `\nReason: ${error.reason}` : ""}`,
  };
}

export interface RemoteModelsSessionOptions {
  delivery: SessionDelivery;
  providers: ProviderSnapshotManager;
  store: Pick<DaemonConfigStore, "get" | "patch">;
  authorizedSource(): boolean;
  authorizedExecution(): boolean;
  /** Initiating host's plan; source/lending authority stays independent. */
  authorizedBorrowing?(): boolean;
  lending?: ModelLendingService;
  ownerPrincipalId?: string;
  supportsLimitReached(source?: object): boolean;
  emit(message: SessionOutboundMessage): void;
  reportSourceFailure?(failure: {
    code: RemoteModelFailureCode;
    stage: SourceFailureStage;
    reason?: SourceOutputParseReason;
  }): void;
}

/** All subscriptions belong to the authenticated originating socket. */
export class RemoteModelsSession {
  private readonly registrations = new Map<
    string,
    ReturnType<ProviderSnapshotManager["remoteModels"]["register"]>
  >();
  private running = 0;
  constructor(private readonly options: RemoteModelsSessionOptions) {}

  revoke(): void {
    this.revokeRoutes();
    void this.options.delivery.releaseFamily("remote-model-source").catch(() => {});
  }

  revokeRoutes(): void {
    void this.options.delivery.releaseFamily("remote-model-route").catch(() => {});
  }

  dispatch(message: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (
      !message.type.startsWith("remote.models.") ||
      message.type.startsWith("remote.models.lending.")
    )
      return undefined;
    return this.handle(message, source).catch((error: unknown) => {
      if ("requestId" in message && message.type.endsWith(".request"))
        this.options.emit({
          type: "rpc_error",
          payload: {
            requestId: message.requestId as string,
            requestType: message.type,
            code: this.wireFailureCode(remoteModelFailureCode(error), source),
            error: remoteModelFailureMessage(remoteModelFailureCode(error)),
          },
        });
    });
  }

  private assertSourceAuthorized(): void {
    if (!this.options.authorizedSource()) throw new RemoteModelError("REMOTE_MODEL_DENIED");
  }

  private wireFailureCode(code: RemoteModelFailureCode, source?: object): RemoteModelFailureCode {
    // COMPAT(remoteModelLimitReached): old clients cannot parse the new enum member.
    return code === "REMOTE_MODEL_LIMIT_REACHED" && !this.options.supportsLimitReached(source)
      ? "REMOTE_MODEL_DENIED"
      : code;
  }

  private assertExecutionAuthorized(): void {
    if (!this.executionAuthorized()) throw new RemoteModelError("REMOTE_MODEL_DENIED");
  }

  private executionAuthorized(): boolean {
    return this.options.authorizedExecution() && this.options.authorizedBorrowing?.() !== false;
  }

  private sourceProviders(): string[] {
    const providers = this.options.providers.remoteModelSourceProviders({
      owner: this.options.authorizedExecution(),
    });
    return providers;
  }

  private sourcePrincipalLabel(): string {
    const principalId = this.options.ownerPrincipalId;
    return principalId
      ? (this.options.lending?.label(principalId) ?? "This computer")
      : "This computer";
  }

  private async handle(message: SessionInboundMessage, source?: object): Promise<void> {
    const { providers, delivery, store, emit } = this.options;
    const refreshRoutes = () => {
      const ids = [
        ...new Set(readRemoteSelections(store).map((ref) => remoteProviderId(ref.sourceServerId))),
      ];
      if (ids.length) void providers.refreshSettingsSnapshot?.({ providers: ids }).catch(() => {});
    };
    if (message.type === "remote.models.get.request") {
      this.assertSourceAuthorized();
      emit({
        type: "remote.models.get.response",
        payload: {
          requestId: message.requestId,
          selections: this.options.authorizedExecution() ? readRemoteSelections(store) : [],
          sourceProviders: this.sourceProviders(),
        },
      });
    } else if (message.type === "remote.models.set.request") {
      this.assertExecutionAuthorized();
      const selections = saveRemoteSelections(store, message.selections, message.sourceLabels);
      this.revoke();
      emit({
        type: "remote.models.set.response",
        payload: { requestId: message.requestId, selections },
      });
    } else if (message.type === "remote.models.register.request") {
      this.assertExecutionAuthorized();
      const admitted = () =>
        this.executionAuthorized() &&
        message.models.every((model) =>
          readRemoteSelections(store).some(
            (ref) =>
              ref.sourceServerId === message.sourceServerId &&
              ref.provider === model.provider &&
              ref.model === model.model,
          ),
        );
      if (!admitted()) throw new RemoteModelError("REMOTE_MODEL_DENIED");
      const owner = delivery.begin("remote-model-route", undefined, (id) => {
        this.registrations.get(id)?.dispose();
        this.registrations.delete(id);
        refreshRoutes();
      });
      try {
        const registration = providers.remoteModels.register(
          message.sourceServerId,
          message.models,
          {
            isAuthorized: () => !owner.signal.aborted && admitted(),
            send: ({ requestId, model, input }) =>
              owner.emit({
                type: "remote.models.execute",
                payload: {
                  subscriptionId: owner.responseId,
                  completionId: requestId,
                  model,
                  input,
                },
              }),
            cancel: (requestId) =>
              owner.emit({
                type: "remote.models.cancel",
                payload: { subscriptionId: owner.responseId, completionId: requestId },
              }),
          },
        );
        this.registrations.set(owner.id, registration);
        refreshRoutes();
        emit({
          type: "remote.models.register.response",
          payload: { requestId: message.requestId, subscriptionId: owner.responseId },
        });
      } catch (error) {
        await owner.release();
        throw error;
      }
    } else if (message.type === "remote.models.reply") {
      this.assertExecutionAuthorized();
      if (
        source &&
        delivery.subscriptionIds(source, "remote-model-route").includes(message.subscriptionId)
      )
        this.registrations
          .get(message.subscriptionId)
          ?.receive(
            message.requestId,
            "error" in message.result && message.failure
              ? { ...message.result, failure: message.failure }
              : message.result,
          );
    } else if (message.type === "remote.models.complete.request") {
      this.handleComplete(message, source);
    }
  }

  private handleComplete(
    message: Extract<SessionInboundMessage, { type: "remote.models.complete.request" }>,
    source?: object,
  ): void {
    const { providers, delivery, store, emit } = this.options;
    this.assertSourceAuthorized();
    if (this.running >= 8) throw new RemoteModelError("REMOTE_MODEL_BUSY");
    const owner = delivery.begin("remote-model-source", undefined, () => {});
    this.running++;
    try {
      emit({
        type: "remote.models.complete.response",
        payload: { requestId: message.requestId, subscriptionId: owner.responseId },
      });
    } catch (error) {
      this.running--;
      void owner.release().catch(() => {});
      throw error;
    }
    const canceled = new AbortController();
    const cancel = () => canceled.abort();
    owner.signal.addEventListener("abort", cancel, { once: true });
    if (owner.signal.aborted) cancel();
    const finishActivity = this.options.lending?.startRequest(
      {
        requestId: message.requestId,
        principalId: "owner",
        principalLabel: this.sourcePrincipalLabel(),
        provider: message.provider,
        model: message.model,
      },
      cancel,
      this.options.ownerPrincipalId ?? "owner",
    );
    let outcome: RemoteModelFailureCode | "completed" = "REMOTE_MODEL_FAILED";
    let usage: { inputTokens?: number; outputTokens?: number } | undefined;
    const assertAuthorized = () => {
      this.assertSourceAuthorized();
      if (canceled.signal.aborted) throw new RemoteModelError("REMOTE_MODEL_CANCELED");
      if (!this.sourceProviders().includes(message.provider))
        throw new RemoteModelError("REMOTE_MODEL_DENIED");
    };
    void completeSourceInference(
      {
        provider: message.provider,
        model: message.model,
        input: { ...message.input, tools: message.input.tools ?? [] },
        signal: canceled.signal,
      },
      {
        ...createConfiguredSourceWorker({
          providers,
          store,
          owner: () => this.options.authorizedExecution(),
          assertAuthorized,
        }),
        reportUsage: (reported) => {
          usage = reported;
        },
      },
    )
      .then((result) => {
        assertAuthorized();
        owner.emit({
          type: "remote.models.completed",
          payload: {
            subscriptionId: owner.responseId,
            result: { value: RemoteModelOutputSchema.parse(result) },
          },
        });
        outcome = "completed";
        return undefined;
      })
      .catch((error: unknown) => {
        const code = canceled.signal.aborted
          ? "REMOTE_MODEL_CANCELED"
          : remoteModelFailureCode(error);
        outcome = code;
        try {
          this.options.reportSourceFailure?.({
            code,
            stage: error instanceof SourceInferenceError ? error.stage : "unknown",
            ...(error instanceof SourceInferenceError && error.reason
              ? { reason: error.reason }
              : {}),
          });
        } catch {
          // Diagnostics cannot alter the reply or keep the remote request alive.
        }
        owner.emit({
          type: "remote.models.completed",
          payload: {
            subscriptionId: owner.responseId,
            result: { error: this.wireFailureCode(code, source) },
            ...(!canceled.signal.aborted && remoteModelFailureDetails(error)
              ? { failure: remoteModelFailureDetails(error) }
              : {}),
          },
        });
      })
      .finally(async () => {
        // Releasing before the terminal flush would invalidate the pending delivery proof.
        const terminalFlushed = await flushSourceTerminal(owner);
        if (!terminalFlushed && outcome === "completed")
          outcome = owner.signal.aborted ? "REMOTE_MODEL_CANCELED" : "REMOTE_MODEL_TIMEOUT";
        owner.signal.removeEventListener("abort", cancel);
        this.running--;
        finishActivity?.(outcome, outcome === "completed" ? usage : undefined);
        await owner.release().catch(() => {});
      });
  }
}
