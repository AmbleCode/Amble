import type { LocalModelConnection, LocalModelEntry } from "@getpaseo/protocol/local-model-catalog";
import type { AgentMode, AgentModelDefinition } from "../../../server/agent/agent-sdk-types.js";
import type { ProviderRuntimeSettings } from "../../../server/agent/provider-launch-config.js";
import { inspectLocalModel } from "../../../integrations/local-models/index.js";
import { buildLocalModelProfile } from "./catalog.js";
import type { LaunchWrap } from "../../../utils/launch-wrap.js";

/** Coordinates OpenCode local-model runtime settings, reachability preflight, server acquisition, and catalog creation. */
export class OpenCodeLocalModelRuntime {
  constructor(
    private readonly localModel: { connection: LocalModelConnection; model: LocalModelEntry },
    private readonly inspect: typeof inspectLocalModel = inspectLocalModel,
  ) {}

  runtimeSettings(base?: ProviderRuntimeSettings): ProviderRuntimeSettings | undefined {
    const profile = buildLocalModelProfile(this.localModel.connection, this.localModel.model);
    if (base) {
      return {
        ...base,
        env: { ...base.env, ...profile.env },
      };
    }
    return profile.env ? { env: profile.env } : undefined;
  }

  async inspectReachability(inference: boolean): Promise<void> {
    const result = await this.inspect(
      this.localModel.connection,
      this.localModel.model.modelId,
      { inference },
    );
    if (result.status !== "ready" && result.status !== "available") {
      throw new Error(
        result.diagnostic?.message ??
          `Local model '${this.localModel.model.modelId}' is not reachable`,
      );
    }
  }

  acquireServer<T>(
    serverManager: {
      acquireCurrent: () => Promise<T>;
      acquireDedicated: (launch: {
        env: Record<string, string>;
        wrap?: LaunchWrap;
      }) => Promise<T>;
    },
    options: {
      hasBridge: boolean;
      requiresDedicated: boolean;
      launchEnv?: Record<string, string>;
      /** A wrapped session always gets its own server, started behind the wrap. */
      wrap?: LaunchWrap;
    },
  ): Promise<T> {
    const profile = buildLocalModelProfile(this.localModel.connection, this.localModel.model);
    const requiresDedicated = !options.hasBridge || options.requiresDedicated;
    if (!options.wrap && !requiresDedicated) return serverManager.acquireCurrent();
    return options.wrap || options.launchEnv
      ? serverManager.acquireDedicated({
          env: { ...profile.env, ...options.launchEnv },
          wrap: options.wrap,
        })
      : serverManager.acquireCurrent();
  }

  async fetchCatalog(options: {
    isAvailable: () => Promise<boolean>;
    modes: AgentMode[];
    defaultModeId: string;
  }): Promise<{ models: AgentModelDefinition[]; modes: AgentMode[]; defaultModeId: string }> {
    const available = await options.isAvailable();
    if (!available) throw new Error("OpenCode runtime is not installed");
    await this.inspectReachability(false);
    return {
      models: [
        {
          provider: "opencode",
          id: `local/${this.localModel.model.modelId}`,
          label: this.localModel.model.displayName,
          description: `${this.localModel.connection.name ?? "Local model"} - ${this.localModel.model.modelId}`,
          isDefault: true,
          metadata: {
            providerId: "local",
            providerName: this.localModel.connection.name ?? "Local",
            modelId: this.localModel.model.modelId,
            supportsAttachments: this.localModel.model.capabilities.vision,
            supportsReasoning: this.localModel.model.capabilities.reasoning,
            supportsToolCall: this.localModel.model.capabilities.tools,
            contextWindowMaxTokens:
              this.localModel.model.contextLength ?? this.localModel.connection.contextLength,
          },
        },
      ],
      modes: options.modes,
      defaultModeId: options.defaultModeId,
    };
  }
}
