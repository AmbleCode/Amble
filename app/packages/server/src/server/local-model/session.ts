import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import {
  inspectLocalModel,
  type LocalModelEnvironment,
  LocalModelCatalog,
  LocalModelError,
  LocalModelRecommendationService,
  LOCAL_MODEL_CODES,
  TOTAL_MEMORY_SHARE,
  FREE_MEMORY_SHARE,
  type ExistingOllamaModels,
  MANAGED_OLLAMA_MODELS,
  localModelProviderId,
} from "../../features/models/local-model/index.js";
import type { DaemonConfigStore } from "../daemon-config-store.js";
import {
  checkProviderLaunchAvailable,
  resolveProviderLaunch,
} from "../agent/provider-launch-config.js";
import { execCommand } from "../../utils/spawn.js";
import { connectLocalModels } from "../../integrations/local-models/index.js";
import { resolveHostDistribution } from "../../features/host-presence/host-distribution/index.js";
import { isStoreEndpointAllowed } from "../../integrations/store-in-process/index.js";

export interface LocalModelSessionHost {
  emit(msg: SessionOutboundMessage): void;
}

export interface LocalModelSessionOptions {
  host: LocalModelSessionHost;
  logger: pino.Logger;
  environment?: LocalModelEnvironment;
  /** Saved models are written with `patchSync`: the reply reads them back in the same tick. */
  configStore?: Pick<DaemonConfigStore, "get" | "patchSync">;
  catalog?: Pick<LocalModelCatalog, "execute">;
  recommendation?: Pick<LocalModelRecommendationService, "get">;
  managed?: ExistingOllamaModels;
  owner?: string;
  agentUnavailableReason?: string;
  storeInProcessRuntime?: StoreInProcessRuntime;
}

/**
 * The recipient-consent scope a Mac App Store host opens before a local-model request leaves the
 * process. Declared here until the store in-process runtime ships; it matches the scope the
 * request path below consumes.
 */
export interface StoreInProcessRuntime {
  openRecipientScope(
    request: {
      purpose: "completion" | "catalog";
      provider: string;
      model: string;
      baseUrl: string;
    },
    signal: AbortSignal,
  ): Promise<{ signal: AbortSignal; assertActive(): Promise<void> | void; close(): void }>;
}

// Runner probes are quick; a cask install can be slow. One bound covers both.
const LOCAL_MODEL_COMMAND_TIMEOUT_MS = 5 * 60 * 1000;

/** Retain consent until the HTTP response body is consumed or cancelled. */
function createRecipientFetch(
  runtime: StoreInProcessRuntime | undefined,
  lifetime: AbortSignal,
): typeof fetch {
  return async (input, init) => {
    if (!runtime) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
    lifetime.throwIfAborted();
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!isStoreEndpointAllowed(url.href)) throw new Error("LOCAL_MODEL_UNAVAILABLE");
    const suffix = /\/(?:v1\/chat\/completions|api\/(?:tags|show|v[01]\/models)|v1\/models|props)$/;
    const root = url.href.replace(suffix, "").replace(/\/+$/, "");
    if (root === url.href) throw new Error("LOCAL_MODEL_UNAVAILABLE");
    const baseUrl = `${root}/v1`;
    const inference = url.pathname.endsWith("/v1/chat/completions");
    const modelId: unknown =
      inference && typeof init?.body === "string" ? JSON.parse(init.body).model : undefined;
    if (inference && (typeof modelId !== "string" || !modelId))
      throw new Error("LOCAL_MODEL_UNAVAILABLE");
    const provider = inference
      ? localModelProviderId({ baseUrl, modelId: modelId as string })
      : "local-model-catalog";
    const signal = AbortSignal.any([lifetime, ...(init?.signal ? [init.signal] : [])]);
    const scope = await runtime.openRecipientScope(
      {
        purpose: inference ? "completion" : "catalog",
        provider,
        model: inference ? `local/${modelId}` : "*",
        baseUrl,
      },
      signal,
    );
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let disposed = false;
    const requestSignal = AbortSignal.any([signal, scope.signal]);
    const cancel = () => {
      void reader?.cancel().catch(() => undefined);
    };
    const close = async () => {
      if (disposed) return;
      disposed = true;
      requestSignal.removeEventListener("abort", cancel);
      if (reader) {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      scope.close();
    };
    try {
      await scope.assertActive();
      requestSignal.throwIfAborted();
      const response = await fetch(input, { ...init, redirect: "error", signal: requestSignal });
      reader = response.body?.getReader();
      await scope.assertActive();
      requestSignal.throwIfAborted();
      if (!response.body) {
        await close();
        return response;
      }
      requestSignal.addEventListener("abort", cancel, { once: true });
      return new Response(
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            try {
              await scope.assertActive();
              requestSignal.throwIfAborted();
              const next = await reader!.read();
              await scope.assertActive();
              requestSignal.throwIfAborted();
              if (next.done) {
                await close();
                controller.close();
              } else controller.enqueue(next.value);
            } catch {
              await close();
              controller.error(new Error("LOCAL_MODEL_UNAVAILABLE"));
            }
          },
          cancel: close,
        }),
        { status: response.status, statusText: response.statusText, headers: response.headers },
      );
    } catch (error) {
      await close();
      throw error;
    }
  };
}

