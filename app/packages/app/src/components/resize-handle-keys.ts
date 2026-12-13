/**
 * How far a key moves the divider, as a fraction of the container. Arrows along the resize axis
 * step it, Home and End go to either limit, and Enter splits the pair evenly. Any other key is
 * left alone (null).
 */
export function resizeKeyDelta({
  key,
  direction,
  current,
  pairSize,
}: {
  key: string;
  direction: "horizontal" | "vertical";
  current: number;
  pairSize: number;
}): number | null {
  const horizontal = direction === "horizontal";
  if (key === (horizontal ? "ArrowLeft" : "ArrowUp")) return -0.05;
  if (key === (horizontal ? "ArrowRight" : "ArrowDown")) return 0.05;
  if (key === "Home") return -pairSize;
  if (key === "End") return pairSize;
  if (key === "Enter") return pairSize / 2 - current;
  return null;
}
