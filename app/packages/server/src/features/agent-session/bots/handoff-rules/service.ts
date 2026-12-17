import { BotsRequestSchema, BotsResultSchema, type BotsResult } from "@getpaseo/protocol/bots";
import {
  DEFAULT_BOT_HANDOFF_RULE,
  type BotHandoffRule,
} from "@getpaseo/protocol/bot-handoff-rules";

/** Only Bots with a narrowing rule are kept; a Bot that is absent has the default. */
export type BotHandoffRules = Record<string, BotHandoffRule>;

export interface BotHandoffRulePersistence {
  /** Empty when nothing was ever saved. Throws when a saved file cannot be read. */
  load(): Promise<BotHandoffRules>;
  save(rules: BotHandoffRules, assertCurrent: () => void): Promise<void>;
}

export interface BotHandoffRuleAccess {
  actor: string;
  current(): boolean;
}

export class BotHandoffRuleError extends Error {
  readonly code: "BOTS_DENIED" | "BOTS_INVALID" | "BOTS_LIMIT" | "BOTS_UNAVAILABLE";
  constructor(code: BotHandoffRuleError["code"]) {
    super(code);
    this.code = code;
  }
}

const LIMIT = 256;

/**
 * The Owner-only service for each Bot's "Can hand work to" rule. Only the `handoff_rule` and
 * `set_handoff_rule` actions of `bot.bots.request` reach it; no agent tool does. One serial writer
 * owns the file, and a file that cannot be read is never treated as "no rules".
 */
export class BotHandoffRuleService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly persistence: BotHandoffRulePersistence) {}

  /** The host's own read for enforcement. Throws when the saved file cannot be read. */
  async rules(): Promise<BotHandoffRules> {
    await this.tail;
    return this.persistence.load();
  }

  execute(
    access: BotHandoffRuleAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<BotsResult> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && !signal?.aborted && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new BotHandoffRuleError("BOTS_DENIED");
    };
    // Authenticate before touching even the shape of a supplied payload.
    try {
      assertCurrent();
    } catch (error) {
      return Promise.reject(error);
    }
    const run = this.tail.then(async (): Promise<BotsResult> => {
      assertCurrent();
      try {
        const parsed = BotsRequestSchema.safeParse(input);
        if (
          !parsed.success ||
          (parsed.data.action !== "handoff_rule" && parsed.data.action !== "set_handoff_rule")
        )
          throw new BotHandoffRuleError("BOTS_INVALID");
        const request = parsed.data;
        const rules = await this.persistence.load();
        assertCurrent();
        let rule = Object.hasOwn(rules, request.botId)
          ? rules[request.botId]!
          : DEFAULT_BOT_HANDOFF_RULE;
        if (request.action === "set_handoff_rule") {
          rule = {
            mode: request.rule.mode,
            botIds: request.rule.mode === "only" ? [...new Set(request.rule.botIds)] : [],
          };
          const updated = { ...rules };
          if (rule.mode === "default") delete updated[request.botId];
          else updated[request.botId] = rule;
          if (Object.keys(updated).length > LIMIT) throw new BotHandoffRuleError("BOTS_LIMIT");
          await this.persistence.save(updated, assertCurrent);
          assertCurrent();
        }
        return BotsResultSchema.parse({ type: "handoff_rule", botId: request.botId, rule });
      } catch (error) {
        if (error instanceof BotHandoffRuleError) throw error;
        throw new BotHandoffRuleError("BOTS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    return run;
  }
}
