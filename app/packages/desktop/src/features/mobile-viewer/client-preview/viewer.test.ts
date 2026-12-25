import { runInNewContext } from "node:vm";
import { PreviewGuestAuthentication } from "../preview-authentication/guest.js";
import { EventEmitter } from "node:events";
import http from "node:http";
import type { Socket } from "node:net";
import { Duplex } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import { session } from "electron";

const fixture = vi.hoisted(() => ({
  headers: null as
    | null
    | ((
        details: unknown,
        callback: (value: { requestHeaders: Record<string, string> }) => void,
      ) => void),
  beforeRequest: null as
    | null
    | ((details: unknown, callback: (value: { cancel: boolean }) => void) => void),
  status: "active",
  closeStream: null as ((code: number) => void) | null,
  expiresAt: 0,
  statusRequests: 0,
  statusSignal: null as AbortSignal | null,
  openDelay: null as Promise<void> | null,
  appRunning: undefined as boolean | undefined,
  streamFailure: false,
  owners: new Map<number, EventEmitter & { id: number; isDestroyed(): boolean }>(),
  dispatch: null as null | ((event: Record<string, unknown>, raw: unknown) => void),
  authentication: null as null | ((input: Record<string, unknown>) => unknown),
}));
vi.mock("electron", () => ({
  ipcMain: {
    on: (_name: string, fn: (event: Record<string, unknown>, raw: unknown) => void) => {
      fixture.dispatch = fn;
    },
    removeListener: () => {
      fixture.dispatch = null;
    },
  },
  session: {
    fromPartition: () => ({
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      webRequest: {
        onBeforeRequest(...args: unknown[]) {
          fixture.beforeRequest =
            typeof args.at(-1) === "function"
              ? (args.at(-1) as typeof fixture.beforeRequest)
              : null;
        },
        onBeforeSendHeaders(...args: unknown[]) {
          fixture.headers =
            typeof args.at(-1) === "function" ? (args.at(-1) as typeof fixture.headers) : null;
        },
      },
      clearStorageData: async () => {},
    }),
  },
  webContents: { fromId: (id: number) => fixture.owners.get(id) ?? null },
}));
const upgraded: Duplex[] = [];
vi.mock("./transport.js", () => ({
  previewRequestWithRoute: async (offer: unknown) => {
    await fixture.openDelay;
    return {
      response: { token: "lease", expiresAt: fixture.expiresAt },
      route: { kind: "relay", offer },
    };
  },
  previewRequest: async (_offer: unknown, input: { type: string }, signal?: AbortSignal) => {
    if (input.type.startsWith("amble.preview.auth.") && fixture.authentication)
      return fixture.authentication(input);
    if (input.type === "amble.preview.idle-status" && fixture.appRunning !== undefined)
      return { active: true, appRunning: fixture.appRunning };
    if (input.type === "amble.preview.status") {
      fixture.statusRequests++;
      fixture.statusSignal = signal ?? null;
      if (fixture.status === "pending")
        return new Promise((_resolve, reject) =>
          signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true }),
        );
      if (fixture.status === "failed") throw new Error("private transport detail");
      if (fixture.status === "unpaid")
        return { type: "amble.preview.denied", code: "PREVIEW_PAID_REQUIRED" };
      return fixture.status === "active"
        ? { active: true }
        : { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
    }
    if (input.type === "amble.preview.open") await fixture.openDelay;
    return { token: "lease", expiresAt: fixture.expiresAt };
  },
  previewStream: async (
    _offer: unknown,
    _credential: string,
    _token: string,
    onClose: (code: number) => void,
  ) => {
    if (fixture.streamFailure) throw new Error("app socket refused");
    fixture.closeStream = onClose;
    let first = true;
    const stream = new Duplex({
      read() {},
      write(chunk, _encoding, callback) {
        if (first) {
          first = false;
          if (/upgrade: websocket/i.test(chunk.toString())) {
            upgraded.push(stream);
            stream.push(
              Buffer.from(
                "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
              ),
            );
          } else {
            stream.push(
              Buffer.from("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok"),
            );
            stream.push(null);
          }
        } else stream.push(chunk);
        callback();
      },
    });
    Object.assign(stream, {
      setTimeout: () => stream,
      setNoDelay: () => stream,
      setKeepAlive: () => stream,
    });
    return stream;
  },
}));
import {
  openViewer,
  closeAllPreviewViewers,
  closeRemotePreviewViewers,
  previewViewerState,
  trackRemotePreviewResolution,
  isAppOriginRequest,
  shouldAllowGuestNavigation,
  shouldCancelFrameNavigation,
  movePrivatePreviewViewer,
  bindPrivatePreviewGuest,
  previewViewerAuthentication,
} from "./viewer.js";
test("private guest auth supplies its stored lease and fences owner/document replacement", async () => {
  const f = await open();
  const calls: Record<string, unknown>[] = [];
  const request = "a".repeat(32);
  let documentId = "d".repeat(32);
  fixture.authentication = (input) => {
    calls.push(input);
    return input.type === "amble.preview.auth.status"
      ? { type: "amble.preview.auth.status", state: "idle", previewAuthentication: true }
      : { type: "amble.preview.auth.status", state: "pending", attemptId: "h".repeat(32) };
  };
  const profile = session.fromPartition(f.viewer.partition);
  const guest = Object.assign(new EventEmitter(), {
    id: 74,
    session: profile,
    isDestroyed: () => false,
    setWindowOpenHandler: vi.fn(),
    getURL: () => f.viewer.url,
    getUserAgent: () => "Electron",
    setUserAgent: vi.fn(),
    executeJavaScript: vi.fn(async () => documentId),
    loadURL: vi.fn(async () => {}),
    close: vi.fn(),
  });
  const lookup = vi.spyOn(session, "fromPartition").mockReturnValue(profile);
  try {
    bindPrivatePreviewGuest(1, guest as never);
    const marker = `${f.viewer.url}/__amble/preview-auth/start?provider=google&request=${request}`;
    const preventDefault = vi.fn();
    guest.emit("will-navigate", { preventDefault }, marker);
    guest.emit("did-start-navigation", {}, marker, false, true);
    await expect(previewViewerAuthentication(2, f.viewer.viewerId, "status")).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect((await previewViewerAuthentication(1, f.viewer.viewerId, "status")).intent).toEqual({
      providerId: "google",
      appAttemptId: request,
    });
    await previewViewerAuthentication(1, f.viewer.viewerId, "begin", undefined, {
      providerId: "google",
      appAttemptId: request,
    });
    expect(calls.at(-1)).toMatchObject({
      credential: "credential",
      token: "lease",
      intent: { providerId: "google", appAttemptId: request },
    });
    guest.emit("did-start-navigation", {}, `${f.viewer.url}/next`, false, true);
    documentId = "e".repeat(32);
    await expect(
      previewViewerAuthentication(1, f.viewer.viewerId, "complete", "h".repeat(32)),
    ).rejects.toThrow("PREVIEW_AUTH_CHANGED");
    expect(calls.at(-1)).toMatchObject({
      type: "amble.preview.auth.cancel",
      attemptId: "h".repeat(32),
    });
    expect(guest.executeJavaScript).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledOnce();
    let release: ((value: unknown) => void) | undefined;
    fixture.authentication = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const pending = previewViewerAuthentication(1, f.viewer.viewerId, "status");
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    Object.assign(f.owner, { isDestroyed: () => false });
    fixture.owners.set(1, f.owner as never);
    const nextOwner = Object.assign(new EventEmitter(), { id: 2, isDestroyed: () => false });
    expect(movePrivatePreviewViewer(1, nextOwner as never, "browser")).toBeTypeOf("function");
    release!({ type: "amble.preview.auth.status", state: "idle", previewAuthentication: true });
    await expect(pending).rejects.toThrow("PREVIEW_AUTH_CHANGED");
  } finally {
    lookup.mockRestore();
    fixture.authentication = null;
  }
});
test("moves a private preview lease between window owners and can roll it back", async () => {
  fixture.status = "active";
  fixture.expiresAt = Date.now() + 10000;
  const source = Object.assign(new EventEmitter(), { id: 1, isDestroyed: () => false });
  const target = Object.assign(new EventEmitter(), { id: 2, isDestroyed: () => false });
  fixture.owners.set(1, source);
  fixture.owners.set(2, target);
  const opened = await openViewer(
    source as never,
    { offer: {} as never, credential: "credential" },
    "move-browser",
  );
  const rollback = movePrivatePreviewViewer(1, target as never, "move-browser");
  expect(rollback).toBeTypeOf("function");
  expect(previewViewerState(2, opened.viewerId).state).toBe("loading");
  source.emit("destroyed");
  expect(previewViewerState(2, opened.viewerId).state).toBe("loading");
  rollback?.();
  expect(previewViewerState(1, opened.viewerId).state).toBe("loading");
  target.emit("destroyed");
  expect(previewViewerState(1, opened.viewerId).state).toBe("loading");
});
test("retiring a host cancels offer resolution before a lease exists without retiring its sibling", () => {
  const first = trackRemotePreviewResolution("first");
  const second = trackRemotePreviewResolution("second");
  try {
    closeRemotePreviewViewers("first");
    expect(first.isCurrent()).toBe(false);
    expect(second.isCurrent()).toBe(true);
  } finally {
    first.dispose();
    second.dispose();
  }
});

