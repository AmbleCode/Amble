import { z } from "zod";

/**
 * Host-side switches over what agents may do through their own tools. Every switch defaults to on
 * (protected). Only the Owner reads or changes them.
 */
export const AGENT_PROTECTION_KEYS = [
  "limitHelperFreedom",
  "manageOwnAgentsOnly",
  "approveOwnAgentsOnly",
  "protectOwnerSchedules",
  "protectInternalLabels",
] as const;

export type AgentProtectionKey = (typeof AGENT_PROTECTION_KEYS)[number];
export type AgentProtections = Record<AgentProtectionKey, boolean>;

export const DEFAULT_AGENT_PROTECTIONS: Readonly<AgentProtections> = Object.freeze({
  limitHelperFreedom: true,
  manageOwnAgentsOnly: true,
  approveOwnAgentsOnly: true,
  protectOwnerSchedules: true,
  protectInternalLabels: true,
});

/** Only a stored `false` turns a switch off; anything missing or unreadable stays protected. */
export function resolveAgentProtections(stored: unknown): AgentProtections {
  const record =
    stored !== null && typeof stored === "object" && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    AGENT_PROTECTION_KEYS.map((key) => [key, record[key] !== false]),
  ) as AgentProtections;
}

const requestId = z.string().min(1).max(256);

const AgentProtectionsSchema = z.object({
  limitHelperFreedom: z.boolean(),
  manageOwnAgentsOnly: z.boolean(),
  approveOwnAgentsOnly: z.boolean(),
  protectOwnerSchedules: z.boolean(),
  protectInternalLabels: z.boolean(),
});

export const AgentProtectionsGetRequestSchema = z
  .object({ type: z.literal("agent.protections.get.request"), requestId })
  .strict();

export const AgentProtectionsSetRequestSchema = z
  .object({
    type: z.literal("agent.protections.set.request"),
    requestId,
    /** Only the switches being changed. */
    changes: AgentProtectionsSchema.partial().strict(),
  })
  .strict();

export const AgentProtectionsGetResponseSchema = z.object({
  type: z.literal("agent.protections.get.response"),
  payload: z.object({ requestId, protections: AgentProtectionsSchema }),
});

export const AgentProtectionsSetResponseSchema = z.object({
  type: z.literal("agent.protections.set.response"),
  payload: z.object({ requestId, protections: AgentProtectionsSchema }),
});

export type AgentProtectionsGetRequest = z.infer<typeof AgentProtectionsGetRequestSchema>;
export type AgentProtectionsSetRequest = z.infer<typeof AgentProtectionsSetRequestSchema>;
export type AgentProtectionsGetResponse = z.infer<typeof AgentProtectionsGetResponseSchema>;
export type AgentProtectionsSetResponse = z.infer<typeof AgentProtectionsSetResponseSchema>;
