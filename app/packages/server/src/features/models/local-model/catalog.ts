import { createHash } from "node:crypto";
import { z } from "zod";
import {
  LocalModelConnectionSchema,
  LocalModelEntrySchema,
  type LocalModelCatalogInput,
  type LocalModelCatalogResult,
  type LocalModelConnection,
  type LocalModelEntry,
} from "@getpaseo/protocol/local-model-catalog";
import type { ProviderOverride } from "@getpaseo/protocol/provider-config";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import {
  connectLocalModels,
  discoverLocalModels,
  inspectLocalModel,
} from "../../../integrations/local-models/index.js";
import { LocalModelError } from "./errors.js";

const SavedLocalModelSchema = z.object({
  connection: LocalModelConnectionSchema,
  model: LocalModelEntrySchema,
});
export type SavedLocalModel = z.infer<typeof SavedLocalModelSchema>;

export function parseSavedLocalModel(
  params: Record<string, unknown> | undefined,
  env?: Record<string, string>,
): SavedLocalModel | null {
  const result = SavedLocalModelSchema.safeParse(params?.localModel);
  if (!result.success) return null;
  return {
    model: result.data.model,
    connection: {
      ...result.data.connection,
      ...(env?.LYRE_LOCAL_MODEL_API_KEY ? { apiKey: env.LYRE_LOCAL_MODEL_API_KEY } : {}),
    },
  };
}

const providerNames = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
  openai: "Compatible server",
};

export function localModelProviderId(model: Pick<LocalModelEntry, "baseUrl" | "modelId">): string {
  return `local-${createHash("sha256")
    .update(`${model.baseUrl}\n${model.modelId}`)
    .digest("hex")
    .slice(0, 24)}`;
}

/**
 * The computer a network model server runs on: the name the user gave it, else
 * its address host. A model from another computer is that computer's provider,
 * not an indistinct "Network" entry.
 */
function networkComputer(
  model: LocalModelEntry,
  connection: LocalModelConnection,
): string | undefined {
  const name = connection.name?.trim() || model.serverName?.trim();
  if (name) return name;
  try {
    return new URL(model.baseUrl).hostname || undefined;
  } catch {
    return undefined;
  }
}

