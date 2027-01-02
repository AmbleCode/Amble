// Holding one Bot over another to start a group, or beside another to move it there. The tiles register where they are drawn; the one
// in hand asks which of the others the pointer is on.
// Based on kaishi00/hermes-conduit (MIT), Conduit/Views/V2/V2BotsHome.swift.
import { useCallback, useMemo, useRef, useState } from "react";
import type { View } from "react-native";
import { dropPlace, tileAt, type DropPlace, type TileRect } from "./tile-model";

export type ReorderTiles = (source: string, target: string, place: "before" | "after") => void;

export interface TileMerge {
  /** Records where the tile drawn under `key` is; a Bot in two projects has two. */
  register(key: string, botId: string, node: View | null): void;
  lift(botId: string): void;
  move(x: number, y: number): void;
  drop(): void;
  cancel(): void;
  /** The Bot in hand. */
  dragId: string | null;
  /** The Bot it is held over. */
  targetId: string | null;
  /** The Bot it is held beside, and on which side. */
  insert: { id: string; place: "before" | "after" } | null;
}

export function useTileMerge(
  merge: ((source: string, target: string) => void) | null,
  reorder: ReorderTiles | null = null,
) {
  const nodes = useRef(new Map<string, { botId: string; node: View }>());
  const rects = useRef(new Map<string, TileRect>());
  const held = useRef<string | null>(null);
  const over = useRef<{ id: string; place: DropPlace } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [insert, setInsert] = useState<TileMerge["insert"]>(null);

  const register = useCallback((key: string, botId: string, node: View | null) => {
    if (node) nodes.current.set(key, { botId, node });
    else nodes.current.delete(key);
  }, []);
  const cancel = useCallback(() => {
    held.current = null;
    over.current = null;
    setDragId(null);
    setTargetId(null);
    setInsert(null);
  }, []);
  const lift = useCallback((botId: string) => {
    held.current = botId;
    over.current = null;
    rects.current.clear();
    setDragId(botId);
    for (const [key, entry] of nodes.current) {
      entry.node.measureInWindow((x, y, width, height) => {
        rects.current.set(key, { id: entry.botId, x, y, width, height });
      });
    }
  }, []);
  const movable = Boolean(reorder);
  const move = useCallback(
    (x: number, y: number) => {
      if (!held.current) return;
      const all = [...rects.current.values()];
      const id = tileAt(all, { x, y }, held.current);
      // A Bot drawn twice has two tiles; the side is read from the one under the pointer.
      const rect = all.find(
        (entry) => entry.id === id && tileAt([entry], { x, y }, held.current!) === id,
      );
      const place: DropPlace = movable && rect ? dropPlace(rect, x) : "on";
      const next = id ? { id, place } : null;
      if (next?.id === over.current?.id && next?.place === over.current?.place) return;
      over.current = next;
      setTargetId(next?.place === "on" ? next.id : null);
      setInsert(next && next.place !== "on" ? { id: next.id, place: next.place } : null);
    },
    [movable],
  );
  const drop = useCallback(() => {
    const source = held.current;
    const target = over.current;
    cancel();
    if (!source || !target) return;
    if (target.place === "on") merge?.(source, target.id);
    else reorder?.(source, target.id, target.place);
  }, [cancel, merge, reorder]);

  const enabled = Boolean(merge);
  return useMemo<TileMerge | null>(
    () => (enabled ? { register, lift, move, drop, cancel, dragId, targetId, insert } : null),
    [enabled, register, lift, move, drop, cancel, dragId, targetId, insert],
  );
}
