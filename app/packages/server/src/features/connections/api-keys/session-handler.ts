import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { ApiKeys } from "./service.js";

/** What the API-key settings request needs from its Session. */
export interface ApiKeysSessionContext {
  /** Owner-only authority, revalidated per request. */
  allowsOwner(): boolean;
  admin(): Pick<ApiKeys, "status" | "connect" | "listSecrets" | "save" | "remove"> | null;
  emit(message: SessionOutboundMessage): void;
}

type Request = Extract<SessionInboundMessage, { type: "api_keys.manage.request" }>;
type Response = Extract<SessionOutboundMessage, { type: "api_keys.manage.response" }>["payload"];

export async function handleApiKeysRequest(
  ctx: ApiKeysSessionContext,
  msg: Request,
): Promise<void> {
  const admin = ctx.admin();
  const payload: Response = { requestId: msg.requestId, connected: false, keys: [] };
  if (!ctx.allowsOwner() || !admin) {
    payload.error = {
      code: "API_KEYS_DENIED",
      message: "API keys can only be managed by the host owner.",
    };
  } else {
    try {
      if (msg.action === "connect") await admin.connect(msg.token ?? "", msg.serverUrl);
      else if (msg.action === "save") await admin.save(msg.key);
      else if (msg.action === "remove" && msg.name) await admin.remove(msg.name);
      else if (msg.action === "list_secrets") payload.secrets = await admin.listSecrets();
    } catch (error) {
      // These messages are written for the owner and carry no token or key value.
      payload.error = { code: "API_KEYS_FAILED", message: (error as Error).message };
    }
    try {
      Object.assign(payload, await admin.status());
    } catch {
      payload.error ??= { code: "API_KEYS_FAILED", message: "Could not read API keys." };
    }
  }
  ctx.emit({ type: "api_keys.manage.response", payload });
}
