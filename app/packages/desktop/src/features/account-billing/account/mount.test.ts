import { afterEach, beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => ({
  handle: vi.fn(),
  removeHandler: vi.fn(),
  once: vi.fn(),
  claimHost: vi.fn(),
  reconcileAppleSubscription: vi.fn(),
  refresh: vi.fn(),
  signInWithPassword: vi.fn(),
  savedSession: { hostId: "", projectUrl: "", refreshToken: "fixture-refresh" } as {
    hostId: string;
    projectUrl: string;
    refreshToken: string;
  } | null,
  logout: vi.fn(async () => {}),
  deliver: vi.fn<
    (feature: string, route: string, body?: unknown, signal?: AbortSignal) => Promise<unknown>
  >(async () => undefined),
  issueProof: vi.fn(),
  directoryBegin: vi.fn(),
  directoryCommit: vi.fn(),
  directoryList: vi.fn(),
  directoryWithdraw: vi.fn<
    (lease: { leaseId: string }, token: string, signal: AbortSignal) => Promise<void>
  >(async () => {}),
  deletionRequest: vi.fn(),
  signOutPending: false,
  deletionOptions: null as
    | Parameters<typeof import("./deletion.js").createAccountDeletionController>[0]
    | null,
}));

function lastClientPreviewDelivery(): (typeof f.deliver.mock.calls)[number] | undefined {
  for (let index = f.deliver.mock.calls.length - 1; index >= 0; index -= 1) {
    const call = f.deliver.mock.calls[index];
    if (call[0] === "client-preview") return call;
  }
  return undefined;
}
const hostId = "11111111-1111-4111-8111-111111111111";
const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
vi.mock("electron", () => ({
  app: { isPackaged: true, getPath: () => "fixture-profile", once: f.once },
  ipcMain: { handle: f.handle, removeHandler: f.removeHandler },
  safeStorage: {},
  shell: {},
}));
vi.mock("electron-log/main", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("node:fs", () => ({
  statSync: () => ({ size: 100 }),
  readFileSync: () =>
    JSON.stringify({ url: projectUrl, publishableKey: "sb_publishable_fixturepublickeyonly" }),
}));
vi.mock("../../../integrations/supabase/index.js", async (original) => ({
  ...(await original<object>()),
  createSupabaseAuthClient: () => ({
    projectUrl,
    hostOwnership: async (ids: string[]) =>
      ids.map((ownedHostId) => ({ hostId: ownedHostId, ownership: "owned" })),
    claimHost: f.claimHost,
    reconcileAppleSubscription: f.reconcileAppleSubscription,
    refresh: f.refresh,
    signInWithPassword: f.signInWithPassword,
    logout: f.logout,
  }),
  createAccountHostProofIssuer: () => f.issueProof,
  createHostDirectoryTransport: () => ({
    begin: f.directoryBegin,
    commit: f.directoryCommit,
    withdraw: f.directoryWithdraw,
    list: f.directoryList,
  }),
}));
vi.mock("./deletion.js", () => ({
  createAccountDeletionController: (options: NonNullable<typeof f.deletionOptions>) => {
    f.deletionOptions = options;
    return { request: f.deletionRequest, close: () => {} };
  },
}));
vi.mock("./deletion-storage.js", () => ({
  createDeletionReceiptStorage: () => ({ read: async () => [], write: async () => {} }),
}));
vi.mock("./storage.js", async (original) => ({
  ...(await original<object>()),
  createAccountStorage: () => ({
    read: async () => f.savedSession,
    write: async () => {},
  }),
}));
vi.mock("./pending-sign-out.js", () => ({
  // A named store is the plan's own file; only the unnamed one holds the binding sign-out.
  createPendingSignOutStore: (_directory: string, name?: string) => {
    let free = false;
    const plan = {
      pending: () => free,
      set: () => {
        free = true;
      },
      clear: () => {
        free = false;
      },
    };
    return name
      ? plan
      : {
          pending: () => f.signOutPending,
          set: () => {
            f.signOutPending = true;
          },
          clear: () => {
            f.signOutPending = false;
          },
        };
  },
}));
vi.mock("./browser-flow.js", () => ({ createAccountBrowserFlow: () => undefined }));
vi.mock("./host-identities.js", async (original) => ({
  ...(await original<object>()),
  createAccountHostIdentityStorage: () => ({ read: async () => null, write: async () => {} }),
}));
vi.mock("./sign-in-method.js", async (original) => ({
  ...(await original<object>()),
  createAccountSignInMethodStorage: () => ({
    read: async () => null,
    write: async () => {},
    remove: async () => {},
  }),
}));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: f.deliver }));