const sockets: Socket[] = [];
test("failed replacement cancels pending old viewer even while saved credential is unchanged", async () => {
  let release!: () => void;
  fixture.openDelay = new Promise<void>((resolve) => {
    release = resolve;
  });
  fixture.expiresAt = Date.now() + 10000;
  const pending = openViewer(
    Object.assign(new EventEmitter(), { id: 1 }) as never,
    { offer: {} as never, credential: "unchanged-old-credential" },
    "pending-old",
    { workspaceId: "workspace", scriptName: "preview" },
    { serverId: "replacement-failed", isCurrent: () => true },
  );
  closeRemotePreviewViewers("replacement-failed");
  release();
  await expect(pending).rejects.toThrow("PREVIEW_REMOTE_AUTHORITY_REPLACED");
});
test("replacing one remote authority closes its viewer and preserves sibling and app-only viewers", async () => {
  fixture.status = "active";
  fixture.expiresAt = Date.now() + 10000;
  const owner = Object.assign(new EventEmitter(), { id: 1 });
  const connection = { offer: {} as never, credential: "credential" };
  const target = { workspaceId: "workspace", scriptName: "preview" };
  const retired = await openViewer(owner as never, connection, "retired", target, {
    serverId: "first",
    isCurrent: () => true,
  });
  const sibling = await openViewer(owner as never, connection, "sibling", target, {
    serverId: "second",
    isCurrent: () => true,
  });
  const appOnly = await openViewer(owner as never, connection, "app-only");
  closeRemotePreviewViewers("first");
  expect(previewViewerState(1, retired.viewerId).state).toBe("disconnected");
  expect(previewViewerState(1, sibling.viewerId).state).toBe("loading");
  expect(previewViewerState(1, appOnly.viewerId).state).toBe("loading");
});

