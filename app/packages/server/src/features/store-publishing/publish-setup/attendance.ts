import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type { AgentMode } from "../../../server/agent/agent-sdk-types.js";
import {
  callerCeiling,
  modeStateOfAgent,
  requestedTier,
} from "../../agent-session/agent-mode-guard/index.js";
import type { PublishSetupAttendance } from "./service.js";

interface AttendedAgent {
  provider: string;
  currentModeId: string | null;
  availableModes: AgentMode[];
  labels: Record<string, string>;
  owner?: { kind: string };
}

/**
 * A change is only possible while a person's own message is being answered, in a mode that asks
 * before acting. Unknown modes, plan mode and every mode that skips prompts are refused.
 */
export function publishSetupAttendance(input: {
  agent: (AttendedAgent & Parameters<typeof modeStateOfAgent>[0]) | null;
  personRequestTurn: boolean;
}): PublishSetupAttendance {
  const { agent } = input;
  if (
    !agent ||
    !input.personRequestTurn ||
    agent.owner?.kind === "daemon" ||
    getParentAgentIdFromLabels(agent.labels)
  )
    return "unattended";
  const state = modeStateOfAgent(agent);
  const mode = agent.currentModeId;
  const asksFirst =
    !!mode &&
    mode.toLowerCase() !== "dontask" &&
    requestedTier(mode, agent.availableModes) === 3 &&
    callerCeiling(state) === 3;
  return asksFirst ? "attended" : "skips-prompts";
}
