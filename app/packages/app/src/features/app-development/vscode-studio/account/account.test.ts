import { expect, test, vi } from "vitest";
import { createStudioAccountOAuthPort } from "./index";

function fixture() {
  const listeners = new Set<(message: unknown) => void>();
  const postMessage = vi.fn();
  const port = createStudioAccountOAuthPort({
    sessionId: "panel",
    postMessage,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  const emit = (message: unknown) => {
    for (const listener of listeners) listener(message);
  };
  const result = (requestId: number, extra: Record<string, unknown>) => ({
    channel: "amble.studio.account",
    version: 1,
    sessionId: "panel",
    kind: "result",
    requestId,
    ...extra,
  });
  return { port, postMessage, emit, result };
}

test("provider requests carry only the challenge and settle the current session", async () => {
  const f = fixture();
  const promise = f.port.startProvider({
    provider: "google",
    state: "fixture-state",
    challenge: "a".repeat(43),
  });
  const request = f.postMessage.mock.calls[0][0];
  expect(Object.keys(request).sort()).toEqual([
    "challenge",
    "channel",
    "kind",
    "provider",
    "requestId",
    "sessionId",
    "state",
    "version",
  ]);
  f.emit({ ...f.result(1, { code: "44444444-4444-4444-8444-444444444444" }), sessionId: "stale" });
  f.emit(f.result(2, { code: "44444444-4444-4444-8444-444444444444" }));
  f.emit(f.result(1, { code: "44444444-4444-4444-8444-444444444444" }));
  await expect(promise).resolves.toBe("44444444-4444-4444-8444-444444444444");
  f.port.dispose();
});

test("billing requires a native open acknowledgement and refuses a concurrent flow", async () => {
  const f = fixture();
  const pending = f.port.openBilling!("https://checkout.stripe.com/c/pay/fixture");
  await expect(
    f.port.startProvider({ provider: "google", state: "fixture-state", challenge: "a".repeat(43) }),
  ).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
  f.emit(f.result(1, { opened: true }));
  await expect(pending).resolves.toBeUndefined();
  const refused = f.port.openBilling!("https://billing.stripe.com/p/session/fixture");
  f.emit(f.result(2, { failed: true }));
  await expect(refused).rejects.toThrow("ACCOUNT_PROVIDER_UNAVAILABLE");
  f.port.dispose();
});

test("disposal rejects pending work and a late acknowledgement cannot restore it", async () => {
  const f = fixture();
  const pending = f.port.startProvider({
    provider: "github",
    state: "fixture-state",
    challenge: "a".repeat(43),
  });
  const rejected = expect(pending).rejects.toThrow("ACCOUNT_SIGN_IN_CANCELLED");
  f.port.dispose();
  f.emit(f.result(1, { code: "44444444-4444-4444-8444-444444444444" }));
  await rejected;
  expect(f.postMessage).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: "cancel", requestId: 1 }),
  );
  await expect(f.port.openBilling!("https://billing.stripe.com/p/session/fixture")).rejects.toThrow(
    "BILLING_BUSY",
  );
});
