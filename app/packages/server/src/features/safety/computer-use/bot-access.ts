import { readFile } from "node:fs/promises";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../server/private-files.js";

export const MAX_COMPUTER_BOTS = 50;
const FileSchema = z.object({ botAgentIds: z.array(z.string().min(1).max(160)) });

/**
 * The Bots the local Owner switched on for this Windows computer (ADR-0398). Kept apart from the
 * daemon config, whose strict schema an older release could not read with a new field. A missing or
 * unreadable file switches no Bot on.
 */
export function createBotComputerAccess(
  file: string,
  platform: NodeJS.Platform = process.platform,
) {
  async function list(): Promise<string[]> {
    try {
      return FileSchema.parse(JSON.parse(await readFile(file, "utf8"))).botAgentIds;
    } catch {
      return [];
    }
  }
  return {
    supported: platform === "win32",
    list,
    allows: async (agentId: string) => platform === "win32" && (await list()).includes(agentId),
    async set(agentId: string, enabled: boolean): Promise<string[]> {
      const saved = await list();
      const others = saved.filter((id) => id !== agentId);
      const next = FileSchema.parse({ botAgentIds: enabled ? [...others, agentId] : others });
      if (next.botAgentIds.length > MAX_COMPUTER_BOTS) return saved;
      await writePrivateFileAtomic(file, JSON.stringify(next));
      return next.botAgentIds;
    },
  };
}
export type BotComputerAccess = ReturnType<typeof createBotComputerAccess>;

export interface BotComputerChoice {
  agentId: string;
  name: string | null;
}

/**
 * The Bots that need the switch: the ones the desktop refuses without it. A switched-on id with no
 * such agent left is still listed, so the Owner can always switch it off.
 */
export async function listBotComputerChoices(input: {
  agents: () => Promise<readonly { id: string; title?: string | null }[]>;
  isRefusedBot: (agentId: string) => Promise<boolean>;
  switchedOn: readonly string[];
}): Promise<BotComputerChoice[]> {
  const choices: BotComputerChoice[] = [];
  for (const agent of await input.agents()) {
    if (await input.isRefusedBot(agent.id))
      choices.push({ agentId: agent.id, name: agent.title ?? null });
  }
  for (const agentId of input.switchedOn) {
    if (!choices.some((choice) => choice.agentId === agentId))
      choices.push({ agentId, name: null });
  }
  return choices;
}
