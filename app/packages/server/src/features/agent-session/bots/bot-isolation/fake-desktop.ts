import type {
  BotDesktopEnsureResult,
  BotDesktopOpenResult,
  BotDesktopSessionPort,
  BotDesktopStatus,
  BotDesktopUnavailableReason,
} from "./desktop-session.js";

export interface FakeDesktop extends BotDesktopSessionPort {
  readonly calls: string[];
  /** Makes every ensure/open fail with this reason until cleared. */
  setUnavailable(reason: BotDesktopUnavailableReason | null): void;
}

/** In-memory desktop sessions for tests; makes no network or provider calls. */
export function createFakeDesktop(now: () => number = Date.now): FakeDesktop {
  const sessions = new Map<string, string>();
  const calls: string[] = [];
  let blocked: BotDesktopUnavailableReason | null = null;
  return {
    calls,
    setUnavailable(reason) {
      blocked = reason;
    },
    async ensure(botId): Promise<BotDesktopEnsureResult> {
      calls.push(`ensure:${botId}`);
      if (blocked) return { ok: false, reason: blocked };
      const sessionId = sessions.get(botId) ?? `desktop-${botId}`;
      sessions.set(botId, sessionId);
      return {
        ok: true,
        status: { state: "running", sessionId, previewEndpoint: `fake://preview/${botId}` },
      };
    },
    async status(botId): Promise<BotDesktopStatus> {
      if (blocked) return { state: "unavailable", reason: blocked };
      const sessionId = sessions.get(botId);
      return sessionId
        ? { state: "running", sessionId, previewEndpoint: `fake://preview/${botId}` }
        : { state: "starting" };
    },
    async open(botId): Promise<BotDesktopOpenResult> {
      calls.push(`open:${botId}`);
      if (blocked) return { ok: false, reason: blocked };
      const sessionId = sessions.get(botId);
      if (!sessionId) return { ok: false, reason: "NOT_RUNNING" };
      return {
        ok: true,
        sessionId,
        url: `fake://desktop/${sessionId}`,
        expiresAtMs: now() + 300_000,
      };
    },
    async preview(botId) {
      calls.push(`preview:${botId}`);
      if (blocked || !sessions.has(botId)) return null;
      return { dataBase64: "iVBORw0KGgo=", mimeType: "image/png" };
    },
    async stop(botId): Promise<void> {
      calls.push(`stop:${botId}`);
      sessions.delete(botId);
    },
  };
}
