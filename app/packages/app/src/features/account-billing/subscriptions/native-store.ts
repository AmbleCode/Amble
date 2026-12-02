import type { Purchase, PurchaseStore } from "./controller";
import type { ProductSubscriptionIOS, RequestPurchaseProps } from "expo-iap";
import { areInAppSubscriptionsEnabled } from "./availability";

// Narrow SDK boundary. Loading is deferred so older native builds show setup-required
// instead of crashing at module import. expo-iap is pinned in the app manifest/lock.
type Product = Pick<
  ProductSubscriptionIOS,
  | "id"
  | "displayPrice"
  | "subscriptionPeriodUnitIOS"
  | "subscriptionPeriodNumberIOS"
  | "subscriptionOffers"
>;
export interface Iap {
  initConnection(): Promise<boolean>;
  endConnection(): Promise<boolean>;
  purchaseUpdatedListener(callback: (purchase: Purchase) => void): { remove(): void };
  purchaseErrorListener(callback: (error: { code: string }) => void): { remove(): void };
  fetchProducts(input: { skus: string[]; type: "subs" }): Promise<Product[] | null>;
  requestPurchase(input: RequestPurchaseProps): Promise<unknown>;
  getAvailablePurchases(): Promise<unknown>;
  restorePurchases(): Promise<void>;
  /** StoreKit sync is already exported by the pinned SDK; older binaries may omit it. */
  syncIOS?(): Promise<boolean>;
  finishTransaction(input: { purchase: Purchase; isConsumable: false }): Promise<void>;
  /** Absent from binaries built before the SDK exposed store subscription management. */
  deepLinkToSubscriptions?(options: null): Promise<void>;
}

interface StoreConnection {
  owners: Set<object>;
  tail: Promise<void>;
  connected: boolean;
  appleProducts: Map<string, { expiresAt: number; product: Promise<{ price: string }> }>;
}
const connections = new WeakMap<Iap, StoreConnection>();
function connectionFor(sdk: Iap): StoreConnection {
  let connection = connections.get(sdk);
  if (!connection) {
    connection = {
      owners: new Set(),
      tail: Promise.resolve(),
      connected: false,
      appleProducts: new Map(),
    };
    connections.set(sdk, connection);
  }
  return connection;
}
function serialize(connection: StoreConnection, operation: () => Promise<void>): Promise<void> {
  const next = connection.tail.then(operation);
  connection.tail = next.catch(() => {});
  return next;
}

// The pinned SDK also declares an "unknown" state, but the controller acts only on
// pending and purchased. Accepting any other string would let Restore finish without
// a terminal status, so the whole restored list is refused instead.
function restoredPurchase(value: unknown): value is Purchase {
  if (!value || typeof value !== "object") return false;
  const purchase = value as Partial<Purchase>;
  return (
    typeof purchase.id === "string" &&
    purchase.id.trim().length > 0 &&
    typeof purchase.productId === "string" &&
    purchase.productId.trim().length > 0 &&
    (purchase.purchaseState === "pending" || purchase.purchaseState === "purchased") &&
    (purchase.purchaseToken == null || typeof purchase.purchaseToken === "string") &&
    (purchase.isAcknowledgedAndroid == null || typeof purchase.isAcknowledgedAndroid === "boolean")
  );
}

function restoredPurchases(value: unknown): Purchase[] {
  if (!Array.isArray(value)) throw new Error("STORE_PURCHASES_INVALID");
  // Validate the whole authoritative list before allowing any receipt to be processed.
  for (const purchase of value) {
    if (!restoredPurchase(purchase)) throw new Error("STORE_PURCHASES_INVALID");
  }
  return value;
}

