import type {
  SongRunAuditAnswer,
  SongRunAuditAnswerFilters,
} from "@getpaseo/protocol/song-run-audit";
import { initiatorLabel } from "./model";

/** One applied filter in words: a string key under `botsAskLog` and the values it shows. */
export interface FilterPart {
  key:
    | "bot"
    | "startedBy"
    | "automated"
    | "yours"
    | "failedRows"
    | "startedRows"
    | "since"
    | "until";
  name?: string;
  /** An initiator label, itself a translation key. */
  kindLabel?: string;
  at?: number;
}

/** Every filter the rows are narrowed by, in a stable order, so none applies unseen. */
export function describeAnswerFilters(
  filters: SongRunAuditAnswerFilters,
  botName: string | null,
): FilterPart[] {
  const parts: FilterPart[] = [];
  if (filters.botId) parts.push({ key: "bot", name: botName ?? filters.botId });
  if (filters.kind) parts.push({ key: "startedBy", kindLabel: initiatorLabel(filters.kind) });
  if (filters.unattended !== undefined)
    parts.push({ key: filters.unattended ? "automated" : "yours" });
  if (filters.phase) parts.push({ key: filters.phase === "failed" ? "failedRows" : "startedRows" });
  if (filters.since !== undefined) parts.push({ key: "since", at: filters.since });
  if (filters.until !== undefined) parts.push({ key: "until", at: filters.until });
  return parts;
}

/** An answer the log cannot give changes no rows. */
export function answerApplies(answer: SongRunAuditAnswer): boolean {
  return answer.answerable !== "no";
}

export interface AskModelChoice {
  provider: string;
  model: string;
  label: string;
}

/** A stable id for one model row; neither part can hold a line break. */
export function modelChoiceId(choice: Pick<AskModelChoice, "provider" | "model">): string {
  return `${choice.provider}\n${choice.model}`;
}
