// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import {
  SPACE_AVAILABILITY_MAX_ID_LENGTH,
  SPACE_AVAILABILITY_MAX_SPACES,
  type ScopedDefault,
  type SpaceAvailability,
  type SpaceOverride,
} from "./contracts.js";

function cleanSpaceId(spaceId: string): string {
  return spaceId.trim();
}

/**
 * Deduplicate, trim and bound a saved availability. Unknown fields never survive. An item with
 * no explicit Space list stays unavailable everywhere; callers that want a default use
 * `availabilityForNewItem`.
 */
export function normalizeSpaceAvailability(input: {
  allSpaces?: unknown;
  spaceIds?: unknown;
}): SpaceAvailability {
  const seen = new Set<string>();
  const spaceIds: string[] = [];
  if (Array.isArray(input.spaceIds)) {
    for (const candidate of input.spaceIds) {
      if (spaceIds.length >= SPACE_AVAILABILITY_MAX_SPACES) break;
      if (typeof candidate !== "string") continue;
      const trimmed = cleanSpaceId(candidate);
      if (!trimmed || trimmed.length > SPACE_AVAILABILITY_MAX_ID_LENGTH) continue;
      if (seen.has(trimmed)) continue;
      seen.add(trimmed);
      spaceIds.push(trimmed);
    }
  }
  return { allSpaces: input.allSpaces === true, spaceIds };
}

/** New items belong everywhere by default, matching Rakazo's account-first availability. */
export function availabilityForNewItem(): SpaceAvailability {
  return { allSpaces: true, spaceIds: [] };
}

export function isAvailableInSpace(availability: SpaceAvailability, spaceId: string): boolean {
  if (availability.allSpaces) return true;
  const id = cleanSpaceId(spaceId);
  return id.length > 0 && availability.spaceIds.includes(id);
}

export function filterAvailableInSpace<T extends { availability?: SpaceAvailability }>(
  items: readonly T[],
  spaceId: string,
): T[] {
  return items.filter(
    (item) => !item.availability || isAvailableInSpace(item.availability, spaceId),
  );
}

/**
 * A Space checklist change. At least one Space must remain selected; removing the last one is a
 * delete/disable action owned by the caller, not an availability edit.
 */
export function toggleSpaceAvailability(
  availability: SpaceAvailability,
  spaceId: string,
  included: boolean,
): SpaceAvailability {
  const id = cleanSpaceId(spaceId);
  if (!id || id.length > SPACE_AVAILABILITY_MAX_ID_LENGTH) return availability;
  const current = availability.spaceIds;
  if (included) {
    if (current.includes(id)) return availability;
    if (current.length >= SPACE_AVAILABILITY_MAX_SPACES) return availability;
    return normalizeSpaceAvailability({ allSpaces: false, spaceIds: [...current, id] });
  }
  if (!current.includes(id)) return availability;
  const next = current.filter((entry) => entry !== id);
  if (next.length === 0) return availability;
  return normalizeSpaceAvailability({ allSpaces: false, spaceIds: next });
}

export function chooseAllSpaces(
  availability: SpaceAvailability,
  allSpaces: boolean,
): SpaceAvailability {
  if (allSpaces) return { allSpaces: true, spaceIds: availability.spaceIds };
  return availability.spaceIds.length > 0
    ? { allSpaces: false, spaceIds: availability.spaceIds }
    : availability;
}

/** Whether narrowing this item hides it from a Space outside the owner's current one. */
export function reachesOtherSpaces(
  availability: SpaceAvailability,
  ownSpaceIds: readonly string[],
): boolean {
  if (availability.allSpaces) return true;
  const own = new Set(ownSpaceIds.map(cleanSpaceId));
  return availability.spaceIds.some((id) => !own.has(id));
}

/** The account default, unless this Space has its own deliberate exception. */
export function resolveSpaceDefault<T>(
  defaults: ScopedDefault<T>,
  spaceId: string,
): SpaceOverride<T> {
  if (Object.prototype.hasOwnProperty.call(defaults.overrides, spaceId)) {
    return { value: defaults.overrides[spaceId]!, inherited: false };
  }
  return { value: defaults.accountDefault, inherited: true };
}