test("a lease returned after authority replacement cannot become a viewer", async () => {
  fixture.status = "active";
  fixture.expiresAt = Date.now() + 10000;
  const owner = Object.assign(new EventEmitter(), { id: 1 });
  let checks = 0;
  await expect(
    openViewer(
      owner as never,
      { offer: {} as never, credential: "old" },
      "pending",
      { workspaceId: "workspace", scriptName: "preview" },
      { serverId: "first", isCurrent: () => ++checks === 1 },
    ),
  ).rejects.toThrow("PREVIEW_REMOTE_AUTHORITY_REPLACED");
  expect(checks).toBe(2);
});

afterEach(() => {
  fixture.openDelay = null;
  fixture.appRunning = undefined;
  fixture.streamFailure = false;
  for (const socket of sockets.splice(0)) socket.destroy();
  closeAllPreviewViewers();
  fixture.owners.clear();
  upgraded.splice(0);
});
async function open(duration = 10000) {
  fixture.status = "active";
  fixture.statusRequests = 0;
  fixture.expiresAt = Date.now() + duration;
  const owner = Object.assign(new EventEmitter(), { id: 1 });
  const viewer = await openViewer(
    owner as never,
    { offer: {} as never, credential: "credential" },
    "browser",
  );
  let headers: Record<string, string> = {};
  fixture.headers!(
    { requestHeaders: {}, webContentsId: null, resourceType: "mainFrame", url: `${viewer.url}/` },
    (value) => {
      headers = value.requestHeaders;
    },
  );
  const get = () =>
    new Promise<string>((resolve, reject) => {
      http
        .get(viewer.url, { headers }, (response) => {
          let text = "";
          response.on("data", (chunk) => (text += chunk));
          response.on("end", () => resolve(text));
        })
        .on("error", reject);
    });
  const upgrade = () =>
    new Promise<Socket>((resolve, reject) => {
      http
        .get(viewer.url, { headers: { ...headers, Connection: "Upgrade", Upgrade: "websocket" } })
        .on("upgrade", (_response, socket) => {
          sockets.push(socket);
          resolve(socket);
        })
        .on("error", reject);
    });
  expect(await get()).toBe("ok");
  return { owner, viewer, get, upgrade, state: () => previewViewerState(1, viewer.viewerId) };
}

