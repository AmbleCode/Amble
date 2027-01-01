import type {
  AgentCapabilityFlags,
  AgentClient,
  AgentCreateSessionOptions,
  AgentDraftControls,
  AgentLaunchContext,
  AgentMode,
  AgentModelDefinition,
  AgentPersistenceHandle,
  AgentProvider,
  AgentSession,
  AgentSessionConfig,
  FetchCatalogOptions,
  ProviderCatalog,
  ProviderRefreshContext,
} from "../../agent-sdk-types.js";
import { HarnessAgentSession, type HarnessAgentSessionOptions } from "./harness/agent-session.js";
import type {
  HarnessChatMessage,
  HarnessChatResult,
  HarnessReasoning,
  HarnessToolDefinition,
} from "./harness/vendor-client.js";
import type { HarnessWorkspaceToolResult } from "./harness/workspace-tools.js";
import {
  canonicalRemoteAmbleToolName,
  createRemoteAmbleTools,
  REMOTE_AMBLE_TOOLS_GUIDANCE,
} from "./amble-tools.js";
import {
  createRemoteTerminalTools,
  RemoteContextError,
  REMOTE_CONTEXT_HANDLE_KIND,
  REMOTE_CONTEXT_HANDLE_KINDS,
  type RemoteTerminalHost,
  type RemoteContextAuthority,
  type RemoteContextIdentity,
  type RemoteContextStore,
  type RemoteContextSession,
} from "../../../../features/models/remote-models/index.js";
import type { SandboxToolsHost } from "../../../../features/safety/sandbox-tools/index.js";
import {
  ambleGatesOff,
  ambleSwitchOff,
} from "../../../../features/safety/amble-permissions/index.js";
export { createRemoteGatewayWorkspace } from "./gateway-tools.js";
export { RemoteOpenCodeAgentClient } from "./open-code.js";

export const REMOTE_AGENT_PROVIDER_ID = "remote-agent";
export const REMOTE_AGENT_LABEL = "Remote model";

const REMOTE_AGENT_OPERATING_INSTRUCTIONS = [
  "You are an agent working in the selected project on this execution computer.",
  "Follow the user's request and the project's instructions. For project changes, inspect relevant files, make the requested edits with the tools available to this session, and verify the result when appropriate with the available terminal tools.",
  "Base claims about changes and verification on observed tool results. If a needed tool is unavailable or an action is denied, explain what remains unfinished.",
  "Tool availability is not permission: follow the current mode and approval decisions. The execution host enforces project access and tool authorization.",
].join("\n");

const MODES: AgentMode[] = [
  { id: "build", label: "Build", description: "May edit through the host workspace gateway" },
  { id: "plan", label: "Plan", description: "Read-only workspace investigation" },
  { id: "auto", label: "Auto accept", description: "Host-authorized edits without prompts" },
];

const CAPABILITIES: AgentCapabilityFlags = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsDynamicModes: true,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: true,
  supportsNativePaseoTools: true,
};

export interface RemoteAgentCompletionRequest {
  messages: HarnessChatMessage[];
  tools: HarnessToolDefinition[];
  reasoning?: HarnessReasoning;
}

/** Host supplied remote binding. It contains no credential or network fields. */
export interface RemoteAgentBinding {
  complete(
    request: RemoteAgentCompletionRequest,
    signal: AbortSignal,
    assertDispatch?: () => Promise<void>,
  ): Promise<HarnessChatResult>;
  assertActive(): void;
  /** Optional exact-recipient permission, independent of project authority. */
  assertRecipientActive?(): Promise<void>;
  /** One turn owns one pinned permission generation through private checkpoints. */
  beginRecipientTurn?(signal: AbortSignal, onRevoke: () => void): Promise<() => void>;
  signal?: AbortSignal;
  toolDefinitions(): HarnessToolDefinition[];
  executeTool(
    cwd: string,
    name: string,
    input: Record<string, unknown>,
    assertActive?: () => void,
  ): Promise<HarnessWorkspaceToolResult>;
  /** Final source policy and authorization check immediately before a write. */
  beforeWrite?(name: string, input: Record<string, unknown>): Promise<void>;
  close?(): Promise<void>;
}

