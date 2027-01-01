/*
 * Graph lane drawing adapted from ZFhuang/paseo-git-tree (MIT), Copyright (c) 2025 Zifeng Huang.
 * Modified by Amble Contributors; see packages/server/src/features/workspaces/git-history/THIRD_PARTY_NOTICES.md.
 */
import { View } from "react-native";
import { graphColor, type GitTreeRow } from "@getpaseo/protocol/git-history/graph";

export const GRAPH_ROW_HEIGHT = 56;
const LANE_WIDTH = 14;
const DOT_RADIUS = 4;
const LINE_WIDTH = 2;
const PAD_LEFT = 12;
const PAD_RIGHT = 6;
/** Wider histories are clipped so the commit text keeps room on a phone. */
const MAX_LANES = 10;

const laneX = (lane: number) => PAD_LEFT + lane * LANE_WIDTH;

export function graphWidth(rows: readonly GitTreeRow[]): number {
  let last = 0;
  for (const row of rows) {
    last = Math.max(last, row.lane);
    for (const edge of row.edges) last = Math.max(last, edge.from, edge.to);
  }
  return laneX(Math.min(last + 1, MAX_LANES)) + PAD_RIGHT;
}

interface Segment {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

/** One line between two points. Diagonals are a bar rotated about its center. */
function GraphSegment({ x1, y1, x2, y2, color }: Omit<Segment, "key">) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return null;
  const vertical = Math.abs(dx) < 0.5;
  return (
    <View
      style={{
        position: "absolute",
        left: vertical ? x1 - LINE_WIDTH / 2 : (x1 + x2) / 2 - length / 2,
        top: vertical ? Math.min(y1, y2) : (y1 + y2) / 2 - LINE_WIDTH / 2,
        width: vertical ? LINE_WIDTH : length,
        height: vertical ? Math.abs(dy) : LINE_WIDTH,
        backgroundColor: color,
        transform: vertical ? undefined : [{ rotate: `${Math.atan2(dy, dx)}rad` }],
      }}
    />
  );
}

/** Lines of one commit row. y=0 is the row's top, y=GRAPH_ROW_HEIGHT the next row's top. */
function segments(row: GitTreeRow, previous: GitTreeRow | undefined): Segment[] {
  const center = GRAPH_ROW_HEIGHT / 2;
  const arrived = new Set<number>();
  for (const edge of previous?.edges ?? []) if (!edge.fromTop) arrived.add(edge.to);
  for (const edge of row.edges) if (edge.fromTop) arrived.add(edge.from);

  const result: Segment[] = [];
  const add = (key: string, from: number, y1: number, to: number, y2: number, color: string) =>
    result.push({ key, x1: laneX(from), y1, x2: laneX(to), y2, color });
  const incoming = graphColor(row.incomingColor ?? row.color);
  let passesOwnLane = false;
  for (const edge of row.edges) {
    const key = `${edge.from}-${edge.to}`;
    const color = graphColor(edge.color);
    if (edge.fromTop) {
      add(`${key}-in`, edge.from, 0, edge.to, center, color);
    } else if (edge.from !== edge.to) {
      add(`${key}-out`, edge.from, center, edge.to, GRAPH_ROW_HEIGHT, color);
    } else {
      const own = edge.from === row.lane;
      if (own) passesOwnLane = true;
      if (own && arrived.has(edge.from) && incoming !== graphColor(row.color)) {
        add(`${key}-above`, edge.from, 0, edge.to, center, incoming);
        add(`${key}-below`, edge.from, center, edge.to, GRAPH_ROW_HEIGHT, graphColor(row.color));
      } else {
        const top = !own || arrived.has(edge.from) ? 0 : center;
        add(`${key}-through`, edge.from, top, edge.to, GRAPH_ROW_HEIGHT, color);
      }
    }
  }
  // A merge or fork row has no vertical line of its own, but the parent's line still arrives.
  if (arrived.has(row.lane) && !passesOwnLane) add("stub", row.lane, 0, row.lane, center, incoming);
  return result;
}

export function GraphLanes({
  row,
  previous,
  width,
}: {
  row: GitTreeRow;
  previous: GitTreeRow | undefined;
  width: number;
}) {
  return (
    <View pointerEvents="none" style={{ width, height: GRAPH_ROW_HEIGHT, overflow: "hidden" }}>
      {segments(row, previous).map(({ key, ...segment }) => (
        <GraphSegment key={key} {...segment} />
      ))}
      <View
        style={{
          position: "absolute",
          left: laneX(row.lane) - DOT_RADIUS,
          top: GRAPH_ROW_HEIGHT / 2 - DOT_RADIUS,
          width: DOT_RADIUS * 2,
          height: DOT_RADIUS * 2,
          borderRadius: DOT_RADIUS,
          backgroundColor: graphColor(row.color),
        }}
      />
    </View>
  );
}