export function buildLocalModelProfile(
  connection: LocalModelConnection,
  model: LocalModelEntry,
): ProviderOverride {
  // OpenCode expands file/env placeholders inside its JSON configuration. Model
  // catalog text is untrusted data, never authority to read host files/secrets.
  if (/\{(?:env|file):/i.test(`${model.modelId}\n${model.displayName}\n${model.baseUrl}`)) {
    throw new LocalModelError(
      "LOCAL_MODEL_INVALID_METADATA",
      "This server returned a model identifier that cannot be used safely.",
    );
  }
  const { apiKey, ...publicConnection } = connection;
  const label =
    model.location === "computer"
      ? `Local · ${providerNames[model.provider]}`
      : networkComputer(model, connection) || providerNames[model.provider];
  const context = connection.contextLength ?? model.contextLength;
  return {
    extends: "opencode",
    label,
    description: "Models you added from a model server",
    enabled: true,
    models: [
      {
        id: `local/${model.modelId}`,
        label: model.displayName,
        description: label,
        isDefault: true,
      },
    ],
    params: { localModel: { connection: publicConnection, model } },
    env: {
      LYRE_LOCAL_MODEL_API_KEY: apiKey ?? "",
      OPENCODE_CONFIG_CONTENT: JSON.stringify({
        // Restrict this profile to the chosen server. Existing cloud profiles and
        // the user's on-disk OpenCode configuration are never modified.
        enabled_providers: ["local"],
        model: `local/${model.modelId}`,
        small_model: `local/${model.modelId}`,
        provider: {
          local: {
            npm: "@ai-sdk/openai-compatible",
            name: label,
            options: {
              baseURL: model.baseUrl,
              ...(apiKey ? { apiKey: "{env:LYRE_LOCAL_MODEL_API_KEY}" } : {}),
              timeout: connection.timeoutMs ?? 120000,
            },
            models: {
              [model.modelId]: {
                name: model.displayName,
                ...(context
                  ? { limit: { context, output: Math.min(8192, Math.floor(context / 4)) } }
                  : {}),
                ...(model.capabilities.tools !== undefined
                  ? { tool_call: model.capabilities.tools }
                  : {}),
                ...(model.capabilities.reasoning !== undefined
                  ? { reasoning: model.capabilities.reasoning }
                  : {}),
                ...(model.capabilities.vision !== undefined
                  ? {
                      modalities: {
                        input: model.capabilities.vision ? ["text", "image"] : ["text"],
                        output: ["text"],
                      },
                    }
                  : {}),
              },
            },
          },
        },
      }),
    },
  };
}

export interface LocalModelCatalogDependencies {
  /** Synchronous config view: a saved model must be readable in the same tick it was written. */
  store: {
    get: DaemonConfigStore["get"];
    patch(input: Parameters<DaemonConfigStore["patchSync"]>[0]): unknown;
  };
  discover?: typeof discoverLocalModels;
  connect?: typeof connectLocalModels;
  inspect?: typeof inspectLocalModel;
  runtimeAvailable?: () => Promise<boolean>;
  /** Keep saved models readable when this host has no qualified agent executor. */
  agentUnavailableReason?: string;
  /** Host-owned recipient permission and cancellation at the HTTP boundary. */
  fetch?: typeof fetch;
}

/** Discovery never mutates configuration. Only an explicit add/remove does. */
export class LocalModelCatalog {
  constructor(private readonly dependencies: LocalModelCatalogDependencies) {}

  private saved(): SavedLocalModel[] {
    return Object.entries(this.dependencies.store.get().providers).flatMap(
      ([providerId, value]) => {
        const profile = value as ProviderOverride;
        const saved =
          profile.extends === "opencode" ? parseSavedLocalModel(profile.params, profile.env) : null;
        return saved
          ? [
              {
                ...saved,
                model: {
                  ...saved.model,
                  providerId,
                  inferenceModelId: `local/${saved.model.modelId}`,
                },
              },
            ]
          : [];
      },
    );
  }

  // eslint-disable-next-line complexity -- this is the single operation dispatcher for the catalog contract.
  async execute(input: LocalModelCatalogInput): Promise<LocalModelCatalogResult> {
    if (input.operation === "discover")
      return this.dependencies.fetch
        ? (this.dependencies.discover ?? discoverLocalModels)({ fetch: this.dependencies.fetch })
        : (this.dependencies.discover ?? discoverLocalModels)();
    if (input.operation === "connect") {
      if (!input.connection)
        throw new LocalModelError(
          "LOCAL_MODEL_ADDRESS_REQUIRED",
          "Enter a server address to continue.",
        );
      return this.connect(input.connection);
    }
    if (input.operation === "list")
      return this.dependencies.agentUnavailableReason ? this.unavailableSavedModels() : this.list();
    const saved = input.providerId
      ? this.saved().find((item) => item.model.providerId === input.providerId)
      : undefined;
    if (input.operation === "remove") {
      if (!saved)
        throw new LocalModelError("LOCAL_MODEL_NOT_SAVED", "This model has already been removed.");
      await this.dependencies.store.patch({ removeProviders: [saved.model.providerId!] });
      return this.dependencies.agentUnavailableReason
        ? this.unavailableSavedModels()
        : { models: this.saved().map((item) => item.model), servers: [] };
    }
    if (this.dependencies.agentUnavailableReason)
      throw new LocalModelError(
        "LOCAL_MODEL_RUNTIME_REQUIRED",
        this.dependencies.agentUnavailableReason,
      );
    const connection = input.connection ?? saved?.connection;
    const modelId = input.modelId ?? saved?.model.modelId;
    if (!connection || !modelId)
      throw new LocalModelError("LOCAL_MODEL_SELECTION_REQUIRED", "Choose a model to continue.");
    if (
      input.operation === "add" &&
      this.dependencies.runtimeAvailable &&
      !(await this.dependencies.runtimeAvailable())
    ) {
      throw new LocalModelError(
        "LOCAL_MODEL_RUNTIME_REQUIRED",
        "Set up OpenCode to use local models with an agent.",
      );
    }
    const model = await (this.dependencies.inspect ?? inspectLocalModel)(connection, modelId, {
      inference: input.operation === "test",
      ...(this.dependencies.fetch ? { fetch: this.dependencies.fetch } : {}),
    });
    if (model.status !== "ready" && model.status !== "available")
      return {
        models: [
          {
            ...model,
            providerId: saved?.model.providerId,
            inferenceModelId: saved?.model.inferenceModelId,
          },
        ],
        servers: [],
        diagnostic: model.diagnostic,
      };
    if (
      model.capabilities.text === false ||
      (model.capabilities.embeddings === true && model.capabilities.text !== true)
    ) {
      throw new LocalModelError(
        "LOCAL_MODEL_NOT_CHAT",
        "This model creates embeddings. Choose a text model to use it with an agent.",
      );
    }
    if (input.operation === "test")
      return {
        models: [
          {
            ...model,
            providerId: saved?.model.providerId,
            inferenceModelId: saved?.model.inferenceModelId,
            lastCheckedAt: new Date().toISOString(),
          },
        ],
        servers: [],
      };
    const providerId = localModelProviderId(model);
    const existing = this.dependencies.store.get().providers[providerId] as
      | ProviderOverride
      | undefined;
    if (existing && !parseSavedLocalModel(existing.params, existing.env)) {
      throw new LocalModelError(
        "LOCAL_MODEL_CONFIG_CONFLICT",
        "This model's configuration name is already in use.",
      );
    }
    if (!existing && this.saved().length >= 100)
      throw new LocalModelError(
        "LOCAL_MODEL_LIMIT",
        "Remove an unused model before adding another.",
      );
    const added: LocalModelEntry = {
      ...model,
      providerId,
      inferenceModelId: `local/${model.modelId}`,
      status: "ready",
      lastCheckedAt: new Date().toISOString(),
    };
    await this.dependencies.store.patch({
      providers: {
        [providerId]: buildLocalModelProfile(
          { ...connection, address: model.baseUrl, provider: model.provider },
          added,
        ),
      },
    });
    return { models: [added], servers: [] };
  }

  private unavailableSavedModels(): LocalModelCatalogResult {
    const diagnostic = {
      code: "LOCAL_MODEL_RUNTIME_REQUIRED",
      message: this.dependencies.agentUnavailableReason!,
    };
    return {
      models: this.saved().map(({ model }) =>
        Object.assign({}, model, { status: "error" as const, diagnostic }),
      ),
      servers: [],
      diagnostic,
    };
  }

  private connect(connection: LocalModelConnection) {
    const connect = this.dependencies.connect ?? connectLocalModels;
    return this.dependencies.fetch
      ? connect(connection, { fetch: this.dependencies.fetch })
      : connect(connection);
  }

  // eslint-disable-next-line complexity, no-map-spread -- refresh results intentionally copy saved metadata before applying observations.
  private async list(): Promise<LocalModelCatalogResult> {
    const saved = this.saved();
    // Cache within this refresh only; reconnects and later refreshes always use
    // the current service. Models on the same server share one inventory check.
    const probes = new Map<string, Promise<LocalModelCatalogResult>>();
    const models: LocalModelEntry[] = [];
    for (let offset = 0; offset < saved.length; offset += 4) {
      models.push(
        ...(await Promise.all(
          // eslint-disable-next-line complexity, no-map-spread -- one refresh item merges saved and observed metadata.
          saved.slice(offset, offset + 4).map(async ({ connection, model }) => {
            const key = JSON.stringify(connection);
            let probe = probes.get(key);
            if (!probe) {
              probe = this.connect(connection);
              probes.set(key, probe);
            }
            try {
              const result = await probe;
              const current = result.models.find((item) => item.modelId === model.modelId);
              if (current)
                return {
                  ...model,
                  ...current,
                  displayName: current.displayName || model.displayName,
                  capabilities: { ...model.capabilities, ...current.capabilities },
                  contextLength: current.contextLength ?? model.contextLength,
                  quantization: current.quantization ?? model.quantization,
                  sizeBytes: current.sizeBytes ?? model.sizeBytes,
                  status: "ready" as const,
                  lastCheckedAt: new Date().toISOString(),
                };
              const server = result.servers[0];
              if (
                server?.status === "discovery-unavailable" ||
                server?.diagnostic?.code === "LOCAL_MODEL_DISCOVERY_UNAVAILABLE"
              ) {
                try {
                  const inspected = await (this.dependencies.inspect ?? inspectLocalModel)(
                    connection,
                    model.modelId,
                    {
                      inference: true,
                      ...(this.dependencies.fetch ? { fetch: this.dependencies.fetch } : {}),
                    },
                  );
                  return {
                    ...model,
                    ...inspected,
                    providerId: model.providerId,
                    inferenceModelId: model.inferenceModelId,
                  };
                } catch {
                  /* fall through to the unavailable state below */
                }
              }
              const missing = server?.status === "connected";
              return {
                ...model,
                status: missing ? ("missing" as const) : ("offline" as const),
                diagnostic: server?.diagnostic ??
                  result.diagnostic ?? {
                    code: missing ? "LOCAL_MODEL_MISSING" : "LOCAL_MODEL_OFFLINE",
                    message: missing
                      ? "This model is no longer available on the server."
                      : "The model server isn't running or couldn't be reached.",
                  },
              };
            } catch {
              return {
                ...model,
                status: "offline" as const,
                diagnostic: {
                  code: "LOCAL_MODEL_OFFLINE",
                  message: "The model server isn't running or couldn't be reached.",
                },
              };
            }
          }),
        )),
      );
    }
    return { models, servers: [] };
  }
}
