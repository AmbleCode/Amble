import { beforeEach, expect, test, vi } from "vitest";
import { registerRemoteOwnerIpc, forgetAccountOwnerHosts } from "./index.js";
import { ownerConnections, forgetOwner } from "./store.js";
import { createAccountHostAdmission } from "../../account-billing/account/host-admission.js";

interface Event {
  sender: { getType(): string; mainFrame: object };
  senderFrame: object;
}
const fixture = vi.hoisted(() => ({
  handlers: new Map<string, (event: Event, input?: unknown) => unknown>(),
  request: vi.fn(),
  save: vi.fn(),
  accountGeneration: 1,
}));
vi.mock("electron", () => ({
  ipcMain: {
    handle: (name: string, handler: (event: Event, input?: unknown) => unknown) =>
      fixture.handlers.set(name, handler),
  },
}));
vi.mock("node:os", () => ({ hostname: () => "Test-Laptop", platform: () => "win32" }));
vi.mock("@amble/client/internal/owner-nearby", async (original) => ({
  ...(await original<typeof import("@amble/client/internal/owner-nearby")>()),
  verifyNearbyOwner: vi.fn(),
  requestNearbyOwner: vi.fn(),
  requestDirectOwner: vi.fn(),
}));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: vi.fn() }));
vi.mock("./owner-channel.js", () => ({ ownerRequest: fixture.request }));
vi.mock("./store.js", () => ({
  ownerConnections: vi.fn(() => []),
  saveOwner: fixture.save,
  forgetOwner: vi.fn(() => true),
  requireOwnerStorage: vi.fn(),
  OwnerEnrollmentSchema: { parse: vi.fn() },
}));
vi.mock("./lan-discovery.js", () => ({
  discoverNearbyHosts: vi.fn(),
  stopNearbyDiscovery: vi.fn(),
}));
vi.mock("./direct-notifications.js", () => ({ startDirectPairingNotifications: vi.fn() }));
vi.mock("./transport.js", () => ({ createOwnerRelaySocket: vi.fn() }));
vi.mock("./preview-connection.js", () => ({ remotePreviewConnection: vi.fn() }));

beforeEach(() => {
  fixture.handlers.clear();
  vi.clearAllMocks();
  fixture.accountGeneration = 1;
  vi.mocked(ownerConnections).mockReturnValue([]);
});

function event(type = "window", child = false): Event {
  const mainFrame = {};
  return { sender: { getType: () => type, mainFrame }, senderFrame: child ? {} : mainFrame };
}

const OFFER = {
  serverId: "srv_remote",
  daemonPublicKeyB64: "A".repeat(42) + "E=",
  relayEndpoint: "relay.example.com:443",
  relayUseTls: true,
};
const accountLifetime = new AbortController();
const directoryStatus = () => ({
  phase: "available" as const,
  userId: "11111111-1111-4111-8111-111111111111",
  code: null,
  entries: [{ offer: OFFER, expiresAt: new Date(Date.now() + 90_000).toISOString() }],
});
const authorizeHostAdmission = createAccountHostAdmission({
  authorization: () => ({
    userId: directoryStatus().userId,
    generation: fixture.accountGeneration,
    accessToken: "main-bearer",
    signal: accountLifetime.signal,
    expiresAt: Date.now() + 3_600_000,
  }),
  directory: { refresh: async () => directoryStatus(), status: directoryStatus, close: () => {} },
});

test("logout forgets account credentials even when the host is offline and keeps manual pairings", async () => {
  const account = {
    principalId: "account",
    label: "PC",
    credential: "secret",
    permissions: ["daemon.read"],
    offer: OFFER,
    accountPaired: true,
  };
  vi.mocked(ownerConnections).mockReturnValue([
    account,
    { ...account, accountPaired: undefined, offer: { ...OFFER, serverId: "manual" } },
  ] as never);
  fixture.request.mockRejectedValue(new Error("offline"));
  const retire = vi.fn();
  await forgetAccountOwnerHosts(retire);
  expect(forgetOwner).toHaveBeenCalledExactlyOnceWith(
    "srv_remote",
    expect.objectContaining({ credential: "secret", accountPaired: true }),
  );
  expect(retire).toHaveBeenCalledExactlyOnceWith("srv_remote");
  expect(fixture.request.mock.calls[0]![1]).toEqual({
    type: "amble.owner.revoke",
    credential: "secret",
  });
});