/** Host-local environment: real process execution and the real host platform. */
function createEnvironment(blockCommands: boolean, fetcher?: typeof fetch): LocalModelEnvironment {
  return {
    async probeOllama() {
      const found = await connectLocalModels(
        {
          address: "http://127.0.0.1:11434",
          provider: "ollama",
        },
        fetcher ? { fetch: fetcher } : undefined,
      );
      return found.servers.some(
        (server) => server.provider === "ollama" && server.status === "connected",
      )
        ? { models: found.models.length }
        : null;
    },
    async run(command, args) {
      if (blockCommands) return { ok: false, stdout: "", stderr: "MAC_APP_STORE_UNAVAILABLE" };
      try {
        const result = await execCommand(command, args, {
          timeout: LOCAL_MODEL_COMMAND_TIMEOUT_MS,
          maxBuffer: 4 * 1024 * 1024,
        });
        return { ok: true, stdout: result.stdout, stderr: result.stderr };
      } catch (error) {
        const failure = error as { stdout?: string; stderr?: string; message?: string };
        return {
          ok: false,
          stdout: failure.stdout ?? "",
          stderr: failure.stderr ?? failure.message ?? String(error),
        };
      }
    },
    hostPlatform: process.platform,
  };
}

export class LocalModelSession {
  private readonly host: LocalModelSessionHost;
  private readonly logger: pino.Logger;
  private readonly environment: LocalModelEnvironment;
  private readonly catalog?: Pick<LocalModelCatalog, "execute">;
  private readonly recommendation?: Pick<LocalModelRecommendationService, "get">;
  private readonly managed?: ExistingOllamaModels;
  private readonly owner: string;
  private readonly agentUnavailableReason?: string;
  private readonly lifetime = new AbortController();

