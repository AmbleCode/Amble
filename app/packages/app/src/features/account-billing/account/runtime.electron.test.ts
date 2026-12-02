import { beforeEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  request: vi.fn(),
  password: vi.fn(),
  deletion: vi.fn(),
  clear: vi.fn(),
  rearm: vi.fn(),
}));

vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({
    account: {
      request: fixture.request,
      signInWithPassword: fixture.password,
      deletion: fixture.deletion,
    },
  }),
}));
vi.mock("@/features/host-presence/host-wake/runtime/index", () => ({
  clearHostWakeGrants: fixture.clear,
  rearmHostWakeSync: fixture.rearm,
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

test("first observational account discovery is distinct from retirement, including startup's empty status", async () => {
  const runtime = await import("./runtime.electron");
  const events = await import("./session-events");
  const observed = vi.fn();
  const stop = events.subscribeAccountSession(observed);
  try {
    const bridge = runtime.getAccountBridge()!;
    fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
    await bridge.request({ action: "status" });
    expect(observed).not.toHaveBeenCalled();
    fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
    await bridge.request({ action: "status" });
    expect(observed).toHaveBeenCalledExactlyOnceWith("initial-discovery");
    fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-b" });
    await bridge.request({ action: "status" });
    expect(observed.mock.calls).toEqual([["initial-discovery"], ["retirement"]]);
  } finally {
    stop();
  }
});

test("cold-start explicit signout retires synchronously and a later sign-in is never initial discovery", async () => {
  const runtime = await import("./runtime.electron");
  const events = await import("./session-events");
  const observed = vi.fn();
  const stop = events.subscribeAccountSession(observed);
  try {
    const bridge = runtime.getAccountBridge()!;
    fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
    const pending = bridge.request({ action: "signOut" });
    expect(observed).toHaveBeenCalledExactlyOnceWith("retirement");
    await pending;
    fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
    await bridge.request({ action: "status" });
    expect(observed.mock.calls).toEqual([["retirement"], ["retirement"]]);
  } finally {
    stop();
  }
});

test("an explicit password sign-in on startup is an auth mutation rather than initial discovery", async () => {
  const runtime = await import("./runtime.electron");
  const events = await import("./session-events");
  const observed = vi.fn();
  const stop = events.subscribeAccountSession(observed);
  fixture.password.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  try {
    await runtime.getAccountBridge()!.signInWithPassword!({
      email: "fixture@example.test",
      password: "fixture",
    });
    expect(observed).toHaveBeenCalledExactlyOnceWith("retirement");
  } finally {
    stop();
  }
});

test("signout awaits pairing cleanup and still clears Main when cleanup fails", async () => {
  const lifecycle = await import("./pairing-lifecycle");
  const cleanup = vi.fn(async () => {
    throw new Error("private failure");
  });
  lifecycle.registerAccountPairingCleanup(cleanup);
  fixture.request.mockResolvedValue({ phase: "signed-out" });
  const runtime = await import("./runtime.electron");
  await expect(runtime.getAccountBridge()!.request({ action: "signOut" })).rejects.toThrow(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(cleanup).toHaveBeenCalledOnce();
  expect(fixture.request).toHaveBeenCalledWith({ action: "signOut" });
});

test.each(["signed-out", "connected"])(
  "completed deletion observes Main's %s state before revoking wake",
  async (phase) => {
    const runtime = await import("./runtime.electron");
    fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
    const bridge = runtime.getAccountBridge()!;
    await bridge.request({ action: "status" } as never);
    fixture.deletion.mockResolvedValueOnce({ phase: "completed" });
    fixture.request.mockResolvedValueOnce({
      phase,
      userId: phase === "connected" ? "user-a" : null,
    });
    await bridge.deletion!({ action: "status" });
    expect(fixture.clear).toHaveBeenCalledTimes(phase === "connected" ? 0 : 1);
  },
);

test("a requested deletion retains wake until Main confirms completion", async () => {
  const runtime = await import("./runtime.electron");
  fixture.deletion.mockResolvedValueOnce({ phase: "processing" });
  await runtime.getAccountBridge()!.deletion!({ action: "status" });
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.clear).not.toHaveBeenCalled();
});

test("cold-start account removal and account switching revoke durable wake setup", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await runtime.getAccountBridge()!.request({ action: "signOut" } as never);
  expect(fixture.clear).toHaveBeenCalledOnce();
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-b" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(fixture.clear).toHaveBeenCalledTimes(2);
  expect(runtime.isAccountSessionCurrent("user-a", runtime.getAccountSessionGeneration())).toBe(
    false,
  );
});

test("People retirement follows explicit deletion of the current account, not a historical receipt", async () => {
  const runtime = await import("./runtime.electron");
  const events = await import("./session-events");
  fixture.request.mockResolvedValue({ phase: "connected", userId: "user-a" });
  const bridge = runtime.getAccountBridge()!;
  await bridge.request({ action: "status" });
  const generation = runtime.getAccountSessionGeneration();
  const retired = vi.fn();
  const unsubscribe = events.subscribeAccountSession(retired);
  fixture.deletion.mockResolvedValue({ phase: "completed" });
  await bridge.deletion!({ action: "status" });
  expect(retired).not.toHaveBeenCalled();
  expect(runtime.isAccountSessionCurrent("user-a", generation)).toBe(true);
  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await bridge.deletion!({ action: "request", confirm: true, policyVersion: "fixture-policy" });
  expect(retired).toHaveBeenCalledTimes(1);
  expect(runtime.isAccountSessionCurrent("user-a", generation)).toBe(false);
  unsubscribe();
});

test("People retirement notification is synchronous before sign-out completes", async () => {
  const runtime = await import("./runtime.electron");
  const events = await import("./session-events");
  const bridge = runtime.getAccountBridge()!;
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await bridge.request({ action: "status" });
  let finish!: (value: unknown) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const retired = vi.fn();
  const unsubscribe = events.subscribeAccountSession(retired);
  const signOut = bridge.request({ action: "signOut" });
  expect(retired).toHaveBeenCalledTimes(1);
  finish({ phase: "signed-out" });
  await signOut;
  expect(retired).toHaveBeenCalledTimes(1);
  unsubscribe();
});

test("electron account runtime caches the session and drives the wake lifecycle", async () => {
  const runtime = await import("./runtime.electron");
  const status = { action: "status" } as never;

  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await runtime.getAccountBridge()!.request(status);
  expect(runtime.getAccountSessionGeneration()).toBe(0);
  expect(runtime.isAccountSessionCurrent("user-a", 0)).toBe(false);
  expect(fixture.clear).toHaveBeenCalledOnce();

  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request(status);
  expect(runtime.getAccountSessionGeneration()).toBe(1);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(true);
  expect(runtime.isAccountSessionCurrent("user-b", 1)).toBe(false);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);

  // A repeated connected status is the same session: no rearm, no new generation.
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request(status);
  expect(runtime.getAccountSessionGeneration()).toBe(1);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);

  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await runtime.getAccountBridge()!.request({ action: "signOut" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);
  expect(fixture.clear).toHaveBeenCalledTimes(2);

  // Signing in again resumes wake without a reconnect.
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-b" });
  await runtime.getAccountBridge()!.request(status);
  expect(runtime.getAccountSessionGeneration()).toBe(3);
  expect(runtime.isAccountSessionCurrent("user-b", 3)).toBe(true);
  expect(fixture.rearm).toHaveBeenCalledTimes(2);
});

test("a transient unavailable phase does not drop the cached session", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);

  fixture.request.mockResolvedValueOnce({ phase: "unavailable", userId: null });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(true);
  expect(fixture.clear).not.toHaveBeenCalled();
});

