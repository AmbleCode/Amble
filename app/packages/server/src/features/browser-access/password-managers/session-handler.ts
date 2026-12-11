import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentManager } from "../../../server/agent/agent-manager.js";

/** What the password-manager request needs from its Session. */
export interface PasswordManagersSessionContext {
  /** Owner-only authority, revalidated per request. */
  allowsOwner(): boolean;
  admin(): ReturnType<AgentManager["getPasswordManagersAdmin"]>;
  emit(message: SessionOutboundMessage): void;
}

export async function handlePasswordManagersRequest(
  ctx: PasswordManagersSessionContext,
  msg: Extract<SessionInboundMessage, { type: "password_managers.manage.request" }>,
): Promise<void> {
  const admin = ctx.admin();
  let error: { code: string; message: string } | undefined;
  // Same owner-only authority as other host settings, revalidated per request.
  if (!ctx.allowsOwner() || !admin) {
    error = {
      code: "PASSWORD_MANAGER_DENIED",
      message: "Password managers can only be managed by the host owner.",
    };
  } else {
    try {
      if (msg.action === "unlock" && msg.manager) {
        await admin.unlock(msg.manager, msg.masterPassword);
      } else if (msg.action === "lock") {
        await admin.lock(msg.manager);
      } else if (msg.action === "set_enabled" && msg.manager && msg.enabled !== undefined) {
        await admin.setEnabled(msg.manager, msg.enabled);
      } else if (msg.action !== "status") {
        error = { code: "PASSWORD_MANAGER_REQUEST_INVALID", message: "Invalid request." };
      }
    } catch (caught) {
      // Only the typed, user-facing message leaves; never the command output or the password.
      const code =
        typeof (caught as { code?: unknown }).code === "string"
          ? (caught as { code: string }).code
          : "PASSWORD_MANAGER_FAILED";
      error = {
        code,
        message: code.startsWith("PASSWORD_MANAGER_")
          ? (caught as Error).message
          : "The password manager request failed.",
      };
    }
  }
  let managers: Awaited<ReturnType<NonNullable<typeof admin>["list"]>> = [];
  if (admin && !(error?.code === "PASSWORD_MANAGER_DENIED")) {
    try {
      managers = await admin.list();
    } catch {
      error ??= { code: "PASSWORD_MANAGER_FAILED", message: "Could not read password managers." };
    }
  }
  ctx.emit({
    type: "password_managers.manage.response",
    payload: { requestId: msg.requestId, managers, ...(error ? { error } : {}) },
  });
}
