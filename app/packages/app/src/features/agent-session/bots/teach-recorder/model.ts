import { useSyncExternalStore } from "react";
import type { SongLiveRecordedStep, SongTeachDraft } from "@getpaseo/protocol/song-live-browser";
import { TEACH_TEXT_MAX } from "../knowledge/teach/model";

/**
 * Recorded lessons (ADR-0162, ADR-0182) as reviewable text for the Teach this Bot card. The host sends
 * bounded, already-redacted steps once, to the Owner who recorded them. Here they become plain text the
 * Owner reads and edits; nothing is sent from this module. A lesson lives in memory only until the
 * Owner prepares the teaching request; the host's Owner-only draft list is the durable copy.
 *
 * Typed and chosen values are never shown (ADR-0162 round 2: recorded skills carry parameters and
 * markers only). Each ordinary value becomes a parameter marker named after its field, such as
 * {{Email}}, so the Owner reviews the shape of the task and the Bot fills the value in later. Page
 * names, titles and selectors are untrusted data and are quoted.
 */

const quote = (value: string) => JSON.stringify(value);

type StepText = (step: SongLiveRecordedStep, target: string) => string;
const withHint = (step: SongLiveRecordedStep, text: string) => {
  const selector = step.selectors?.[0]?.selector;
  const hint = selector ?? step.hint;
  return hint ? `${text} (${hint})` : text;
};
/** A parameter marker for a field. Braces and control characters are removed so a name cannot forge one. */
function marker(name: string | undefined, fallback: string): string {
  // eslint-disable-next-line no-control-regex -- strip control characters from a page-provided name
  const label = (name ?? "").replace(/[{}\u0000-\u001f\u007f]/g, "").trim();
  return `{{${label || fallback}}}`;
}
const TYPE_WITHHELD: Record<string, string> = {
  sensitive_field: "sensitive field",
  credential_text: "it looked like a secret",
  sign_in_page: "sign-in page",
};
function describeType(step: SongLiveRecordedStep, target: string): string {
  const field = target || "a field";
  if (step.redacted)
    return `Type into ${field} (the text was not recorded: ${TYPE_WITHHELD[step.redacted] ?? "withheld"})`;
  return step.entered || step.value !== undefined
    ? `Type ${marker(step.name, "value")} into ${field}`
    : `Type into ${field}`;
}
const STEP_TEXT: Record<SongLiveRecordedStep["kind"], StepText> = {
  navigate: (step) =>
    `Open ${step.url ?? "a page"}${step.name ? ` (page title ${quote(step.name)})` : ""}`,
  sign_in_required: (step) =>
    `Sign in at ${step.url ?? "the site"} using a saved login (nothing about the sign-in was recorded)`,
  click: (step, target) => withHint(step, `Click ${target || "an element"}`),
  key: (step) => `Press ${step.value ?? "a key"}`,
  select: (step, target) =>
    step.entered || step.value !== undefined
      ? `Choose ${marker(step.name, "option")} in ${target || "a list"}`
      : `Choose an option in ${target || "a list"} (not recorded)`,
  check: (step, target) => `${step.value === "checked" ? "Tick" : "Untick"} ${target || "a box"}`,
  type: describeType,
  scroll: (step) => {
    const value = step.value ?? "";
    if (value === "0") return "Scroll back to the top of the page";
    const [direction, distance] = value.split(":");
    return `Scroll ${direction === "up" ? "up" : "down"} ${distance || "some"} pixels`;
  },
  wait: (step) => `Wait ${step.value ?? "a moment"} milliseconds for the page`,
};

/** One step as the Owner reads it. Page names, titles and selectors stay quoted data. */
export function describeStepText(step: SongLiveRecordedStep): string {
  const target = [step.role, step.name ? quote(step.name) : ""].filter(Boolean).join(" ");
  return STEP_TEXT[step.kind](step, target);
}

/** One step with the Owner's review edits. A deleted step is kept in the list until the review is applied. */
export interface ReviewStep {
  key?: string;
  step: SongLiveRecordedStep;
  narration: string;
  deleted: boolean;
}

export function reviewSteps(steps: readonly SongLiveRecordedStep[]): ReviewStep[] {
  return steps.map((step, index) => ({
    key: `${step.kind}-${index}`,
    step,
    narration: "",
    deleted: false,
  }));
}

/** The numbered steps with narration, never longer than the Teach text limit. */
export function stepsToText(
  steps: readonly (SongLiveRecordedStep | ReviewStep)[],
  truncated: boolean,
): { text: string; cut: boolean } {
  const lines: string[] = [];
  let length = 0;
  let cut = truncated;
  const footer = "(more steps were not kept because the recording reached its limit)";
  for (const entry of steps) {
    const review = "step" in entry ? entry : null;
    if (review?.deleted) continue;
    const step = review ? review.step : (entry as SongLiveRecordedStep);
    const line = `${lines.length + 1}. ${describeStepText(step)}`;
    const narration = review?.narration.trim();
    const full = narration ? `${line} ${quote(narration)}` : line;
    if (length + full.length + 1 > TEACH_TEXT_MAX - footer.length - 2) {
      cut = true;
      break;
    }
    lines.push(full);
    length += full.length + 1;
  }
  if (cut) lines.push(footer);
  return { text: lines.join("\n"), cut };
}

export interface RecordedSteps {
  text: string;
  count: number;
  cut: boolean;
  steps: SongLiveRecordedStep[];
  draftId?: string;
}

const held = new Map<string, RecordedSteps>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Keeps one Bot's recorded lesson in memory, replacing any earlier one. Nothing is persisted here. */
export function keepRecordedSteps(
  dotId: string,
  steps: readonly SongLiveRecordedStep[],
  truncated: boolean,
  draftId?: string,
): RecordedSteps | null {
  if (steps.length === 0) return null;
  const { text, cut } = stepsToText(steps, truncated);
  const value = { text, count: steps.length, cut, steps: [...steps], draftId };
  held.set(dotId, value);
  emit();
  return value;
}

/** Opens a host draft in the same in-memory slot the Computer pane fills after a recording. */
export function keepDraft(dotId: string, draft: SongTeachDraft): RecordedSteps | null {
  return keepRecordedSteps(dotId, draft.steps, draft.truncated, draft.id);
}

export function clearRecordedSteps(dotId: string): void {
  if (held.delete(dotId)) emit();
}

export function readRecordedSteps(dotId: string): RecordedSteps | null {
  return held.get(dotId) ?? null;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useRecordedSteps(dotId: string): RecordedSteps | null {
  return useSyncExternalStore(
    subscribe,
    () => readRecordedSteps(dotId),
    () => null,
  );
}
