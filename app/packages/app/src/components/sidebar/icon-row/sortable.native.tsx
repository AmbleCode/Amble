import type { ReactNode } from "react";

export interface SortableIconsProps {
  keys: readonly string[];
  /** Called with the dragged icon and the icon it was dropped on. */
  onMove: (key: string, overKey: string) => void;
  renderIcon: (key: string) => ReactNode;
}

/** Touch screens reorder in the sheet a long press opens, so the icons are drawn as they are. */
export function SortableIcons({ keys, renderIcon }: SortableIconsProps) {
  return <>{keys.map(renderIcon)}</>;
}
