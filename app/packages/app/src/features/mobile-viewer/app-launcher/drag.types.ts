import { createContext, useContext, type ReactNode } from "react";

export interface LauncherDragSurfaceProps {
  /** Fired when a draggable cell is released over a different cell. */
  onDrop(sourceId: string, targetId: string): void;
  disabled?: boolean;
  /** Holding over a target arms grouping; folder member reorder can leave this at zero. */
  hoverHoldMs?: number;
  /** Parent scrollers must stop while a cell is in the air. */
  onDragActiveChange?(active: boolean): void;
  children: ReactNode;
}

export interface LauncherDragCellProps {
  /** Unique within the surface. Build ids with projectCellId/groupCellId. */
  id: string;
  /** Group tiles are drop targets only. */
  draggable?: boolean;
  disabled?: boolean;
  /** Cell content shown while it is in the air. Defaults to children. */
  preview?: ReactNode;
  children: ReactNode;
}

export interface LauncherDragContextValue {
  /** Timestamp until which a tile press is a drag tail, not a tap. */
  suppressPressUntilRef: { current: number };
}

export const LauncherDragContext = createContext<LauncherDragContextValue | null>(null);

const NO_SUPPRESSION: LauncherDragContextValue = { suppressPressUntilRef: { current: 0 } };

/** Wrap a tile press so releasing a drag cannot also launch the project. */
export function useGuardedLauncherPress(): (action: () => void) => () => void {
  const context = useContext(LauncherDragContext) ?? NO_SUPPRESSION;
  return (action) => () => {
    if (Date.now() < context.suppressPressUntilRef.current) return;
    action();
  };
}

const PROJECT_CELL_PREFIX = "project:";
const GROUP_CELL_PREFIX = "group:";
const BEFORE_CELL_PREFIX = "before:";
export const UNGROUP_CELL_ID = "ungroup";

export function projectCellId(projectViewKey: string): string {
  return `${PROJECT_CELL_PREFIX}${projectViewKey}`;
}

export function groupCellId(groupId: string): string {
  return `${GROUP_CELL_PREFIX}${groupId}`;
}

export function beforeCellId(projectViewKey: string): string {
  return `${BEFORE_CELL_PREFIX}${projectViewKey}`;
}

export type LauncherCellRef =
  | { kind: "project"; projectViewKey: string }
  | { kind: "group"; groupId: string }
  | { kind: "before"; projectViewKey: string };

export function parseLauncherCellId(id: string): LauncherCellRef | null {
  if (id.startsWith(PROJECT_CELL_PREFIX)) {
    return { kind: "project", projectViewKey: id.slice(PROJECT_CELL_PREFIX.length) };
  }
  if (id.startsWith(GROUP_CELL_PREFIX)) {
    return { kind: "group", groupId: id.slice(GROUP_CELL_PREFIX.length) };
  }
  if (id.startsWith(BEFORE_CELL_PREFIX)) {
    return { kind: "before", projectViewKey: id.slice(BEFORE_CELL_PREFIX.length) };
  }
  return null;
}
