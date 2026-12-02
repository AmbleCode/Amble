import { mergeWithRemainder } from "@/utils/sidebar-reorder";

/** Render the quick launcher in the existing sidebar's saved project order. */
export function orderLauncherProjects<T extends { projectViewKey: string }>(
  projects: readonly T[],
  savedOrder: readonly string[],
): T[] {
  const rank = new Map(savedOrder.map((key, index) => [key, index]));
  return [...projects].sort(
    (left, right) =>
      (rank.get(left.projectViewKey) ?? Number.MAX_SAFE_INTEGER) -
      (rank.get(right.projectViewKey) ?? Number.MAX_SAFE_INTEGER),
  );
}

/** Move one visible project to a visible insertion point without losing hidden host keys. */
export function moveLauncherProjectBefore(input: {
  savedOrder: readonly string[];
  visibleKeys: readonly string[];
  sourceKey: string;
  beforeKey: string | null;
}): string[] {
  const visible = [...new Set(input.visibleKeys)];
  if (!visible.includes(input.sourceKey)) return [...input.savedOrder];
  const next = visible.filter((key) => key !== input.sourceKey);
  const beforeIndex = input.beforeKey ? next.indexOf(input.beforeKey) : -1;
  next.splice(beforeIndex < 0 ? next.length : beforeIndex, 0, input.sourceKey);
  return mergeWithRemainder({
    currentOrder: [...input.savedOrder],
    reorderedVisibleKeys: next,
  });
}

/** Keep a newly formed group at the project or group tile it was dropped onto. */
export function moveLauncherProjectAfter(input: {
  savedOrder: readonly string[];
  visibleKeys: readonly string[];
  sourceKey: string;
  afterKey: string;
}): string[] {
  const remaining = input.visibleKeys.filter((key) => key !== input.sourceKey);
  const afterIndex = remaining.indexOf(input.afterKey);
  if (afterIndex < 0) return [...input.savedOrder];
  return moveLauncherProjectBefore({
    savedOrder: input.savedOrder,
    visibleKeys: input.visibleKeys,
    sourceKey: input.sourceKey,
    beforeKey: remaining[afterIndex + 1] ?? null,
  });
}
