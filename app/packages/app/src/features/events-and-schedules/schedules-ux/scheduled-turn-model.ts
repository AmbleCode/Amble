/** The label the daemon stamps on every agent it starts for a schedule run. */
export const SCHEDULE_ID_LABEL = "paseo.schedule-id";

export function scheduleIdFromLabels(
  labels: Readonly<Record<string, string>> | null | undefined,
): string | null {
  const id = labels?.[SCHEDULE_ID_LABEL]?.trim();
  return id ? id : null;
}

export interface ScheduledTurnInput {
  /** Labels of the agent whose transcript is being drawn. */
  labels: Readonly<Record<string, string>> | null | undefined;
  /** True only for the first user message of the transcript. */
  isFirstUserMessage: boolean;
  /** True when older history is still unloaded, so "first" cannot be trusted. */
  hasOlderHistory: boolean;
  text: string;
  /** The live schedule's prompt, when it can still be found. */
  schedulePrompt: string | null;
}

export interface ScheduledTurn {
  scheduleId: string;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Whether a user message is the prompt a schedule started this run with. A schedule run is a fresh
 * agent whose first turn is the schedule's prompt, so that turn is marked. Later turns the person
 * typed into the run are not. When history is only partly loaded the first loaded turn is not
 * necessarily the first turn, so the text must then match the schedule's own prompt.
 */
export function resolveScheduledTurn(input: ScheduledTurnInput): ScheduledTurn | null {
  const scheduleId = scheduleIdFromLabels(input.labels);
  if (!scheduleId) return null;
  if (input.schedulePrompt !== null) {
    const matches = normalize(input.text) === normalize(input.schedulePrompt);
    if (matches) return { scheduleId };
  }
  if (input.isFirstUserMessage && !input.hasOlderHistory) return { scheduleId };
  return null;
}
