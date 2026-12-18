import { expect, test, vi } from "vitest";
import { AccountController, type TrustedAccountAuthFlow } from "./controller.js";
import {
  publicBillingStatus,
  type BillingTransport,
} from "../../../integrations/supabase/billing.js";
import { createAccountBillingHandler } from "./handlers.js";
import type { AccountSignInMethod, AccountSignInMethodStorage } from "./sign-in-method.js";
import { AccountStorageError, type AccountSavedSession, type AccountStorage } from "./storage.js";
import type { AccountHostIdentities, AccountHostIdentityStorage } from "./host-identities.js";
import {
  AuthClientError,
  type AuthSession,
  type SupabaseAuthClient,
} from "../../../integrations/supabase/index.js";

const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const hostId = "550e8400-e29b-41d4-a716-446655440000";
const user = { id: "660e8400-e29b-41d4-a716-446655440000", email: "fixture@example.test" };
const session: AuthSession = {
  accessToken: "private-access",
  refreshToken: "private-refresh",
  expiresAt: 3600000,
  user,
};

test("main binding authorization uses live account generation and aborts on sign-out without a billing host ID", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  expect(f.controller.bindingAuthorization()).toBeNull();
  await f.controller.restore();
  const identity = f.controller.bindingAuthorization()!;
  expect(identity.userId).toBe(user.id);
  expect(identity).not.toHaveProperty("hostId");
  expect(f.controller.isBindingAuthorizationCurrent(identity)).toBe(true);
  f.setTime(3_540_000);
  await f.controller.refresh();
  expect(f.controller.isBindingAuthorizationCurrent(identity)).toBe(true);
  await f.controller.signOut();
  expect(identity.signal.aborted).toBe(true);
  expect(f.controller.isBindingAuthorizationCurrent(identity)).toBe(false);
  await f.controller.startEmail(user.email);
  await f.controller.verifyEmail("123456");
  expect(f.controller.isBindingAuthorizationCurrent(identity)).toBe(false);
  const current = f.controller.bindingAuthorization()!;
  await f.controller.clearDeletedAccount(f.controller.deletionIdentity()!);
  expect(current.signal.aborted).toBe(true);
  expect(f.controller.bindingAuthorization()).toBeNull();
});
test("completed deletion clears matching credentials without revoking a newly signed-in account", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  await f.controller.restore();
  const oldIdentity = f.controller.deletionIdentity()!;
  expect(await f.controller.deletionAuthorization()).toMatchObject({
    userId: user.id,
    accessToken: "private-access",
  });
  await f.controller.signOut();
  await f.controller.startEmail(user.email);
  await f.controller.verifyEmail("123456");
  await f.controller.clearDeletedAccount(oldIdentity);
  expect(f.controller.status().phase).toBe("connected");
  const currentIdentity = f.controller.deletionIdentity()!;
  await f.controller.clearDeletedAccount(currentIdentity);
  expect(f.controller.status().phase).toBe("signed-out");
  expect(f.writes.at(-1)).toEqual({ hostId, projectUrl });
  expect(f.client.logout).toHaveBeenCalledOnce();
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
test("desktop checkout forwards the founding offer through the account controller", async () => {
  const request = vi.fn(async () => publicBillingStatus({ code: "BILLING_FOUNDING_UNAVAILABLE" }));
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" }, { request });
  await f.controller.restore();
  const handler = createAccountBillingHandler(f.controller, () => true);
  await expect(
    handler(null, { action: "checkout", interval: "month", tier: "premium", founding: true }),
  ).resolves.toMatchObject({ code: "BILLING_FOUNDING_UNAVAILABLE" });
  expect(request).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      action: "checkout",
      hostId,
      interval: "month",
      tier: "premium",
      founding: true,
    }),
  );
});

