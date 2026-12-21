import { z } from "zod";
import {
  SongCreationIntentSchema,
  type SongCreationIntent,
} from "@getpaseo/protocol/song-creation";
import { authorizedSpaceIdsOf, effectiveBotsPolicy, type Dot, type DotsData } from "../model";

const id = z.string().min(1).max(120);
export const BotsDraftPolicySchema = z.strictObject({
  version: z.literal(1),
  draftId: id,
  dotId: id,
  dotName: z.string().max(160),
  spaces: z
    .array(z.strictObject({ localId: id, serverId: id, spaceId: id, name: z.string().max(160) }))
    .max(64),
  defaultLocalSpaceId: id.nullable(),
  policy: SongCreationIntentSchema.shape.policy,
  managedConnections: z.boolean().optional(),
});
export type BotsDraftPolicy = z.infer<typeof BotsDraftPolicySchema>;

/** Device-only notes are never included. This snapshots only explicit existing computer links. */
export function makeBotsDraftPolicy(
  data: DotsData,
  dot: Dot,
  draftId: string,
): BotsDraftPolicy | null {
  const authorized = new Set(authorizedSpaceIdsOf(dot));
  const spaces = data.spaces
    .filter((space) => authorized.has(space.id) && space.hostBinding)
    .map((space) => ({
      localId: space.id,
      serverId: space.hostBinding!.serverId,
      spaceId: space.hostBinding!.spaceId ?? space.id,
      name: space.name,
    }));
  const policy = effectiveBotsPolicy(data, dot);
  if (!spaces.length) {
    if (policy.research || policy.memory || policy.learning || policy.connectedApps)
      throw new Error("SONG_CREATION_HOST_LINK_REQUIRED");
  }
  return BotsDraftPolicySchema.parse({
    version: 1,
    draftId,
    dotId: dot.id,
    dotName: dot.name,
    spaces,
    defaultLocalSpaceId: dot.spaceId,
    managedConnections: policy.connectedApps,
    policy: {
      research: policy.research,
      memory: policy.memory,
      learning: policy.learning,
      skillDelivery: false,
    },
  });
}

/** Host identity for pause/continuity, with no Space, tool or data authority. */
export function isIdentityOnlyBotsDraft(snapshot: BotsDraftPolicy): boolean {
  return (
    !snapshot.spaces.length &&
    !snapshot.managedConnections &&
    !Object.values(snapshot.policy).some(Boolean)
  );
}

/**
 * Every Space of the Bot is on another computer. That computer, switched on or off, cannot serve a
 * chat here, so the chat starts with nothing that needs a Space instead of being refused.
 */
export function botsSpacesElsewhere(snapshot: BotsDraftPolicy, serverId: string): boolean {
  return !!snapshot.spaces.length && !snapshot.spaces.some((space) => space.serverId === serverId);
}

/** Only an explicitly selected computer's already linked Spaces can enter its request. */
export function botsCreationForHost(
  snapshot: BotsDraftPolicy,
  serverId: string,
  mode: "read" | "write",
): SongCreationIntent {
  const spaces = snapshot.spaces.filter((space) => space.serverId === serverId);
  const elsewhere = botsSpacesElsewhere(snapshot, serverId);
  if (!spaces.length && !elsewhere && !isIdentityOnlyBotsDraft(snapshot))
    throw new Error("SONG_CREATION_HOST_LINK_REQUIRED");
  const ids = [...new Set(spaces.map((space) => space.spaceId))];
  const defaultSpace = spaces.find((space) => space.localId === snapshot.defaultLocalSpaceId);
  return SongCreationIntentSchema.parse({
    draftId: snapshot.draftId,
    dotId: snapshot.dotId,
    spaceIds: ids,
    defaultSpaceId: defaultSpace?.spaceId ?? null,
    pageMode: mode,
    // The host refuses any of these, reviewed connections included, without a Space.
    policy: elsewhere
      ? { research: false, memory: false, learning: false, skillDelivery: false }
      : snapshot.policy,
    managedConnections: !elsewhere && snapshot.managedConnections === true,
  });
}
