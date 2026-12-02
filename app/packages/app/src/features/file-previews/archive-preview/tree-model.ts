import { findInText } from "@/features/file-previews/reader-chrome";
import type { ArchiveMember } from "./archive-core";

export interface TreeRow {
  path: string;
  name: string;
  depth: number;
  directory: boolean;
  member?: ArchiveMember;
  /** Direct children shown under a folder row (after any filter). */
  childCount: number;
  /** Original-name ranges that match the filter, as `{start,length}` marks. */
  marks: { start: number; length: number }[];
}

interface Node {
  path: string;
  name: string;
  member?: ArchiveMember;
  directory: boolean;
  children: Map<string, Node>;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function insert(root: Node, member: ArchiveMember): void {
  const parts = member.path.split("/").filter(Boolean);
  let node = root;
  parts.forEach((name, index) => {
    const path = parts.slice(0, index + 1).join("/");
    const last = index === parts.length - 1;
    let child = node.children.get(name);
    if (!child) {
      child = { path, name, directory: !last || member.directory, children: new Map() };
      node.children.set(name, child);
    }
    if (last) {
      child.member = member;
      child.directory = member.directory;
    }
    node = child;
  });
}

function matches(member: ArchiveMember, filter: string): boolean {
  return !filter.trim() || findInText(member.path, filter, 1).length > 0;
}

function flatten(node: Node, depth: number, filter: string, out: TreeRow[]): void {
  const ordered = [...node.children.values()].sort(
    (a, b) => Number(b.directory) - Number(a.directory) || collator.compare(a.name, b.name),
  );
  for (const child of ordered) {
    const marks = filter.trim()
      ? findInText(child.name, filter, 8).map((r) => ({ start: r.start, length: r.end - r.start }))
      : [];
    out.push({
      path: child.path,
      name: child.name,
      depth,
      directory: child.directory,
      member: child.member,
      childCount: child.children.size,
      marks,
    });
    if (child.directory) flatten(child, depth + 1, filter, out);
  }
}

/**
 * The member tree: folders before files at every level, natural name order. A filter keeps
 * the members whose full path matches (case and diacritics folded) together with their
 * ancestor folders.
 */
export function buildTree(members: readonly ArchiveMember[], filter = ""): TreeRow[] {
  const root: Node = { path: "", name: "", directory: true, children: new Map() };
  for (const member of members) if (matches(member, filter)) insert(root, member);
  const rows: TreeRow[] = [];
  flatten(root, 0, filter, rows);
  return rows;
}

/** Rows under a collapsed folder are hidden, except while filtering (matches stay visible). */
export function visibleRows(
  rows: readonly TreeRow[],
  collapsed: ReadonlySet<string>,
  filtering: boolean,
): TreeRow[] {
  if (filtering || collapsed.size === 0) return [...rows];
  return rows.filter((row) => {
    for (const path of collapsed) if (row.path.startsWith(`${path}/`)) return false;
    return true;
  });
}

export type TreeKey = "ArrowDown" | "ArrowUp" | "ArrowRight" | "ArrowLeft" | "Home" | "End";

export type TreeKeyEffect =
  | { type: "focus"; path: string }
  | { type: "toggle"; path: string; expand: boolean };

/**
 * Keyboard model for the list. Down/Up/Home/End move; Right expands a collapsed folder or
 * enters an open one; Left collapses an open folder or goes to the parent. Enter and Space
 * are left to the focused row's own press.
 */
export function treeKeyEffect(
  rows: readonly TreeRow[],
  activePath: string | undefined,
  collapsed: ReadonlySet<string>,
  key: TreeKey,
): TreeKeyEffect | null {
  if (rows.length === 0) return null;
  const index = rows.findIndex((row) => row.path === activePath);
  const current = index >= 0 ? rows[index] : undefined;
  const at = (i: number): TreeKeyEffect => ({ type: "focus", path: rows[i].path });
  switch (key) {
    case "Home":
      return at(0);
    case "End":
      return at(rows.length - 1);
    case "ArrowDown":
      if (index < 0) return at(0);
      return index + 1 < rows.length ? at(index + 1) : null;
    case "ArrowUp":
      return index > 0 ? at(index - 1) : null;
    case "ArrowRight": {
      if (!current?.directory) return null;
      if (collapsed.has(current.path)) return { type: "toggle", path: current.path, expand: true };
      const child = rows[index + 1];
      return child && child.depth > current.depth ? at(index + 1) : null;
    }
    case "ArrowLeft": {
      return leftKeyEffect(rows, current, collapsed);
    }
  }
}

function leftKeyEffect(
  rows: readonly TreeRow[],
  current: TreeRow | undefined,
  collapsed: ReadonlySet<string>,
): TreeKeyEffect | null {
  if (!current) return null;
  if (current.directory && !collapsed.has(current.path))
    return { type: "toggle", path: current.path, expand: false };
  const parent = parentPath(current.path);
  return parent && rows.some((row) => row.path === parent) ? { type: "focus", path: parent } : null;
}

export function parentPath(path: string): string | null {
  const cut = path.lastIndexOf("/");
  return cut > 0 ? path.slice(0, cut) : null;
}

/** Files only, in tree order: what Previous and Next file step through. */
export function fileRows(rows: readonly TreeRow[]): TreeRow[] {
  return rows.filter((row) => !row.directory && row.member);
}

export function siblingFile(
  rows: readonly TreeRow[],
  path: string | undefined,
  direction: 1 | -1,
): TreeRow | null {
  const files = fileRows(rows);
  const index = files.findIndex((row) => row.path === path);
  if (index < 0) return null;
  return files[index + direction] ?? null;
}
