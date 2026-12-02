import type { SongRunAuditRequest, SongRunAuditResult } from "@getpaseo/protocol/song-run-audit";
import type { BotsRunAuditAsk } from "./ask.js";
import { auditEntriesToCsv } from "./csv.js";
import {
  SONG_RUN_AUDIT_QUERY_MAX_LIMIT,
  BotsRunAuditError,
  type BotsRunAuditAccess,
} from "./contracts.js";
import type { BotsRunAuditService } from "./service.js";

/** Session-facing Owner reads. Owner authority is checked by the service before parsing. */
export function createBotsRunAuditRpc(audit: BotsRunAuditService, asking?: BotsRunAuditAsk) {
  return {
    async execute(
      access: BotsRunAuditAccess,
      request: SongRunAuditRequest,
    ): Promise<SongRunAuditResult> {
      if (request.action === "query") {
        const entries = await audit.query(access, request.query);
        const limit = request.query.limit ?? SONG_RUN_AUDIT_QUERY_MAX_LIMIT;
        // A full page may have more behind it; a short page is the end.
        const last = entries[entries.length - 1];
        return {
          type: "entries",
          entries,
          nextBeforeSeq: entries.length >= limit && last ? last.seq : null,
        };
      }
      if (!access.ownerAllowed()) throw new BotsRunAuditError("SONG_RUN_AUDIT_DENIED");
      if (request.action === "ask_models" || request.action === "ask") {
        if (!asking) throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
        if (request.action === "ask_models")
          return { type: "models", models: (await asking.models(access)).slice(0, 2000) };
        return asking.ask(access, request);
      }
      // The export is itself audited, and the start row precedes the read.
      await audit.startRun({
        botId: "run-audit",
        initiator: { kind: "person", sourceId: "owner" },
        action: "audit.export",
      });
      const entries = await audit.exportEntries(access, request.query);
      return { type: "csv", csv: auditEntriesToCsv(entries), rows: entries.length };
    },
  };
}
