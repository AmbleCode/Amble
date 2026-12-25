import { expect, test, vi } from "vitest";
import { createStudioAccountBridge } from "./index";
const sessionId = "panel";
const state = "state_fixture_123456789";
const code = "44444444-4444-4444-8444-444444444444";
function fixture() {
  const listeners = new Set<(uri: string) => void>();
  const postMessage = vi.fn(),
    openExternal = vi.fn(async (_url: string) => true),
    externalCallback = vi.fn(async (uri: string) => uri);
  let trusted = true;
  const bridge = createStudioAccountBridge({
    sessionId,
    publicAccountUrl: "https://abcdefghijklmnopqrst.supabase.co",
    callbackBase: "vscode://lyrestudio.amble-studio/account-callback",
    externalCallback,
    openExternal,
    isTrusted: () => trusted,
    postMessage,
    subscribeCallback: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  const start = {
    channel: "amble.studio.account",
    version: 1,
    sessionId,
    kind: "start",
    requestId: 1,
    provider: "github",
    state,
    challenge: "a".repeat(43),
  };
  const emit = (uri: string) => {
    for (const listener of listeners) listener(uri);
  };
  return {
    bridge,
    postMessage,
    openExternal,
    externalCallback,
    start,
    emit,
    setTrusted: (value: boolean) => {
      trusted = value;
    },
  };
}
test("opens fixed provider PKCE externally and settles only an exact single-use callback", async () => {
  const f = fixture();
  expect(f.bridge.receive(f.start)).toBe(true);
  await vi.waitFor(() => expect(f.openExternal).toHaveBeenCalledOnce());
  expect(new URL(f.openExternal.mock.calls[0][0]).hostname).toBe(
    "abcdefghijklmnopqrst.supabase.co",
  );
  f.emit(`vscode://other.extension/account-callback?state=${state}&code=${code}`);
  f.emit(`vscode://lyrestudio.amble-studio/account-callback?state=wrong&code=${code}`);
  f.emit(
    `vscode://lyrestudio.amble-studio/account-callback?state=${state}&code=${code}&code=${code}`,
  );
  expect(f.postMessage).not.toHaveBeenCalled();
  f.emit(`vscode://lyrestudio.amble-studio/account-callback?state=${state}&code=${code}`);
  expect(f.postMessage).toHaveBeenCalledOnce();
  expect(f.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "result", requestId: 1, code }),
  );
  f.emit(`vscode://lyrestudio.amble-studio/account-callback?state=${state}&code=${code}`);
  expect(f.postMessage).toHaveBeenCalledOnce();
  expect(f.bridge.receive(f.start)).toBe(false);
  f.bridge.dispose();
});
test("rejects extra fields and trust loss before opening or accepting a callback", async () => {
  const f = fixture();
  expect(f.bridge.receive({ ...f.start, url: "https://attacker.test" })).toBe(false);
  f.setTrusted(false);
  expect(f.bridge.receive(f.start)).toBe(true);
  await Promise.resolve();
  expect(f.openExternal).not.toHaveBeenCalled();
  expect(f.postMessage).toHaveBeenCalledWith(expect.objectContaining({ failed: true }));
  f.bridge.dispose();
});
test("cancellation and disposal suppress late native callbacks", async () => {
  const f = fixture();
  f.bridge.receive(f.start);
  f.bridge.receive({
    channel: "amble.studio.account",
    version: 1,
    sessionId,
    kind: "cancel",
    requestId: 1,
  });
  await Promise.resolve();
  expect(f.openExternal).not.toHaveBeenCalled();
  f.bridge.dispose();
  f.emit(`vscode://lyrestudio.amble-studio/account-callback?state=${state}&code=${code}`);
  expect(f.postMessage).toHaveBeenCalledOnce();
});
test("billing opens only HTTPS Stripe without navigating the Studio tab", async () => {
  const f = fixture();
  const billing = {
    channel: "amble.studio.account",
    version: 1,
    sessionId,
    kind: "billing",
    requestId: 1,
    url: "https://checkout.stripe.com/c/pay/fixture",
  };
  expect(f.bridge.receive({ ...billing, url: "https://attacker.test/pay" })).toBe(false);
  expect(
    f.bridge.receive({ ...billing, url: "https://checkout.stripe.com:443@attacker.test/pay" }),
  ).toBe(false);
  expect(f.bridge.receive(billing)).toBe(true);
  await vi.waitFor(() =>
    expect(f.postMessage).toHaveBeenCalledWith(expect.objectContaining({ opened: true })),
  );
  expect(f.openExternal).toHaveBeenCalledWith(billing.url);
  expect(f.externalCallback).not.toHaveBeenCalled();
  f.bridge.dispose();
});
