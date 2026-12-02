import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { SubscriptionOffer } from "expo-iap";
import { createNativeStore, openStoreSubscriptions, type Iap } from "./native-store";
import { SubscriptionController } from "./controller";
const nativePlatform = vi.hoisted(() => ({ os: "android" }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return nativePlatform.os;
    },
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  nativePlatform.os = "android";
  vi.useRealTimers();
});
function googleOffer(overrides: Partial<SubscriptionOffer> = {}): SubscriptionOffer {
  return {
    id: "base",
    type: "introductory",
    displayPrice: "€15",
    price: 15,
    basePlanIdAndroid: "base",
    offerTokenAndroid: "offer",
    pricingPhasesAndroid: {
      pricingPhaseList: [
        {
          billingPeriod: "P1M",
          formattedPrice: "€15",
          billingCycleCount: 0,
          priceAmountMicros: "15000000",
          priceCurrencyCode: "EUR",
          recurrenceMode: 1,
        },
      ],
    },
    ...overrides,
  };
}
function fixture() {
  const sdk: Iap = {
    initConnection: vi.fn(async () => true),
    endConnection: vi.fn(async () => true),
    purchaseUpdatedListener: vi.fn(() => ({ remove: vi.fn() })),
    purchaseErrorListener: vi.fn(() => ({ remove: vi.fn() })),
    fetchProducts: vi.fn(async () => [
      {
        id: "monthly",
        displayPrice: "$15",
        subscriptionPeriodUnitIOS: "month" as const,
        subscriptionPeriodNumberIOS: "1",
        subscriptionOffers: [googleOffer()],
      },
    ]),
    requestPurchase: vi.fn(async () => undefined),
    getAvailablePurchases: vi.fn(async () => []),
    restorePurchases: vi.fn(async () => {}),
    syncIOS: vi.fn(async () => true),
    finishTransaction: vi.fn(async () => {}),
  };
  return sdk;
}
describe("native store adapter", () => {
  it("accepts the installed SDK product and checkout signatures without loading native code", () => {
    type Sdk = typeof import("expo-iap");
    expectTypeOf<Sdk["fetchProducts"]>().toExtend<Iap["fetchProducts"]>();
    expectTypeOf<Sdk["requestPurchase"]>().toExtend<Iap["requestPurchase"]>();
  });
  it("iOS reuses prefetched prices across plan controllers, expires them and explicitly retries", async () => {
    vi.useFakeTimers();
    const sdk = fixture();
    const first = createNativeStore("ios", sdk);
    await first.start(
      () => {},
      () => {},
    );
    await first.product("monthly");
    const next = createNativeStore("ios", sdk);
    first.dispose();
    await next.start(
      () => {},
      () => {},
    );
    await next.product("monthly");
    expect(sdk.fetchProducts).toHaveBeenCalledTimes(1);
    expect(sdk.initConnection).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60000);
    await next.product("monthly");
    expect(sdk.fetchProducts).toHaveBeenCalledTimes(2);
    const retry = createNativeStore("ios", sdk, { refreshProducts: true });
    next.dispose();
    await retry.start(
      () => {},
      () => {},
    );
    await retry.product("monthly");
    expect(sdk.fetchProducts).toHaveBeenCalledTimes(3);
    retry.dispose();
  });
  it("coalesces in-flight Apple product reads and never caches failed prices", async () => {
    const sdk = fixture();
    const store = createNativeStore("ios", sdk);
    await store.start(
      () => {},
      () => {},
    );
    const original = vi.mocked(sdk.fetchProducts).getMockImplementation()!;
    vi.mocked(sdk.fetchProducts).mockRejectedValueOnce(new Error("STORE_PRODUCT_UNAVAILABLE"));
    const results = await Promise.allSettled([store.product("monthly"), store.product("monthly")]);
    expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);
    expect(sdk.fetchProducts).toHaveBeenCalledTimes(1);
    vi.mocked(sdk.fetchProducts).mockImplementation(original);
    await expect(store.product("monthly")).resolves.toEqual({ price: "$15" });
    expect(sdk.fetchProducts).toHaveBeenCalledTimes(2);
    store.dispose();
  });
  it("refuses every iOS store entry before loading or calling StoreKit", async () => {
    nativePlatform.os = "ios";
    vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
    const sdk = fixture();
    expect(() => createNativeStore("ios", sdk)).toThrow("STORE_UNAVAILABLE");
    expect(() => createNativeStore("ios")).toThrow("STORE_UNAVAILABLE");
    await expect(openStoreSubscriptions(sdk)).rejects.toThrow("STORE_UNAVAILABLE");
    await expect(openStoreSubscriptions()).rejects.toThrow("STORE_UNAVAILABLE");
    for (const method of Object.values(sdk)) expect(method).not.toHaveBeenCalled();
  });
  it("disposes both SDK listeners and ignores late purchase and error callbacks", async () => {
    const sdk = fixture();
    const success = vi.fn();
    const failure = vi.fn();
    const store = createNativeStore("android", sdk);
    await store.start(success, failure);
    const onPurchase = vi.mocked(sdk.purchaseUpdatedListener).mock.calls[0]![0];
    const onError = vi.mocked(sdk.purchaseErrorListener).mock.calls[0]![0];
    const purchase = { id: "transaction", productId: "monthly", purchaseState: "pending" };
    onPurchase(purchase);
    onError({ code: "payment-pending" });
    expect(success).toHaveBeenCalledWith(purchase);
    expect(failure).toHaveBeenCalledWith("payment-pending");
    store.dispose();
    onPurchase({ ...purchase, purchaseState: "purchased" });
    onError({ code: "user-cancelled" });
    expect(success).toHaveBeenCalledTimes(1);
    expect(failure).toHaveBeenCalledTimes(1);
    for (const listener of [
      vi.mocked(sdk.purchaseUpdatedListener).mock.results[0]!.value,
      vi.mocked(sdk.purchaseErrorListener).mock.results[0]!.value,
    ])
      expect(listener.remove).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(sdk.endConnection).toHaveBeenCalledTimes(1));
  });
  it("refused connection removes listeners and never fetches products or launches a purchase", async () => {
    const sdk = fixture();
    vi.mocked(sdk.initConnection).mockResolvedValue(false);
    const store = createNativeStore("ios", sdk);
    await expect(store.start(vi.fn(), vi.fn())).rejects.toThrow("STORE_UNAVAILABLE");
    for (const listener of [
      vi.mocked(sdk.purchaseUpdatedListener).mock.results[0]!.value,
      vi.mocked(sdk.purchaseErrorListener).mock.results[0]!.value,
    ])
      expect(listener.remove).toHaveBeenCalledTimes(1);
    expect(sdk.fetchProducts).not.toHaveBeenCalled();
    expect(sdk.requestPurchase).not.toHaveBeenCalled();
    store.dispose();
  });
  it("a rejected store restore does not read or finish local purchases", async () => {
    const sdk = fixture();
    vi.mocked(sdk.restorePurchases).mockRejectedValue(new Error("store refused"));
    const store = createNativeStore("android", sdk);
    await expect(store.restore()).rejects.toThrow("store refused");
    expect(sdk.getAvailablePurchases).not.toHaveBeenCalled();
    expect(sdk.finishTransaction).not.toHaveBeenCalled();
  });
  it("uses the existing StoreKit sync API before reading restored purchases", async () => {
    const sdk = fixture();
    const purchase = { id: "transaction", productId: "monthly", purchaseState: "purchased" };
    vi.mocked(sdk.getAvailablePurchases).mockResolvedValue([purchase]);
    const store = createNativeStore("ios", sdk);
    expect(await store.restore()).toEqual([purchase]);
    expect(sdk.syncIOS).toHaveBeenCalledOnce();
    expect(sdk.restorePurchases).not.toHaveBeenCalled();
    expect(vi.mocked(sdk.syncIOS!).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(sdk.getAvailablePurchases).mock.invocationCallOrder[0],
    );
    expect(sdk.finishTransaction).not.toHaveBeenCalled();
  });
  it.each([
    { result: "rejected", code: "store refused" },
    { result: "false", code: "STORE_SYNC_FAILED" },
    { result: "missing", code: "STORE_UNAVAILABLE" },
  ])(
    "refuses $result StoreKit sync before reading or finishing purchases",
    async ({ result, code }) => {
      const sdk = fixture();
      if (result === "missing") delete sdk.syncIOS;
      else if (result === "false") vi.mocked(sdk.syncIOS!).mockResolvedValue(false);
      else vi.mocked(sdk.syncIOS!).mockRejectedValue(new Error("store refused"));
      const store = createNativeStore("ios", sdk);
      await expect(store.restore()).rejects.toThrow(code);
      expect(sdk.restorePurchases).not.toHaveBeenCalled();
      expect(sdk.getAvailablePurchases).not.toHaveBeenCalled();
      expect(sdk.finishTransaction).not.toHaveBeenCalled();
    },
  );
  it.each([
    { case: "null list", purchases: null },
    { case: "object list", purchases: {} },
    { case: "null entry", purchases: [null] },
    { case: "missing state", purchases: [{ id: "transaction", productId: "monthly" }] },
    {
      case: "unknown state",
      purchases: [{ id: "transaction", productId: "monthly", purchaseState: "unknown" }],
    },
    {
      case: "blank state",
      purchases: [{ id: "transaction", productId: "monthly", purchaseState: " " }],
    },
    {
      case: "padded state",
      purchases: [{ id: "transaction", productId: "monthly", purchaseState: " purchased " }],
    },
    {
      case: "blank identity",
      purchases: [{ id: " ", productId: "monthly", purchaseState: "purchased" }],
    },
    {
      case: "invalid token",
      purchases: [
        { id: "transaction", productId: "monthly", purchaseState: "purchased", purchaseToken: 7 },
      ],
    },
    {
      case: "invalid acknowledgement",
      purchases: [
        {
          id: "transaction",
          productId: "monthly",
          purchaseState: "purchased",
          isAcknowledgedAndroid: "true",
        },
      ],
    },
    { case: "sparse list", purchases: Object.assign([], { length: 1 }) },
  ])("refuses malformed restored purchase lists ($case)", async ({ purchases }) => {
    const sdk = fixture();
    vi.mocked(sdk.getAvailablePurchases).mockResolvedValue(purchases);
    for (const platform of ["ios", "android"] as const) {
      await expect(createNativeStore(platform, sdk).restore()).rejects.toThrow(
        "STORE_PURCHASES_INVALID",
      );
    }
    expect(sdk.finishTransaction).not.toHaveBeenCalled();
  });
  it.each(["ios", "android"] as const)(
    "preserves valid empty %s restore results",
    async (platform) => {
      const sdk = fixture();
      expect(await createNativeStore(platform, sdk).restore()).toEqual([]);
    },
  );
  it("rejects a mixed restore list before server verification and retries through the same controller", async () => {
    const sdk = fixture();
    const purchase = { id: "transaction", productId: "monthly", purchaseState: "purchased" };
    vi.mocked(sdk.getAvailablePurchases).mockResolvedValueOnce([
      purchase,
      { productId: "monthly", purchaseState: "purchased" },
    ]);
    const backend = {
      prepare: vi.fn(async () => ({ bindingId: "binding", productId: "monthly" })),
      verify: vi.fn(async () => ({ verified: true, status: "active", scope: "account" as const })),
      status: vi.fn(async () => ({ status: "free", scope: "account" as const })),
    };
    const changed = vi.fn();
    const controller = new SubscriptionController({
      store: "apple",
      productId: "monthly",
      native: createNativeStore("ios", sdk),
      backend,
      isActive: () => true,
      changed,
    });
    await controller.restore();
    expect(changed).toHaveBeenLastCalledWith("failed");
    expect(controller.failureCode).toBe("STORE_PURCHASES_INVALID");
    expect(backend.verify).not.toHaveBeenCalled();
    expect(backend.status).not.toHaveBeenCalled();
    expect(sdk.finishTransaction).not.toHaveBeenCalled();
    vi.mocked(sdk.getAvailablePurchases).mockResolvedValueOnce([purchase]);
    await controller.restore();
    expect(backend.verify).toHaveBeenCalledWith("transaction");
    expect(sdk.finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: false });
    expect(backend.verify.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(sdk.finishTransaction).mock.invocationCallOrder[0],
    );
    expect(changed).toHaveBeenLastCalledWith("active");
    expect(controller.failureCode).toBeNull();
  });
  it.each([
    { case: "unknown", state: "unknown" },
    { case: "whitespace", state: " " },
  ])(
    "refuses a mixed restored list with an accepted $case state before verification and retries",
    async ({ state }) => {
      const sdk = fixture();
      const purchase = { id: "transaction", productId: "monthly", purchaseState: "purchased" };
      vi.mocked(sdk.getAvailablePurchases).mockResolvedValueOnce([
        purchase,
        { id: "unhandled", productId: "monthly", purchaseState: state },
      ]);
      const backend = {
        prepare: vi.fn(async () => ({ bindingId: "binding", productId: "monthly" })),
        verify: vi.fn(async () => ({
          verified: true,
          status: "active",
          scope: "account" as const,
        })),
        status: vi.fn(async () => ({ status: "free", scope: "account" as const })),
      };
      const changed = vi.fn();
      const controller = new SubscriptionController({
        store: "apple",
        productId: "monthly",
        native: createNativeStore("ios", sdk),
        backend,
        isActive: () => true,
        changed,
      });
      await controller.restore();
      expect(changed).toHaveBeenLastCalledWith("failed");
      expect(controller.failureCode).toBe("STORE_PURCHASES_INVALID");
      expect(changed).not.toHaveBeenCalledWith("active");
      expect(backend.verify).not.toHaveBeenCalled();
      expect(backend.status).not.toHaveBeenCalled();
      expect(sdk.finishTransaction).not.toHaveBeenCalled();
      // The failed restore released busy, so the same controller can retry.
      vi.mocked(sdk.getAvailablePurchases).mockResolvedValueOnce([purchase]);
      await controller.restore();
      expect(backend.verify).toHaveBeenCalledWith("transaction");
      expect(sdk.finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: false });
      expect(backend.verify.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(sdk.finishTransaction).mock.invocationCallOrder[0],
      );
      expect(changed).toHaveBeenLastCalledWith("active");
      expect(controller.failureCode).toBeNull();
    },
  );
  it.each(["rejected", "false", "missing"])(
    "keeps a refused %s sync away from server verification and transaction finishing",
    async (result) => {
      const sdk = fixture();
      if (result === "missing") delete sdk.syncIOS;
      else if (result === "false") vi.mocked(sdk.syncIOS!).mockResolvedValue(false);
      else vi.mocked(sdk.syncIOS!).mockRejectedValue(new Error("private native error"));
      const backend = {
        prepare: vi.fn(async () => ({ bindingId: "binding", productId: "monthly" })),
        verify: vi.fn(async () => ({
          verified: true,
          status: "active",
          scope: "account" as const,
        })),
        status: vi.fn(async () => ({ status: "free", scope: "account" as const })),
      };
      const changed = vi.fn();
      const controller = new SubscriptionController({
        store: "apple",
        productId: "monthly",
        native: createNativeStore("ios", sdk),
        backend,
        isActive: () => true,
        changed,
      });
      await controller.restore();
      expect(changed).toHaveBeenLastCalledWith("failed");
      expect(controller.failureCode).not.toContain("private native error");
      expect(backend.verify).not.toHaveBeenCalled();
      expect(backend.status).not.toHaveBeenCalled();
      expect(sdk.finishTransaction).not.toHaveBeenCalled();
    },
  );
  it.each(["annual", "introductory", "promotion"] as const)(
    "refuses the unsupported Google %s offer before purchase",
    async (kind) => {
      const sdk = fixture();
      vi.mocked(sdk.fetchProducts).mockResolvedValue([
        {
          id: "monthly",
          displayPrice: "$15",
          subscriptionOffers: [
            googleOffer({
              id: kind === "promotion" ? "promo" : "base",
              type: kind === "promotion" ? "promotional" : "introductory",
              offerTokenAndroid: "unsupported-offer",
              pricingPhasesAndroid: {
                pricingPhaseList:
                  kind === "introductory"
                    ? [
                        {
                          ...googleOffer().pricingPhasesAndroid!.pricingPhaseList[0],
                          formattedPrice: "$0",
                        },
                        googleOffer().pricingPhasesAndroid!.pricingPhaseList[0],
                      ]
                    : [
                        {
                          ...googleOffer().pricingPhasesAndroid!.pricingPhaseList[0],
                          billingPeriod: kind === "annual" ? "P1Y" : "P1M",
                        },
                      ],
              },
            }),
          ],
        },
      ]);
      const store = createNativeStore("android", sdk);
      await expect(store.product("monthly", "base")).rejects.toThrow("STORE_MONTHLY_PLAN_REQUIRED");
      expect(sdk.requestPurchase).not.toHaveBeenCalled();
    },
  );
  it("retired initialization cannot disconnect a replacement adapter and disposal is idempotent", async () => {
    const sdk = fixture();
    let initialize!: (ready: boolean) => void;
    vi.mocked(sdk.initConnection).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          initialize = resolve;
        }),
    );
    const retired = createNativeStore("ios", sdk);
    const replacement = createNativeStore("ios", sdk);
    const oldStart = retired.start(vi.fn(), vi.fn());
    await vi.waitFor(() => expect(sdk.initConnection).toHaveBeenCalledTimes(1));
    retired.dispose();
    const newStart = replacement.start(vi.fn(), vi.fn());
    initialize(true);
    await oldStart;
    // Controller.start can observe its disposal only after the native init finishes.
    retired.dispose();
    await newStart;
    expect(sdk.endConnection).not.toHaveBeenCalled();
    expect(sdk.initConnection).toHaveBeenCalledTimes(1);
    expect(await replacement.product("monthly")).toEqual({ price: "$15" });
    replacement.dispose();
    replacement.dispose();
    await vi.waitFor(() => expect(sdk.endConnection).toHaveBeenCalledTimes(1));
  });
  it("serializes a replacement initialization behind an already running teardown", async () => {
    const sdk = fixture();
    const first = createNativeStore("ios", sdk);
    await first.start(vi.fn(), vi.fn());
    let ended!: (result: boolean) => void;
    vi.mocked(sdk.endConnection).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          ended = resolve;
        }),
    );
    first.dispose();
    await vi.waitFor(() => expect(sdk.endConnection).toHaveBeenCalledTimes(1));
    const second = createNativeStore("ios", sdk);
    const started = second.start(vi.fn(), vi.fn());
    await Promise.resolve();
    expect(sdk.initConnection).toHaveBeenCalledTimes(1);
    ended(true);
    await started;
    expect(sdk.initConnection).toHaveBeenCalledTimes(2);
    second.dispose();
  });
  it("uses Apple account binding and manual finishing", async () => {
    const sdk = fixture();
    const store = createNativeStore("ios", sdk);
    expect(await store.product("monthly")).toEqual({ price: "$15" });
    await store.buy("monthly", "binding");
    expect(sdk.requestPurchase).toHaveBeenCalledWith({
      type: "subs",
      request: {
        apple: {
          sku: "monthly",
          appAccountToken: "binding",
          quantity: 1,
          andDangerouslyFinishTransactionAutomatically: false,
        },
      },
    });
  });
  it("uses the Google monthly base-plan price, offer token and obfuscated binding", async () => {
    const sdk = fixture();
    const store = createNativeStore("android", sdk);
    expect(await store.product("monthly", "base")).toEqual({ price: "€15" });
    await store.buy("monthly", "binding");
    expect(sdk.requestPurchase).toHaveBeenCalledWith({
      type: "subs",
      request: {
        google: {
          skus: ["monthly"],
          obfuscatedAccountId: "binding",
          subscriptionOffers: [{ sku: "monthly", offerToken: "offer" }],
        },
      },
    });
    await expect(store.product("monthly", "wrong-base")).rejects.toThrow(
      "STORE_MONTHLY_PLAN_REQUIRED",
    );
    await expect(store.buy("monthly", "binding")).rejects.toThrow("STORE_PRODUCT_UNAVAILABLE");
    expect(sdk.requestPurchase).toHaveBeenCalledTimes(1);
  });
  it("selects the base plan among standardized Google offers while iOS sales are suspended", async () => {
    vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
    const sdk = fixture();
    const products = (await sdk.fetchProducts({ skus: ["monthly"], type: "subs" }))!;
    products[0].subscriptionOffers = [
      googleOffer({ id: "promo", type: "promotional", offerTokenAndroid: "promo-token" }),
      googleOffer({ type: "promotional", offerTokenAndroid: "same-id-promo-token" }),
      googleOffer(),
    ];
    vi.mocked(sdk.fetchProducts).mockResolvedValue(products);
    const store = createNativeStore("android", sdk);
    await expect(store.product("monthly", "base")).resolves.toEqual({ price: "€15" });
    await store.buy("monthly", "binding");
    expect(sdk.requestPurchase).toHaveBeenCalledWith({
      type: "subs",
      request: {
        google: {
          skus: ["monthly"],
          obfuscatedAccountId: "binding",
          subscriptionOffers: [{ sku: "monthly", offerToken: "offer" }],
        },
      },
    });
  });
  it.each([null, undefined, "", " "])(
    "refuses a missing or blank Google offer token (%s)",
    async (token) => {
      const sdk = fixture();
      const products = (await sdk.fetchProducts({ skus: ["monthly"], type: "subs" }))!;
      products[0].subscriptionOffers = [googleOffer({ offerTokenAndroid: token })];
      vi.mocked(sdk.fetchProducts).mockResolvedValue(products);
      const store = createNativeStore("android", sdk);
      await expect(store.product("monthly", "base")).rejects.toThrow("STORE_PRODUCT_UNAVAILABLE");
      await expect(store.buy("monthly", "binding")).rejects.toThrow("STORE_PRODUCT_UNAVAILABLE");
      expect(sdk.requestPurchase).not.toHaveBeenCalled();
    },
  );
  it.each([null, undefined])("refuses missing Google pricing phases (%s)", async (phases) => {
    const sdk = fixture();
    const products = (await sdk.fetchProducts({ skus: ["monthly"], type: "subs" }))!;
    products[0].subscriptionOffers = [googleOffer({ pricingPhasesAndroid: phases })];
    vi.mocked(sdk.fetchProducts).mockResolvedValue(products);
    const store = createNativeStore("android", sdk);
    await expect(store.product("monthly", "base")).rejects.toThrow("STORE_MONTHLY_PLAN_REQUIRED");
    expect(sdk.requestPurchase).not.toHaveBeenCalled();
  });
  it.each(["ios", "android"] as const)(
    "refuses a null %s SDK product response",
    async (platform) => {
      const sdk = fixture();
      vi.mocked(sdk.fetchProducts).mockResolvedValue(null);
      await expect(createNativeStore(platform, sdk).product("monthly", "base")).rejects.toThrow(
        "STORE_PRODUCT_UNAVAILABLE",
      );
      expect(sdk.requestPurchase).not.toHaveBeenCalled();
    },
  );
  it("restores from the store and does not acknowledge Google twice", async () => {
    const sdk = fixture();
    const store = createNativeStore("android", sdk);
    await store.restore();
    expect(sdk.restorePurchases).toHaveBeenCalledOnce();
    expect(sdk.getAvailablePurchases).toHaveBeenCalledOnce();
    await store.finish({
      id: "123",
      productId: "monthly",
      purchaseState: "purchased",
      isAcknowledgedAndroid: true,
    });
    expect(sdk.finishTransaction).not.toHaveBeenCalled();
  });
  it("loading both Google prices preserves each product's checkout offer", async () => {
    const sdk = fixture();
    vi.mocked(sdk.fetchProducts).mockImplementation(async ({ skus }) => [
      {
        id: skus[0],
        displayPrice: "$ignored",
        subscriptionOffers: [
          googleOffer({
            offerTokenAndroid: `offer-${skus[0]}`,
            pricingPhasesAndroid: {
              pricingPhaseList: [
                {
                  ...googleOffer().pricingPhasesAndroid!.pricingPhaseList[0],
                  formattedPrice: `price-${skus[0]}`,
                },
              ],
            },
          }),
        ],
      },
    ]);
    const store = createNativeStore("android", sdk);
    await Promise.all([store.product("monthly", "base"), store.product("monthly-ai", "base")]);
    for (const id of ["monthly", "monthly-ai"]) {
      await store.buy(id, "binding");
      expect(sdk.requestPurchase).toHaveBeenLastCalledWith({
        type: "subs",
        request: {
          google: {
            skus: [id],
            obfuscatedAccountId: "binding",
            subscriptionOffers: [{ sku: id, offerToken: `offer-${id}` }],
          },
        },
      });
    }
  });
  it.each(["ios", "android"] as const)("refuses a missing localized %s price", async (platform) => {
    const sdk = fixture();
    const products = (await sdk.fetchProducts({ skus: ["monthly"], type: "subs" }))!;
    products[0].displayPrice = " ";
    products[0].subscriptionOffers![0].pricingPhasesAndroid!.pricingPhaseList[0].formattedPrice =
      " ";
    vi.mocked(sdk.fetchProducts).mockResolvedValue(products);
    const store = createNativeStore(platform, sdk);
    await expect(store.product("monthly", "base")).rejects.toThrow("STORE_PRODUCT_UNAVAILABLE");
    expect(sdk.requestPurchase).not.toHaveBeenCalled();
  });
});

describe("openStoreSubscriptions", () => {
  it("opens the platform store's subscription management for this app", async () => {
    const sdk = fixture();
    sdk.deepLinkToSubscriptions = vi.fn(async () => {});
    await openStoreSubscriptions(sdk);
    // No SKU or package is supplied: Android resolves the running app's own package.
    expect(sdk.deepLinkToSubscriptions).toHaveBeenCalledWith(null);
  });
  it("reports STORE_UNAVAILABLE for an older binary or a store that refuses", async () => {
    await expect(openStoreSubscriptions(fixture())).rejects.toThrow("STORE_UNAVAILABLE");
    const sdk = fixture();
    sdk.deepLinkToSubscriptions = vi.fn(async () => {
      throw new Error("E_SERVICE_ERROR");
    });
    await expect(openStoreSubscriptions(sdk)).rejects.toThrow("STORE_UNAVAILABLE");
  });
});
