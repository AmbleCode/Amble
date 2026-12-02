// Modified by Amble Contributors. See app/MODIFICATIONS.md.

/**
 * Presentation-only connection state for a terminal pane. It distinguishes the
 * host connection from the stream attach so the two are not collapsed into one
 * ambiguous "connecting" message.
 */
export type TerminalConnectionPhase = "disconnected" | "connecting" | "connected" | "error";

export interface TerminalConnectionInput {
  hasClient: boolean;
  isConnected: boolean;
  isAttaching: boolean;
  hasStreamError: boolean;
  rendererReady: boolean;
}

export function resolveTerminalConnectionPhase(
  input: TerminalConnectionInput,
): TerminalConnectionPhase {
  if (!input.hasClient || !input.isConnected) return "disconnected";
  if (input.hasStreamError) return "error";
  if (input.isAttaching || !input.rendererReady) return "connecting";
  return "connected";
}

/** i18n key for each phase. The host-disconnected case reuses the existing string. */
export const TERMINAL_CONNECTION_LABEL_KEYS: Record<TerminalConnectionPhase, string> = {
  disconnected: "workspace.terminal.hostDisconnected",
  connecting: "workspace.terminal.connecting",
  connected: "workspace.terminal.connected",
  error: "workspace.terminal.connectionError",
};
