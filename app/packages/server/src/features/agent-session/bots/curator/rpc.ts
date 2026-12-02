import {
  BotCuratorRequestSchema,
  type BotCuratorRequest,
  type BotCuratorResult,
} from "@getpaseo/protocol/song-bot-curator";
import { BotCuratorError } from "./contracts.js";
import type { BotsCuratorService } from "./service.js";

/** ADR-0319 owner-session entry. Owner authority is checked before parsing and before replying. */
export function createBotsCuratorRpc(service: BotsCuratorService) {
  async function run(request: BotCuratorRequest): Promise<BotCuratorResult> {
    switch (request.action) {
      case "get_settings":
        return { type: "settings", settings: service.settings() };
      case "save_settings":
        return { type: "settings", settings: service.saveSettings(request.enabled) };
      case "preview": {
        const preview = await service.preview();
        return {
          type: "preview",
          settings: service.settings(),
          candidates: preview.candidates,
          skipped: preview.skipped,
        };
      }
      case "run": {
        const result = await service.run();
        return { type: "run", proposed: result.proposed, skipped: result.skipped };
      }
      case "pin":
        return {
          type: "pin",
          pinned: service.setPinned(request.skillName, request.projectId, request.scope, true),
        };
      case "unpin":
        return {
          type: "pin",
          pinned: service.setPinned(request.skillName, request.projectId, request.scope, false),
        };
      case "list_archived":
        return { type: "archived", items: await service.listArchived() };
      case "request_restore": {
        const restored = await service.requestRestore(request.proposalId);
        return { type: "restore_requested", proposalId: restored.proposalId };
      }
    }
  }

  return {
    async execute(access: { ownerAllowed(): boolean }, raw: unknown): Promise<BotCuratorResult> {
      if (!access.ownerAllowed()) throw new BotCuratorError("SONG_BOT_CURATOR_DENIED");
      const parsed = BotCuratorRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotCuratorError("SONG_BOT_CURATOR_INVALID");
      const result = await run(parsed.data);
      if (!access.ownerAllowed()) throw new BotCuratorError("SONG_BOT_CURATOR_DENIED");
      return result;
    },
  };
}
