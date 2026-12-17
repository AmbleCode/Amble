import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import type { AgentArtifactBucket, AgentArtifactItem } from "./projection";
import { splitArtifactName } from "./row-details";

export const ARTIFACT_SORTS = ["newest", "oldest", "name"] as const;
export type ArtifactSort = (typeof ARTIFACT_SORTS)[number];
export const ARTIFACT_SORT_LABELS: Record<ArtifactSort, string> = {
  newest: "Newest",
  oldest: "Oldest",
  name: "Name",
};

const STORAGE_KEY = "agent-artifacts-sort";

function sortItems(items: readonly AgentArtifactItem[], sort: ArtifactSort) {
  if (sort === "name") {
    return [...items].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }),
    );
  }
  // Ties and items with no time keep the order they arrived in, so newest is its reverse.
  const byAge = [...items].sort((a, b) => (a.capturedAt ?? 0) - (b.capturedAt ?? 0));
  return sort === "oldest" ? byAge : byAge.toReversed();
}

/** Filters by name and sorts within each section; sections with no match are left out. */
export function arrangeArtifacts(
  buckets: readonly AgentArtifactBucket[],
  query: string,
  sort: ArtifactSort,
): AgentArtifactBucket[] {
  const needle = query.trim().toLowerCase();
  return buckets.flatMap(({ kind, items }) => {
    const matches = items.filter((item) => item.label.toLowerCase().includes(needle));
    return matches.length > 0 ? [{ kind, items: sortItems(matches, sort) }] : [];
  });
}

/**
 * Shortens a long name in the middle so a tile's two lines still end in the extension.
 */
export function clampArtifactName(name: string, maxLength: number): string {
  if (name.length <= maxLength) return name;
  const { stem, extension } = splitArtifactName(name);
  return `${stem.slice(0, Math.max(1, maxLength - extension.length - 1))}…${extension}`;
}

/** The chosen order, remembered on this device. */
export function useArtifactSort(): [ArtifactSort, (sort: ArtifactSort) => void] {
  const [sort, setSort] = useState<ArtifactSort>("newest");
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        const saved = ARTIFACT_SORTS.find((value) => value === stored);
        if (active && saved) setSort(saved);
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const choose = useCallback((next: ArtifactSort) => {
    setSort(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);
  return [sort, choose];
}
