import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SubscriptionController,
  type Purchase,
  type PurchaseStore,
  type PurchaseBackend,
} from "./controller";

afterEach(() => vi.useRealTimers());

function fixture(
  isActive = () => true,
  productIds?: string[],
  verifiedStatus?: () => void,
  statusReceived?: (reply: { status: string; scope: "account" }) => void,
) {
  const purchase: Purchase = {
    id: "123",
    productId: "pro",
    purchaseState: "purchased",
    purchaseToken: "token",
  };
  const order: string[] = [];
  const native: PurchaseStore = {
    start: vi.fn(async () => {}),
    product: vi.fn(async () => ({ price: "$15.00" })),
    buy: vi.fn(async () => {}),
    restore: vi.fn(async () => [purchase]),
    finish: vi.fn(async () => {
      order.push("finish");
    }),
    dispose: vi.fn(),
  };
  const backend: PurchaseBackend = {
    prepare: vi.fn(async () => ({ bindingId: "binding", productId: "pro" })),
    verify: vi.fn(async () => {
      order.push("verified");
      return { verified: true, status: "active", scope: "account" as const };
    }),
    status: vi.fn(async () => ({ verified: true, status: "active", scope: "account" as const })),
  };
  const changed = vi.fn();
  const controller = new SubscriptionController({
    native,
    backend,
    isActive,
    changed,
    store: "google",
    productId: "pro",
    productIds,
    verifiedStatus,
    statusReceived,
  });
  return { controller, native, backend, changed, purchase, order };
}
describe("native subscription lifecycle", () => {
  it.each(["ACCOUNT_AUTH_REQUIRED", "STORE_STATUS_FAILED"])(
    "recovers a transient %s read without purchase failure",
    async (code) => {
      vi.useFakeTimers();
      const f = fixture();
      vi.mocked(f.backend.status).mockRejectedValueOnce(new Error(code));
      const reading = f.controller.refresh();
      await vi.advanceTimersByTimeAsync(1000);
      await reading;
      expect(f.backend.status).toHaveBeenCalledTimes(2);
      expect(f.changed).toHaveBeenLastCalledWith("active");
      expect(f.changed).not.toHaveBeenCalledWith("failed");
      expect(f.controller.failureCode).toBeNull();
    },
  );
  it("does not retry Apple authorization failures and retains the diagnostic code", async () => {
    const f = fixture();
    vi.mocked(f.backend.status).mockRejectedValue(
      new Error("STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED"),
    );
    await f.controller.refresh();
    expect(f.backend.status).toHaveBeenCalledTimes(1);
    expect(f.changed).toHaveBeenLastCalledWith("status-unavailable");
    expect(f.controller.failureCode).toBe("STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED");
  });
  it("a newer refresh fences a stale reply and its entitlement callback", async () => {
    const received = vi.fn();
    const f = fixture(() => true, undefined, undefined, received);
    let resolve!: (reply: { status: string; scope: "account" }) => void;
    vi.mocked(f.backend.status).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const stale = f.controller.refresh();
    await f.controller.refresh();
    resolve({ status: "free", scope: "account" });
    await stale;
    expect(f.changed).toHaveBeenLastCalledWith("active");
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith(expect.objectContaining({ status: "active" }));
  });
  it("disposal cancels a scheduled retry without another backend read", async () => {
    vi.useFakeTimers();
    const f = fixture();
    vi.mocked(f.backend.status).mockRejectedValue(new TypeError("Network request failed"));
    const read = f.controller.refresh();
    await vi.advanceTimersByTimeAsync(0);
    f.controller.dispose();
    await read;
    await vi.advanceTimersByTimeAsync(4000);
    expect(f.backend.status).toHaveBeenCalledTimes(1);
    expect(f.changed).not.toHaveBeenCalledWith("status-unavailable");
  });
  it("only authoritative account status and durably finished transactions notify the account view", async () => {
    const notified = vi.fn();
    const f = fixture(() => true, undefined, notified);
    vi.mocked(f.backend.status).mockResolvedValue({ scope: "account", status: "free" });
    await f.controller.refresh();
    expect(notified).toHaveBeenCalledTimes(1);
    vi.mocked(f.backend.status).mockResolvedValue({ scope: "account", status: "active" });
    await f.controller.refresh();
    expect(notified).toHaveBeenCalledTimes(1);
    f.native.finish = vi.fn(async () => {
      expect(notified).toHaveBeenCalledTimes(1);
    });
    await f.controller.receive(f.purchase);
    expect(f.native.finish).toHaveBeenCalledOnce();
    expect(notified).toHaveBeenCalledTimes(2);
  });
  it("a verified status retired by an account change cannot refresh another account view", async () => {
    let active = true;
    const notified = vi.fn();
    const f = fixture(() => active, undefined, notified);
    let resolve!: (status: { scope: "account"; status: string; verified: boolean }) => void;
    vi.mocked(f.backend.status).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const refresh = f.controller.refresh();
    active = false;
    resolve({ scope: "account", status: "active", verified: true });
    await refresh;
    expect(notified).not.toHaveBeenCalled();
  });
  it("a refused store connection reports both prices unavailable without fetching products", async () => {
    const f = fixture();
    const productLoaded = vi.fn();
    vi.mocked(f.native.start).mockRejectedValue(new Error("STORE_UNAVAILABLE"));
    const controller = new SubscriptionController({
      native: f.native,
      backend: f.backend,
      isActive: () => true,
      changed: f.changed,
      store: "apple",
      productId: "pro",
      catalogProducts: [{ id: "pro" }, { id: "ai" }],
      productLoaded,
    });
    await expect(controller.start()).rejects.toThrow("STORE_UNAVAILABLE");
    expect(productLoaded.mock.calls).toEqual([
      ["pro", null],
      ["ai", null],
    ]);
    expect(f.native.product).not.toHaveBeenCalled();
    expect(f.backend.prepare).not.toHaveBeenCalled();
    controller.dispose();
  });
  it("loads both plan prices without preparing purchase or waiting for another plan", async () => {
    const f = fixture();
    const productLoaded = vi.fn();
    let resolveAi!: (product: { price: string }) => void;
    vi.mocked(f.native.product).mockImplementation(async (id) =>
      id === "ai"
        ? new Promise<{ price: string }>((resolve) => {
            resolveAi = resolve;
          })
        : { price: "14,99 €" },
    );
    const controller = new SubscriptionController({
      native: f.native,
      backend: f.backend,
      isActive: () => true,
      changed: f.changed,
      store: "apple",
      productId: "pro",
      catalogProducts: [{ id: "pro" }, { id: "ai" }],
      productLoaded,
    });
    expect(await controller.start()).toEqual({ price: "14,99 €" });
    expect(f.native.product).toHaveBeenCalledWith("ai", undefined);
    expect(productLoaded).toHaveBeenCalledWith("pro", "14,99 €");
    expect(f.backend.prepare).not.toHaveBeenCalled();
    expect(f.native.buy).not.toHaveBeenCalled();
    controller.dispose();
    resolveAi({ price: "99,99 €" });
    await Promise.resolve();
    await Promise.resolve();
    expect(productLoaded).not.toHaveBeenCalledWith("ai", "99,99 €");
  });
  it("another plan's lookup failure does not disable a valid selected product", async () => {
    const f = fixture();
    const productLoaded = vi.fn();
    vi.mocked(f.native.product).mockImplementation(async (id) => {
      if (id === "ai") throw new Error("STORE_PRODUCT_UNAVAILABLE");
      return { price: "$15.00" };
    });
    const controller = new SubscriptionController({
      native: f.native,
      backend: f.backend,
      isActive: () => true,
      changed: f.changed,
      store: "apple",
      productId: "pro",
      catalogProducts: [{ id: "pro" }, { id: "ai" }],
      productLoaded,
    });
    expect(await controller.start()).toEqual({ price: "$15.00" });
    expect(productLoaded).toHaveBeenCalledWith("ai", null);
    expect(controller.failureCode).toBeNull();
    expect(f.backend.prepare).not.toHaveBeenCalled();
    controller.dispose();
  });
  it.each(["active", "ending"])(
    "rejects %s status without a confirmed durable account write",
    async (status) => {
      for (const verified of [false, undefined]) {
        const f = fixture();
        vi.mocked(f.backend.status).mockResolvedValue({ verified, status, scope: "account" });
        await f.controller.refresh();
        expect(f.changed).toHaveBeenLastCalledWith("status-unavailable");
        expect(f.controller.failureCode).toBe("STORE_UNVERIFIED");
        expect(f.native.finish).not.toHaveBeenCalled();
        expect(f.native.buy).not.toHaveBeenCalled();
      }
    },
  );
  it("rejects unknown account status instead of offering another purchase", async () => {
    const f = fixture();
    vi.mocked(f.backend.status).mockResolvedValue({ status: "unknown", scope: "account" });
    await f.controller.refresh();
    expect(f.changed).toHaveBeenLastCalledWith("status-unavailable");
    expect(f.controller.failureCode).toBe("STORE_RESPONSE_INVALID");
  });
  it("keeps a verified expired term inactive", async () => {
    const f = fixture();
    vi.mocked(f.backend.status).mockResolvedValue({
      verified: true,
      status: "expired",
      scope: "account",
    });
    await f.controller.refresh();
    expect(f.changed).toHaveBeenLastCalledWith("expired");
    expect(f.native.finish).not.toHaveBeenCalled();
  });
  it("preserves a bounded receipt refusal and clears it after authoritative recovery", async () => {
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce({ code: "STORE_PURCHASE_MISMATCH" });
    await f.controller.receive(f.purchase);
    expect(f.controller.failureCode).toBe("STORE_PURCHASE_MISMATCH");
    // A terminal mismatch is finished so it cannot block the next purchase sheet.
    expect(f.native.finish).toHaveBeenCalledOnce();
    vi.mocked(f.backend.status).mockResolvedValue({ status: "free", scope: "account" });
    await f.controller.refresh();
    expect(f.changed).toHaveBeenLastCalledWith("ready");
    expect(f.controller.failureCode).toBeNull();
  });
  it("finishes a receipt Apple cannot match in this store environment", async () => {
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce({
      code: "STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED",
    });
    await f.controller.receive(f.purchase);
    expect(f.controller.failureCode).toBe("STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED");
    expect(f.native.finish).toHaveBeenCalledOnce();
  });
  it("retries the server verification lease instead of failing the section", async () => {
    vi.useFakeTimers();
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce(new Error("STORE_BUSY"));
    await f.controller.receive(f.purchase);
    expect(f.native.finish).not.toHaveBeenCalled();
    expect(f.changed).not.toHaveBeenCalledWith("failed");
    await vi.advanceTimersByTimeAsync(3000);
    expect(f.backend.verify).toHaveBeenCalledTimes(2);
    expect(f.changed).toHaveBeenLastCalledWith("active");
  });
  it("clears a replayed receipt without disabling a later purchase", async () => {
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce({
      code: "STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED",
    });
    await f.controller.receive(f.purchase);
    expect(f.native.finish).toHaveBeenCalledOnce();
    expect(f.changed).not.toHaveBeenCalledWith("failed");
    expect(f.changed).toHaveBeenLastCalledWith("ready");
    expect(f.controller.failureCode).toBe("STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED");
  });
  it("reports a restored receipt that belongs to another account", async () => {
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce({ code: "STORE_PURCHASE_MISMATCH" });
    await f.controller.restore();
    // Restore is the person's request, unlike a receipt replayed at launch.
    expect(f.changed).toHaveBeenLastCalledWith("failed");
    expect(f.controller.failureCode).toBe("STORE_PURCHASE_MISMATCH");
    expect(f.native.finish).toHaveBeenCalledOnce();
  });
  it("does not retain raw provider errors as a diagnostic code", async () => {
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce({ code: "receipt contents or credentials" });
    await f.controller.receive(f.purchase);
    expect(f.controller.failureCode).toBe("STORE_UNVERIFIED");
    expect(f.native.finish).not.toHaveBeenCalled();
  });
  it("restores the known AI product while Pro is selected through server verification", async () => {
    const f = fixture(() => true, ["pro", "ai"]);
    vi.mocked(f.native.restore).mockResolvedValue([{ ...f.purchase, productId: "ai" }]);
    await f.controller.restore();
    expect(f.backend.verify).toHaveBeenCalledWith("token");
    expect(f.order).toEqual(["verified", "finish"]);
    expect(f.changed).toHaveBeenLastCalledWith("active");
    expect(f.native.buy).not.toHaveBeenCalled();
  });
  it("ignores an unknown restored product and reads authoritative account status", async () => {
    const f = fixture(() => true, ["pro", "ai"]);
    vi.mocked(f.native.restore).mockResolvedValue([{ ...f.purchase, productId: "unrelated" }]);
    vi.mocked(f.backend.status).mockResolvedValue({ status: "free", scope: "account" });
    await f.controller.restore();
    expect(f.backend.verify).not.toHaveBeenCalled();
    expect(f.native.finish).not.toHaveBeenCalled();
    expect(f.backend.status).toHaveBeenCalledOnce();
    expect(f.changed).toHaveBeenLastCalledWith("ready");
  });
  it("preserves explicit store cancellation during Restore and permits retry", async () => {
    const f = fixture();
    vi.mocked(f.native.restore).mockRejectedValueOnce({ code: "E_USER_CANCELLED" });
    await f.controller.restore();
    expect(f.changed).toHaveBeenLastCalledWith("cancelled");
    expect(f.native.finish).not.toHaveBeenCalled();
    await f.controller.restore();
    expect(f.controller.failureCode).toBeNull();
    expect(f.changed).toHaveBeenLastCalledWith("active");
  });
  it("coalesces repeated Buy and Restore while purchase preparation is pending", async () => {
    const f = fixture();
    let prepared!: (value: { bindingId: string; productId: string }) => void;
    vi.mocked(f.backend.prepare).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          prepared = resolve;
        }),
    );
    const first = f.controller.buy();
    await f.controller.buy();
    await f.controller.restore();
    expect(f.backend.prepare).toHaveBeenCalledTimes(1);
    expect(f.native.restore).not.toHaveBeenCalled();
    prepared({ bindingId: "binding", productId: "pro" });
    await first;
    expect(f.native.buy).toHaveBeenCalledTimes(1);
    expect(f.backend.verify).not.toHaveBeenCalled();
  });
  it("deduplicates concurrent transaction delivery while verification is unresolved", async () => {
    const f = fixture();
    let verified!: (value: { verified: boolean; status: string; scope: "account" }) => void;
    vi.mocked(f.backend.verify).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          verified = resolve;
        }),
    );
    const first = f.controller.receive(f.purchase);
    await f.controller.receive({ ...f.purchase });
    expect(f.backend.verify).toHaveBeenCalledTimes(1);
    expect(f.native.finish).not.toHaveBeenCalled();
    verified({ verified: true, status: "active", scope: "account" });
    await first;
    await f.controller.receive(f.purchase);
    expect(f.backend.verify).toHaveBeenCalledTimes(1);
    expect(f.native.finish).toHaveBeenCalledTimes(1);
  });
  it("keeps a pending purchase through free status and verifies only after store approval", async () => {
    const f = fixture();
    await f.controller.receive({ ...f.purchase, purchaseState: "pending" });
    vi.mocked(f.backend.status).mockResolvedValue({ status: "free", scope: "account" });
    await f.controller.refresh();
    expect(f.changed).toHaveBeenLastCalledWith("pending");
    expect(f.backend.verify).not.toHaveBeenCalled();
    expect(f.native.finish).not.toHaveBeenCalled();
    await f.controller.receive(f.purchase);
    expect(f.backend.verify).toHaveBeenCalledWith("token");
    expect(f.changed).toHaveBeenLastCalledWith("active");
    expect(f.native.finish).toHaveBeenCalledTimes(1);
  });
  it.each(["user-cancelled", "E_USER_CANCELLED"])(
    "store callback cancellation %s clears the busy state and permits an explicit retry",
    async (code) => {
      const f = fixture();
      await f.controller.start();
      await f.controller.buy();
      const onError = vi.mocked(f.native.start).mock.calls[0]![1];
      onError(code);
      expect(f.changed).toHaveBeenLastCalledWith("cancelled");
      expect(f.native.finish).not.toHaveBeenCalled();
      await f.controller.buy();
      expect(f.native.buy).toHaveBeenCalledTimes(2);
      expect(f.controller.failureCode).toBeNull();
    },
  );
  it("retains a transaction when finishing fails and retries through server verification", async () => {
    const f = fixture();
    vi.mocked(f.native.finish).mockRejectedValueOnce(new Error("store unavailable"));
    await f.controller.receive(f.purchase);
    expect(f.changed).toHaveBeenLastCalledWith("failed");
    await f.controller.receive(f.purchase);
    expect(f.backend.verify).toHaveBeenCalledTimes(2);
    expect(f.native.finish).toHaveBeenCalledTimes(2);
    expect(f.changed).toHaveBeenLastCalledWith("active");
  });
  it("empty restore reads authoritative account status without a local grant", async () => {
    const f = fixture();
    vi.mocked(f.native.restore).mockResolvedValue([]);
    vi.mocked(f.backend.status).mockResolvedValue({ status: "free", scope: "account" });
    await f.controller.restore();
    expect(f.backend.status).toHaveBeenCalledTimes(1);
    expect(f.backend.verify).not.toHaveBeenCalled();
    expect(f.native.finish).not.toHaveBeenCalled();
    expect(f.changed).toHaveBeenLastCalledWith("ready");
  });
  it("a restore refused by the store can be retried without acknowledging a purchase", async () => {
    const f = fixture();
    vi.mocked(f.native.restore).mockRejectedValueOnce(new Error("store refused"));
    await f.controller.restore();
    expect(f.changed).toHaveBeenLastCalledWith("failed");
    expect(f.backend.verify).not.toHaveBeenCalled();
    expect(f.native.finish).not.toHaveBeenCalled();
    await f.controller.restore();
    expect(f.changed).toHaveBeenLastCalledWith("active");
  });
  it("a late free status cannot overwrite a newer pending payment", async () => {
    const f = fixture();
    let status!: (value: { status: string; scope: "account" }) => void;
    vi.mocked(f.backend.status).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          status = resolve;
        }),
    );
    const refreshing = f.controller.refresh();
    await f.controller.receive({ ...f.purchase, purchaseState: "pending" });
    status({ status: "free", scope: "account" });
    await refreshing;
    expect(f.changed).toHaveBeenLastCalledWith("pending");
  });
  it("a late rejected status cannot replace a newer pending payment with failure", async () => {
    const f = fixture();
    let rejectStatus!: (failure: Error) => void;
    vi.mocked(f.backend.status).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectStatus = reject;
        }),
    );
    const refreshing = f.controller.refresh();
    await f.controller.receive({ ...f.purchase, purchaseState: "pending" });
    rejectStatus(new Error("old status request failed"));
    await refreshing;
    expect(f.changed).toHaveBeenLastCalledWith("pending");
    expect(f.controller.failureCode).toBeNull();
  });
  it("reports current status failure but ignores a failure after account retirement", async () => {
    vi.useFakeTimers();
    const current = fixture();
    vi.mocked(current.backend.status).mockRejectedValue(new Error("current network failure"));
    const reading = current.controller.refresh();
    await vi.advanceTimersByTimeAsync(4000);
    await reading;
    expect(current.changed).toHaveBeenLastCalledWith("status-unavailable");
    expect(current.controller.failureCode).toBe("STORE_STATUS_FAILED");
    let active = true;
    const retired = fixture(() => active);
    let rejectStatus!: (failure: Error) => void;
    vi.mocked(retired.backend.status).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectStatus = reject;
        }),
    );
    const pending = retired.controller.refresh();
    active = false;
    rejectStatus(new Error("retired network failure"));
    await pending;
    expect(retired.changed).toHaveBeenCalledExactlyOnceWith("checking");
    expect(retired.controller.failureCode).toBeNull();
  });
  it("missing Google proof and unverified server states never finish the transaction", async () => {
    const missing = fixture();
    await missing.controller.receive({ ...missing.purchase, purchaseToken: null });
    expect(missing.backend.verify).not.toHaveBeenCalled();
    expect(missing.native.finish).not.toHaveBeenCalled();
    for (const status of ["pending", "free", "unknown"]) {
      const f = fixture();
      vi.mocked(f.backend.verify).mockResolvedValue({ verified: true, status, scope: "account" });
      await f.controller.receive(f.purchase);
      expect(f.native.finish).not.toHaveBeenCalled();
      expect(f.changed).toHaveBeenLastCalledWith("failed");
    }
  });
  it("does not launch a sheet when account authority retires during purchase preparation", async () => {
    let active = true;
    const f = fixture(() => active);
    let complete!: (value: { bindingId: string; productId: string }) => void;
    vi.mocked(f.backend.prepare).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const pending = f.controller.buy();
    active = false;
    complete({ bindingId: "binding", productId: "pro" });
    await pending;
    expect(f.native.buy).not.toHaveBeenCalled();
    expect(f.native.finish).not.toHaveBeenCalled();
  });
  it("does not mark the purchase successful when the native request resolves", async () => {
    const f = fixture();
    await f.controller.buy();
    expect(f.changed).toHaveBeenLastCalledWith("processing");
    expect(f.native.finish).not.toHaveBeenCalled();
  });
  it("persists verification before finish and deduplicates redelivery", async () => {
    const f = fixture();
    await f.controller.receive(f.purchase);
    await f.controller.receive(f.purchase);
    expect(f.order).toEqual(["verified", "finish"]);
    expect(f.changed).toHaveBeenLastCalledWith("active");
  });
  it("never acknowledges unverified or wrongly scoped purchases", async () => {
    for (const result of [
      { verified: false, status: "active", scope: "account" as const },
      { verified: "true", status: "active", scope: "account" as const },
      { verified: 1, status: "active", scope: "account" as const },
      { verified: true, status: "active", scope: "host" as const },
    ]) {
      const f = fixture();
      vi.mocked(f.backend.verify).mockResolvedValue(result as never);
      await f.controller.receive(f.purchase);
      expect(f.native.finish).not.toHaveBeenCalled();
      expect(f.changed).toHaveBeenLastCalledWith("failed");
    }
  });
  it("keeps pending payments pending without finishing", async () => {
    const f = fixture();
    await f.controller.receive({ ...f.purchase, purchaseState: "pending" });
    expect(f.backend.verify).not.toHaveBeenCalled();
    expect(f.changed).toHaveBeenLastCalledWith("pending");
  });
  it("restores only through verification and retries after a network failure", async () => {
    const f = fixture();
    vi.mocked(f.backend.verify).mockRejectedValueOnce(new Error("offline"));
    await f.controller.restore();
    expect(f.native.finish).not.toHaveBeenCalled();
    await f.controller.restore();
    expect(f.native.finish).toHaveBeenCalledTimes(1);
  });
  it("does not buy when binding fails or its product changes", async () => {
    const f = fixture();
    vi.mocked(f.backend.prepare).mockResolvedValue({ bindingId: "binding", productId: "other" });
    await f.controller.buy();
    expect(f.native.buy).not.toHaveBeenCalled();
  });
  it("ignores another product and stops stale account completion after disposal", async () => {
    const f = fixture();
    await f.controller.receive({ ...f.purchase, productId: "other" });
    expect(f.backend.verify).not.toHaveBeenCalled();
    let resolve!: (value: { verified: boolean; status: string; scope: "account" }) => void;
    vi.mocked(f.backend.verify).mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = f.controller.receive(f.purchase);
    f.controller.dispose();
    resolve({ verified: true, status: "active", scope: "account" });
    await pending;
    expect(f.native.finish).not.toHaveBeenCalled();
  });
  it("surfaces native cancellation without successful payment", async () => {
    const f = fixture();
    vi.mocked(f.native.buy).mockRejectedValue({ code: "user-cancelled" });
    await f.controller.buy();
    expect(f.changed).toHaveBeenLastCalledWith("cancelled");
  });
  it("bounds a purchase request the store never presents", async () => {
    vi.useFakeTimers();
    const f = fixture();
    vi.mocked(f.native.buy).mockImplementation(() => new Promise<void>(() => {}));
    const buying = f.controller.buy();
    await vi.advanceTimersByTimeAsync(45000);
    await buying;
    expect(f.changed).toHaveBeenLastCalledWith("failed");
    expect(f.controller.failureCode).toBe("STORE_REQUEST_TIMEOUT");
    // The section is usable again and the request can be retried.
    const retry = f.controller.buy();
    await vi.advanceTimersByTimeAsync(45000);
    await retry;
    expect(f.native.buy).toHaveBeenCalledTimes(2);
  });
});