test("ordinary upgraded stream EOF preserves the lease, HTTP and a sibling stream", async () => {
  const f = await open();
  const first = await f.upgrade();
  const sibling = await f.upgrade();
  first.resume();
  upgraded[0].push(null);
  await vi.waitFor(() => expect(first.destroyed).toBe(true));
  await vi.waitFor(() => expect(fixture.statusRequests).toBeGreaterThan(0), { timeout: 2500 });
  expect(f.state()).toEqual({ state: "ready", code: undefined, inactivityRoute: "relay" });
  expect(await f.get()).toBe("ok");
  const echo = new Promise<string>((resolve) =>
    sibling.once("data", (chunk) => resolve(chunk.toString())),
  );
  sibling.write("still alive");
  expect(await echo).toBe("still alive");
});

test("a stopped app socket retains lease polling and reports an app stop", async () => {
  const f = await open();
  fixture.appRunning = false;
  fixture.streamFailure = true;
  expect(await f.get()).toBe("PREVIEW_DISCONNECTED");
  await vi.waitFor(
    () => expect(f.state()).toMatchObject({ state: "disconnected", code: "PREVIEW_APP_STOPPED" }),
    { timeout: 2500 },
  );
  await expect(f.get()).rejects.toThrow();
});

test("an app socket failure still permits lease revocation to retire the viewer", async () => {
  const f = await open();
  fixture.streamFailure = true;
  expect(await f.get()).toBe("PREVIEW_DISCONNECTED");
  fixture.status = "revoked";
  await vi.waitFor(
    () =>
      expect(f.state()).toEqual({
        state: "revoked",
        code: "PREVIEW_ACCESS_REVOKED",
        inactivityRoute: "relay",
      }),
    { timeout: 2500 },
  );
  await expect(f.get()).rejects.toThrow();
});

test("revocation closes a guest's local media while retaining the specific denial state", async () => {
  const f = await open();
  let destroyed = false;
  const profile = session.fromPartition(f.viewer.partition);
  const guest = Object.assign(new EventEmitter(), {
    id: 73,
    session: profile,
    isDestroyed: () => destroyed,
    setWindowOpenHandler: vi.fn(),
    getURL: () => f.viewer.url,
    getUserAgent: () => "Electron",
    setUserAgent: vi.fn(),
    executeJavaScript: vi.fn(async () => "d".repeat(32)),
    loadURL: vi.fn(async () => undefined),
    close: vi.fn(() => {
      destroyed = true;
      guest.emit("destroyed");
    }),
  });
  fixture.owners.set(guest.id, guest);
  const lookup = vi.spyOn(session, "fromPartition").mockReturnValue(profile);
  try {
    bindPrivatePreviewGuest(1, guest as never);
  } finally {
    lookup.mockRestore();
  }
  fixture.status = "revoked";
  await vi.waitFor(() => expect(guest.close).toHaveBeenCalledOnce(), { timeout: 2500 });
  expect(f.state()).toEqual({
    state: "revoked",
    code: "PREVIEW_ACCESS_REVOKED",
    inactivityRoute: "relay",
  });
});

