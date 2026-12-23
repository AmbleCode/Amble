// The "What if" question. Portions Copyright (c) 2026 CopilotKit (MIT:
// legal/licenses/openbot-e888463-MIT.txt). Modified by Amble: the
// controls and their order are Amble's own.
import type {
  BotComputerWhatIf,
  BotComputerWhatIfControl,
  BotComputerWhatIfStep,
} from "@getpaseo/protocol/bot-computer";
import { classifyBotsComputerAction } from "../approval-order/action-kind.js";
import { evaluateBotApproval } from "../approval-order/precedence.js";
import { evaluateComputerChain, type ComputerPolicy } from "./evaluator.js";

export interface ComputerWhatIfInput {
  policy: ComputerPolicy;
  step: "navigate" | "click" | "type";
  url: string;
  /** The text of the button or field, which is what the host classifies an action by. */
  label?: string;
  protectedPorts?: readonly number[];
  /** ADR-0444: the kinds the Owner set to ask every time. */
  askKinds?: readonly string[];
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

/**
 * What the host would do with one described action, control by control, in the order the action
 * gate applies them. Pure: nothing is opened, granted, asked or recorded. It cannot foresee a saved
 * "Always allow here" answer or the auto-reviewer, which only ever act on a step marked `asks`.
 */
export function explainComputerAction(input: ComputerWhatIfInput): BotComputerWhatIf {
  const { policy, step, url } = input;
  const kind = classifyBotsComputerAction({
    action: step,
    elementName: input.label?.trim() || null,
    elementRole: null,
    host: hostOf(url),
  });
  const gate = evaluateBotApproval({
    surface: "computer",
    kind,
    host: hostOf(url),
    deniedByPolicy: false,
    standing: null,
    defaultAsk: false,
    ownerCanAnswer: true,
    target: { url, protectedPorts: input.protectedPorts },
  });
  const rules = evaluateComputerChain(policy, step === "navigate" ? "navigate" : "interact", [url]);

  const steps: BotComputerWhatIfStep[] = [];
  let stopped = false;
  const add = (
    control: BotComputerWhatIfControl,
    result: BotComputerWhatIfStep["result"],
    rule?: number | null,
  ) => {
    steps.push({
      control,
      result: stopped ? "not_reached" : result,
      ...(!stopped && typeof rule === "number" ? { ruleIndex: rule } : {}),
    });
    if (result === "stops") stopped = true;
  };
  add("never_allowed", gate.outcome === "never" ? "stops" : "passes");
  add("sign_in", gate.outcome === "handoff" ? "stops" : "passes");
  add("rules", rules.effect === "deny" ? "stops" : "passes", rules.ruleIndex);
  add("always_ask", gate.outcome === "ask" ? "asks" : "passes");
  add("ask_first", policy.preview === true || input.askKinds?.includes(kind) ? "asks" : "passes");

  const stoppedBy = steps.find((entry) => entry.result === "stops")?.control;
  let verdict: BotComputerWhatIf["verdict"] = "runs";
  if (stoppedBy === "never_allowed") verdict = "never";
  else if (stoppedBy === "sign_in") verdict = "owner_does_it";
  else if (stoppedBy === "rules") verdict = "blocked";
  else if (steps.some((entry) => entry.result === "asks")) verdict = "asks";
  return { verdict, kind, steps };
}
