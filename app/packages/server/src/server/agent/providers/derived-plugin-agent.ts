import { createHash } from "node:crypto";
import type { Logger } from "pino";
import type { AgentProviderModeDefinition } from "@getpaseo/protocol/provider-manifest";
import type { ProviderDerivationState } from "@getpaseo/plugin/server/provider";
import type { HostProviderDerivation } from "../provider-registry.js";
import type {
  AgentClient,
  AgentCreateSessionOptions,
  AgentLaunchContext,
  AgentMetadata,
  AgentModelDefinition,
  AgentResumeSessionOptions,
  AgentSession,
  FetchCatalogOptions,
  ProviderCatalog,
  ProviderRefreshContext,
  ResolveAgentDefaultModeInput,
} from "../agent-sdk-types.js";
import { wrapSessionProvider } from "../provider-session-mapping.js";

export interface DerivedAgentClientOptions {
  provider: string;
  label: string;
  derive: HostProviderDerivation;
  /** Modes of the adapter this provider is built on. */
  modes: readonly AgentProviderModeDefinition[];
  defaultModeId: string | null;
  logger: Logger;
  /** Builds the adapter for one resolved environment. Called with `{}` for static capabilities. */
  createInner(env: Record<string, string>): AgentClient;
}

type ReadyState = Extract<ProviderDerivationState, { status: "ready" }>;

/**
 * Runs a plugin-owned provider on a built-in adapter. The plugin reports the adapter's
 * environment and model catalogue before each launch and catalogue read; this client never caches
 * a credential beyond the adapter instance that needs it, and an unavailable plugin fails closed
 * with the plugin's own reason.
 */
export class DerivedAgentClient implements AgentClient {
  readonly provider: string;
  readonly capabilities: AgentClient["capabilities"];

  private readonly template: AgentClient;
  private readonly inners = new Map<string, AgentClient>();
  private installed = true;
  private disposed = false;

  resolveCreateConfig?: AgentClient["resolveCreateConfig"];
  isCreateConfigUnattended?: AgentClient["isCreateConfigUnattended"];
  resolveConfiguredModel?: AgentClient["resolveConfiguredModel"];

  constructor(private readonly options: DerivedAgentClientOptions) {
    this.provider = options.provider;
    this.template = options.createInner({});
    this.capabilities = this.template.capabilities;
    if (this.template.resolveCreateConfig)
      this.resolveCreateConfig = this.template.resolveCreateConfig.bind(this.template);
    if (this.template.isCreateConfigUnattended)
      this.isCreateConfigUnattended = this.template.isCreateConfigUnattended.bind(this.template);
    if (this.template.resolveConfiguredModel)
      this.resolveConfiguredModel = this.template.resolveConfiguredModel.bind(this.template);
  }

  private async resolve(): Promise<ProviderDerivationState> {
    if (this.disposed) throw new Error(`${this.options.label} is closed.`);
    const state = await this.options.derive.resolve();
    this.installed = state.status === "ready" || state.installed !== false;
    return state;
  }

  private async connected(): Promise<{ state: ReadyState; client: AgentClient }> {
    const state = await this.resolve();
    if (state.status !== "ready") throw new Error(state.reason);
    if (this.disposed) throw new Error(`${this.options.label} is closed.`);
    const key = JSON.stringify(Object.entries(state.env).sort(([a], [b]) => a.localeCompare(b)));
    let client = this.inners.get(key);
    if (!client) {
      client = this.options.createInner(state.env);
      this.inners.set(key, client);
    }
    return { state, client };
  }

  async createSession(
    config: Parameters<AgentClient["createSession"]>[0],
    launchContext?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
  ): Promise<AgentSession> {
    const { client } = await this.connected();
    const session = await client.createSession(
      { ...config, provider: client.provider },
      launchContext,
      options,
    );
    return wrapSessionProvider(this.provider, session);
  }

  async resumeSession(
    handle: Parameters<AgentClient["resumeSession"]>[0],
    overrides?: Parameters<AgentClient["resumeSession"]>[1],
    launchContext?: AgentLaunchContext,
    options?: AgentResumeSessionOptions,
  ): Promise<AgentSession> {
    const { client } = await this.connected();
    const session = await client.resumeSession(
      { ...handle, provider: client.provider },
      overrides ? { ...overrides, provider: client.provider } : undefined,
      launchContext,
      options,
    );
    return wrapSessionProvider(this.provider, session);
  }

  async getCatalogCacheKey(): Promise<string | undefined> {
    const state = await this.resolve();
    if (state.status !== "ready") return `${this.provider}:unavailable`;
    // Without a plugin-supplied key the environment is the key, and it can hold credentials.
    const key =
      state.cacheKey ??
      createHash("sha256").update(JSON.stringify(state.env)).digest("hex").slice(0, 32);
    return `${this.provider}:${key}`;
  }

  async resolveDefaultModeId(input: ResolveAgentDefaultModeInput): Promise<string | undefined> {
    const resolved = await this.template.resolveDefaultModeId?.(input);
    return resolved ?? this.options.defaultModeId ?? undefined;
  }

  isInstalled(): boolean {
    return this.installed;
  }

  async isAvailable(signal?: AbortSignal): Promise<boolean> {
    try {
      const { client } = await this.connected();
      return await client.isAvailable(signal);
    } catch {
      return false;
    }
  }

  async fetchCatalog(
    options: FetchCatalogOptions,
    context?: ProviderRefreshContext,
  ): Promise<ProviderCatalog> {
    const { state } = await this.connected();
    const defaultModeId = await this.resolveDefaultModeId({
      config: {
        provider: this.provider,
        cwd: options.scope === "workspace" ? options.cwd : process.cwd(),
      },
      signal: context?.signal,
    });
    return {
      models: state.models.map((model) => toModelDefinition(this.provider, model)),
      defaultModeId,
      modes: this.options.modes.map((mode) => ({
        id: mode.id,
        label: mode.label,
        description: mode.description,
        icon: mode.icon,
        colorTier: mode.colorTier,
      })),
    };
  }

  async getDiagnostic(): Promise<{ diagnostic: string }> {
    let state: ProviderDerivationState;
    try {
      state = await this.resolve();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { diagnostic: `${this.options.label} could not report its state: ${message}` };
    }
    if (state.status !== "ready") return { diagnostic: `${this.options.label}: ${state.reason}` };
    const inner = await this.connected()
      .then(({ client }) => client.getDiagnostic?.({ inspectInstallation: async () => undefined }))
      .catch(() => undefined);
    return {
      diagnostic: [state.diagnostic, inner?.diagnostic].filter(Boolean).join("\n"),
    };
  }

  async shutdown(): Promise<void> {
    this.disposed = true;
    await Promise.all([...this.inners.values()].map((client) => client.shutdown?.()));
    this.inners.clear();
    await this.template.shutdown?.();
  }
}

function toModelDefinition(
  provider: string,
  model: ReadyState["models"][number],
): AgentModelDefinition {
  const definition: AgentModelDefinition = { provider, id: model.id, label: model.label };
  if (model.description) definition.description = model.description;
  if (model.contextWindowMaxTokens !== undefined)
    definition.contextWindowMaxTokens = model.contextWindowMaxTokens;
  if (model.metadata) definition.metadata = model.metadata as AgentMetadata;
  if (model.isSelectable === false) definition.isSelectable = false;
  if (model.isDefault) definition.isDefault = true;
  return definition;
}