function fixture(
  saved: AccountSavedSession | null = { hostId, projectUrl },
  billing?: BillingTransport,
) {
  const writes: AccountSavedSession[] = [];
  const storage: AccountStorage = {
    read: vi.fn(async () => (saved ? { ...saved } : null)),
    write: vi.fn(async (value) => {
      saved = { ...value };
      writes.push(saved);
    }),
  };
  const client: SupabaseAuthClient = {
    projectUrl,
    hostOwnership: vi.fn(async (ids) =>
      ids.map((requestedHostId) => ({ hostId: requestedHostId, ownership: "owned" as const })),
    ),
    requestEmail: vi.fn(async () => undefined),
    verifyEmail: vi.fn(async () => session),
    signInWithPassword: vi.fn(async () => session),
    authorizeUrl: vi.fn(
      (provider, redirectUrl, challenge) =>
        `${projectUrl}/auth/v1/authorize?${new URLSearchParams({
          provider,
          redirect_to: redirectUrl,
          code_challenge: challenge,
        })}`,
    ),
    exchange: vi.fn(async () => session),
    refresh: vi.fn(async () => session),
    logout: vi.fn(async () => undefined),
  };
  const dispose = vi.fn(async () => undefined);
  const complete = vi.fn(
    async ({ redirectUrl }: { redirectUrl: string }) => `${redirectUrl}&code=${user.id}`,
  );
  const browserFlow: TrustedAccountAuthFlow = {
    prepare: vi.fn(async () => ({
      redirectUrl: "http://127.0.0.1:34567/callback",
      complete,
      dispose,
    })),
  };
  let now = 0;
  let identities: AccountHostIdentities | null = null;
  const hostIdentities: AccountHostIdentityStorage = {
    read: vi.fn(async () => structuredClone(identities)),
    write: vi.fn(async (value) => {
      identities = structuredClone(value);
    }),
  };
  const controller = new AccountController({
    client,
    storage,
    billing,
    hostIdentities,
    browserFlow,
    now: () => now,
    flowTimeoutMs: 100,
  });
  return {
    controller,
    client,
    storage,
    hostIdentities,
    writes,
    browserFlow,
    complete,
    dispose,
    setTime: (value: number) => {
      now = value;
    },
  };
}

test("first observational status shares background restore and later reads stay local", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  const restored = deferred<AuthSession>();
  f.client.refresh = vi.fn(() => restored.promise);
  const background = f.controller.refresh();
  const first = f.controller.readStatus();
  const concurrent = f.controller.readStatus();
  let answered = false;
  void first.then(() => {
    answered = true;
    return undefined;
  });
  await vi.waitFor(() => expect(f.client.refresh).toHaveBeenCalledOnce());
  expect(answered).toBe(false);
  restored.resolve(session);
  await background;
  for (const result of await Promise.all([first, concurrent])) {
    expect(result).toMatchObject({ phase: "connected", userId: user.id });
    expect(JSON.stringify(result)).not.toMatch(/private-access|private-refresh|saved-refresh/);
  }
  for (let index = 0; index < 12; index++) await f.controller.readStatus();
  expect(f.client.refresh).toHaveBeenCalledOnce();
  expect(f.storage.read).toHaveBeenCalledOnce();
  await f.controller.dispose();
});

test("bounded first status remains unavailable until the same slow restore settles", async () => {
  vi.useFakeTimers();
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  const restored = deferred<AuthSession>();
  f.client.refresh = vi.fn(() => restored.promise);
  try {
    const first = f.controller.readStatus();
    await vi.advanceTimersByTimeAsync(29_999);
    let answered = false;
    void first.then(() => {
      answered = true;
      return undefined;
    });
    await Promise.resolve();
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await first).toMatchObject({ phase: "unavailable", userId: null });
    expect(await f.controller.readStatus()).toMatchObject({ phase: "unavailable", userId: null });
    expect(f.client.refresh).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    restored.resolve(session);
    await vi.advanceTimersByTimeAsync(0);
    expect(await f.controller.readStatus()).toMatchObject({ phase: "connected", userId: user.id });
  } finally {
    restored.resolve(session);
    await f.controller.dispose();
    vi.useRealTimers();
  }
});

test("explicit sign-out releases startup status before a held restore and fences its late identity", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  const restored = deferred<AuthSession>();
  f.client.refresh = vi.fn(() => restored.promise);
  const first = f.controller.readStatus();
  await vi.waitFor(() => expect(f.client.refresh).toHaveBeenCalledOnce());
  const signOut = f.controller.signOut();
  expect(f.controller.status().phase).toBe("signed-out");
  expect(await first).toMatchObject({ phase: "signed-out", userId: null });
  expect(await f.controller.readStatus()).toMatchObject({ phase: "signed-out", userId: null });
  restored.resolve(session);
  await signOut;
  expect(await f.controller.readStatus()).toMatchObject({ phase: "signed-out", userId: null });
  expect(f.controller.bindingAuthorization()).toBeNull();
  expect(f.writes.every((saved) => saved.refreshToken === undefined)).toBe(true);
  await f.controller.dispose();
});