beforeEach(() => {
  vi.clearAllMocks();
  f.deliver.mockReset().mockResolvedValue(undefined);
  f.reconcileAppleSubscription
    .mockReset()
    .mockResolvedValue({ scope: "account", status: "free", verified: false, expiresAt: null });
  f.issueProof.mockReset();
  f.directoryBegin.mockReset();
  f.directoryCommit.mockReset();
  f.directoryList.mockReset().mockResolvedValue({ entries: [] });
  f.directoryWithdraw.mockReset().mockResolvedValue(undefined);
  f.deletionRequest.mockReset();
  f.signOutPending = false;
  f.deletionOptions = null;
  f.savedSession = { hostId, projectUrl, refreshToken: "fixture-refresh" };
  vi.stubEnv("LYRE_HOST_DIRECTORY_ENABLED", "false");
  // AMBLE_CLOUD_CONTROL_URL takes precedence over the earlier LYRE_ name, so both are cleared.
  vi.stubEnv("AMBLE_CLOUD_CONTROL_URL", "");
  vi.stubEnv("LYRE_CLOUD_CONTROL_URL", "");
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  f.refresh.mockImplementation(async () => ({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresAt: Date.now() + 3_600_000,
    user: { id: hostId, email: "user@example.test" },
  }));
  f.claimHost.mockImplementation(async () => ({
    tier: "premium",
    serverLimit: 1,
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  }));
});
afterEach(async () => {
  for (const [event, callback] of f.once.mock.calls) if (event === "before-quit") callback();
  await vi.advanceTimersByTimeAsync(0);
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function mount() {
  const { registerAccountIpc } = await import("./mount.js");
  registerAccountIpc(() => true);
  await vi.advanceTimersByTimeAsync(0);
  const sender = { getType: () => "window", mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame };
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:request")![1];
  return (action: string) => handler(event, { action });
}
test("deletion IPC rejects guests and subframes before examining a destructive request", async () => {
  await mount();
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:deletion")![1];
  const input = {
    get action() {
      throw new Error("request must not be read");
    },
  };
  for (const type of ["webview", "window"]) {
    const sender = { getType: () => type, mainFrame: {} };
    await expect(handler({ sender, senderFrame: {} }, input)).rejects.toThrow(
      "ACCOUNT_AUTH_REQUIRED",
    );
  }
  expect(f.logout).not.toHaveBeenCalled();
});

test("reporting IPC rejects guests and subframes before reading report content", async () => {
  await mount();
  const handler = f.handle.mock.calls.find(
    ([channel]) => channel === "lyre:safety-reporting:request",
  )![1];
  const input = {
    get action() {
      throw new Error("report content must not be read");
    },
  };
  for (const type of ["webview", "window"]) {
    const sender = { getType: () => type, mainFrame: {} };
    await expect(handler({ sender, senderFrame: {} }, input)).rejects.toThrow(
      "ACCOUNT_AUTH_REQUIRED",
    );
  }
});

test("account status names a device removal this computer has not finished", async () => {
  f.deliver.mockImplementation(async (feature, route) =>
    feature === "account-access" && route === "/device-removal" ? { state: "pending" } : undefined,
  );
  const request = await mount();
  const warned = { warning: expect.stringContaining("could not be removed from this computer") };
  expect(await request("status")).toMatchObject(warned);
  expect(await request("signOut")).toMatchObject({ phase: "signed-out", ...warned });
});

test("five-second Settings status reads make no extra Supabase requests", async () => {
  const request = await mount();
  expect(f.claimHost).toHaveBeenCalledOnce();
  for (let i = 0; i < 12; i++) {
    await request("status");
    await vi.advanceTimersByTimeAsync(5000);
  }
  expect(f.claimHost).toHaveBeenCalledTimes(2); // Startup and scheduled lease renewal only.
  expect(f.refresh).toHaveBeenCalledOnce();
});

test("Cloud IPC reads this computer's owner Web Access gate without enabling it", async () => {
  await mount();
  const handler = f.handle.mock.calls.find(
    ([channel]) => channel === "lyre:account:cloudWorkspaces",
  )![1];
  const sender = { getType: () => "window", mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame };
  f.deliver.mockImplementation(async (feature) =>
    feature === "web-access" ? { enabled: false } : undefined,
  );
  await expect(handler(event, { action: "list" })).rejects.toThrow("WEB_ACCESS_UNAVAILABLE");
  expect(f.deliver).toHaveBeenCalledWith("web-access", "");
  expect(
    f.deliver.mock.calls
      .filter(([feature]) => feature === "web-access")
      .every(([, , body]) => body === undefined),
  ).toBe(true);
  f.deliver.mockImplementation(async (feature) =>
    feature === "web-access" ? { enabled: true } : undefined,
  );
  await expect(handler(event, { action: "list" })).rejects.toThrow("CLOUD_CONTROL_UNAVAILABLE");
});

test("the first public Main status waits for background account restore without holding later polls", async () => {
  let finish!: (value: unknown) => void;
  f.refresh.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const request = await mount();
  const first = request("status");
  let answered = false;
  void first.then(() => {
    answered = true;
    return undefined;
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(answered).toBe(false);
  expect(f.refresh).toHaveBeenCalledOnce();
  finish({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresAt: Date.now() + 3_600_000,
    user: { id: hostId, email: "user@example.test" },
  });
  expect(await first).toMatchObject({ phase: "connected", userId: hostId });
  for (let index = 0; index < 3; index++) {
    expect(await request("status")).toMatchObject({ phase: "connected", userId: hostId });
  }
  expect(f.refresh).toHaveBeenCalledOnce();
});

test("password sign-in runs through the trusted main-frame channel and refreshes the lease", async () => {
  f.savedSession = null;
  f.signInWithPassword.mockImplementation(async () => ({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresAt: Date.now() + 3_600_000,
    user: { id: hostId, email: "user@example.test" },
  }));
  await mount();
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:password")![1];
  const sender = { getType: () => "window", mainFrame: {} };
  await expect(
    handler(
      { sender, senderFrame: {} },
      { email: "user@example.test", password: "fixture-password" },
    ),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(
    handler(
      { sender, senderFrame: sender.mainFrame },
      { email: "user@example.test", password: "fixture-password" },
    ),
  ).resolves.toMatchObject({ phase: "connected", userId: hostId, provider: "email" });
  expect(f.signInWithPassword).toHaveBeenCalledWith(
    "user@example.test",
    "fixture-password",
    expect.any(AbortSignal),
    expect.any(Function),
  );
  expect(f.claimHost).toHaveBeenCalledOnce();
});

test("an unacknowledged entitlement is forced again as the app loads", async () => {
  // The managed daemon may not be listening when the first lease is delivered.
  f.deliver.mockRejectedValue(new Error("daemon not ready"));
  await mount();
  expect(f.claimHost).toHaveBeenCalledOnce();
  // The load-time resync forces a fresh claim once the failed delivery has settled.
  await vi.advanceTimersByTimeAsync(11_000);
  expect(f.claimHost).toHaveBeenCalledTimes(2);
});

test("a restore that fails as the app starts is tried again before the signed-out cadence", async () => {
  // The network may not be up yet when Amble starts after a restart.
  f.refresh.mockRejectedValueOnce(new Error("offline"));
  await mount();
  expect(f.claimHost).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(f.claimHost).toHaveBeenCalledOnce();
  expect(lastClientPreviewDelivery()).toEqual([
    "client-preview",
    "/entitlement",
    expect.objectContaining({ tier: "premium" }),
  ]);
});

test("a pending host proof does not hold account status or independent entitlement refresh", async () => {
  const context = {
    purpose: "local-host-owner-binding",
    hostId: "actual-daemon-host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    challenge: "a".repeat(64),
  };
  let proofSignal: AbortSignal | undefined;
  f.deliver.mockImplementation(async (feature, route) => {
    if (feature === "account-access" && route === "/challenge")
      return { context, expiresAt: new Date(Date.now() + 90_000).toISOString() };
    if (feature === "account-access" && route === "/clear")
      return { phase: "unbound", hostId: context.hostId };
    return undefined;
  });
  f.issueProof.mockImplementation((_context: unknown, _token: string, signal: AbortSignal) => {
    proofSignal = signal;
    return new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(new Error("fixture aborted")), { once: true }),
    );
  });
  const request = await mount();
  expect(f.issueProof).toHaveBeenCalledOnce();
  expect(f.claimHost).toHaveBeenCalledOnce();
  await request("status");
  expect(f.issueProof).toHaveBeenCalledOnce();
  await request("signOut");
  await vi.advanceTimersByTimeAsync(0);
  expect(proofSignal?.aborted).toBe(true);
  expect(
    f.deliver.mock.calls.some(
      ([feature, route, body]) =>
        feature === "account-access" &&
        route === "/clear" &&
        (body as { challenge?: string })?.challenge === context.challenge,
    ),
  ).toBe(true);
});

test("a signed-in Free host renews its connection lease while explicit retry and sign-out stay immediate", async () => {
  f.claimHost.mockImplementation(async () => ({ tier: "free", serverLimit: 1 }));
  const request = await mount();
  expect(f.claimHost).toHaveBeenCalledOnce();
  // The account-connection row lives 90 seconds; the host renews on the heartbeat.
  await vi.advanceTimersByTimeAsync(44_999);
  expect(f.claimHost).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(f.claimHost).toHaveBeenCalledTimes(2);
  await request("refresh");
  expect(f.claimHost).toHaveBeenCalledTimes(3);
  await request("signOut");
  expect(f.deliver).toHaveBeenLastCalledWith("client-preview", "/entitlement", { plan: "free" });
});

function directoryFixture() {
  delete process.env.LYRE_HOST_DIRECTORY_ENABLED;
  let revision = 0;
  let context: {
    purpose: "local-host-owner-binding";
    hostId: string;
    daemonPublicKeyB64: string;
    challenge: string;
  };
  let expiresAt = "";
  f.issueProof.mockImplementation(async () => ({ proof: "a".repeat(64), expiresAt }));
  f.deliver.mockImplementation(async (feature, route) => {
    if (feature !== "account-access") return undefined;
    if (route === "/challenge") {
      revision++;
      context = {
        purpose: "local-host-owner-binding",
        hostId: "actual-daemon-host",
        daemonPublicKeyB64: "A".repeat(43) + "=",
        challenge: revision.toString(16).padStart(64, "0"),
      };
      expiresAt = new Date(Date.now() + 90_000).toISOString();
      return { context, expiresAt };
    }
    if (route === "/bind") return { phase: "bound", hostId: context.hostId, expiresAt };
    if (route === "/clear") return { phase: "unbound", hostId: context.hostId };
    if (route === "/directory/context")
      return {
        context,
        bindingProofHash: context.challenge,
        offer: {
          serverId: context.hostId,
          daemonPublicKeyB64: context.daemonPublicKeyB64,
          relayEndpoint: "relay.example.test:443",
          relayUseTls: true,
        },
        expiresAt,
        proofExpiresAt: expiresAt,
      };
    if (route === "/directory/respond")
      return {
        challengeId: context.challenge,
        response: "b".repeat(64),
      };
    throw new Error("Unexpected route");
  });
  f.directoryBegin.mockImplementation(async () => ({
    challengeId: context.challenge,
    ephemeralPublicKeyB64: "A".repeat(43) + "=",
    sealedB64: Buffer.alloc(48).toString("base64"),
    expiresAt,
  }));
  f.directoryCommit.mockImplementation(async () => ({ leaseId: context.challenge, expiresAt }));
}

test("directory publication stays off when the operator sets the kill switch", async () => {
  directoryFixture();
  vi.stubEnv("LYRE_HOST_DIRECTORY_ENABLED", "false");
  await mount();
  expect(f.issueProof).toHaveBeenCalledOnce();
  expect(f.directoryBegin).not.toHaveBeenCalled();
});

test("discovery mounts by default and a signed-in account gets a populated computer list", async () => {
  directoryFixture();
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  f.directoryList.mockResolvedValue({
    entries: [
      {
        offer: {
          serverId: "actual-daemon-host",
          daemonPublicKeyB64: "A".repeat(43) + "=",
          relayEndpoint: "relay.example.test:443",
          relayUseTls: true,
        },
        leaseId: "f".repeat(64),
        expiresAt,
      },
    ],
  });
  await mount();
  expect(f.directoryCommit).toHaveBeenCalledOnce();
  const { request } = await directoryReadRequest();
  const result = await request("refresh");
  expect(result.phase).toBe("available");
  expect(result.entries).toHaveLength(1);
  expect(result.entries[0].offer.serverId).toBe("actual-daemon-host");
  expect(JSON.stringify(result)).not.toContain("leaseId");
});

test("the operator kill switch reports unavailable rather than a configuration error", async () => {
  directoryFixture();
  vi.stubEnv("LYRE_HOST_DIRECTORY_ENABLED", "false");
  await mount();
  const { request } = await directoryReadRequest();
  const status = await request("status");
  expect(status).toMatchObject({
    phase: "unavailable",
    code: "ACCOUNT_ACCESS_UNAVAILABLE",
    entries: [],
  });
  expect((await request("refresh")).phase).toBe("unavailable");
});

test("held directory publication does not block account status, billing refresh or sign-out", async () => {
  directoryFixture();
  let signal: AbortSignal | undefined;
  f.directoryBegin.mockImplementation((_registration, _token, lifetime: AbortSignal) => {
    signal = lifetime;
    return new Promise((_resolve, reject) =>
      lifetime.addEventListener("abort", () => reject(new Error("aborted")), { once: true }),
    );
  });
  const request = await mount();
  expect(f.directoryBegin).toHaveBeenCalledOnce();
  expect(f.claimHost).toHaveBeenCalledOnce();
  expect((await request("status")).phase).toBe("connected");
  await request("refresh");
  expect(f.claimHost).toHaveBeenCalledTimes(2);
  await request("signOut");
  await vi.advanceTimersByTimeAsync(0);
  expect(signal?.aborted).toBe(true);
  expect(f.directoryCommit).not.toHaveBeenCalled();
});

test("binding renewal republishes fresh context before the original directory lease expires", async () => {
  directoryFixture();
  await mount();
  expect(f.directoryCommit).toHaveBeenCalledOnce();
  const first = f.directoryBegin.mock.calls[0][0].context.challenge;
  await vi.advanceTimersByTimeAsync(45_000);
  expect(f.directoryCommit).toHaveBeenCalledTimes(2);
  expect(f.directoryBegin.mock.calls[1][0].context.challenge).not.toBe(first);
});

test("sign-out captures withdrawal with live authorization and does not await it", async () => {
  directoryFixture();
  const request = await mount();
  expect(f.directoryCommit).toHaveBeenCalledOnce();
  f.directoryWithdraw.mockImplementation(() => new Promise(() => {}));
  await request("signOut");
  expect(f.logout).toHaveBeenCalledOnce();
  expect(f.directoryWithdraw).toHaveBeenCalledOnce();
  expect(f.directoryWithdraw.mock.calls[0][1]).toBe("fixture-access");
  expect((await request("status")).phase).not.toBe("connected");
  await vi.advanceTimersByTimeAsync(15_000);
});

test("invalid or untrusted IPC never withdraws a published directory lease", async () => {
  directoryFixture();
  await mount();
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:request")![1];
  const sender = { getType: () => "window", mainFrame: {} };
  const unreadable = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("payload inspected");
      },
    },
  );
  await expect(handler({ sender, senderFrame: {} }, unreadable)).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  await expect(
    handler({ sender, senderFrame: sender.mainFrame }, { action: "signOut", value: "bad" }),
  ).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
  expect(f.directoryWithdraw).not.toHaveBeenCalled();
});

