import {
  HarnessExperimentGetRequestSchema,
  HarnessExperimentSetRequestSchema,
} from "@getpaseo/protocol/harness-experiments";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { HarnessExperimentService } from "../../features/providers/harness-experiments/index.js";

export interface HarnessExperimentSessionOptions {
  service?: HarnessExperimentService;
  /** This computer's Owner authority, rechecked at every boundary. */
  ownerAllowed(): boolean;
  /** Stable principal for the paired device, or "owner" on the local connection. */
  principalId(): string;
  emit(message: SessionOutboundMessage): void;
}

type HarnessMessage = Extract<
  SessionInboundMessage,
  { type: "harness_experiment_get_request" | "harness_experiment_set_request" }
>;

const DENIED = "HARNESS_EXPERIMENT_DENIED";
const KNOWN = new Set([DENIED, "HARNESS_EXPERIMENT_CONFLICT"]);

/** Per-project harness experiment choice. Authenticated before the request is parsed. */
export class HarnessExperimentSession {
  constructor(private readonly options: HarnessExperimentSessionOptions) {}

  allowed(): boolean {
    return !!this.options.service && this.options.ownerAllowed();
  }

  isResponse(message: SessionOutboundMessage): boolean {
    return (
      message.type === "harness_experiment_get_response" ||
      message.type === "harness_experiment_set_response"
    );
  }

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    if (
      msg.type !== "harness_experiment_get_request" &&
      msg.type !== "harness_experiment_set_request"
    )
      return undefined;
    return this.run(msg);
  }

  private readonly assertOwner = (): void => {
    if (!this.options.ownerAllowed()) throw new Error(DENIED);
  };

  private async run(raw: HarnessMessage): Promise<void> {
    const { service, emit } = this.options;
    let msg: HarnessMessage = raw;
    try {
      this.assertOwner();
      msg =
        raw.type === "harness_experiment_set_request"
          ? HarnessExperimentSetRequestSchema.parse(raw)
          : HarnessExperimentGetRequestSchema.parse(raw);
      if (!service) throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
      const principalId = this.options.principalId();
      const selected = msg.selectionVersion === 2;
      if (msg.type === "harness_experiment_set_request") {
        const snapshot = selected
          ? await service.setSelection(
              principalId,
              msg.projectId,
              msg.enabled,
              msg.harness ?? "adaptive",
              this.assertOwner,
            )
          : await service.set(principalId, msg.projectId, msg.enabled, this.assertOwner);
        this.assertOwner();
        emit({
          type: "harness_experiment_set_response",
          payload: { requestId: msg.requestId, snapshot },
        } as SessionOutboundMessage);
        return;
      }
      const snapshot = selected
        ? await service.getSelection(principalId, msg.projectId, this.assertOwner)
        : await service.get(principalId, msg.projectId, this.assertOwner);
      this.assertOwner();
      emit({
        type: "harness_experiment_get_response",
        payload: { requestId: msg.requestId, snapshot },
      } as SessionOutboundMessage);
    } catch (error) {
      const code =
        error instanceof Error && KNOWN.has(error.message)
          ? error.message
          : "HARNESS_EXPERIMENT_UNAVAILABLE";
      emit({
        type: "rpc_error",
        payload: { requestId: raw.requestId, requestType: raw.type, code, error: code },
      });
    }
  }
}