test("disposal releases startup observation and unconfigured reads perform no I/O", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  const restored = deferred<AuthSession>();
  f.client.refresh = vi.fn(() => restored.promise);
  const first = f.controller.readStatus();
  await vi.waitFor(() => expect(f.client.refresh).toHaveBeenCalledOnce());
  const disposing = f.controller.dispose();
  expect((await first).phase).toBe("signed-out");
  restored.resolve(session);
  await disposing;
  expect(f.controller.bindingAuthorization()).toBeNull();
  const storage = { read: vi.fn(), write: vi.fn() };
  const local = new AccountController({ client: null, storage });
  expect((await local.readStatus()).phase).toBe("unconfigured");
  expect(storage.read).not.toHaveBeenCalled();
  expect(storage.write).not.toHaveBeenCalled();
  await local.dispose();
});

test("switching A to B to A preserves both billing identities across restart and sign-out", async () => {
  const f = fixture();
  await f.controller.signInWithPassword(user.email, "fixture");
  expect(f.controller.hostAuthorization()?.hostId).toBe(hostId);
  await f.controller.signOut();
  const other = {
    ...session,
    accessToken: "other-access",
    user: { ...user, id: "770e8400-e29b-41d4-a716-446655440000" },
  };
  vi.mocked(f.client.signInWithPassword).mockResolvedValueOnce(other);
  await f.controller.signInWithPassword("other@example.test", "fixture");
  const secondHost = f.controller.hostAuthorization()!.hostId;
  expect(secondHost).not.toBe(hostId);
  expect(f.writes.at(-1)).toEqual({
    hostId: secondHost,
    projectUrl,
    refreshToken: other.refreshToken,
  });
  await f.controller.dispose();
  vi.mocked(f.client.refresh).mockResolvedValue(other);
  const restarted = new AccountController({
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    now: () => 0,
  });
  expect((await restarted.restore()).phase).toBe("connected");
  expect(restarted.hostAuthorization()!.hostId).toBe(secondHost);
  await restarted.signOut();
  await restarted.signInWithPassword(user.email, "fixture");
  expect(restarted.hostAuthorization()!.hostId).toBe(hostId);
  expect((await f.hostIdentities.read())?.bindings).toHaveLength(2);
  await restarted.dispose();
  vi.mocked(f.client.refresh).mockResolvedValue(session);
  const backToA = new AccountController({
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    now: () => 0,
  });
  await backToA.restore();
  expect(backToA.hostAuthorization()!.hostId).toBe(hostId);
});

test.each([false, true])(
  "legacy profile repairs a foreign host without losing its original owner (saved token: %s)",
  async (restore) => {
    const f = fixture({
      hostId,
      projectUrl,
      ...(restore ? { refreshToken: session.refreshToken } : {}),
    });
    vi.mocked(f.client.hostOwnership).mockImplementationOnce(async (ids) =>
      ids.map((requestedHostId) => ({ hostId: requestedHostId, ownership: "foreign" })),
    );
    const result = restore
      ? await f.controller.restore()
      : await f.controller.signInWithPassword(user.email, "fixture");
    expect(result.phase).toBe("connected");
    const replacement = f.controller.hostAuthorization()!.hostId;
    expect(replacement).not.toBe(hostId);
    expect((await f.hostIdentities.read())?.candidates).toEqual([hostId]);
    await f.controller.signOut();
    const originalOwner = {
      ...session,
      user: { ...user, id: "880e8400-e29b-41d4-a716-446655440000" },
    };
    vi.mocked(f.client.signInWithPassword).mockResolvedValueOnce(originalOwner);
    await f.controller.signInWithPassword(user.email, "fixture");
    expect(f.controller.hostAuthorization()!.hostId).toBe(hostId);
    expect((await f.hostIdentities.read())?.candidates).toEqual([]);
    expect((await f.hostIdentities.read())?.bindings).toContainEqual({
      userId: user.id,
      hostId: replacement,
    });
  },
);

