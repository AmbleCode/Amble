// Read once while the chat service restores its state synchronously.
// oxlint-disable-next-line paseo/no-sync-io
import { existsSync, readFileSync, statSync } from "node:fs";
import { z } from "zod";
import {
  ChannelAgentConnectionConfigSchema,
  type ChannelAgentConnectionConfig,
} from "@getpaseo/protocol/channel-agent";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

const MAX_BYTES = 262_144;
const TargetsSchema = z
  .object({
    targets: z
      .array(
        z
          .object({
            connectionId: z.string().min(1).max(160),
            revision: z.string().uuid(),
            enabled: z.boolean(),
            bot: z
              .object({
                agentId: z.string().min(1).max(160),
                dotId: z.string().min(1).max(160),
                ownSendersOnly: z.boolean().optional(),
              })
              .strict(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
type Targets = z.infer<typeof TargetsSchema>["targets"];

export interface SavedChannelConnection {
  revision: string;
  config: ChannelAgentConnectionConfig;
}

/**
 * Where a connection's Bot is saved (ADR-0351). The connection list is strict-parsed by every host,
 * so a field an older one does not know would stop it starting. The list therefore keeps a Bot
 * connection as a disabled General chat one, and the Bot and the real enabled state live here. A
 * host rolled back to an older release starts and sends the Bot's messages nowhere.
 */
export function createChannelBotTargetStore(file: string, onInvalid?: () => void) {
  let written: string | undefined;
  function read(): Targets {
    if (!existsSync(file)) return [];
    try {
      if (statSync(file).size > MAX_BYTES) throw new Error("CHANNEL_BOT_TARGETS_INVALID");
      return TargetsSchema.parse(JSON.parse(readFileSync(file, "utf8"))).targets;
    } catch {
      onInvalid?.();
      return [];
    }
  }
  return {
    /** Puts each Bot back. One saved for another revision is ignored: the connection stays off. */
    restore(connections: SavedChannelConnection[]): SavedChannelConnection[] {
      const targets = read();
      return connections.map((entry) => {
        const target = targets.find(
          (saved) =>
            saved.connectionId === entry.config.connectionId && saved.revision === entry.revision,
        );
        if (!target) return entry;
        const merged = ChannelAgentConnectionConfigSchema.safeParse({
          ...entry.config,
          enabled: target.enabled,
          bot: target.bot,
        });
        return merged.success ? { revision: entry.revision, config: merged.data } : entry;
      });
    },
    /**
     * Saves the Bots, then returns the connections as an older host may read them. Call this before
     * writing that list: a stop between the two writes leaves a Bot connection off, never rerouted.
     */
    separate(connections: SavedChannelConnection[]): SavedChannelConnection[] {
      const targets: Targets = [];
      const stored = connections.map((entry) => {
        const { bot, ...config } = entry.config;
        if (!bot) return entry;
        targets.push({
          connectionId: config.connectionId,
          revision: entry.revision,
          enabled: config.enabled,
          bot,
        });
        return { revision: entry.revision, config: { ...config, enabled: false } };
      });
      if (targets.length || written !== undefined || existsSync(file)) {
        const body = `${JSON.stringify({ targets })}\n`;
        if (body !== written) writePrivateFileAtomicSync(file, body);
        written = body;
      }
      return stored;
    },
  };
}