  constructor(options: LocalModelSessionOptions) {
    this.host = options.host;
    this.logger = options.logger;
    const storeEdition = resolveHostDistribution().edition === "mac-app-store-host";
    const fetcher = storeEdition
      ? createRecipientFetch(options.storeInProcessRuntime, this.lifetime.signal)
      : undefined;
    this.agentUnavailableReason =
      options.agentUnavailableReason ??
      (storeEdition && !options.storeInProcessRuntime
        ? "Local model agents are unavailable on this host. Check this computer's provider setup."
        : undefined);
    this.environment = options.environment ?? createEnvironment(storeEdition, fetcher);
    this.managed = options.managed;
    this.owner = options.owner ?? "local-model-session";
    this.recommendation =
      options.recommendation ??
      (options.configStore
        ? new LocalModelRecommendationService({ store: options.configStore })
        : undefined);
    this.catalog =
      options.catalog ??
      (options.configStore
        ? new LocalModelCatalog({
            store: {
              get: () => options.configStore!.get(),
              patch: (patch) => options.configStore!.patchSync(patch),
            },
            agentUnavailableReason: this.agentUnavailableReason,
            ...(fetcher ? { fetch: fetcher } : {}),
            runtimeAvailable: async () => {
              if (storeEdition) return Boolean(options.storeInProcessRuntime);
              const command = options.configStore!.get().providers.opencode?.command;
              const argv =
                Array.isArray(command) &&
                command.length > 0 &&
                command.every((part) => typeof part === "string")
                  ? (command as [string, ...string[]])
                  : undefined;
              const launch = await resolveProviderLaunch({
                defaultBinary: "opencode",
                commandConfig: argv ? { mode: "replace", argv } : undefined,
              });
              return (await checkProviderLaunchAvailable(launch)).available;
            },
          })
        : undefined);
  }

  revoke(): void {
    this.lifetime.abort();
    this.managed?.revoke(this.owner);
  }

  async handleManagedRequest(
    msg: Extract<SessionInboundMessage, { type: "localmodel.managed.request" }>,
  ): Promise<void> {
    let diagnostic: { code: string; message: string } | undefined;
    try {
      if (!this.managed) throw new Error("LOCAL_MODEL_UNAVAILABLE");
      if (msg.operation === "pull") {
        if (!msg.modelId || !msg.confirmedLicense || msg.confirmedModelBytes === undefined)
          throw new Error("LOCAL_MODEL_CONFIRMATION_REQUIRED");
        if (!(await this.managed.installed()))
          this.managed.models.start({
            owner: this.owner,
            modelId: msg.modelId,
            confirmedLicense: msg.confirmedLicense,
            confirmedDownloadBytes: msg.confirmedModelBytes,
          });
      } else if (msg.operation === "cancel-pull") {
        this.managed.models.cancel(this.owner);
      }
    } catch (error) {
      const code =
        error instanceof Error && /^LOCAL_MODEL_[A-Z_]+$/.test(error.message)
          ? error.message
          : "LOCAL_MODEL_FAILED";
      diagnostic = {
        code,
        message:
          code === "LOCAL_MODEL_BUSY"
            ? "Another model download is in progress on this computer."
            : "This model action could not start. Check Ollama and try again.",
      };
      this.logger.warn({ code }, "Managed local model action failed");
    }
    const ollama = await this.managed?.endpoint().catch(() => null);
    const installed = ollama
      ? ((await this.managed?.installed().catch(() => false)) ?? false)
      : false;
    this.host.emit({
      type: "localmodel.managed.response",
      payload: {
        requestId: msg.requestId,
        ollama: ollama ? "running" : "unavailable",
        installed,
        models: [...MANAGED_OLLAMA_MODELS],
        job: this.managed?.models.get(this.owner) ?? null,
        ...(diagnostic ? { diagnostic } : {}),
      },
    });
  }

  async handleCatalogRequest(
    msg: Extract<SessionInboundMessage, { type: "localmodel.catalog.request" }>,
  ): Promise<void> {
    try {
      if (!this.catalog)
        throw new LocalModelError(
          "LOCAL_MODEL_UNAVAILABLE",
          "Local models aren't available on this host.",
        );
      const result = await this.catalog.execute(msg);
      this.logger.info(
        {
          operation: msg.operation,
          models: result.models.length,
          providers: result.servers.map(({ provider, status, diagnostic }) => ({
            provider,
            status,
            code: diagnostic?.code,
          })),
          code: result.diagnostic?.code,
        },
        "Local model check completed",
      );
      this.host.emit({
        type: "localmodel.catalog.response",
        payload: { ...result, requestId: msg.requestId },
      });
    } catch (error) {
      // No URL, prompt, provider response body or credential is logged or sent.
      const diagnostic =
        error instanceof LocalModelError
          ? { code: error.code, message: error.message }
          : {
              code: "LOCAL_MODEL_FAILED",
              message: "We couldn't connect to this model. Try again.",
            };
      this.logger.warn(
        { operation: msg.operation, code: diagnostic.code },
        "Local model check failed",
      );
      this.host.emit({
        type: "localmodel.catalog.response",
        payload: { models: [], servers: [], diagnostic, requestId: msg.requestId },
      });
    }
  }