test("sign-out fences an in-flight status so it cannot resurrect the session", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(true);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);

  // A status that began before sign-out stays pending.
  const pendingStatus: { resolve?: (value: unknown) => void } = {};
  fixture.request.mockImplementationOnce(
    () => new Promise((resolve) => (pendingStatus.resolve = resolve)),
  );
  const inFlight = runtime.getAccountBridge()!.request({ action: "status" } as never);

  // Begin sign-out: the cache is denied synchronously, before either response.
  const pendingSignOut: { resolve?: (value: unknown) => void } = {};
  fixture.request.mockImplementationOnce(
    () => new Promise((resolve) => (pendingSignOut.resolve = resolve)),
  );
  const signOut = runtime.getAccountBridge()!.request({ action: "signOut" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);
  expect(fixture.clear).toHaveBeenCalledTimes(1);

  pendingSignOut.resolve?.({ phase: "signed-out", userId: null });
  await signOut;

  // The old status resolves connected; the fence drops it.
  pendingStatus.resolve?.({ phase: "connected", userId: "user-a" });
  await inFlight;
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);

  // A valid new sign-in still works after the race.
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-b" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(runtime.isAccountSessionCurrent("user-b", 3)).toBe(true);
  expect(fixture.rearm).toHaveBeenCalledTimes(2);
});

