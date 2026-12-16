import type { Logger } from "pino";
import type { ZodType } from "zod";
import type { AgentClient, AgentModelDefinition } from "../../../server/agent/agent-sdk-types.js";
import type {
  ProviderOverride,
  ProviderProfileModel,
  ProviderRuntimeSettings,
} from "../../../server/agent/provider-launch-config.js";
import type { ManagedProcessRegistry } from "../../../server/managed-processes/managed-processes.js";
import {
  getAgentProviderDefinition,
  type AgentProviderDefinition,
} from "@getpaseo/protocol/provider-manifest";
import { RemoteModelRefSchema, type RemoteModelRef } from "@getpaseo/protocol/remote-models";
import type { ProviderOptions } from "@getpaseo/protocol/agent-types";
import {
  borrowedOpenCodeRuntime,
  OpenCodeServerManager,
} from "../../../server/agent/providers/opencode/index.js";
import { OpenCodeRuntimeClient } from "../../../server/agent/providers/opencode/runtime-client.js";
import type { OpenCodeBridge } from "../../../server/agent/providers/opencode/bridge.js";
import {
  RemoteAgentClient,
  RemoteOpenCodeAgentClient,
  createRemoteGatewayWorkspace,
} from "../../../server/agent/providers/remote/index.js";
import { remoteModelChoices } from "./settings.js";
import type { RemoteModelBroker } from "./broker.js";
import type { RemoteTerminalHost } from "./terminal-tools.js";
import type { RemoteContextAuthority } from "./context-authority.js";
import type { RemoteContextStore } from "./context-store.js";
import { getDefaultSandboxToolsHost } from "../../safety/sandbox-tools/index.js";
import type { RemoteModelInput, RemoteModelOutput } from "@getpaseo/protocol/remote-models";

/** The registry's provider contract shape, kept structural so this module stays independent. */
export interface RemoteProviderContract {
  optionsSchema: ZodType<ProviderOptions>;
  supportsExactMcpPreapproval: boolean;
}

/** The resolved-provider shape the registry consumes; only the fields a remote provider sets. */
export interface RemoteResolvedProvider {
  definition: AgentProviderDefinition;
  profileModels: ProviderProfileModel[];
  additionalModels: ProviderProfileModel[];
  profileModelsAreAdditive: boolean;
  enabled: boolean;
  derivedFromProviderId: string | null;
  remoteModel?: boolean;
  supportsHarnessExperiments?: boolean;
  providerOptions?: ProviderOptions;
  createBaseClient: (logger: Logger) => AgentClient;
  contract: RemoteProviderContract;
}

export interface RemoteProviderDependencies {
  createDerivedDefinition: (
    providerId: string,
    baseDefinition: AgentProviderDefinition,
    override: ProviderOverride,
  ) => AgentProviderDefinition;
  contracts: { opencode: RemoteProviderContract; unsupported: RemoteProviderContract };
  opencodeRuntimeSettings?: ProviderRuntimeSettings;
}

export interface RemoteProviderOptions {
  broker?: RemoteModelBroker<RemoteModelInput, RemoteModelOutput>;
  terminalHost?: RemoteTerminalHost;
  contextStore?: RemoteContextStore;
  contextAuthority?: RemoteContextAuthority;
  managedProcesses?: ManagedProcessRegistry;
  openCodeBridge?: OpenCodeBridge;
}

function resolveRemoteBindings(override: ProviderOverride): RemoteModelRef[] {
  let candidates: readonly RemoteModelRef[] = override.remoteModels ?? [];
  if (candidates.length === 0 && override.remoteModel) candidates = [override.remoteModel];
  const refs = candidates.map((candidate) => RemoteModelRefSchema.parse(candidate));
  if (refs.length === 0) throw new Error("REMOTE_MODEL_DENIED");
  for (const ref of refs) {
    if (ref.provider.startsWith("remote-")) throw new Error("REMOTE_MODEL_DENIED");
  }
  return refs;
}

/**
 * Builds the registry entry for a provider override that extends the `remote` sentinel: a model
 * reached on another computer through the remote-model broker. The managed (in-process) branch and
 * the borrowed OpenCode branch make different authority claims, so they stay separate here.
 */