test("deletion clear withdraws only the matching current generation", async () => {
  directoryFixture();
  const request = await mount();
  const options = f.deletionOptions!;
  const identity = options.current()!;
  await options.clear({ ...identity, generation: identity.generation - 1 });
  expect(f.directoryWithdraw).not.toHaveBeenCalled();
  expect((await request("status")).phase).toBe("connected");
  await options.clear(identity);
  expect(f.directoryWithdraw).toHaveBeenCalledOnce();
  expect((await request("status")).phase).not.toBe("connected");
});

test("explicit deletion withdraws before blocking binding, while receipt status leaves the current lease", async () => {
  directoryFixture();
  await mount();
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:deletion")![1];
  const sender = { getType: () => "window", mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame };
  f.deletionRequest.mockResolvedValue({ phase: "processing" });
  await handler(event, { action: "status" });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.directoryWithdraw).not.toHaveBeenCalled();
  await handler(event, { action: "request" });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.directoryWithdraw).toHaveBeenCalledOnce();
  const calls = f.directoryBegin.mock.calls.length;
  await vi.advanceTimersByTimeAsync(90_000);
  expect(f.directoryBegin).toHaveBeenCalledTimes(calls);
});

const signOutRequests = () =>
  f.deliver.mock.calls.filter(
    ([feature, route]) => feature === "account-access" && route === "/sign-out",
  );