test("an account admission finishing after logout is revoked without saving", async () => {
  let authorization: { accessToken: string } | null = { accessToken: "main-bearer" };
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => authorization,
    authorizeHostAdmission,
  );
  let resolve!: (value: unknown) => void;
  fixture.request
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValue({});
  const pending = fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), {
    offer: OFFER,
  });
  await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledOnce());
  authorization = null;
  resolve({ principalId: "p1", label: "PC", credential: "cred", permissions: ["daemon.read"] });
  await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fixture.save).not.toHaveBeenCalled();
});

test("management binds the selected host to its saved owner credential", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
  );
  vi.mocked(ownerConnections).mockReturnValueOnce([
    {
      offer: OFFER,
      credential: "saved-secret",
      principalId: "p1",
      label: "PC",
      permissions: ["daemon.read"],
    },
  ] as never);
  fixture.request.mockResolvedValue({
    type: "amble.owner.managed",
    action: "list",
    serverId: "srv_remote",
    principals: [],
    users: [],
  });
  const handler = fixture.handlers.get("amble:remote-owner:manageHost")!;
  await expect(handler(event(), { serverId: "srv_remote", action: "list" })).resolves.toMatchObject(
    { action: "list" },
  );
  expect(fixture.request).toHaveBeenCalledWith(
    OFFER,
    {
      type: "amble.owner.manage",
      credential: "saved-secret",
      accessToken: "main-bearer",
      action: "list",
    },
    undefined,
    { routes: expect.objectContaining({ credential: "saved-secret" }), maxResponseChars: 65536 },
  );
  await expect(handler(event(), { serverId: "other", action: "list" })).rejects.toThrow(
    "OWNER_ACCOUNT_DENIED",
  );
  expect(() => handler(event("webview"), { serverId: "srv_remote", action: "list" })).toThrow(
    "OWNER_LOCAL_APPROVAL_REQUIRED",
  );
  await expect(
    handler(event(), { serverId: "srv_remote", action: "list", accessToken: "renderer-token" }),
  ).rejects.toThrow();
  expect(fixture.request).toHaveBeenCalledTimes(1);
});

test("a previous host can list grants after rejecting the optional pairing facts request", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
  );
  vi.mocked(ownerConnections).mockReturnValueOnce([
    {
      offer: OFFER,
      credential: "saved-secret",
      principalId: "p1",
      label: "PC",
      permissions: ["daemon.read"],
    },
  ] as never);
  fixture.request.mockRejectedValueOnce(new Error("OWNER_ADMISSION_DENIED")).mockResolvedValueOnce({
    type: "amble.owner.managed",
    action: "list",
    serverId: "srv_remote",
    principals: [{ id: "p1", label: "Phone" }],
    users: [],
  });
  const handler = fixture.handlers.get("amble:remote-owner:manageHost")!;
  await expect(
    handler(event(), { serverId: "srv_remote", action: "list", includePairingFacts: true }),
  ).resolves.toMatchObject({ action: "list", principals: [{ id: "p1" }] });
  expect(fixture.request).toHaveBeenCalledTimes(2);
  expect(fixture.request.mock.calls[0]?.[1]).toMatchObject({ includePairingFacts: true });
  expect(fixture.request.mock.calls[1]?.[1]).not.toHaveProperty("includePairingFacts");
});

test("a previous host denial payload retries the original list request", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
  );
  vi.mocked(ownerConnections).mockReturnValueOnce([
    {
      offer: OFFER,
      credential: "saved-secret",
      principalId: "p1",
      label: "PC",
      permissions: ["daemon.read"],
    },
  ] as never);
  fixture.request
    .mockResolvedValueOnce({ type: "amble.identity.denied", code: "OWNER_ADMISSION_DENIED" })
    .mockResolvedValueOnce({
      type: "amble.owner.managed",
      action: "list",
      serverId: "srv_remote",
      principals: [],
      users: [],
    });
  const handler = fixture.handlers.get("amble:remote-owner:manageHost")!;
  await expect(
    handler(event(), { serverId: "srv_remote", action: "list", includePairingFacts: true }),
  ).resolves.toMatchObject({ action: "list" });
  expect(fixture.request.mock.calls[1]?.[1]).not.toHaveProperty("includePairingFacts");
});

test("account enrollment rejects untrusted surfaces before dispatch", () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
  );
  const input = new Proxy(
    {},
    {
      get() {
        throw new Error("request inspected before trust");
      },
      ownKeys() {
        throw new Error("request inspected before trust");
      },
    },
  );
  const handler = fixture.handlers.get("amble:remote-owner:enrollAccount")!;
  expect(() => handler(event("webview"), input)).toThrow("OWNER_LOCAL_APPROVAL_REQUIRED");
  expect(() => handler(event("window", true), input)).toThrow("OWNER_LOCAL_APPROVAL_REQUIRED");
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
});

