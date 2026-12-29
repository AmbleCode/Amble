// Erases one Bot's computer on this host so it starts fresh. The action follows OpenBot's
// `resetComputer` (CopilotKit/OpenBot, MIT, api/openapi/computers.yaml): an administrator deletes
// what one computer holds and it is recorded in the audit trail. In Amble the computer a Bot keeps
// for itself is its own folder; website sign-ins are shared between Bots and are not touched.
import type {
  BotComputerEraseRequest,
  BotComputerEraseResult,
} from "@getpaseo/protocol/bot-computer";
import type { BotsRunAuditWriter } from "../run-audit/contracts.js";
import { botComputerFolders, emptyBotFolders } from "./erase-folder.js";

export interface BotComputerEraseAccess {
  current(): boolean;
}

export interface BotComputerErasePorts {
  serverId: string;
  paseoHome: string;
  /** True when the Bot is in the owner's Bots on this computer. */
  hasBot(dotId: string): Promise<boolean>;
  /** Every conversation of this Bot, and any conversation working inside these folders. */
  agents(dotId: string, folders: readonly string[]): Promise<readonly string[]>;
  /** Cancels the conversation's work and ends its program. The conversation is kept. */
  stopAgent(agentId: string): Promise<void>;
  isWorking(agentId: string): boolean;
  stopTerminals(folders: readonly string[]): Promise<void>;
  /** The Bot's own cloud desktop, when this host runs one. */
  stopDesktop?(dotId: string): Promise<void>;
  audit: BotsRunAuditWriter;
}

export function createBotComputerErase(ports: BotComputerErasePorts) {
  const erasing = new Set<string>();

  async function stopWork(dotId: string, folders: readonly string[]): Promise<void> {
    try {
      const agents = await ports.agents(dotId, folders);
      for (const agentId of agents) await ports.stopAgent(agentId);
      await ports.stopTerminals(folders);
      if (agents.some((agentId) => ports.isWorking(agentId))) throw new Error("still working");
    } catch (error) {
      // Nothing is removed while something may still be writing there.
      throw new Error("BOT_COMPUTER_ERASE_BUSY", { cause: error });
    }
    // A desktop that cannot be reached holds none of the files removed here.
    await ports.stopDesktop?.(dotId).catch(() => undefined);
  }

  return {
    /** True while a Bot's computer is being erased; no new turn of that Bot may start then. */
    isErasing: (dotId: string) => erasing.has(dotId),
    get active() {
      return erasing.size > 0;
    },
    async execute(
      access: BotComputerEraseAccess,
      request: BotComputerEraseRequest,
    ): Promise<BotComputerEraseResult> {
      const { serverId, dotId } = request;
      if (!access.current() || serverId !== ports.serverId)
        throw new Error("BOT_COMPUTER_ERASE_DENIED");
      if (erasing.has(dotId)) throw new Error("BOT_COMPUTER_ERASE_BUSY");
      erasing.add(dotId);
      try {
        if (!(await ports.hasBot(dotId))) throw new Error("BOT_COMPUTER_ERASE_UNKNOWN_BOT");
        const runId = await ports.audit.startRun({
          botId: dotId,
          initiator: { kind: "person", sourceId: "owner" },
          action: "computer.erase",
        });
        try {
          const folders = await botComputerFolders(ports.paseoHome, dotId);
          await stopWork(dotId, folders);
          if (!access.current()) throw new Error("BOT_COMPUTER_ERASE_DENIED");
          const count = await emptyBotFolders(folders);
          if (count.remaining > 0)
            await ports.audit.failRun(runId, `${count.remaining} entries could not be removed`);
          return { type: "bot_computer_erased", serverId, dotId, ...count };
        } catch (error) {
          await ports.audit.failRun(runId, error).catch(() => undefined);
          throw error;
        }
      } finally {
        erasing.delete(dotId);
      }
    },
  };
}

export type BotComputerErase = ReturnType<typeof createBotComputerErase>;
