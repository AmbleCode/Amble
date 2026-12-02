import { z } from "zod";
import {
  LocalModelDiagnosticSchema,
  LocalModelProviderSchema,
} from "./local-model-catalog.js";

/**
 * Bounded, opt-in discovery of user-run OpenAI-compatible model servers. A candidate is
 * only a proposal: it carries reachability evidence and enough identity for the existing
 * local-models connect path to re-probe. Discovery never grants access, saves a provider,
 * starts a server or changes configuration.
 */
export const ModelServerDiscoverySourceSchema = z.enum([
  "loopback",
  "lan",
  "local-hostname",
  "mdns",
]);

export const ModelServerDiscoveryCandidateSchema = z.object({
  /** Canonical root address without an OpenAI `/v1` suffix; the connect-path identity. */
  id: z.string().min(1).max(2048),
  address: z.string().min(1).max(2048),
  baseUrl: z.string().min(1).max(2048),
  host: z.string().min(1).max(300),
  port: z.number().int().min(1).max(65535),
  provider: LocalModelProviderSchema,
  location: z.enum(["computer", "network"]),
  source: ModelServerDiscoverySourceSchema,
  status: z.enum(["reachable", "authentication-required", "discovery-unavailable"]),
  modelCount: z.number().int().min(0).max(500),
  modelIds: z.array(z.string().min(1).max(1000)).max(20),
  diagnostic: LocalModelDiagnosticSchema.optional(),
});

export const ModelServerDiscoveryOptionsSchema = z.object({
  loopback: z.boolean().optional(),
  lan: z.boolean().optional(),
  mdns: z.boolean().optional(),
  localHostnames: z.array(z.string().min(1).max(300)).max(20).optional(),
  ports: z.array(z.number().int().min(1).max(65535)).max(20).optional(),
  maxHosts: z.number().int().min(1).max(1024).optional(),
  concurrency: z.number().int().min(1).max(64).optional(),
  probeTimeoutMs: z.number().int().min(200).max(10000).optional(),
  deadlineMs: z.number().int().min(1000).max(60000).optional(),
});

/** Ask the host to propose model-server endpoints on this machine or its private LAN. */
export const ModelServerDiscoveryRequestSchema = z.object({
  type: z.literal("modelserver.discovery.request"),
  requestId: z.string(),
  options: ModelServerDiscoveryOptionsSchema.optional(),
});

export const ModelServerDiscoveryResponseSchema = z.object({
  type: z.literal("modelserver.discovery.response"),
  payload: z.object({
    requestId: z.string(),
    candidates: z.array(ModelServerDiscoveryCandidateSchema).max(200),
    diagnostics: z.array(LocalModelDiagnosticSchema).max(20),
    truncated: z.boolean(),
    deadlineReached: z.boolean(),
    scannedHosts: z.number().int().min(0),
  }),
});

export type ModelServerDiscoverySource = z.infer<typeof ModelServerDiscoverySourceSchema>;
export type ModelServerDiscoveryCandidate = z.infer<typeof ModelServerDiscoveryCandidateSchema>;
export type ModelServerDiscoveryOptions = z.infer<typeof ModelServerDiscoveryOptionsSchema>;
export type ModelServerDiscoveryRequest = z.infer<typeof ModelServerDiscoveryRequestSchema>;
export type ModelServerDiscoveryResponse = z.infer<typeof ModelServerDiscoveryResponseSchema>;
export type ModelServerDiscoveryResult = Omit<
  z.infer<typeof ModelServerDiscoveryResponseSchema>["payload"],
  "requestId"
>;
