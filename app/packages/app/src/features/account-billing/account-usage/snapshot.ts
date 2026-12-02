import type { AccountUsage, AccountUsageMeter } from "@getpaseo/protocol/account-usage";

function mergeMeter(
  meter: AccountUsageMeter,
  old: AccountUsageMeter | undefined,
  current: AccountUsage,
  previous: AccountUsage,
): AccountUsageMeter {
  if (
    meter.state !== "unavailable" ||
    !old ||
    old.state !== "available" ||
    meter.limit !== old.limit ||
    meter.period !== old.period ||
    meter.resetAt !== old.resetAt ||
    !old.resetAt ||
    Date.parse(old.resetAt) <= Date.parse(current.fetchedAt)
  )
    return meter;
  return { ...old, lastKnownAt: old.lastKnownAt ?? previous.fetchedAt };
}

/** Preserve a failed meter only within the same account, allowance and reset period. */
export function mergeUsageSnapshots(current: AccountUsage, previous?: AccountUsage): AccountUsage {
  if (!previous || previous.userId !== current.userId) return current;
  return {
    ...current,
    meters: current.meters.map((meter) => {
      const old = previous.meters.find((item) => item.id === meter.id);
      return mergeMeter(meter, old, current, previous);
    }),
  };
}
