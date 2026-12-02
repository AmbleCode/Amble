import { useCallback } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

export function DesktopMouseOptions({
  swapMouseButtons,
  reverseScrolling,
  setSwapMouseButtons,
  setReverseScrolling,
}: {
  swapMouseButtons: boolean;
  reverseScrolling: boolean;
  setSwapMouseButtons(value: boolean): void;
  setReverseScrolling(value: boolean): void;
}) {
  const toggleSwap = useCallback(
    () => setSwapMouseButtons(!swapMouseButtons),
    [setSwapMouseButtons, swapMouseButtons],
  );
  const toggleScroll = useCallback(
    () => setReverseScrolling(!reverseScrolling),
    [setReverseScrolling, reverseScrolling],
  );
  return (
    <>
      <DropdownMenuItem selected={swapMouseButtons} onSelect={toggleSwap}>
        Swap left and right mouse buttons
      </DropdownMenuItem>
      <DropdownMenuItem selected={reverseScrolling} onSelect={toggleScroll}>
        Reverse mouse scrolling direction
      </DropdownMenuItem>
    </>
  );
}
