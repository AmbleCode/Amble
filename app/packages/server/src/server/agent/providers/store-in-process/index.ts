import type {
  AgentClient,
  AgentCreateSessionOptions,
  AgentLaunchContext,
  AgentModelDefinition,
  AgentPersistenceHandle,
  AgentResumeSessionOptions,
  AgentSession,
  AgentSessionConfig,
  FetchCatalogOptions,
  ProviderCatalog,
  ProviderRefreshContext,
} from "../../agent-sdk-types.js";
import {
  completeStoreInference,
  fetchStoreModelIds,
  type StoreInferenceEndpoint,
} from "../../../../integrations/store-in-process/index.js";
import {
  type RemoteContextAuthority,
  type RemoteContextStore,
  type RemoteTerminalHost,
} from "../../../../features/models/remote-models/index.js";
import { RemoteAgentClient, createRemoteGatewayWorkspace } from "../remote/index.js";
export { resolveStoreInferenceEndpoint } from "./config.js";

export interface StoreRecipient {
  purpose: "catalog" | "completion" | "screening";
  provider: string;
  model: string;
  baseUrl: string;
}

export interface StoreRecipientScope {
  signal: AbortSignal;
  assertActive(): Promise<void>;
  close(): void;
}

/** The host owns persisted recipient permission. Providers cannot grant it. */
export interface StoreInProcessRuntime {
  openRecipientScope(input: StoreRecipient, signal?: AbortSignal): Promise<StoreRecipientScope>;
}

interface Options {
  provider: string;
  label: string;
  endpoint: StoreInferenceEndpoint;
  models?: AgentModelDefinition[];
  runtime?: StoreInProcessRuntime;
  terminalHost?: RemoteTerminalHost;
  contextStore?: RemoteContextStore;
  contextAuthority?: RemoteContextAuthority;
  /** Test-only transport injection; never a configured provider option. */
  fetcher?: typeof fetch;
}

const MODES = [
  {
    id: "build",
    label: "Build",
    description: "Approve project edits",
    icon: "hammer",
    colorTier: "moderate" as const,
  },
  {
    id: "plan",
    label: "Plan",
    description: "Read project files",
    icon: "clipboard-list",
    colorTier: "planning" as const,
  },
  {
    id: "auto",
    label: "Auto accept",
    description: "Allow project edits",
    icon: "zap",
    colorTier: "dangerous" as const,
    isUnattended: true,
  },
];

/** A transport binding around the existing Amble session, tools and private history. */
export class StoreInProcessAgentClient implements AgentClient {
  readonly provider: string;
  readonly capabilities;
  private models: AgentModelDefinition[];
  private readonly lifetime = new AbortController();
  private readonly sessions = new Set<AgentSession>();

  constructor(private readonly options: Options) {
    this.provider = options.provider;
    this.models =
      options.models ??
      (options.endpoint.local
        ? [
            {
              provider: this.provider,
              id: `local/${options.endpoint.local.modelId}`,
              label: options.endpoint.local.modelId,
              isDefault: true,
            },
          ]
        : []);
    this.capabilities = {
      supportsStreaming: false,
      supportsSessionPersistence: Boolean(options.contextStore && options.contextAuthority),
      supportsDynamicModes: true,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
      supportsNativePaseoTools: true,
    };
  }

  async checkInstallation() {
    return true;
  }
  async isAvailable() {
    return !this.lifetime.signal.aborted && Boolean(this.options.runtime);
  }
  async listFeatures() {
    return [];
  }

  private assertActive() {
    if (this.lifetime.signal.aborted) throw new Error("SOURCE_CANCELED");
  }

  private async withRecipient<T>(
    model: string,
    signal: AbortSignal | undefined,
    body: (scope: StoreRecipientScope) => Promise<T>,
    purpose: StoreRecipient["purpose"] = "completion",
  ): Promise<T> {
    this.assertActive();
    if (!this.options.runtime) throw new Error("SOURCE_DENIED");
    const combined = AbortSignal.any([this.lifetime.signal, ...(signal ? [signal] : [])]);
    const scope = await this.options.runtime.openRecipientScope(
      {
        purpose,
        provider: this.provider,
        model,
        baseUrl: this.options.endpoint.baseUrl,
      },
      combined,
    );
    try {
      combined.throwIfAborted();
      await scope.assertActive();
      return await body({
        signal: AbortSignal.any([combined, scope.signal]),
        assertActive: () => scope.assertActive(),
        close: () => scope.close(),
      });
    } finally {
      scope.close();
    }
  }

