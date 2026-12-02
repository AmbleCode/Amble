export const SEND_BEHAVIOR_LAYOUT_HYSTERESIS = 12;

export type SendBehaviorPlacement = "legacy" | "menu" | "inline";

/** Both candidates are measured outside layout, so neither consumes its own budget. */
export function resolveSendBehaviorPlacement({
  placement,
  availableWidth,
  availableHeight,
  width,
  menuWidth,
  height,
  finePointer,
  contentChanged = false,
}: {
  placement: SendBehaviorPlacement;
  availableWidth: number;
  availableHeight: number;
  width: number;
  menuWidth: number;
  height: number;
  finePointer: boolean;
  /** Resize hysteresis must not trap a smaller presentation after Send/Stop changes. */
  contentChanged?: boolean;
}): SendBehaviorPlacement {
  if (!finePointer || width <= 0 || menuWidth <= 0 || height <= 0 || height > availableHeight)
    return "legacy";
  const hysteresis = contentChanged ? 0 : SEND_BEHAVIOR_LAYOUT_HYSTERESIS;
  if (availableWidth >= width + (placement === "inline" ? 0 : hysteresis)) return "inline";
  if (availableWidth >= menuWidth + (placement === "legacy" ? hysteresis : 0)) return "menu";
  return "legacy";
}