test("an app socket failure does not end a running app's authorized lease", async () => {
  const f = await open();
  fixture.appRunning = true;
  fixture.streamFailure = true;
  expect(await f.get()).toBe("PREVIEW_DISCONNECTED");
  await vi.waitFor(() => expect(fixture.statusRequests).toBeGreaterThan(0), { timeout: 2500 });
  expect(f.state()).toMatchObject({ state: "ready", code: undefined });
  fixture.streamFailure = false;
  expect(await f.get()).toBe("ok");
});

test("lease revocation closes active sockets without trusting normalized per-stream EOF", async () => {
  const f = await open();
  const socket = await f.upgrade();
  socket.resume();
  fixture.status = "revoked";
  await vi.waitFor(
    () =>
      expect(f.state()).toEqual({
        state: "revoked",
        code: "PREVIEW_ACCESS_REVOKED",
        inactivityRoute: "relay",
      }),
    { timeout: 2500 },
  );
  await vi.waitFor(() => expect(socket.destroyed).toBe(true));
  await expect(f.get()).rejects.toThrow();
});

test("repeated lease status failures keep the viewer before disconnecting it", async () => {
  const f = await open(60000);
  const socket = await f.upgrade();
  socket.resume();
  fixture.status = "failed";
  const baseline = fixture.statusRequests;
  // Transient failures are tolerated: the viewer stays ready while retrying.
  await vi.waitFor(() => expect(fixture.statusRequests).toBeGreaterThan(baseline), {
    timeout: 2500,
  });
  expect(f.state()).toEqual({ state: "ready", code: undefined, inactivityRoute: "relay" });
  await vi.waitFor(
    () =>
      expect(f.state()).toEqual({
        state: "disconnected",
        code: "PREVIEW_DISCONNECTED",
        inactivityRoute: "relay",
      }),
    { timeout: 9000 },
  );
  await vi.waitFor(() => expect(socket.destroyed).toBe(true));
  await expect(f.get()).rejects.toThrow();
  // The retry budget is bounded: no further status probes after disconnect.
  const done = fixture.statusRequests;
  await new Promise((resolve) => setTimeout(resolve, 2500));
  expect(fixture.statusRequests).toBe(done);
}, 15000);

test("a transient lease status failure recovers and resets the retry budget", async () => {
  const f = await open(60000);
  fixture.status = "failed";
  const baseline = fixture.statusRequests;
  // Four consecutive failures stay under the disconnect budget.
  await vi.waitFor(() => expect(fixture.statusRequests).toBeGreaterThanOrEqual(baseline + 4), {
    timeout: 7000,
  });
  expect(f.state()).toEqual({ state: "ready", code: undefined, inactivityRoute: "relay" });
  // A successful probe resets the consecutive-failure count.
  fixture.status = "active";
  await vi.waitFor(() => expect(fixture.statusRequests).toBeGreaterThanOrEqual(baseline + 5), {
    timeout: 4000,
  });
  // Without the reset, eight total failures would have ended the viewer. With
  // it, four more consecutive failures are still tolerated.
  fixture.status = "failed";
  const resumed = fixture.statusRequests;
  await vi.waitFor(() => expect(fixture.statusRequests).toBeGreaterThanOrEqual(resumed + 4), {
    timeout: 7000,
  });
  expect(f.state()).toEqual({ state: "ready", code: undefined, inactivityRoute: "relay" });
  await vi.waitFor(
    () =>
      expect(f.state()).toEqual({
        state: "disconnected",
        code: "PREVIEW_DISCONNECTED",
        inactivityRoute: "relay",
      }),
    { timeout: 4000 },
  );
}, 25000);

test("owned expiry timer closes the viewer independently of app stream completion", async () => {
  const f = await open(150);
  const socket = await f.upgrade();
  socket.resume();
  await vi.waitFor(() =>
    expect(f.state()).toEqual({
      state: "disconnected",
      code: "PREVIEW_SESSION_EXPIRED",
      inactivityRoute: "relay",
    }),
  );
  await vi.waitFor(() => expect(socket.destroyed).toBe(true));
  await expect(f.get()).rejects.toThrow();
});

