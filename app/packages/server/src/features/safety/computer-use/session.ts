import { COMPUTER_CONTROL_DIAGNOSTIC_CODES as CODES } from "@getpaseo/protocol/errors";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { DesktopPreviewSource } from "./desktop-preview.js";
import { readDesktopPreview } from "./desktop-preview.js";
import type { ComputerUseService } from "./service.js";

export interface ComputerControlSessionOptions {
  /** Absent on a host composed without desktop control. */
  service: Pick<ComputerUseService, "controlling" | "stopControl"> | undefined;
  /** The session is open and may read this host's projects. */
  canRead(): boolean;
  /** The session is open and holds write authority, which stopping needs. */
  canWrite(): boolean;
  agentExists(agentId: string): boolean;
  /** The screen behind the live preview. Absent on a host that cannot take stills. */
  preview?: DesktopPreviewSource;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
}

/** `computer.control.*`: which application an agent is controlling, and the person's Stop. */
export class ComputerControlSession {
  constructor(private readonly options: ComputerControlSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    switch (msg.type) {
      case "computer.control.get.request":
        return this.get(msg.agentId, msg.requestId, source);
      case "computer.control.stop.request":
        return this.stop(msg.agentId, msg.requestId, source);
      case "computer.control.preview.request":
        return this.preview(msg.agentId, msg.requestId, source);
      default:
        return undefined;
    }
  }

  private refusal(agentId: string, allowed: boolean): string | null {
    if (!allowed) return CODES.DENIED;
    if (!this.options.service || !this.options.agentExists(agentId)) return CODES.UNAVAILABLE;
    return null;
  }

  private async get(agentId: string, requestId: string, source?: object): Promise<void> {
    const error = this.refusal(agentId, this.options.canRead());
    const app = error ? null : (this.options.service?.controlling(agentId) ?? null);
    this.options.emitForSource(
      { type: "computer.control.get.response", payload: { requestId, agentId, app, error } },
      source,
    );
  }

  private async preview(agentId: string, requestId: string, source?: object): Promise<void> {
    const error = this.refusal(agentId, this.options.canRead());
    const view = await readDesktopPreview({
      agentId,
      source,
      screen: error ? undefined : this.options.preview,
      controlling: () => this.options.service?.controlling(agentId) ?? null,
    });
    this.options.emitForSource(
      {
        type: "computer.control.preview.response",
        payload: { requestId, agentId, ...view, error: error ?? view.error },
      },
      source,
    );
  }

  private async stop(agentId: string, requestId: string, source?: object): Promise<void> {
    let error = this.refusal(agentId, this.options.canWrite());
    let stopped = false;
    if (!error) {
      try {
        stopped = (await this.options.service?.stopControl(agentId)) ?? false;
      } catch {
        error = CODES.UNAVAILABLE;
      }
    }
    this.options.emitForSource(
      { type: "computer.control.stop.response", payload: { requestId, agentId, stopped, error } },
      source,
    );
  }
}
