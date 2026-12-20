// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { randomUUID } from "node:crypto";
import {
  CredentialDraftSchema,
  CredentialSchema,
  type Credential,
  type CredentialDraft,
  type CredentialSummary,
} from "./contracts.js";
import { credentialScopeFor, type CredentialScope } from "./scope.js";
import { createCredentialStore } from "./store.js";
import { generateTotp, type GeneratedTotp } from "./totp.js";

export * from "./contracts.js";
export * from "./scope.js";
export {
  createCredentialStore,
  CREDENTIAL_VAULT_DIRECTORY,
  type CredentialStore,
} from "./store.js";
export {
  decodeBase32,
  generateTotp,
  isValidBase32,
  TOTP_MAX_PERIOD_SECONDS,
  TOTP_MAX_SECRET_LENGTH,
  TOTP_MIN_PERIOD_SECONDS,
  type GeneratedTotp,
  type GenerateTotpOptions,
  type TotpAlgorithm,
  type TotpDigits,
} from "./totp.js";

export interface CreateCredentialVaultOptions {
  ambleHome: string;
  now?: () => Date;
}

export interface CredentialVault {
  save(draft: CredentialDraft): Credential;
  list(): CredentialSummary[];
  remove(id: string): void;
  reveal(id: string): Credential | null;
  scopeFor(id: string, botId: string): CredentialScope;
  totpCode(id: string, timeMs?: number): GeneratedTotp;
}

/** Host-side vault wrapper around the encrypted store. Not wired to RPC or UI yet. */
export function createCredentialVault(options: CreateCredentialVaultOptions): CredentialVault {
  const store = createCredentialStore(options.ambleHome);
  const now = options.now ?? (() => new Date());
  return {
    save(draft: CredentialDraft): Credential {
      const parsed = CredentialDraftSchema.parse(draft);
      const existing = parsed.id ? store.read(parsed.id) : null;
      const id = parsed.id ?? randomUUID();
      const timestamp = now().toISOString();
      const record = CredentialSchema.parse({
        ...parsed,
        id,
        askFirst: parsed.askFirst ?? existing?.askFirst ?? false,
        createdAt: existing?.createdAt ?? parsed.createdAt ?? timestamp,
        updatedAt: parsed.updatedAt ?? timestamp,
      });
      return store.save(record);
    },
    list(): CredentialSummary[] {
      return store.listSummaries();
    },
    remove(id: string): void {
      store.remove(id);
    },
    reveal(id: string): Credential | null {
      return store.read(id);
    },
    scopeFor(id: string, botId: string): CredentialScope {
      const record = store.read(id);
      return record ? credentialScopeFor(record, botId) : "deny";
    },
    totpCode(id: string, timeMs?: number): GeneratedTotp {
      const record = store.read(id);
      if (!record) throw new Error("Credential not found.");
      if (record.kind !== "totp") throw new Error("Credential is not a TOTP item.");
      return generateTotp(record.secretBase32, {
        timeMs,
        digits: record.digits,
        period: record.period,
      });
    },
  };
}