test.each(["poll", "stream-close"])(
  "paid downgrade retains its diagnostic after %s",
  async (mode) => {
    const f = await open();
    const socket = await f.upgrade();
    socket.resume();
    fixture.status = "unpaid";
    if (mode === "stream-close") fixture.closeStream?.(4003);
    await vi.waitFor(
      () =>
        expect(f.state()).toEqual({
          state: "revoked",
          code: "PREVIEW_PAID_REQUIRED",
          inactivityRoute: "relay",
        }),
      { timeout: 2500 },
    );
    await vi.waitFor(() => expect(socket.destroyed).toBe(true));
    await expect(f.get()).rejects.toThrow();
  },
);

test("owner destruction aborts the one outstanding lease check", async () => {
  const f = await open();
  fixture.status = "pending";
  await vi.waitFor(() => expect(fixture.statusRequests).toBe(1), { timeout: 2500 });
  const signal = fixture.statusSignal!;
  expect(signal.aborted).toBe(false);
  f.owner.emit("destroyed");
  expect(signal.aborted).toBe(true);
  expect(fixture.statusRequests).toBe(1);
  await expect(f.get()).rejects.toThrow();
});

test("a stalled status request is bounded, retried, and never overlaps another check", async () => {
  const f = await open();
  fixture.status = "pending";
  await vi.waitFor(() => expect(fixture.statusRequests).toBe(1), { timeout: 2500 });
  const first = fixture.statusSignal!;
  expect(first.aborted).toBe(false);
  // No second probe starts while the first is still outstanding.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  expect(fixture.statusRequests).toBe(1);
  expect(first.aborted).toBe(false);
  // The 5s probe timeout bounds the stall, and the viewer tolerates it: the
  // retry is scheduled instead of disconnecting.
  await vi.waitFor(() => expect(first.aborted).toBe(true), { timeout: 4000 });
  await vi.waitFor(() => expect(fixture.statusRequests).toBe(2), { timeout: 4000 });
  expect(f.state()).toEqual({ state: "ready", code: undefined, inactivityRoute: "relay" });
  expect(fixture.statusSignal).not.toBe(first);
  // The viewer still serves app traffic after the stalled probe.
  expect(await f.get()).toBe("ok");
}, 15000);

test("frame navigation policy allows external top-level OAuth but keeps subframes same-origin", () => {
  const app = "http://127.0.0.1:5173";
  // Top-level OAuth legs render in the preview.
  expect(
    shouldCancelFrameNavigation("https://accounts.google.com/o/oauth2/auth?x=1", "mainFrame", app),
  ).toBe(false);
  expect(shouldCancelFrameNavigation(`${app}/__oauth/callback?code=1`, "mainFrame", app)).toBe(
    false,
  );
  expect(shouldCancelFrameNavigation(`${app}/`, "mainFrame", app)).toBe(false);
  // Subframes stay same-origin.
  expect(shouldCancelFrameNavigation("https://evil.example/frame", "subFrame", app)).toBe(true);
  expect(shouldCancelFrameNavigation(`${app}/embed`, "subFrame", app)).toBe(false);
  // Initial documents load without interference.
  expect(shouldCancelFrameNavigation("about:blank", "mainFrame", app)).toBe(false);
  expect(shouldCancelFrameNavigation("about:blank", "subFrame", app)).toBe(false);
  expect(shouldCancelFrameNavigation("data:text/html,hi", "mainFrame", app)).toBe(false);
  // Privileged schemes and garbage fail closed for frames.
  expect(shouldCancelFrameNavigation("file:///etc/passwd", "mainFrame", app)).toBe(true);
  expect(shouldCancelFrameNavigation("not a url", "mainFrame", app)).toBe(true);
  // Non-frame resources are never cancelled here.
  expect(shouldCancelFrameNavigation("https://accounts.google.com/x", "script", app)).toBe(false);
});

