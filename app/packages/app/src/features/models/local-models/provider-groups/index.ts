import { i18n } from "@/i18n/i18next";
/** Presentation groups. The host supplies only an opaque address key, never the address. */
export interface LocalProviderGroup<T> {
  id: string;
  entries: T[];
  /** A mixed group must not be presented as entirely ready. */
  status: string;
}

export function groupLocalModelProviders<
  T extends { provider: string; localEndpointKey?: string; status: string },
>(entries: readonly T[], computerId: (entry: T) => string): LocalProviderGroup<T>[] {
  const groups: LocalProviderGroup<T>[] = [];
  const byKey = new Map<string, LocalProviderGroup<T>>();
  for (const entry of entries) {
    const computer = computerId(entry);
    // COMPAT(localEndpointKey): older hosts have no address key. Keep their per-provider rows.
    const key =
      entry.provider.startsWith("local-") && entry.localEndpointKey
        ? JSON.stringify([computer, entry.localEndpointKey])
        : JSON.stringify([computer, entry.provider]);
    let group = byKey.get(key);
    if (!group) {
      group = { id: entry.provider, entries: [], status: entry.status };
      byKey.set(key, group);
      groups.push(group);
    }
    group.entries.push(entry);
    if (group.status !== entry.status) group.status = "mixed";
  }
  return groups;
}

export function reportedModelStatus(
  group: LocalProviderGroup<{
    status: string;
    models?: readonly unknown[] | null;
    error?: string | null;
  }>,
): string {
  const modelCount = group.entries.reduce(
    (count, member) => count + (member.models?.length ?? 0),
    0,
  );
  const countText = `${modelCount} ${modelCount === 1 ? "model" : "models"}`;
  if (group.status === "ready") return `Ready · ${countText} reported`;
  if (group.status === "mixed") {
    const statusCount = group.entries.reduce<Record<string, number>>((counts, member) => {
      counts[member.status] = (counts[member.status] ?? 0) + 1;
      return counts;
    }, {});
    return `${Object.entries(statusCount)
      .map(([status, count]) => `${count} ${status}`)
      .join(" · ")} · ${countText}`;
  }
  if (group.entries.length > 1)
    return `${group.status[0]!.toUpperCase()}${group.status.slice(1)} · ${countText}`;
  if (group.status === "error") return i18n.t("providerSelection.failed");
  if (group.status === "loading") return i18n.t("providerSelection.checkingModels");
  return i18n.t("providerSelection.notCheckedYet");
}