export function createNativeStore(
  platform: "ios" | "android",
  providedSdk?: Iap,
  options: { refreshProducts?: boolean } = {},
): PurchaseStore {
  if (!areInAppSubscriptionsEnabled()) throw new Error("STORE_UNAVAILABLE");
  const sdk = providedSdk ?? (require("expo-iap") as Iap);
  let listeners: Array<{ remove(): void }> = [];
  const offerTokens = new Map<string, string>();
  const connection = connectionFor(sdk);
  if (platform === "ios" && options.refreshProducts) connection.appleProducts.clear();
  const owner = {};
  let disposed = false;
  let started = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    listeners.forEach((listener) => listener.remove());
    listeners = [];
    if (!started) return;
    connection.owners.delete(owner);
    // SDK connections are global. A retired adapter cannot close a replacement's lease.
    void serialize(connection, async () => {
      if (connection.owners.size > 0) return;
      try {
        await sdk.endConnection();
      } finally {
        connection.connected = false;
        connection.appleProducts.clear();
      }
    }).catch(() => {});
  };
  return {
    async start(success, error) {
      if (disposed || started) throw new Error("STORE_UNAVAILABLE");
      started = true;
      connection.owners.add(owner);
      try {
        listeners.push(
          sdk.purchaseUpdatedListener((purchase) => {
            if (!disposed) success(purchase);
          }),
        );
        listeners.push(
          sdk.purchaseErrorListener((failure) => {
            if (!disposed) error(failure.code);
          }),
        );
        await serialize(connection, async () => {
          if (disposed || connection.connected) return;
          if (!(await sdk.initConnection())) throw new Error("STORE_UNAVAILABLE");
          connection.connected = true;
        });
      } catch (failure) {
        dispose();
        throw failure;
      }
    },
    async product(id, basePlan) {
      if (platform === "ios") {
        const cached = connection.appleProducts.get(id);
        if (cached && cached.expiresAt > Date.now()) return cached.product;
        // Controllers change with the selected plan; the SDK connection and its already
        // prefetched prices remain warm. Failures, explicit retry and disconnect invalidate.
        const product = (async () => {
          const item = ((await sdk.fetchProducts({ skus: [id], type: "subs" })) ?? []).find(
            (candidate) => candidate.id === id,
          );
          if (!item) throw new Error("STORE_PRODUCT_UNAVAILABLE");
          if (
            item.subscriptionPeriodUnitIOS !== "month" ||
            item.subscriptionPeriodNumberIOS !== "1"
          )
            throw new Error("STORE_MONTHLY_PLAN_REQUIRED");
          if (!item.displayPrice?.trim()) throw new Error("STORE_PRODUCT_UNAVAILABLE");
          return { price: item.displayPrice };
        })();
        const entry = { expiresAt: Date.now() + 60000, product };
        connection.appleProducts.set(id, entry);
        try {
          return await product;
        } catch (error) {
          if (connection.appleProducts.get(id) === entry) connection.appleProducts.delete(id);
          throw error;
        }
      }
      offerTokens.delete(id);
      const product = ((await sdk.fetchProducts({ skus: [id], type: "subs" })) ?? []).find(
        (item) => item.id === id,
      );
      if (!product) throw new Error("STORE_PRODUCT_UNAVAILABLE");
      // OpenIAP maps a base plan's id to basePlanId; discounted offers use offerId.
      const offer = product.subscriptionOffers?.find(
        (item) =>
          item.basePlanIdAndroid === basePlan &&
          item.id === basePlan &&
          item.type !== "promotional",
      );
      const phases = offer?.pricingPhasesAndroid?.pricingPhaseList;
      if (!offer || phases?.length !== 1 || phases[0].billingPeriod !== "P1M")
        throw new Error("STORE_MONTHLY_PLAN_REQUIRED");
      const price = phases[0].formattedPrice;
      if (!price?.trim()) throw new Error("STORE_PRODUCT_UNAVAILABLE");
      if (!offer.offerTokenAndroid?.trim()) throw new Error("STORE_PRODUCT_UNAVAILABLE");
      offerTokens.set(id, offer.offerTokenAndroid);
      return { price };
    },
    async buy(id, bindingId) {
      if (platform === "android") {
        const offerToken = offerTokens.get(id);
        if (!offerToken) throw new Error("STORE_PRODUCT_UNAVAILABLE");
        await sdk.requestPurchase({
          type: "subs",
          request: {
            google: {
              skus: [id],
              obfuscatedAccountId: bindingId,
              subscriptionOffers: [{ sku: id, offerToken }],
            },
          },
        });
        return;
      }
      await sdk.requestPurchase({
        type: "subs",
        request: {
          apple: {
            sku: id,
            appAccountToken: bindingId,
            quantity: 1,
            andDangerouslyFinishTransactionAutomatically: false,
          },
        },
      });
    },
    async restore() {
      if (platform === "ios") {
        // Require authoritative sync before accepting even an empty restored list.
        if (typeof sdk.syncIOS !== "function") throw new Error("STORE_UNAVAILABLE");
        if ((await sdk.syncIOS()) !== true) throw new Error("STORE_SYNC_FAILED");
      } else {
        await sdk.restorePurchases();
      }
      return restoredPurchases(await sdk.getAvailablePurchases());
    },
    finish: async (purchase) => {
      if (platform === "android" && purchase.isAcknowledgedAndroid) return;
      await sdk.finishTransaction({ purchase, isConsumable: false });
    },
    dispose,
  };
}

/**
 * Opens the platform store's own subscription management, where the person changes or
 * cancels renewal. Amble never cancels on their behalf. Android resolves this app's own
 * package natively, so production and debug application IDs both land on their listing.
 */
export async function openStoreSubscriptions(providedSdk?: Iap): Promise<void> {
  if (!areInAppSubscriptionsEnabled()) throw new Error("STORE_UNAVAILABLE");
  const sdk = providedSdk ?? (require("expo-iap") as Iap);
  if (!sdk.deepLinkToSubscriptions) throw new Error("STORE_UNAVAILABLE");
  try {
    await sdk.deepLinkToSubscriptions(null);
  } catch {
    throw new Error("STORE_UNAVAILABLE");
  }
}