test("preview secret attaches only to app-origin http(s) requests", () => {
  const app = "http://127.0.0.1:5173";
  expect(isAppOriginRequest(`${app}/__oauth/callback?code=1`, app)).toBe(true);
  expect(isAppOriginRequest(`${app}/`, app)).toBe(true);
  expect(isAppOriginRequest("https://accounts.google.com/o/oauth2/auth", app)).toBe(false);
  expect(isAppOriginRequest("https://evil.example/", app)).toBe(false);
  expect(isAppOriginRequest("about:blank", app)).toBe(false);
  expect(isAppOriginRequest("data:text/html,hi", app)).toBe(false);
  expect(isAppOriginRequest(undefined, app)).toBe(false);
  expect(isAppOriginRequest("not a url", app)).toBe(false);
});

test("guest navigation guard follows external http(s) and benign documents only", () => {
  const app = "http://127.0.0.1:5173";
  expect(shouldAllowGuestNavigation("https://accounts.google.com/o/oauth2/auth")).toBe(true);
  expect(shouldAllowGuestNavigation(`${app}/__oauth/callback?code=1`)).toBe(true);
  expect(shouldAllowGuestNavigation("about:blank")).toBe(true);
  expect(shouldAllowGuestNavigation("data:text/html,hi")).toBe(true);
  expect(shouldAllowGuestNavigation("file:///etc/passwd")).toBe(false);
  expect(shouldAllowGuestNavigation("not a url")).toBe(false);
});

test("wired webRequest handlers allow external mainFrame and scope the secret", async () => {
  const f = await open();
  const cancel = (url: string, resourceType: string) =>
    new Promise<boolean>((resolve) => {
      fixture.beforeRequest!({ url, resourceType }, (value) => resolve(value.cancel));
    });
  const headersFor = (details: unknown) =>
    new Promise<Record<string, string>>((resolve) => {
      fixture.headers!(details, (value) => resolve(value.requestHeaders));
    });
  const secretName = "x-amble-preview-gateway";

  expect(await cancel("https://accounts.google.com/o/oauth2/auth", "mainFrame")).toBe(false);
  expect(await cancel(`${f.viewer.url}/__oauth/callback?code=1`, "mainFrame")).toBe(false);
  expect(await cancel("https://evil.example/frame", "subFrame")).toBe(true);
  expect(await cancel("about:blank", "mainFrame")).toBe(false);

  const appHeaders = await headersFor({
    requestHeaders: {},
    webContentsId: null,
    resourceType: "mainFrame",
    url: `${f.viewer.url}/`,
  });
  expect(appHeaders[secretName]).toBeTypeOf("string");

  const externalHeaders = await headersFor({
    requestHeaders: {},
    webContentsId: null,
    resourceType: "mainFrame",
    url: "https://accounts.google.com/o/oauth2/auth",
  });
  expect(externalHeaders[secretName]).toBeUndefined();

  // An app frame loading an external subresource must not carry the credential.
  const mixedHeaders = await headersFor({
    requestHeaders: {},
    webContentsId: null,
    resourceType: "script",
    url: "https://evil.example/app.js",
  });
  expect(mixedHeaders[secretName]).toBeUndefined();

  const blankHeaders = await headersFor({
    requestHeaders: {},
    webContentsId: null,
    resourceType: "mainFrame",
    url: "about:blank",
  });
  expect(blankHeaders[secretName]).toBeUndefined();

  // The gateway still rejects requests without the secret.
  await expect(
    new Promise<string>((resolve, reject) => {
      http
        .get(f.viewer.url, (response) => {
          let text = "";
          response.on("data", (chunk) => (text += chunk));
          response.on("end", () => resolve(`${response.statusCode}:${text}`));
        })
        .on("error", reject);
    }),
  ).resolves.toMatch(/^403:/);
});

