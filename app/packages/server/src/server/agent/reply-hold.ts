import type { AgentProvider, AgentTimelineItem } from "./agent-sdk-types.js";

/**
 * Keeps one turn's reply off the timeline until a check has run, so a held reply is never shown or
 * pushed. Tool calls and everything else show as usual. If someone writes into the turn, the reply
 * is for them: it is released at once and not checked.
 */
export interface ReplyCheck {
  check(text: string): Promise<ReplyVerdict>;
}

export type ReplyVerdict =
  | { status: "pass" }
  | { status: "held"; reason: string }
  | { status: "unchecked" };

export const UNCHECKED_NOTE = "Not checked by the second model.";

export interface HeldItem {
  item: AgentTimelineItem;
  provider: AgentProvider;
  turnId?: string;
}

interface Hold extends ReplyCheck {
  clientMessageId: string;
  items: HeldItem[];
}

const SYSTEM_ENVELOPE = /^\s*<(paseo|amble|lyre)-/;

export class ReplyHolds {
  private readonly holds = new Map<string, Hold>();

  begin(agentId: string, clientMessageId: string, check: ReplyCheck): void {
    this.holds.set(agentId, { ...check, clientMessageId, items: [] });
  }

  /** The turn did not start. */
  abandon(agentId: string): void {
    this.holds.delete(agentId);
  }

  /**
   * `held` keeps the item back. `released` returns what was held, to be recorded before this item.
   */
  take(
    agentId: string,
    entry: HeldItem,
  ): { held: true } | { held: false; released: HeldItem[] } | null {
    const hold = this.holds.get(agentId);
    if (!hold) return null;
    const { item } = entry;
    if (item.type === "assistant_message") {
      hold.items.push(entry);
      return { held: true };
    }
    if (
      item.type === "user_message" &&
      item.clientMessageId !== hold.clientMessageId &&
      !SYSTEM_ENVELOPE.test(item.text)
    ) {
      this.holds.delete(agentId);
      return { held: false, released: hold.items };
    }
    return null;
  }

  /**
   * Ends the hold when the turn ends and returns what to record. A held reply comes back as a
   * notice, so the turn wrote no reply and its finish notifies nobody.
   */
  async settle(agentId: string, options: { canceled: boolean }): Promise<HeldItem[]> {
    const hold = this.holds.get(agentId);
    if (!hold) return [];
    const first = hold.items[0];
    const text = hold.items
      .map(({ item }) => (item.type === "assistant_message" ? item.text : ""))
      .join("")
      .trim();
    // A turn the person stopped is one they are watching.
    if (!first || !text || options.canceled) {
      this.holds.delete(agentId);
      return hold.items;
    }
    const verdict = await hold.check(text).catch((): ReplyVerdict => ({ status: "unchecked" }));
    // Someone wrote into the turn while it was checked, and the reply is already released.
    if (this.holds.get(agentId) !== hold) return [];
    this.holds.delete(agentId);
    const notice = (message: string): HeldItem => ({
      ...first,
      item: { type: "notification", level: "info", message },
    });
    if (verdict.status === "held") return [notice(`Held message. ${verdict.reason}\n${text}`)];
    if (verdict.status === "unchecked") return [...hold.items, notice(UNCHECKED_NOTE)];
    return hold.items;
  }

  /** Everything still held, for shutdown: shown unchecked, never lost. */
  drain(): Array<[string, HeldItem[]]> {
    const all = [...this.holds].map(([agentId, hold]): [string, HeldItem[]] => [
      agentId,
      hold.items,
    ]);
    this.holds.clear();
    return all;
  }
}
