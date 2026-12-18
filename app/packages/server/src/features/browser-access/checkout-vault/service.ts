import { randomUUID } from "node:crypto";
import type { BrowserToolsBroker } from "../../../server/browser-tools/broker.js";
import type { FillContext } from "../site-logins/fill.js";
import { canonicalOrigin } from "../site-logins/origin.js";
import {
  fillAddress,
  fillCard,
  type CheckoutFillFailure,
  type CheckoutFillOutcome,
} from "./fill.js";
import {
  CheckoutVaultError,
  normalizeAddressInput,
  normalizeCardInput,
  type AddressInput,
  type CardInput,
  type ClaimLedger,
  type CheckoutVaultStore,
  type SavedAddress,
  type SavedAddressSummary,
  type SavedCard,
  type SavedCardSummary,
} from "./store.js";

export const CHECKOUT_REQUEST_PREFIX = "checkout-vault:";
export const CHECKOUT_VAULT_METADATA_KEY = "ambleCheckoutVault";
export const CHECKOUT_REQUEST_TTL_MS = 5 * 60_000;

export type CheckoutKind = "card" | "address";

export type CheckoutVaultEvent =
  | {
      type: "requested";
      requestId: string;
      agentId: string;
      kind: CheckoutKind;
      origin: string;
      reason?: string;
      merchant?: string;
      amountUsd?: number;
      savedCards?: SavedCardSummary[];
      savedAddresses?: SavedAddressSummary[];
    }
  | {
      type: "resolved";
      requestId: string;
      agentId: string;
      kind: CheckoutKind;
      origin: string;
      state: "filled" | "uncertain" | "cancelled" | "expired" | "failed";
      failure?: CheckoutFillFailure | "invalid_details" | "claim_unavailable";
    };

export type CheckoutVaultResult =
  | { status: "filled"; kind: CheckoutKind; origin: string; via: "saved" | "new"; fields: string[] }
  | { status: "uncertain"; kind: CheckoutKind; origin: string; via: "saved" | "new" }
  | { status: "cancelled" | "expired"; kind: CheckoutKind; origin: string }
  | {
      status: "failed";
      kind: CheckoutKind;
      origin: string;
      reason:
        | CheckoutFillFailure
        | "invalid_details"
        | "claim_unavailable"
        | "no_prompt";
    };

/** What the card form sends back. CVV is only ever present here for one fill. */
export type CheckoutSubmission =
  | {
      kind: "card";
      cardId?: string;
      cvv?: string;
      number?: string;
      holder?: string;
      expMonth?: string | number;
      expYear?: string | number;
      label?: string;
      save?: boolean;
    }
  | {
      kind: "address";
      addressId?: string;
      name?: string;
      line1?: string;
      line2?: string;
      city?: string;
      region?: string;
      postalCode?: string;
      country?: string;
      phone?: string;
      label?: string;
      save?: boolean;
    };

type ResolvedDetails =
  | {
      kind: "card";
      via: "saved" | "new";
      card: Pick<SavedCard, "number" | "holder" | "expMonth" | "expYear">;
      cvv: string;
      save?: Omit<SavedCard, "id" | "savedAt">;
    }
  | {
      kind: "address";
      via: "saved" | "new";
      address: Omit<SavedAddress, "id" | "savedAt">;
      save?: Omit<SavedAddress, "id" | "savedAt">;
    };

export interface CheckoutVaultPorts {
  broker: Pick<BrowserToolsBroker, "execute">;
  store: CheckoutVaultStore;
  claims: ClaimLedger;
  emit(agentId: string, event: CheckoutVaultEvent): void;
  hasPromptSurface?(agentId: string): boolean;
  ttlMs?: number;
  setTimer?: typeof setTimeout;
  now?: () => Date;
}

interface Pending {
  id: string;
  claimId: string;
  agentId: string;
  kind: CheckoutKind;
  origin: string;
  context: FillContext;
  resolving: boolean;
  resolve(result: CheckoutVaultResult): void;
  timer: ReturnType<typeof setTimeout>;
}

function cvvValid(cvv: string | undefined): string | null {
  const value = cvv?.trim() ?? "";
  return /^\d{3,4}$/.test(value) ? value : null;
}