test("signing out asks the computer to remove account devices; cancelling a sign-in does not", async () => {
  const request = await mount();
  await request("cancelSignIn");
  await vi.advanceTimersByTimeAsync(0);
  expect(signOutRequests()).toEqual([]);
  await request("signOut");
  await vi.advanceTimersByTimeAsync(0);
  expect(signOutRequests()).toHaveLength(1);
  expect(signOutRequests()[0][2]).toEqual({});
});

test("account deletion asks the computer to remove account devices; a receipt read does not", async () => {
  await mount();
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:deletion")![1];
  const sender = { getType: () => "window", mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame };
  f.deletionRequest.mockResolvedValue({ phase: "processing" });
  await handler(event, { action: "status" });
  await vi.advanceTimersByTimeAsync(0);
  expect(signOutRequests()).toEqual([]);
  await handler(event, { action: "request" });
  await vi.advanceTimersByTimeAsync(0);
  expect(signOutRequests()).toHaveLength(1);
});

test("a completed deletion clearing the current account also removes its devices", async () => {
  await mount();
  const options = f.deletionOptions!;
  const identity = options.current()!;
  await options.clear({ ...identity, generation: identity.generation - 1 });
  await vi.advanceTimersByTimeAsync(0);
  expect(signOutRequests()).toEqual([]);
  await options.clear(identity);
  await vi.advanceTimersByTimeAsync(0);
  expect(signOutRequests()).toHaveLength(1);
});

