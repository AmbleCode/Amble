import {
  BotCheckpointsRequestSchema,
  type BotCheckpointSummary,
  type BotCheckpointsRequest,
  type BotCheckpointsResult,
} from "@getpaseo/protocol/song-bot-checkpoints";
import { BotCheckpointsError } from "./contracts.js";
import type { BotsCheckpointsService } from "./service.js";

function summary(record: {
  id: string;
  botId: string;
  createdAt: number;
  trigger: BotCheckpointSummary["trigger"];
  files: number;
  bytes: number;
}): BotCheckpointSummary {
  return {
    id: record.id,
    botId: record.botId,
    createdAt: record.createdAt,
    trigger: record.trigger,
    files: record.files,
    bytes: record.bytes,
  };
}

/**
 * ADR-0319 owner-session entry. Owner authority is checked before the request is parsed and again
 * before a result is returned. No agent tool reaches this, and no action creates a sandbox.
 */
export function createBotsCheckpointsRpc(service: BotsCheckpointsService) {
  async function run(request: BotCheckpointsRequest): Promise<BotCheckpointsResult> {
    switch (request.action) {
      case "get_settings":
        return { type: "settings", settings: service.settings() };
      case "save_settings":
        return { type: "settings", settings: service.saveSettings(request.enabled) };
      case "list":
        return {
          type: "checkpoints",
          // A client that did not ask for daily copies cannot parse their trigger.
          checkpoints: (await service.list(request.botId))
            .filter((row) => request.includeDaily || row.trigger !== "daily")
            .map(summary),
        };
      case "snapshot": {
        const result = await service.snapshot(request.botId);
        return {
          type: "snapshot",
          created: result.created,
          checkpoint: result.checkpoint ? summary(result.checkpoint) : null,
        };
      }
      case "show": {
        const shown = await service.show(request.botId, request.checkpointId);
        if (shown.checkpoint.trigger === "daily" && !request.includeDaily)
          throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
        return {
          type: "checkpoint",
          checkpoint: summary(shown.checkpoint),
          changes: shown.changes,
          truncated: shown.truncated,
        };
      }
      case "restore": {
        const restored = await service.restore(request.botId, request.checkpointId);
        return {
          type: "restored",
          restored: true,
          safetyCheckpointId: restored.safetyCheckpointId,
          changedFiles: restored.changedFiles,
        };
      }
    }
  }

  return {
    async execute(
      access: { ownerAllowed(): boolean },
      raw: unknown,
    ): Promise<BotCheckpointsResult> {
      if (!access.ownerAllowed()) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_DENIED");
      const parsed = BotCheckpointsRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_INVALID");
      const result = await run(parsed.data);
      if (!access.ownerAllowed()) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_DENIED");
      return result;
    },
  };
}
