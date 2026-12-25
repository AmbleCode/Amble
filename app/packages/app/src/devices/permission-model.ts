// What a paired device may do, grouped the way people think about it. Each row is one capability
// with ordered levels (None, then more); the host still checks every request on its own.
import { DAEMON_PERMISSIONS, type DaemonPermission } from "@getpaseo/protocol/messages";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";

export type PermissionGroupId = "projects" | "screen" | "computer" | "people" | "publishing";

export interface PermissionLevel {
  id: string;
  /** What this level holds in total, not on top of the level below. */
  permissions: readonly DaemonPermission[];
  /** A grant that lets the device change or reach beyond what it is shown. */
  danger?: boolean;
}

export interface PermissionRow {
  id: string;
  group: PermissionGroupId;
  /** Ordered from the least to the most. The first level holds nothing. */
  levels: readonly PermissionLevel[];
  /** Rows that must be at least at a given level for this one to work on the computer. */
  needs?: readonly { row: string; level: string }[];
}

const none: PermissionLevel = { id: "none", permissions: [] };

const on = (permission: DaemonPermission, danger = false): PermissionRow["levels"] => [
  none,
  { id: "on", permissions: [permission], ...(danger ? { danger } : {}) },
];

export const PERMISSION_ROWS: readonly PermissionRow[] = [
  {
    id: "workspace",
    group: "projects",
    levels: [
      none,
      { id: "view", permissions: ["workspace.read"] },
      { id: "edit", permissions: ["workspace.read", "workspace.write"], danger: true },
      {
        id: "manage",
        permissions: ["workspace.read", "workspace.write", "workspace.manage"],
        danger: true,
      },
    ],
  },
  {
    id: "desktopScreen",
    group: "screen",
    levels: [
      none,
      { id: "view", permissions: ["desktop.use"] },
      { id: "control", permissions: ["desktop.use", "desktop.control"], danger: true },
    ],
    // The computer lets a device reach the screen only when it can also see projects and manage
    // the computer, so choosing a level here brings those along.
    needs: [
      { row: "workspace", level: "view" },
      { row: "settings", level: "change" },
    ],
  },
  {
    id: "settings",
    group: "computer",
    levels: [
      none,
      { id: "view", permissions: ["daemon.read"] },
      { id: "change", permissions: ["daemon.read", "daemon.manage"], danger: true },
    ],
  },
  { id: "tunnel", group: "computer", levels: on("tunnel.manage", true) },
  { id: "automation", group: "computer", levels: on("automation.manage") },
  { id: "hub", group: "computer", levels: on("hub.execute", true) },
  { id: "peer", group: "computer", levels: on("peer.manage") },
  {
    id: "devices",
    group: "people",
    levels: [
      none,
      { id: "manage", permissions: ["access.manage"], danger: true },
      { id: "permissions", permissions: ["access.manage", "permissions.manage"], danger: true },
    ],
  },
  { id: "publish", group: "publishing", levels: on("publish.manage", true) },
  {
    id: "deploy",
    group: "publishing",
    levels: [
      none,
      { id: "deploy", permissions: ["deploy.manage"], danger: true },
      { id: "admin", permissions: ["deploy.manage", "deploy.admin"], danger: true },
    ],
  },
];

export const PERMISSION_GROUPS: readonly PermissionGroupId[] = [
  "projects",
  "screen",
  "computer",
  "people",
  "publishing",
];

export function rowsIn(group: PermissionGroupId): readonly PermissionRow[] {
  return PERMISSION_ROWS.filter((row) => row.group === group);
}

/** The highest level whose whole set the device holds. A level never counts a partial set. */
export function levelOf(row: PermissionRow, held: readonly string[]): PermissionLevel {
  let reached = row.levels[0]!;
  for (const level of row.levels)
    if (level.permissions.every((permission) => held.includes(permission))) reached = level;
  return reached;
}

const rowById = (id: string) => PERMISSION_ROWS.find((row) => row.id === id)!;
const levelIndex = (row: PermissionRow, id: string) => row.levels.findIndex((l) => l.id === id);

/**
 * Sets one row to a level. Lowering a row also lowers what depends on it, and raising a row
 * raises what it needs, so the saved set never holds a grant the computer would not honour.
 */
export function withLevel(
  held: readonly string[],
  rowId: string,
  levelId: string,
): DaemonPermission[] {
  const next = new Set<string>(held);
  const apply = (id: string, target: string) => {
    const row = rowById(id);
    for (const level of row.levels) for (const p of level.permissions) next.delete(p);
    for (const p of row.levels[levelIndex(row, target)]!.permissions) next.add(p);
  };
  const row = rowById(rowId);
  apply(rowId, levelId);
  if (levelIndex(row, levelId) > 0) {
    for (const need of row.needs ?? []) {
      const needed = rowById(need.row);
      if (levelIndex(needed, levelOf(needed, [...next]).id) < levelIndex(needed, need.level))
        apply(need.row, need.level);
    }
  } else {
    // Taking a row away takes away the rows that needed it.
    for (const other of PERMISSION_ROWS) {
      const need = other.needs?.find((n) => n.row === rowId);
      if (need && levelOf(other, [...next]).id !== "none") apply(other.id, "none");
    }
  }
  // A row lowered below what another needs also ends that row.
  for (const other of PERMISSION_ROWS) {
    if (other.id === rowId || levelOf(other, [...next]).id === "none") continue;
    for (const need of other.needs ?? []) {
      const needed = rowById(need.row);
      if (levelIndex(needed, levelOf(needed, [...next]).id) < levelIndex(needed, need.level))
        apply(other.id, "none");
    }
  }
  // Names this app does not place in a row (a newer computer's) are kept as they were.
  const placed = new Set<string>(
    PERMISSION_ROWS.flatMap((r) => r.levels.flatMap((l) => l.permissions)),
  );
  return [
    ...FULL_ACCESS_PERMISSIONS.filter((p) => next.has(p)),
    ...[...next].filter((p) => !placed.has(p)),
  ] as DaemonPermission[];
}

/** Names the computer holds or offers that this app does not know, in the order given. */
export function unknownPermissions(held: readonly string[]): string[] {
  return [...new Set(held)].filter((p) => !(DAEMON_PERMISSIONS as readonly string[]).includes(p));
}

/** Rows that sit above None, with the level they sit at. */
export function activeLevels(held: readonly string[]) {
  return PERMISSION_ROWS.map((row) => ({ row, level: levelOf(row, held) })).filter(
    ({ level }) => level.id !== "none",
  );
}

/** Whether anything held lets the device change or reach beyond what it can see. */
export function hasDangerousGrant(held: readonly string[]): boolean {
  return activeLevels(held).some(({ level }) => level.danger === true);
}

/** Names of rows brought along by choosing a level, for telling the person before they save. */
export function requiredRows(rowId: string, levelId: string) {
  const row = rowById(rowId);
  return levelIndex(row, levelId) > 0 ? (row.needs ?? []) : [];
}