test("a sign-out not delivered before a restart is resent and warned about", async () => {
  f.signOutPending = true;
  f.savedSession = { hostId, projectUrl, refreshToken: undefined as unknown as string };
  f.deliver.mockImplementation(async (_feature, route) => {
    if (route === "/sign-out") throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    return undefined;
  });
  const request = await mount();
  expect(signOutRequests().length).toBeGreaterThan(0);
  expect(await request("status")).toMatchObject({
    warning: expect.stringContaining("could not confirm"),
  });
  expect(f.signOutPending).toBe(true);
});

test.each([true, false])(
  "a signed-in account's status says whether it waits for an earlier sign-out (%s)",
  async (undelivered) => {
    f.signOutPending = true;
    f.deliver.mockImplementation(async (_feature, route) => {
      if (route === "/sign-out" && undelivered) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      return undefined;
    });
    const request = await mount();
    const status = await request("status");
    expect(status.phase).toBe("connected");
    expect(status.awaitingSignOut).toBe(undelivered ? true : undefined);
  },
);

test("quit starts directory withdrawal before controller disposal", async () => {
  directoryFixture();
  await mount();
  const quit = f.once.mock.calls.find(([event]) => event === "before-quit")![1];
  quit();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.directoryWithdraw).toHaveBeenCalledOnce();
  expect(f.directoryWithdraw.mock.calls[0][1]).toBe("fixture-access");
});