test("unclaimed legacy identity is reused and capacity failures never rotate it", async () => {
  const f = fixture();
  vi.mocked(f.client.hostOwnership).mockResolvedValueOnce([{ hostId, ownership: "unclaimed" }]);
  await f.controller.signInWithPassword(user.email, "fixture");
  expect(f.controller.hostAuthorization()!.hostId).toBe(hostId);
  await f.controller.dispose();
  vi.mocked(f.client.hostOwnership).mockRejectedValueOnce(
    new AuthClientError("ACCOUNT_SERVER_CONFLICT"),
  );
  const restored = new AccountController({
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    now: () => 0,
  });
  expect((await restored.restore()).code).toBe("ACCOUNT_SERVER_CONFLICT");
  expect(restored.hostAuthorization()).toBeNull();
  expect((await f.storage.read())!.hostId).toBe(hostId);
  expect((await f.hostIdentities.read())!.bindings).toEqual([{ userId: user.id, hostId }]);
});

test("missing identity storage fails closed after verification", async () => {
  const f = fixture();
  const controller = new AccountController({ client: f.client, storage: f.storage });
  expect((await controller.signInWithPassword(user.email, "fixture")).code).toBe(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(controller.hostAuthorization()).toBeNull();
});

test("a superseded ownership response cannot save mappings or expose authorization", async () => {
  const f = fixture();
  const waiting = deferred<Awaited<ReturnType<SupabaseAuthClient["hostOwnership"]>>>();
  const started = deferred<void>();
  vi.mocked(f.client.hostOwnership).mockImplementationOnce(() => {
    started.resolve();
    return waiting.promise;
  });
  const signingIn = f.controller.signInWithPassword(user.email, "fixture");
  await started.promise;
  const signingOut = f.controller.signOut();
  waiting.resolve([{ hostId, ownership: "foreign" }]);
  await Promise.all([signingIn, signingOut]);
  expect(f.hostIdentities.write).not.toHaveBeenCalled();
  expect(f.controller.status().phase).toBe("signed-out");
  expect(f.controller.hostAuthorization()).toBeNull();
  expect(await f.storage.read()).toEqual({ hostId, projectUrl });
});

test("failed map persistence keeps the old host and denies connected authority", async () => {
  const f = fixture();
  vi.mocked(f.client.hostOwnership).mockResolvedValueOnce([{ hostId, ownership: "foreign" }]);
  vi.mocked(f.hostIdentities.write).mockRejectedValueOnce(new AccountStorageError());
  expect((await f.controller.signInWithPassword(user.email, "fixture")).code).toBe(
    "ACCOUNT_STORAGE_UNAVAILABLE",
  );
  expect(f.controller.hostAuthorization()).toBeNull();
  expect((await f.storage.read())!.hostId).toBe(hostId);
});

test("restart reconciles a committed map when replacing the legacy session failed", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: session.refreshToken });
  vi.mocked(f.client.hostOwnership).mockResolvedValueOnce([{ hostId, ownership: "foreign" }]);
  vi.mocked(f.storage.write).mockRejectedValueOnce(new AccountStorageError());
  expect((await f.controller.restore()).code).toBe("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(f.controller.hostAuthorization()).toBeNull();
  const mapped = (await f.hostIdentities.read())!.bindings[0]!.hostId;
  expect(mapped).not.toBe(hostId);
  expect((await f.storage.read())!.hostId).toBe(hostId);
  await f.controller.dispose();
  vi.mocked(f.client.hostOwnership).mockImplementation(async (ids) =>
    ids.map((id) => ({ hostId: id, ownership: id === mapped ? "owned" : "foreign" })),
  );
  const restored = new AccountController({
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    now: () => 0,
  });
  expect((await restored.restore()).phase).toBe("connected");
  expect(restored.hostAuthorization()!.hostId).toBe(mapped);
  expect(await f.storage.read()).toEqual({
    hostId: mapped,
    projectUrl,
    refreshToken: session.refreshToken,
  });
  expect((await f.hostIdentities.read())!.candidates).toEqual([hostId]);
});

test("unconfigured lifecycle does no storage, network or browser work", async () => {
  const { storage, browserFlow } = fixture();
  const controller = new AccountController({ client: null, storage, browserFlow });
  for (const result of [
    await controller.restore(),
    await controller.startEmail(user.email),
    await controller.verifyEmail("123456"),
    await controller.signInWithPassword(user.email, "fixture-password"),
    await controller.signInWithProvider("apple"),
    await controller.signInWithMagicLink(user.email),
    await controller.cancelSignIn(),
    await controller.signOut(),
  ])
    expect(result.phase).toBe("unconfigured");
  await controller.dispose();
  expect(storage.read).not.toHaveBeenCalled();
  expect(storage.write).not.toHaveBeenCalled();
  expect(browserFlow.prepare).not.toHaveBeenCalled();
});

