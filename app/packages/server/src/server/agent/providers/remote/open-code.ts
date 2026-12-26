import type {
  AgentClient,
  AgentCreateSessionOptions,
  AgentLaunchContext,
  AgentPersistenceHandle,
  AgentResumeSessionOptions,
  AgentRunOptions,
  AgentSession,
  AgentSessionConfig,
} from "../../agent-sdk-types.js";
import { wrapSessionProvider } from "../../provider-session-mapping.js";
import {
  createRemoteInferenceServer,
  RemoteContextError,
  RemoteModelError,
  type RemoteContextAuthority,
  type RemoteContextIdentity,
  type RemoteModelBinding,
} from "../../../../features/models/remote-models/index.js";
import type { RemoteModelInput, RemoteModelOutput } from "@getpaseo/protocol/remote-models";

export interface RemoteOpenCodeOptions {
  provider: string;
  models: { id: string; label: string; provider: string; isDefault?: boolean }[];
  authority: RemoteContextAuthority;
  bind(model: string): RemoteModelBinding<RemoteModelInput, RemoteModelOutput>;
  /** Each call must return a private OpenCode runtime, never the shared singleton. */
  createClient(env: Record<string, string>): AgentClient;
  isSourceAvailable(): boolean;
  isModelAvailable?(modelId: string): boolean;
}

const NATIVE_TOOLS_GUIDANCE =
  "Tools run on this execution computer. Use the exact tool names and argument names in the provided schemas; never invent a tool or a tool result. Read files before editing. OpenCode read/edit use filePath; edit uses oldString and newString; bash uses command and workdir. Keep work in the selected project and verify edits with the available tools. These instructions grant no permission; follow the native mode and approval decisions.";

const AMBLE_TOOLS_GUIDANCE =
  "Amble host tools are available through amble_tools and amble_call. Discover permitted tools with amble_tools, then request a tool's exact schema by name before calling it with amble_call. Use create_agents or create_agent for Amble-managed workers, and list_profiles/list_models/get_orchestration for model selection. These tools run on the execution computer under this agent's existing authority.";

/** Native execution stays on this host; only bounded model data crosses the paired route. */
export class RemoteOpenCodeAgentClient implements AgentClient {
  readonly provider: string;
  readonly capabilities: AgentClient["capabilities"];
  private readonly metadata: AgentClient;
  private readonly sessions = new Set<AgentSession>();
  private closed = false;

  constructor(private readonly options: RemoteOpenCodeOptions) {
    this.provider = options.provider;
    this.metadata = options.createClient({});
    this.capabilities = this.metadata.capabilities;
  }

  resolveCreateConfig: NonNullable<AgentClient["resolveCreateConfig"]> = (input) =>
    this.metadata.resolveCreateConfig?.(input) ?? {
      modeId: input.requestedMode,
      providerOptions: input.providerOptions,
    };
  isCreateConfigUnattended: NonNullable<AgentClient["isCreateConfigUnattended"]> = (input) =>
    this.metadata.isCreateConfigUnattended?.(input) ?? false;
  listControls: NonNullable<AgentClient["listControls"]> = (config) =>
    this.metadata.listControls?.({ ...config, provider: "opencode" }) ??
    Promise.resolve({ controls: [], options: {} });

