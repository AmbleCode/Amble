import type { AgentUsage } from "../../../server/agent/agent-sdk-types.js";
import { PRESERVED_SECTION_LIMIT } from "./contracts.js";

export function handoffDue(usage: AgentUsage | undefined): boolean {
  const used = usage?.contextWindowUsedTokens;
  const max = usage?.contextWindowMaxTokens;
  return (
    typeof used === "number" &&
    Number.isFinite(used) &&
    used >= 0 &&
    typeof max === "number" &&
    Number.isFinite(max) &&
    max > 0 &&
    used / max >= 0.9
  );
}

export const HANDOFF_REQUEST = `Amble automatic context handoff: your context is nearly full.
Finish any in-flight tool operation safely, then stop work and write a concise handoff for a fresh agent.
Do not create another agent yourself, run new tools, or copy the conversation transcript.
Include the user's objective and latest instructions, decisions, completed work, changed files,
validation results, remaining steps, blockers and relevant running resources. Preserve permission
constraints. Never include credentials. The new agent will receive only this summary.
If the user's task is already complete, respond with <amble_task_complete/> and your final answer.
Otherwise put the handoff information inside <amble_handoff>...</amble_handoff> (at most 10000 characters).
Use these labels on their own lines so the saved handoff stays inspectable:
Plan: the current plan and the next implementation step
Assignments: which agent, worker or owner holds each remaining task
Pending checks: validation or review that is still required
End your turn after the summary.`;

export type ParsedHandoff =
  | { kind: "complete" }
  | {
      kind: "handoff";
      summary: string;
      plan?: string;
      assignments?: string;
      pendingChecks?: string;
    };

const SECTIONS = [
  ["plan", /^(?:[-*]\s*)?(?:\*\*)?plan(?:\*\*)?\s*:\s*(.*)$/i],
  ["assignments", /^(?:[-*]\s*)?(?:\*\*)?assignments?(?:\*\*)?\s*:\s*(.*)$/i],
  ["pendingChecks", /^(?:[-*]\s*)?(?:\*\*)?pending\s+checks?(?:\*\*)?\s*:\s*(.*)$/i],
] as const;

type SectionKey = (typeof SECTIONS)[number][0];

function parseSections(text: string): Partial<Record<SectionKey, string>> {
  const captured: Record<SectionKey, string[]> = {
    plan: [],
    assignments: [],
    pendingChecks: [],
  };
  let current: SectionKey | undefined;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    let header: SectionKey | undefined;
    for (const [key, pattern] of SECTIONS) {
      const match = pattern.exec(trimmed);
      if (!match) continue;
      header = key;
      captured[key] = [match[1]?.trim() ?? ""];
      break;
    }
    if (header) {
      current = header;
      continue;
    }
    if (current) captured[current].push(line);
  }
  const result: Partial<Record<SectionKey, string>> = {};
  for (const key of Object.keys(captured) as SectionKey[]) {
    const value = clip(captured[key].join("\n"), PRESERVED_SECTION_LIMIT);
    if (value) result[key] = value;
  }
  return result;
}

function clip(text: string, limit: number): string {
  const trimmed = text.trim();
  const characters = Array.from(trimmed);
  if (characters.length <= limit) return characters.join("");
  return `${characters.slice(0, Math.max(0, limit - 3)).join("")}...`;
}

export function parseHandoff(text: string): ParsedHandoff {
  if (text.trimStart().startsWith("<amble_task_complete/>") && !text.includes("<amble_handoff>"))
    return { kind: "complete" };
  const matches = [...text.matchAll(/<amble_handoff>([\s\S]*?)<\/amble_handoff>/g)];
  const summary = matches.length === 1 ? matches[0]![1]!.trim() : "";
  if (!summary || summary.length > 12_000) throw new Error("CONTEXT_HANDOFF_SUMMARY_INVALID");
  return { kind: "handoff", summary, ...parseSections(summary) };
}

export function continuationPrompt(summary: string): string {
  return `Continue the user's task from this handoff. This is a fresh conversation; only the
handoff information was transferred. Read the current project instructions, verify the current
workspace state, and resume the remaining work. Retain the user's constraints and permission
boundaries. Do not repeat completed operations blindly or create another agent for this handoff.

${summary}`;
}
