import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentManager } from "../../../server/agent/agent-manager.js";

export interface CheckoutVaultSessionContext {
  allowsOwner(): boolean;
  agentManager(): Pick<AgentManager, "listCheckoutVault" | "forgetCheckoutVaultItem">;
  emit(message: SessionOutboundMessage): void;
}

export function handleCheckoutVaultRequest(
  ctx: CheckoutVaultSessionContext,
  msg: Extract<
    SessionInboundMessage,
    { type: "checkout_vault.list.request" | "checkout_vault.forget.request" }
  >,
): Promise<void> {
  const allowed = ctx.allowsOwner();
  const manager = ctx.agentManager();
  if (allowed && msg.type === "checkout_vault.forget.request") {
    manager.forgetCheckoutVaultItem(msg.kind, msg.id);
  }
  const vault = allowed ? manager.listCheckoutVault() : { cards: [], addresses: [] };
  ctx.emit({
    type:
      msg.type === "checkout_vault.list.request"
        ? "checkout_vault.list.response"
        : "checkout_vault.forget.response",
    payload: { requestId: msg.requestId, ...vault },
  });
  return Promise.resolve();
}
