import type { ReactNode } from "react";
import type { ComposerPillsPosition } from "@/hooks/use-settings";

/**
 * Orders the pill rail around the chat list. Both slots always exist, so changing the position
 * never remounts the list and its scroll position survives.
 */
export function arrangePillsAroundList(
  position: ComposerPillsPosition,
  pills: ReactNode,
  list: ReactNode,
): ReactNode {
  return (
    <>
      {position === "top" ? pills : null}
      {list}
      {position === "bottom" ? pills : null}
    </>
  );
}