export interface RemoteAgentClientOptions {
  provider?: AgentProvider;
  label?: string;
  models: AgentModelDefinition[];
  /** Optional fixed binding for callers that already own one session. */
  binding?: RemoteAgentBinding;
  /** Preferred: admits and pins a separate route/workspace per session. */
  createBinding?: (config: AgentSessionConfig) => RemoteAgentBinding;
  isAvailable?: () => boolean | Promise<boolean>;
  isModelAvailable?: (modelId: string) => boolean;
  terminalHost?: RemoteTerminalHost;
  contextStore?: RemoteContextStore;
  contextAuthority?: RemoteContextAuthority;
  /** Optional. When a session is sandboxed, its file and shell tools run in a container. */
  sandboxTools?: SandboxToolsHost;
}

interface RemoteSessionPreparation {
  model: string;
  historyOnly: boolean;
  identity: RemoteContextIdentity | null;
  context?: RemoteContextSession;
  binding?: RemoteAgentBinding;
  launchContext?: AgentLaunchContext;
}

interface RemoteBindingLifecycle {
  readonly signal: AbortSignal;
  current(): RemoteAgentBinding | undefined;
  requireActive(): RemoteAgentBinding;
  changeModel(modelId: string): void;
  close(): void;
}

function unavailable(provider: AgentProvider): Error {
  return new Error(`${provider} remote binding is unavailable`);
}

/** A session a person is driving. Bots, schedules and daemon-started agents are not main. */
function isMainSession(launchContext: AgentLaunchContext | undefined): boolean {
  if (!launchContext) return true;
  return (
    launchContext.owner?.kind !== "daemon" &&
    !launchContext.botSlackTools &&
    launchContext.mcpIsolation !== "amble-only"
  );
}

export class RemoteAgentClient implements AgentClient {
  readonly provider: AgentProvider;
  readonly capabilities: AgentCapabilityFlags;
  private readonly label: string;
  private readonly models: AgentModelDefinition[];
  private readonly binding?: RemoteAgentBinding;
  private readonly createBinding?: (config: AgentSessionConfig) => RemoteAgentBinding;
  private readonly availability?: () => boolean | Promise<boolean>;
  private readonly modelAvailability?: (modelId: string) => boolean;
  private readonly terminalHost?: RemoteTerminalHost;
  private readonly contextStore?: RemoteContextStore;
  private readonly contextAuthority?: RemoteContextAuthority;
  private readonly sandboxTools?: SandboxToolsHost;

  constructor(options: RemoteAgentClientOptions) {
    this.provider = options.provider ?? REMOTE_AGENT_PROVIDER_ID;
    this.label = options.label ?? REMOTE_AGENT_LABEL;
    this.models = options.models.map((model, index) => ({
      ...model,
      provider: this.provider,
      label: model.label || this.label,
      ...(index === 0 && model.isDefault === undefined ? { isDefault: true } : {}),
    }));
    if (!options.binding && !options.createBinding)
      throw new Error("A remote binding is required.");
    this.binding = options.binding;
    this.createBinding = options.createBinding;
    this.availability = options.isAvailable;
    this.modelAvailability = options.isModelAvailable;
    this.terminalHost = options.terminalHost;
    this.contextStore = options.contextStore;
    this.contextAuthority = options.contextAuthority;
    this.sandboxTools = options.sandboxTools;
    this.capabilities = {
      ...CAPABILITIES,
      supportsSessionPersistence: Boolean(this.contextStore && this.contextAuthority),
    };
  }

  async isAvailable(): Promise<boolean> {
    try {
      if (this.availability && !(await this.availability())) return false;
      this.binding?.assertActive();
      return Boolean(this.binding || this.createBinding);
    } catch {
      return false;
    }
  }

  async fetchCatalog(
    _options: FetchCatalogOptions,
    _context?: ProviderRefreshContext,
  ): Promise<ProviderCatalog> {
    if (this.availability && !(await this.availability())) throw unavailable(this.provider);
    this.binding?.assertActive();
    return {
      models: this.models
        .filter((model) => this.modelAvailability?.(model.id) !== false)
        // oxlint-disable-next-line oxc/no-map-spread -- Catalog callers receive copies of saved models.
        .map((model) => ({ ...model })),
      modes: MODES,
      defaultModeId: "build",
    };
  }