async function directoryReadRequest() {
  const handler = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:directory")![1];
  const sender = { getType: () => "window", mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame };
  return { handler, event, request: (action: string) => handler(event, { action }) };
}

test("directory IPC denies untrusted or invalid input without a service read", async () => {
  directoryFixture();
  await mount();
  const { handler, event } = await directoryReadRequest();
  const unreadable = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("payload inspected");
      },
    },
  );
  await expect(handler({ ...event, senderFrame: {} }, unreadable)).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  await expect(handler(event, { action: "refresh", accessToken: "forged" })).rejects.toThrow(
    "ACCOUNT_ACCESS_REQUEST_INVALID",
  );
  expect(f.directoryList).not.toHaveBeenCalled();
});

test("directory status is local and refresh returns only bounded metadata through Main", async () => {
  directoryFixture();
  await mount();
  const { request } = await directoryReadRequest();
  expect((await request("status")).phase).toBe("idle");
  expect(f.directoryList).not.toHaveBeenCalled();
  const result = await request("refresh");
  expect(result).toEqual({ phase: "available", userId: hostId, code: null, entries: [] });
  expect(f.directoryList.mock.calls[0][0]).toBe("fixture-access");
  expect(JSON.stringify(result)).not.toContain("fixture-access");
  await request("status");
  expect(f.directoryList).toHaveBeenCalledOnce();
});

