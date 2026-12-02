import { z } from "zod";

export const LocalModelProviderSchema = z.enum(["ollama", "lmstudio", "llamacpp", "openai"]);
export const LocalModelCapabilitiesSchema = z.object({
  text: z.boolean().optional(),
  vision: z.boolean().optional(),
  tools: z.boolean().optional(),
  embeddings: z.boolean().optional(),
  reasoning: z.boolean().optional(),
  structuredOutput: z.boolean().optional(),
});
export const LocalModelDiagnosticSchema = z.object({
  code: z.string().max(80),
  message: z.string().max(500),
  details: z.string().max(500).optional(),
});
export const LocalModelConnectionSchema = z.object({
  address: z.string().min(1).max(2048),
  provider: LocalModelProviderSchema.optional(),
  name: z.string().max(100).optional(),
  apiKey: z.string().max(4096).optional(),
  timeoutMs: z.number().int().min(1000).max(120000).optional(),
  contextLength: z.number().int().min(1024).max(2097152).optional(),
});
export const LocalModelEntrySchema = z.object({
  key: z.string().max(4096),
  modelId: z.string().min(1).max(1000),
  displayName: z.string().max(200),
  provider: LocalModelProviderSchema,
  baseUrl: z.string().max(2048),
  serverName: z.string().max(100).optional(),
  location: z.enum(["computer", "network"]),
  sizeBytes: z.number().nonnegative().optional(),
  contextLength: z.number().int().positive().optional(),
  quantization: z.string().max(100).optional(),
  capabilities: LocalModelCapabilitiesSchema,
  status: z.enum(["available", "ready", "offline", "missing", "error"]),
  loaded: z.boolean().optional(),
  providerId: z.string().max(100).optional(),
  inferenceModelId: z.string().max(1100).optional(),
  validation: z.enum(["metadata", "inference"]).optional(),
  lastCheckedAt: z.string().optional(),
  diagnostic: LocalModelDiagnosticSchema.optional(),
});
export const LocalModelServerSchema = z.object({
  provider: LocalModelProviderSchema,
  baseUrl: z.string().max(2048),
  location: z.enum(["computer", "network"]),
  status: z.enum(["connected", "offline", "authentication-required", "discovery-unavailable"]),
  diagnostic: LocalModelDiagnosticSchema.optional(),
});

// A single feature request keeps discovery and saved-model operations under the
// same daemon.manage boundary. Required operation inputs are checked by its owner.
export const LocalModelCatalogRequestSchema = z.object({
  type: z.literal("localmodel.catalog.request"),
  requestId: z.string(),
  operation: z.enum(["list", "discover", "connect", "add", "remove", "test"]),
  connection: LocalModelConnectionSchema.optional(),
  modelId: z.string().min(1).max(1000).optional(),
  providerId: z.string().max(100).optional(),
});
export const LocalModelCatalogResponseSchema = z.object({
  type: z.literal("localmodel.catalog.response"),
  payload: z.object({
    requestId: z.string(),
    models: z.array(LocalModelEntrySchema).max(2000),
    servers: z.array(LocalModelServerSchema).max(100),
    diagnostic: LocalModelDiagnosticSchema.optional(),
  }),
});
export type LocalModelProvider = z.infer<typeof LocalModelProviderSchema>;
export type LocalModelCapabilities = z.infer<typeof LocalModelCapabilitiesSchema>;
export type LocalModelDiagnostic = z.infer<typeof LocalModelDiagnosticSchema>;
export type LocalModelConnection = z.infer<typeof LocalModelConnectionSchema>;
export type LocalModelEntry = z.infer<typeof LocalModelEntrySchema>;
export type LocalModelServer = z.infer<typeof LocalModelServerSchema>;
export type LocalModelCatalogInput = Omit<
  z.infer<typeof LocalModelCatalogRequestSchema>,
  "type" | "requestId"
>;
export type LocalModelCatalogResult = Omit<
  z.infer<typeof LocalModelCatalogResponseSchema>["payload"],
  "requestId"
>;