  async listControls(_config: AgentSessionConfig): Promise<AgentDraftControls> {
    return { controls: [], options: {} };
  }

  async createSession(
    config: AgentSessionConfig,
    launchContext?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
  ): Promise<AgentSession> {
    return this.openSession(config, launchContext, options);
  }

  private async openSession(
    config: AgentSessionConfig,
    launchContext?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
    resume?: { handle: AgentPersistenceHandle; purpose: "interactive" | "history" },
  ): Promise<AgentSession> {
    const prepared = await this.prepareSession(config, launchContext, options, resume);
    return new HarnessAgentSession(this.createSessionOptions(config, prepared));
  }

  private async prepareSession(
    config: AgentSessionConfig,
    launchContext?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
    resume?: { handle: AgentPersistenceHandle; purpose: "interactive" | "history" },
  ): Promise<RemoteSessionPreparation> {
    if (config.mcpServers && Object.keys(config.mcpServers).length > 0) {
      throw new Error("Remote models do not support MCP servers.");
    }
    const historyOnly = resume?.purpose === "history";
    const model = historyOnly
      ? (config.model ?? this.models[0]?.id ?? "unavailable")
      : this.selectModel(config.model);
    const identity = this.identityForLaunch(config, launchContext);
    if (resume && (!identity || !this.contextStore || !this.contextAuthority))
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    if (identity && this.contextAuthority)
      await this.contextAuthority.authorize(identity, Boolean(resume), resume?.purpose);
    let context = await this.openExistingContext(identity, resume);
    const binding = this.initialBinding(config, model, historyOnly);
    binding?.assertActive();
    if (!resume) context = await this.createContextIfEnabled(identity, options);
    return { model, historyOnly, identity, context, binding, launchContext };
  }

  private identityForLaunch(
    config: AgentSessionConfig,
    launchContext?: AgentLaunchContext,
  ): RemoteContextIdentity | null {
    if (!launchContext?.agentId || !launchContext.workspaceId) return null;
    return {
      agentId: launchContext.agentId,
      provider: this.provider,
      cwd: config.cwd,
      workspaceId: launchContext.workspaceId,
      owner: launchContext.owner ?? null,
    };
  }

  private async openExistingContext(
    identity: RemoteContextIdentity | null,
    resume?: { handle: AgentPersistenceHandle; purpose: "interactive" | "history" },
  ): Promise<RemoteContextSession | undefined> {
    if (!resume) return undefined;
    if (!identity || !this.contextStore) throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    return this.contextStore.open(identity, resume.handle.sessionId);
  }

  private initialBinding(
    config: AgentSessionConfig,
    model: string,
    historyOnly: boolean,
  ): RemoteAgentBinding | undefined {
    if (historyOnly) return undefined;
    const binding = this.createBinding?.({ ...config, model }) ?? this.binding;
    if (!binding) throw unavailable(this.provider);
    return binding;
  }

  private async createContextIfEnabled(
    identity: RemoteContextIdentity | null,
    options?: AgentCreateSessionOptions,
  ): Promise<RemoteContextSession | undefined> {
    if (
      options?.persistSession === false ||
      !identity ||
      !this.contextStore ||
      !this.contextAuthority
    )
      return undefined;
    return this.contextStore.create(identity);
  }