test("a status that starts during sign-out cannot resurrect the session", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(true);

  // Sign-out begins and stays pending.
  const pendingSignOut: { resolve?: (value: unknown) => void } = {};
  fixture.request.mockImplementationOnce(
    () => new Promise((resolve) => (pendingSignOut.resolve = resolve)),
  );
  const signOut = runtime.getAccountBridge()!.request({ action: "signOut" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);

  // An observational status starts AFTER sign-out began but before it settles.
  const pendingStatus: { resolve?: (value: unknown) => void } = {};
  fixture.request.mockImplementationOnce(
    () => new Promise((resolve) => (pendingStatus.resolve = resolve)),
  );
  const inFlight = runtime.getAccountBridge()!.request({ action: "status" } as never);

  // Sign-out settles first; the late connected status must not win.
  pendingSignOut.resolve?.({ phase: "signed-out", userId: null });
  await signOut;
  pendingStatus.resolve?.({ phase: "connected", userId: "user-a" });
  await inFlight;
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);
  expect(runtime.isAccountSessionCurrent("user-a", 2)).toBe(false);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);
  expect(fixture.clear).toHaveBeenCalledTimes(1);

  // A valid new sign-in after the mutation settles still works.
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-b" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(runtime.isAccountSessionCurrent("user-b", 3)).toBe(true);
  expect(fixture.rearm).toHaveBeenCalledTimes(2);
});

test("a stale earlier sign-in response cannot win a later sign-out", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);

  const pendingSignIn: { resolve?: (value: unknown) => void } = {};
  fixture.request.mockImplementationOnce(
    () => new Promise((resolve) => (pendingSignIn.resolve = resolve)),
  );
  const signIn = runtime
    .getAccountBridge()!
    .request({ action: "verifyEmail", value: "123456" } as never);

  // Sign-out starts while the earlier sign-in is still in flight.
  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await runtime.getAccountBridge()!.request({ action: "signOut" } as never);

  pendingSignIn.resolve?.({ phase: "connected", userId: "user-a" });
  await signIn;
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);
  expect(fixture.rearm).not.toHaveBeenCalled();
});

test("password sign-in caches the session, re-arms wake and is fenced by sign-out", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  const bridge = runtime.getAccountBridge()!;
  await bridge.request({ action: "status" } as never);

  fixture.password.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  expect(bridge.signInWithPassword).toBeTypeOf("function");
  await bridge.signInWithPassword!({ email: "user@example.test", password: "fixture-password" });
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(true);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);

  // Sign-out starts while a newer password attempt is still in flight.
  const pending: { resolve?: (value: unknown) => void } = {};
  fixture.password.mockImplementationOnce(
    () => new Promise((resolve) => (pending.resolve = resolve)),
  );
  const signIn = bridge.signInWithPassword!({
    email: "user@example.test",
    password: "fixture-password",
  });
  fixture.request.mockResolvedValueOnce({ phase: "signed-out", userId: null });
  await bridge.request({ action: "signOut" } as never);
  pending.resolve?.({ phase: "connected", userId: "user-b" });
  await signIn;
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(false);
  expect(runtime.isAccountSessionCurrent("user-b", 2)).toBe(false);
  expect(fixture.rearm).toHaveBeenCalledTimes(1);
});

test("a stale sign-out response cannot erase a newer sign-in", async () => {
  const runtime = await import("./runtime.electron");
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-a" });
  await runtime.getAccountBridge()!.request({ action: "status" } as never);
  expect(runtime.isAccountSessionCurrent("user-a", 1)).toBe(true);

  const pendingSignOut: { resolve?: (value: unknown) => void } = {};
  fixture.request.mockImplementationOnce(
    () => new Promise((resolve) => (pendingSignOut.resolve = resolve)),
  );
  const signOut = runtime.getAccountBridge()!.request({ action: "signOut" } as never);
  expect(fixture.clear).toHaveBeenCalledTimes(1);

  // A newer sign-in supersedes the still-pending sign-out.
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "user-b" });
  await runtime
    .getAccountBridge()!
    .request({ action: "signInWithProvider", value: "github" } as never);
  expect(runtime.isAccountSessionCurrent("user-b", 3)).toBe(true);
  expect(fixture.rearm).toHaveBeenCalledTimes(2);

  // The old sign-out response resolves late and is fenced out.
  pendingSignOut.resolve?.({ phase: "signed-out", userId: null });
  await signOut;
  expect(runtime.isAccountSessionCurrent("user-b", 3)).toBe(true);
  expect(fixture.clear).toHaveBeenCalledTimes(1);
});