  async fetchCatalog(
    _options: FetchCatalogOptions,
    context?: ProviderRefreshContext,
  ): Promise<ProviderCatalog> {
    this.assertActive();
    if (this.models.length === 0) {
      if (this.options.endpoint.catalog !== "models")
        throw new Error(
          "SOURCE_DENIED: Add an exact model to this saved provider before using it.",
        );
      const ids = await this.withRecipient(
        "*",
        context?.signal,
        (scope) =>
          fetchStoreModelIds({
            endpoint: this.options.endpoint,
            model: "*",
            signal: scope.signal,
            assertActive: () => scope.assertActive(),
            fetcher: this.options.fetcher,
          }),
        "catalog",
      );
      this.models = ids.map((id, index) =>
        Object.assign(
          {
            provider: this.provider,
            id,
            label: id.slice(this.options.endpoint.modelPrefix.length + 1),
          },
          index === 0 ? { isDefault: true } : {},
        ),
      );
    }
    return { models: this.models, modes: MODES, defaultModeId: "build" };
  }

  private async delegate(config: AgentSessionConfig): Promise<RemoteAgentClient> {
    if (config.providerOptions && Object.keys(config.providerOptions).length > 0)
      throw new Error("SOURCE_DENIED");
    if (config.toolPolicy?.preapproved.length) throw new Error("SOURCE_DENIED");
    if (this.models.length === 0) await this.fetchCatalog({ scope: "global", force: false });
    return new RemoteAgentClient({
      provider: this.provider,
      label: this.options.label,
      models: this.models,
      terminalHost: this.options.terminalHost,
      contextStore: this.options.contextStore,
      contextAuthority: this.options.contextAuthority,
      isAvailable: () => this.isAvailable(),
      createBinding: (selected) => {
        const model = selected.model!;
        let turnScope: StoreRecipientScope | undefined;
        const checkRecipient = async () => {
          this.assertActive();
          if (!turnScope) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
          await turnScope.assertActive();
          turnScope.signal.throwIfAborted();
        };
        const gateway = createRemoteGatewayWorkspace({
          root: selected.cwd,
          authorizeWrite: async () => {
            await checkRecipient();
            return true;
          },
        });
        return {
          assertActive: () => {
            this.assertActive();
            turnScope?.signal.throwIfAborted();
          },
          assertRecipientActive: checkRecipient,
          beginRecipientTurn: async (signal, onRevoke) => {
            this.assertActive();
            if (!this.options.runtime) throw new Error("SOURCE_DENIED");
            const scope = await this.options.runtime.openRecipientScope(
              {
                purpose: "completion",
                provider: this.provider,
                model,
                baseUrl: this.options.endpoint.baseUrl,
              },
              AbortSignal.any([this.lifetime.signal, signal]),
            );
            turnScope = scope;
            const lifetime = AbortSignal.any([this.lifetime.signal, signal]);
            let disposed = false;
            const close = () => {
              if (disposed) return;
              disposed = true;
              lifetime.removeEventListener("abort", close);
              scope.signal.removeEventListener("abort", onRevoke);
              scope.close();
              if (turnScope === scope) turnScope = undefined;
            };
            lifetime.addEventListener("abort", close, { once: true });
            scope.signal.addEventListener("abort", onRevoke, { once: true });
            if (lifetime.aborted) close();
            if (scope.signal.aborted) onRevoke();
            try {
              await scope.assertActive();
              lifetime.throwIfAborted();
              scope.signal.throwIfAborted();
              return close;
            } catch (error) {
              close();
              throw error;
            }
          },
          signal: this.lifetime.signal,
          toolDefinitions: gateway.toolDefinitions,
          executeTool: async (cwd, name, input, assertActive) => {
            await checkRecipient();
            return gateway.executeTool(cwd, name, input, assertActive);
          },
          beforeWrite: checkRecipient,
          complete: async (request, signal, assertDispatch) => {
            await checkRecipient();
            return completeStoreInference({
              endpoint: this.options.endpoint,
              model,
              request,
              signal: AbortSignal.any([this.lifetime.signal, signal, turnScope!.signal]),
              assertActive: async () => {
                await checkRecipient();
                await assertDispatch?.();
              },
              fetcher: this.options.fetcher,
            });
          },
        };
      },
    });
  }

  private track(session: AgentSession) {
    this.assertActive();
    this.sessions.add(session);
    const close = session.close.bind(session);
    session.close = async () => {
      await close();
      this.sessions.delete(session);
    };
    return session;
  }

  async createSession(
    config: AgentSessionConfig,
    launch?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
  ) {
    const delegate = await this.delegate(config);
    return this.track(await delegate.createSession(config, launch, options));
  }

  async resumeSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    launch?: AgentLaunchContext,
    options?: AgentResumeSessionOptions,
  ) {
    const delegate = await this.delegate({
      ...overrides,
      provider: this.provider,
      cwd: overrides?.cwd ?? ".",
    });
    return this.track(await delegate.resumeSession(handle, overrides, launch, options));
  }

  async shutdown() {
    this.lifetime.abort();
    await Promise.all([...this.sessions].map((session) => session.close()));
  }
}