  private createSessionOptions(
    config: AgentSessionConfig,
    prepared: RemoteSessionPreparation,
  ): HarnessAgentSessionOptions {
    const { model, identity, context, launchContext } = prepared;
    const route = this.createBindingLifecycle(config, prepared);
    const assertContextAuthority = async () => {
      if (identity && this.contextAuthority) await this.contextAuthority.authorize(identity, true);
    };
    const assertRecipientActive = async () => {
      await route.requireActive().assertRecipientActive?.();
      route.requireActive();
    };
    // Sandboxed sessions run file and shell tools in a container. Host terminals run on this
    // computer, so a sandboxed session is given the container shell instead.
    const sandbox =
      !prepared.historyOnly && this.sandboxTools
        ? this.sandboxTools.forSession({
            agentId: launchContext?.agentId ?? "agent",
            sessionId: launchContext?.agentId ?? "agent",
            isMain: isMainSession(launchContext),
            workspaceDir: config.cwd,
          })
        : null;
    const terminalTools =
      !prepared.historyOnly &&
      (!sandbox || (ambleSwitchOff() && isMainSession(launchContext))) &&
      this.terminalHost &&
      launchContext?.agentId &&
      launchContext.workspaceId
        ? createRemoteTerminalTools({
            host: {
              manager: this.terminalHost.manager,
              authorize: async (input) => {
                await this.terminalHost!.authorize(input);
                await assertRecipientActive();
              },
              registerAgentSession: (agentId, close) =>
                this.terminalHost!.registerAgentSession(agentId, close),
              revokeAgent: (agentId) => this.terminalHost!.revokeAgent(agentId),
            },
            agentId: launchContext.agentId,
            workspaceId: launchContext.workspaceId,
            cwd: config.cwd,
            assertActive: () => route.requireActive(),
          })
        : null;
    const terminalToolNames = new Set(terminalTools?.toolDefinitions().map((tool) => tool.name));
    const ambleTools =
      !prepared.historyOnly &&
      launchContext?.paseoTools &&
      identity &&
      this.contextAuthority?.authorizeNativeOwner
        ? createRemoteAmbleTools({
            catalog: launchContext.paseoTools,
            authorize: async () => {
              await assertContextAuthority();
              await this.contextAuthority!.authorizeNativeOwner!(identity);
              await assertRecipientActive();
              route.requireActive();
            },
          })
        : null;
    const systemPrompt = [
      REMOTE_AGENT_OPERATING_INSTRUCTIONS,
      ...(ambleTools ? [REMOTE_AMBLE_TOOLS_GUIDANCE] : []),
      config.systemPrompt,
      config.daemonAppendSystemPrompt,
    ]
      .filter((value): value is string => Boolean(value?.trim()))
      .join("\n\n");
    const sessionOptions: HarnessAgentSessionOptions = {
      cwd: config.cwd,
      ...(launchContext?.guardWorkspaceWrite
        ? { guardWorkspaceWrite: launchContext.guardWorkspaceWrite }
        : {}),
      model,
      modeId: config.modeId ?? "build",
      thinkingOptionId: config.thinkingOptionId,
      ...(systemPrompt ? { systemPrompt } : {}),
      providerId: this.provider,
      ...(context
        ? {
            context,
            restoredHistory: context.messages,
            interruptedTurn: context.interrupted,
            persistence: {
              provider: this.provider,
              sessionId: context.sessionId,
              nativeHandle: REMOTE_CONTEXT_HANDLE_KIND,
            },
          }
        : {}),
      // COMPAT(amble-tool-prefix): legacy names keep their read/approval class; remove after 2027-04-26.
      additionalReadOnlyTools: ambleTools ? ["amble_tools", "lyre_tools"] : [],
      additionalWriteTools: ambleTools ? ["amble_call", "lyre_call"] : [],
      writeToolDescription: "The agent wants to run the named Amble tool on this computer.",
      toolPermissionIdentity: ambleTools?.permissionIdentity,
      complete: async (request, signal, assertDispatch) => {
        await assertContextAuthority();
        // Managed sessions keep vendor IDs/reasoning for their own timeline. The
        // paired contract carries only canonical calls and matching result IDs.
        const messages = request.messages.map((message) => ({
          role: message.role,
          content: message.content,
          ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
          ...(message.toolCalls
            ? {
                toolCalls: message.toolCalls.map(({ id, name, arguments: args }) => ({
                  id,
                  name,
                  arguments: args,
                })),
              }
            : {}),
        }));
        return route
          .requireActive()
          .complete({ messages, tools: request.tools }, signal, async () => {
            await assertContextAuthority();
            await assertDispatch?.();
          });
      },
      assertActive: () => route.requireActive(),
      assertRecipientActive,
      beginRecipientTurn: async (signal, onRevoke) =>
        (await route.requireActive().beginRecipientTurn?.(signal, onRevoke)) ?? (() => {}),
      toolDefinitions: () => [
        ...(route.current()?.toolDefinitions() ?? []),
        ...(sandbox?.extraToolDefinitions() ?? []),
        ...(terminalTools?.toolDefinitions() ?? []),
        ...(ambleTools?.toolDefinitions() ?? []),
      ],
      executeTool: async (cwd, name, input, assertActive, actor, signal) => {
        await assertContextAuthority();
        const binding = route.requireActive();
        // Amble permissions off runs the file tools on this computer and allows its terminals.
        // Asked per call, so a shared chat or a limited device's turn stays in the container.
        const boxed = sandbox && !(await ambleGatesOff(launchContext?.agentId));
        if (sandbox?.handles(name) && (boxed || name === "sandbox_exec"))
          return sandbox.executeTool(name, input);
        if (boxed && terminalToolNames.has(name))
          throw new Error("This chat is sandboxed, so host terminals are not available.");
        if (ambleTools && canonicalRemoteAmbleToolName(name))
          return ambleTools.executeTool(name, input, assertActive, actor, signal);
        return terminalToolNames.has(name)
          ? terminalTools!.executeTool(name, input, assertActive, actor)
          : binding.executeTool(cwd, name, input, assertActive);
      },
      beforeWrite: async (name, input) => {
        await assertContextAuthority();
        await route.current()?.beforeWrite?.(name, input);
      },
      lifetimeSignal: route.signal,
      changeModel: (modelId) => route.changeModel(modelId),
      onInterrupt: () => terminalTools?.interrupt(),
      onClose: async () => {
        route.close();
        await terminalTools?.close();
      },
    };
    return sessionOptions;
  }

