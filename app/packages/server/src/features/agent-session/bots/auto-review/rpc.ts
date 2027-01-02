import {
  BotComputerAutoReviewRequestSchema,
  type BotComputerAutoReviewRequest,
  type BotComputerAutoReviewResult,
  type BotComputerAutoReviewTargetsResult,
  type BotComputerLegacyAutoReviewResult,
} from "@getpaseo/protocol/bot-computer";
import { BotsAutoReviewError } from "./contracts.js";
import type { BotsAutoReviewService } from "./service.js";

/**
 * Owner session entry for auto-review, on the existing `bot.computer.request`. Only the Owner
 * reaches it: the session's Owner gate, then the same checks here, before anything is read. An
 * agent, a Viewer or an unpaired caller is refused with nothing evaluated. There is no agent tool
 * for any of it. Turning it off is always allowed.
 */
export interface BotsAutoReviewRpcAccess {
  ownerId: string;
  callerId: string;
  actor: "owner" | "agent";
  authorize(): Promise<boolean>;
}
export interface BotsAutoReviewRpcPorts {
  serverId: string;
  service: BotsAutoReviewService;
  /** The same enrolled, owner-authorized Bot scope the computer service uses; null when it is not this Bot's. */
  scope(
    access: BotsAutoReviewRpcAccess,
    agentId: string,
  ): Promise<{ dotId: string; workspaceId: string } | null>;
}

const fail = (code: string): never => {
  throw new BotsAutoReviewError(code);
};

/** A previous-release client sends the old limit fields and no provider on enable. */
function isLegacyRequest(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const value = raw as { action?: unknown; provider?: unknown; maxPerHour?: unknown };
  return (
    value.action === "autoreview_enable" &&
    value.provider === undefined &&
    value.maxPerHour !== undefined
  );
}

/** What one non-legacy action does, and the optional reading or replay to return. */
async function applyAction(
  service: BotsAutoReviewService,
  request: BotComputerAutoReviewRequest,
): Promise<{
  outcome: BotComputerAutoReviewResult["outcome"];
  reading: BotComputerAutoReviewResult["reading"];
  replay: BotComputerAutoReviewResult["replay"];
}> {
  switch (request.action) {
    case "autoreview_enable": {
      const { provider, model, acknowledgement } = request;
      if (!provider || !model || !acknowledgement) fail("BOT_AUTOREVIEW_INVALID");
      await service.enable({
        provider: provider!,
        model: model!,
        guidance: request.guidance ?? null,
        acknowledgement: acknowledgement!,
      });
      return { outcome: "enabled", reading: null, replay: null };
    }
    case "autoreview_disable":
      await service.disable();
      return { outcome: "disabled", reading: null, replay: null };
    case "autoreview_kill":
      await service.kill();
      return { outcome: "killed", reading: null, replay: null };
    case "autoreview_guidance_check":
      return {
        outcome: "guidance_checked",
        reading: await service.checkGuidance(request.text),
        replay: null,
      };
    case "autoreview_guidance_save": {
      const saved = await service.saveGuidance(request.text);
      return { outcome: "guidance_saved", reading: saved.reading, replay: null };
    }
    case "autoreview_replay":
      return { outcome: "replayed", reading: null, replay: await service.replay(request.limit) };
    default:
      return { outcome: "read", reading: null, replay: null };
  }
}

function legacyOutcome(action: BotComputerAutoReviewRequest["action"]) {
  if (action === "autoreview_disable") return "disabled" as const;
  if (action === "autoreview_kill") return "killed" as const;
  return "read" as const;
}

export function createBotsAutoReviewRpc(ports: BotsAutoReviewRpcPorts) {
  return {
    // oxlint-disable-next-line complexity -- the Owner gate twice, the legacy shape and one action dispatch.
    async execute(
      access: BotsAutoReviewRpcAccess,
      raw: BotComputerAutoReviewRequest,
      signal?: AbortSignal,
    ): Promise<
      | BotComputerAutoReviewResult
      | BotComputerLegacyAutoReviewResult
      | BotComputerAutoReviewTargetsResult
    > {
      if (
        signal?.aborted ||
        access.actor !== "owner" ||
        access.ownerId !== "owner" ||
        !(await access.authorize())
      )
        return fail("BOT_COMPUTER_DENIED");
      const parsed = BotComputerAutoReviewRequestSchema.safeParse(raw);
      if (!parsed.success) return fail("BOT_AUTOREVIEW_INVALID");
      const request = parsed.data;
      if (request.serverId !== ports.serverId) return fail("BOT_COMPUTER_DENIED");
      const scope = await ports.scope(access, request.agentId);
      if (!scope || scope.dotId !== request.dotId || scope.workspaceId !== request.workspaceId)
        return fail("BOT_COMPUTER_DENIED");
      if (signal?.aborted || !(await access.authorize())) return fail("BOT_COMPUTER_DENIED");
      const { serverId, agentId, dotId, workspaceId } = request;
      const target = { serverId, agentId, dotId, workspaceId };
      try {
        if (isLegacyRequest(raw)) {
          // Disabling is safe and useful from an old client. Enabling is not: it cannot choose a provider,
          // guidance or the acknowledgement, so the old control is told there is nothing to show.
          if (request.action === "autoreview_disable" || request.action === "autoreview_kill")
            await ports.service.disable();
          return {
            type: "bot_computer_autoreview",
            target,
            outcome: legacyOutcome(request.action),
            signedOff: false,
            setting: null,
            shadow: null,
            used: null,
            recent: [],
          } satisfies BotComputerLegacyAutoReviewResult;
        }
        if (
          request.action === "autoreview_targets_read" ||
          request.action === "autoreview_targets_save"
        ) {
          const targets =
            request.action === "autoreview_targets_save"
              ? await ports.service.saveTargets(request.targets)
              : await ports.service.targets();
          return { type: "bot_computer_autoreview_targets", target, targets };
        }
        const answer = await applyAction(ports.service, request);
        const status = await ports.service.status();
        if (!(await access.authorize()) || signal?.aborted) return fail("BOT_COMPUTER_DENIED");
        return {
          type: "bot_computer_autoreview",
          target,
          outcome: answer.outcome,
          mode: status.mode,
          enabled: status.enabled,
          setting: status.setting,
          models: status.models,
          guidance: status.guidance,
          reading: answer.reading,
          replay: answer.replay,
          chainOk: status.chainOk,
          recent: status.recent,
        };
      } catch (error) {
        return fail(
          error instanceof BotsAutoReviewError ? error.code : "BOT_AUTOREVIEW_UNAVAILABLE",
        );
      }
    },
  };
}
export type BotsAutoReviewRpc = ReturnType<typeof createBotsAutoReviewRpc>;
