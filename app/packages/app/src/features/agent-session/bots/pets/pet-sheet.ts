// Sprite-sheet geometry and animation states for animated Bots.
// Portions Copyright (c) 2025 Nous Research. MIT License; see legal/third-party-notices.txt.

export const FRAME_W = 192;
export const FRAME_H = 208;
export const FRAMES_PER_STATE = 6;
export const LOOP_MS = 1100;

export type PetState = "idle" | "wave" | "run" | "failed" | "review" | "jump" | "waiting";

/** Current petdex row order (1536x1872 sheets, 8 columns x 9 rows). */
export const CODEX_STATE_ROWS = [
  "idle",
  "running-right",
  "running-left",
  "waving",
  "jumping",
  "failed",
  "waiting",
  "running",
  "review",
] as const;

/** Older petdex row order (1728x1664 sheets, 9 columns x 8 rows). */
export const LEGACY_STATE_ROWS = [
  "idle",
  "wave",
  "run",
  "failed",
  "review",
  "jump",
  "extra1",
  "extra2",
] as const;

const STATE_ALIASES: Record<PetState, readonly string[]> = {
  idle: ["idle"],
  wave: ["wave", "waving"],
  jump: ["jump", "jumping"],
  run: ["run", "running"],
  failed: ["failed"],
  review: ["review"],
  waiting: ["waiting"],
};

export interface SheetLayout {
  columns: number;
  rows: readonly string[];
}

/** The grid is read from the image itself, because petdex sheets come in two shapes. */
export function sheetLayout(width: number, height: number): SheetLayout {
  const columns = Math.max(1, Math.round(width / FRAME_W));
  const rowCount = Math.max(1, Math.round(height / FRAME_H));
  return { columns, rows: rowCount >= 9 ? CODEX_STATE_ROWS : LEGACY_STATE_ROWS };
}

/** The sheet row that draws a state; a sheet without that row shows idle. */
export function rowForState(state: PetState, layout: SheetLayout): number {
  for (const name of STATE_ALIASES[state]) {
    const index = layout.rows.indexOf(name);
    if (index >= 0) return index;
  }
  return 0;
}

export function frameCount(layout: SheetLayout): number {
  return Math.max(1, Math.min(FRAMES_PER_STATE, layout.columns));
}

/** What a Bot's agent is doing, as the animation it plays. */
export function petStateForBot(input: {
  status: string | undefined;
  pendingPermissions: number;
}): PetState {
  if (input.pendingPermissions > 0) return "waiting";
  if (input.status === "error") return "failed";
  if (input.status === "running" || input.status === "initializing") return "run";
  return "idle";
}

/**
 * The row and mirroring for walking sideways. Sheets with directional rows already face the way
 * they run; others only have the in-place running row, which faces left, so rightward travel is
 * mirrored.
 */
export function roamWalkRow(
  direction: -1 | 0 | 1,
  layout: SheetLayout,
): { row: number; mirror: boolean } {
  const running = rowForState("run", layout);
  if (direction === 0) return { row: running, mirror: false };
  const left = layout.rows.indexOf("running-left");
  const right = layout.rows.indexOf("running-right");
  if (direction > 0) {
    if (right >= 0) return { row: right, mirror: false };
    if (left >= 0) return { row: left, mirror: true };
    return { row: running, mirror: true };
  }
  if (left >= 0) return { row: left, mirror: false };
  if (right >= 0) return { row: right, mirror: true };
  return { row: running, mirror: false };
}
