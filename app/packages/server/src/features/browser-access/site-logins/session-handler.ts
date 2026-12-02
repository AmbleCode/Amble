import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentManager } from "../../../server/agent/agent-manager.js";

/** What the saved site-login requests need from their Session. */
export interface SiteLoginsSessionContext {
  /** Owner-only authority, revalidated per request. */
  allowsOwner(): boolean;
  agentManager(): Pick<AgentManager, "forgetSiteLogin" | "listSiteLogins">;
  emit(message: SessionOutboundMessage): void;
}

export function handleSiteLoginsRequest(
  ctx: SiteLoginsSessionContext,
  msg: Extract<
    SessionInboundMessage,
    { type: "site_logins.list.request" | "site_logins.forget.request" }
  >,
): Promise<void> {
  // Same owner-only authority as other host settings, revalidated per request.
  const allowed = ctx.allowsOwner();
  if (allowed && msg.type === "site_logins.forget.request")
    ctx.agentManager().forgetSiteLogin(msg.origin);
  ctx.emit({
    type:
      msg.type === "site_logins.list.request"
        ? "site_logins.list.response"
        : "site_logins.forget.response",
    payload: {
      requestId: msg.requestId,
      logins: allowed ? ctx.agentManager().listSiteLogins() : [],
    },
  });
  return Promise.resolve();
}
