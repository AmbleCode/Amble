// Holding one Bot over another to start a group. The tiles register where they are drawn; the one
// in hand asks which of the others the pointer is on.
// Based on kaishi00/hermes-conduit (MIT), Conduit/Views/V2/V2BotsHome.swift.
import { useCallback, useMemo, useRef, useState } from "react";
import type { View } from "react-native";
import { tileAt, type TileRect } from "./tile-model";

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
}

export function useTileMerge(merge: ((source: string, target: string) => void) | null) {
  const nodes = useRef(new Map<string, { botId: string; node: View }>());
  const rects = useRef(new Map<string, TileRect>());
  const held = useRef<string | null>(null);
  const over = useRef<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);

  const register = useCallback((key: string, botId: string, node: View | null) => {
    if (node) nodes.current.set(key, { botId, node });
    else nodes.current.delete(key);
  }, []);
  const cancel = useCallback(() => {
    held.current = null;
    over.current = null;
    setDragId(null);
    setTargetId(null);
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
  const move = useCallback((x: number, y: number) => {
    if (!held.current) return;
    const next = tileAt(rects.current.values(), { x, y }, held.current);
    if (next === over.current) return;
    over.current = next;
    setTargetId(next);
  }, []);
  const drop = useCallback(() => {
    const source = held.current;
    const target = over.current;
    cancel();
    if (source && target) merge?.(source, target);
  }, [cancel, merge]);

  const enabled = Boolean(merge);
  return useMemo<TileMerge | null>(
    () => (enabled ? { register, lift, move, drop, cancel, dragId, targetId } : null),
    [enabled, register, lift, move, drop, cancel, dragId, targetId],
  );
}
