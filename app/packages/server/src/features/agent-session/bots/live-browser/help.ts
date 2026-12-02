import { z } from "zod";
import type { BotsRunInitiator } from "../run-audit/index.js";
import type { LiveBrowserControl } from "./control.js";
import type { LiveRequestStatus } from "./contracts.js";

export const RequestBrowserHelpInputSchema = z.strictObject({
  reason: z.string().min(1).max(200),
});

export type LiveHelpOutcome = "handed_back" | "expired" | "cancelled" | "interrupted";

export interface LiveBrowserHelpPorts {
  control: Pick<LiveBrowserControl, "requestHelp" | "waitForOutcome" | "get" | "cancel">;
  /** One owner-visible notice in the bot's own conversation. */
  announce(botId: string, text: string): Promise<void>;
  /** Existing Activity "Needs your input" and push owners. Called once per new request. */
  attention?(botId: string): Promise<void>;
  /** Clears that attention when the person answers, or the request ends. */
  clearAttention?(botId: string): Promise<void>;
}

export interface LiveHelpResult {
  status: LiveHelpOutcome;
  instruction: string;
}

const STOP =
  "Stop this step now. Do not retry, work around it or try to complete it yourself. Report in your reply that this step did not finish.";

/**
 * Agent-initiated "I need you" (login, CAPTCHA, consent). Waits for the person up to the
 * request's expiry. The agent never solves these; on expiry the step stops with one notice.
 */
export class LiveBrowserHelp {
  constructor(private readonly ports: LiveBrowserHelpPorts) {}

  async request(
    botId: string,
    initiator: BotsRunInitiator,
    reason: string,
    signal?: AbortSignal,
  ): Promise<LiveHelpResult> {
    const { control } = this.ports;
    const wasWaiting = control.get(botId).request?.status === "waiting";
    if (!wasWaiting) await control.requestHelp(botId, initiator, reason);
    // A request that actually opened is the one Owner-facing attention; a deduped one is not.
    if (!wasWaiting && control.get(botId).request?.status === "waiting")
      await this.ports.attention?.(botId).catch(() => undefined);
    const clear = () => this.ports.clearAttention?.(botId).catch(() => undefined);
    // Taking over is the answer; the remaining statuses end the request. The initial
    // "waiting" report must not clear the attention that was just raised.
    const onStatus = (status: LiveRequestStatus) => {
      if (status !== "waiting") void clear();
    };
    let status;
    try {
      status = await control.waitForOutcome(botId, signal, onStatus);
    } catch (error) {
      // The agent stopped waiting: close the request so the person is not offered a dead one.
      control.cancel(botId);
      await clear();
      throw error;
    }
    await clear();
    if (status === "completed")
      return {
        status: "handed_back",
        instruction:
          "The person handed the browser back. The page may have changed: take a fresh snapshot before acting.",
      };
    if (status === "expired") {
      await this.ports
        .announce(
          botId,
          "The browser step needed you but was not handled within 10 minutes, so it was stopped.",
        )
        .catch(() => undefined);
      return { status: "expired", instruction: STOP };
    }
    return { status: status === "cancelled" ? "cancelled" : "interrupted", instruction: STOP };
  }
}
