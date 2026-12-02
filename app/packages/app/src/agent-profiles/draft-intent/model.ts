import { z } from "zod";
import { AgentProfileSchema, type AgentProfile } from "@getpaseo/protocol/messages";
import type { WorkspaceDraftTabSetup } from "@/workspace-tabs/model";

export const DRAFT_PROFILE_INTENT_MAX_BYTES = 65536;
export const DraftProfileIntentSchema = z.strictObject({
  version: z.literal(1),
  draftId: z.string().min(1).max(120),
  serverId: z.string().min(1).max(120),
  profileId: z.string().min(1).max(120).nullable(),
  provider: AgentProfileSchema.shape.provider,
  model: z.string().max(1000).nullable(),
  modeId: z.string().max(1000).nullable(),
  thinkingOptionId: z.string().max(1000).nullable(),
  featureValues: z.record(z.string(), z.json()),
});
export type DraftProfileIntent = z.infer<typeof DraftProfileIntentSchema>;

/** Direct model choices use the same immutable launch checkpoint, without a fabricated profile. */
export function makeDraftModelIntent(input: {
  draftId: string;
  serverId: string;
  provider: string;
  model: string;
}): DraftProfileIntent {
  if (!input.provider.trim() || input.provider.length > 1000)
    throw new Error("AGENT_PROFILE_DRAFT_INVALID");
  return DraftProfileIntentSchema.parse({
    version: 1,
    draftId: input.draftId,
    serverId: input.serverId,
    profileId: null,
    provider: input.provider,
    model: input.model || null,
    modeId: null,
    thinkingOptionId: null,
    featureValues: {},
  });
}

/** Explicit profile choice snapshots existing launch values without changing global preferences. */
export function makeDraftProfileIntent(input: {
  draftId: string;
  serverId: string;
  profile: AgentProfile;
}): DraftProfileIntent {
  const profile = AgentProfileSchema.parse(input.profile);
  const intent = DraftProfileIntentSchema.parse({
    version: 1,
    draftId: input.draftId,
    serverId: input.serverId,
    profileId: profile.id,
    provider: profile.provider,
    model: profile.model?.trim() || null,
    modeId: profile.modeId?.trim() || null,
    thinkingOptionId: profile.thinkingOptionId?.trim() || null,
    // The stored key keeps its old name so saved drafts still read; it holds the profile's options.
    featureValues: profile.options ?? profile.featureValues ?? {},
  });
  if (new TextEncoder().encode(JSON.stringify(intent)).length > DRAFT_PROFILE_INTENT_MAX_BYTES)
    throw new Error("AGENT_PROFILE_DRAFT_LIMIT");
  return intent;
}

export function draftProfileSetup(
  intent: DraftProfileIntent,
  draftId: string,
  serverId: string,
): WorkspaceDraftTabSetup {
  if (intent.draftId !== draftId || intent.serverId !== serverId)
    throw new Error("AGENT_PROFILE_DRAFT_SCOPE_MISMATCH");
  return {
    provider: intent.provider,
    cwd: "",
    modeId: intent.modeId,
    model: intent.model,
    thinkingOptionId: intent.thinkingOptionId,
    providerOptions: intent.featureValues,
  };
}
