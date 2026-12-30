// Work on this computer (#16): session-side registration and replies for the laptop's
// desktop app. The laptop decides and runs every request; this session only routes.
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import type { CrossHostComputerBroker } from "./broker.js";

export interface WorkOnThisComputerSessionOptions {
  broker: CrossHostComputerBroker;
  delivery: SessionDelivery;
  emit(message: SessionOutboundMessage): void;
}

export class WorkOnThisComputerSession {
  constructor(private readonly options: WorkOnThisComputerSessionOptions) {}

  revoke(): void {
    void this.options.delivery.releaseFamily("cross-host-computer").catch(() => {});
  }

  dispatch(message: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (message.type === "cross.host.computer.register.request") {
      this.handleRegister(message);
      return undefined;
    }
    if (message.type === "cross.host.computer.reply") {
      if (
        source &&
        this.options.delivery
          .subscriptionIds(source, "cross-host-computer")
          .includes(message.subscriptionId)
      ) {
        this.options.broker.receiveReply(
          message.subscriptionId,
          message.operationId,
          message.result,
        );
      }
      return undefined;
    }
    return undefined;
  }

  private handleRegister(
    message: Extract<SessionInboundMessage, { type: "cross.host.computer.register.request" }>,
  ): void {
    const { broker, delivery, emit } = this.options;
    const owner = delivery.begin("cross-host-computer", undefined, () => {});
    try {
      broker.register(
        {
          subscriptionId: owner.responseId,
          computerId: message.computerId,
          label: message.label,
          asksForOthers: message.asksForOthers === true,
          sendExecute: ({ operationId, request, class: klass, agentId, ownerAgent }) =>
            owner.emit({
              type: "cross.host.computer.execute",
              payload: {
                subscriptionId: owner.responseId,
                operationId,
                computerId: message.computerId,
                request,
                class: klass,
                ownerAgent,
                ...(agentId ? { agentId } : {}),
              },
            }),
          sendCancel: (operationId) =>
            owner.emit({
              type: "cross.host.computer.cancel",
              payload: { subscriptionId: owner.responseId, operationId },
            }),
        },
        owner.signal,
      );
      emit({
        type: "cross.host.computer.register.response",
        payload: { requestId: message.requestId, subscriptionId: owner.responseId },
      });
    } catch (error) {
      void owner.release().catch(() => {});
      throw error;
    }
  }
}
