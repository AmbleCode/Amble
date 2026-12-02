import { afterEach, expect, test, vi } from "vitest";
import { createAccountHostBinding } from "./runtime.js";
import type {
  AccountHostBindingContext,
  AccountHostProofVerified,
} from "@getpaseo/protocol/account-access";

const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const key = Buffer.alloc(32, 7).toString("base64");
const proof = "ab".repeat(32);
const owned: Array<ReturnType<typeof createAccountHostBinding>> = [];
afterEach(() => {
  for (const binding of owned.splice(0)) binding.close();
  vi.useRealTimers();
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture(ownerChange?: { current?: (accountId: string | null) => void }) {
  let wall = Date.parse("2026-09-12T12:00:00Z"),
    monotonic = 0;
  let owner: string | null = "stale-persisted-owner";
  const store = {
    bindOwner: vi.fn((id: string | null) => {
      owner = id;
    }),
  };
  const result = (
    context: AccountHostBindingContext,
    userId = userA,
    duration = 600_000,
  ): AccountHostProofVerified => ({
    ...context,
    userId,
    sessionId,
    expiresAt: new Date(wall + duration).toISOString(),
  });
  const verify = vi.fn(
    async (context: AccountHostBindingContext, _proof: string, _signal: AbortSignal) =>
      result(context),
  );
  const binding = createAccountHostBinding({
    hostId: "actual-host",
    daemonPublicKeyB64: key,
    store,
    verifyProof: verify,
    now: () => wall,
    monotonicNow: () => monotonic,
    ...(ownerChange ? { ownerChange } : {}),
  });
  owned.push(binding);
  return {
    binding,
    store,
    verify,
    result,
    owner: () => owner,
    advance(ms: number) {
      wall += ms;
      monotonic += ms;
    },
    rollback(ms: number) {
      wall -= ms;
      monotonic += ms;
    },
  };
}
test("explicit logout after lease expiry still revokes the last account's pairings", async () => {
  const current = vi.fn();
  const f = fixture({ current });
  const { context } = f.binding.challenge({});
  await f.binding.bind({ context, proof });
  f.advance(600_001);
  expect(f.binding.status().phase).toBe("unbound");
  expect(current).toHaveBeenCalledTimes(1);
  f.binding.clear({ challenge: context.challenge });
  expect(current).toHaveBeenLastCalledWith(null);
  expect(current).toHaveBeenCalledTimes(2);
});
test("restart clears stale ownership and only a verified exact proof binds, once", async () => {
  const f = fixture();
  expect(f.owner()).toBeNull();
  const challenge = f.binding.challenge();
  expect(challenge.context.hostId).toBe("actual-host");
  expect(challenge.context.daemonPublicKeyB64).toBe(key);
  expect(await f.binding.bind({ context: challenge.context, proof })).toMatchObject({
    phase: "bound",
  });
  expect(f.owner()).toBe(userA);
  expect(f.verify.mock.calls[0]![2].aborted).toBe(true);
  await expect(f.binding.bind({ context: challenge.context, proof })).rejects.toThrow(
    "PROOF_INVALID",
  );
  expect(JSON.stringify(f.binding.status())).not.toContain(userA);
});

test("a previous service's 90 second proof still binds and expires at 90 seconds", async () => {
  const f = fixture();
  f.verify.mockImplementation(async (context) => f.result(context, userA, 90_000));
  const challenge = f.binding.challenge();
  const result = await f.binding.bind({ context: challenge.context, proof });
  expect(result.phase).toBe("bound");
  f.advance(89_999);
  expect(f.binding.status().phase).toBe("bound");
  f.advance(1);
  expect(f.binding.status().phase).toBe("unbound");
});

test("owner change hook fires only on a verified bind and an explicit clear", async () => {
  const current = vi.fn();
  const f = fixture({ current });
  expect(current).not.toHaveBeenCalled();
  const first = f.binding.challenge();
  await f.binding.bind({ context: first.context, proof });
  expect(current).toHaveBeenCalledTimes(1);
  expect(current).toHaveBeenCalledWith(userA);
  f.verify.mockImplementation(async (context) => f.result(context, userB));
  const second = f.binding.challenge();
  await f.binding.bind({ context: second.context, proof });
  expect(current).toHaveBeenLastCalledWith(userB);
  f.binding.clear({ challenge: second.context.challenge });
  expect(current).toHaveBeenLastCalledWith(null);
  expect(current).toHaveBeenCalledTimes(3);
});

test.each([1, 250, 600_000])(
  "saving ownership for %i ms never extends the binding deadline",
  async (delay) => {
    const f = fixture();
    const challenge = f.binding.challenge();
    f.store.bindOwner.mockImplementationOnce(() => f.advance(delay));
    const result = await f.binding.bind({ context: challenge.context, proof });
    if (delay >= 600_000) {
      expect(result.phase).toBe("unbound");
      expect(f.binding.currentBinding()).toBeNull();
    } else {
      expect(result).toMatchObject({ phase: "bound", expiresAt: challenge.expiresAt });
      f.advance(600_000 - delay);
      expect(f.binding.status().phase).toBe("unbound");
      expect(f.binding.currentBinding()).toBeNull();
    }
  },
);
test("private binding snapshot pins original proof/session and retires only the replaced active lease", async () => {
  const f = fixture();
  expect(f.binding.currentBinding()).toBeNull();
  const a = f.binding.challenge();
  await f.binding.bind({ context: a.context, proof });
  const snapshot = f.binding.currentBinding()!;
  expect(snapshot).toMatchObject({
    context: a.context,
    userId: userA,
    sessionId,
    bindingProofHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(snapshot.bindingProofHash).not.toBe(proof);
  expect(Object.isFrozen(snapshot.context)).toBe(true);
  const b = f.binding.challenge();
  expect(snapshot.signal.aborted).toBe(false);
  f.binding.clear({ challenge: b.context.challenge });
  expect(snapshot.signal.aborted).toBe(false);
  const c = f.binding.challenge();
  await f.binding.bind({ context: c.context, proof });
  expect(snapshot.signal.aborted).toBe(true);
  const replacement = f.binding.currentBinding()!;
  f.binding.clear({ challenge: a.context.challenge });
  expect(replacement.signal.aborted).toBe(false);
  f.advance(600_000);
  expect(f.binding.currentBinding()).toBeNull();
  expect(replacement.signal.aborted).toBe(true);
});
test.each(["hostId", "daemonPublicKeyB64", "challenge", "purpose"] as const)(
  "wrong %s never reaches proof verification",
  async (field) => {
    const f = fixture();
    const challenge = f.binding.challenge();
    await expect(
      f.binding.bind({ context: { ...challenge.context, [field]: "forged" }, proof }),
    ).rejects.toThrow("PROOF_INVALID");
    expect(f.verify).not.toHaveBeenCalled();
    expect(f.owner()).toBeNull();
  },
);
test("expired challenges and malformed/expired/mismatched service results cannot bind", async () => {
  const f = fixture();
  let challenge = f.binding.challenge();
  f.advance(600_000);
  await expect(f.binding.bind({ context: challenge.context, proof })).rejects.toThrow(
    "PROOF_INVALID",
  );
  for (const change of [
    { userId: "bad" },
    { hostId: "another" },
    { expiresAt: new Date(0).toISOString() },
    { role: "owner" },
  ]) {
    challenge = f.binding.challenge();
    f.verify.mockResolvedValueOnce({
      ...f.result(challenge.context),
      ...change,
    } as AccountHostProofVerified);
    await expect(f.binding.bind({ context: challenge.context, proof })).rejects.toThrow(
      "PROOF_INVALID",
    );
  }
  expect(f.owner()).toBeNull();
});
test("renewal retains A until verified replacement; old A clear never cancels pending B", async () => {
  const f = fixture();
  const a = f.binding.challenge();
  await f.binding.bind({ context: a.context, proof });
  const b = f.binding.challenge();
  const waiting = deferred<AccountHostProofVerified>();
  f.verify.mockImplementationOnce(() => waiting.promise);
  const pending = f.binding.bind({ context: b.context, proof });
  expect(f.owner()).toBe(userA);
  f.binding.clear({ challenge: a.context.challenge });
  expect(f.owner()).toBeNull();
  expect(f.verify.mock.calls[1]![2].aborted).toBe(false);
  waiting.resolve(f.result(b.context, userB));
  await pending;
  f.binding.clear({ challenge: a.context.challenge });
  expect(f.owner()).toBe(userB);
});
test("failed renewal retains current A only to its original deadline", async () => {
  const f = fixture();
  const a = f.binding.challenge();
  await f.binding.bind({ context: a.context, proof });
  f.advance(300_000);
  const renewal = f.binding.challenge();
  f.verify.mockRejectedValueOnce(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
  await expect(f.binding.bind({ context: renewal.context, proof })).rejects.toThrow("UNAVAILABLE");
  expect(f.owner()).toBe(userA);
  f.advance(300_000);
  expect(f.binding.status().phase).toBe("unbound");
  expect(f.owner()).toBeNull();
});
test.each(["clear", "disconnect", "new-challenge", "close"])(
  "%s retires in-flight proof and its ignored late result",
  async (action) => {
    const f = fixture();
    const a = f.binding.challenge();
    const waiting = deferred<AccountHostProofVerified>();
    f.verify.mockImplementationOnce(() => waiting.promise);
    const lifetime = new AbortController();
    const pending = f.binding.bind({ context: a.context, proof }, lifetime.signal);
    const rejected = expect(pending).rejects.toThrow("PROOF_INVALID");
    if (action === "clear") f.binding.clear({ challenge: a.context.challenge });
    if (action === "disconnect") lifetime.abort();
    if (action === "new-challenge") f.binding.challenge();
    if (action === "close") f.binding.close();
    await rejected;
    waiting.resolve(f.result(a.context));
    await Promise.resolve();
    expect(f.verify.mock.calls[0]![2].aborted).toBe(true);
    expect(f.owner()).toBeNull();
  },
);
test("closed lifetime never initiates a proof request", async () => {
  const f = fixture();
  const a = f.binding.challenge();
  const abort = new AbortController();
  abort.abort();
  await expect(f.binding.bind({ context: a.context, proof }, abort.signal)).rejects.toThrow(
    "PROOF_INVALID",
  );
  expect(f.verify).not.toHaveBeenCalled();
});
test("short server expiry and monotonic clock cap survive wall clock rollback", async () => {
  const f = fixture();
  const a = f.binding.challenge();
  f.verify.mockResolvedValueOnce(f.result(a.context, userA, 20_000));
  await f.binding.bind({ context: a.context, proof });
  f.rollback(20_000);
  expect(f.binding.status().phase).toBe("unbound");
  expect(f.owner()).toBeNull();
});
test("timer independently clears stored ownership without a status poll", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const a = f.binding.challenge();
  await f.binding.bind({ context: a.context, proof });
  f.advance(600_000);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(f.owner()).toBeNull();
});
test("missing configuration and failed optional storage stay fail-closed without startup crash", () => {
  const empty = createAccountHostBinding({
    hostId: "host",
    daemonPublicKeyB64: key,
    store: null,
    verifyProof: null,
  });
  owned.push(empty);
  expect(empty.status().phase).toBe("unconfigured");
  expect(() => empty.challenge()).toThrow("SETUP_REQUIRED");
  const broken = createAccountHostBinding({
    hostId: "host",
    daemonPublicKeyB64: key,
    store: {
      bindOwner() {
        throw new Error("private absolute path");
      },
    },
    verifyProof: null,
  });
  owned.push(broken);
  expect(broken.status().phase).toBe("unavailable");
  expect(() => broken.challenge()).toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
});

test.each(["bind", "clear"])(
  "a device removal that fails on %s is reported by name and keeps no owner",
  async (step) => {
    const current = vi.fn();
    const f = fixture({ current });
    const { context } = f.binding.challenge();
    if (step === "clear") await f.binding.bind({ context, proof });
    current.mockImplementation(() => {
      throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED");
    });
    if (step === "bind")
      await expect(f.binding.bind({ context, proof })).rejects.toThrow(
        "ACCOUNT_DEVICE_REMOVAL_INCOMPLETE",
      );
    else
      expect(() => f.binding.clear({ challenge: context.challenge })).toThrow(
        "ACCOUNT_DEVICE_REMOVAL_INCOMPLETE",
      );
    expect(f.owner()).toBeNull();
    expect(f.binding.currentBinding()).toBeNull();
  },
);

test("an explicit sign-out removes account devices even when nothing was ever bound", () => {
  const current = vi.fn();
  const f = fixture({ current });
  expect(f.binding.signOut({})).toEqual({ phase: "unbound", hostId: "actual-host" });
  expect(current).toHaveBeenCalledExactlyOnceWith(null);
  expect(f.owner()).toBeNull();
});

test("an explicit sign-out retires the active binding and any binding still being verified", async () => {
  const current = vi.fn();
  const f = fixture({ current });
  const first = f.binding.challenge();
  await f.binding.bind({ context: first.context, proof });
  const held = deferred<AccountHostProofVerified>();
  f.verify.mockImplementationOnce(() => held.promise);
  const second = f.binding.challenge();
  const late = f.binding.bind({ context: second.context, proof });
  const active = f.binding.currentBinding()!;
  f.binding.signOut({});
  expect(active.signal.aborted).toBe(true);
  expect(f.binding.currentBinding()).toBeNull();
  held.resolve(f.result(second.context, userB));
  await expect(late).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
  expect(current).toHaveBeenLastCalledWith(null);
  expect(f.owner()).toBeNull();
});

test("a sign-out request takes no input and does nothing when it carries some", () => {
  const current = vi.fn();
  const f = fixture({ current });
  expect(() => f.binding.signOut({ challenge: "ab".repeat(32) })).toThrow(
    "ACCOUNT_ACCESS_REQUEST_INVALID",
  );
  expect(current).not.toHaveBeenCalled();
});
