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
      reason: CheckoutFillFailure | "invalid_details" | "claim_unavailable" | "no_prompt";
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

type FormInput = Record<string, unknown>;

function filledText(input: FormInput, key: string): string | undefined {
  const value = input[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

function wantsSave(input: FormInput): boolean {
  return input.save === true || input.save === "true";
}

function readCardSubmission(input: FormInput): CheckoutSubmission | null {
  const cardId =
    typeof input.cardId === "string" && input.cardId.length > 0 ? input.cardId : undefined;
  const cvv = cvvValid(typeof input.cvv === "string" ? input.cvv : undefined);
  if (cardId) return cvv ? { kind: "card", cardId, cvv } : null;
  if (
    typeof input.number !== "string" ||
    typeof input.holder !== "string" ||
    input.expMonth === undefined ||
    input.expYear === undefined ||
    !cvv
  )
    return null;
  const label = filledText(input, "label");
  return {
    kind: "card",
    number: input.number,
    holder: input.holder,
    expMonth: typeof input.expMonth === "number" ? input.expMonth : String(input.expMonth),
    expYear: typeof input.expYear === "number" ? input.expYear : String(input.expYear),
    cvv,
    ...(label ? { label } : {}),
    ...(wantsSave(input) ? { save: true } : {}),
  };
}

function readAddressSubmission(input: FormInput): CheckoutSubmission | null {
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
  const line2 = filledText(input, "line2");
  const region = filledText(input, "region");
  const phone = filledText(input, "phone");
  const label = filledText(input, "label");
  return {
    kind: "address",
    name: input.name,
    line1: input.line1,
    ...(line2 ? { line2 } : {}),
    city: input.city,
    ...(region ? { region } : {}),
    postalCode: input.postalCode,
    country: input.country,
    ...(phone ? { phone } : {}),
    ...(label ? { label } : {}),
    ...(wantsSave(input) ? { save: true } : {}),
  };
}

/** Validates a form answer without storing anything; null means the card stays up. */
export function readCheckoutSubmission(
  kind: CheckoutKind,
  input: Record<string, unknown> | undefined,
): CheckoutSubmission | null {
  if (!input) return null;
  return kind === "card" ? readCardSubmission(input) : readAddressSubmission(input);
}

type CardSubmission = Extract<CheckoutSubmission, { kind: "card" }>;
type AddressSubmission = Extract<CheckoutSubmission, { kind: "address" }>;
type ResolvedState = Extract<CheckoutVaultEvent, { type: "resolved" }>["state"];
type ResolvedFailure = Extract<CheckoutVaultEvent, { type: "resolved" }>["failure"];

/** Runs a form normalizer; null means the entered details are not valid. */
function normalizedOrNull<T>(normalize: () => T): T | null {
  try {
    return normalize();
  } catch (error) {
    if (error instanceof CheckoutVaultError) return null;
    throw error;
  }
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
    const claim = await this.ports.claims.create({
      kind: input.kind,
      agentId,
      origin,
      ...(input.merchant ? { merchant: input.merchant } : {}),
      ...(typeof input.amountUsd === "number" ? { amountUsd: input.amountUsd } : {}),
      now: this.now(),
    });
    const saved = await this.savedDetails(input.kind);
    const setTimer = this.ports.setTimer ?? setTimeout;
    return new Promise<CheckoutVaultResult>((resolve) => {
      const timer = setTimer(
        () => void this.expire(requestId),
        this.ports.ttlMs ?? CHECKOUT_REQUEST_TTL_MS,
      );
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
      this.ports.emit(agentId, {
        type: "requested",
        requestId,
        agentId,
        kind: input.kind,
        origin,
        ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
        ...(input.merchant ? { merchant: input.merchant.slice(0, 200) } : {}),
        ...(typeof input.amountUsd === "number" ? { amountUsd: input.amountUsd } : {}),
        ...saved,
      });
    });
  }

  private async savedDetails(
    kind: CheckoutKind,
  ): Promise<{ savedCards?: SavedCardSummary[]; savedAddresses?: SavedAddressSummary[] }> {
    return kind === "card"
      ? { savedCards: (await this.ports.store.listCards()).slice(0, 8) }
      : { savedAddresses: (await this.ports.store.listAddresses()).slice(0, 8) };
  }

  /** Takes the request out of play. Only the caller that gets true may settle it. */
  private take(pending: Pending): boolean {
    if (this.pending.get(pending.id) !== pending) return false;
    this.pending.delete(pending.id);
    clearTimeout(pending.timer);
    return true;
  }

  private settle(
    pending: Pending,
    result: CheckoutVaultResult,
    state: ResolvedState,
    failure?: ResolvedFailure,
  ): CheckoutVaultResult {
    this.ports.emit(pending.agentId, {
      type: "resolved",
      requestId: pending.id,
      agentId: pending.agentId,
      kind: pending.kind,
      origin: pending.origin,
      state,
      ...(failure ? { failure } : {}),
    });
    pending.resolve(result);
    return result;
  }

  private async expire(requestId: string): Promise<void> {
    const pending = this.pending.get(requestId);
    if (!pending || !this.take(pending)) return;
    // An unwritable ledger must not leave the agent waiting on a dead form.
    await this.ports.claims.transition(pending.claimId, "cancelled").catch(() => undefined);
    const { kind, origin } = pending;
    this.settle(pending, { status: "expired", kind, origin }, "expired");
  }

  private async resolveDetails(
    pending: Pending,
    submission: CheckoutSubmission,
  ): Promise<ResolvedDetails | null> {
    if (submission.kind !== pending.kind) return null;
    return submission.kind === "card"
      ? this.resolveCard(submission)
      : this.resolveAddress(submission);
  }

  private async resolveCard(submission: CardSubmission): Promise<ResolvedDetails | null> {
    const cvv = cvvValid(submission.cvv);
    if (!cvv) return null;
    if (submission.cardId) {
      const saved = await this.ports.store.readCard(submission.cardId);
      if (!saved) return null;
      const { number, holder, expMonth, expYear } = saved;
      return { kind: "card", via: "saved", card: { number, holder, expMonth, expYear }, cvv };
    }
    const input: CardInput = {
      number: submission.number ?? "",
      holder: submission.holder ?? "",
      expMonth: submission.expMonth ?? "",
      expYear: submission.expYear ?? "",
      ...(submission.label ? { label: submission.label } : {}),
    };
    const card = normalizedOrNull(() => normalizeCardInput(input, this.now()));
    if (!card) return null;
    return { kind: "card", via: "new", card, cvv, ...(submission.save ? { save: card } : {}) };
  }

  private async resolveAddress(submission: AddressSubmission): Promise<ResolvedDetails | null> {
    if (submission.addressId) {
      const saved = await this.ports.store.readAddress(submission.addressId);
      if (!saved) return null;
      const { id: _id, savedAt: _savedAt, ...copy } = saved;
      return { kind: "address", via: "saved", address: copy };
    }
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
    const address = normalizedOrNull(() => normalizeAddressInput(input));
    if (!address) return null;
    return { kind: "address", via: "new", address, ...(submission.save ? { save: address } : {}) };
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
    // Held across every await below, so a second answer cannot start another fill.
    pending.resolving = true;
    let details: ResolvedDetails | null = null;
    try {
      details = await this.resolveDetails(pending, submission);
    } finally {
      if (!details) pending.resolving = false;
    }
    if (!details) return null;
    const claim = await this.ports.claims.get(pending.claimId);
    // Dismissed or expired while the details were being read.
    if (this.pending.get(requestId) !== pending) return null;
    if (!claim || claim.status !== "claimed") {
      this.take(pending);
      const { kind, origin } = pending;
      return this.settle(
        pending,
        { status: "failed", kind, origin, reason: "claim_unavailable" },
        "failed",
        "claim_unavailable",
      );
    }
    // Persist the one-use claim before the private value leaves the host.
    await this.ports.claims.transition(claim.id, "entered");
    if (this.pending.get(requestId) !== pending) return null;
    const outcome = await this.fill(pending, details);
    if (!this.take(pending)) return null;
    return this.conclude(pending, details, outcome);
  }

  private async fill(pending: Pending, details: ResolvedDetails): Promise<CheckoutFillOutcome> {
    const target = { broker: this.ports.broker, context: pending.context, origin: pending.origin };
    try {
      return details.kind === "card"
        ? await fillCard({ ...target, card: details.card, cvv: details.cvv })
        : await fillAddress({ ...target, address: details.address });
    } catch {
      return { ok: false, reason: "fill_failed", partial: true };
    }
  }

  private async saveEntered(details: ResolvedDetails): Promise<void> {
    try {
      if (details.kind === "card" && details.save)
        await this.ports.store.saveCard(details.save, this.now());
      if (details.kind === "address" && details.save)
        await this.ports.store.saveAddress(details.save, this.now());
    } catch {
      // The fill succeeded; a failed save does not undo it.
    }
  }

  private async conclude(
    pending: Pending,
    details: ResolvedDetails,
    outcome: CheckoutFillOutcome,
  ): Promise<CheckoutVaultResult> {
    const { kind, via } = details;
    const { origin, claimId } = pending;
    if (outcome.ok) {
      await this.ports.claims.transition(claimId, "submitted");
      await this.saveEntered(details);
      const result = { status: "filled", kind, origin, via, fields: outcome.filled } as const;
      return this.settle(pending, result, "filled");
    }
    if (outcome.partial) {
      await this.ports.claims.transition(claimId, "uncertain");
      return this.settle(pending, { status: "uncertain", kind, origin, via }, "uncertain");
    }
    await this.ports.claims.transition(claimId, "failed");
    const { reason } = outcome;
    return this.settle(pending, { status: "failed", kind, origin, reason }, "failed", reason);
  }

  /** Dismissal/timeout of the form; nothing is filled and the claim is released. */
  async cancel(agentId: string, requestId: string): Promise<boolean> {
    const pending = this.pending.get(requestId);
    if (!pending || pending.agentId !== agentId) return false;
    pending.resolving = true;
    this.take(pending);
    await this.ports.claims.transition(pending.claimId, "cancelled");
    const { kind, origin } = pending;
    this.settle(pending, { status: "cancelled", kind, origin }, "cancelled");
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

  listCards(): Promise<SavedCardSummary[]> {
    return this.ports.store.listCards();
  }
  listAddresses(): Promise<SavedAddressSummary[]> {
    return this.ports.store.listAddresses();
  }
  forgetCard(id: string): Promise<void> {
    return this.ports.store.removeCard(id);
  }
  forgetAddress(id: string): Promise<void> {
    return this.ports.store.removeAddress(id);
  }
}