test("retry clears a recovered storage failure without inventing a signed-in account", async () => {
  const f = fixture(null);
  vi.mocked(f.storage.read).mockRejectedValueOnce(new AccountStorageError());
  expect((await f.controller.restore()).code).toBe("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(await f.controller.refresh()).toMatchObject({
    phase: "signed-out",
    code: "ACCOUNT_AUTH_REQUIRED",
  });
  expect(f.client.refresh).not.toHaveBeenCalled();
  expect(f.controller.hostAuthorization()).toBeNull();
});

test.each(["apple", "google", "github"] as const)(
  "%s sign-in keeps storage denial ahead of browser work, then recovers on explicit retry",
  async (provider) => {
    const f = fixture(null);
    vi.mocked(f.storage.read).mockRejectedValueOnce(new AccountStorageError());
    expect((await f.controller.signInWithProvider(provider)).code).toBe(
      "ACCOUNT_STORAGE_UNAVAILABLE",
    );
    expect(f.browserFlow.prepare).not.toHaveBeenCalled();
    expect((await f.controller.signInWithProvider(provider)).phase).toBe("connected");
    expect(f.browserFlow.prepare).toHaveBeenCalledOnce();
    expect(f.writes.at(-1)?.refreshToken).toBe(session.refreshToken);
  },
);

test("account refresh without a saved token preserves an in-progress email sign-in", async () => {
  const f = fixture(null);
  await f.controller.startEmail(user.email);
  expect((await f.controller.refresh()).phase).toBe("signing-in");
  expect((await f.controller.verifyEmail("123456")).phase).toBe("connected");
});

test("token renewal remains due before expiry when host polling is slower", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  expect(f.controller.nextRefreshDelayMs()).toBe(Infinity);
  await f.controller.restore();
  expect(f.controller.nextRefreshDelayMs()).toBe(3_540_000);
  f.setTime(3_530_000);
  expect(f.controller.nextRefreshDelayMs()).toBe(10_000);
  f.setTime(3_540_000);
  expect(f.controller.nextRefreshDelayMs()).toBe(1000);
  await f.controller.signOut();
  expect(f.controller.nextRefreshDelayMs()).toBe(Infinity);
});

test("email OTP commits rotated refresh only after verification and exposes no credentials", async () => {
  const { controller, client, writes } = fixture();
  expect(controller.status().phase).toBe("signed-out");
  expect((await controller.startEmail(user.email)).phase).toBe("signing-in");
  expect(writes).toEqual([]);
  const status = await controller.verifyEmail("123456");
  expect(status).toMatchObject({ phase: "connected", userId: user.id, email: user.email });
  expect(JSON.stringify(status)).not.toMatch(/private|Token|hostId/);
  expect(writes).toEqual([{ hostId, projectUrl, refreshToken: "private-refresh" }]);
  expect(client.verifyEmail).toHaveBeenCalledWith(
    user.email,
    "123456",
    expect.any(AbortSignal),
    expect.any(Function),
  );
  await controller.signOut();
  expect(writes.at(-1)).toEqual({ hostId, projectUrl });
  expect(client.logout).toHaveBeenCalledWith("private-access", expect.any(AbortSignal));
});

test("password sign-in commits the session and surfaces only bounded refusals", async () => {
  const { controller, client, writes } = fixture();
  expect((await controller.signInWithPassword(user.email, "fixture-password")).phase).toBe(
    "connected",
  );
  expect(client.signInWithPassword).toHaveBeenCalledWith(
    user.email,
    "fixture-password",
    expect.any(AbortSignal),
    expect.any(Function),
  );
  expect(writes).toEqual([{ hostId, projectUrl, refreshToken: "private-refresh" }]);
  const status = controller.status();
  expect(JSON.stringify(status)).not.toMatch(/private|password|Token/);
  await controller.signOut();

  vi.mocked(client.signInWithPassword).mockRejectedValueOnce(
    new AuthClientError("ACCOUNT_PASSWORD_INCORRECT"),
  );
  const refused = await controller.signInWithPassword(user.email, "wrong-password");
  expect(refused).toMatchObject({ phase: "unavailable", code: "ACCOUNT_PASSWORD_INCORRECT" });
  expect(JSON.stringify(refused)).not.toContain("wrong-password");
  // A retry after a refusal still commits a real session.
  expect((await controller.signInWithPassword(user.email, "fixture-password")).phase).toBe(
    "connected",
  );
});

