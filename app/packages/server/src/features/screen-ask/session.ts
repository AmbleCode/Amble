import type { SessionInboundMessage, SessionOutboundMessage } from "../../server/messages.js";
import { ScreenAsk, type ScreenAskPorts } from "./service.js";

type ScreenAskMessage = Extract<
  SessionInboundMessage,
  { type: "screen_ask.targets.list.request" | "screen_ask.ask.request" }
>;

/**
 * Per-connection owner. Only a connection made on this computer may ask: a paired device,
 * the relay and remote-desktop viewers are refused. Closing the connection cancels.
 */
export class ScreenAskSession {
  private readonly active = new Set<AbortController>();
  private closed = false;

  constructor(
    private readonly options: {
      ports: ScreenAskPorts;
      isLocalDesktop(): boolean;
      emit(message: SessionOutboundMessage): void;
    },
  ) {}

  static handles(type: string): boolean {
    return type === "screen_ask.targets.list.request" || type === "screen_ask.ask.request";
  }

  async handle(message: ScreenAskMessage): Promise<void> {
    const { requestId } = message;
    const service = new ScreenAsk(this.options.ports);
    const allowed = () => !this.closed && this.options.isLocalDesktop();
    if (message.type === "screen_ask.targets.list.request") {
      try {
        if (!allowed()) throw new Error("SCREEN_ASK_LOCAL_ONLY");
        const targets = await service.targets();
        if (allowed())
          this.options.emit({
            type: "screen_ask.targets.list.response",
            payload: { requestId, targets },
          });
      } catch (error) {
        this.options.emit({
          type: "screen_ask.targets.list.response",
          payload: { requestId, targets: [], error: errorCode(error) },
        });
      }
      return;
    }
    const controller = new AbortController();
    try {
      if (!allowed()) throw new Error("SCREEN_ASK_LOCAL_ONLY");
      if (this.active.size) throw new Error("SCREEN_ASK_BUSY");
      this.active.add(controller);
      const answer = await service.ask({ ...message, signal: controller.signal });
      if (allowed() && !controller.signal.aborted)
        this.options.emit({ type: "screen_ask.ask.response", payload: { requestId, answer } });
    } catch (error) {
      this.options.emit({
        type: "screen_ask.ask.response",
        payload: { requestId, error: errorCode(error) },
      });
    } finally {
      this.active.delete(controller);
    }
  }

  close(): void {
    this.closed = true;
    for (const controller of this.active) controller.abort();
    this.active.clear();
  }
}

/** A code only: provider diagnostics can quote what was sent. */
function errorCode(error: unknown): string {
  const text = error instanceof Error ? error.message : "";
  return /^(SCREEN_ASK|SOURCE)_[A-Z_]+$/.test(text) ? text : "SCREEN_ASK_FAILED";
}
