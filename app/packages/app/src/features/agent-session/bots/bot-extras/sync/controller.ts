import { z } from "zod";
import type { BotsRequest, BotsResult } from "@getpaseo/protocol/bots";
import type { BotExtrasStore } from "../store";
import { planExtrasRound, type ExtrasRound } from "./merge";

export const BOT_EXTRAS_SYNC_KEY = "amble-bot-extras-sync-v1";
const REPLACED_LIMIT = 50;

const items = z.record(z.string(), z.unknown());
const SyncStateSchema = z.object({
  bases: z.record(z.string(), items),
  replaced: z
    .array(z.object({ serverId: z.string(), key: z.string(), value: z.unknown(), at: z.number() }))
    .default([]),
});
export type ExtrasSyncState = z.infer<typeof SyncStateSchema>;

export interface ExtrasSyncStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/** An unreadable record is rebuilt: with nothing agreed, a merge only ever adds. */
async function loadState(storage: ExtrasSyncStorage): Promise<ExtrasSyncState> {
  try {
    const raw = await storage.getItem(BOT_EXTRAS_SYNC_KEY);
    if (raw) return SyncStateSchema.parse(JSON.parse(raw));
  } catch {
    /* Rebuilt below. */
  }
  return { bases: {}, replaced: [] };
}

export interface ExtrasSyncPorts {
  serverId: string;
  store: BotExtrasStore;
  storage: ExtrasSyncStorage;
  request(input: BotsRequest): Promise<BotsResult>;
  current(): boolean;
  /** Null until the computer's Bots are known, as ownership depends on them. */
  speaksFor(): ((kind: "bot" | "project", id: string) => boolean) | null;
  /** The computers this device is linked to. */
  computers(): readonly string[];
  createId(): string;
  now(): number;
}

// One round at a time across computers, so two of them never both take a new preset.
let queue: Promise<unknown> = Promise.resolve();

async function round(ports: ExtrasSyncPorts): Promise<void> {
  const speaksFor = ports.speaksFor();
  if (!speaksFor || !ports.current()) return;
  const result = await ports.request({ action: "extras" });
  if (result.type !== "extras" || !ports.current()) return;
  const state = await loadState(ports.storage);
  const { serverId } = ports;
  const others = ports.computers().filter((id) => id !== serverId);
  const planned: ExtrasRound[] = [];
  await ports.store.change((extras) => {
    const plan = planExtrasRound({
      extras,
      base: state.bases[serverId] ?? {},
      remote: result.items,
      speaksFor,
      serverId,
      heldElsewhere: new Set(others.flatMap((id) => Object.keys(state.bases[id] ?? {}))),
      createId: ports.createId,
    });
    planned.push(plan);
    return plan.extras;
  });
  const plan = planned[0];
  if (!plan || !ports.current()) return;
  const replaced = [
    ...state.replaced,
    ...plan.replaced.map((row) => ({ ...row, serverId, at: ports.now() })),
  ].slice(-REPLACED_LIMIT);
  const save = (base: Record<string, unknown>) =>
    ports.storage.setItem(
      BOT_EXTRAS_SYNC_KEY,
      JSON.stringify({ bases: { ...state.bases, [serverId]: base }, replaced }),
    );
  if (Object.keys(plan.changes).length === 0) return save(plan.base);
  // First what both sides already hold, so a refused or lost send is not read as a second edit.
  const agreed = { ...plan.base };
  for (const key of Object.keys(plan.changes)) {
    const before = state.bases[serverId]?.[key];
    if (before === undefined) delete agreed[key];
    else agreed[key] = before;
  }
  await save(agreed);
  const sent = await ports.request({
    action: "save_extras",
    expectedGeneration: result.generation,
    changes: plan.changes,
  });
  // A conflict is merged again on the next round.
  if (sent.type === "extras" && ports.current()) await save(plan.base);
}

export function syncExtrasOnce(ports: ExtrasSyncPorts): Promise<void> {
  const run = queue.then(() => round(ports));
  queue = run.catch(() => undefined);
  return run;
}