test("restore preserves legacy host identity, serializes refresh and refuses an identity switch", async () => {
  const { controller, client, writes, setTime } = fixture({
    hostId,
    projectUrl,
    refreshToken: "legacy-refresh",
  });
  await Promise.all([controller.restore(), controller.refresh()]);
  expect(client.refresh).toHaveBeenCalledTimes(1);
  expect(client.refresh).toHaveBeenCalledWith(
    "legacy-refresh",
    expect.any(AbortSignal),
    expect.any(Function),
  );
  expect(writes[0]).toEqual({ hostId, projectUrl, refreshToken: session.refreshToken });
  setTime(session.expiresAt);
  expect(controller.status().phase).toBe("unavailable");
  vi.mocked(client.refresh).mockResolvedValueOnce({ ...session, user: { ...user, id: hostId } });
  expect((await controller.refresh()).code).toBe("ACCOUNT_AUTH_FAILED");
  expect(writes).toHaveLength(1);
});

test("a rotated token survives an identity lookup outage and restores on retry", async () => {
  const { controller, client, storage, writes } = fixture({
    hostId,
    projectUrl,
    refreshToken: "old-refresh",
  });
  vi.mocked(client.refresh).mockImplementationOnce(async (_token, _signal, save) => {
    await save!("rotated-refresh");
    throw new AuthClientError("ACCOUNT_UNAVAILABLE");
  });
  expect(await controller.restore()).toMatchObject({
    phase: "unavailable",
    code: "ACCOUNT_UNAVAILABLE",
  });
  expect(writes).toEqual([{ hostId, projectUrl, refreshToken: "rotated-refresh" }]);
  expect((await controller.refresh()).phase).toBe("connected");
  expect(vi.mocked(client.refresh).mock.calls[1]![0]).toBe("rotated-refresh");
  expect(storage.write).toHaveBeenCalledTimes(2);
});

test("a sign-in token survives an identity lookup outage and connects on refresh", async () => {
  const { controller, client, writes } = fixture();
  vi.mocked(client.signInWithPassword).mockImplementationOnce(
    async (_email, _password, _signal, save) => {
      await save!("issued-refresh");
      throw new AuthClientError("ACCOUNT_UNAVAILABLE");
    },
  );
  expect(await controller.signInWithPassword(user.email, "password")).toMatchObject({
    phase: "unavailable",
    code: "ACCOUNT_UNAVAILABLE",
  });
  expect(writes).toEqual([{ hostId, projectUrl, refreshToken: "issued-refresh" }]);
  expect((await controller.refresh()).phase).toBe("connected");
  expect(vi.mocked(client.refresh).mock.calls[0]![0]).toBe("issued-refresh");
});

