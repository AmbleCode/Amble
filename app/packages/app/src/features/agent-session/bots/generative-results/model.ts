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
} from "@getpaseo/protocol/song-generative-results";
import type { SongRunAuditEntry } from "@getpaseo/protocol/song-run-audit";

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
  return parseGenerativeResult(component, envelope.value);
}

/** Whether the person has written anything since this call, on any device. */
export function repliedAfter(
  items: ReadonlyArray<{ kind: string; payload?: unknown }>,
  detail: unknown,
): boolean {
  let seen = false;
  for (const item of items) {
    if (!seen) {
      if (item.kind !== "tool_call") continue;
      const payload = item.payload as { data?: { detail?: unknown } } | undefined;
      seen = payload?.data?.detail === detail;
    } else if (item.kind === "user_message") return true;
  }
  return false;
}

/** The message a picked option sends. The question travels with it so the answer reads on its own. */
export function choiceAnswer(card: ChoicesArgs, label: string): string {
  return `My answer to "${card.title}": ${label}`;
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
  entries: readonly SongRunAuditEntry[],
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
