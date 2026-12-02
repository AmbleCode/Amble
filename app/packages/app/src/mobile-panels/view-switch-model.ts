export type ViewSwitchDirection = "left" | "right";

export function viewSwitchDirection({
  dx,
  dy,
  touches,
  completing = false,
}: {
  dx: number;
  dy: number;
  touches: number;
  completing?: boolean;
}): ViewSwitchDirection | null {
  "worklet";
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || touches > 1 || touches < 0) return null;
  if (Math.abs(dx) < (completing ? 60 : 16) || Math.abs(dx) <= Math.abs(dy) * 2) return null;
  return dx < 0 ? "left" : "right";
}
