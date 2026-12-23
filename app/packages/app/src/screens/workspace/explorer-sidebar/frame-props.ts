// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ReactNode } from "react";

export interface ExplorerFrameProps {
  children: ReactNode;
  persistenceKey: string;
  isWorkspaceActive: boolean;
  /** The edge of the workspace the dock sits on. Overlays always use the right. */
  side?: "left" | "right";
  surfaceColor?: string;
}
