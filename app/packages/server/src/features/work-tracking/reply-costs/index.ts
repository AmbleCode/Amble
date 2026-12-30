import path from "node:path";
import type { ReplyCostsSummary } from "@getpaseo/protocol/reply-costs";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { replyFrom } from "./reply.js";
import { evaluateMonthlyLimit, localMonthBounds, spendLimitMessage } from "./spend-limit.js";
import { createStore, type Store } from "./store.js";

const stores = new Map<string, Store>();

function storeFor(home: string): Store {
  let store = stores.get(home);
  if (!store) {
    store = createStore(path.join(home, "reply-costs"));
    stores.set(home, store);
  }
  return store;
}

export function readReplyCosts(home: string, since: string): Promise<ReplyCostsSummary> {
  return storeFor(home).summary(since);
}

/** Why no new turn may start this calendar month, or null while the cap allows one. */
export async function monthlySpendRefusal(options: {
  home: string;
  limitUsd: number;
  warn: (error: unknown, message: string) => void;
  now?: Date;
}): Promise<string | null> {
  const now = options.now ?? new Date();
  try {
    const summary = await readReplyCosts(options.home, localMonthBounds(now).start);
    const state = evaluateMonthlyLimit({ limitUsd: options.limitUsd, summary, now });
    return state.limited ? spendLimitMessage(state) : null;
  } catch (error) {
    // A broken cost ledger must not lock the person out of every chat.
    options.warn(error, "Could not read reply costs for the monthly limit");
    return null;
  }
}

/** Keeps the tokens and cost shown under each finished reply. Returns the function that stops. */
export function startReplyCosts(options: {
  home: string;
  agentManager: Pick<AgentManager, "subscribe" | "getAgent">;
  warn: (error: unknown, message: string) => void;
}): () => void {
  const store = storeFor(options.home);
  return options.agentManager.subscribe(
    (event) => {
      if (event.type !== "agent_stream" || event.event.type !== "turn_completed") return;
      const agent = options.agentManager.getAgent(event.agentId);
      if (!agent || agent.internal) return;
      const reply = replyFrom(
        event.event,
        { id: agent.id, title: agent.config.title ?? null, provider: agent.provider },
        new Date().toISOString(),
      );
      if (!reply) return;
      store
        .append(reply)
        .catch((error: unknown) => options.warn(error, "Could not save a reply cost"));
    },
    { replayState: false },
  );
}
