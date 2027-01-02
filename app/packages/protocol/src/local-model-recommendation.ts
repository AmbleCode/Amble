import { z } from "zod";
import { LocalModelCapabilitiesSchema, LocalModelDiagnosticSchema } from "./local-model-catalog.js";

/**
 * Hardware-aware local-model fit. The host measures its own memory and CPU, applies the
 * PRD §11 conservative budget (lesser of 25% total RAM and 60% free RAM), and recommends
 * the highest-quality approved artifact whose estimated working set fits. When nothing
 * fits, the host reports the remote provider the user already configured.
 *
 * Estimates are provisional until the host runs its own representative coding and latency
 * benchmark (PRD §11); the result carries `provisional: true` until then.
 */
export const LocalModelAcceleratorSchema = z.enum(["apple-silicon", "unknown"]);

export const LocalModelHardwareSchema = z.object({
  platform: z.string().min(1).max(40),
  arch: z.string().min(1).max(40),
  cpuCount: z.number().int().min(1).max(1024),
  cpuModel: z.string().max(200).optional(),
  totalMemoryBytes: z.number().nonnegative(),
  freeMemoryBytes: z.number().nonnegative(),
  accelerator: LocalModelAcceleratorSchema,
  unifiedMemory: z.boolean(),
});

export const LocalModelMemoryBudgetSchema = z.object({
  totalMemoryBytes: z.number().nonnegative(),
  freeMemoryBytes: z.number().nonnegative(),
  budgetBytes: z.number().nonnegative(),
  limitedBy: z.enum(["total", "free"]),
  totalShare: z.number().min(0).max(1),
  freeShare: z.number().min(0).max(1),
});

export const ApprovedLocalModelSchema = z.object({
  id: z.string().min(1).max(100),
  family: z.string().min(1).max(80),
  tier: z.string().min(1).max(40),
  quantization: z.string().min(1).max(20),
  /** Higher is preferred; tier dominates quantization. */
  qualityRank: z.number().int().min(0),
  artifactBytes: z.number().nonnegative(),
  /** Artifact plus KV cache and runtime overhead; never the artifact size alone. */
  estimatedWorkingSetBytes: z.number().nonnegative(),
  contextLength: z.number().int().positive(),
  capabilities: LocalModelCapabilitiesSchema,
  referenceUrl: z.string().max(2048).optional(),
});

export const LocalModelFitSchema = z.object({
  model: ApprovedLocalModelSchema,
  headroomBytes: z.number(),
  reason: z.string().min(1).max(500),
  /** The saved local model this artifact appears to match, by name. Never exact equivalence. */
  installedModelId: z.string().min(1).max(1000).optional(),
});

export const RemoteProviderSuggestionSchema = z.object({
  providerId: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  kind: z.enum(["remote-model", "managed"]),
});

export const LocalModelGpuSchema = z.object({
  name: z.string().min(1).max(200),
  vendor: z.string().max(40).optional(),
  /** Dedicated graphics memory. Absent when the host cannot read it. */
  memoryBytes: z.number().nonnegative().optional(),
});

export const LocalModelGraphicsFitSchema = z.object({
  id: z.string().min(1).max(1100),
  label: z.string().min(1).max(1100),
  /** Estimate of the memory the model needs while running. */
  estimatedBytes: z.number().nonnegative(),
  fits: z.boolean(),
});

/** Graphics cards in the computer running the daemon, and an estimate of what fits on them. */
export const LocalModelGraphicsSchema = z.object({
  gpus: z.array(LocalModelGpuSchema).max(16),
  /** Memory of the largest card. Absent means unknown, never zero. */
  memoryBytes: z.number().positive().optional(),
  /** Empty while `memoryBytes` is unknown. */
  fits: z.array(LocalModelGraphicsFitSchema).max(100),
});

export const LocalModelRecommendationPayloadSchema = z.object({
  generatedAt: z.string(),
  expiresAt: z.string(),
  hardware: LocalModelHardwareSchema,
  budget: LocalModelMemoryBudgetSchema,
  /** Fitting artifacts, highest quality first. The first entry is the top pick. */
  recommendations: z.array(LocalModelFitSchema).max(50),
  fallback: z.enum(["local", "remote"]),
  remoteSuggestion: RemoteProviderSuggestionSchema.optional(),
  catalogVersion: z.string().min(1).max(40),
  provisional: z.boolean(),
  diagnostic: LocalModelDiagnosticSchema.optional(),
  /** Windows and Linux hosts only. Apple Silicon is covered by unified memory. */
  graphics: LocalModelGraphicsSchema.optional(),
});

export const LocalModelRecommendationRequestSchema = z.object({
  type: z.literal("localmodel.recommendation.request"),
  requestId: z.string(),
  /** Force a fresh hardware read instead of the host's short-lived cached result. */
  refresh: z.boolean().optional(),
});

export const LocalModelRecommendationResponseSchema = z.object({
  type: z.literal("localmodel.recommendation.response"),
  payload: LocalModelRecommendationPayloadSchema.extend({ requestId: z.string() }),
});

export type LocalModelAccelerator = z.infer<typeof LocalModelAcceleratorSchema>;
export type LocalModelHardware = z.infer<typeof LocalModelHardwareSchema>;
export type LocalModelGpu = z.infer<typeof LocalModelGpuSchema>;
export type LocalModelGraphics = z.infer<typeof LocalModelGraphicsSchema>;
export type LocalModelGraphicsFit = z.infer<typeof LocalModelGraphicsFitSchema>;
export type LocalModelMemoryBudget = z.infer<typeof LocalModelMemoryBudgetSchema>;
export type ApprovedLocalModel = z.infer<typeof ApprovedLocalModelSchema>;
export type LocalModelFit = z.infer<typeof LocalModelFitSchema>;
export type RemoteProviderSuggestion = z.infer<typeof RemoteProviderSuggestionSchema>;
export type LocalModelRecommendationPayload = z.infer<typeof LocalModelRecommendationPayloadSchema>;
export type LocalModelRecommendationRequest = z.infer<typeof LocalModelRecommendationRequestSchema>;
export type LocalModelRecommendationResponse = z.infer<
  typeof LocalModelRecommendationResponseSchema
>;
export type LocalModelRecommendationResult = LocalModelRecommendationPayload;
