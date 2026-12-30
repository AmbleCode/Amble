import type { LayoutDocument } from "./render";

import type { ViewportState } from "@/features/file-previews/office-preview/surfaces/index";

export interface LayoutFrameProps {
  enabled: boolean;
  sourceId: string;
  positions: ViewportState;
  isCurrent(): boolean;
  document: LayoutDocument;
  /** Width available to the frame, used to fit fixed pages. */
  width: number;
  title: string;
  testID: string;
  /** Book name and chapter, drawn in the same bar as the zoom controls. */
  leading?: import("react").ReactNode;
}
