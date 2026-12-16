/**
 * The host store for standing intents and the matching kernel.
 *
 * Adapted from OpenClaw's standing-intents.ts and standing-intents-kernel.ts (tag v2026.12.11,
 * MIT, Copyright (c) 2026 OpenClaw Foundation; the notice is in model.ts and in
 * legal/licenses/openclaw-v2026.12.11-MIT.txt), changed by Amble Contributors: one private JSON
 * file replaces the per-agent SQLite database, lifecycle maintenance runs on each operation instead
 * of a scheduler, and the keyword prefilter is a token-set check over the owner's own rows.
 * See app/MODIFICATIONS.md.
 *
 * No model call, network call or hosted service is involved. Matching is a pure function of the
 * stored rows, the clock and the turn.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../server/private-files.js";
import {
  DEFAULT_INTENT_COOLDOWN_SECONDS,
  DEFAULT_INTENT_EXPIRY_MS,
  DEFAULT_INTENT_MAX_FIRES,
  INTENT_ACTIVE_LIMIT,
  INTENT_INJECTION_MAX_COUNT,
  INTENT_MATCH_CANDIDATE_LIMIT,
  INTENT_TERMINAL_RETENTION_MS,
  LIVE_STATUSES,
  StandingIntentRowSchema,
  buildContext,
  encodeChannelScope,
  encodeSenderScope,
  fitsContext,
  preparePrompt,
  scopeOf,
  toIntent,
  triggerMatches,
  type StandingIntent,
  type StandingIntentRow,
  type StandingIntentStatus,
} from "./model.js";

const FileSchema = z.strictObject({
  version: z.literal(1),
  intents: z.array(StandingIntentRowSchema).max(4096),
});

type StandingIntentErrorCode =
  | "STANDING_INTENT_UNREADABLE"
  | "STANDING_INTENT_LIMIT"
  | "STANDING_INTENT_INVALID";
export class StandingIntentError extends Error {
  readonly code: StandingIntentErrorCode;
  constructor(code: StandingIntentErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface CreateStandingIntentInput {
  ownerKey: string;
  description: string;
  triggerKeywords: string[];
  channelScope: string | null;
  senderScope: string | null;
  /** The encoded identity of the creating person (see `encodeSenderScope`). */
  creatorSender: string;
  expiresAt?: number;
  maxFires?: number;
  cooldownSeconds?: number;
  sourceAgentId?: string | null;
}

/** Where a turn happened. The host builds it from the admitted message, never from message text. */
export interface StandingIntentTurn {
  ownerKey: string;
  provider: string;
  accountId?: string;
  channelId?: string;
  senderId: string;
  prompt: string;
}

export interface FiredIntent {
  id: string;
  description: string;
  createdAt: number;
}

export interface StandingIntentStoreOptions {
  directory: string;
  now?: () => number;
  newId?: () => string;
}

