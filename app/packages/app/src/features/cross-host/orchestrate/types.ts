// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ReactElement } from "react";

/** A `provider`/`model` pair, the shape the host's `get_orchestration` returns. */
export interface OrchestrateHelperModel {
  provider: string;
  model: string;
}

/**
 * The three kinds of orchestration, in the order the picker shows them. Each id
 * names where the work runs, not which screen implements it:
 *
 * - `local`: the agent in this chat starts helpers on its own computer.
 * - `cross-host`: one computer plans, chosen computers run their part.
 * - `remote-agent`: a model on another computer works in this computer's project.
 */
export type OrchestrateModeId = "local" | "cross-host" | "remote-agent";

export const ORCHESTRATE_MODE_IDS = ["local", "cross-host", "remote-agent"] as const;

/** First use starts on the mode that needs no other computer. */
export const DEFAULT_ORCHESTRATE_MODE: OrchestrateModeId = "local";

export interface OrchestratePanelProps {
  primaryServerId: string; // the host of the current chat
  agentId: string | null; // current chat agent (null in Settings entry)
  workspaceId: string | null; // current workspace on primaryServerId
  task: string; // owned by the shell
  onTaskChange: (next: string) => void;
  onClose: () => void; // closes the whole sheet
  /**
   * Set by the shell when this mode cannot carry the chat's attachments. Modes
   * 2 and 3 create a separate agent from a prompt string, so an attachment
   * would be dropped without a trace; they AND this into their own reason
   * rather than starting a run that quietly lost it. Mode 1 sends through the
   * composer and leaves this unset. Absent from the Settings entry, which has
   * no chat and therefore no attachments to lose.
   */
  attachmentsUnsupportedReason?: string | null;
  /** Panels render their footer through this so the shell keeps one consistent layout. */
  renderFooter: (footer: OrchestrateFooter) => ReactElement;
}

export interface OrchestrateFooter {
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled: boolean;
  disabledReason: string | null; // shown above the footer when disabled
  busy: boolean;
  secondary?: { label: string; onPress: () => void; testID: string } | null;
  extra?: ReactElement | null; // e.g. "Start another run" ghost button in mode 2
}

/**
 * What mode 1 hands back to the composer. The submission stays the composer's
 * existing Multitask path; only the run's own task text and helper-model choice
 * travel. `helperModels` holds explicit `provider/model` refs when this run
 * differs from the host's saved `orchestration.subAgents`, and `null` when it
 * matches, because the agent already reads the saved defaults from
 * `get_orchestration`.
 */
export interface OrchestrateLocalRun {
  task: string;
  helperModels: OrchestrateHelperModel[] | null;
}
