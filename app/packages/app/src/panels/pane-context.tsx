// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { createContext, useContext, type ReactNode } from "react";
import invariant from "tiny-invariant";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import type {
  OpenInSidePaneSource,
  WorkspaceTargetOpenOptions,
} from "@/workspace-tabs/open-beside";
import type { PaneHost } from "@/panels/panel-manifest";
import type { WorkspaceRef } from "@/workspace/ref";

export interface PaneContextValue {
  workspace: WorkspaceRef;
  host: PaneHost;
  tabId: string;
  target: WorkspaceTabTarget;
  state?: JsonValue;
  panelRevision?: number;
  /** Optional: lets a pane open a supporting view (Bots conversation panel). */
  revealWorkspaceSupportingView?: (open: () => void) => void;
  openTab: (target: WorkspaceTabTarget) => void;
  openPreferredTarget: (
    target: WorkspaceTabTarget,
    source: OpenInSidePaneSource,
    options?: WorkspaceTargetOpenOptions,
  ) => void;
  openTargetToSide?: (target: WorkspaceTabTarget) => void;
  closeCurrentTab: () => void;
  retargetCurrentTab: (target: WorkspaceTabTarget) => void;
  setCurrentTabState: (state: JsonValue) => void;
  openFileInWorkspace: (request: WorkspaceFileOpenRequest) => void;
  openImportSheet: () => void;
  /** A service or script terminal started by this pane became available to show. */
  onScriptTerminalAvailable?: (terminalId: string) => void;
}

export interface PaneFocusContextValue {
  isWorkspaceFocused: boolean;
  isPaneFocused: boolean;
  isInteractive: boolean;
  focusPane: () => void;
}

const PaneContext = createContext<PaneContextValue | null>(null);
const PaneFocusContext = createContext<PaneFocusContextValue | null>(null);
const noopFocusPane = () => {};

export function createPaneFocusContextValue(input: {
  isWorkspaceFocused: boolean;
  isPaneFocused: boolean;
  onFocusPane?: () => void;
}): PaneFocusContextValue {
  return {
    isWorkspaceFocused: input.isWorkspaceFocused,
    isPaneFocused: input.isPaneFocused,
    isInteractive: input.isWorkspaceFocused && input.isPaneFocused,
    focusPane: input.onFocusPane ?? noopFocusPane,
  };
}

export function PaneProvider({
  value,
  children,
}: {
  value: PaneContextValue;
  children: ReactNode;
}) {
  return <PaneContext.Provider value={value}>{children}</PaneContext.Provider>;
}

export function PaneFocusProvider({
  value,
  children,
}: {
  value: PaneFocusContextValue;
  children: ReactNode;
}) {
  return <PaneFocusContext.Provider value={value}>{children}</PaneFocusContext.Provider>;
}

export function usePaneContext(): PaneContextValue {
  const value = useContext(PaneContext);
  invariant(value, "PaneContext is required");
  return value;
}

/** The pane around this component, or null on a screen with no panes, such as an agent embed. */
export function useOptionalPaneContext(): PaneContextValue | null {
  return useContext(PaneContext);
}

/** The host of the pane around this component, or null on a screen with no panes. */
export function usePaneHost(): PaneHost | null {
  return useContext(PaneContext)?.host ?? null;
}

export function usePaneFocus(): PaneFocusContextValue {
  const value = useContext(PaneFocusContext);
  invariant(value, "PaneFocusContext is required");
  return value;
}

/** The focus of the pane around this component, or null on a screen with no panes. */
export function useEnclosingPaneFocus(): PaneFocusContextValue | null {
  return useContext(PaneFocusContext);
}
