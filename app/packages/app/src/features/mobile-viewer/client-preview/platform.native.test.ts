import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
function hasPromptPhase(calls: readonly (readonly unknown[])[], phase: string): boolean {
  for (const [, raw] of calls) {
    if (JSON.parse(raw as string).phase === phase) return true;
  }
  return false;
}

const mocks = vi.hoisted(() => ({
  blockStorage: null as string | null,
  platform: { OS: "android" },
  phoneUnavailable: false,
  listener: undefined as undefined | ((event: unknown) => void),
  cleanup: undefined as undefined | ((serverId: string) => Promise<void>),
  resolveRemote: vi.fn(),
  native: {
    readConnections: vi.fn(),
    saveConnection: vi.fn(),
    removeAccountConnection: vi.fn(),
    removeManualConnection: undefined as undefined | ReturnType<typeof vi.fn>,
    openViewer: vi.fn(),
    openViewerAtPath: vi.fn(),
    presentViewer: vi.fn(),
    updateQuickAccess: vi.fn(),
    updateIdleDeadline: vi.fn(),
    updateLeaseExpiry: undefined as undefined | ReturnType<typeof vi.fn>,
    idleKeepRunningFailed: vi.fn(),
    reportIdleStopFailed: vi.fn(),
    viewerState: vi.fn(),
    closeViewer: vi.fn(),
    resumeViewer: vi.fn(),
    statusFresh: vi.fn(),
    allowContactHold: vi.fn(),
    accessDenied: vi.fn(),
    startStream: vi.fn(),
    grantCredit: vi.fn(),
    closeStream: vi.fn(),
    writeStream: vi.fn(),
    addListener: vi.fn(),
    authPrompt: undefined as undefined | ReturnType<typeof vi.fn>,
    authLaunch: undefined as undefined | ReturnType<typeof vi.fn>,
    authComplete: undefined as undefined | ReturnType<typeof vi.fn>,
    authRetire: undefined as undefined | ReturnType<typeof vi.fn>,
  },
  request: vi.fn(),
  selectedOffer: undefined as unknown,
  openChannel: vi.fn(),
  exchange: vi.fn(),
  accountToken: vi.fn(),
  restore: vi.fn(),
  identityRequest: vi.fn(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => mocks.blockStorage,
    setItem: async (_key: string, value: string) => {
      mocks.blockStorage = value;
    },
  },
}));
vi.mock("react-native", () => ({
  Platform: mocks.platform,
  Linking: { addEventListener: vi.fn() },
}));
vi.mock("./phone-v1", () => ({
  phonePreviewV1Unavailable: () => mocks.phoneUnavailable,
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountAccessToken: mocks.accountToken,
  getAccountSessionGeneration: () => 1,
}));
vi.mock("@/features/pairing/client-identity", () => ({ identityRequest: mocks.identityRequest }));
vi.mock("@/features/remote-routes/device-restore", () => ({
  createChannelAccountPreviewTransport: (port: unknown) => ({ port }),
  runAccountPreviewRestore: mocks.restore,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  registerRemotePreviewCleanup: (fn: (serverId: string) => Promise<void>) => {
    mocks.cleanup = fn;
  },
  resolveNativeRemotePreview: mocks.resolveRemote,
}));
vi.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => mocks.native }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "viewer" }));
vi.mock("./native-channel", () => ({
  nativeRequest: mocks.request,
  nativeRequestWithRoute: async (offer: unknown, input: unknown) => ({
    response: await mocks.request(offer, input),
    offer: mocks.selectedOffer ?? offer,
  }),
  openNativeChannel: mocks.openChannel,
  exchange: mocks.exchange,
}));
const record = {
  connectionId: "connection",
  label: "App",
  credential: "private-grant",
  offer: {
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "localhost:1234",
    relayUseTls: false,
  },
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.blockStorage = null;
  mocks.phoneUnavailable = false;
  mocks.selectedOffer = undefined;
  mocks.native.updateLeaseExpiry = undefined;
  mocks.native.authPrompt =
    mocks.native.authLaunch =
    mocks.native.authComplete =
    mocks.native.authRetire =
      undefined;
  mocks.native.readConnections.mockResolvedValue(JSON.stringify([record]));
  mocks.native.removeManualConnection = vi.fn().mockResolvedValue(undefined);
  mocks.resolveRemote.mockResolvedValue({ ...record, principalId: "remote-device" });
  mocks.native.addListener.mockImplementation((_name, fn) => {
    mocks.listener = fn;
  });
  mocks.native.openViewer.mockResolvedValue({
    viewerId: "viewer",
    url: "https://127.0.0.1:1234",
    partition: "",
  });
  mocks.native.openViewerAtPath.mockResolvedValue({
    viewerId: "viewer",
    url: "https://127.0.0.1:1234",
    partition: "",
  });
  mocks.native.writeStream.mockResolvedValue(undefined);
  mocks.native.saveConnection.mockResolvedValue(undefined);
  mocks.openChannel.mockResolvedValue({ close: vi.fn() });
  mocks.request.mockResolvedValue({ token: "lease", expiresAt: Date.now() + 120000 });
  mocks.exchange.mockResolvedValue({
    ready: true,
    flowControl: "credit-v1",
    receiveWindow: 262144,
  });
  mocks.identityRequest.mockImplementation(
    async (
      _host: string,
      _operation: string,
      _authority: string,
      input: unknown,
      open: () => Promise<{ close(): void }>,
      exchange: (channel: { close(): void }, input: unknown) => Promise<unknown>,
    ) => {
      const channel = await open();
      try {
        return await exchange(channel, input);
      } finally {
        channel.close();
      }
    },
  );
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
// Warm the cold transform during suite collection. Tests still reset modules and
// create isolated bridges; their five-second behavior timeout is unchanged.
await import("./platform.native");
describe.each(["android", "ios"])("%s private preview bridge", (platform) => {
  beforeEach(() => {
    mocks.platform.OS = platform;
  });
  it("retrieves a bounded host icon only for a saved connection through identity proof", async () => {
    const bridge = await setup();
    const icon = { mimeType: "image/png", data: "iVBORw0KGgo=" };
    mocks.exchange.mockResolvedValue({ linked: true, appIcon: icon });
    expect(await bridge.appIcon!({ connectionId: "connection" })).toEqual(icon);
    expect(mocks.identityRequest).toHaveBeenCalledWith(
      "host",
      "preview.link",
      "private-grant",
      { type: "lyre.preview.link", credential: "private-grant", includeAppIcon: true },
      expect.any(Function),
      expect.any(Function),
      { expectLinked: false },
    );
    expect(mocks.exchange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ includeAppIcon: true }),
      65536,
    );
    mocks.identityRequest.mockClear();
    await expect(bridge.appIcon!({ connectionId: "other-project" })).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect(mocks.identityRequest).not.toHaveBeenCalled();
  });
  it("opens a linked page in the admitted native viewer without adding it to the host target", async () => {
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "docs" };
    const initialPath = "/guide/start?q=1#install";
    await bridge.open({ connectionId: "", browserId: "", remote, expanded: true, initialPath });
    expect(mocks.native.openViewerAtPath).toHaveBeenCalledWith(
      "viewer",
      "App",
      expect.any(Number),
      true,
      true,
      initialPath,
    );
    expect(mocks.native.openViewer).not.toHaveBeenCalled();
    expect(mocks.request).toHaveBeenCalledWith(record.offer, {
      type: "lyre.preview.open",
      credential: "private-grant",
      remote: { workspaceId: "workspace", scriptName: "docs" },
    });
    expect(await bridge.present!(remote, { initialPath })).toBe(false);
    expect(mocks.native.presentViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });
  it("denies malformed or app-only page requests before host or native effects", async () => {
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "docs" };
    for (const initialPath of [
      "//other.example",
      "/\\other",
      "/bad\npath",
      "https://other.example",
    ]) {
      await expect(
        bridge.open({ connectionId: "", browserId: "", remote, initialPath }),
      ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    }
    await expect(
      bridge.open({ connectionId: "connection", browserId: "", initialPath: "/docs" }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.native.openViewerAtPath).not.toHaveBeenCalled();
  });
  it("keeps an existing viewer when the installed module cannot open a deep link", async () => {
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "docs" };
    await bridge.open({ connectionId: "", browserId: "", remote });
    const native = mocks.native as { openViewerAtPath?: unknown };
    const openPage = native.openViewerAtPath;
    native.openViewerAtPath = undefined;
    try {
      await expect(
        bridge.open({
          connectionId: "",
          browserId: "",
          remote,
          replaceExisting: true,
          initialPath: "/docs",
        }),
      ).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
      expect(mocks.native.closeViewer).not.toHaveBeenCalled();
      expect(mocks.request).toHaveBeenCalledOnce();
    } finally {
      native.openViewerAtPath = openPage;
      await bridge.close({ viewerId: "viewer" });
    }
  });
  it("denies phone enrollment and viewer opening before transport while retaining saved records", async () => {
    mocks.phoneUnavailable = true;
    const { getClientPreviewBridge } = await import("./platform.native");
    const bridge = getClientPreviewBridge()!;
    expect(await bridge.connections()).toEqual([
      {
        connectionId: "connection",
        label: "App",
        appOnly: true,
        serverId: "host",
        daemonPublicKeyB64: "key",
      },
    ]);
    await expect(bridge.enroll({ code: "unused", offer: record.offer })).rejects.toThrow(
      "PREVIEW_CLIENT_UNAVAILABLE",
    );
    await expect(bridge.open({ connectionId: "connection", browserId: "" })).rejects.toThrow(
      "PREVIEW_CLIENT_UNAVAILABLE",
    );
    await expect(bridge.syncAccountGrants?.()).resolves.toEqual({
      associated: 0,
      grants: 0,
      failures: 0,
      code: "PREVIEW_CLIENT_UNAVAILABLE",
    });
    await bridge.updateSavedPairings?.();
    expect(mocks.identityRequest).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.accountToken).not.toHaveBeenCalled();
    expect(mocks.native.saveConnection).not.toHaveBeenCalled();
    expect(mocks.native.openViewer).not.toHaveBeenCalled();
  });
  it("loads saved public connection metadata without exposing the host credential", async () => {
    const { getClientPreviewBridge } = await import("./platform.native");
    expect(await getClientPreviewBridge()!.connections()).toEqual([
      {
        connectionId: "connection",
        label: "App",
        appOnly: true,
        serverId: "host",
        daemonPublicKeyB64: "key",
      },
    ]);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("refreshes manual app pairings without re-linking account-derived records", async () => {
    mocks.native.readConnections.mockResolvedValue(
      JSON.stringify([record, { ...record, connectionId: "account:app", credential: "derived" }]),
    );
    const bridge = await setup();
    await bridge.updateSavedPairings?.();
    expect(mocks.identityRequest).toHaveBeenCalledOnce();
    expect(mocks.identityRequest.mock.calls[0]![2]).toBe(record.credential);
  });
  it("a sender block stops automatic identity linking and account-grant restoration", async () => {
    const { getClientPreviewBridge } = await import("./platform.native");
    const bridge = getClientPreviewBridge()!;
    await bridge.setSenderBlocked!({ connectionId: record.connectionId, blocked: true });
    await bridge.updateSavedPairings!();
    expect(mocks.identityRequest).not.toHaveBeenCalled();
    mocks.accountToken.mockResolvedValue("token");
    mocks.restore.mockImplementation(async (deps: { savedConnections(): Promise<unknown[]> }) => {
      expect(await deps.savedConnections()).toEqual([]);
      return { associated: [], grants: [], failures: [], restoredHosts: [] };
    });
    await bridge.syncAccountGrants!();
    expect(mocks.native.saveConnection).not.toHaveBeenCalled();
    expect(mocks.openChannel).not.toHaveBeenCalled();
  });
  it("stores account grants as app-only connections and skips them on re-association", async () => {
    mocks.accountToken.mockResolvedValue("token");
    const grant = {
      serverId: "host",
      appId: "11111111-1111-4111-8111-111111111111",
      target: { workspaceId: "workspace", scriptName: "web" },
      credential: "issued",
    };
    mocks.restore.mockImplementation(
      async (deps: {
        savedConnections(): Promise<unknown>;
        storeGrants(grants: unknown[], restoredHosts: string[]): Promise<void>;
      }) => {
        expect(await deps.savedConnections()).toEqual([
          { connectionId: "connection", credential: "private-grant", offer: record.offer },
        ]);
        await deps.storeGrants([grant], ["host"]);
        return { associated: ["connection"], grants: [grant], failures: [], code: null };
      },
    );
    mocks.native.readConnections.mockResolvedValue(
      JSON.stringify([
        record,
        {
          ...record,
          connectionId: "account:22222222-2222-4222-8222-222222222222",
          label: "web",
          credential: "previous-grant",
        },
      ]),
    );
    const bridge = await setup();
    await expect(bridge.syncAccountGrants!()).resolves.toEqual({
      associated: 1,
      grants: 1,
      failures: 0,
      code: null,
    });
    expect(mocks.native.saveConnection).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mocks.native.saveConnection.mock.calls[0]![0] as string)).toEqual({
      connectionId: "account:11111111-1111-4111-8111-111111111111",
      label: "web",
      credential: "issued",
      offer: record.offer,
    });
  });
  it("a signed-out device does not attempt account grants", async () => {
    mocks.accountToken.mockResolvedValue(null);
    const bridge = await setup();
    await expect(bridge.syncAccountGrants!()).resolves.toEqual({
      associated: 0,
      grants: 0,
      failures: 0,
      code: "ACCOUNT_AUTH_REQUIRED",
    });
    expect(mocks.restore).not.toHaveBeenCalled();
    expect(mocks.native.saveConnection).not.toHaveBeenCalled();
  });
  it("coalesces concurrent account syncs for the same host", async () => {
    mocks.accountToken.mockResolvedValue("token");
    const pending = deferred<{
      associated: string[];
      grants: never[];
      restoredHosts: string[];
      failures: never[];
      code: null;
    }>();
    mocks.restore.mockReturnValue(pending.promise);
    const bridge = await setup();
    const first = bridge.syncAccountGrants!({ serverId: "host" });
    const second = bridge.syncAccountGrants!({ serverId: "host" });
    // The safety wrapper returns a new promise per call; coalescing is proven by one restore.
    pending.resolve({
      associated: [],
      grants: [],
      restoredHosts: ["host"],
      failures: [],
      code: null,
    });
    await expect(first).resolves.toEqual({ associated: 0, grants: 0, failures: 0, code: null });
    await expect(second).resolves.toEqual({ associated: 0, grants: 0, failures: 0, code: null });
    expect(mocks.restore).toHaveBeenCalledOnce();
  });
  it("removes only absent account records on a successfully restored host", async () => {
    mocks.accountToken.mockResolvedValue("token");
    const oldAccount = { ...record, connectionId: "account:old", credential: "stale" };
    const offlineAccount = { ...oldAccount, offer: { ...record.offer, serverId: "offline" } };
    const manual = { ...record, connectionId: "manual-share" };
    mocks.native.readConnections.mockResolvedValue(
      JSON.stringify([record, manual, oldAccount, offlineAccount]),
    );
    mocks.restore.mockImplementation(
      async (deps: { storeGrants(grants: unknown[], restoredHosts: string[]): Promise<void> }) => {
        await deps.storeGrants([], ["host"]);
        return {
          associated: ["connection"],
          grants: [],
          restoredHosts: ["host"],
          failures: [{ serverId: "offline", code: "PREVIEW_CONNECTION_FAILED" }],
          code: null,
        };
      },
    );
    const bridge = await setup();
    await expect(bridge.syncAccountGrants!()).resolves.toEqual({
      associated: 1,
      grants: 0,
      failures: 1,
      code: null,
    });
    expect(mocks.native.removeAccountConnection).toHaveBeenCalledExactlyOnceWith(
      "account:old",
      "host",
    );
    expect(mocks.native.saveConnection).not.toHaveBeenCalled();
  });
  it("a reconnecting account viewer restores that host's ephemeral grants", async () => {
    mocks.accountToken.mockResolvedValue("token");
    mocks.restore.mockResolvedValue({
      associated: [],
      grants: [],
      restoredHosts: ["host"],
      failures: [],
      code: null,
    });
    mocks.native.readConnections.mockResolvedValue(
      JSON.stringify([
        record,
        { ...record, connectionId: "account:app", credential: "account-credential" },
      ]),
    );
    const bridge = await setup();
    await bridge.open({ connectionId: "account:app", browserId: "" });
    mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() => expect(mocks.restore).toHaveBeenCalledWith(expect.any(Object), "host"));
    await bridge.close({ viewerId: "viewer" });
  });
  async function setup() {
    return (await import("./platform.native")).getClientPreviewBridge()!;
  }

  it("an updated native module renews an advertised five-minute session without renewing inactivity", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    const openedAt = Date.now();
    mocks.native.updateLeaseExpiry = vi.fn();
    mocks.request.mockResolvedValue({
      token: "lease",
      expiresAt: openedAt + 300_000,
      renewable: true,
      idleSettings: { localMinutes: 120, relayMinutes: 30 },
    });
    await bridge.open({ connectionId: "connection", browserId: "" });
    vi.setSystemTime(openedAt + 240_000);
    mocks.exchange.mockImplementation(async (_channel, request: { type: string }) =>
      request.type === "lyre.preview.status"
        ? {
            active: true,
            expiresAt: openedAt + 540_000,
            idleSettings: { localMinutes: 120, relayMinutes: 30 },
          }
        : { active: true, appRunning: true },
    );
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.waitFor(() =>
      expect(mocks.native.updateLeaseExpiry).toHaveBeenCalledWith("viewer", openedAt + 540_000),
    );
    expect(mocks.exchange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: "lyre.preview.status", renewLease: true }),
    );
    await vi.advanceTimersByTimeAsync(61_000);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("forgets one manual saved record with exact secure-store snapshot and closes its viewer", async () => {
    const sibling = { ...record, connectionId: "sibling", credential: "sibling-private" };
    const account = { ...record, connectionId: "account:app", credential: "derived" };
    mocks.native.readConnections.mockResolvedValue(JSON.stringify([record, sibling, account]));
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.native.removeManualConnection!.mockImplementation(async (snapshot: string) => {
      expect(JSON.parse(snapshot)).toEqual(record);
      expect(mocks.native.closeViewer).not.toHaveBeenCalled();
      mocks.native.readConnections.mockResolvedValue(JSON.stringify([sibling, account]));
    });
    await bridge.forgetConnection!("connection");
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_VIEWER_CLOSED");
    expect(await bridge.connections()).toEqual([
      {
        connectionId: "sibling",
        label: "App",
        appOnly: true,
        serverId: "host",
        daemonPublicKeyB64: "key",
      },
      { connectionId: "account:app", label: "App", serverId: "host", daemonPublicKeyB64: "key" },
    ]);
    expect(mocks.native.removeAccountConnection).not.toHaveBeenCalled();
    expect(mocks.native.saveConnection).not.toHaveBeenCalled();
    await expect(bridge.open({ connectionId: "connection", browserId: "" })).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
  });
  it("keeps sibling viewer and rejects account, unknown and replaced saved records", async () => {
    const sibling = { ...record, connectionId: "sibling", credential: "sibling-private" };
    mocks.native.readConnections.mockResolvedValue(
      JSON.stringify([record, sibling, { ...record, connectionId: "account:app" }]),
    );
    const bridge = await setup();
    await bridge.open({ connectionId: "sibling", browserId: "" });
    for (const id of ["account:app", "missing", ""])
      await expect(bridge.forgetConnection!(id)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(mocks.native.removeManualConnection).not.toHaveBeenCalled();
    mocks.native.removeManualConnection!.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
    await expect(bridge.forgetConnection!("connection")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    await bridge.forgetConnection!("connection");
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });
  it("preserves saved record and current viewer on secure storage failure", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.native.removeManualConnection!.mockRejectedValueOnce(
      new Error("private persistence error"),
    );
    await expect(bridge.forgetConnection!("connection")).rejects.toThrow(
      "PREVIEW_CREDENTIALS_UNAVAILABLE",
    );
    expect(await bridge.connections()).toEqual([
      {
        connectionId: "connection",
        label: "App",
        appOnly: true,
        serverId: "host",
        daemonPublicKeyB64: "key",
      },
    ]);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });
  it("hides Forget for an older native module without its safe removal port", async () => {
    mocks.native.removeManualConnection = undefined;
    expect((await setup()).forgetConnection).toBeUndefined();
  });

  it("adopts capable native document without clearing it and completes only its bound viewer", async () => {
    const appAttemptId = "a".repeat(32),
      documentId = "d".repeat(32),
      attemptId = "h".repeat(32);
    let document = { appAttemptId, documentId };
    const prompt = vi.fn(),
      launch = vi.fn(async () => {}),
      complete = vi.fn(async () => {}),
      retire = vi.fn((_id: string, raw: string) => {
        const old = JSON.parse(raw);
        if (old.appAttemptId === document?.appAttemptId && old.documentId === document?.documentId)
          document = undefined as never;
      });
    Object.assign(mocks.native, {
      authPrompt: prompt,
      authLaunch: launch,
      authComplete: complete,
      authRetire: retire,
    });
    mocks.request.mockImplementation(async (_offer, input) => {
      if (input.type === "lyre.preview.auth.status")
        return { type: "lyre.preview.auth.status", state: "idle", previewAuthentication: true };
      if (input.type === "lyre.preview.auth.begin")
        return {
          type: "lyre.preview.auth.status",
          state: "pending",
          previewAuthentication: true,
          attemptId,
          appAttemptId,
          launchUrl: "https://auth.example.com/start",
          hostname: "auth.example.com",
          providerLabel: "Google",
          remainingMs: 30000,
        };
      if (input.type === "lyre.preview.auth.complete")
        return {
          type: "lyre.preview.auth.status",
          state: "returned",
          previewAuthentication: true,
          signal: {
            version: 1,
            appAttemptId,
            documentId,
            outcome: "returned",
            completion: { mode: "event", path: "/complete" },
            deadline: { issuedAt: 1, expiresAt: 30001 },
          },
        };
      if (input.type === "lyre.preview.status") return { active: true };
      return { token: "lease", expiresAt: Date.now() + 120000 };
    });
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({
      type: "authIntent",
      viewerId: "wrong",
      data: JSON.stringify({ providerId: "google", ...document }),
    });
    expect(prompt).not.toHaveBeenCalled();
    mocks.listener!({
      type: "authIntent",
      viewerId: "viewer",
      data: JSON.stringify({ providerId: "google", ...document }),
    });
    await vi.waitFor(() => expect(hasPromptPhase(prompt.mock.calls, "ready")).toBe(true));
    expect(retire).not.toHaveBeenCalled();
    expect(document).toEqual({ appAttemptId, documentId });
    mocks.listener!({ type: "authContinue", viewerId: "viewer", streamId: attemptId });
    await vi.waitFor(() => expect(launch).toHaveBeenCalledTimes(1));
    mocks.listener!({ type: "authReturn", viewerId: "viewer", streamId: attemptId });
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    expect(mocks.request).toHaveBeenCalledWith(record.offer, {
      type: "lyre.preview.auth.begin",
      credential: "private-grant",
      token: "lease",
      intent: { providerId: "google", appAttemptId },
    });
    expect(mocks.request).toHaveBeenCalledWith(record.offer, {
      type: "lyre.preview.status",
      credential: "private-grant",
      token: "lease",
    });
    await bridge.close({ viewerId: "viewer" });
    expect(retire).toHaveBeenCalledWith(
      "viewer",
      JSON.stringify({ documentId, appAttemptId, attemptId }),
    );
  });

  it("retires system-browser cancellation while suspended and notifies only after genuine same-lease resume", async () => {
    const appAttemptId = "a".repeat(32),
      documentId = "d".repeat(32),
      attemptId = "h".repeat(32);
    const prompt = vi.fn(),
      launch = vi.fn(async () => {}),
      complete = vi.fn(async (_id: string, _raw: string) => {}),
      retire = vi.fn();
    Object.assign(mocks.native, {
      authPrompt: prompt,
      authLaunch: launch,
      authComplete: complete,
      authRetire: retire,
    });
    mocks.request.mockImplementation(async (_offer, input) => {
      if (input.type === "lyre.preview.auth.status")
        return { type: "lyre.preview.auth.status", state: "idle", previewAuthentication: true };
      if (input.type === "lyre.preview.auth.begin")
        return {
          type: "lyre.preview.auth.status",
          state: "pending",
          previewAuthentication: true,
          attemptId,
          appAttemptId,
          launchUrl: "https://auth.example.com/start",
          hostname: "auth.example.com",
          providerLabel: "Google",
          remainingMs: 30000,
        };
      if (input.type === "lyre.preview.auth.cancel")
        return {
          type: "lyre.preview.auth.status",
          state: "cancelled",
          previewAuthentication: true,
          signal: {
            version: 1,
            appAttemptId,
            outcome: "cancelled",
            completion: { mode: "event", path: "/complete" },
            deadline: { issuedAt: 1, expiresAt: 30001 },
          },
        };
      if (input.type === "lyre.preview.status") return { active: true };
      return { token: "lease", expiresAt: Date.now() + 120000 };
    });
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({
      type: "authIntent",
      viewerId: "viewer",
      data: JSON.stringify({ providerId: "google", documentId, appAttemptId }),
    });
    await vi.waitFor(() => expect(hasPromptPhase(prompt.mock.calls, "ready")).toBe(true));
    mocks.listener!({ type: "authContinue", viewerId: "viewer", streamId: attemptId });
    await vi.waitFor(() => expect(launch).toHaveBeenCalledTimes(1));
    mocks.listener!({ type: "authSuspended", viewerId: "viewer", streamId: "1" });
    mocks.listener!({ type: "authCancel", viewerId: "wrong", streamId: attemptId });
    expect(retire).not.toHaveBeenCalled();
    mocks.listener!({ type: "authCancel", viewerId: "viewer", streamId: attemptId });
    expect(retire).toHaveBeenCalledWith(
      "viewer",
      JSON.stringify({ documentId, appAttemptId, attemptId, cancelledNotification: true }),
    );
    await vi.waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(record.offer, {
        type: "lyre.preview.auth.cancel",
        credential: "private-grant",
        token: "lease",
        attemptId,
      }),
    );
    expect(complete).not.toHaveBeenCalled();
    mocks.listener!({ type: "authReturn", viewerId: "viewer", streamId: attemptId });
    // A forged/unordered authorized hint cannot bypass the still-suspended owner.
    mocks.listener!({ type: "authAuthorized", viewerId: "wrong", streamId: "" });
    expect(complete).not.toHaveBeenCalled();
    mocks.exchange.mockResolvedValue({ active: true });
    mocks.listener!({ type: "authResume", viewerId: "viewer", streamId: "1" });
    await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 1));
    mocks.listener!({ type: "authAuthorized", viewerId: "viewer", streamId: "" });
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    expect(JSON.parse(complete.mock.calls[0]![1]).signal.outcome).toBe("cancelled");
    expect(
      mocks.request.mock.calls.some(([, input]) => input.type === "lyre.preview.auth.complete"),
    ).toBe(false);
    expect(mocks.request).toHaveBeenCalledWith(record.offer, {
      type: "lyre.preview.status",
      credential: "private-grant",
      token: "lease",
    });
    mocks.listener!({ type: "authReturn", viewerId: "viewer", streamId: attemptId });
    mocks.listener!({ type: "authContinue", viewerId: "viewer", streamId: attemptId });
    await bridge.close({ viewerId: "viewer" });
    expect(launch).toHaveBeenCalledTimes(1);
  });

  const invitation = {
    code: "private-invitation",
    offer: record.offer,
  };
  const enrolled = { id: "new-app", label: "App", credential: "issued-grant" };

  it("saves only a validated host enrollment response", async () => {
    mocks.exchange.mockResolvedValue(enrolled);
    const bridge = await setup();
    await expect(bridge.enroll(invitation)).resolves.toEqual({
      connectionId: "new-app",
      label: "App",
    });
    expect(JSON.parse(mocks.native.saveConnection.mock.calls[0]![0] as string)).toEqual({
      connectionId: "new-app",
      label: "App",
      credential: "issued-grant",
      offer: record.offer,
    });
  });

  it.each([
    {
      stage: "transport-open",
      setup: () => mocks.openChannel.mockRejectedValue(new Error("PREVIEW_CONNECTION_TIMEOUT")),
      code: "PREVIEW_CONNECTION_TIMEOUT",
    },
    {
      stage: "host-exchange",
      setup: () => mocks.exchange.mockRejectedValue(new Error("PREVIEW_DISCONNECTED")),
      code: "PREVIEW_DISCONNECTED",
    },
    {
      stage: "identity-proof",
      setup: () =>
        mocks.identityRequest.mockRejectedValue(new Error("PAIRING_IDENTITY_STORAGE_UNAVAILABLE")),
      code: "PAIRING_IDENTITY_STORAGE_UNAVAILABLE",
    },
    {
      stage: "response-validate",
      setup: () => mocks.exchange.mockResolvedValue({ credential: "missing-id" }),
      code: "PREVIEW_RESPONSE_INVALID",
    },
    {
      stage: "local-save",
      setup: () => {
        mocks.exchange.mockResolvedValue(enrolled);
        mocks.native.saveConnection.mockRejectedValue(new Error("private storage detail"));
      },
      code: "PREVIEW_STORAGE_WRITE_FAILED",
    },
  ] as const)(
    "reports $stage without leaking a raw error",
    async ({ stage, setup: fail, code }) => {
      fail();
      const bridge = await setup();
      const error = await bridge.enroll(invitation).then(
        () => null,
        (reason: unknown) => reason,
      );
      expect(error).toMatchObject({ stage, code });
      expect(String(error)).not.toContain("private storage detail");
    },
  );

  it("shows activity only for the admitted developer workspace and never app-only viewers", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "preview" };
    await bridge.open({ connectionId: "", browserId: "", remote });
    const activity = { serverId: "host", workspaceId: "workspace", state: "working" as const };
    bridge.updateQuickAccess!({ projects: [], activity });
    expect(mocks.native.updateQuickAccess).toHaveBeenLastCalledWith(
      "viewer",
      JSON.stringify({ projects: [], activity }),
    );
    for (const foreign of [
      { ...activity, workspaceId: "other" },
      { ...activity, serverId: "other" },
    ]) {
      bridge.updateQuickAccess!({ projects: [], activity: foreign });
      expect(mocks.native.updateQuickAccess).toHaveBeenLastCalledWith(
        "viewer",
        JSON.stringify({ projects: [] }),
      );
    }
    await bridge.close({ viewerId: "viewer" });
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.native.updateQuickAccess.mockClear();
    bridge.updateQuickAccess!({ projects: [], activity });
    expect(mocks.native.updateQuickAccess).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("uses the secure remote identity and binds open/status/close to the selected target", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "preview" };
    await bridge.open({ connectionId: "", browserId: "", remote });
    expect(mocks.native.readConnections).not.toHaveBeenCalled();
    expect(mocks.request).toHaveBeenCalledWith(record.offer, {
      type: "lyre.preview.open",
      credential: record.credential,
      remote: { workspaceId: "workspace", scriptName: "preview" },
    });
    mocks.exchange.mockResolvedValue({ active: true });
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.exchange).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: "lyre.preview.status",
        remote: { workspaceId: "workspace", scriptName: "preview" },
      }),
    );
    await mocks.cleanup!("different-host");
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await mocks.cleanup!("host");
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_IDENTITY_CHANGED");
    expect(mocks.request).toHaveBeenLastCalledWith(
      record.offer,
      expect.objectContaining({
        type: "lyre.preview.close",
        remote: { workspaceId: "workspace", scriptName: "preview" },
      }),
    );
    vi.useRealTimers();
  });

  it("does not resume from an older status response after a second suspension", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const status = deferred<unknown>();
    mocks.exchange.mockReturnValueOnce(status.promise);
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    mocks.listener!({ type: "suspended", viewerId: "viewer", streamId: "3" });
    status.resolve({ active: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("serializes resume requests and checks only the latest queued generation afresh", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const first = deferred<unknown>();
    mocks.exchange.mockReturnValueOnce(first.promise).mockResolvedValue({ active: true });
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    await Promise.resolve();
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "4" });
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "6" });
    expect(mocks.openChannel).toHaveBeenCalledTimes(1);
    first.resolve({ active: true });
    await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 6));
    // Each authenticated status now opens a separate idle-status channel.
    expect(mocks.openChannel).toHaveBeenCalledTimes(4);
    expect(mocks.native.resumeViewer).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
  });

  it("requires authenticated status before native resume and maps revoked admission", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockResolvedValueOnce({ active: true });
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 2));
    mocks.exchange.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_REVOKED"));
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "4" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_REVOKED"),
    );
  });

  it.each([false, true])(
    "reauthorizes a lost lease on the same target before resuming (remote: %s)",
    async (remote) => {
      const bridge = await setup();
      const target = { workspaceId: "workspace", scriptName: "preview" };
      await bridge.open({
        connectionId: "connection",
        browserId: "",
        ...(remote ? { remote: { serverId: "host", ...target } } : {}),
      });
      const renewed = deferred<unknown>();
      mocks.exchange
        .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"))
        .mockReturnValueOnce(renewed.promise)
        .mockResolvedValueOnce({ active: true });
      mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "2" });
      await vi.waitFor(() => expect(mocks.exchange).toHaveBeenCalledTimes(2));
      expect(mocks.exchange.mock.calls[1][1]).toEqual({
        type: "lyre.preview.open",
        credential: record.credential,
        ...(remote ? { remote: target } : {}),
      });
      expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
      renewed.resolve({ token: "fresh-lease", expiresAt: Date.now() + 300000 });
      await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 2));
      expect(mocks.exchange.mock.calls[2][1]).toEqual({
        type: "lyre.preview.status",
        credential: record.credential,
        token: "fresh-lease",
        ...(remote ? { remote: target } : {}),
      });
      expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
      expect(mocks.native.closeViewer).not.toHaveBeenCalled();
      await bridge.close({ viewerId: "viewer" });
    },
  );

  it("denies revoked-grant recovery and saved reopening without resuming stale content", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_DENIED"),
    );
    expect(mocks.exchange).toHaveBeenCalledTimes(2);
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    mocks.request.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
    await expect(bridge.open({ connectionId: "connection", browserId: "" })).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
  });

  it("waits for native suspension before replacing a denied foreground lease", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(
      mocks.exchange.mock.calls.every(([, request]) => request.type === "lyre.preview.status"),
    ).toBe(true);
    expect(mocks.native.statusFresh).not.toHaveBeenCalled();
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
    vi.useRealTimers();
  });

  it("releases a renewed lease that arrives after closure", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const renewed = deferred<unknown>();
    mocks.exchange
      .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"))
      .mockReturnValueOnce(renewed.promise);
    mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() => expect(mocks.exchange).toHaveBeenCalledTimes(2));
    await bridge.close({ viewerId: "viewer" });
    renewed.resolve({ token: "late-lease", expiresAt: Date.now() + 300000 });
    await vi.waitFor(() =>
      expect(mocks.request).toHaveBeenLastCalledWith(record.offer, {
        type: "lyre.preview.close",
        credential: record.credential,
        token: "late-lease",
      }),
    );
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
  });

  it("does not extend the original viewer expiry during recovery", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange
      .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"))
      .mockResolvedValueOnce({ token: "fresh-lease", expiresAt: Date.now() + 300000 })
      .mockResolvedValueOnce({ active: true });
    mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "2" });
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 2);
    await vi.advanceTimersByTimeAsync(120000);
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_SESSION_EXPIRED");
    vi.useRealTimers();
  });

  it("closes an open stream immediately on explicit authenticated revocation", async () => {
    let receive!: (data: string | ArrayBuffer) => void;
    const channel = {
      send: vi.fn(),
      close: vi.fn(),
      closed: vi.fn(),
      message: (fn: typeof receive) => {
        receive = fn;
      },
    };
    mocks.openChannel.mockResolvedValue(channel);
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "stream" });
    await vi.waitFor(() => expect(mocks.native.startStream).toHaveBeenCalledWith("stream"));
    receive(JSON.stringify({ type: "lyre.preview.revoked" }));
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_REVOKED");
    expect(mocks.native.closeStream).toHaveBeenCalledWith("stream");
    mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "2" });
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    expect(mocks.exchange).toHaveBeenCalledTimes(1);
  });

  it("does not resume a renewed lease when its fresh status is denied", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange
      .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"))
      .mockResolvedValueOnce({ token: "renewed", expiresAt: Date.now() + 300000 })
      .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_DENIED"),
    );
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    expect(mocks.exchange).toHaveBeenCalledTimes(3);
  });

  it("retries a transient status failure without replacing the viewer", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"));
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    mocks.exchange.mockResolvedValue({ active: true });
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.native.statusFresh).toHaveBeenCalledWith("viewer", 1);
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
    vi.useRealTimers();
  });

  it("shows the host deadline without activity and sends explicit Keep running on the current lease", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const deadline = Date.now() + 30000;
    mocks.exchange
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce({ active: true, appRunning: true, idleDeadlineAt: deadline });
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.waitFor(() =>
      expect(mocks.native.updateIdleDeadline).toHaveBeenCalledWith("viewer", deadline),
    );
    expect(
      mocks.request.mock.calls.some(([, value]) => value.type === "lyre.preview.activity"),
    ).toBe(false);
    const extended = deadline + 300000;
    mocks.request.mockResolvedValueOnce({ active: true, idleDeadlineAt: extended });
    mocks.listener!({ type: "keepRunning", viewerId: "viewer", streamId: "" });
    await vi.waitFor(() =>
      expect(mocks.native.updateIdleDeadline).toHaveBeenCalledWith("viewer", extended),
    );
    expect(mocks.request).toHaveBeenCalledWith(record.offer, {
      type: "lyre.preview.keep-running",
      credential: record.credential,
      token: "lease",
    });
    await bridge.close({ viewerId: "viewer" });
  });

  it("reports interaction only for the current private viewer and disposes the listener", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const interaction = vi.fn();
    const unsubscribe = bridge.onViewerInteraction!(interaction);
    mocks.listener!({ type: "interaction", viewerId: "retired", streamId: "" });
    expect(interaction).not.toHaveBeenCalled();
    mocks.listener!({ type: "interaction", viewerId: "viewer", streamId: "" });
    expect(interaction).toHaveBeenCalledExactlyOnceWith("viewer");
    unsubscribe();
    mocks.listener!({ type: "interaction", viewerId: "viewer", streamId: "" });
    expect(interaction).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
  });

  it("closes a Relay phone preview after thirty idle minutes", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    mocks.selectedOffer = record.offer;
    mocks.request.mockResolvedValue({ token: "lease", expiresAt: Date.now() + 3 * 60 * 60_000 });
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: {
        serverId: "host",
        workspaceId: "workspace",
        scriptName: "preview",
      },
    });
    await vi.advanceTimersByTimeAsync(30 * 60_000 - 1);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.native.closeViewer).toHaveBeenCalledExactlyOnceWith(
      "viewer",
      "PREVIEW_VIEWER_CLOSED",
    );
    expect(mocks.request).toHaveBeenCalledWith(
      record.offer,
      expect.objectContaining({ type: "lyre.preview.close", token: "lease" }),
    );
  });

  it("extends native previews only on their interaction and disposes the idle clock on close", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    mocks.selectedOffer = record.offer;
    mocks.request.mockResolvedValue({ token: "lease", expiresAt: Date.now() + 3 * 60 * 60_000 });
    await bridge.open({ connectionId: "connection", browserId: "" });
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    mocks.listener!({ type: "interaction", viewerId: "retired", streamId: "" });
    mocks.listener!({ type: "interaction", viewerId: "viewer", streamId: "" });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(25 * 60_000 - 1);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.native.closeViewer).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(mocks.native.closeViewer).toHaveBeenCalledTimes(1);
  });

  it("closes an overdue phone preview before resuming suspended native timers", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    mocks.selectedOffer = record.offer;
    const openedAt = Date.now();
    mocks.request.mockResolvedValue({ token: "lease", expiresAt: openedAt + 3 * 60 * 60_000 });
    await bridge.open({ connectionId: "connection", browserId: "" });
    vi.setSystemTime(openedAt + 30 * 60_000 + 1);
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "1" });
    expect(mocks.native.closeViewer).toHaveBeenCalledExactlyOnceWith(
      "viewer",
      "PREVIEW_VIEWER_CLOSED",
    );
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
  });

  it("selected Local preview still expires its security lease before inactivity", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    const pinned = {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    };
    mocks.selectedOffer = pinned;
    const openedAt = Date.now();
    mocks.request.mockResolvedValue({ token: "lease", expiresAt: openedAt + 60 * 60_000 });
    await bridge.open({ connectionId: "connection", browserId: "" });
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    expect(await bridge.state({ viewerId: "viewer" })).toMatchObject({ inactivityRoute: "local" });
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(mocks.native.closeViewer).toHaveBeenCalledExactlyOnceWith(
      "viewer",
      "PREVIEW_SESSION_EXPIRED",
    );
    expect(mocks.request).toHaveBeenCalledWith(
      pinned,
      expect.objectContaining({ type: "lyre.preview.close", token: "lease" }),
    );
  });

  it("keeps a direct Local phone preview open by default", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    const pinned = {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    };
    mocks.selectedOffer = pinned;
    mocks.request.mockResolvedValue({ token: "lease", expiresAt: Date.now() + 3 * 60 * 60_000 });
    await bridge.open({ connectionId: "connection", browserId: "" });
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000 + 1);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("closes a direct Local phone preview after a saved two hour limit", async () => {
    const bridge = await setup();
    vi.useFakeTimers();
    const pinned = {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    };
    mocks.selectedOffer = pinned;
    mocks.request.mockResolvedValue({
      token: "lease",
      expiresAt: Date.now() + 3 * 60 * 60_000,
      idleSettings: { localMinutes: 120, relayMinutes: 30 },
    });
    await bridge.open({ connectionId: "connection", browserId: "" });
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000 - 1);
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.native.closeViewer).toHaveBeenCalledExactlyOnceWith(
      "viewer",
      "PREVIEW_VIEWER_CLOSED",
    );
    expect(mocks.request).toHaveBeenCalledWith(
      pinned,
      expect.objectContaining({ type: "lyre.preview.close", token: "lease" }),
    );
  });

  it("closes a connected native viewer when the host reports its app stopped", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce({ active: true, appRunning: false });
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_APP_STOPPED"),
    );
  });

  it("keeps the native viewer open when automatic app stop fails", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const deadline = Date.now() - 1000;
    mocks.exchange.mockResolvedValueOnce({ active: true }).mockResolvedValueOnce({
      active: true,
      appRunning: true,
      idleDeadlineAt: deadline,
      idleStopFailed: true,
    });
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.waitFor(() =>
      expect(mocks.native.reportIdleStopFailed).toHaveBeenCalledWith("viewer"),
    );
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("reports a denied Keep running request to the exact native viewer", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.request.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "keepRunning", viewerId: "viewer", streamId: "" });
    await vi.waitFor(() =>
      expect(mocks.native.idleKeepRunningFailed).toHaveBeenCalledWith("viewer"),
    );
    await bridge.close({ viewerId: "viewer" });
  });

  it("closes immediately when a status retry receives revocation", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"));
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.advanceTimersByTimeAsync(0);
    mocks.exchange.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_REVOKED"));
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_REVOKED");
    expect(mocks.native.statusFresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.openChannel).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("cancels a pending status retry when the viewer closes", async () => {
    vi.useFakeTimers();
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"));
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.advanceTimersByTimeAsync(0);
    await bridge.close({ viewerId: "viewer" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.openChannel).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("denies concurrent open before storage resolves", async () => {
    const storage = deferred<string>();
    mocks.native.readConnections.mockReturnValue(storage.promise);
    const bridge = await setup();
    const pending = bridge.open({ connectionId: "connection", browserId: "first" });
    await expect(bridge.open({ connectionId: "connection", browserId: "second" })).rejects.toThrow(
      "PREVIEW_VIEWER_BUSY",
    );
    storage.resolve(JSON.stringify([record]));
    await pending;
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
  });
  it("releases a late lease after cancellation without opening the native viewer", async () => {
    const lease = deferred<unknown>();
    mocks.request.mockReturnValueOnce(lease.promise);
    const bridge = await setup();
    const pending = bridge.open({ connectionId: "connection", browserId: "first" });
    await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
    await bridge.close({ viewerId: "cancel-pending" });
    lease.resolve({ token: "lease", expiresAt: Date.now() + 120000 });
    await expect(pending).rejects.toThrow("PREVIEW_VIEWER_CLOSED");
    expect(mocks.native.openViewer).not.toHaveBeenCalled();
    expect(mocks.request).toHaveBeenLastCalledWith(record.offer, {
      type: "lyre.preview.close",
      credential: record.credential,
      token: "lease",
    });
  });
  it.each([undefined, "host"])(
    "closeActive(%s) retires a pending lease without presenting native media",
    async (serverId) => {
      const lease = deferred<unknown>();
      mocks.request.mockReturnValueOnce(lease.promise);
      const bridge = await setup();
      const pending = bridge.open({ connectionId: "connection", browserId: "first" });
      await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
      await bridge.closeActive!(serverId ? { serverId } : undefined);
      lease.resolve({ token: "lease", expiresAt: Date.now() + 120000 });
      await expect(pending).rejects.toThrow("PREVIEW_VIEWER_CLOSED");
      expect(mocks.native.openViewer).not.toHaveBeenCalled();
      expect(mocks.request).toHaveBeenLastCalledWith(record.offer, {
        type: "lyre.preview.close",
        credential: record.credential,
        token: "lease",
      });
    },
  );
  it("a scoped closeActive preserves an unrelated pending viewer", async () => {
    const lease = deferred<unknown>();
    mocks.request.mockReturnValueOnce(lease.promise);
    const bridge = await setup();
    const pending = bridge.open({ connectionId: "connection", browserId: "first" });
    await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
    await bridge.closeActive!({ serverId: "another-host" });
    lease.resolve({ token: "lease", expiresAt: Date.now() + 120000 });
    await pending;
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    await bridge.closeActive!();
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_VIEWER_CLOSED");
  });
  it("serializes destination writes and returns credit only after each native socket write", async () => {
    let receive!: (data: ArrayBuffer) => void;
    const channel = {
      send: vi.fn().mockResolvedValue(undefined),
      close: vi.fn(),
      message: vi.fn((fn) => {
        receive = fn;
      }),
      closed: vi.fn(),
    };
    mocks.openChannel.mockResolvedValue(channel);
    const first = deferred<void>();
    mocks.native.writeStream.mockReturnValueOnce(first.promise);
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "browser" });
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "stream" });
    await vi.waitFor(() => expect(mocks.native.startStream).toHaveBeenCalledWith("stream"));
    receive(new Uint8Array([1, 2]).buffer);
    receive(new Uint8Array([3]).buffer);
    await vi.waitFor(() => expect(mocks.native.writeStream).toHaveBeenCalledTimes(1));
    expect(channel.send).not.toHaveBeenCalled();
    first.resolve();
    await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(2));
    expect(mocks.native.writeStream.mock.calls.map((args) => args[1])).toEqual(["AQI=", "Aw=="]);
    expect(channel.send.mock.calls.map((args) => JSON.parse(args[0]).bytes)).toEqual([2, 1]);
    await bridge.close({ viewerId: "viewer" });
  });
  async function openWithStream() {
    const channel = { send: vi.fn(), close: vi.fn(), message: vi.fn(), closed: vi.fn() };
    mocks.openChannel.mockResolvedValue(channel);
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "stream" });
    await vi.waitFor(() => expect(mocks.native.startStream).toHaveBeenCalledWith("stream"));
    return { bridge, channel };
  }

  function exchangedTypes(): string[] {
    return mocks.exchange.mock.calls.map(([, request]) => request.type);
  }

  it("keeps a held viewer through a drop and resumes it only after fresh authorization", async () => {
    const { bridge, channel } = await openWithStream();
    expect(mocks.native.allowContactHold).toHaveBeenCalledExactlyOnceWith("viewer");
    vi.useFakeTimers();
    mocks.exchange.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
    mocks.listener!({ type: "hold", viewerId: "viewer", streamId: "2" });
    expect(channel.close).toHaveBeenCalled();
    expect(mocks.native.closeStream).toHaveBeenCalledWith("stream");
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "during-hold" });
    expect(mocks.native.closeStream).toHaveBeenCalledWith("during-hold");
    await vi.advanceTimersByTimeAsync(2000);
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    mocks.exchange.mockResolvedValue({ active: true });
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 2);
    expect(mocks.native.accessDenied).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("closes a held viewer on access denial without asking for another lease", async () => {
    const { channel } = await openWithStream();
    mocks.exchange.mockClear();
    mocks.exchange.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "hold", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_DENIED"),
    );
    expect(channel.close).toHaveBeenCalled();
    expect(exchangedTypes()).toEqual(["lyre.preview.status"]);
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
  });

  it.each(["PREVIEW_PAID_REQUIRED", "PREVIEW_SOURCE_CHANGED", "PREVIEW_ACCESS_REVOKED"])(
    "does not treat %s as a drop, even from a superseded resume",
    async (code) => {
      await openWithStream();
      let reject!: (error: Error) => void;
      mocks.exchange.mockReturnValueOnce(
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
      );
      mocks.listener!({ type: "hold", viewerId: "viewer", streamId: "2" });
      await Promise.resolve();
      mocks.listener!({ type: "suspended", viewerId: "viewer", streamId: "3" });
      reject(new Error(code));
      await vi.waitFor(() => expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", code));
      expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    },
  );

  it("treats a revocation sent in place of a status reply as final", async () => {
    await openWithStream();
    mocks.exchange.mockResolvedValue({ type: "lyre.preview.revoked" });
    mocks.listener!({ type: "hold", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_REVOKED"),
    );
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
  });

  it("tells the native viewer about a foreground denial before retrying", async () => {
    const { bridge } = await openWithStream();
    vi.useFakeTimers();
    mocks.exchange.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.native.accessDenied).toHaveBeenCalledWith("viewer");
    expect(mocks.native.statusFresh).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("withdraws device access before replacing a denied lease on resume", async () => {
    const { bridge } = await openWithStream();
    // Leaving ends a hold, so ordinary lease recovery applies again.
    mocks.exchange.mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"));
    mocks.listener!({ type: "hold", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() => expect(mocks.exchange).toHaveBeenCalledTimes(2));
    mocks.listener!({ type: "suspended", viewerId: "viewer", streamId: "3" });
    mocks.exchange
      .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"))
      .mockResolvedValueOnce({ token: "fresh-lease", expiresAt: Date.now() + 300000 })
      .mockResolvedValue({ active: true });
    mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "4" });
    await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 4));
    expect(mocks.native.accessDenied.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.native.resumeViewer.mock.invocationCallOrder[0],
    );
    await bridge.close({ viewerId: "viewer" });
  });

  it.each([
    ["PREVIEW_PAID_REQUIRED", "closes"],
    ["PREVIEW_ACCESS_DENIED", "reports"],
  ])("does not drop %s from a new stream admission", async (code, outcome) => {
    const { bridge } = await openWithStream();
    mocks.exchange.mockRejectedValueOnce(new Error(code));
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "second" });
    await vi.waitFor(() => expect(mocks.native.closeStream).toHaveBeenCalledWith("second"));
    if (outcome === "closes") expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", code);
    else {
      expect(mocks.native.accessDenied).toHaveBeenCalledWith("viewer");
      await bridge.close({ viewerId: "viewer" });
    }
  });

  it("treats an idle-status denial from a host that answered it as access denial", async () => {
    const { bridge } = await openWithStream();
    mocks.exchange
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce({ active: true, appRunning: true });
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await vi.waitFor(() => expect(mocks.native.statusFresh).toHaveBeenCalledWith("viewer", 1));
    mocks.exchange
      .mockResolvedValueOnce({ active: true })
      .mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() => expect(mocks.native.accessDenied).toHaveBeenCalledWith("viewer"));
    expect(mocks.native.statusFresh).not.toHaveBeenCalledWith("viewer", 2);
    await bridge.close({ viewerId: "viewer" });
  });

  it("closes an open account viewer when the host withdraws its grant", async () => {
    mocks.accountToken.mockResolvedValue("token");
    mocks.native.readConnections.mockResolvedValue(
      JSON.stringify([record, { ...record, connectionId: "account:app", credential: "derived" }]),
    );
    mocks.restore.mockImplementation(
      async (deps: { storeGrants(grants: unknown[], restoredHosts: string[]): Promise<void> }) => {
        await deps.storeGrants([], ["host"]);
        return { associated: [], grants: [], restoredHosts: ["host"], failures: [], code: null };
      },
    );
    const bridge = await setup();
    await bridge.open({ connectionId: "account:app", browserId: "" });
    mocks.exchange.mockReturnValue(new Promise(() => {}));
    mocks.listener!({ type: "hold", viewerId: "viewer", streamId: "2" });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_ACCESS_REVOKED"),
    );
  });

  it("drops stale streams on reconnect and waits for fresh authorization before resuming", async () => {
    const channel = { send: vi.fn(), close: vi.fn(), message: vi.fn(), closed: vi.fn() };
    mocks.openChannel.mockResolvedValue(channel);
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "stream" });
    await vi.waitFor(() => expect(mocks.native.startStream).toHaveBeenCalledWith("stream"));
    const status = deferred<unknown>();
    mocks.exchange.mockReturnValueOnce(status.promise);
    mocks.listener!({ type: "reconnect", viewerId: "viewer", streamId: "2" });
    expect(channel.close).toHaveBeenCalled();
    expect(mocks.native.closeStream).toHaveBeenCalledWith("stream");
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    status.resolve({ active: true });
    await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 2));
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
  });

  it("does not abort a healthy in-flight resume on a repeated native retry tick", async () => {
    const channel = { close: vi.fn() };
    mocks.openChannel.mockResolvedValue(channel);
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    const status = deferred<unknown>();
    mocks.exchange.mockReturnValueOnce(status.promise).mockResolvedValue({ active: true });
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    await Promise.resolve();
    mocks.listener!({ type: "resume", viewerId: "viewer", streamId: "2" });
    expect(channel.close).not.toHaveBeenCalled();
    status.resolve({ active: true });
    await vi.waitFor(() => expect(mocks.native.resumeViewer).toHaveBeenCalledWith("viewer", 2));
    await bridge.close({ viewerId: "viewer" });
  });

  it("refuses a negotiated channel without explicit ready", async () => {
    const channel = { send: vi.fn(), close: vi.fn(), message: vi.fn(), closed: vi.fn() };
    mocks.openChannel.mockResolvedValue(channel);
    mocks.exchange.mockResolvedValue({ flowControl: "credit-v1", receiveWindow: 262144 });
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "browser" });
    mocks.listener!({ type: "open", viewerId: "viewer", streamId: "stream" });
    await vi.waitFor(() => expect(channel.close).toHaveBeenCalled());
    expect(mocks.native.startStream).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("presents only the matching retained remote target without creating a second lease", async () => {
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "preview" };
    await bridge.open({ connectionId: "", browserId: "", remote });
    expect(await bridge.present!({ ...remote, workspaceId: "other" })).toBe(false);
    expect(mocks.native.presentViewer).not.toHaveBeenCalled();
    expect(await bridge.present!(remote)).toBe(true);
    expect(mocks.native.presentViewer).toHaveBeenCalledWith("viewer", -1);
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
    expect(await bridge.present!(remote)).toBe(false);
  });

  it("routes native workspace tools only for the admitted remote workspace", async () => {
    const bridge = await setup();
    const listener = vi.fn();
    const unsubscribe = bridge.onWorkspaceRequest!(listener);
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "tools" });
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "library" });
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "agent" });
    expect(listener).not.toHaveBeenCalled();
    expect(mocks.native.openViewer).toHaveBeenLastCalledWith(
      "viewer",
      "App",
      expect.any(Number),
      false,
      false,
    );
    await bridge.close({ viewerId: "viewer" });
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: { serverId: "host", workspaceId: "workspace", scriptName: "preview" },
    });
    expect(mocks.native.openViewer).toHaveBeenLastCalledWith(
      "viewer",
      "App",
      expect.any(Number),
      true,
      false,
    );
    mocks.listener!({ type: "workspace", viewerId: "wrong-viewer", streamId: "tools" });
    mocks.listener!({ type: "workspace", viewerId: "wrong-viewer", streamId: "library" });
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "execute" });
    expect(listener).not.toHaveBeenCalled();
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "tools" });
    expect(listener).toHaveBeenCalledWith({
      serverId: "host",
      workspaceId: "workspace",
      action: "tools",
      expanded: false,
    });
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "library", data: "false" });
    expect(listener).toHaveBeenLastCalledWith({
      serverId: "host",
      workspaceId: "workspace",
      action: "library",
      expanded: false,
    });
    unsubscribe();
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "agent" });
    expect(listener).toHaveBeenCalledTimes(2);
    await bridge.close({ viewerId: "viewer" });
  });

  it("reopens a saved app-only connection by presenting its retained viewer", async () => {
    const bridge = await setup();
    const first = await bridge.open({ connectionId: "connection", browserId: "" });
    const second = await bridge.open({ connectionId: "connection", browserId: "" });
    expect(second).toEqual(first);
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    expect(mocks.native.presentViewer).toHaveBeenCalledWith("viewer", -1);
    await bridge.close({ viewerId: "viewer" });
  });

  it("an explicit developer preview selection closes the previous view and authorizes the new service", async () => {
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "desktop" };
    await bridge.open({ connectionId: "", browserId: "", remote });
    await expect(
      bridge.open({ connectionId: "", browserId: "", remote: { ...remote, scriptName: "mobile" } }),
    ).rejects.toThrow("PREVIEW_VIEWER_BUSY");
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: { ...remote, scriptName: "mobile" },
      replaceExisting: true,
    });
    expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_VIEWER_CLOSED");
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(2);
    expect(mocks.request).toHaveBeenLastCalledWith(
      record.offer,
      expect.objectContaining({
        type: "lyre.preview.open",
        remote: { workspaceId: "workspace", scriptName: "mobile" },
      }),
    );
    await bridge.close({ viewerId: "viewer" });
  });

  it("preview replacement does not displace an app-only viewer", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    await expect(
      bridge.open({
        connectionId: "",
        browserId: "",
        remote: { serverId: "host", workspaceId: "workspace", scriptName: "mobile" },
        replaceExisting: true,
      }),
    ).rejects.toThrow("PREVIEW_VIEWER_BUSY");
    expect(mocks.native.closeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("workspace swipe resumes the actual resident service only within its original host and workspace", async () => {
    const bridge = await setup();
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: { serverId: "host", workspaceId: "workspace", scriptName: "alternate-service" },
    });
    expect(
      await bridge.presentWorkspace!({ serverId: "other-host", workspaceId: "workspace" }),
    ).toBe(false);
    expect(
      await bridge.presentWorkspace!({ serverId: "host", workspaceId: "other-workspace" }),
    ).toBe(false);
    expect(mocks.native.presentViewer).not.toHaveBeenCalled();
    expect(await bridge.presentWorkspace!({ serverId: "host", workspaceId: "workspace" })).toBe(
      true,
    );
    expect(mocks.native.presentViewer).toHaveBeenCalledWith("viewer", -1);
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    await bridge.close({ viewerId: "viewer" });
  });

  it("requires explicit expansion and forwards restoration without creating another viewer", async () => {
    const bridge = await setup();
    const remote = { serverId: "host", workspaceId: "workspace", scriptName: "preview" };
    await bridge.open({ connectionId: "", browserId: "", remote, expanded: true });
    expect(mocks.native.openViewer).toHaveBeenLastCalledWith(
      "viewer",
      "App",
      expect.any(Number),
      true,
      true,
    );
    await bridge.presentWorkspace!({ serverId: "host", workspaceId: "workspace" });
    expect(mocks.native.presentViewer).toHaveBeenLastCalledWith("viewer", -1);
    await bridge.presentWorkspace!(
      { serverId: "host", workspaceId: "workspace" },
      { expanded: false },
    );
    expect(mocks.native.presentViewer).toHaveBeenLastCalledWith("viewer", 0);
    await bridge.present!(remote, { expanded: true });
    expect(mocks.native.presentViewer).toHaveBeenLastCalledWith("viewer", 1);
    expect(mocks.native.openViewer).toHaveBeenCalledTimes(1);
    expect(mocks.native.resumeViewer).not.toHaveBeenCalled();
    await bridge.close({ viewerId: "viewer" });
  });

  it("reports expanded presentation with a permitted workspace controls request", async () => {
    const bridge = await setup();
    const listener = vi.fn();
    const unsubscribe = bridge.onWorkspaceRequest!(listener);
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: { serverId: "host", workspaceId: "workspace", scriptName: "preview" },
    });
    mocks.listener!({ type: "workspace", viewerId: "viewer", streamId: "tools", data: "true" });
    expect(listener).toHaveBeenCalledWith({
      serverId: "host",
      workspaceId: "workspace",
      action: "tools",
      expanded: true,
    });
    unsubscribe();
    await bridge.close({ viewerId: "viewer" });
  });

  it("accepts bounded screenshot drafts only from an authorized developer viewer", async () => {
    const bridge = await setup();
    const listener = vi.fn();
    const unsubscribe = bridge.onWorkspaceRequest!(listener);
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: { serverId: "host", workspaceId: "workspace", scriptName: "preview" },
    });
    mocks.listener!({
      type: "workspace",
      viewerId: "viewer",
      streamId: "screenshot",
      data: "file:///private",
    });
    expect(listener).not.toHaveBeenCalled();
    const imageDataUrl = "data:image/jpeg;base64,aW1hZ2U=";
    mocks.listener!({
      type: "workspace",
      viewerId: "viewer",
      streamId: "screenshot",
      data: imageDataUrl,
    });
    expect(listener).toHaveBeenCalledWith({
      serverId: "host",
      workspaceId: "workspace",
      action: "screenshot",
      imageDataUrl,
      expanded: false,
    });
    await bridge.close({ viewerId: "viewer" });
    listener.mockClear();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({
      type: "workspace",
      viewerId: "viewer",
      streamId: "screenshot",
      data: imageDataUrl,
    });
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
    await bridge.close({ viewerId: "viewer" });
  });

  it("accepts an iOS tools capture only with bounded image data", async () => {
    const bridge = await setup();
    const listener = vi.fn();
    const unsubscribe = bridge.onWorkspaceRequest!(listener);
    await bridge.open({
      connectionId: "",
      browserId: "",
      remote: { serverId: "host", workspaceId: "workspace", scriptName: "preview" },
    });
    mocks.listener!({
      type: "workspace",
      viewerId: "viewer",
      streamId: "capture",
      data: "not-an-image",
    });
    expect(listener).not.toHaveBeenCalled();
    const imageDataUrl = "data:image/jpeg;base64,aW1hZ2U=";
    mocks.listener!({
      type: "workspace",
      viewerId: "viewer",
      streamId: "capture",
      data: imageDataUrl,
    });
    expect(listener).toHaveBeenCalledWith({
      serverId: "host",
      workspaceId: "workspace",
      action: "capture",
      imageDataUrl,
      expanded: false,
    });
    unsubscribe();
    await bridge.close({ viewerId: "viewer" });
  });

  it("forwards structured generated-app diagnostics without console text or URLs", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.request.mockResolvedValue({ accepted: 1 });
    mocks.listener!({
      type: "diagnostic",
      viewerId: "viewer",
      streamId: "",
      source: "generated-app",
      level: "error",
      code: "GENERATED_APP_CONSOLE_ERROR",
      line: 23,
      messageLength: 41,
      fingerprint: "c".repeat(64),
    });
    await vi.waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(record.offer, {
        type: "lyre.preview.diagnostics",
        credential: record.credential,
        entries: [
          expect.objectContaining({
            source: "generated-app",
            level: "error",
            code: "GENERATED_APP_CONSOLE_ERROR",
            line: 23,
            messageLength: 41,
            fingerprint: "c".repeat(64),
          }),
        ],
      }),
    );
    const report = mocks.request.mock.calls.find(
      ([, request]) => request.type === "lyre.preview.diagnostics",
    )?.[1];
    expect(report).not.toHaveProperty("entries.0.message");
    expect(report).not.toHaveProperty("entries.0.url");
    await bridge.close({ viewerId: "viewer" });
  });

  it("closes the viewer when the isolated process sends an unrecognized diagnostic", async () => {
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.listener!({
      type: "diagnostic",
      viewerId: "viewer",
      streamId: "",
      source: "generated-app",
      level: "error",
      code: "PAGE_SUPPLIED_CODE",
    });
    await vi.waitFor(() =>
      expect(mocks.native.closeViewer).toHaveBeenCalledWith("viewer", "PREVIEW_IPC_DENIED"),
    );
  });

  it("pins selected direct lease route for native status and close instead of reusing fallback offer", async () => {
    const offer = {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
      relay: { endpoint: "relay.example:443", useTls: true },
    };
    mocks.native.readConnections.mockResolvedValue(JSON.stringify([{ ...record, offer }]));
    const pinned = { ...offer, relay: undefined };
    mocks.selectedOffer = pinned;
    const bridge = await setup();
    await bridge.open({ connectionId: "connection", browserId: "" });
    mocks.exchange.mockResolvedValue({ active: true });
    mocks.listener!({ type: "status", viewerId: "viewer", streamId: "1" });
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.openChannel).toHaveBeenCalledWith(pinned, expect.any(AbortSignal));
    await bridge.close({ viewerId: "viewer" });
    expect(mocks.request).toHaveBeenLastCalledWith(
      pinned,
      expect.objectContaining({ type: "lyre.preview.close", token: "lease" }),
    );
  });
});