/** Validates a form answer without storing anything; null means the card stays up. */
export function readCheckoutSubmission(
  kind: CheckoutKind,
  input: Record<string, unknown> | undefined,
): CheckoutSubmission | null {
  if (!input) return null;
  if (kind === "card") {
    const cardId = typeof input.cardId === "string" && input.cardId.length > 0 ? input.cardId : undefined;
    const cvv = typeof input.cvv === "string" ? input.cvv : undefined;
    if (cardId) return cvvValid(cvv) ? { kind: "card", cardId, cvv: cvv!.trim() } : null;
    if (
      typeof input.number !== "string" ||
      typeof input.holder !== "string" ||
      input.expMonth === undefined ||
      input.expYear === undefined
    )
      return null;
    if (!cvvValid(cvv)) return null;
    const save = input.save === true || input.save === "true";
    return {
      kind: "card",
      number: input.number,
      holder: input.holder,
      expMonth: typeof input.expMonth === "number" ? input.expMonth : String(input.expMonth),
      expYear: typeof input.expYear === "number" ? input.expYear : String(input.expYear),
      cvv: cvv!.trim(),
      ...(typeof input.label === "string" && input.label.trim() ? { label: input.label } : {}),
      ...(save ? { save: true } : {}),
    };
  }
  const addressId =
    typeof input.addressId === "string" && input.addressId.length > 0 ? input.addressId : undefined;
  if (addressId) return { kind: "address", addressId };
  if (
    typeof input.name !== "string" ||
    typeof input.line1 !== "string" ||
    typeof input.city !== "string" ||
    typeof input.postalCode !== "string" ||
    typeof input.country !== "string"
  )
    return null;
  const save = input.save === true || input.save === "true";
  const optional = (key: string) =>
    typeof input[key] === "string" && (input[key] as string).trim() ? (input[key] as string) : undefined;
  return {
    kind: "address",
    name: input.name,
    line1: input.line1,
    ...(optional("line2") ? { line2: optional("line2") } : {}),
    city: input.city,
    ...(optional("region") ? { region: optional("region") } : {}),
    postalCode: input.postalCode,
    country: input.country,
    ...(optional("phone") ? { phone: optional("phone") } : {}),
    ...(optional("label") ? { label: optional("label") } : {}),
    ...(save ? { save: true } : {}),
  };
}

