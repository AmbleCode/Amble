import type { CloudComputer, CloudWorkspaceList } from "@getpaseo/protocol/cloud-workspaces";

const GIB = 1024 ** 3;

/**
 * Only these certainly hold a disk. A stopped computer that never ran may have none: a creation
 * that failed before its disk can be reset to "stopped". Any other state may be between creating
 * and removing one.
 */
function certainlyHoldsStorage({ status, lastActiveAt }: CloudComputer): boolean {
  return status === "running" || (status === "stopped" && lastActiveAt !== null);
}

/**
 * The deleted computers that certainly have no storage left.
 *
 * The control service keeps a deleted record's configured size after its disk is purged, so the
 * size alone cannot say. The account's retained bytes count only disks that exist: whatever the
 * computers certainly holding one do not account for is the most that deleted ones can still hold.
 * A deleted computer larger than that has no disk. Anything uncertain is left out, so a computer
 * that may still hold storage stays listed with its delete control.
 */
export function cloudComputersWithoutStorage({ computers, usage }: CloudWorkspaceList): string[] {
  const live = computers
    .filter(certainlyHoldsStorage)
    .reduce((bytes, item) => bytes + item.storageGiB * GIB, 0);
  const spare = usage.storageBytes - live;
  // The totals disagree with the list, so they prove nothing.
  if (spare < 0) return [];
  return computers
    .filter((item) => item.status === "deleted" && item.storageGiB * GIB > spare)
    .map((item) => item.id);
}
