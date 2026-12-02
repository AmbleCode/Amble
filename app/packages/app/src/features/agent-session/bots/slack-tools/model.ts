import type { SongSlackToolGrant } from "@getpaseo/protocol/song-slack-tools";
import { authorizedSpaceIdsOf, effectiveBotsPolicy, type Dot, type DotsData } from "../model";
export function describeBotsSlackGrant(
  name: string,
  spaces: Array<{ id: string; label: string }>,
  grant: SongSlackToolGrant | null,
) {
  if (!grant)
    return `${name}'s name and instructions will use text-only Claude in new private Slack threads. Existing threads stop and remain on their previous revision.`;
  const names = spaces
    .filter((space) => grant.spaceIds.includes(space.id))
    .map((space) => space.label)
    .join(", ");
  return `${name} · ${grant.model}\nSpaces: ${names}\nPages: ${grant.pageMode}. Research: ${grant.policy.research}. Memory: ${grant.policy.memory}. Learning proposals: ${grant.policy.learning}. Skill delivery: ${grant.policy.skillDelivery}. Connected apps: ${grant.connectedApps}.\nApplies to new private Slack threads only. Page review, learning approval and connected action approval stay in Amble. Existing threads stop and remain on their previous revision.`;
}

export function botsSlackSpaces(data: DotsData, dot: Dot, serverId: string) {
  const allowed = authorizedSpaceIdsOf(dot);
  return data.spaces.flatMap((space) =>
    allowed.includes(space.id) &&
    space.hostBinding?.serverId === serverId &&
    space.hostBinding.spaceId
      ? [{ id: space.hostBinding.spaceId, label: space.name }]
      : [],
  );
}
export function botsSlackGrant(
  data: DotsData,
  dot: Dot,
  serverId: string,
  draft: SongSlackToolGrant,
): SongSlackToolGrant {
  const spaces = botsSlackSpaces(data, dot, serverId);
  const ceiling = effectiveBotsPolicy(data, dot);
  if (
    !draft.spaceIds.length ||
    draft.spaceIds.some((id) => !spaces.some((space) => space.id === id)) ||
    (draft.defaultSpaceId !== null && !draft.spaceIds.includes(draft.defaultSpaceId)) ||
    (draft.policy.research && !ceiling.research) ||
    (draft.policy.memory && !ceiling.memory) ||
    (draft.policy.learning && !ceiling.learning) ||
    (draft.connectedApps && !ceiling.connectedApps)
  )
    throw new Error("SONG_SLACK_TOOLS_REVIEW_CHANGED");
  return structuredClone(draft);
}