test("sign-out and quit cancel held directory reads without waiting for the service", async () => {
  directoryFixture();
  const account = await mount();
  const { request } = await directoryReadRequest();
  let readSignal: AbortSignal | undefined;
  f.directoryList.mockImplementation((_token, signal: AbortSignal) => {
    readSignal = signal;
    return new Promise(() => {});
  });
  const pending = request("refresh");
  await vi.advanceTimersByTimeAsync(0);
  await account("signOut");
  expect(readSignal?.aborted).toBe(true);
  expect((await pending).phase).toBe("signed-out");
  const quit = f.once.mock.calls.find(([event]) => event === "before-quit")![1];
  quit();
  expect(f.removeHandler).toHaveBeenCalledWith("lyre:account:directory");
});

test("explicit deletion blocks and aborts a pending directory read", async () => {
  directoryFixture();
  await mount();
  const { request, event } = await directoryReadRequest();
  let readSignal: AbortSignal | undefined;
  f.directoryList.mockImplementation((_token, signal: AbortSignal) => {
    readSignal = signal;
    return new Promise(() => {});
  });
  const pending = request("refresh");
  await vi.advanceTimersByTimeAsync(0);
  f.deletionRequest.mockResolvedValue({ phase: "requested" });
  const deletion = f.handle.mock.calls.find(([channel]) => channel === "lyre:account:deletion")![1];
  await deletion(event, { action: "request" });
  expect(readSignal?.aborted).toBe(true);
  expect((await pending).entries).toEqual([]);
});