export function resolveRemoteProvider(
  providerId: string,
  override: ProviderOverride,
  options: RemoteProviderOptions,
  dependencies: RemoteProviderDependencies,
): RemoteResolvedProvider {
  const { broker, terminalHost, contextStore, contextAuthority, managedProcesses, openCodeBridge } =
    options;
  const { createDerivedDefinition, contracts } = dependencies;
  const refs = resolveRemoteBindings(override);
  const choices = remoteModelChoices(refs);
  const models: AgentModelDefinition[] = choices.map((choice, index) => ({
    provider: providerId,
    id: choice.id,
    label: choice.label,
    ...(index === 0 ? { isDefault: true } : {}),
  }));
  const isModelAvailable = (modelId: string) => {
    const ref = choices.find((choice) => choice.id === modelId)?.ref;
    return !!ref && broker?.isAvailable(ref) === true;
  };
  if ((override.options ?? override.params)?.ambleRemoteExecutor === "opencode") {
    return {
      definition: createDerivedDefinition(
        providerId,
        {
          ...getAgentProviderDefinition("opencode"),
          id: providerId,
          label: override.label ?? "Remote model · OpenCode",
          defaultModeId: null,
        },
        override,
      ),
      profileModels: [],
      additionalModels: [],
      profileModelsAreAdditive: false,
      enabled: override.enabled !== false,
      derivedFromProviderId: null,
      remoteModel: true,
      contract: contracts.opencode,
      createBaseClient: (logger) => {
        if (!contextAuthority) throw new Error("REMOTE_CONTEXT_UNAVAILABLE");
        return new RemoteOpenCodeAgentClient({
          provider: providerId,
          models,
          authority: contextAuthority,
          isSourceAvailable: () => refs.some((ref) => broker?.isAvailable(ref) ?? false),
          isModelAvailable,
          bind: (model) => {
            const ref = choices.find((choice) => choice.id === model)?.ref;
            if (!ref || !broker) throw new Error("REMOTE_MODEL_OFFLINE");
            return broker.bind(ref);
          },
          createClient: (env) => {
            const runtimeSettings = borrowedOpenCodeRuntime(
              dependencies.opencodeRuntimeSettings,
              env,
            );
            return new OpenCodeRuntimeClient(logger, runtimeSettings, {
              managedProcesses,
              bridge: openCodeBridge,
              // Borrowed inference may cap the tools array; keep the full catalog behind
              // amble_tools/amble_call on both the v1 server and the v2 shared service.
              compactTools: true,
              serverManager: new OpenCodeServerManager({
                logger,
                runtimeSettings,
                managedProcesses,
                decorateServerEnv: openCodeBridge
                  ? (serverEnv) =>
                      openCodeBridge.decorateServerEnv(serverEnv, { compactTools: true })
                  : undefined,
              }),
            });
          },
        });
      },
    };
  }
  return {
    definition: createDerivedDefinition(
      providerId,
      {
        id: providerId,
        label: override.label ?? "Remote model",
        description: override.description ?? "Model on another computer",
        defaultModeId: "build",
        modes: [
          {
            id: "build",
            label: "Build",
            description: "Approve local workspace edits",
            icon: "hammer",
            colorTier: "moderate",
          },
          {
            id: "plan",
            label: "Plan",
            description: "Read local workspace files",
            icon: "clipboard-list",
            colorTier: "planning",
          },
          {
            id: "auto",
            label: "Auto accept",
            description: "Allow local workspace edits",
            icon: "zap",
            colorTier: "dangerous",
            isUnattended: true,
          },
        ],
      },
      override,
    ),
    profileModels: [],
    additionalModels: [],
    profileModelsAreAdditive: false,
    enabled: override.enabled !== false,
    derivedFromProviderId: null,
    remoteModel: true,
    contract: contracts.unsupported,
    supportsHarnessExperiments: true,
    createBaseClient: () =>
      new RemoteAgentClient({
        provider: providerId,
        label: override.label,
        models,
        terminalHost,
        contextStore,
        contextAuthority,
        sandboxTools: getDefaultSandboxToolsHost(),
        isAvailable: () => refs.some((ref) => broker?.isAvailable(ref) ?? false),
        isModelAvailable,
        createBinding: (config) => {
          if (!broker) throw new Error("REMOTE_MODEL_OFFLINE");
          const ref = config.model
            ? choices.find((candidate) => candidate.id === config.model)?.ref
            : choices[0]?.ref;
          if (!ref) throw new Error("REMOTE_MODEL_OFFLINE");
          const route = broker.bind(ref);
          const gateway = createRemoteGatewayWorkspace({
            root: config.cwd,
            authorizeWrite: async () => {
              route.assertActive();
              return true;
            },
          });
          return {
            ...gateway,
            signal: route.signal,
            assertActive: route.assertActive,
            complete: ({ messages, tools }, signal) => route.complete({ messages, tools }, signal),
          };
        },
      }),
  };
}
