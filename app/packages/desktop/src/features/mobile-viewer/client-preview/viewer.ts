import { session, webContents, BrowserWindow, type WebContents } from "electron";
import { installWebsitePermissions } from "../../browser-access/website-permissions/index.js";
import http, { type IncomingHttpHeaders } from "node:http";
import type { Socket } from "node:net";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  PreviewLeaseSchema,
  PreviewLeaseStatusSchema,
  type PreviewIdleSettings,
  previewLeaseDeadline,
} from "@getpaseo/protocol/preview-idle";
import { previewRequest, previewRequestWithRoute, previewStream } from "./transport.js";
import { logPreviewViewerStopped } from "./route-diagnostics.js";
import type { Connection } from "./credentials.js";
import { PreviewDenialSchema, type PreviewTarget } from "@getpaseo/protocol/client-preview";
import {
  PreviewGuestAuthentication,
  createPreviewAuthDispatchPort,
  previewAuthDeviceBrowser,
} from "../preview-authentication/index.js";
import {
  PREVIEW_AUTH_USER_AGENT,
  parsePreviewAuthIntent,
  PreviewAuthResponseSchema,
  type PreviewAuthIntent,
  type PreviewAuthResponse,
} from "@getpaseo/protocol/preview-authentication";
interface Viewer {
  authenticationLaunch(attemptId: string): Promise<void>;
  id: string;
  browserId: string;
  ownerId: number;
  remoteServerId?: string;
  url: string;
  partition: string;
  guestId: number | null;
  state: "loading" | "ready" | "disconnected" | "revoked" | "error";
  code?: string;
  idleDeadlineAt?: number;
  idleStopFailed?: boolean;
  idleSettings?: PreviewIdleSettings;
  readonly inactivityRoute: "local" | "relay";
  authentication?: PreviewGuestAuthentication;
  authenticationControl(
    operation: "status" | "begin" | "complete" | "cancel",
    attemptId?: string,
    intent?: PreviewAuthIntent,
  ): Promise<PreviewAuthResponse>;
  reportActivity(): void;
  keepRunning(): Promise<number>;
  moveOwner(nextOwner: WebContents, guestId?: number | null): void;
  close(): void;
}
const viewers = new Map<string, Viewer>();
const pendingOpens = new Set<{ serverId?: string; cancelled: boolean }>();
/** Tracks asynchronous offer resolution before a lease request exists. */
export function trackRemotePreviewResolution(serverId: string) {
  if (viewers.size + pendingOpens.size >= 32) throw new Error("PREVIEW_ACCESS_DENIED");
  const pending = { serverId, cancelled: false };
  pendingOpens.add(pending);
  return { isCurrent: () => !pending.cancelled, dispose: () => pendingOpens.delete(pending) };
}
const header = "x-amble-preview-gateway";
/** Consecutive transient lease-status failures tolerated before ending the viewer. */
const PREVIEW_STATUS_MAX_FAILURES = 5;
function cleanHeaders(headers: IncomingHttpHeaders) {
  const result = { ...headers };
  delete result[header];
  return result;
}
function formatUpgradeHeaders(headers: IncomingHttpHeaders): string[] {
  const lines: string[] = [];
  for (const [name, value] of Object.entries(cleanHeaders(headers))) {
    if (Array.isArray(value)) {
      for (const entry of value) lines.push(`${name}: ${entry}`);
    } else if (value !== undefined) lines.push(`${name}: ${value}`);
  }
  return lines;
}
function authorized(value: unknown, secret: string) {
  return (
    typeof value === "string" &&
    Buffer.byteLength(value) === Buffer.byteLength(secret) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(secret))
  );
}

/**
 * True only for http(s) URLs whose origin is the preview app origin. The
 * preview secret is attached solely on this basis: never to external origins
 * (OAuth providers) and never to non-http(s) URLs (about:blank, data:).
 */
