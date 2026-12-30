// Gives the erase service the host's own agents, terminals and Bots.
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { AgentManager, BotsTurnAdmission } from "../../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../../server/agent/agent-storage.js";
import type { TerminalManager } from "../../../../terminal/terminal-manager.js";
import { isSameOrDescendantPath } from "../../../../server/path-utils.js";
import { createBotComputerErase, type BotComputerErasePorts } from "./service.js";

export interface BotComputerEraseHostDeps {
  serverId: string;
  paseoHome: string;
  agentManager: Pick<
    AgentManager,
    "listAgents" | "getAgent" | "cancelAgentRun" | "closeAgent" | "hasInFlightRun"
  >;
  agentStorage: Pick<AgentStorage, "listAll">;
  terminalManager: Pick<TerminalManager, "getTerminals" | "killTerminalAndWait">;
  document(): Promise<BotDocument>;
  enrolledDotId(agentId: string): Promise<string | null>;
  stopDesktop?: BotComputerErasePorts["stopDesktop"];
  audit: BotComputerErasePorts["audit"];
}

export function createBotComputerEraseHost(deps: BotComputerEraseHostDeps) {
  const dotOf = async (agentId: string, labels: Record<string, string> | undefined) =>
    readBotAgentDescriptor(labels ?? {})?.dotId ?? (await deps.enrolledDotId(agentId));

  const erase = createBotComputerErase({
    serverId: deps.serverId,
    paseoHome: deps.paseoHome,
    audit: deps.audit,
    stopDesktop: deps.stopDesktop,
    hasBot: async (dotId) => (await deps.document()).bots.some((bot) => bot.id === dotId),
    async agents(dotId, folders) {
      const chats = new Set(
        (await deps.document()).chats.flatMap((chat) =>
          chat.dotId === dotId && chat.serverId === deps.serverId && chat.agentId
            ? [chat.agentId]
            : [],
        ),
      );
      const found = new Set<string>();
      const all = [...(await deps.agentStorage.listAll()), ...deps.agentManager.listAgents()];
      for (const agent of all) {
        const inside = folders.some((folder) => isSameOrDescendantPath(folder, agent.cwd));
        if (inside || chats.has(agent.id) || (await dotOf(agent.id, agent.labels)) === dotId)
          found.add(agent.id);
      }
      return [...found];
    },
    async stopAgent(agentId) {
      // A conversation that is not running a program has nothing to stop.
      if (!deps.agentManager.getAgent(agentId)) return;
      await deps.agentManager.cancelAgentRun(agentId);
      await deps.agentManager.closeAgent(agentId);
    },
    isWorking: (agentId) => deps.agentManager.hasInFlightRun(agentId),
    async stopTerminals(folders) {
      for (const folder of folders)
        for (const terminal of await deps.terminalManager.getTerminals(folder))
          await deps.terminalManager.killTerminalAndWait(terminal.id);
    },
  });

  /** Refuses a turn of the Bot being erased, including one a schedule or another Bot starts. */
  async function assertNotErasing(agentId: string): Promise<void> {
    if (!erase.active) return;
    const dotId = await dotOf(agentId, deps.agentManager.getAgent(agentId)?.labels);
    if (dotId && erase.isErasing(dotId)) throw new Error("BOT_COMPUTER_ERASE_BUSY");
  }

  return {
    service: erase,
    guard(admission: BotsTurnAdmission): BotsTurnAdmission {
      return {
        async assertRunning(agentId) {
          await assertNotErasing(agentId);
          await admission.assertRunning(agentId);
        },
        async prepare(agentId, runToken, prompt, settled, isCurrent) {
          await assertNotErasing(agentId);
          return admission.prepare(agentId, runToken, prompt, settled, isCurrent);
        },
      };
    },
  };
}
