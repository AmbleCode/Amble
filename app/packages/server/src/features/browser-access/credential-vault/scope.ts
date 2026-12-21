// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import type { Credential } from "./contracts.js";

export type CredentialScope = "allow" | "ask" | "deny";

/** Resolve whether a bot may use an item without asking, only after asking, or not at all. */
export function credentialScopeFor(
  item: Pick<Credential, "botIds" | "askFirst">,
  botId: string,
): CredentialScope {
  if (typeof botId !== "string" || botId.trim().length === 0) return "deny";
  const scoped = item.botIds === "all" || item.botIds.includes(botId);
  if (!scoped) return "deny";
  return item.askFirst ? "ask" : "allow";
}

export type CredentialSecretFields =
  | { kind: "api-key"; secret: string }
  | { kind: "totp"; secretBase32: string; digits: 6 | 8; period: number }
  | {
      kind: "card";
      cardholder: string;
      number: string;
      expiryMonth: number;
      expiryYear: number;
      cvv?: string;
    };

/**
 * Fields for a host-side fill surface after scope resolution. Calling with "ask" still
 * requires the owner to approve the request first; "deny" returns null.
 */
export function credentialFieldsFor(
  record: Credential,
  scope: CredentialScope,
): CredentialSecretFields | null {
  if (scope === "deny") return null;
  switch (record.kind) {
    case "api-key":
      return { kind: "api-key", secret: record.secret };
    case "totp":
      return {
        kind: "totp",
        secretBase32: record.secretBase32,
        digits: record.digits,
        period: record.period,
      };
    case "card":
      return {
        kind: "card",
        cardholder: record.cardholder,
        number: record.number,
        expiryMonth: record.expiryMonth,
        expiryYear: record.expiryYear,
        ...(record.cvv !== undefined ? { cvv: record.cvv } : {}),
      };
  }
}