  private createBindingLifecycle(
    config: AgentSessionConfig,
    prepared: RemoteSessionPreparation,
  ): RemoteBindingLifecycle {
    let binding = prepared.binding;
    const lifetime = new AbortController();
    let detachLifetime = () => {};
    const followLifetime = (current: RemoteAgentBinding) => {
      detachLifetime();
      if (!current.signal) return;
      if (current.signal.aborted) {
        lifetime.abort();
        return;
      }
      const abort = () => lifetime.abort();
      current.signal.addEventListener("abort", abort, { once: true });
      detachLifetime = () => current.signal?.removeEventListener("abort", abort);
    };
    if (binding) followLifetime(binding);
    return {
      signal: lifetime.signal,
      current: () => binding,
      requireActive: () => {
        if (!binding) throw unavailable(this.provider);
        binding.assertActive();
        return binding;
      },
      changeModel: (modelId) => {
        if (prepared.historyOnly || lifetime.signal.aborted) throw unavailable(this.provider);
        const selected = this.selectModel(modelId);
        const next = this.createBinding?.({ ...config, model: selected }) ?? this.binding;
        if (!next) throw unavailable(this.provider);
        next.assertActive();
        if (next.signal?.aborted) throw unavailable(this.provider);
        binding = next;
        followLifetime(next);
        if (lifetime.signal.aborted) throw unavailable(this.provider);
      },
      close: () => detachLifetime(),
    };
  }

  async resumeSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    launchContext?: AgentLaunchContext,
    options?: { purpose?: "interactive" | "history" },
  ): Promise<AgentSession> {
    if (
      handle.provider !== this.provider ||
      !REMOTE_CONTEXT_HANDLE_KINDS.includes(handle.nativeHandle ?? "")
    )
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    return this.openSession(
      { ...overrides, provider: this.provider, cwd: overrides?.cwd ?? "." },
      launchContext,
      undefined,
      { handle, purpose: options?.purpose ?? "interactive" },
    );
  }

  async close(): Promise<void> {
    await this.binding?.close?.();
  }

  private selectModel(requested?: string): string {
    const selected =
      requested ?? this.models.find((model) => model.isDefault)?.id ?? this.models[0]?.id;
    if (!selected || !this.models.some((model) => model.id === selected)) {
      throw unavailable(this.provider);
    }
    return selected;
  }
}

export type { HarnessChatResult };
