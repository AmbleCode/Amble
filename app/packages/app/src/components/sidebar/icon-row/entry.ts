import type { ReactElement } from "react";
import type { MenuPageDefinition } from "@/components/ui/menu";

/** One icon of the sidebar's bottom row, in both the ways it is drawn. */
export interface SidebarIconEntry {
  /** Its name in the saved order. */
  key: string;
  label: string;
  /** Set when the item cannot be one icon: its full rows, drawn in place of the icon. */
  row?: ReactElement;
  /** In the row. */
  button: ReactElement;
  /** Behind the caret. */
  menu: ReactElement;
  /** The submenu its menu row opens. */
  page?: MenuPageDefinition;
}