export function isAppOriginRequest(requestUrl: string | undefined, appUrl: string): boolean {
  if (typeof requestUrl !== "string") return false;
  try {
    const parsed = new URL(requestUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return parsed.origin === appUrl;
  } catch {
    return false;
  }
}

/** Initial-document schemes that carry no credentials and must load without interference. */
function isBenignNonHttp(protocol: string): boolean {
  return protocol === "about:" || protocol === "data:" || protocol === "blob:";
}

/**
 * Navigation policy for the private preview session.
 *
 * - Top-level (mainFrame) http(s) navigations are always allowed so OAuth /
 *   login flows can leave the app origin (e.g. accounts.google.com) and back.
 * - http(s) subFrames stay same-origin: only the app origin may embed.
 * - Benign initial documents (about:blank, data:, blob:) are never cancelled.
 * - Anything else fail-closed: unparseable URLs and non-http(s) schemes such
 *   as file: are cancelled for frames.
 */
export function shouldCancelFrameNavigation(
  requestUrl: string,
  resourceType: string,
  appUrl: string,
): boolean {
  if (resourceType !== "mainFrame" && resourceType !== "subFrame") return false;
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return true;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    return !isBenignNonHttp(parsed.protocol);
  if (resourceType === "mainFrame") return false;
  return parsed.origin !== appUrl;
}

/**
 * Guest navigation guard (will-navigate / will-frame-navigate / will-redirect).
 * Allows any http(s) top-level destination plus benign initial documents;
 * blocks file: and other privileged schemes as well as unparseable URLs.
 * Subframe embedding stays enforced at the webRequest layer.
 */
export function shouldAllowGuestNavigation(requestUrl: string): boolean {
  try {
    const parsed = new URL(requestUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return true;
    return isBenignNonHttp(parsed.protocol);
  } catch {
    return false;
  }
}

export async function openViewer(
  owner: WebContents,
  connection: Pick<Connection, "offer" | "credential">,
  browserId: string,
  remote?: PreviewTarget,
  authority?: { serverId: string; isCurrent(): boolean },
) {
  if (viewers.size + pendingOpens.size >= 32) throw new Error("PREVIEW_ACCESS_DENIED");
  const pending = { serverId: authority?.serverId, cancelled: false };
  pendingOpens.add(pending);
  try {
    return await openViewerForAuthority(
      owner,
      connection,
      browserId,
      remote,
      authority
        ? {
            serverId: authority.serverId,
            isCurrent: () => !pending.cancelled && authority.isCurrent(),
          }
        : undefined,
    );
  } finally {
    pendingOpens.delete(pending);
  }
}

async function openViewerForAuthority(
  owner: WebContents,
  connection: Pick<Connection, "offer" | "credential">,
  browserId: string,
  remote?: PreviewTarget,
  authority?: { serverId: string; isCurrent(): boolean },
) {
  let activeOwner = owner;
  if (authority && !authority.isCurrent()) throw new Error("PREVIEW_REMOTE_AUTHORITY_REPLACED");
  if (viewers.size >= 32) throw new Error("PREVIEW_ACCESS_DENIED");
  const { response: leaseResponse, route } = await previewRequestWithRoute(connection.offer, {
    type: "lyre.preview.open",
    credential: connection.credential,
    ...(remote ? { remote } : {}),
  });
  const openDenial = PreviewDenialSchema.safeParse(leaseResponse);
  if (openDenial.success) throw new Error(openDenial.data.code);
  const lease = PreviewLeaseSchema.parse(leaseResponse);
  if (lease.renewable) lease.expiresAt = previewLeaseDeadline(lease.expiresAt, Date.now());
  if (authority && !authority.isCurrent()) {
    void previewRequest(route, {
      type: "lyre.preview.close",
      credential: connection.credential,
      token: lease.token,
      ...(remote ? { remote } : {}),
    }).catch(() => console.warn("PREVIEW_LEASE_CLOSE_UNAVAILABLE"));
    throw new Error("PREVIEW_REMOTE_AUTHORITY_REPLACED");
  }
  const id = randomUUID(),
    partition = `amble-private-${id}`,
    secret = randomBytes(32).toString("base64url");
  const profile = session.fromPartition(partition);
  const disposePermissions = installWebsitePermissions(profile);
  const streams = new Set<import("node:stream").Duplex>();
  const sockets = new Set<Socket>();
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  const statusController = new AbortController();
  const stopDelivery = (state: "revoked" | "disconnected", code: string) => {
    viewer.authentication?.close();
    disposePermissions();
    // End locally approved camera/microphone tracks when this preview lease
    // ends; closing network streams alone would leave the page's devices live.
    const guest = viewer.guestId === null ? null : webContents.fromId(viewer.guestId);
    viewer.guestId = null;
    if (guest && !guest.isDestroyed()) guest.close();
    viewer.state = state;
    viewer.code = code;
    logPreviewViewerStopped(state, code, route.kind);
    clearTimeout(statusTimer);
    statusController.abort();
    for (const stream of streams) stream.destroy();
    for (const socket of sockets) socket.destroy();
    server.close();
  };
  let opening = 0;
  let resolvingRevocation = false;
  const connect = async () => {
    if (streams.size + opening >= 32) throw new Error("PREVIEW_CONNECTION_LIMIT");
    opening++;
    try {
      const stream = await previewStream(
        route,
        connection.credential,
        lease.token,
        (code) => {
          if (code === 4001) {
            stopDelivery("disconnected", "PREVIEW_SOURCE_CHANGED");
            return;
          }
          if (code === 4003) {
            if (resolvingRevocation || viewer.state === "revoked") return;
            resolvingRevocation = true;
            stopDelivery("revoked", "PREVIEW_ACCESS_REVOKED");
            viewer.state = "loading";
            // Delivery stops immediately; status retains the reason when relay close codes
            // cannot distinguish a revoked grant from an expired subscription.
            void previewRequest(
              route,
              {
                type: "lyre.preview.status",
                credential: connection.credential,
                token: lease.token,
                ...(remote ? { remote } : {}),
              },
              AbortSignal.timeout(5000),
            )
              .then((status) => {
                const denial = PreviewDenialSchema.safeParse(status);
                if (
                  viewers.has(id) &&
                  denial.success &&
                  denial.data.code === "PREVIEW_PAID_REQUIRED"
                )
                  viewer.code = denial.data.code;
                return undefined;
              })
              .catch(() => {})
              .finally(() => {
                if (viewers.has(id)) viewer.state = "revoked";
              });
          }
        },
        remote,
      );
      streams.add(stream);
      stream.once("close", () => streams.delete(stream));
      return stream;
    } finally {
      opening--;
    }
  };
  const server = http.createServer(
    { maxHeaderSize: 16384, headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 5000 },
    async (req, res) => {
      if (!authorized(req.headers[header], secret)) {
        res.writeHead(403);
        res.end("PREVIEW_ACCESS_DENIED");
        return;
      }
      try {
        if (streams.size >= 32) throw new Error("PREVIEW_CONNECTION_LIMIT");
        const stream = await connect();
        stream.on("error", () => res.destroy());
        const upstream = http.request(
          {
            host: "127.0.0.1",
            method: req.method,
            path: req.url,
            headers: cleanHeaders(req.headers),
            createConnection: () => stream as Socket,
          },
          (upstreamResponse) => {
            res.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
            upstreamResponse.pipe(res);
          },
        );
        upstream.on("error", () => {
          if (!res.headersSent) res.writeHead(502);
          res.end("PREVIEW_DISCONNECTED");
        });
        req.on("aborted", () => upstream.destroy());
        res.on("close", () => {
          upstream.destroy();
          stream.destroy();
        });
        req.pipe(upstream);
        if (!resolvingRevocation && ["loading", "ready"].includes(viewer.state))
          viewer.state = "ready";
      } catch {
        // A stopped app can refuse its next socket before idle-status reports
        // appRunning=false. Keep the independent lease check alive to classify
        // that stop (or a real denial/disconnect); one app socket is not the host.
        res.writeHead(502);
        res.end("PREVIEW_DISCONNECTED");
      }
    },
  );
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.on("upgrade", (req, socket, head) => {
    if (!authorized(req.headers[header], secret)) {
      socket.destroy();
      return;
    }
    void (async () => {
      if (streams.size >= 32) throw new Error("PREVIEW_CONNECTION_LIMIT");
      const stream = await connect();
      const headers = formatUpgradeHeaders(req.headers);
      stream.write(
        `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${headers.join("\r\n")}\r\n\r\n`,
      );
      if (head.length) stream.write(head);
      stream.pipe(socket).pipe(stream);
      socket.once("close", () => stream.destroy());
      stream.once("close", () => {
        socket.destroy();
        // This is one app TCP connection. Its normal completion does not end the lease.
      });
      stream.on("error", () => socket.destroy());
    })().catch(() => socket.destroy());
  });
  server.maxConnections = 32;
  server.maxRequestsPerSocket = 100;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("PREVIEW_GATEWAY_UNAVAILABLE");
  const url = `http://127.0.0.1:${address.port}`;
  const recordActivity = async (type: "lyre.preview.activity" | "lyre.preview.keep-running") => {
    if (!viewers.has(id) || viewer.state !== "ready") throw new Error("PREVIEW_ACCESS_DENIED");
    const response = await previewRequest(route, {
      type,
      credential: connection.credential,
      token: lease.token,
      ...(remote ? { remote } : {}),
    });
    const parsed = z
      .object({ active: z.literal(true), idleDeadlineAt: z.number().optional() })
      .strict()
      .parse(response);
    if (viewers.has(id)) viewer.idleDeadlineAt = parsed.idleDeadlineAt;
    if (viewers.has(id)) viewer.idleStopFailed = false;
    return parsed.idleDeadlineAt ?? 0;
  };
  let authAttempt: { attemptId: string; documentId: string } | undefined;
  const assertAuthenticationCurrent = (
    current: () => boolean,
    guestAuthentication: PreviewGuestAuthentication,
  ) => {
    if (!current() || viewer.authentication !== guestAuthentication)
      throw new Error("PREVIEW_AUTH_CHANGED");
  };
  const prepareAuthentication = async (
    operation: Parameters<Viewer["authenticationControl"]>[0],
    attemptId: string | undefined,
    intent: PreviewAuthIntent | undefined,
    guestAuthentication: PreviewGuestAuthentication,
    current: () => boolean,
  ) => {
    const captured = await guestAuthentication.intent();
    if (!current() || viewer.authentication !== guestAuthentication)
      throw new Error("PREVIEW_AUTH_CHANGED");
    if (authAttempt && captured?.documentId !== authAttempt.documentId) {
      const retired = authAttempt;
      authAttempt = undefined;
      await previewRequest(
        route,
        {
          type: "lyre.preview.auth.cancel",
          credential: connection.credential,
          token: lease.token,
          attemptId: retired.attemptId,
          ...(remote ? { remote } : {}),
        },
        statusController.signal,
      ).catch(() => undefined);
      if (!current() || viewer.authentication !== guestAuthentication)
        throw new Error("PREVIEW_AUTH_CHANGED");
    }
    if (
      (operation === "complete" || operation === "cancel") &&
      (!authAttempt || attemptId !== authAttempt.attemptId)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    if (
      operation === "begin" &&
      (!captured ||
        captured.providerId !== intent?.providerId ||
        captured.appAttemptId !== intent.appAttemptId)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    return captured;
  };
  const bindAuthenticationResponse = async (
    operation: Parameters<Viewer["authenticationControl"]>[0],
    guestAuthentication: PreviewGuestAuthentication,
    current: () => boolean,
    completingAttempt: typeof authAttempt,
    captured: Awaited<ReturnType<PreviewGuestAuthentication["intent"]>>,
    response: PreviewAuthResponse,
  ) => {
    const latest = await guestAuthentication.intent();
    if (
      !current() ||
      viewer.authentication !== guestAuthentication ||
      ((operation === "complete" || operation === "cancel") && authAttempt !== completingAttempt)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    if (operation === "begin" && captured?.documentId !== latest?.documentId) {
      if (response.attemptId)
        await previewRequest(
          route,
          {
            type: "lyre.preview.auth.cancel",
            credential: connection.credential,
            token: lease.token,
            attemptId: response.attemptId,
            ...(remote ? { remote } : {}),
          },
          statusController.signal,
        ).catch(() => undefined);
      throw new Error("PREVIEW_AUTH_CHANGED");
    }
    if (operation === "begin" && response.state === "pending" && response.attemptId && captured)
      authAttempt = { attemptId: response.attemptId, documentId: captured.documentId };
  };
  const completeAuthenticationResponse = async (
    guestAuthentication: PreviewGuestAuthentication,
    current: () => boolean,
    completingAttempt: typeof authAttempt,
    signal: NonNullable<PreviewAuthResponse["signal"]>,
    requestStartedAt: number,
  ) => {
    previewAuthDeviceBrowser.close(id);
    const assertCurrent = () => {
      if (
        !current() ||
        viewer.authentication !== guestAuthentication ||
        authAttempt !== completingAttempt
      )
        throw new Error("PREVIEW_AUTH_CHANGED");
    };
    await guestAuthentication.complete(
      {
        ...signal,
        documentId: completingAttempt!.documentId,
      },
      {
        assertCurrent,
        localDeadlineAt: requestStartedAt + signal.deadline.expiresAt - signal.deadline.issuedAt,
      },
    );
    assertCurrent();
    authAttempt = undefined;
  };
  const authenticationStatusResponse = (
    operation: Parameters<Viewer["authenticationControl"]>[0],
    attemptId: string | undefined,
    captured: Awaited<ReturnType<PreviewGuestAuthentication["intent"]>>,
    response: PreviewAuthResponse,
  ): PreviewAuthResponse => {
    if (
      operation === "status" &&
      !attemptId &&
      captured &&
      response.state === "idle" &&
      response.previewAuthentication
    )
      return {
        ...response,
        state: "intent",
        intent: { providerId: captured.providerId, appAttemptId: captured.appAttemptId },
      };
    return response;
  };
  const viewer: Viewer = {
    id,
    browserId,
    ownerId: owner.id,
    ...(authority ? { remoteServerId: authority.serverId } : {}),
    url,
    partition,
    guestId: null,
    state: "loading",
    inactivityRoute: route.kind === "relay" ? "relay" : "local",
    idleSettings: lease.idleSettings,
    async authenticationLaunch(attemptId) {
      const launchOwner = activeOwner,
        authentication = viewer.authentication,
        attempt = authAttempt,
        started = Date.now();
      const assertCurrent = () => {
        if (
          viewers.get(id) !== viewer ||
          activeOwner !== launchOwner ||
          launchOwner.isDestroyed() ||
          viewer.authentication !== authentication ||
          authAttempt !== attempt ||
          attempt?.attemptId !== attemptId ||
          statusController.signal.aborted
        )
          throw new Error("PREVIEW_AUTH_CHANGED");
      };
      assertCurrent();
      const reply = await viewer.authenticationControl("status", attemptId);
      assertCurrent();
      if (
        reply.state !== "pending" ||
        reply.attemptId !== attemptId ||
        !reply.launchUrl ||
        reply.remainingMs === undefined
      )
        throw new Error("PREVIEW_AUTH_CHANGED");
      await previewAuthDeviceBrowser.launch({
        key: id,
        attemptId,
        url: reply.launchUrl,
        deadline: started + reply.remainingMs,
        assertCurrent,
        returned() {
          assertCurrent();
          launchOwner.send("lyre:client-preview:auth-return", { viewerId: id, attemptId });
          const window = BrowserWindow.fromWebContents(launchOwner);
          window?.show();
          window?.focus();
        },
      });
    },
    async authenticationControl(operation, attemptId, intent) {
      const completesAttempt = operation === "complete" || operation === "cancel";
      const requestOwnerId = viewer.ownerId;
      const current = () =>
        viewers.get(id) === viewer &&
        viewer.ownerId === requestOwnerId &&
        !statusController.signal.aborted &&
        ["loading", "ready"].includes(viewer.state);
      if (!current() || !viewer.authentication) throw new Error("PREVIEW_ACCESS_DENIED");
      const guestAuthentication = viewer.authentication;
      const captured = await prepareAuthentication(
        operation,
        attemptId,
        intent,
        guestAuthentication,
        current,
      );
      assertAuthenticationCurrent(current, guestAuthentication);
      const completingAttempt = authAttempt;
      const requestStartedAt = Date.now();
      const raw = await previewRequest(
        route,
        {
          type: `lyre.preview.auth.${operation}`,
          credential: connection.credential,
          token: lease.token,
          ...(remote ? { remote } : {}),
          ...(attemptId ? { attemptId } : {}),
          ...(operation === "status" ? { includePreviewAuthentication: true } : {}),
          ...(operation === "begin"
            ? { intent: { providerId: captured!.providerId, appAttemptId: captured!.appAttemptId } }
            : {}),
        },
        AbortSignal.any([statusController.signal, AbortSignal.timeout(5000)]),
      );
      if (!current() || viewer.authentication !== guestAuthentication)
        throw new Error("PREVIEW_AUTH_CHANGED");
      const denial = PreviewDenialSchema.safeParse(raw);
      if (denial.success && denial.data.code === "PREVIEW_ACCESS_DENIED")
        return { type: "lyre.preview.auth.status", state: "unavailable" };
      if (denial.success) throw new Error(denial.data.code);
      const response = PreviewAuthResponseSchema.parse(raw);
      await bindAuthenticationResponse(
        operation,
        guestAuthentication,
        current,
        completingAttempt,
        captured,
        response,
      );
      assertAuthenticationCurrent(current, guestAuthentication);
      if (completesAttempt && response.signal) {
        await completeAuthenticationResponse(
          guestAuthentication,
          current,
          completingAttempt,
          response.signal,
          requestStartedAt,
        );
      }
      if (!current()) throw new Error("PREVIEW_AUTH_CHANGED");
      return authenticationStatusResponse(operation, attemptId, captured, response);
    },
    reportActivity() {
      void recordActivity("lyre.preview.activity").catch(() => {});
    },
    keepRunning: () => recordActivity("lyre.preview.keep-running"),
    moveOwner(nextOwner, guestId = null) {
      previewAuthDeviceBrowser.close(id);
      activeOwner.removeListener("destroyed", ownerClosed);
      viewer.guestId = guestId;
      activeOwner = nextOwner;
      viewer.ownerId = nextOwner.id;
      nextOwner.once("destroyed", ownerClosed);
    },
    close() {
      if (!viewers.delete(id)) return;
      previewAuthDeviceBrowser.close(id);
      viewer.authentication?.close();
      disposePermissions();
      const guest = viewer.guestId === null ? null : webContents.fromId(viewer.guestId);
      if (guest && !guest.isDestroyed()) guest.close();
      profile.webRequest.onBeforeSendHeaders(null);
      profile.webRequest.onBeforeRequest(null);
      for (const stream of streams) stream.destroy();
      for (const socket of sockets) socket.destroy();
      server.close();
      clearTimeout(expiry);
      clearTimeout(statusTimer);
      statusController.abort();
      activeOwner.removeListener("destroyed", ownerClosed);
      void previewRequest(route, {
        type: "lyre.preview.close",
        credential: connection.credential,
        token: lease.token,
        ...(remote ? { remote } : {}),
      }).catch(() => console.warn("PREVIEW_LEASE_CLOSE_UNAVAILABLE"));
      void profile.clearStorageData().catch(() => console.warn("PREVIEW_STORAGE_CLEAR_FAILED"));
    },
  };
  viewers.set(id, viewer);
  const ownerClosed = () => viewer.close();
  let expiry = setTimeout(
    () => {
      stopDelivery("disconnected", "PREVIEW_SESSION_EXPIRED");
    },
    Math.max(0, lease.expiresAt - Date.now()),
  );
  expiry.unref();
  if (authority && !authority.isCurrent()) {
    viewer.close();
    throw new Error("PREVIEW_REMOTE_AUTHORITY_REPLACED");
  }
  // Relay EOF may mean ordinary application completion, and relay close codes can
  // normalize revocation. Revalidate the existing lease independently of app sockets.
  // Host revocation still aborts application bytes immediately; this only updates UI.
  let statusFailures = 0;
  let idleStatusSupported = true;
  const checkIdleStatus = async (active: () => boolean) => {
    if (!idleStatusSupported) return;
    try {
      const idle = await previewRequest(
        route,
        {
          type: "lyre.preview.idle-status",
          credential: connection.credential,
          token: lease.token,
          ...(remote ? { remote } : {}),
        },
        AbortSignal.any([statusController.signal, AbortSignal.timeout(5000)]),
      );
      if (!active()) return;
      const idleDenial = PreviewDenialSchema.safeParse(idle);
      if (idleDenial.success && idleDenial.data.code === "PREVIEW_ACCESS_DENIED")
        idleStatusSupported = false;
      const parsed = z
        .object({
          active: z.literal(true),
          idleDeadlineAt: z.number().optional(),
          appRunning: z.boolean().optional(),
          idleStopFailed: z.boolean().optional(),
        })
        .strict()
        .safeParse(idle);
      if (!parsed.success) return;
      viewer.idleDeadlineAt = parsed.data.idleDeadlineAt;
      viewer.idleStopFailed = parsed.data.idleStopFailed === true;
      if (parsed.data.appRunning === false) stopDelivery("disconnected", "PREVIEW_APP_STOPPED");
    } catch (error) {
      if (error instanceof Error && error.message.includes("PREVIEW_ACCESS_DENIED"))
        idleStatusSupported = false;
    }
  };
  const checkLease = async () => {
    const active = () =>
      !resolvingRevocation && viewers.has(id) && ["loading", "ready"].includes(viewer.state);
    if (!active()) return;
    try {
      const status = await previewRequest(
        route,
        {
          type: "lyre.preview.status",
          credential: connection.credential,
          token: lease.token,
          ...(lease.renewable ? { renewLease: true } : {}),
          ...(remote ? { remote } : {}),
        },
        AbortSignal.any([statusController.signal, AbortSignal.timeout(5000)]),
      );
      if (!active()) return;
      const denial = PreviewDenialSchema.safeParse(status);
      if (denial.success) {
        stopDelivery(
          "revoked",
          denial.data.code === "PREVIEW_PAID_REQUIRED"
            ? denial.data.code
            : "PREVIEW_ACCESS_REVOKED",
        );
        return;
      }
      const activeStatus = PreviewLeaseStatusSchema.safeParse(status);
      if (!activeStatus.success) throw new Error("PREVIEW_STATUS_UNAVAILABLE");
      if (lease.renewable && activeStatus.data.expiresAt !== undefined) {
        const nextExpiry = previewLeaseDeadline(activeStatus.data.expiresAt, Date.now());
        if (Date.now() >= lease.expiresAt) throw new Error("PREVIEW_SESSION_EXPIRED");
        if (nextExpiry !== lease.expiresAt) {
          lease.expiresAt = nextExpiry;
          clearTimeout(expiry);
          expiry = setTimeout(
            () => stopDelivery("disconnected", "PREVIEW_SESSION_EXPIRED"),
            Math.max(0, nextExpiry - Date.now()),
          );
          expiry.unref();
        }
        viewer.idleSettings = activeStatus.data.idleSettings ?? viewer.idleSettings;
      }
      await checkIdleStatus(active);
      if (!active()) return;
    } catch (error) {
      if (!active()) return;
      if (error instanceof Error && error.message === "PREVIEW_SOURCE_CHANGED") {
        stopDelivery("disconnected", "PREVIEW_SOURCE_CHANGED");
        return;
      }
      // A transient status probe failure must not permanently end the viewer: it
      // can happen while the host is restarting or briefly busy. Retry with a
      // bounded backoff and only surface PREVIEW_DISCONNECTED after repeated
      // consecutive failures.
      statusFailures += 1;
      if (statusFailures >= PREVIEW_STATUS_MAX_FAILURES) {
        stopDelivery("disconnected", "PREVIEW_DISCONNECTED");
        return;
      }
      statusTimer = setTimeout(() => void checkLease(), 1000);
      statusTimer.unref();
      return;
    }
    statusFailures = 0;
    statusTimer = setTimeout(() => void checkLease(), 1000);
    statusTimer.unref();
  };
  statusTimer = setTimeout(() => void checkLease(), 1000);
  statusTimer.unref();
  profile.webRequest.onBeforeRequest((details, callback) => {
    callback({
      cancel: shouldCancelFrameNavigation(details.url, details.resourceType, url),
    });
  });
  profile.webRequest.onBeforeSendHeaders(
    { urls: [url + "/*", url.replace("http:", "ws:") + "/*"] },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      for (const name of Object.keys(requestHeaders))
        if (name.toLowerCase() === header) delete requestHeaders[name];
      // Scope the secret strictly to the app origin: the request target's
      // origin must equal the app origin. External top-level navigations
      // (OAuth) and app-to-external subresources never carry the credential.
      // MainFrame is intentionally not conditioned on frame origin so the
      // return leg of an OAuth flow (frame still on the provider origin)
      // re-authenticates as soon as the target is the app origin again.
      if (details.webContentsId === viewer.guestId && isAppOriginRequest(details.url, url))
        requestHeaders[header] = secret;
      callback({ requestHeaders });
    },
  );
  activeOwner.once("destroyed", ownerClosed);
  return { viewerId: id, url, partition };
}

export function allowPrivatePreviewAttach(
  ownerId: number,
  input: { partition?: string; src?: string },
): boolean {
  return [...viewers.values()].some(
    (v) =>
      v.ownerId === ownerId &&
      v.partition === input.partition &&
      v.guestId === null &&
      (input.src === v.url || input.src === v.url + "/"),
  );
}
export function bindPrivatePreviewGuest(ownerId: number, guest: WebContents): void {
  const viewer = [...viewers.values()].find(
    (v) =>
      v.ownerId === ownerId &&
      guest.session === session.fromPartition(v.partition) &&
      v.guestId === null,
  );
  if (!viewer) return;
  viewer.guestId = guest.id;
  viewer.authentication?.close();
  const authentication = new PreviewGuestAuthentication(
    guest,
    viewer.url,
    createPreviewAuthDispatchPort(guest),
  );
  viewer.authentication = authentication;
  guest.setUserAgent(`${guest.getUserAgent()} ${PREVIEW_AUTH_USER_AGENT}`);
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  const queueActivity = () => {
    if (activityTimer) return;
    activityTimer = setTimeout(() => {
      activityTimer = undefined;
      viewer.reportActivity();
    }, 250);
    activityTimer.unref();
  };
  const onKeyboard = (_event: Electron.Event, input: Electron.Input) => {
    if (input.type === "keyDown") queueActivity();
  };
  const onMouse = (_event: Electron.Event, input: Electron.MouseInputEvent) => {
    if (input.type === "mouseDown" || input.type === "mouseWheel" || input.type === "mouseMove")
      queueActivity();
  };
  guest.on("before-input-event", onKeyboard);
  guest.on("before-mouse-event", onMouse);
  guest.once("destroyed", () => {
    if (activityTimer) clearTimeout(activityTimer);
    guest.off("before-input-event", onKeyboard);
    guest.off("before-mouse-event", onMouse);
    if (viewer.guestId === guest.id) viewer.close();
  });
  // A private preview guest runs the app on the viewing client. A popup it opens
  // would need its own viewer lease and gateway credential injection, so it is
  // denied. Report the block so the viewer shows an explicit state; a silent
  // deny is the blank screen this guards against.
  guest.setWindowOpenHandler(({ url }) => {
    if (shouldAllowGuestNavigation(url)) viewer.code = "PREVIEW_POPUP_BLOCKED";
    return { action: "deny" };
  });
  const guard = (
    event: Electron.Event & { url?: string; isMainFrame?: boolean },
    rawUrl?: string,
    _inPlace?: boolean,
    mainFrame?: boolean,
  ) => {
    const url = event.url ?? rawUrl ?? "";
    if (authentication.intercept(url, event.isMainFrame !== false && mainFrame !== false)) {
      event.preventDefault();
      return;
    }
    if (!shouldAllowGuestNavigation(url)) {
      event.preventDefault();
      return;
    }
    if (viewer.code === "PREVIEW_POPUP_BLOCKED") viewer.code = undefined;
  };
  guest.on("will-navigate", guard);
  guest.on("will-frame-navigate", guard);
  guest.on("will-redirect", guard);
  guest.on("did-start-navigation", (_event, url, sameDocument, mainFrame) => {
    if (mainFrame && !sameDocument && !parsePreviewAuthIntent(url, viewer.url))
      authentication.documentChanged();
  });
}
export function privatePreviewProfile(ownerId: number, browserId: string, guestId: number) {
  const viewer = [...viewers.values()].find(
    (v) => v.ownerId === ownerId && v.browserId === browserId && v.guestId === guestId,
  );
  return viewer ? session.fromPartition(viewer.partition) : null;
}

/** Rebinds a private preview lease before its old browser guest is unmounted. */
export function movePrivatePreviewViewer(
  sourceOwnerId: number,
  nextOwner: WebContents,
  browserId: string,
): (() => void) | null {
  const viewer = [...viewers.values()].find(
    (candidate) => candidate.ownerId === sourceOwnerId && candidate.browserId === browserId,
  );
  if (!viewer || !["loading", "ready"].includes(viewer.state)) return null;
  const sourceOwner = webContents.fromId(sourceOwnerId);
  if (!sourceOwner || sourceOwner.isDestroyed()) return null;
  const priorGuestId = viewer.guestId;
  viewer.moveOwner(nextOwner);
  return () => {
    if (viewers.get(viewer.id) === viewer && !sourceOwner.isDestroyed()) {
      const priorGuest = priorGuestId === null ? null : webContents.fromId(priorGuestId);
      viewer.moveOwner(sourceOwner, priorGuest && !priorGuest.isDestroyed() ? priorGuestId : null);
    }
  };
}

export function closeAllPreviewViewers() {
  for (const pending of pendingOpens) pending.cancelled = true;
  for (const viewer of viewers.values()) viewer.close();
}
/** Retires only remote Studio leases for this local host connection. */
export function closeRemotePreviewViewers(serverId: string) {
  for (const pending of pendingOpens) {
    if (pending.serverId === serverId) pending.cancelled = true;
  }
  for (const viewer of viewers.values()) {
    if (viewer.remoteServerId === serverId) viewer.close();
  }
}
export function closePreviewViewer(ownerId: number, viewerId: string) {
  const viewer = viewers.get(viewerId);
  if (viewer?.ownerId === ownerId) viewer.close();
}
export function previewViewerState(ownerId: number, viewerId: string) {
  const viewer = viewers.get(viewerId);
  return viewer?.ownerId === ownerId
    ? {
        state: viewer.state,
        code: viewer.code,
        idleDeadlineAt: viewer.idleDeadlineAt,
        idleStopFailed: viewer.idleStopFailed,
        inactivityRoute: viewer.inactivityRoute,
        idleSettings: viewer.idleSettings,
      }
    : { state: "disconnected", code: "PREVIEW_DISCONNECTED" };
}
export async function keepPreviewViewerRunning(ownerId: number, viewerId: string) {
  const viewer = viewers.get(viewerId);
  if (!viewer || viewer.ownerId !== ownerId) throw new Error("PREVIEW_ACCESS_DENIED");
  return { idleDeadlineAt: await viewer.keepRunning() };
}
export async function launchPreviewViewerAuthentication(
  ownerId: number,
  viewerId: string,
  attemptId: string,
) {
  const viewer = viewers.get(viewerId);
  if (!viewer || viewer.ownerId !== ownerId) throw new Error("PREVIEW_ACCESS_DENIED");
  return viewer.authenticationLaunch(attemptId);
}
export async function previewViewerAuthentication(
  ownerId: number,
  viewerId: string,
  operation: "status" | "begin" | "complete" | "cancel",
  attemptId?: string,
  intent?: PreviewAuthIntent,
) {
  const viewer = viewers.get(viewerId);
  if (!viewer || viewer.ownerId !== ownerId) throw new Error("PREVIEW_ACCESS_DENIED");
  return viewer.authenticationControl(operation, attemptId, intent);
}