  async handleRecommendationRequest(
    msg: Extract<SessionInboundMessage, { type: "localmodel.recommendation.request" }>,
  ): Promise<void> {
    try {
      if (!this.recommendation)
        throw new LocalModelError(
          "LOCAL_MODEL_UNAVAILABLE",
          "Local models aren't available on this host.",
        );
      const result = await this.recommendation.get(msg.refresh === true);
      this.logger.info(
        {
          fallback: result.fallback,
          recommendations: result.recommendations.length,
          limitedBy: result.budget.limitedBy,
          hasRemoteSuggestion: result.remoteSuggestion !== undefined,
        },
        "Local model recommendation completed",
      );
      this.host.emit({
        type: "localmodel.recommendation.response",
        payload: { ...result, requestId: msg.requestId },
      });
    } catch (error) {
      // No memory values beyond what the client already receives are logged here.
      const diagnostic =
        error instanceof LocalModelError
          ? { code: error.code, message: error.message }
          : {
              code: LOCAL_MODEL_CODES.recommendationFailed,
              message: "We couldn't check this computer's hardware. Try again.",
            };
      this.logger.warn({ code: diagnostic.code }, "Local model recommendation failed");
      this.host.emit({
        type: "localmodel.recommendation.response",
        payload: {
          requestId: msg.requestId,
          generatedAt: new Date().toISOString(),
          expiresAt: new Date().toISOString(),
          hardware: {
            platform: process.platform,
            arch: process.arch,
            cpuCount: 1,
            totalMemoryBytes: 0,
            freeMemoryBytes: 0,
            accelerator: "unknown",
            unifiedMemory: false,
          },
          budget: {
            totalMemoryBytes: 0,
            freeMemoryBytes: 0,
            budgetBytes: 0,
            limitedBy: "total",
            totalShare: TOTAL_MEMORY_SHARE,
            freeShare: FREE_MEMORY_SHARE,
          },
          recommendations: [],
          fallback: "remote",
          catalogVersion: "unavailable",
          provisional: true,
          diagnostic,
        },
      });
    }
  }

  private emitError(request: { type: string; requestId: string }, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error({ err: error, requestType: request.type }, "Local model setup failed");
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        error: message,
        code: "local_model_failed",
      },
    });
  }

  async handleInspectRequest(
    msg: Extract<SessionInboundMessage, { type: "localmodel.inspect.request" }>,
  ): Promise<void> {
    try {
      const result = await inspectLocalModel(this.environment, msg.runner);
      if (this.agentUnavailableReason) {
        result.status = "blocked";
        result.prerequisites = result.prerequisites.map((item) =>
          item.id === "agent-configured"
            ? {
                ...item,
                status: "missing",
                detail: this.agentUnavailableReason!,
                fix: null,
                docUrl: null,
                install: null,
              }
            : item,
        );
      }
      this.host.emit({
        type: "localmodel.inspect.response",
        payload: { ...result, requestId: msg.requestId },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }

  async handleInstallRequest(
    msg: Extract<SessionInboundMessage, { type: "localmodel.install.request" }>,
  ): Promise<void> {
    // A v0.1.3 client may still send this request. Keep the reply contract while
    // refusing to provision Ollama or execute the former Homebrew recipe.
    this.host.emit({
      type: "localmodel.install.response",
      payload: {
        recipeId: msg.recipeId,
        status: "failed",
        message: "Install Ollama from its official site, start it, then check again.",
        requestId: msg.requestId,
      },
    });
  }
}