test("account enrollment carries only Main's bearer, never a renderer-supplied token", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  fixture.request.mockResolvedValue({
    principalId: "p1",
    label: "Remote",
    credential: "cred",
    permissions: ["daemon.read"],
  });
  const result = await fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), {
    offer: OFFER,
  });
  expect(fixture.request).toHaveBeenCalledExactlyOnceWith(
    OFFER,
    {
      type: "amble.owner.account",
      accessToken: "main-bearer",
      deviceModel: "Test-Laptop (Windows)",
    },
    expect.any(AbortSignal),
    { maxResponseChars: 65536 },
  );
  expect(fixture.save).toHaveBeenCalledWith({
    accountPaired: true,
    principalId: "p1",
    label: "Remote",
    credential: "cred",
    permissions: ["daemon.read"],
    offer: OFFER,
  });
  expect(result).toEqual({
    serverId: "srv_remote",
    label: "Remote",
    offer: OFFER,
    relayOffer: null,
  });
  expect(JSON.stringify(result)).not.toMatch(/main-bearer|"credential"|"accessToken"/);
  expect((fixture.request.mock.calls[0]![2] as AbortSignal).aborted).toBe(true);
});

test("account enrollment refuses a renderer-supplied token outright", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
  );
  await expect(
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), {
      offer: OFFER,
      accessToken: "renderer-forged",
    }),
  ).rejects.toThrow();
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
});

test("account enrollment refuses when no account is signed in", async () => {
  registerRemoteOwnerIpc(() => true);
  await expect(
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fixture.request).not.toHaveBeenCalled();
});

test("an older Main composition without directory authorization fails closed", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
  );
  await expect(
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
  ).rejects.toThrow("ACCOUNT_ACCESS_SETUP_REQUIRED");
  expect(fixture.request).not.toHaveBeenCalled();
});

test.each([
  { ...OFFER, serverId: "arbitrary-host" },
  { ...OFFER, relayEndpoint: "attacker.example:443" },
  { ...OFFER, daemonPublicKeyB64: "B".repeat(42) + "A=" },
])("Main withholds its bearer from a substituted destination: %j", async (offer) => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  await expect(
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer }),
  ).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
});

test("Main withholds a changed protected pin without retiring previews or credentials", async () => {
  const retire = vi.fn();
  vi.mocked(ownerConnections).mockReturnValue([
    { offer: { ...OFFER, daemonPublicKeyB64: "B".repeat(42) + "A=" } },
  ] as never);
  registerRemoteOwnerIpc(
    () => true,
    retire,
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  await expect(
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
  ).rejects.toThrow("ACCOUNT_ACCESS_PROOF_INVALID");
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
  expect(retire).not.toHaveBeenCalled();
});

test("a same-bearer account generation replacement revokes a late grant without saving", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  let finish!: (value: unknown) => void;
  fixture.request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue({});
  const pending = fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), {
    offer: OFFER,
  });
  await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledOnce());
  fixture.accountGeneration++;
  finish({
    principalId: "stale",
    label: "Remote",
    credential: "stale-issued-credential",
    permissions: ["daemon.read"],
  });
  await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fixture.save).not.toHaveBeenCalled();
  expect(fixture.request.mock.calls[1]![1]).toEqual({
    type: "amble.owner.revoke",
    credential: "stale-issued-credential",
  });
});

test.each(["userId", "accountId", "url", "permissions"])(
  "renderer cannot choose %s",
  async (field) => {
    registerRemoteOwnerIpc(
      () => true,
      () => {},
      () => ({ accessToken: "main-bearer" }),
      authorizeHostAdmission,
    );
    await expect(
      fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), {
        offer: OFFER,
        [field]: "forged",
      }),
    ).rejects.toThrow();
    expect(fixture.request).not.toHaveBeenCalled();
  },
);

test("raw transport errors and malformed host responses never echo credentials", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  const invoke = () =>
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER });
  fixture.request.mockRejectedValueOnce(new Error("main-bearer private transport detail"));
  await expect(invoke()).rejects.toThrow(/^ACCOUNT_ACCESS_UNAVAILABLE$/);
  fixture.request.mockResolvedValueOnce({
    credential: "private-host-secret",
    accessToken: "main-bearer",
  });
  await expect(invoke()).rejects.toThrow(/^ACCOUNT_ACCESS_UNAVAILABLE$/);
  expect(fixture.save).not.toHaveBeenCalled();
});

