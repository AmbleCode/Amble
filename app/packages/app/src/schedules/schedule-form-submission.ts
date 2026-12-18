import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { UpdateScheduleNewAgentConfig } from "@getpaseo/protocol/schedule/types";
import type { ScheduleFormState } from "./schedule-form-model";

/** A schedule sends its prompt as typed; task modes are retired. */
export function buildSchedulePromptSubmission(state: Pick<ScheduleFormState, "prompt">) {
  return { prompt: state.prompt.trim() };
}

/**
 * The resolved new-agent values a submit sends. Kept separate from the wire
 * shapes because the create and update payloads spell the same selection
 * differently (optional vs nullable fields), and the schedule runs from
 * `submitCwd` — the chosen workspace directory, not the project root.
 */
export interface ScheduleNewAgentSelection {
  provider: AgentProvider;
  cwd: string;
  model: string;
  modeId: string;
  thinkingOptionId: string;
  archiveOnFinish: boolean | undefined;
  isolation: "local" | "worktree" | undefined;
}

export interface CreateScheduleNewAgentTarget {
  type: "new-agent";
  config: {
    provider: AgentProvider;
    cwd: string;
    model?: string;
    modeId?: string;
    thinkingOptionId?: string;
    archiveOnFinish?: boolean;
    isolation?: "local" | "worktree";
    title?: string;
  };
}

export interface CreateScheduleExistingAgentTarget {
  type: "agent";
  agentId: string;
}

/**
 * The `contextFrom` part of a create or update: nothing when the choice is unchanged, so a host
 * without the feature is never sent it, and null when an edit turns it off.
 */
export function buildScheduleContextFromSubmission(
  state: Pick<ScheduleFormState, "contextFrom">,
  saved: string | undefined,
): { contextFrom?: string } {
  return state.contextFrom && state.contextFrom !== saved ? { contextFrom: state.contextFrom } : {};
}

export function buildScheduleContextFromUpdate(
  state: Pick<ScheduleFormState, "contextFrom">,
  saved: string | undefined,
): { contextFrom?: string | null } {
  return state.contextFrom === (saved ?? "") ? {} : { contextFrom: state.contextFrom || null };
}

export function resolveScheduleMaxRuns(raw: string): number | null {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveScheduleNewAgentSelection(
  state: ScheduleFormState,
): ScheduleNewAgentSelection | null {
  const provider = state.selectedProvider;
  const cwd = state.submitCwd.trim();
  if (!provider || !cwd) {
    return null;
  }
  return {
    provider,
    cwd,
    model: state.selectedModel.trim(),
    modeId: state.selectedMode.trim(),
    thinkingOptionId: state.selectedThinkingOptionId.trim(),
    archiveOnFinish: state.submitArchiveOnFinish,
    isolation: state.submitIsolation,
  };
}

export function buildCreateScheduleNewAgentTarget(input: {
  state: ScheduleFormState;
  /** Create-only display name. Omitted when the person left the name blank. */
  title?: string;
}): CreateScheduleNewAgentTarget | null {
  const selection = resolveScheduleNewAgentSelection(input.state);
  if (!selection) {
    return null;
  }
  const title = input.title?.trim();
  return {
    type: "new-agent",
    config: {
      provider: selection.provider,
      cwd: selection.cwd,
      ...(selection.model ? { model: selection.model } : {}),
      ...(selection.modeId ? { modeId: selection.modeId } : {}),
      ...(selection.thinkingOptionId ? { thinkingOptionId: selection.thinkingOptionId } : {}),
      ...(selection.archiveOnFinish !== undefined
        ? { archiveOnFinish: selection.archiveOnFinish }
        : {}),
      ...(selection.isolation !== undefined ? { isolation: selection.isolation } : {}),
      ...(title ? { title } : {}),
    },
  };
}

/** The create payload for a schedule that prompts an existing agent on each run. */
export function buildCreateScheduleAgentTarget(
  state: ScheduleFormState,
): CreateScheduleExistingAgentTarget | null {
  const agentId = state.selectedAgentId.trim();
  if (!agentId) {
    return null;
  }
  return { type: "agent", agentId };
}

export function buildUpdateScheduleNewAgentConfig(
  state: ScheduleFormState,
): UpdateScheduleNewAgentConfig | null {
  const selection = resolveScheduleNewAgentSelection(state);
  if (!selection) {
    return null;
  }
  return {
    provider: selection.provider,
    cwd: selection.cwd,
    model: selection.model || null,
    modeId: selection.modeId || null,
    thinkingOptionId: selection.thinkingOptionId || null,
    ...(selection.archiveOnFinish !== undefined
      ? { archiveOnFinish: selection.archiveOnFinish }
      : {}),
    ...(selection.isolation !== undefined ? { isolation: selection.isolation } : {}),
  };
}
