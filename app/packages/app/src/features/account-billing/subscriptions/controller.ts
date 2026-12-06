import { readSubscriptionStatus, statusFailureCode } from "./status-read";
import { purchaseTiming } from "./purchase-timing";

export type Store = "apple" | "google";
export interface Purchase {
  id: string;
  productId: string;
  purchaseState: string;
  purchaseToken?: string | null;
  isAcknowledgedAndroid?: boolean | null;
}
export type SubscriptionState =
  | "ready"
  | "checking"
  | "status-unavailable"
  | "processing"
  | "pending"
  | "verifying"
  | "active"
  | "ending"
  | "expired"
  | "cancelled"
  | "failed";
export interface PurchaseStore {
  start(success: (purchase: Purchase) => void, error: (code: string) => void): Promise<void>;
  product(id: string, basePlan?: string): Promise<{ price: string }>;
  buy(id: string, bindingId: string, basePlan?: string): Promise<void>;
  restore(): Promise<Purchase[]>;
  finish(purchase: Purchase): Promise<void>;
  dispose(): void;
}
export interface PurchaseBackend {
  prepare(): Promise<{ bindingId: string; productId: string }>;
  verify(proof: string): Promise<{ verified?: boolean; status: string; scope: "account" }>;
  status(): Promise<{ verified?: boolean; status: string; scope: "account" }>;
}

/** Receipts Apple cannot match in this store environment can never be delivered here. */
const TERMINAL_STORE_REFUSALS = new Set([
  "STORE_PURCHASE_MISMATCH",
  "STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED",
  "STORE_APPLE_TRANSACTION_LOOKUP_NOT_FOUND",
]);

/** The server's 60 s verification lease refused a concurrent read; retry, don't fail. */
const STORE_LEASE_CONFLICT = "STORE_BUSY";
const LEASE_RETRY_LIMIT = 5;