test("Main bounds an unresponsive enrollment and disposes its request signal", async () => {
  vi.useFakeTimers();
  try {
    registerRemoteOwnerIpc(
      () => true,
      () => {},
      () => ({ accessToken: "main-bearer" }),
      authorizeHostAdmission,
    );
    fixture.request.mockImplementationOnce(
      (_offer: unknown, _input: unknown, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new Error("private transport cancellation")),
            { once: true },
          );
        }),
    );
    const pending = expect(
      fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
    ).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
    await vi.advanceTimersByTimeAsync(30_001);
    await pending;
    expect(fixture.save).not.toHaveBeenCalled();
    expect((fixture.request.mock.calls[0]![2] as AbortSignal).aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("Main disposal aborts pending enrollment without saving a credential", async () => {
  vi.useFakeTimers();
  const lifetime = new AbortController();
  try {
    registerRemoteOwnerIpc(
      () => true,
      () => {},
      () => ({ accessToken: "main-bearer" }),
      async () => ({
        offer: OFFER,
        signal: lifetime.signal,
        isCurrent: () => !lifetime.signal.aborted,
      }),
    );
    fixture.request.mockImplementationOnce(
      (_offer: unknown, _input: unknown, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("private cancelled request")), {
            once: true,
          });
        }),
    );
    const pending = expect(
      fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
    ).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
    await vi.advanceTimersByTimeAsync(0);
    lifetime.abort();
    await pending;
    expect(fixture.save).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("a host cannot replace the enrolled identity through its returned relay route", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  fixture.request
    .mockResolvedValueOnce({
      principalId: "p1",
      label: "Remote",
      credential: "issued-unused-credential",
      permissions: ["daemon.read"],
      relayOffer: { ...OFFER, serverId: "other-host" },
    })
    .mockResolvedValue({});
  await expect(
    fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
  ).rejects.toThrow("OWNER_ENROLLMENT_HOST_MISMATCH");
  expect(fixture.save).not.toHaveBeenCalled();
  expect(fixture.request.mock.calls[1]![1]).toEqual({
    type: "amble.owner.revoke",
    credential: "issued-unused-credential",
  });
});

test("a late account admission cannot overwrite a newer manual pairing", async () => {
  registerRemoteOwnerIpc(
    () => true,
    () => {},
    () => ({ accessToken: "main-bearer" }),
    authorizeHostAdmission,
  );
  let finish!: (value: unknown) => void;
  fixture.request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue({});
  const pending = fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), {
    offer: OFFER,
  });
  await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledOnce());
  const manual = {
    offer: OFFER,
    accountPaired: false,
    principalId: "new-manual",
    credential: "manual-credential",
    label: "Manual",
    permissions: ["daemon.read"],
  };
  vi.mocked(ownerConnections).mockReturnValue([manual] as never);
  finish({
    principalId: "late-account",
    label: "Remote",
    credential: "unused-account-credential",
    permissions: ["daemon.read"],
  });
  await expect(pending).rejects.toThrow("OWNER_ENROLLMENT_BUSY");
  expect(fixture.save).not.toHaveBeenCalled();
  expect(ownerConnections()).toEqual([manual]);
  expect(fixture.request.mock.calls[1]![1]).toEqual({
    type: "amble.owner.revoke",
    credential: "unused-account-credential",
  });
});

test("stale grant cleanup also has a disposed deadline when remote revocation stalls", async () => {
  vi.useFakeTimers();
  try {
    registerRemoteOwnerIpc(
      () => true,
      () => {},
      () => ({ accessToken: "main-bearer" }),
      authorizeHostAdmission,
    );
    fixture.request
      .mockImplementationOnce(async () => {
        fixture.accountGeneration++;
        return {
          principalId: "stale",
          label: "Remote",
          credential: "stale-credential",
          permissions: ["daemon.read"],
        };
      })
      .mockImplementationOnce(
        (_offer: unknown, _input: unknown, signal: AbortSignal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(new Error("offline")), { once: true });
          }),
      );
    const pending = expect(
      fixture.handlers.get("amble:remote-owner:enrollAccount")!(event(), { offer: OFFER }),
    ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
    await vi.advanceTimersByTimeAsync(5_001);
    await pending;
    expect(fixture.save).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
