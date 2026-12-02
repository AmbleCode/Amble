import pino from "pino";
import type { ProviderUsage } from "../../../server/messages.js";
import type { ProviderApiFetch } from "../../../services/quota-fetcher/provider.js";
import { ClaudeQuotaProvider } from "../../../services/quota-fetcher/providers/claude.js";
import { CodexQuotaProvider } from "../../../services/quota-fetcher/providers/codex.js";

/**
 * How much of its limits each pooled sign-in has left, so a new chat on the default strategy can
 * start on the account with the most room. The owner approved these usage requests on 2026-11-29.
 *
 * Each account is asked at most once in five minutes. A list waits a short while for answers; an
 * answer that comes later serves the next list. An account whose usage cannot be read has no room
 * value, and keeps its saved place.
 */
export interface RoomTarget {
  connectionId: string;
  /** Pool provider: `anthropic` or `openai-codex`. Others are not asked. */
  provider: string;
  /** The account's own login folder. Never the computer's default sign-in. */
  home: string;
}

/** Percent left under the tighter of the session and weekly limits, or null when unknown. */
export type RoomReader = (target: RoomTarget) => Promise<number | null>;

const ASK_EVERY_MS = 5 * 60_000;
const WAIT_MS = 4_000;

/** Session and weekly windows. Model and code review windows do not decide where a chat starts. */
const ROOM_WINDOWS = new Set(["five_hour", "session", "weekly"]);

function roomFromUsage(usage: ProviderUsage): number | null {
  if (usage.status !== "available") return null;
  const left = usage.windows
    .filter((window) => ROOM_WINDOWS.has(window.id))
    .flatMap((window) => (typeof window.remainingPct === "number" ? [window.remainingPct] : []));
  return left.length ? Math.max(0, Math.min(...left)) : null;
}

export function createAccountRoomReader(
  options: {
    fetch?: ProviderApiFetch;
    /**
     * Keychain reader for Claude. None by default: a pooled sign-in lives in its own folder, and
     * the Keychain holds the computer's default sign-in.
     */
    readKeychain?: () => Promise<unknown | null> | unknown | null;
  } = {},
): RoomReader {
  const logger = pino({ enabled: false });
  return async (target) => {
    let usage: ProviderUsage;
    if (target.provider === "anthropic")
      usage = await new ClaudeQuotaProvider({
        logger,
        claudeHome: target.home,
        claudeKeychainReader: async () => (await options.readKeychain?.()) ?? null,
        ...(options.fetch ? { fetch: options.fetch } : {}),
      }).fetchUsage();
    else if (target.provider === "openai-codex")
      usage = await new CodexQuotaProvider({
        logger,
        codexHome: target.home,
        onlyCodexHome: true,
        ...(options.fetch ? { fetch: options.fetch } : {}),
      }).fetchUsage();
    else return null;
    return roomFromUsage(usage);
  };
}

interface Answer {
  askedAt: number;
  room?: number;
  pending?: Promise<void>;
}

export class AccountRoom {
  private readonly answers = new Map<string, Answer>();
  private readonly read: RoomReader;
  private readonly now: () => number;
  private readonly waitMs: number;

  constructor(options: { read: RoomReader; now?: () => number; waitMs?: number }) {
    this.read = options.read;
    this.now = options.now ?? Date.now;
    this.waitMs = options.waitMs ?? WAIT_MS;
  }

  /** Percent left for a connection, if read within the last five minutes. */
  get(connectionId: string): number | undefined {
    const answer = this.answers.get(connectionId);
    if (!answer || this.now() - answer.askedAt > ASK_EVERY_MS) return undefined;
    return answer.room;
  }

  /** Ask the accounts not asked recently, and wait a short while for the answers. */
  async refresh(targets: readonly RoomTarget[]): Promise<void> {
    const waiting: Promise<void>[] = [];
    for (const target of targets) {
      const previous = this.answers.get(target.connectionId);
      if (previous?.pending) {
        waiting.push(previous.pending);
        continue;
      }
      if (previous && this.now() - previous.askedAt <= ASK_EVERY_MS) continue;
      const answer: Answer = { askedAt: this.now() };
      answer.pending = this.read(target)
        .then(
          (room) => {
            if (room !== null) answer.room = room;
            return undefined;
          },
          () => undefined,
        )
        .finally(() => {
          answer.pending = undefined;
        });
      this.answers.set(target.connectionId, answer);
      waiting.push(answer.pending);
    }
    if (!waiting.length) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all(waiting),
      new Promise<void>((done) => {
        timer = setTimeout(done, this.waitMs);
        timer.unref?.();
      }),
    ]);
    clearTimeout(timer);
  }

  /** Forget connections that are no longer in the pool. */
  retain(connectionIds: ReadonlySet<string>): void {
    for (const id of this.answers.keys()) if (!connectionIds.has(id)) this.answers.delete(id);
  }
}
