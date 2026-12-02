import {
  BotImportRequestSchema,
  type BotImportRequest,
  type BotImportResult,
} from "@getpaseo/protocol/song-bot-import";
import { BotImportError } from "./service.js";
import type { BotsImportService } from "./service.js";

/**
 * ADR-0319 owner-session entry. Owner authority is checked before the package text is read or
 * parsed. There is no create operation: the review screen grants no authority.
 */
export function createBotsImportRpc(service: BotsImportService) {
  async function run(request: BotImportRequest): Promise<BotImportResult> {
    switch (request.action) {
      case "preview":
        return service.preview(request.json);
    }
  }

  return {
    async execute(access: { ownerAllowed(): boolean }, raw: unknown): Promise<BotImportResult> {
      if (!access.ownerAllowed()) throw new BotImportError("SONG_BOT_IMPORT_DENIED");
      const parsed = BotImportRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotImportError("SONG_BOT_IMPORT_INVALID");
      const result = await run(parsed.data);
      if (!access.ownerAllowed()) throw new BotImportError("SONG_BOT_IMPORT_DENIED");
      return result;
    },
  };
}
