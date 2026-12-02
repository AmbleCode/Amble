import type { PortableProfile, ProfileDocument } from "./document";

export type Choice = "local" | "incoming";
export interface Conflict {
  id: string;
  label: string;
  base: unknown;
  local: unknown;
  incoming: unknown;
}
export interface MergeReview {
  profiles: PortableProfile[];
  conflicts: Conflict[];
  unresolved: number;
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys.every((key) =>
    same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

function mergeProfileFields(
  base: PortableProfile,
  ours: PortableProfile,
  theirs: PortableProfile,
  resolve: (id: string, label: string, base: unknown, local: unknown, incoming: unknown) => unknown,
): PortableProfile {
  const profile: Record<string, unknown> = { id: ours.id };
  for (const field of new Set([
    ...Object.keys(base),
    ...Object.keys(ours),
    ...Object.keys(theirs),
  ])) {
    if (field === "id") continue;
    const value = resolve(
      `${ours.id}:${field}`,
      `${ours.name}: ${field}`,
      base[field as keyof PortableProfile],
      ours[field as keyof PortableProfile],
      theirs[field as keyof PortableProfile],
    );
    if (value !== undefined) profile[field] = value;
  }
  return profile as PortableProfile;
}

export function reviewMerge(
  document: ProfileDocument,
  local: PortableProfile[],
  choices: Record<string, Choice> = {},
): MergeReview {
  const baseMap = new Map(document.base.map((p) => [p.id, p]));
  const localMap = new Map(local.map((p) => [p.id, p]));
  const incomingMap = new Map(document.profiles.map((p) => [p.id, p]));
  const conflicts: Conflict[] = [];
  function resolve(
    id: string,
    label: string,
    base: unknown,
    ours: unknown,
    theirs: unknown,
  ): unknown {
    if (same(ours, theirs)) return ours;
    if (same(ours, base)) return theirs;
    if (same(theirs, base)) return ours;
    conflicts.push({ id, label, base, local: ours, incoming: theirs });
    return choices[id] === "incoming" ? theirs : ours;
  }
  const merged = new Map<string, PortableProfile>();
  for (const id of new Set([...localMap.keys(), ...incomingMap.keys(), ...baseMap.keys()])) {
    const base = baseMap.get(id),
      ours = localMap.get(id),
      theirs = incomingMap.get(id);
    if (base && theirs && !ours) {
      // Portable base is not proof this computer ever had the profile. Missing
      // locally could mean a deliberate deletion OR a first import on this host.
      const conflictId = `${id}:profile`;
      conflicts.push({
        id: conflictId,
        label: `${theirs.name}: missing locally or locally deleted`,
        base,
        local: undefined,
        incoming: theirs,
      });
      if (choices[conflictId] === "incoming") merged.set(id, theirs);
      continue;
    }
    if (!base || !ours || !theirs) {
      const result = resolve(
        `${id}:profile`,
        `${ours?.name ?? theirs?.name ?? base?.name}: profile or deletion`,
        base,
        ours,
        theirs,
      );
      if (result) merged.set(id, result as PortableProfile);
      continue;
    }
    merged.set(id, mergeProfileFields(base, ours, theirs, resolve));
  }
  // Compare order only for IDs surviving in all three: additions and deletions
  // do not masquerade as a reorder. Place new IDs using the chosen side's order.
  const common = new Set(
    [...baseMap.keys()].filter((id) => localMap.has(id) && incomingMap.has(id) && merged.has(id)),
  );
  const ids = (profiles: PortableProfile[]) =>
    profiles.filter((p) => common.has(p.id)).map((p) => p.id);
  const selectedOrder = resolve(
    "order",
    "Profile order",
    ids(document.base),
    ids(local),
    ids(document.profiles),
  );
  const useIncoming =
    same(selectedOrder, ids(document.profiles)) && !same(selectedOrder, ids(local));
  const preferred = useIncoming || choices.order === "incoming" ? document.profiles : local;
  const fallback = preferred === local ? document.profiles : local;
  const order = [...new Set([...preferred.map((p) => p.id), ...fallback.map((p) => p.id)])].filter(
    (id) => merged.has(id),
  );
  return {
    profiles: order.map((id) => merged.get(id)!),
    conflicts,
    unresolved: conflicts.filter((c) => !choices[c.id]).length,
  };
}
