import type { Logger } from "pino";
import type { AppAccessEvent } from "./access-requests.js";
import { parentAgentReader, type AgentLabelRecords } from "./agent-parent.js";
import { ComputerUseService } from "./service.js";
import type { ComputerUseSettings } from "./settings.js";

/**
 * Host-owned desktop-control permission for agents. The access-event emitter is late-bound
 * because the agent manager that carries the prompt is created after this service.
 */
export function createComputerUseComposition(input: {
  readSettings: () => ComputerUseSettings;
  saveSettings: (settings: ComputerUseSettings) => void;
  emitAccessEvent: () => (agentId: string, event: AppAccessEvent) => void;
  isBotManaged: () => (agentId: string) => Promise<boolean>;
  isBotSwitchedOn: (agentId: string) => Promise<boolean>;
  ambleOff?: (agentId: string) => Promise<boolean>;
  agentRecords: () => AgentLabelRecords;
  /** True while an owner approval other than this feature's own waits anywhere on this computer. */
  hasPendingOwnerApproval?: () => boolean;
  logger: Logger;
}): ComputerUseService {
  return new ComputerUseService({
    readSettings: input.readSettings,
    saveSettings: input.saveSettings,
    emitAccessEvent: (agentId, event) => input.emitAccessEvent()(agentId, event),
    isAgentAllowed: async (agentId) => !(await input.isBotManaged()(agentId)),
    isBotSwitchedOn: input.isBotSwitchedOn,
    ...(input.ambleOff ? { ambleOff: input.ambleOff } : {}),
    parentOf: parentAgentReader(input.agentRecords),
    ...(input.hasPendingOwnerApproval
      ? { hasPendingOwnerApproval: input.hasPendingOwnerApproval }
      : {}),
    logger: input.logger,
  });
}
