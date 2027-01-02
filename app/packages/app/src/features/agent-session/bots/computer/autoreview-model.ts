import type {
  BotAutoReviewTargets,
  BotComputerAutoReviewRequest,
  BotComputerAutoReviewTargetsResult,
  BotComputerAutoReviewResult,
  BotComputerLegacyAutoReviewResult,
  BotComputerTarget,
} from "@getpaseo/protocol/bot-computer";

/**
 * The Owner's auto-review setting (ADR-0160 Part B). Pure transport: the host decides everything
 * (manual by default, the chosen provider, the guidance check, the chain, every decision).
 * This only asks and shows the answer. An older host rejects the actions, which hides the control.
 */
export type AutoReviewStatus = Pick<
  BotComputerAutoReviewResult,
  "mode" | "enabled" | "setting" | "models" | "guidance" | "chainOk" | "recent"
> & {
  reading: BotComputerAutoReviewResult["reading"];
  replay: BotComputerAutoReviewResult["replay"];
};
export interface BotAutoReviewPort {
  load(): Promise<AutoReviewStatus>;
  enable(input: {
    provider: string;
    model: string;
    guidance: string | null;
    acknowledgement: string;
  }): Promise<AutoReviewStatus>;
  disable(): Promise<AutoReviewStatus>;
  killAll(): Promise<AutoReviewStatus>;
  checkGuidance(text: string): Promise<AutoReviewStatus>;
  saveGuidance(text: string): Promise<AutoReviewStatus>;
  replay(limit: number): Promise<AutoReviewStatus>;
  /** What the second model reviews. Rejects on a host older than these switches. */
  loadTargets(): Promise<BotAutoReviewTargets>;
  saveTargets(targets: BotAutoReviewTargets): Promise<BotAutoReviewTargets>;
}

/** An older host answers an action it does not know with its own protocol failure; that hides the control. */
export const AUTOREVIEW_UNSUPPORTED = "BOT_COMPUTER_UNSUPPORTED";
export const AUTOREVIEW_ACK =
  "I understand that a model I chose may allow ordinary Bot actions without asking me, that it may deny a dangerous action, that every automatic decision is recorded, and that any error, timeout or unclear answer asks me instead.";
export const AUTOREVIEW_GUIDANCE_MAX = 2000;
export const AUTOREVIEW_REPLAY_MAX = 50;
export const AUTOREVIEW_REPLAY_DEFAULT = 25;

function failure(error: unknown): Error {
  const message = error instanceof Error ? error.message : "";
  if (/^(Unknown request|Invalid message)/i.test(message)) return new Error(AUTOREVIEW_UNSUPPORTED);
  return /^BOT_[A-Z_]+$/.test(message) ? new Error(message) : new Error("BOT_COMPUTER_UNAVAILABLE");
}

export function createBotAutoReviewPort(
  target: BotComputerTarget,
  request: (
    request: BotComputerAutoReviewRequest,
  ) => Promise<
    | BotComputerAutoReviewResult
    | BotComputerLegacyAutoReviewResult
    | BotComputerAutoReviewTargetsResult
  >,
): BotAutoReviewPort {
  const targets = async (body: BotComputerAutoReviewRequest): Promise<BotAutoReviewTargets> => {
    try {
      const result = await request(body);
      if (result.type !== "bot_computer_autoreview_targets")
        throw new Error(AUTOREVIEW_UNSUPPORTED);
      return result.targets;
    } catch (error) {
      throw failure(error);
    }
  };
  const send = async (body: BotComputerAutoReviewRequest): Promise<AutoReviewStatus> => {
    try {
      const result = await request(body);
      if (result.type !== "bot_computer_autoreview") throw new Error("BOT_COMPUTER_UNAVAILABLE");
      if (!("mode" in result)) throw new Error(AUTOREVIEW_UNSUPPORTED);
      const { mode, enabled, setting, models, guidance, chainOk, recent, reading, replay } = result;
      return { mode, enabled, setting, models, guidance, chainOk, recent, reading, replay };
    } catch (error) {
      throw failure(error);
    }
  };
  return {
    load: () => send({ action: "autoreview_read", ...target }),
    enable: (input) =>
      send({
        action: "autoreview_enable",
        ...target,
        ...input,
        guidance: input.guidance ?? undefined,
      }),
    disable: () => send({ action: "autoreview_disable", ...target }),
    killAll: () => send({ action: "autoreview_kill", ...target }),
    checkGuidance: (text) => send({ action: "autoreview_guidance_check", ...target, text }),
    saveGuidance: (text) => send({ action: "autoreview_guidance_save", ...target, text }),
    replay: (limit) => send({ action: "autoreview_replay", ...target, limit }),
    loadTargets: () => targets({ action: "autoreview_targets_read", ...target }),
    saveTargets: (next) => targets({ action: "autoreview_targets_save", ...target, targets: next }),
  };
}
