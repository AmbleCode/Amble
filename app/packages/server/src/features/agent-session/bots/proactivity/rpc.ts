import {
  BotProactivityRequestSchema,
  type BotLooks,
  type BotProactivitySettings,
} from "@getpaseo/protocol/bot-proactivity";
import type { LookLog } from "./look-log.js";
import type { ProactivitySettingsStore } from "./settings.js";

export class BotsProactivityError extends Error {
  constructor(readonly code: "BOT_PROACTIVITY_DENIED" | "BOT_PROACTIVITY_INVALID") {
    super(code);
    this.name = "BotsProactivityError";
  }
}

/** Owner-session entry for the proactivity setting. Owner authority is checked before parsing and before the write. */
export function createBotsProactivityRpc(
  store: Pick<ProactivitySettingsStore, "get" | "update">,
  log?: Pick<LookLog, "list">,
) {
  return {
    async execute(
      access: { ownerAllowed(): boolean },
      raw: unknown,
    ): Promise<BotProactivitySettings | BotLooks> {
      if (!access.ownerAllowed()) throw new BotsProactivityError("BOT_PROACTIVITY_DENIED");
      const parsed = BotProactivityRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotsProactivityError("BOT_PROACTIVITY_INVALID");
      if (parsed.data.action === "get") return store.get();
      if (parsed.data.action === "looks")
        return { type: "bot_looks", looks: (await log?.list(parsed.data.agentIds)) ?? [] };
      if (!access.ownerAllowed()) throw new BotsProactivityError("BOT_PROACTIVITY_DENIED");
      return store.update(parsed.data.settings);
    },
  };
}
