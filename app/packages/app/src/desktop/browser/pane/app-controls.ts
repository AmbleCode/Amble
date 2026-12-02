import type { ReactNode } from "react";

/** Host-owned controls for a full-surface app, outside its document. */
export interface BrowserAppNavigation {
  reload?: () => void;
  back?: () => void;
  forward?: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
}

export type RenderBrowserAppControls = (navigation: BrowserAppNavigation) => ReactNode;