export function createStandingIntentStore(options: StandingIntentStoreOptions) {
  const file = path.join(options.directory, "standing-intents.json");
  const now = options.now ?? Date.now;
  const newId = options.newId ?? randomUUID;
  let rows: StandingIntentRow[] | undefined;

  async function load(): Promise<StandingIntentRow[]> {
    if (rows) return rows;
    try {
      rows = FileSchema.parse(JSON.parse(await readFile(file, "utf8"))).intents;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") rows = [];
      // A damaged file is never replaced by an empty one: the owner keeps it to repair or delete.
      else throw new StandingIntentError("STANDING_INTENT_UNREADABLE");
    }
    return rows;
  }
  async function save(next: StandingIntentRow[]) {
    await writePrivateFileAtomic(file, JSON.stringify({ version: 1, intents: next }));
    rows = next;
  }

  /** Operations run one at a time, each against the newest committed rows. */
  let tail: Promise<unknown> = Promise.resolve();
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const run = tail.then(operation, operation);
    tail = run.catch(() => undefined);
    return run;
  }

  /**
   * Expire what ran out, re-arm what finished its cooldown, drop old finished rows. Returns the
   * maintained rows (never mutating the committed array) and whether anything changed.
   */
  function maintain(current: StandingIntentRow[], nowMs: number) {
    let changed = false;
    const next: StandingIntentRow[] = [];
    for (const row of current) {
      let value = row;
      if (LIVE_STATUSES.includes(value.status) && value.expiresAt <= nowMs) {
        value = { ...value, status: "expired", closedAt: value.expiresAt };
      } else if (
        value.status === "fired" &&
        value.fireCount < value.maxFires &&
        value.lastFiredAt !== null &&
        value.lastFiredAt + value.cooldownSeconds * 1_000 <= nowMs
      ) {
        value = { ...value, status: "armed" };
      }
      if (
        !LIVE_STATUSES.includes(value.status) &&
        (value.closedAt ?? value.createdAt) + INTENT_TERMINAL_RETENTION_MS <= nowMs
      ) {
        changed = true;
        continue;
      }
      if (value !== row) changed = true;
      next.push(value);
    }
    return { rows: next, changed };
  }
  async function maintained() {
    const current = await load();
    const result = maintain(current, now());
    if (result.changed) await save(result.rows);
    return result.rows;
  }

  const order = (a: StandingIntentRow, b: StandingIntentRow) =>
    a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  return {
    create(input: CreateStandingIntentInput): Promise<StandingIntent> {
      return serial(async () => {
        const current = await maintained();
        if (
          current.filter(
            (row) => row.ownerKey === input.ownerKey && LIVE_STATUSES.includes(row.status),
          ).length >= INTENT_ACTIVE_LIMIT
        )
          throw new StandingIntentError("STANDING_INTENT_LIMIT");
        const createdAt = now();
        const row = StandingIntentRowSchema.safeParse({
          id: newId(),
          ownerKey: input.ownerKey,
          description: input.description,
          triggerKeywords: input.triggerKeywords,
          channelScope: input.channelScope,
          senderScope: input.senderScope,
          creatorSender: input.creatorSender,
          status: "armed",
          expiresAt: input.expiresAt ?? createdAt + DEFAULT_INTENT_EXPIRY_MS,
          maxFires: input.maxFires ?? DEFAULT_INTENT_MAX_FIRES,
          fireCount: 0,
          cooldownSeconds: input.cooldownSeconds ?? DEFAULT_INTENT_COOLDOWN_SECONDS,
          lastFiredAt: null,
          createdAt,
          closedAt: null,
          sourceAgentId: input.sourceAgentId ?? null,
        } satisfies StandingIntentRow);
        if (!row.success || row.data.expiresAt <= createdAt)
          throw new StandingIntentError("STANDING_INTENT_INVALID");
        await save([...current, row.data]);
        return toIntent(row.data);
      });
    },

    /** An owner key's intents. `creatorSender` narrows to one person (the agent tool's view). */
    list(params: {
      ownerKey: string;
      creatorSender?: string;
      status?: StandingIntentStatus;
    }): Promise<StandingIntent[]> {
      return serial(async () =>
        (await maintained())
          .filter(
            (row) =>
              row.ownerKey === params.ownerKey &&
              (params.creatorSender === undefined || row.creatorSender === params.creatorSender) &&
              (params.status === undefined || row.status === params.status),
          )
          .sort(order)
          .map(toIntent),
      );
    },

    /** Every intent on this host, for the owner's list. Never offered to an agent. */
    listAll(): Promise<Array<{ ownerKey: string; intent: StandingIntent }>> {
      return serial(async () =>
        (await maintained())
          .sort(order)
          .map((row) => ({ ownerKey: row.ownerKey, intent: toIntent(row) })),
      );
    },

    /**
     * Cancellation is explicit and durable. `creatorSender` limits a chat person to their own
     * intents; the owner's list passes none.
     */
    cancel(params: {
      /** Absent only for the owner's own list, which sees every owner key. */
      ownerKey?: string;
      id: string;
      creatorSender?: string;
    }): Promise<StandingIntent | null> {
      return serial(async () => {
        const current = await maintained();
        const index = current.findIndex(
          (row) =>
            row.id === params.id &&
            (params.ownerKey === undefined || row.ownerKey === params.ownerKey) &&
            (params.creatorSender === undefined || row.creatorSender === params.creatorSender) &&
            LIVE_STATUSES.includes(row.status),
        );
        if (index < 0) return null;
        const cancelled: StandingIntentRow = {
          ...current[index]!,
          status: "cancelled",
          closedAt: now(),
        };
        await save(current.map((row, i) => (i === index ? cancelled : row)));
        return toIntent(cancelled);
      });
    },

    /**
     * Rows that fire for this turn, already committed as fired. Re-checks owner, channel and
     * sender scope, expiry, cooldown and the fire budget against the stored rows. Scans at most
     * {@link INTENT_MATCH_CANDIDATE_LIMIT} candidates, fires at most three, and never fires a row
     * whose text would not fit the bounded block.
     */
    match(
      turn: StandingIntentTurn,
    ): Promise<{ fired: FiredIntent[]; context: string | undefined }> {
      return serial(async () => {
        const prompt = preparePrompt(turn.prompt);
        const current = await maintained();
        if (!prompt) return { fired: [], context: undefined };
        const provider = turn.provider.trim().toLowerCase();
        const senderId = turn.senderId.trim();
        if (!provider || !senderId) return { fired: [], context: undefined };
        const channelScopes = new Set<string>([
          encodeChannelScope({ scope: "channel", provider, accountId: turn.accountId }),
        ]);
        if (turn.channelId?.trim())
          channelScopes.add(
            encodeChannelScope({
              scope: "conversation",
              provider,
              accountId: turn.accountId,
              conversationId: turn.channelId,
            }),
          );
        const senderScope = encodeSenderScope({ provider, accountId: turn.accountId, senderId });
        const nowMs = now();
        const candidates = current
          .filter(
            (row) =>
              row.ownerKey === turn.ownerKey &&
              row.status === "armed" &&
              row.expiresAt > nowMs &&
              row.fireCount < row.maxFires &&
              (row.lastFiredAt === null ||
                row.lastFiredAt + row.cooldownSeconds * 1_000 <= nowMs) &&
              (row.channelScope === null ||
                (scopeOf(row) !== "invalid" && channelScopes.has(row.channelScope))) &&
              (row.senderScope === null || row.senderScope === senderScope),
          )
          .sort(order)
          .slice(0, INTENT_MATCH_CANDIDATE_LIMIT);
        const fired: StandingIntentRow[] = [];
        for (const row of candidates) {
          if (fired.length >= INTENT_INJECTION_MAX_COUNT) break;
          if (!triggerMatches(row, prompt)) continue;
          const fireCount = row.fireCount + 1;
          const next: StandingIntentRow = {
            ...row,
            fireCount,
            lastFiredAt: nowMs,
            status: fireCount >= row.maxFires ? "done" : "fired",
            closedAt: fireCount >= row.maxFires ? nowMs : null,
          };
          if (!fitsContext([...fired, next])) continue;
          fired.push(next);
        }
        if (!fired.length) return { fired: [], context: undefined };
        const byId = new Map(fired.map((row) => [row.id, row]));
        // Committed before the block is returned: a failed save injects nothing and spends nothing.
        await save(current.map((row) => byId.get(row.id) ?? row));
        return {
          fired: fired.map(({ id, description, createdAt }) => ({ id, description, createdAt })),
          context: buildContext(fired),
        };
      });
    },
  };
}
export type StandingIntentStore = ReturnType<typeof createStandingIntentStore>;