  async fetchCatalog() {
    // Catalogue refresh must not start model inference or another provider's runtime.
    return {
      models: this.options.models.filter(
        (model) => this.options.isModelAvailable?.(model.id) !== false,
      ),
      modes: [],
      defaultModeId: null,
    };
  }
  async isAvailable() {
    return !this.closed && this.options.isSourceAvailable() && (await this.metadata.isAvailable());
  }
  createSession(
    config: AgentSessionConfig,
    launch?: AgentLaunchContext,
    create?: AgentCreateSessionOptions,
  ) {
    return this.open(config, launch, create);
  }
  resumeSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    launch?: AgentLaunchContext,
    resume?: AgentResumeSessionOptions,
  ) {
    const metadata = handle.metadata as Partial<AgentSessionConfig> | undefined;
    if (
      handle.provider !== this.provider ||
      handle.metadata?.ambleRemoteOpenCode !== 1 ||
      !metadata?.cwd
    )
      return Promise.reject(new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE"));
    return this.open(
      { ...metadata, ...overrides, provider: this.provider, cwd: overrides?.cwd ?? metadata.cwd },
      launch,
      undefined,
      { handle, purpose: resume?.purpose ?? "interactive" },
    );
  }

  private async prepare(
    config: AgentSessionConfig,
    launch: AgentLaunchContext | undefined,
    resume?: { handle: AgentPersistenceHandle; purpose: "interactive" | "history" },
  ) {
    if (this.closed || config.provider !== this.provider || !launch?.agentId || !launch.workspaceId)
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    const identity: RemoteContextIdentity = {
      agentId: launch.agentId,
      workspaceId: launch.workspaceId,
      cwd: config.cwd,
      provider: this.provider,
      owner: launch.owner ?? null,
    };
    const history = resume?.purpose === "history";
    const model = config.model ?? this.options.models[0]?.id;
    if (!model || (!history && !this.options.models.some((entry) => entry.id === model)))
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    const authorize = async () => {
      if (!this.options.authority.authorizeNativeOwner)
        throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
      await this.options.authority.authorizeNativeOwner(identity);
      await this.options.authority.authorize(identity, Boolean(resume), resume?.purpose);
      await this.options.authority.authorizeNativeOwner(identity);
    };
    await authorize();
    return { model, history, authorize, launch };
  }

  private async open(
    config: AgentSessionConfig,
    launch: AgentLaunchContext | undefined,
    create?: AgentCreateSessionOptions,
    resume?: { handle: AgentPersistenceHandle; purpose: "interactive" | "history" },
  ) {
    const {
      model,
      history,
      authorize,
      launch: admittedLaunch,
    } = await this.prepare(config, launch, resume);
    const lifetime = new AbortController();
    const route = history ? undefined : this.options.bind(model);
    let client: AgentClient | undefined;
    let inner: AgentSession | undefined;
    let endpoint: Awaited<ReturnType<typeof createRemoteInferenceServer>> | undefined;
    let closePromise: Promise<void> | undefined;
    let wrapped: AgentSession | undefined;
    let interrupted = false;
    const close = () =>
      (closePromise ??= (async () => {
        lifetime.abort();
        route?.signal.removeEventListener("abort", onSourceClosed);
        endpoint?.close();
        if (wrapped) this.sessions.delete(wrapped);
        try {
          await inner?.close();
        } finally {
          await client?.shutdown?.();
        }
      })());
    const onSourceClosed = () => {
      void close().catch(() => undefined);
    };
    route?.signal.addEventListener("abort", onSourceClosed, { once: true });
    try {
      route?.assertActive();
      endpoint = await createRemoteInferenceServer({
        model: "borrowed",
        signal: lifetime.signal,
        authorize: async () => {
          if (interrupted) throw new RemoteModelError("REMOTE_MODEL_CANCELED");
          await authorize();
          route?.assertActive();
        },
        complete: (input, signal) => {
          if (!route || history) throw new Error("REMOTE_MODEL_OFFLINE");
          return route.complete(input, signal);
        },
      });
      lifetime.signal.throwIfAborted();
      route?.assertActive();
      const env = {
        LYRE_REMOTE_INFERENCE_KEY: endpoint.apiKey,
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          enabled_providers: ["amble-remote"],
          model: "amble-remote/borrowed",
          small_model: "amble-remote/borrowed",
          provider: {
            "amble-remote": {
              npm: "@ai-sdk/openai-compatible",
              name: "Borrowed model",
              options: {
                baseURL: endpoint.baseUrl,
                apiKey: "{env:LYRE_REMOTE_INFERENCE_KEY}",
                timeout: 180000,
              },
              models: {
                borrowed: {
                  name: "Borrowed model",
                  tool_call: true,
                  modalities: { input: ["text"], output: ["text"] },
                },
              },
            },
          },
        }),
      };
      client = this.options.createClient(env);
      const nativeConfig = {
        ...config,
        provider: "opencode",
        model: "amble-remote/borrowed",
        systemPrompt: config.systemPrompt?.startsWith(NATIVE_TOOLS_GUIDANCE)
          ? [
              config.systemPrompt,
              admittedLaunch.paseoTools && !config.systemPrompt.includes(AMBLE_TOOLS_GUIDANCE)
                ? AMBLE_TOOLS_GUIDANCE
                : undefined,
            ]
              .filter(Boolean)
              .join("\n\n")
          : [
              NATIVE_TOOLS_GUIDANCE,
              ...(admittedLaunch.paseoTools ? [AMBLE_TOOLS_GUIDANCE] : []),
              `Execution project directory: ${config.cwd.replaceAll("\\", "/")}. Use absolute filePath values beneath this directory. For bash, pass this exact directory as workdir.`,
              config.systemPrompt,
            ]
              .filter(Boolean)
              .join("\n\n"),
      };
      // The host/plugin's environment cannot replace this session's endpoint or capability.
      const nativeLaunch = { ...admittedLaunch, env: { ...admittedLaunch.env, ...env } };
      inner = resume
        ? await client.resumeSession(
            { ...resume.handle, provider: "opencode" },
            nativeConfig,
            nativeLaunch,
            { purpose: resume.purpose },
          )
        : await client.createSession(nativeConfig, nativeLaunch, create);
      lifetime.signal.throwIfAborted();
      route?.assertActive();
      await authorize();
      const native = inner;
      const assertRun = async (run?: AgentRunOptions) => {
        if (history) throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
        lifetime.signal.throwIfAborted();
        await authorize();
        await run?.assertRemoteExecutionAuthority?.();
        route?.assertActive();
      };
      wrapped = wrapNativeSession(
        this.provider,
        native,
        model,
        assertRun,
        () => {
          interrupted = false;
        },
        async () => {
          interrupted = true;
          endpoint?.cancelPending();
          await native.interrupt();
        },
        close,
      );
      this.sessions.add(wrapped);
      if (this.closed) {
        await close();
        throw new Error("REMOTE_MODEL_OFFLINE");
      }
      return wrapped;
    } catch (error) {
      // A source can revoke during native startup, before `inner` becomes available.
      lifetime.abort();
      endpoint?.close();
      route?.signal.removeEventListener("abort", onSourceClosed);
      try {
        await inner?.close();
      } finally {
        await client?.shutdown?.();
      }
      throw error;
    }
  }

  async shutdown() {
    this.closed = true;
    await Promise.allSettled([...this.sessions].map((session) => session.close()));
    await this.metadata.shutdown?.();
  }
}

