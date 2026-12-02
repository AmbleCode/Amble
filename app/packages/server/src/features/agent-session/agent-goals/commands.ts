import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { AgentPromptInput, AgentSlashCommand } from "../../../server/agent/agent-sdk-types.js";
import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";
import { AGENT_GOAL_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { createManagedGoal, changeManagedGoalStatus, type ManagedGoal } from "./state.js";

import { GoalJudgeSettingsSchema, type GoalJudgeSettings } from "./judge-settings.js";

export type ManagedGoalCommand = (
  | { kind: "set"; objective: string }
  | { kind: "judge"; settings?: GoalJudgeSettings; invalid?: boolean }
  | { kind: "pause" | "resume" | "clear" | "usage" }
) & { mode: PromptTaskMode };

export function parseManagedGoalCommand(prompt: AgentPromptInput): ManagedGoalCommand | null {
  if (typeof prompt !== "string") return null;
  const parsed = parseTaskModePrompt(prompt);
  const text = parsed.text.trim();
  const match = /^\/goal(?:\s+([\s\S]*))?$/u.exec(text);
  if (!match) return null;
  const objective = (match[1] ?? "").trim();
  const control = objective.toLowerCase();
  if (control.startsWith("judge ")) {
    if (control === "judge off") return { kind: "judge", mode: parsed.mode };
    const parts = objective.split(/\s+/u);
    const candidate = GoalJudgeSettingsSchema.safeParse({
      agentId: parts[1],
      model: parts[2],
      maxAttempts: parts[3] === undefined ? 2 : Number(parts[3]),
    });
    if (!candidate.success || parts.length > 4)
      return { kind: "judge", invalid: true, mode: parsed.mode };
    return { kind: "judge", settings: candidate.data, mode: parsed.mode };
  }
  if (control === "judge") return { kind: "usage", mode: parsed.mode };
  if (!control) return { kind: "usage", mode: parsed.mode };
  if (control === "pause" || control === "resume" || control === "clear")
    return { kind: control, mode: parsed.mode };
  return { kind: "set", objective, mode: parsed.mode };
}

export function withGoalCommand(commands: AgentSlashCommand[]): AgentSlashCommand[] {
  if (commands.some((command) => command.name.replace(/^\//u, "") === "goal")) return commands;
  return [
    ...commands,
    {
      name: "goal",
      kind: "command",
      description: "Work toward a goal; pause, resume, clear or configure an independent judge.",
      argumentHint:
        "<objective> | pause | resume | clear | judge <agentId> <model> [attempts=2] | judge off",
    },
  ];
}

export function applyManagedGoalCommand(
  state: ManagedGoal | undefined,
  command: ManagedGoalCommand,
  mode: PromptTaskMode,
): ManagedGoal | undefined {
  if (command.kind === "set") {
    return state && state.goal.objective === command.objective && state.goal.status !== "complete"
      ? state
      : createManagedGoal(command.objective, mode);
  }
  if (command.kind === "clear") return undefined;
  if (command.kind === "usage") return state;
  if (!state) throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.UNAVAILABLE);
  if (command.kind === "judge") {
    if (command.invalid) throw new Error("AGENT_GOAL_JUDGE_INVALID");
    if (state.goal.status === "complete")
      throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.ALREADY_COMPLETE);
    return {
      ...state,
      independentJudge: command.settings,
      judgeAttempts: 0,
      judgeFeedback: undefined,
      revision: state.revision + 1,
    };
  }
  return changeManagedGoalStatus(state, command.kind === "pause" ? "paused" : "active");
}

export function describeManagedGoal(state: ManagedGoal | undefined): string {
  if (!state) return "No goal is set.";
  const judge = state.independentJudge;
  const detail = judge
    ? `${judge.agentId}, model ${judge.model}; ${state.judgeAttempts}/${judge.maxAttempts} attempts`
    : "off";
  return `Goal ${state.goal.status}: ${state.goal.objective}\nIndependent judge: ${detail}.`;
}