export class CheckoutVault {
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly ports: CheckoutVaultPorts) {}

  private now(): Date {
    return this.ports.now?.() ?? new Date();
  }

  async request(input: {
    context: FillContext;
    kind: CheckoutKind;
    url: string;
    reason?: string;
    merchant?: string;
    amountUsd?: number;
  }): Promise<CheckoutVaultResult> {
    const origin = canonicalOrigin(input.url);
    if (!origin)
      return { status: "failed", kind: input.kind, origin: input.url, reason: "origin_mismatch" };
    const { agentId } = input.context;
    if (this.ports.hasPromptSurface && !this.ports.hasPromptSurface(agentId))
      return { status: "failed", kind: input.kind, origin, reason: "no_prompt" };
    const requestId = `${CHECKOUT_REQUEST_PREFIX}${randomUUID()}`;
    const claim = this.ports.claims.create({
      kind: input.kind,
      agentId,
      origin,
      ...(input.merchant ? { merchant: input.merchant } : {}),
      ...(typeof input.amountUsd === "number" ? { amountUsd: input.amountUsd } : {}),
      now: this.now(),
    });
    const setTimer = this.ports.setTimer ?? setTimeout;
    return new Promise<CheckoutVaultResult>((resolve) => {
      const finish = (result: CheckoutVaultResult, event: CheckoutVaultEvent) => {
        if (!this.pending.delete(requestId)) return;
        clearTimeout(timer);
        this.ports.emit(agentId, event);
        resolve(result);
      };
      const timer = setTimer(() => {
        this.ports.claims.transition(claim.id, "cancelled");
        finish(
          { status: "expired", kind: input.kind, origin },
          { type: "resolved", requestId, agentId, kind: input.kind, origin, state: "expired" },
        );
      }, this.ports.ttlMs ?? CHECKOUT_REQUEST_TTL_MS);
      timer.unref?.();
      this.pending.set(requestId, {
        id: requestId,
        claimId: claim.id,
        agentId,
        kind: input.kind,
        origin,
        context: input.context,
        resolving: false,
        resolve,
        timer,
      });
      const savedCards =
        input.kind === "card" ? this.ports.store.listCards().slice(0, 8) : undefined;
      const savedAddresses =
        input.kind === "address" ? this.ports.store.listAddresses().slice(0, 8) : undefined;
      this.ports.emit(agentId, {
        type: "requested",
        requestId,
        agentId,
        kind: input.kind,
        origin,
        ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
        ...(input.merchant ? { merchant: input.merchant.slice(0, 200) } : {}),
        ...(typeof input.amountUsd === "number" ? { amountUsd: input.amountUsd } : {}),
        ...(savedCards ? { savedCards } : {}),
        ...(savedAddresses ? { savedAddresses } : {}),
      });
    });
  }

  private resolveDetails(
    pending: Pending,
    submission: CheckoutSubmission,
  ): ResolvedDetails | null {
    if (submission.kind !== pending.kind) return null;
    if (submission.kind === "card") {
      const cvv = cvvValid(submission.cvv);
      if (!cvv) return null;
      if (submission.cardId) {
        const card = this.ports.store.readCard(submission.cardId);
        if (!card) return null;
        return {
          kind: "card",
          via: "saved",
          card: {
            number: card.number,
            holder: card.holder,
            expMonth: card.expMonth,
            expYear: card.expYear,
          },
          cvv,
        };
      }
      try {
        const input: CardInput = {
          number: submission.number ?? "",
          holder: submission.holder ?? "",
          expMonth: submission.expMonth ?? "",
          expYear: submission.expYear ?? "",
          ...(submission.label ? { label: submission.label } : {}),
        };
        const normalized = normalizeCardInput(input, this.now());
        return {
          kind: "card",
          via: "new",
          card: normalized,
          cvv,
          ...(submission.save ? { save: normalized } : {}),
        };
      } catch (error) {
        if (error instanceof CheckoutVaultError) return null;
        throw error;
      }
    }
    if (submission.addressId) {
      const address = this.ports.store.readAddress(submission.addressId);
      if (!address) return null;
      const { id: _id, savedAt: _savedAt, ...copy } = address;
      return { kind: "address", via: "saved", address: copy };
    }
    try {
      const input: AddressInput = {
        name: submission.name ?? "",
        line1: submission.line1 ?? "",
        city: submission.city ?? "",
        postalCode: submission.postalCode ?? "",
        country: submission.country ?? "",
        ...(submission.line2 ? { line2: submission.line2 } : {}),
        ...(submission.region ? { region: submission.region } : {}),
        ...(submission.phone ? { phone: submission.phone } : {}),
        ...(submission.label ? { label: submission.label } : {}),
      };
      const normalized = normalizeAddressInput(input);
      return {
        kind: "address",
        via: "new",
        address: normalized,
        ...(submission.save ? { save: normalized } : {}),
      };
    } catch (error) {
      if (error instanceof CheckoutVaultError) return null;
      throw error;
    }
  }

  /**
   * Handles a card or address form answer. The claim is marked `entered` and persisted before
   * any private value reaches the page; a partial fill becomes `uncertain` and is never replayed.
   */
  async submit(
    agentId: string,
    requestId: string,
    submission: CheckoutSubmission,
  ): Promise<CheckoutVaultResult | null> {
    const pending = this.pending.get(requestId);
    if (!pending || pending.agentId !== agentId || pending.resolving) return null;
    const details = this.resolveDetails(pending, submission);
    if (!details) return null;
    const claim = this.ports.claims.get(pending.claimId);
    if (!claim || claim.status !== "claimed") {
      pending.resolving = true;
      clearTimeout(pending.timer);
      this.pending.delete(requestId);
      const result: CheckoutVaultResult = {
        status: "failed",
        kind: pending.kind,
        origin: pending.origin,
        reason: "claim_unavailable",
      };
      this.ports.emit(agentId, {
        type: "resolved",
        requestId,
        agentId,
        kind: pending.kind,
        origin: pending.origin,
        state: "failed",
        failure: "claim_unavailable",
      });
      pending.resolve(result);
      return result;
    }
    pending.resolving = true;
    // Persist the one-use claim before the private value leaves the host.
    this.ports.claims.transition(claim.id, "entered");
    let outcome: CheckoutFillOutcome;
    try {
      outcome =
        details.kind === "card"
          ? await fillCard({
              broker: this.ports.broker,
              context: pending.context,
              origin: pending.origin,
              card: details.card,
              cvv: details.cvv,
            })
          : await fillAddress({
              broker: this.ports.broker,
              context: pending.context,
              origin: pending.origin,
              address: details.address,
            });
    } catch {
      outcome = { ok: false, reason: "fill_failed", partial: true };
    }
    clearTimeout(pending.timer);
    if (!this.pending.delete(requestId)) return null;
    if (outcome.ok) {
      this.ports.claims.transition(claim.id, "submitted");
      if (details.kind === "card" && details.save) {
        try {
          this.ports.store.saveCard(details.save, this.now());
        } catch {
          // The fill succeeded; a failed save does not undo it.
        }
      }
      if (details.kind === "address" && details.save) {
        try {
          this.ports.store.saveAddress(details.save, this.now());
        } catch {
          // The fill succeeded; a failed save does not undo it.
        }
      }
      const result: CheckoutVaultResult = {
        status: "filled",
        kind: details.kind,
        origin: pending.origin,
        via: details.via,
        fields: outcome.filled,
      };
      this.ports.emit(agentId, {
        type: "resolved",
        requestId,
        agentId,
        kind: pending.kind,
        origin: pending.origin,
        state: "filled",
      });
      pending.resolve(result);
      return result;
    }
    if (outcome.partial) {
      this.ports.claims.transition(claim.id, "uncertain");
      const result: CheckoutVaultResult = {
        status: "uncertain",
        kind: details.kind,
        origin: pending.origin,
        via: details.via,
      };
      this.ports.emit(agentId, {
        type: "resolved",
        requestId,
        agentId,
        kind: pending.kind,
        origin: pending.origin,
        state: "uncertain",
      });
      pending.resolve(result);
      return result;
    }
    this.ports.claims.transition(claim.id, "failed");
    const result: CheckoutVaultResult = {
      status: "failed",
      kind: details.kind,
      origin: pending.origin,
      reason: outcome.reason,
    };
    this.ports.emit(agentId, {
      type: "resolved",
      requestId,
      agentId,
      kind: pending.kind,
      origin: pending.origin,
      state: "failed",
      failure: outcome.reason,
    });
    pending.resolve(result);
    return result;
  }

  /** Dismissal/timeout of the form; nothing is filled and the claim is released. */
  cancel(agentId: string, requestId: string): boolean {
    const pending = this.pending.get(requestId);
    if (!pending || pending.agentId !== agentId) return false;
    pending.resolving = true;
    clearTimeout(pending.timer);
    this.pending.delete(requestId);
    this.ports.claims.transition(pending.claimId, "cancelled");
    this.ports.emit(agentId, {
      type: "resolved",
      requestId,
      agentId,
      kind: pending.kind,
      origin: pending.origin,
      state: "cancelled",
    });
    pending.resolve({ status: "cancelled", kind: pending.kind, origin: pending.origin });
    return true;
  }

  isRequest(requestId: string): boolean {
    return requestId.startsWith(CHECKOUT_REQUEST_PREFIX);
  }

  hasPending(agentId: string, requestId: string): boolean {
    const pending = this.pending.get(requestId);
    return pending !== undefined && pending.agentId === agentId;
  }

  kindOf(agentId: string, requestId: string): CheckoutKind | null {
    const pending = this.pending.get(requestId);
    return pending !== undefined && pending.agentId === agentId ? pending.kind : null;
  }

  listCards(): SavedCardSummary[] {
    return this.ports.store.listCards();
  }
  listAddresses(): SavedAddressSummary[] {
    return this.ports.store.listAddresses();
  }
  forgetCard(id: string): void {
    this.ports.store.removeCard(id);
  }
  forgetAddress(id: string): void {
    this.ports.store.removeAddress(id);
  }
}