function wrapNativeSession(
  provider: string,
  native: AgentSession,
  model: string,
  assertRun: (run?: AgentRunOptions) => Promise<void>,
  allowInference: () => void,
  interrupt: () => Promise<void>,
  close: () => Promise<void>,
): AgentSession {
  const mapped = wrapSessionProvider(provider, native);
  const result: AgentSession = {
    ...mapped,
    run: async (prompt, run) => {
      await assertRun(run);
      allowInference();
      return native.run(prompt, run);
    },
    startTurn: async (prompt, run) => {
      await assertRun(run);
      allowInference();
      return native.startTurn(prompt, run);
    },
    respondToPermission: async (id, response) => {
      await assertRun();
      return native.respondToPermission(id, response);
    },
    setMode: async (id) => {
      await assertRun();
      return native.setMode(id);
    },
    applyOptions: native.applyOptions
      ? async (options) => {
          await assertRun();
          return native.applyOptions!(options);
        }
      : undefined,
    setThinkingOption: native.setThinkingOption
      ? async (id) => {
          await assertRun();
          return native.setThinkingOption!(id);
        }
      : undefined,
    revertConversation: native.revertConversation
      ? async (input) => {
          await assertRun();
          return native.revertConversation!(input);
        }
      : undefined,
    revertFiles: native.revertFiles
      ? async (input) => {
          await assertRun();
          return native.revertFiles!(input);
        }
      : undefined,
    revertBoth: native.revertBoth
      ? async (input) => {
          await assertRun();
          return native.revertBoth!(input);
        }
      : undefined,
    steerActiveTurn: native.steerActiveTurn
      ? async (prompt, steer) => {
          await assertRun();
          return native.steerActiveTurn!(prompt, steer);
        }
      : undefined,
    tryHandleOutOfBand: native.tryHandleOutOfBand
      ? (prompt) => {
          const handler = native.tryHandleOutOfBand!(prompt);
          return handler
            ? {
                run: async (context) => {
                  await assertRun();
                  return handler.run(context);
                },
              }
            : null;
        }
      : undefined,
    interrupt: async () => {
      await interrupt();
    },
    getRuntimeInfo: async () => ({ ...(await mapped.getRuntimeInfo()), model }),
    describePersistence: () => {
      const handle = mapped.describePersistence();
      return handle
        ? {
            ...handle,
            metadata: {
              ...handle.metadata,
              provider: provider,
              model,
              ambleRemoteOpenCode: 1,
            },
          }
        : null;
    },
    // A different model gets a new native session so one runtime cannot mix pinned routes.
    setModel: async (id) => {
      await assertRun();
      if (id !== model) throw new Error("REMOTE_MODEL_DENIED");
    },
    close,
  };
  return result;
}
