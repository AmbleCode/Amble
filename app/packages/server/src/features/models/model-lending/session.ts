import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { ModelLendingService } from "./service.js";

export class ModelLendingSession {
  constructor(
    private readonly lending: ModelLendingService,
    private readonly authorized: () => boolean,
    private readonly emit: (message: SessionOutboundMessage) => void,
  ) {}

  dispatch(message: SessionInboundMessage): Promise<void> | undefined {
    if (
      message.type !== "remote.models.lending.get.request" &&
      message.type !== "remote.models.lending.set.request" &&
      message.type !== "remote.models.lending.activity.request" &&
      message.type !== "remote.models.lending.stop.request"
    )
      return undefined;
    if (!this.authorized()) {
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: message.requestId,
          requestType: message.type,
          code: "REMOTE_MODEL_DENIED",
          error: "Model lending access denied.",
        },
      });
      return Promise.resolve();
    }
    try {
      if (message.type === "remote.models.lending.get.request") {
        this.emit({
          type: "remote.models.lending.get.response",
          payload: {
            requestId: message.requestId,
            ...this.lending.get(),
          },
        });
      } else if (message.type === "remote.models.lending.activity.request") {
        this.emit({
          type: "remote.models.lending.activity.response",
          payload: {
            requestId: message.requestId,
            ...this.lending.activity(message.historyCursor, message.historyLimit),
          },
        });
      } else if (message.type === "remote.models.lending.stop.request") {
        this.emit({
          type: "remote.models.lending.stop.response",
          payload: {
            requestId: message.requestId,
            stopped: this.lending.stop(message.principalId),
          },
        });
      } else {
        const saved = this.lending.set({
          grant: message.grant,
          defaultLimits: message.defaultLimits,
          limits: message.limits,
        });
        this.emit({
          type: "remote.models.lending.set.response",
          payload: {
            requestId: message.requestId,
            ...saved,
          },
        });
      }
    } catch {
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: message.requestId,
          requestType: message.type,
          code: "REMOTE_MODEL_DENIED",
          error: "Invalid model lending settings.",
        },
      });
    }
    return Promise.resolve();
  }
}
