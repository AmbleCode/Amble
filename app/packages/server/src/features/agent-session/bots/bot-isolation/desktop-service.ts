import type { BotDesktopRequest, BotDesktopResult } from "@getpaseo/protocol/bot-desktop";
import type { BotDesktopSessionPort } from "./desktop-session.js";

export class BotDesktopDeniedError extends Error {
  constructor() {
    super("BOT_DESKTOP_DENIED");
  }
}

/**
 * Wire dispatcher for `bot.bot-desktop.request`. Owner access is checked before any port call.
 * Gate reasons come back as results, never as thrown provider errors; no endpoint or token
 * from the port crosses the wire (only the short-lived takeover URL from `open`).
 */
export function createBotDesktopService(port: BotDesktopSessionPort) {
  return {
    async execute(
      access: { ownerAllowed(): boolean },
      request: BotDesktopRequest,
    ): Promise<BotDesktopResult> {
      if (!access.ownerAllowed()) throw new BotDesktopDeniedError();
      switch (request.action) {
        case "ensure": {
          const result = await port.ensure(request.botId);
          if (!result.ok) {
            return {
              kind: "status",
              status: {
                state: "unavailable",
                reason: result.reason,
                ...(result.detail ? { detail: result.detail.slice(0, 200) } : {}),
              },
            };
          }
          return { kind: "status", status: toWire(result.status) };
        }
        case "status":
          return { kind: "status", status: toWire(await port.status(request.botId)) };
        case "open": {
          const result = await port.open(request.botId);
          return result.ok
            ? { kind: "open", ok: true, url: result.url, expiresAtMs: result.expiresAtMs }
            : { kind: "open", ok: false, reason: result.reason };
        }
        case "act":
          return { kind: "act", ok: (await port.act?.(request.botId, request.input)) ?? false };
        case "preview":
          return { kind: "preview", frame: await port.preview(request.botId) };
        case "stop":
          await port.stop(request.botId);
          // Report what is actually true afterwards, not an assumed state.
          return { kind: "status", status: toWire(await port.status(request.botId)) };
      }
    },
  };
}

function toWire(
  status: Awaited<ReturnType<BotDesktopSessionPort["status"]>>,
): Extract<BotDesktopResult, { kind: "status" }>["status"] {
  if (status.state === "running") return { state: "running", sessionId: status.sessionId };
  if (status.state === "starting") return { state: "starting" };
  return {
    state: "unavailable",
    reason: status.reason,
    ...(status.detail ? { detail: status.detail.slice(0, 200) } : {}),
  };
}
