import {
  SongComputerAutoReviewRequestSchema,
  type SongComputerAutoReviewRequest,
  type SongComputerLegacyAutoReviewResult,
} from "@getpaseo/protocol/song-computer";
import { BotsAutoReviewActError } from "./contracts.js";
import type { BotsAutoReviewAct } from "./service.js";

/**
 * Owner session entry for the auto-review act setting (ADR-0183), on the existing `song.computer.request`.
 * Only the Owner reaches it: the session's Owner gate, then the same checks here, before anything is read.
 * An agent or Viewer is refused with nothing evaluated. There is no agent tool for any of it.
 *
 * Turning it ON needs the sign-off record. Turning it OFF (one Bot, or the kill switch) never does: the
 * Owner can always switch it off. Nothing here loosens a Bot's rules or grants anything.
 */
export interface BotsAutoReviewActRpcAccess {
  ownerId: string;
  callerId: string;
  actor: "owner" | "agent";
  authorize(): Promise<boolean>;
}
export interface BotsAutoReviewActRpcPorts {
  serverId: string;
  act: BotsAutoReviewAct;
  /** The same enrolled, owner-authorized Bot scope the computer service uses; null when it is not this Bot's. */
  scope(
    access: BotsAutoReviewActRpcAccess,
    agentId: string,
  ): Promise<{ dotId: string; workspaceId: string } | null>;
}

const fail = (code: string): never => {
  throw new Error(code);
};

export function createBotsAutoReviewActRpc(ports: BotsAutoReviewActRpcPorts) {
  return {
    async execute(
      access: BotsAutoReviewActRpcAccess,
      raw: SongComputerAutoReviewRequest,
      signal?: AbortSignal,
    ): Promise<SongComputerLegacyAutoReviewResult> {
      if (
        signal?.aborted ||
        access.actor !== "owner" ||
        access.ownerId !== "owner" ||
        !(await access.authorize())
      )
        return fail("SONG_COMPUTER_DENIED");
      const parsed = SongComputerAutoReviewRequestSchema.safeParse(raw);
      if (!parsed.success) return fail("SONG_COMPUTER_INVALID");
      const request = parsed.data;
      if (request.serverId !== ports.serverId) return fail("SONG_COMPUTER_DENIED");
      const scope = await ports.scope(access, request.agentId);
      if (!scope || scope.dotId !== request.dotId || scope.workspaceId !== request.workspaceId)
        return fail("SONG_COMPUTER_DENIED");
      if (signal?.aborted || !(await access.authorize())) return fail("SONG_COMPUTER_DENIED");
      const { serverId, agentId, dotId, workspaceId } = request;
      const target = { serverId, agentId, dotId, workspaceId };
      try {
        if (request.action === "autoreview_enable")
          await ports.act.enable(agentId, {
            maxPerHour: request.maxPerHour ?? 20,
            maxPerDay: request.maxPerDay ?? 200,
          });
        else if (request.action === "autoreview_disable") await ports.act.disable(agentId);
        else if (request.action === "autoreview_kill") await ports.act.killAll();
        const status = await ports.act.status(agentId);
        if (!(await access.authorize()) || signal?.aborted) return fail("SONG_COMPUTER_DENIED");
        const outcome =
          request.action === "autoreview_enable"
            ? "enabled"
            : request.action === "autoreview_disable"
              ? "disabled"
              : request.action === "autoreview_kill"
                ? "killed"
                : "read";
        return { type: "song_computer_autoreview", target, outcome, ...status };
      } catch (error) {
        return fail(
          error instanceof BotsAutoReviewActError
            ? error.code
            : "SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE",
        );
      }
    },
  };
}
export type BotsAutoReviewActRpc = ReturnType<typeof createBotsAutoReviewActRpc>;
