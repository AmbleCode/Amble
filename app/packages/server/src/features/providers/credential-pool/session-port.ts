import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { CredentialPoolService } from "./service.js";

/**
 * The session's whole share of the credential pool RPC: authority checks and dispatch. Keeping it
 * here leaves `server/session.ts` (core) with a construction and one dispatch line.
 */
type ProviderKeysMessage = Extract<SessionInboundMessage, { type: "provider.keys.request" }>;

export interface CredentialPoolSessionPortDeps {
  service: CredentialPoolService | undefined;
  emit: (message: SessionOutboundMessage) => void;
  /** Live computer-management authority of this session. */
  allowed: () => boolean;
  /** Whether this client tells the person that removing a copy deletes its folder. */
  clientShowsDeletion?: () => boolean;
}

export class CredentialPoolSessionPort {
  private unsubscribeHealth: (() => void) | undefined;

  constructor(private readonly deps: CredentialPoolSessionPortDeps) {
    this.unsubscribeHealth = deps.service?.runtime?.onAuthHealth?.((payload) => {
      // Authority is checked at the moment of the push, as for a pool response.
      if (this.available()) this.deps.emit({ type: "provider.auth.changed", payload });
    });
  }

  /** Stop pushing health changes to a closed session. */
  dispose(): void {
    this.unsubscribeHealth?.();
    this.unsubscribeHealth = undefined;
  }

  /** True when this session may manage the pool; also the `features.credentialPool` flag. */
  available(): boolean {
    return !!this.deps.service && this.deps.allowed();
  }

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    return msg.type === "provider.pool.request" ? this.handle(msg) : undefined;
  }

  /**
   * A saved-connection list changed an account through `provider.keys`, which already checked
   * authority. Apply the same change to the pool entry so the two stay one account.
   */
  providerKeysApplied(msg: ProviderKeysMessage, result: object): void {
    const runtime = this.deps.service?.runtime;
    if (!runtime || ("diagnostic" in result && result.diagnostic)) return;
    if (msg.operation === "remove" || msg.operation === "remove-account")
      runtime.forgetConnection(msg.id);
    else if (msg.operation === "verify-account") runtime.reconnected(msg.id);
    else if (msg.operation === "edit" || msg.operation === "edit-account") {
      runtime.renamed(msg.id, msg.name);
      if (msg.operation === "edit" && msg.apiKey) {
        runtime.replaceKey(msg.id, msg.apiKey);
        runtime.reconnected(msg.id);
      }
    } else if (msg.operation === "save" || msg.operation === "save-account") runtime.mirrorNow();
  }

  private async handle(
    msg: Extract<SessionInboundMessage, { type: "provider.pool.request" }>,
  ): Promise<void> {
    // A revoked principal must not change credentials on a still-open socket.
    if (!this.deps.service || !this.available()) {
      this.deps.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          code: "permission_denied",
          error: "The credential pool requires computer management access.",
        },
      });
      return;
    }
    const response = await this.deps.service.handle(msg, {
      clientShowsDeletion: this.deps.clientShowsDeletion?.() === true,
    });
    // Authority is checked again after the work, since it can take a network round trip.
    if (!this.available()) return;
    this.deps.emit(response);
  }
}
