// Reading a Bot's drawing call (ADR-0347). Choice and form answers, and the form checks, include
// MIT-licensed portions, Copyright (c) 2026 CopilotKit
// (see legal/third-party-notices.txt). Modified by Amble: the answer is an
// ordinary message from the person, and everything here is pure so the cards stay thin.
import {
  GENERATIVE_FORM_ANSWER_MAX,
  GENERATIVE_RESULT_SHOWN,
  isGenerativeResultTool,
  parseGenerativeResult,
  type ChoicesArgs,
  type FormArgs,
  type GenerativeResult,
} from "@getpaseo/protocol/bot-generative-results";
import type { BotRunAuditEntry } from "@getpaseo/protocol/bot-run-audit";

const MAX_DEPTH = 5;

const leaf = (name: string) => name.split(/__|[.:/]/).pop() ?? name;

/** The envelope the host tool returned, wherever the provider put it in the call's output. */
function findEnvelope(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > MAX_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return null;
    try {
      return findEnvelope(JSON.parse(text), depth + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findEnvelope(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.type === GENERATIVE_RESULT_SHOWN && typeof record.component === "string")
    return record;
  for (const key of ["structuredContent", "content", "output", "result", "text"]) {
    const found = findEnvelope(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * The card for a finished drawing call. The output is Bot-influenced, so its arguments are checked
 * again with the host's schema and its component must be the tool that was called. A pending, failed,
 * unrelated or malformed call draws nothing and keeps its ordinary tool row.
 */
export function parseGenerativeCard(
  toolName: string,
  status: string,
  detail: { type?: string; output?: unknown } | undefined,
): GenerativeResult | null {
  const component = leaf(toolName);
  if (!isGenerativeResultTool(component)) return null;
  if (status !== "completed" || detail?.type !== "unknown") return null;
  const envelope = findEnvelope(detail.output);
  if (!envelope || envelope.component !== component) return null;
  return parseGenerativeResult(component, withChoice(envelope));
}

/** How a question is answered travels beside its value, so older apps still draw the question. */
function withChoice(envelope: Record<string, unknown>): unknown {
  const { value, choice } = envelope;
  if (envelope.component !== "show_choices" || typeof choice !== "object" || choice === null)
    return value;
  if (typeof value !== "object" || value === null) return value;
  const { multiple, other } = choice as Record<string, unknown>;
  return {
    ...value,
    ...(multiple === true ? { multiple } : {}),
    ...(other === true ? { other } : {}),
  };
}

interface StreamEntry {
  kind: string;
  payload?: unknown;
  text?: unknown;
}

function userTextsAfter(items: ReadonlyArray<StreamEntry>, detail: unknown): string[] {
  const texts: string[] = [];
  let seen = false;
  for (const item of items) {
    if (!seen) {
      if (item.kind !== "tool_call") continue;
      const payload = item.payload as { data?: { detail?: unknown } } | undefined;
      seen = payload?.data?.detail === detail;
    } else if (item.kind === "user_message") {
      texts.push(typeof item.text === "string" ? item.text : "");
    }
  }
  return texts;
}

/** Whether the person has written anything since this call, on any device. */
export function repliedAfter(items: ReadonlyArray<StreamEntry>, detail: unknown): boolean {
  return userTextsAfter(items, detail).length > 0;
}

import type { ReviewArgs } from "@getpaseo/protocol/bot-generative-results";

export type ReviewDecision = "approve" | "change" | "skip";
export interface ReviewChoice {
  decision: ReviewDecision;
  note?: string;
}

/** The message one review sends: every option once, with notes under the ones that have them. */
export function reviewAnswer(
  card: ReviewArgs,
  choices: Readonly<Record<string, ReviewChoice>>,
): string {
  const lines = card.options.flatMap((option) => {
    const choice = choices[option.label] ?? { decision: "skip" as const };
    const word =
      choice.decision === "approve" ? "Approve" : choice.decision === "change" ? "Change" : "Skip";
    const note = choice.note?.trim();
    return note ? [`- ${option.label}: ${word} — ${note}`] : [`- ${option.label}: ${word}`];
  });
  return [`My review of "${card.title}":`, ...lines].join("\n");
}

/** What a sent message decided for each option, or null when it is not a review answer. */
export function readReviewAnswer(card: ReviewArgs, text: string): Map<string, ReviewChoice> | null {
  const header = `My review of "${card.title}":\n`;
  if (!text.startsWith(header)) return null;
  const body = text.slice(header.length).trimEnd();
  const decisions = new Map<string, ReviewChoice>();
  for (const line of body.split("\n")) {
    if (!line.startsWith("- ")) return null;
    const colon = line.indexOf(": ");
    if (colon < 2) return null;
    const label = line.slice(2, colon);
    if (!card.options.some((option) => option.label === label)) return null;
    const rest = line.slice(colon + 2);
    const separator = rest.indexOf(" — ");
    const word = separator >= 0 ? rest.slice(0, separator) : rest;
    const note = separator >= 0 ? rest.slice(separator + 3) : undefined;
    const decision =
      word === "Approve"
        ? "approve"
        : word === "Change"
          ? "change"
          : word === "Skip"
            ? "skip"
            : null;
    if (!decision) return null;
    decisions.set(label, note ? { decision, note } : { decision });
  }
  return decisions.size ? decisions : null;
}

type Question =
  | { component: "show_choices"; value: ChoicesArgs }
  | { component: "show_review"; value: ReviewArgs }
  | { component: "show_form"; value: FormArgs };

/** The first message since this call that answers this question, on any device. */
export function answerAfter(
  items: ReadonlyArray<StreamEntry>,
  detail: unknown,
  question: Question,
): string | null {
  const answers = (text: string) =>
    question.component === "show_choices"
      ? readChoiceAnswer(question.value, text) !== null
      : question.component === "show_review"
        ? readReviewAnswer(question.value, text) !== null
        : readFormAnswer(question.value, text) !== null;
  return userTextsAfter(items, detail).find(answers) ?? null;
}

/**
 * The message a pick sends. The question travels with it so the answer reads on its own. One pick
 * is a line; a pick-several answer is a list.
 */
export function choiceAnswer(card: ChoicesArgs, picked: string | readonly string[]): string {
  if (typeof picked === "string") return `My answer to "${card.title}": ${picked}`;
  return [`My answers to "${card.title}":`, ...picked.map((label) => `- ${label}`)].join("\n");
}

/** What a sent message picked on this card, or null when it is not an answer to it. */
export function readChoiceAnswer(card: ChoicesArgs, text: string): string[] | null {
  let picked: string[];
  if (card.multiple) {
    const header = `My answers to "${card.title}":\n`;
    if (!text.startsWith(header)) return null;
    const lines = text.slice(header.length).trimEnd().split("\n");
    if (!lines.every((line) => line.startsWith("- "))) return null;
    picked = lines.map((line) => line.slice(2));
  } else {
    const header = `My answer to "${card.title}": `;
    if (!text.startsWith(header)) return null;
    picked = [text.slice(header.length).trimEnd()];
  }
  const listed = (label: string) => card.options.some((option) => option.label === label);
  return card.other || picked.every(listed) ? picked : null;
}

/** The values a sent message gave this form, by field id, or null when it is not its answer. */
export function readFormAnswer(form: FormArgs, text: string): Map<string, string> | null {
  const header = `My answers to "${form.title}":\n`;
  if (!text.startsWith(header)) return null;
  const body = text.slice(header.length).trimEnd();
  const values = new Map<string, string>();
  if (body === "- (left blank)") return values;
  let next = 0;
  for (const line of body.split(/\n(?=- )/)) {
    const index = form.fields.findIndex(
      (field, at) => at >= next && line.startsWith(`- ${field.label}: `),
    );
    const field = form.fields[index];
    if (!field) return null;
    values.set(field.id, line.slice(field.label.length + 4).replace(/\n {2}/g, "\n"));
    next = index + 1;
  }
  return values;
}

export type FormProblem = "required" | "tooLong" | "email" | "option" | "number" | "min" | "max";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Problems by field id, checked before anything is sent. */
export function formProblems(
  form: FormArgs,
  values: ReadonlyMap<string, string>,
): Map<string, FormProblem> {
  const problems = new Map<string, FormProblem>();
  for (const field of form.fields) {
    const value = (values.get(field.id) ?? "").trim();
    if (!value) {
      if (field.required) problems.set(field.id, "required");
      continue;
    }
    if (value.length > GENERATIVE_FORM_ANSWER_MAX) problems.set(field.id, "tooLong");
    else if (field.type === "email" && !EMAIL.test(value)) problems.set(field.id, "email");
    else if (field.type === "select" && !field.options?.includes(value))
      problems.set(field.id, "option");
    else if (field.type === "number") {
      const number = Number(value);
      if (!Number.isFinite(number)) problems.set(field.id, "number");
      else if (field.min !== undefined && number < field.min) problems.set(field.id, "min");
      else if (field.max !== undefined && number > field.max) problems.set(field.id, "max");
    }
  }
  return problems;
}

/** The message a filled form sends: one line per answered field, later lines indented. */
export function formAnswer(form: FormArgs, values: ReadonlyMap<string, string>): string {
  const lines = form.fields.flatMap((field) => {
    const value = (values.get(field.id) ?? "").trim();
    return value ? [`- ${field.label}: ${value.replace(/\r?\n/g, "\n  ")}`] : [];
  });
  return [`My answers to "${form.title}":`, ...(lines.length ? lines : ["- (left blank)"])].join(
    "\n",
  );
}

export type TableCell = string | number;
export interface TableSort {
  column: number;
  descending: boolean;
}

/** Numbers sort as numbers and come before text; the given order is kept for equal cells. */
export function sortedRows<T extends { cells: readonly TableCell[] }>(
  rows: readonly T[],
  sort: TableSort | null,
): T[] {
  if (!sort) return [...rows];
  const compare = (a: TableCell, b: TableCell) => {
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "number") return -1;
    if (typeof b === "number") return 1;
    return a.localeCompare(b, undefined, { numeric: true });
  };
  const direction = sort.descending ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        direction * compare(a.row.cells[sort.column]!, b.row.cells[sort.column]!) ||
        a.index - b.index,
    )
    .map((entry) => entry.row);
}

/** Each slice's share of the whole and where it starts, both from 0 to 1. */
export function pieSlices(points: ReadonlyArray<{ value: number }>) {
  const total = points.reduce((sum, point) => sum + point.value, 0);
  let start = 0;
  return points.map((point) => {
    const share = total > 0 ? point.value / total : 0;
    const slice = { share, start };
    start += share;
    return slice;
  });
}

/** The value range a line chart is drawn over. Zero is included for a filled chart. */
export function lineRange(series: ReadonlyArray<{ values: readonly number[] }>, filled: boolean) {
  const all = series.flatMap((entry) => entry.values);
  let low = Math.min(...all, ...(filled ? [0] : []));
  let high = Math.max(...all, ...(filled ? [0] : []));
  if (low === high) {
    low -= 1;
    high += 1;
  }
  return { low, high };
}

/** SVG points for one series in a `width` by `height` box, first value at the left. */
export function linePoints(
  values: readonly number[],
  range: { low: number; high: number },
  width: number,
  height: number,
): Array<[number, number]> {
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((value, index) => [
    index * step,
    height - ((value - range.low) / (range.high - range.low)) * height,
  ]);
}

export function formatFigure(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export interface BotRunSummary {
  botId: string;
  started: number;
  unattended: number;
  failed: number;
}

/** Runs per Bot since `since`, busiest first, from the host's own activity record. */
export function summarizeRuns(
  entries: readonly BotRunAuditEntry[],
  since: number,
): BotRunSummary[] {
  const byBot = new Map<string, BotRunSummary>();
  for (const entry of entries) {
    if (entry.at < since) continue;
    const row = byBot.get(entry.botId) ?? {
      botId: entry.botId,
      started: 0,
      unattended: 0,
      failed: 0,
    };
    if (entry.phase === "failed") row.failed += 1;
    else {
      row.started += 1;
      if (entry.initiator.kind !== "person") row.unattended += 1;
    }
    byBot.set(entry.botId, row);
  }
  return [...byBot.values()].sort(
    (a, b) => b.started - a.started || b.failed - a.failed || a.botId.localeCompare(b.botId),
  );
}