test("each OAuth provider uses an isolated PKCE flow and disposes the receiver", async () => {
  for (const provider of ["apple", "google", "github"] as const) {
    const { controller, client, complete, dispose } = fixture();
    expect((await controller.signInWithProvider(provider)).phase).toBe("connected");
    const [actualProvider, redirect, challenge] = vi.mocked(client.authorizeUrl).mock.calls[0]!;
    expect(actualProvider).toBe(provider);
    expect(new URL(redirect).searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    expect(challenge).toMatch(/^[\w-]{43}$/);
    expect(client.exchange).toHaveBeenCalledWith(
      user.id,
      expect.stringMatching(/^[\w-]{43}$/),
      expect.any(AbortSignal),
      expect.any(Function),
    );
    expect(complete.mock.calls[0]![0]).toHaveProperty("authorizationUrl");
    expect(dispose).toHaveBeenCalledTimes(1);
  }
});

test("magic links initiate email with PKCE and exchange only the bound callback", async () => {
  const { controller, client, complete, dispose } = fixture();
  expect((await controller.signInWithMagicLink(user.email)).phase).toBe("connected");
  expect(client.requestEmail).toHaveBeenCalledWith(user.email, expect.any(AbortSignal), {
    redirectUrl: expect.stringContaining("?state="),
    challenge: expect.stringMatching(/^[\w-]{43}$/),
  });
  expect(complete.mock.calls[0]![0]).toHaveProperty("authorizationUrl", undefined);
  expect(client.authorizeUrl).not.toHaveBeenCalled();
  expect(dispose).toHaveBeenCalledOnce();
});

test("wrong origin/path/state, implicit tokens, duplicate code and error callbacks cannot exchange", async () => {
  for (const callback of [
    (url: string) => url.replace("127.0.0.1", "evil.test") + `&code=${user.id}`,
    (url: string) => url.replace("/callback", "/wrong") + `&code=${user.id}`,
    (url: string) => url.replace(/state=[^&]+/, "state=wrong") + `&code=${user.id}`,
    (url: string) => `${url}&code=${user.id}&code=${hostId}`,
    (url: string) => `${url}#access_token=private`,
    (url: string) => `${url}&error=private`,
  ]) {
    const { controller, complete, client, dispose, writes } = fixture();
    complete.mockImplementation(async ({ redirectUrl }) => callback(redirectUrl));
    expect((await controller.signInWithProvider("google")).code).toBe("ACCOUNT_AUTH_FAILED");
    expect(client.exchange).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
    expect(dispose).toHaveBeenCalledOnce();
  }
});

test("sign-out during a refresh response cannot resurrect identity or persist late tokens", async () => {
  const { controller, client, writes } = fixture({
    hostId,
    projectUrl,
    refreshToken: "legacy-refresh",
  });
  const response = deferred<AuthSession>();
  const started = deferred<void>();
  vi.mocked(client.refresh).mockImplementation(async () => {
    started.resolve();
    return response.promise;
  });
  const restoring = controller.restore();
  await started.promise;
  const signingOut = controller.signOut();
  expect(controller.status().phase).toBe("signed-out");
  response.resolve(session);
  await Promise.all([restoring, signingOut]);
  expect(controller.status().phase).toBe("signed-out");
  expect(writes).toEqual([{ hostId, projectUrl }]);
});

test("cancellation releases a pending browser flow and ignores its late callback", async () => {
  const { controller, complete, client, dispose, writes } = fixture();
  const response = deferred<string>();
  const started = deferred<void>();
  complete.mockImplementation(async () => {
    started.resolve();
    return response.promise;
  });
  const signingIn = controller.signInWithProvider("github");
  await started.promise;
  await controller.cancelSignIn();
  response.resolve("http://127.0.0.1:34567/callback?code=private");
  await signingIn;
  expect(controller.status().phase).toBe("signed-out");
  expect(client.exchange).not.toHaveBeenCalled();
  expect(writes).toEqual([{ hostId, projectUrl }]);
  expect(dispose).toHaveBeenCalledOnce();
});

test("cancel during persistence removes the late refresh token before completion", async () => {
  const { controller, storage, writes } = fixture();
  const committed = deferred<void>();
  const release = deferred<void>();
  const write = vi.mocked(storage.write).getMockImplementation()!;
  vi.mocked(storage.write).mockImplementation(async (value) => {
    await write(value);
    if (value.refreshToken) {
      committed.resolve();
      await release.promise;
    }
  });
  await controller.startEmail(user.email);
  const verifying = controller.verifyEmail("123456");
  await committed.promise;
  const cancel = controller.cancelSignIn();
  release.resolve();
  await Promise.all([verifying, cancel]);
  expect(writes.at(-1)).toEqual({ hostId, projectUrl });
  expect(controller.status().phase).toBe("signed-out");
});

test("storage and remote logout failures remain visible without keeping an in-memory refresh credential", async () => {
  const { controller, client, storage } = fixture();
  await controller.startEmail(user.email);
  await controller.verifyEmail("123456");
  vi.mocked(storage.write).mockRejectedValueOnce(new AccountStorageError());
  expect((await controller.signOut()).code).toBe("ACCOUNT_STORAGE_UNAVAILABLE");
  await controller.refresh();
  expect(client.refresh).not.toHaveBeenCalled();
  expect(client.logout).not.toHaveBeenCalled();
  const next = fixture();
  await next.controller.startEmail(user.email);
  await next.controller.verifyEmail("123456");
  vi.mocked(next.client.logout).mockRejectedValueOnce(
    new Error("private token and filesystem path"),
  );
  const result = await next.controller.signOut();
  expect(result.code).toBe("ACCOUNT_UNAVAILABLE");
  expect(JSON.stringify(result)).not.toContain("private");
  expect(next.writes.at(-1)).toEqual({ hostId, projectUrl });
});

test("timed-out callback receivers are disposed; dispose stops later lifecycle work", async () => {
  const { client, storage, browserFlow, complete, dispose } = fixture();
  complete.mockImplementation(() => new Promise(() => undefined));
  const controller = new AccountController({ client, storage, browserFlow, flowTimeoutMs: 10 });
  expect((await controller.signInWithProvider("apple")).code).toBe("ACCOUNT_AUTH_FAILED");
  expect(dispose).toHaveBeenCalledOnce();
  await controller.dispose();
  await controller.restore();
  await controller.startEmail(user.email);
  expect(client.refresh).not.toHaveBeenCalled();
  expect(client.requestEmail).not.toHaveBeenCalled();
});

test("a timed-out provider exchange clears its issued but unverified token", async () => {
  const { client, storage, browserFlow, writes } = fixture();
  vi.mocked(client.exchange).mockImplementation(async (_code, _verifier, _signal, save) => {
    await save!("issued-refresh");
    return new Promise<AuthSession>(() => undefined);
  });
  const controller = new AccountController({ client, storage, browserFlow, flowTimeoutMs: 10 });
  expect((await controller.signInWithProvider("apple")).phase).toBe("unavailable");
  expect(writes).toEqual([
    { hostId, projectUrl, refreshToken: "issued-refresh" },
    { hostId, projectUrl },
  ]);
  expect(controller.hostAuthorization()).toBeNull();
});

test("an immediately subsequent sign-in cannot skip the prior sign-out credential cleanup", async () => {
  const { controller, client, writes } = fixture();
  await controller.startEmail(user.email);
  await controller.verifyEmail("123456");
  const signOut = controller.signOut();
  const signIn = controller.startEmail("next@example.test");
  await Promise.all([signOut, signIn]);
  expect(writes.at(-1)).toEqual({ hostId, projectUrl });
  expect(client.logout).toHaveBeenCalledTimes(1);
  expect(vi.mocked(client.logout).mock.calls[0]![1].aborted).toBe(false);
  expect(controller.status().phase).toBe("signing-in");
});

test("the sign-in method survives a restart for an account with several linked methods", async () => {
  const f = fixture();
  let saved: AccountSignInMethod | null = null;
  const signInMethods: AccountSignInMethodStorage = {
    remove: async () => {
      saved = null;
    },
    read: async () => saved,
    write: async (value) => {
      saved = value;
    },
  };
  const options = {
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    browserFlow: f.browserFlow,
    signInMethods,
    now: () => 0,
  };
  const first = new AccountController(options);
  expect((await first.signInWithProvider("google")).provider).toBe("google");
  await first.dispose();
  const restarted = new AccountController(options);
  expect((await restarted.restore()).provider).toBe("google");
  await restarted.dispose();
  // Another account's remembered method is never attributed to this one.
  saved = { ...saved!, userId: "99999999-9999-4999-8999-999999999999" };
  const other = new AccountController(options);
  expect((await other.restore()).provider).toBeUndefined();
  await other.dispose();
});

test.each(["sign-out", "account deletion"])("%s forgets the saved sign-in method", async (way) => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  const remove = vi.fn(async () => {});
  const controller = new AccountController({
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    signInMethods: { read: async () => null, write: async () => {}, remove },
    now: () => 0,
  });
  await controller.restore();
  expect(remove).not.toHaveBeenCalled();
  if (way === "sign-out") await controller.signOut();
  else await controller.clearDeletedAccount(controller.deletionIdentity()!);
  expect(remove).toHaveBeenCalledOnce();
});

test("a sign-in method that cannot be removed does not stop sign-out", async () => {
  const f = fixture({ hostId, projectUrl, refreshToken: "saved-refresh" });
  const remove = vi.fn(async () => {
    throw new AccountStorageError();
  });
  const controller = new AccountController({
    client: f.client,
    storage: f.storage,
    hostIdentities: f.hostIdentities,
    signInMethods: { read: async () => null, write: async () => {}, remove },
    now: () => 0,
  });
  await controller.restore();
  // The ordinary signed-out status, not a storage failure.
  expect(await controller.signOut()).toMatchObject({
    phase: "signed-out",
    code: "ACCOUNT_AUTH_REQUIRED",
  });
  expect(remove).toHaveBeenCalledOnce();
  expect(f.client.logout).toHaveBeenCalledOnce();
});