export class SubscriptionController {
  private disposed = false;
  private readonly leaseRetries = new Map<string, number>();
  private processing = new Set<string>();
  private finished = new Set<string>();
  private busy = false;
  /** A Restore the person tapped, so its receipts are theirs to hear about. */
  private restoring = false;
  private revision = 0;
  private phase: SubscriptionState = "ready";
  private lastCode: string | null = null;
  private statusRead: AbortController | null = null;
  constructor(
    private readonly options: {
      store: Store;
      productId: string;
      /** Other products in this account's server-owned subscription catalog. */
      productIds?: readonly string[];
      /** Display metadata for the other server-catalog plans, without preparing checkout. */
      catalogProducts?: readonly { id: string; basePlan?: string }[];
      productLoaded?: (id: string, price: string | null) => void;
      verifiedStatus?: () => void;
      statusReceived?: (reply: Awaited<ReturnType<PurchaseBackend["status"]>>) => void;
      statusUnavailable?: (code: string) => void;
      basePlan?: string;
      native: PurchaseStore;
      backend: PurchaseBackend;
      isActive: () => boolean;
      changed: (state: SubscriptionState) => void;
    },
  ) {}
  private set(state: SubscriptionState) {
    if (!this.disposed && this.options.isActive()) {
      this.revision++;
      this.phase = state;
      this.options.changed(state);
    }
  }
  /** The last bounded server/store failure code, so the UI can explain it. */
  get failureCode(): string | null {
    return this.lastCode;
  }
  private errorCode(error: unknown, fallback: string): string {
    const supplied = (error as { code?: unknown } | null)?.code;
    let code = "";
    if (typeof supplied === "string") code = supplied;
    else if (error instanceof Error) code = error.message;
    return /^(?:[A-Z][A-Z0-9_]{2,63}|user-cancelled|payment-pending)$/.test(code) ? code : fallback;
  }
  /** Whether the person started the current purchase or restore from this screen. */
  private requestedHere(): boolean {
    return this.restoring || this.phase === "processing" || this.phase === "pending";
  }
  private accepts(purchase: Purchase): boolean {
    return (this.options.productIds ?? [this.options.productId]).includes(purchase.productId);
  }
  private failure(code: string) {
    this.lastCode = code;
    this.busy = false;
    if (code === "user-cancelled" || code === "E_USER_CANCELLED") this.set("cancelled");
    else if (code === "payment-pending") this.set("pending");
    else this.set("failed");
  }
  private reportProduct(id: string, price: string | null) {
    if (!this.disposed && this.options.isActive()) this.options.productLoaded?.(id, price);
  }
  private reportVerifiedStatus() {
    if (!this.disposed && this.options.isActive()) this.options.verifiedStatus?.();
  }
  private isCurrent(revision = this.revision) {
    return revision === this.revision && !this.disposed && this.options.isActive();
  }
  async start() {
    try {
      await this.options.native.start(
        (purchase) => {
          void this.receive(purchase);
        },
        (code) => this.failure(code),
      );
    } catch (error) {
      for (const id of new Set([
        this.options.productId,
        ...(this.options.catalogProducts ?? []).map((product) => product.id),
      ]))
        this.reportProduct(id, null);
      throw error;
    }
    if (this.disposed || !this.options.isActive()) {
      this.options.native.dispose();
      return;
    }
    const load = async (id: string, basePlan?: string) => {
      try {
        const product = await this.options.native.product(id, basePlan);
        this.reportProduct(id, product.price || null);
        return product;
      } catch (error) {
        this.reportProduct(id, null);
        throw error;
      }
    };
    const selected = load(this.options.productId, this.options.basePlan);
    for (const product of this.options.catalogProducts ?? []) {
      if (product.id !== this.options.productId)
        void load(product.id, product.basePlan).catch(() => {});
    }
    // Another plan's metadata cannot block the selected checkout or account-status read.
    return selected;
  }
  /**
   * StoreKit/Play can accept a purchase request without ever presenting a sheet:
   * a device with no usable store account leaves the request pending forever.
   * Bound the presentation wait so the section never stays in `processing`.
   * The purchase listener stays active, so a later transaction is still handled.
   */
  private async requestNativePurchase(productId: string, bindingId: string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const request = this.options.native.buy(productId, bindingId, this.options.basePlan);
    // A late rejection after the deadline must not become an unhandled rejection.
    request.catch(() => {});
    try {
      await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("STORE_REQUEST_TIMEOUT")), 45000);
        }),
      ]);
    } finally {
      clearTimeout(timer!);
    }
  }

  async buy() {
    if (this.busy || this.disposed || !this.options.isActive()) return;
    this.busy = true;
    this.lastCode = null;
    this.set("processing");
    const timing = purchaseTiming();
    try {
      const binding = await this.options.backend.prepare();
      if (this.disposed || !this.options.isActive()) return;
      if (binding.productId !== this.options.productId) throw new Error("STORE_PRODUCT_CHANGED");
      timing("store-requested");
      await this.requestNativePurchase(binding.productId, binding.bindingId);
      // The request's resolution is NOT purchase success. Wait for the transaction event.
    } catch (error) {
      this.failure(this.errorCode(error, "STORE_REQUEST_FAILED"));
    }
  }
  async receive(purchase: Purchase) {
    if (
      this.disposed ||
      !this.options.isActive() ||
      !this.accepts(purchase) ||
      this.processing.has(purchase.id) ||
      this.finished.has(purchase.id)
    )
      return;
    if (purchase.purchaseState === "pending") {
      this.set("pending");
      return;
    }
    if (purchase.purchaseState !== "purchased") return;
    // Only a purchase the person started from this screen may fail the section. A
    // leftover store transaction replayed at launch is cleared without disabling checkout.
    const requested = this.requestedHere();
    const previous = this.phase;
    this.processing.add(purchase.id);
    this.busy = true;
    this.lastCode = null;
    this.set("verifying");
    try {
      const proof = this.options.store === "apple" ? purchase.id : purchase.purchaseToken;
      if (!proof) throw new Error("STORE_PROOF_MISSING");
      const status = await this.options.backend.verify(proof);
      if (this.disposed || !this.options.isActive()) return;
      if (
        status.verified !== true ||
        status.scope !== "account" ||
        !["active", "ending", "expired"].includes(status.status)
      )
        throw new Error("STORE_UNVERIFIED");
      await this.options.native.finish(purchase);
      this.finished.add(purchase.id);
      this.set(status.status as SubscriptionState);
      this.reportVerifiedStatus();
    } catch (error) {
      const code = this.errorCode(error, "STORE_UNVERIFIED");
      // A transaction that provably belongs to another bundle, product, account or
      // store environment can never be delivered by this build. Leaving it unfinished
      // makes StoreKit keep delivering it instead of presenting a new purchase sheet.
      // Transient refusals stay pending so a real purchase can still be retried.
      if (TERMINAL_STORE_REFUSALS.has(code)) {
        await this.options.native.finish(purchase).catch(() => {});
      }
      const attempt = this.leaseRetries.get(purchase.id) ?? 0;
      if (code === STORE_LEASE_CONFLICT && attempt < LEASE_RETRY_LIMIT) {
        this.leaseRetries.set(purchase.id, attempt + 1);
        setTimeout(
          () => {
            void this.receive(purchase);
          },
          2500 * (attempt + 1),
        );
        return;
      }
      console.info("[Amble subscriptions] purchase failure", code);
      const resolved = TERMINAL_STORE_REFUSALS.has(code) || code === STORE_LEASE_CONFLICT;
      if (requested || !resolved) this.failure(code);
      else {
        this.lastCode = code;
        this.set(previous === "checking" ? "ready" : previous);
      }
    } finally {
      this.processing.delete(purchase.id);
      this.busy = false;
    }
  }
  async restore() {
    if (this.busy || this.disposed || !this.options.isActive()) return;
    this.busy = true;
    this.restoring = true;
    this.lastCode = null;
    this.set("verifying");
    try {
      const purchases = await this.options.native.restore();
      this.finished.clear();
      // Every restored purchase still passes server verification; restore is never a local grant.
      for (const purchase of purchases) await this.receive(purchase);
      if (!purchases.some((purchase) => this.accepts(purchase))) {
        this.busy = false;
        this.set("ready");
        await this.refresh();
      }
    } catch (error) {
      this.failure(this.errorCode(error, "STORE_UNVERIFIED"));
    } finally {
      this.restoring = false;
      this.busy = false;
    }
  }
  async refresh() {
    if (!this.isCurrent() || ["processing", "verifying"].includes(this.phase)) return;
    this.statusRead?.abort();
    const read = new AbortController();
    this.statusRead = read;
    // Starting a newer read also fences an older read, even before either resolves.
    const revision = ++this.revision;
    if (this.phase !== "pending") {
      this.phase = "checking";
      this.options.changed("checking");
    }
    try {
      const result = await readSubscriptionStatus(
        () => this.options.backend.status(),
        read.signal,
        () => this.isCurrent(revision),
      );
      if (!this.isCurrent(revision)) return;
      if (!result || typeof result !== "object") throw new Error("STORE_RESPONSE_INVALID");
      if (result.scope !== "account") throw new Error("STORE_SCOPE_MISMATCH");
      if (!["free", "active", "ending", "expired"].includes(result.status))
        throw new Error("STORE_RESPONSE_INVALID");
      if (result.status !== "free" && result.verified !== true) throw new Error("STORE_UNVERIFIED");
      if (this.phase === "pending" && result.status === "free") return;
      this.options.statusReceived?.(result);
      this.busy = false;
      this.lastCode = null;
      this.set(
        ["active", "ending", "expired"].includes(result.status)
          ? (result.status as SubscriptionState)
          : "ready",
      );
      this.reportVerifiedStatus();
    } catch (error) {
      if (!this.isCurrent(revision)) return;
      this.lastCode = statusFailureCode(error);
      this.options.statusUnavailable?.(this.lastCode);
      if (this.phase !== "pending") this.set("status-unavailable");
    }
  }
  dispose() {
    this.disposed = true;
    this.statusRead?.abort();
    this.options.native.dispose();
  }
}