for (const stage of ["post-response capture", "completion capture", "queued dispatch"] as const) {
  test(`private owner transfer during ${stage} produces zero app effects and retains fresh sign-in`, async () => {
    const f = await open();
    const request = "a".repeat(32);
    const attempt = "h".repeat(32);
    const effects: unknown[] = [];
    const navigations: string[] = [];
    let queue = false;
    let executeQueued!: () => void;
    const document: Record<string, unknown> = {
      draft: "unsaved work",
      dispatchEvent: (event: unknown) => effects.push(event),
    };
    const guest = Object.assign(new EventEmitter(), {
      id: 85,
      mainFrame: {},
      session: session.fromPartition(f.viewer.partition),
      isDestroyed: () => false,
      setWindowOpenHandler: vi.fn(),
      getURL: () => f.viewer.url,
      getUserAgent: () => "Electron",
      setUserAgent: vi.fn(),
      loadURL: vi.fn(async () => {}),
      close: vi.fn(),
      executeJavaScript: vi.fn((script: string) => {
        const execute = () =>
          runInNewContext(script, {
            window: document,
            location: { origin: f.viewer.url, assign: (url: string) => navigations.push(url) },
            Date,
            CustomEvent: class {
              constructor(
                public type: string,
                public options: unknown,
              ) {}
            },
          });
        if (!queue) return Promise.resolve(execute());
        queue = false;
        return new Promise((resolve) => {
          executeQueued = () => resolve(execute());
        });
      }),
    });
    document.__amblePreviewAuthDispatch = {
      consume(raw: unknown) {
        const event = { sender: guest, senderFrame: guest.mainFrame, returnValue: null as unknown };
        fixture.dispatch!(event, raw);
        return event.returnValue;
      },
    };
    const profile = guest.session;
    const lookup = vi.spyOn(session, "fromPartition").mockReturnValue(profile);
    let captureCalls = 0;
    let releaseCapture!: () => void;
    fixture.authentication = (input) =>
      input.type === "amble.preview.auth.begin"
        ? { type: "amble.preview.auth.status", state: "pending", attemptId: attempt }
        : {
            type: "amble.preview.auth.status",
            state: "returned",
            attemptId: attempt,
            signal: {
              version: 1,
              appAttemptId: request,
              outcome: "returned",
              deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
              completion: { mode: "event", path: "/complete" },
            },
          };
    let spy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      bindPrivatePreviewGuest(1, guest as never);
      const marker = `${f.viewer.url}/__amble/preview-auth/start?provider=google&request=${request}`;
      guest.emit("will-navigate", { preventDefault() {} }, marker);
      await previewViewerAuthentication(1, f.viewer.viewerId, "begin", undefined, {
        providerId: "google",
        appAttemptId: request,
      });
      const original = PreviewGuestAuthentication.prototype.intent;
      spy = vi
        .spyOn(PreviewGuestAuthentication.prototype, "intent")
        .mockImplementation(async function (this: PreviewGuestAuthentication) {
          const result = await original.call(this);
          captureCalls++;
          if (
            (stage === "post-response capture" && captureCalls === 2) ||
            (stage === "completion capture" && captureCalls === 3)
          )
            await new Promise<void>((resolve) => {
              releaseCapture = resolve;
            });
          return result;
        });
      if (stage === "queued dispatch") queue = true;
      const pending = previewViewerAuthentication(1, f.viewer.viewerId, "complete", attempt);
      await vi.waitFor(() =>
        expect(stage === "queued dispatch" ? executeQueued : releaseCapture).toBeTypeOf("function"),
      );
      Object.assign(f.owner, { isDestroyed: () => false });
      fixture.owners.set(1, f.owner as never);
      const nextOwner = Object.assign(new EventEmitter(), { id: 2, isDestroyed: () => false });
      expect(movePrivatePreviewViewer(1, nextOwner as never, "browser")).toBeTypeOf("function");
      if (stage === "queued dispatch") executeQueued();
      else releaseCapture();
      await expect(pending).rejects.toThrow("PREVIEW_AUTH_CHANGED");
      expect(effects).toHaveLength(0);
      expect(navigations).toHaveLength(0);
      expect(document.draft).toBe("unsaved work");
      expect(guest.loadURL).not.toHaveBeenCalled();
      spy.mockRestore();
      spy = undefined;
      guest.emit("will-navigate", { preventDefault() {} }, marker.replace(request, "b".repeat(32)));
      expect(
        (
          await previewViewerAuthentication(2, f.viewer.viewerId, "begin", undefined, {
            providerId: "google",
            appAttemptId: "b".repeat(32),
          })
        ).state,
      ).toBe("pending");
    } finally {
      spy?.mockRestore();
      lookup.mockRestore();
      fixture.authentication = null;
    }
  });
}