test("existing account background composes Apple recovery without a renderer status/grant port", async () => {
  const expiry = Date.now() + 20_000;
  let reconciled = false;
  f.claimHost.mockImplementation(async () =>
    Date.now() >= expiry && !reconciled
      ? { tier: "free", serverLimit: 1 }
      : {
          tier: "premium",
          serverLimit: 1,
          expiresAt: new Date(Date.now() + 90_000).toISOString(),
          membershipExpiresAt: new Date(reconciled ? expiry + 300_000 : expiry).toISOString(),
        },
  );
  f.reconcileAppleSubscription.mockImplementation(async (token: string) => {
    expect(token).toBe("fixture-access");
    expect(lastClientPreviewDelivery()).toEqual([
      "client-preview",
      "/entitlement",
      { plan: "free" },
    ]);
    reconciled = true;
    return { scope: "account", status: "active", verified: true, expiresAt: expiry + 300_000 };
  });
  const request = await mount();
  await request("status");
  expect(f.reconcileAppleSubscription).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20_000);
  // Membership expiry need not coincide with the next background check.
  await vi.advanceTimersToNextTimerAsync();
  expect(f.reconcileAppleSubscription).toHaveBeenCalledOnce();
  expect(lastClientPreviewDelivery()).toEqual([
    "client-preview",
    "/entitlement",
    expect.objectContaining({ tier: "premium" }),
  ]);
  // `f.deliver` is the Main-to-daemon local-owner transport for EVERY feature. Only the
  // managed-AI install exists to carry the account bearer (its `token` field); the
  // entitlement, account-access and voice channels must stay bearer-free.
  const entitlementCalls = f.deliver.mock.calls.filter(([feature]) => feature === "client-preview");
  expect(entitlementCalls.length).toBeGreaterThan(0);
  expect(JSON.stringify(entitlementCalls)).not.toContain("fixture-access");
  const bearerCarriers = f.deliver.mock.calls
    .filter((call) => JSON.stringify(call).includes("fixture-access"))
    .map(([feature, route]) => `${feature} ${route}`);
  expect(bearerCarriers.filter((carrier) => carrier !== "managed-ai /install")).toEqual([]);
  for (const [feature, route, body] of f.deliver.mock.calls) {
    if (feature === "managed-ai" && route === "/install") {
      expect(body).toEqual(expect.objectContaining({ token: "fixture-access" }));
      expect(JSON.stringify({ ...(body as object), token: undefined })).not.toContain(
        "fixture-access",
      );
    }
  }
  expect(f.handle.mock.calls.some(([channel]) => /apple.*status|reconcile/i.test(channel))).toBe(
    false,
  );
});

test("normal account disposal aborts composed Apple reconciliation without a late new claim", async () => {
  const expiry = Date.now() + 20_000;
  f.claimHost.mockImplementation(async () =>
    Date.now() >= expiry
      ? { tier: "free", serverLimit: 1 }
      : {
          tier: "premium",
          serverLimit: 1,
          expiresAt: new Date(Date.now() + 90_000).toISOString(),
          membershipExpiresAt: new Date(expiry).toISOString(),
        },
  );
  let finish!: (value: unknown) => void;
  let signal: AbortSignal | undefined;
  f.reconcileAppleSubscription.mockImplementation((_token: string, requestSignal: AbortSignal) => {
    signal = requestSignal;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  await mount();
  await vi.advanceTimersByTimeAsync(20_000);
  // Membership expiry need not coincide with the next background check.
  await vi.advanceTimersToNextTimerAsync();
  expect(f.reconcileAppleSubscription).toHaveBeenCalledOnce();
  for (const [event, callback] of f.once.mock.calls) if (event === "before-quit") callback();
  await vi.advanceTimersByTimeAsync(0);
  expect(signal?.aborted).toBe(true);
  const claims = f.claimHost.mock.calls.length;
  finish({ scope: "account", status: "active", verified: true, expiresAt: expiry + 300_000 });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.claimHost).toHaveBeenCalledTimes(claims);
  expect(lastClientPreviewDelivery()).toEqual(["client-preview", "/entitlement", {}]);
});
