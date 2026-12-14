import {
  CLIENT_PREVIEW_DIAGNOSTIC_SOURCES,
  CLIENT_PREVIEW_DIAGNOSTIC_SOURCE_EMIT,
  isWireName,
} from "@getpaseo/protocol/lyre-wire-names";
import {
  PreviewAppIconResponseSchema,
  PREVIEW_APP_ICON_RESPONSE_LIMIT,
} from "@getpaseo/protocol/preview-app-icon";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { NativePreviewShareSchema } from "@getpaseo/protocol/native-preview";
import { PreviewNavigationPathSchema } from "@getpaseo/protocol/preview-navigation";
import { AppState, Platform, Linking } from "react-native";
import {
  NativePreviewAuthenticationOwner,
  parsePreviewAuthReturn,
} from "@/features/mobile-viewer/preview-authentication/native/index";
import { createPreviewIdleController } from "@/features/preview-lifecycle/preview-idle/lifecycle/index";
import { createNativeSimulatorViewerOwner } from "./simulator-native-owner";
import { NativeModule, requireOptionalNativeModule } from "expo-modules-core";
import { Buffer } from "buffer";
import * as Crypto from "expo-crypto";
import { z } from "zod";
import {
  PreviewLeaseSchema,
  PreviewLeaseStatusSchema,
  previewIdleTimeoutMs,
  type PreviewIdleSettings,
  previewLeaseDeadline,
} from "@getpaseo/protocol/preview-idle";
import {
  PREVIEW_CREDIT_WINDOW as WINDOW,
  PREVIEW_FRAME_BYTES as FRAME,
  PreviewCreditSchema,
  PreviewDenialSchema,
  PreviewDiagnosticEntrySchema,
  PreviewTargetSchema,
  type PreviewDiagnosticEntry,
  type PreviewTarget,
} from "@getpaseo/protocol/client-preview";
import {
  registerRemotePreviewCleanup,
  resolveNativeRemotePreview,
} from "@/features/remote-routes/remote-access/client";
import { useSessionStore } from "@/stores/session-store";
import {
  getAccountAccessToken,
  getAccountSessionGeneration,
} from "@/features/account-billing/account";
import {
  createChannelAccountPreviewTransport,
  runAccountPreviewRestore,
} from "@/features/remote-routes/device-restore";
import type {
  ClientPreviewBridge,
  PreviewAccountGrantSync,
  PreviewQuickAccessAction,
  PreviewWorkspaceRequest,
} from "./contracts";
import { parsePreviewQuickAccessAction, serializePreviewQuickAccessPayload } from "./quick-access";
import { phonePreviewV1Unavailable } from "./phone-v1";
import { enrollmentFailure, PreviewEnrollmentFailure } from "./enrollment-diagnostic";
import {
  exchange,
  nativeRequest,
  nativeRequestWithRoute,
  openNativeChannel,
  type NativeChannel,
} from "./native-channel";

interface Event {
  type: string;
  viewerId: string;
  streamId: string;
  data?: string;
  source?: string;
  level?: string;
  code?: string;
  line?: number;
  status?: number;
  nativeErrorCode?: number;
  messageLength?: number;
  fingerprint?: string;
  mainFrame?: boolean;
  rendererCrashed?: boolean;
}
declare class PreviewNative extends NativeModule<{ onPreviewEvent: (event: Event) => void }> {
  authPrompt?(id: string, json: string): void;
  authLaunch?(id: string, json: string): Promise<void>;
  authComplete?(id: string, json: string): Promise<void>;
  authRetire?(id: string, scope: string): void;
  readConnections(): Promise<string>;
  saveConnection(json: string): Promise<void>;
  removeAccountConnection?(connectionId: string, serverId: string): Promise<void>;
  removeManualConnection?(expectedRecord: string): Promise<void>;
  openViewer(
    id: string,
    label: string,
    expiresAt: number,
    workspaceTools: boolean,
    expanded: boolean,
  ): ReturnType<ClientPreviewBridge["open"]>;
  openViewerAtPath?(
    id: string,
    label: string,
    expiresAt: number,
    workspaceTools: boolean,
    expanded: boolean,
    initialPath: string,
  ): ReturnType<ClientPreviewBridge["open"]>;
  presentViewer(id: string, expanded: number): Promise<void>;
  captureViewer?(id: string): void;
  updateQuickAccess?(id: string, json: string): void;
  viewerState(id: string): ReturnType<ClientPreviewBridge["state"]>;
  closeViewer(id: string, reason: string): void;
  resumeViewer(id: string, generation: number): void;
  statusFresh(id: string, generation: number): void;
  /** Opt in to bounded retention of a device-access document after contact is lost. */
  allowContactHold?(id: string): void;
  /** The host denied access: the viewer discards device access instead of holding it. */
  accessDenied?(id: string): void;
  updateIdleDeadline?(id: string, deadlineAt: number): void;
  updateLeaseExpiry?(id: string, expiresAt: number): void;
  idleKeepRunningFailed?(id: string): void;
  reportIdleStopFailed?(id: string): void;
  startStream(id: string): void;
  grantCredit(id: string, bytes: number): void;
  closeStream(id: string): void;
  writeStream(id: string, data: string): Promise<void>;
}

function validateInitialPreviewPath(
  native: PreviewNative,
  remoteInput: Parameters<ClientPreviewBridge["open"]>[0]["remote"],
  initialPath: Parameters<ClientPreviewBridge["open"]>[0]["initialPath"],
): void {
  if (initialPath !== undefined) {
    if (!remoteInput || !PreviewNavigationPathSchema.safeParse(initialPath).success)
      throw new Error("PREVIEW_ACCESS_DENIED");
    // Older installed modules retain root-page viewing without silently dropping a deep link.
    if (initialPath !== "/" && !native.openViewerAtPath)
      throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  }
}

const Offer = PreviewOfferSchema;
const ConnectionSchema = z
  .object({
    connectionId: z.string().min(1).max(200),
    label: z.string().max(80),
    credential: z.string().min(1).max(1024),
    offer: Offer,
    nativePreview: NativePreviewShareSchema.optional(),
    previewIdleSettings: z.literal(true).optional(),
  })
  .strict();
type Connection = z.infer<typeof ConnectionSchema>;
// Restored account grants live beside manual pairings. The prefix keeps a grant
// record from being re-associated on the next sync and from colliding with a
// host-issued enrollment id.
const ACCOUNT_GRANT_PREFIX = "account:";
interface QueuedDiagnostic {
  connection: Connection;
  remote?: PreviewTarget;
  entry: PreviewDiagnosticEntry;
}
const diagnosticQueue: QueuedDiagnostic[] = [];
let diagnosticFlush: Promise<void> | undefined;

function sameDiagnosticDestination(left: QueuedDiagnostic, right: QueuedDiagnostic): boolean {
  return (
    left.connection.credential === right.connection.credential &&
    left.connection.offer.serverId === right.connection.offer.serverId &&
    left.remote?.workspaceId === right.remote?.workspaceId &&
    left.remote?.scriptName === right.remote?.scriptName
  );
}

function queueDiagnostic(
  connection: Connection,
  remote: PreviewTarget | undefined,
  entry: PreviewDiagnosticEntry,
): void {
  diagnosticQueue.push({ connection, remote, entry });
  if (diagnosticQueue.length > 64) diagnosticQueue.shift();
  diagnosticFlush ??= flushDiagnostics().finally(() => {
    diagnosticFlush = undefined;
  });
}

async function flushDiagnostics(): Promise<void> {
  while (diagnosticQueue.length > 0) {
    const first = diagnosticQueue[0];
    if (!first) return;
    const batch = diagnosticQueue
      .filter((item) => sameDiagnosticDestination(first, item))
      .slice(0, 16);
    try {
      z.object({ accepted: z.literal(batch.length) })
        .strict()
        .parse(
          await nativeRequest(first.connection.offer, {
            type: "lyre.preview.diagnostics",
            credential: first.connection.credential,
            ...(first.remote ? { remote: first.remote } : {}),
            entries: batch.map(({ entry }) => entry),
          }),
        );
      for (const item of batch) diagnosticQueue.splice(diagnosticQueue.indexOf(item), 1);
    } catch {
      // Keep the bounded in-memory batch. The next preview event retries after connectivity returns.
      return;
    }
  }
}
interface Stream {
  channel?: NativeChannel;
  dead: boolean;
  sent: number;
  receiving: number;
  frames: number;
  writes: Promise<void>;
  sends: Promise<void>;
}
interface Viewer {
  authentication?: NativePreviewAuthenticationOwner;
  idle?: ReturnType<typeof createPreviewIdleController>;
  presentation?: Awaited<ReturnType<ClientPreviewBridge["open"]>>;
  id: string;
  connection: Connection;
  token: string;
  expiresAt: number;
  renewable?: boolean;
  idleSettings?: PreviewIdleSettings;
  streams: Map<string, Stream>;
  expiry: ReturnType<typeof setTimeout>;
  remote?: { workspaceId: string; scriptName: string };
  lastInteractionSentAt?: number;
  idleStatusSupported?: boolean;
  status?: ReturnType<typeof setTimeout>;
  suspended?: boolean;
  /** The native viewer kept its document through lost contact and awaits authorization. */
  held?: boolean;
  resumeGeneration?: number;
  pendingResume?: number;
  pendingStatus?: number;
  statusBusy?: boolean;
  statusChannel?: NativeChannel;
  statusAbort?: AbortController;
  statusStartedAt?: number;
}
function presentationMode(expanded?: boolean): number {
  if (expanded === undefined) return -1;
  return expanded ? 1 : 0;
}

/** Answers that retire this viewer however old the request that received them is. */
const FINAL_PREVIEW_CODES = new Set([
  "PREVIEW_SOURCE_CHANGED",
  "PREVIEW_ACCESS_REVOKED",
  "PREVIEW_PAID_REQUIRED",
  "PREVIEW_SESSION_EXPIRED",
]);

function previewCode(error: unknown): string {
  return error instanceof Error ? error.message : "";
}

/** A revocation can answer a request in place of its reply; it is never ordinary data. */
async function previewExchange(channel: NativeChannel, input: unknown): Promise<unknown> {
  const reply = await exchange(channel, input);
  if ((reply as { type?: unknown } | null)?.type === "lyre.preview.revoked")
    throw new Error("PREVIEW_ACCESS_REVOKED");
  return reply;
}

let bridge: ClientPreviewBridge | undefined;
import { protectPreviewBridge } from "./safety-bridge";
import { sharedAppBlocks } from "./safety-store";

export function getClientPreviewBridge(): ClientPreviewBridge | undefined {
  if (bridge) return protectPreviewBridge(bridge, { singleViewer: true });
  if (Platform.OS !== "android" && Platform.OS !== "ios") return undefined;
  const native = requireOptionalNativeModule<PreviewNative>("AmbleClientPreview");
  if (!native) return undefined;
  const workspaceListeners = new Set<(request: PreviewWorkspaceRequest) => void>();
  const interactionListeners = new Set<(viewerId: string) => void>();
  const quickAccessListeners = new Set<(action: PreviewQuickAccessAction) => void>();
  const diagnostics: PreviewDiagnosticEntry[] = [];
  const diagnosticListeners = new Set<(entry: PreviewDiagnosticEntry) => void>();
  let viewer: Viewer | undefined;
  const supportsAuth = !!(
    native.authPrompt &&
    native.authLaunch &&
    native.authComplete &&
    native.authRetire
  );
  if (supportsAuth)
    Linking?.addEventListener("url", (event) => {
      const attempt = parsePreviewAuthReturn(event.url);
      const owner = viewer;
      if (!attempt || !owner?.authentication?.canReturn(attempt)) return;
      owner.authentication.action("return", attempt);
      // Android's return opens the Expo activity; bring the retained private viewer back.
      if (Platform.OS === "android")
        void native
          .presentViewer(owner.id, -1)
          .catch(() => owner.authentication?.documentChanged());
    });
  let opening = false,
    generation = 0;
  let openingServerId: string | undefined;
  let openingConnectionId: string | undefined;
  const simulator = createNativeSimulatorViewerOwner({
    connections: readStoredConnections,
    remoteConnection: resolveNativeRemotePreview,
    supportsFrameV3: (serverId) =>
      useSessionStore.getState().sessions[serverId]?.serverInfo?.features?.nativePreviewFrames ===
      true,
    supportsIdleV4: (serverId) =>
      useSessionStore.getState().sessions[serverId]?.serverInfo?.features?.nativePreviewIdle,
    supportsIdleSettings: (serverId) =>
      useSessionStore.getState().sessions[serverId]?.serverInfo?.features?.previewIdleSettings ===
      true,
    background: (close) => {
      const subscription = AppState.addEventListener("change", (state) => {
        if (state !== "active") close();
      });
      return () => subscription.remove();
    },
  });
  registerRemotePreviewCleanup(async (serverId) => {
    simulator.close(serverId);
    if (openingServerId === serverId) generation++;
    if (viewer?.remote && viewer.connection.offer.serverId === serverId)
      await closeViewer(viewer.id, "PREVIEW_IDENTITY_CHANGED");
  });
  async function readStoredConnections() {
    try {
      return z
        .array(ConnectionSchema)
        .max(256)
        .parse(JSON.parse(await native!.readConnections()));
    } catch (error) {
      console.warn(
        "PREVIEW_STORAGE_READ_FAILED",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw error;
    }
  }
  const accountSyncs = new Map<string, Promise<PreviewAccountGrantSync>>();
  let accountSyncTail: Promise<void> = Promise.resolve();
  function syncAccountGrants(input?: { serverId: string }) {
    const key = input?.serverId ?? "*";
    const existing = accountSyncs.get(key);
    if (existing) return existing;
    const run = accountSyncTail.then(() => restoreAccountGrants(input));
    accountSyncTail = run.then(
      () => undefined,
      () => undefined,
    );
    accountSyncs.set(key, run);
    void run.finally(() => accountSyncs.delete(key)).catch(() => undefined);
    return run;
  }
  async function restoreAccountGrants(input?: { serverId: string }) {
    if (phonePreviewV1Unavailable(Platform.OS, "shared-app"))
      return { associated: 0, grants: 0, failures: 0, code: "PREVIEW_CLIENT_UNAVAILABLE" };
    const token = await getAccountAccessToken().catch(() => null);
    if (!token) return { associated: 0, grants: 0, failures: 0, code: "ACCOUNT_AUTH_REQUIRED" };
    const accountGeneration = getAccountSessionGeneration();
    const saved = (
      await Promise.all(
        (
          await readStoredConnections()
        ).map(async (record) =>
          (await sharedAppBlocks.blocked(record.offer.serverId, record.offer.daemonPublicKeyB64))
            ? null
            : record,
        ),
      )
    ).filter((record) => record !== null);
    const offers = new Map(saved.map((record) => [record.offer.serverId, record.offer]));
    const run = await runAccountPreviewRestore(
      {
        savedConnections: async () =>
          saved
            .filter((record) => !record.connectionId.startsWith(ACCOUNT_GRANT_PREFIX))
            .map((record) => ({
              connectionId: record.connectionId,
              credential: record.credential,
              offer: record.offer,
            })),
        getAccessToken: async () => token,
        transport: createChannelAccountPreviewTransport({
          open: async (offer) => {
            if (await sharedAppBlocks.blocked(offer.serverId, offer.daemonPublicKeyB64))
              throw new Error("PREVIEW_ACCESS_DENIED");
            return openNativeChannel(offer);
          },
          exchange: (channel, value) => exchange(channel, value),
        }),
        storeGrants: async (grants, restoredHosts) => {
          if (getAccountSessionGeneration() !== accountGeneration)
            throw new Error("ACCOUNT_AUTH_REQUIRED");
          const returned = new Set(grants.map((grant) => `${grant.serverId}:${grant.appId}`));
          for (const record of saved) {
            if (
              record.connectionId.startsWith(ACCOUNT_GRANT_PREFIX) &&
              restoredHosts.includes(record.offer.serverId) &&
              !returned.has(
                `${record.offer.serverId}:${record.connectionId.slice(ACCOUNT_GRANT_PREFIX.length)}`,
              )
            ) {
              if (!native!.removeAccountConnection) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
              try {
                await native!.removeAccountConnection(record.connectionId, record.offer.serverId);
              } catch {
                throw new Error("PREVIEW_STORAGE_CLEAR_FAILED");
              }
              // The host withdrew this grant: its open viewer must not outlive it.
              if (opening && openingConnectionId === record.connectionId) generation++;
              const owner = viewer;
              if (
                owner &&
                !owner.remote &&
                owner.connection.connectionId === record.connectionId &&
                owner.connection.offer.serverId === record.offer.serverId
              )
                void closeViewer(owner.id, "PREVIEW_ACCESS_REVOKED", false);
            }
          }
          for (const grant of grants) {
            const offer = offers.get(grant.serverId);
            if (!offer) continue;
            if (await sharedAppBlocks.blocked(offer.serverId, offer.daemonPublicKeyB64)) continue;
            const label = grant.target.scriptName.trim().slice(0, 80) || "Account app";
            try {
              await native!.saveConnection(
                JSON.stringify(
                  ConnectionSchema.parse({
                    connectionId: `${ACCOUNT_GRANT_PREFIX}${grant.appId}`,
                    label,
                    credential: grant.credential,
                    offer,
                  }),
                ),
              );
            } catch {
              throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
            }
          }
        },
      },
      input?.serverId,
    );
    return {
      associated: run.associated.length,
      grants: run.grants.length,
      failures: run.failures.length,
      code: run.code,
    };
  }
  function closeStream(owner: Viewer, id: string) {
    const stream = owner.streams.get(id);
    if (!stream) return;
    stream.dead = true;
    stream.channel?.close();
    owner.streams.delete(id);
    native!.closeStream(id);
  }
  async function closeViewer(id: string, reason: string, cancelOpening = true) {
    if (opening && cancelOpening) generation++;
    const owner = viewer;
    if (!owner || owner.id !== id) return;
    viewer = undefined;
    owner.authentication?.close();
    owner.idle?.dispose();
    clearTimeout(owner.expiry);
    clearTimeout(owner.status);
    owner.statusAbort?.abort();
    owner.statusChannel?.close();
    for (const stream of owner.streams.keys()) closeStream(owner, stream);
    native!.closeViewer(id, reason);
    try {
      await nativeRequest(owner.connection.offer, {
        type: "lyre.preview.close",
        credential: owner.connection.credential,
        token: owner.token,
        ...(owner.remote ? { remote: owner.remote } : {}),
      });
    } catch {
      console.warn("PREVIEW_LEASE_CLOSE_UNAVAILABLE");
    }
  }
  function fail(owner: Viewer, code: string) {
    void closeViewer(owner.id, code);
  }
  function withdrawDeviceAccess(owner: Viewer) {
    native!.accessDenied?.(owner.id);
  }
  function handleStatusFailure(
    owner: Viewer,
    error: unknown,
    requestedResume?: number,
    requestedStatus?: number,
  ) {
    if (viewer === owner) {
      const code = previewCode(error);
      if (code === "PREVIEW_SOURCE_CHANGED") {
        fail(owner, code);
        return;
      }
      // A denial is never a connection drop: a held document closes at once, and any other
      // viewer withdraws device access before it asks the host again.
      const heldDenial = code === "PREVIEW_ACCESS_DENIED" && owner.held === true;
      if (code === "PREVIEW_ACCESS_DENIED" && !heldDenial) withdrawDeviceAccess(owner);
      const final = heldDenial || FINAL_PREVIEW_CODES.has(code);
      if (!final && requestedResume !== undefined && requestedResume !== owner.resumeGeneration)
        return;
      queueDiagnostic(owner.connection, owner.remote, {
        occurredAt: Date.now(),
        source: CLIENT_PREVIEW_DIAGNOSTIC_SOURCE_EMIT,
        level: "error",
        code: "PREVIEW_MOBILE_STATUS_FAILED",
      });
      if (
        !final &&
        (code === "PREVIEW_DISCONNECTED" ||
          code === "PREVIEW_CONNECTION_TIMEOUT" ||
          (code === "PREVIEW_ACCESS_DENIED" && requestedResume === undefined))
      ) {
        // An unavailable lease is not a revoked grant. Stop its streams and let
        // the native watchdog hide the document before fresh admission on resume.
        if (code === "PREVIEW_ACCESS_DENIED") {
          owner.suspended = true;
          for (const id of owner.streams.keys()) closeStream(owner, id);
        }
        // Native watchdogs and the original lease deadline remain authoritative.
        owner.status = setTimeout(() => {
          void checkStatus(
            owner,
            requestedResume === owner.resumeGeneration ? requestedResume : undefined,
            requestedStatus,
          );
        }, 500);
        return;
      }
      fail(owner, final || code === "PREVIEW_ACCESS_DENIED" ? code : "PREVIEW_DISCONNECTED");
    }
  }
  async function recoverLease({
    owner,
    error,
    requestedResume,
    abort,
    request,
  }: {
    owner: Viewer;
    error: unknown;
    requestedResume: number | undefined;
    abort: AbortController;
    request(input: unknown): Promise<unknown>;
  }): Promise<boolean> {
    if (
      !(error instanceof Error && error.message === "PREVIEW_ACCESS_DENIED") ||
      owner.held ||
      requestedResume === undefined ||
      owner.resumeGeneration !== requestedResume ||
      viewer !== owner ||
      abort.signal.aborted ||
      Date.now() >= owner.expiresAt
    )
      throw error;
    withdrawDeviceAccess(owner);
    // A restarted host has no ephemeral lease. Reauthorize the exact saved
    // credential and target on the pinned route; never reuse the denied token.
    for (const id of owner.streams.keys()) closeStream(owner, id);
    const lease = PreviewLeaseSchema.parse(
      await request({
        type: "lyre.preview.open",
        credential: owner.connection.credential,
        ...(owner.remote ? { remote: owner.remote } : {}),
      }),
    );
    if (viewer !== owner || abort.signal.aborted || owner.resumeGeneration !== requestedResume) {
      await nativeRequest(owner.connection.offer, {
        type: "lyre.preview.close",
        credential: owner.connection.credential,
        token: lease.token,
        ...(owner.remote ? { remote: owner.remote } : {}),
      }).catch(() => {});
      return false;
    }
    owner.token = lease.token;
    owner.renewable = lease.renewable === true && typeof native!.updateLeaseExpiry === "function";
    ownClockDeadline(lease);
    owner.idleSettings = lease.idleSettings;
    owner.idle?.sync([
      {
        key: owner.id,
        identity: owner.id,
        timeoutMs: previewIdleTimeoutMs(
          "version" in owner.connection.offer ? "local" : "relay",
          owner.idleSettings,
        ),
      },
    ]);
    owner.authentication?.documentChanged();
    // Recovery may shorten, but never extends, the admitted viewer lifetime.
    owner.expiresAt = Math.min(owner.expiresAt, lease.expiresAt);
    clearTimeout(owner.expiry);
    owner.expiry = setTimeout(
      () => {
        void closeViewer(owner.id, "PREVIEW_SESSION_EXPIRED");
      },
      Math.max(0, owner.expiresAt - Date.now()),
    );
    if (Date.now() >= owner.expiresAt) throw new Error("PREVIEW_SESSION_EXPIRED");
    return true;
  }
  async function checkIdleStatus(
    owner: Viewer,
    abort: AbortController,
    request: (input: unknown) => Promise<unknown>,
  ): Promise<boolean> {
    if (owner.idleStatusSupported === false) return true;
    try {
      const rawIdle = await request({
        type: "lyre.preview.idle-status",
        credential: owner.connection.credential,
        token: owner.token,
        ...(owner.remote ? { remote: owner.remote } : {}),
      });
      const denial = PreviewDenialSchema.safeParse(rawIdle);
      if (denial.success && denial.data.code === "PREVIEW_ACCESS_DENIED")
        throw new Error("PREVIEW_ACCESS_DENIED");
      const idle = z
        .object({
          active: z.literal(true),
          idleDeadlineAt: z.number().optional(),
          appRunning: z.boolean().optional(),
          idleStopFailed: z.boolean().optional(),
        })
        .strict()
        .parse(rawIdle);
      if (viewer !== owner || abort.signal.aborted) return false;
      owner.idleStatusSupported = true;
      native!.updateIdleDeadline?.(owner.id, idle.idleDeadlineAt ?? 0);
      if (idle.appRunning === false) {
        await closeViewer(owner.id, "PREVIEW_APP_STOPPED");
        return false;
      }
      if (idle.idleStopFailed) native!.reportIdleStopFailed?.(owner.id);
    } catch (error) {
      // A revocation is never swallowed as an optional check.
      if (FINAL_PREVIEW_CODES.has(previewCode(error))) throw error;
      if (previewCode(error).includes("PREVIEW_ACCESS_DENIED")) {
        // Older hosts deny this unknown request. A host that already answered it is denying access.
        if (owner.idleStatusSupported) throw error;
        owner.idleStatusSupported = false;
      }
    }
    return true;
  }

  /** Only a lease this viewer can renew is safe to judge on this device's clock. */
  function ownClockDeadline(lease: z.infer<typeof PreviewLeaseSchema>) {
    if (lease.renewable === true && typeof native!.updateLeaseExpiry === "function")
      lease.expiresAt = previewLeaseDeadline(lease.expiresAt, Date.now());
  }

  /** Apply a renewable lease answer: its expiry and the idle policy the host now wants. */
  function applyLeaseStatus(owner: Viewer, statusReply: z.infer<typeof PreviewLeaseStatusSchema>) {
    if (!owner.renewable || statusReply.expiresAt === undefined) return;
    if (Date.now() >= owner.expiresAt) throw new Error("PREVIEW_SESSION_EXPIRED");
    const expiresAt = previewLeaseDeadline(statusReply.expiresAt, Date.now());
    if (expiresAt !== owner.expiresAt) {
      owner.expiresAt = expiresAt;
      clearTimeout(owner.expiry);
      owner.expiry = setTimeout(
        () => {
          if (viewer === owner) void closeViewer(owner.id, "PREVIEW_SESSION_EXPIRED");
        },
        Math.max(0, owner.expiresAt - Date.now()),
      );
      native!.updateLeaseExpiry?.(owner.id, owner.expiresAt);
    }
    owner.idleSettings = statusReply.idleSettings ?? owner.idleSettings;
    owner.idle?.sync([
      {
        key: owner.id,
        identity: owner.id,
        timeoutMs: previewIdleTimeoutMs(
          "version" in owner.connection.offer ? "local" : "relay",
          owner.idleSettings,
        ),
      },
    ]);
  }

  async function checkStatus(owner: Viewer, resumeGeneration?: number, statusGeneration?: number) {
    if (viewer !== owner) return;
    clearTimeout(owner.status);
    if (resumeGeneration !== undefined) owner.pendingResume = resumeGeneration;
    if (statusGeneration !== undefined) owner.pendingStatus = statusGeneration;
    if (owner.statusBusy) return;
    const requestedResume = owner.pendingResume;
    const requestedStatus = owner.pendingStatus;
    owner.pendingResume = undefined;
    owner.pendingStatus = undefined;
    owner.statusBusy = true;
    owner.statusStartedAt = Date.now();
    const abort = new AbortController();
    owner.statusAbort = abort;
    let channel: NativeChannel | undefined;
    const request = async (input: unknown) => {
      channel?.close();
      channel = await openNativeChannel(owner.connection.offer, abort.signal);
      if (viewer !== owner || abort.signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
      owner.statusChannel = channel;
      return previewExchange(channel, input);
    };
    const status = () =>
      request({
        type: "lyre.preview.status",
        credential: owner.connection.credential,
        token: owner.token,
        ...(owner.renewable ? { renewLease: true } : {}),
        ...(owner.remote ? { remote: owner.remote } : {}),
      });
    try {
      let result: unknown;
      try {
        result = await status();
      } catch (error) {
        if (!(await recoverLease({ owner, error, requestedResume, abort, request }))) return;
        result = await status();
      }
      const statusReply = PreviewLeaseStatusSchema.parse(result);
      if (viewer !== owner) return;
      applyLeaseStatus(owner, statusReply);
      if (!(await checkIdleStatus(owner, abort, request))) return;
      if (requestedResume !== undefined && owner.resumeGeneration === requestedResume) {
        owner.suspended = false;
        owner.held = false;
        native!.resumeViewer(owner.id, requestedResume);
      }
      if (requestedStatus !== undefined && !owner.suspended)
        native!.statusFresh(owner.id, requestedStatus);
    } catch (error) {
      handleStatusFailure(owner, error, requestedResume, requestedStatus);
    } finally {
      channel?.close();
      owner.statusChannel = undefined;
      owner.statusAbort = undefined;
      owner.statusBusy = false;
      if (viewer === owner) {
        if (owner.pendingResume !== undefined || owner.pendingStatus !== undefined)
          void checkStatus(owner);
      }
    }
  }
  async function openStream(owner: Viewer, id: string) {
    if (owner.streams.size >= 8 || owner.streams.has(id)) {
      fail(owner, "PREVIEW_CONNECTION_LIMIT");
      return;
    }
    const stream: Stream = {
      dead: false,
      sent: 0,
      receiving: 0,
      frames: 0,
      writes: Promise.resolve(),
      sends: Promise.resolve(),
    };
    owner.streams.set(id, stream);
    try {
      const channel = await openNativeChannel(owner.connection.offer);
      stream.channel = channel;
      if (stream.dead || owner !== viewer) {
        channel.close();
        return;
      }
      const response = await previewExchange(channel, {
        type: "lyre.preview.connect",
        credential: owner.connection.credential,
        token: owner.token,
        ...(owner.remote ? { remote: owner.remote } : {}),
        flowControl: "credit-v1",
        receiveWindow: WINDOW,
      });
      z.object({
        ready: z.literal(true),
        flowControl: z.literal("credit-v1"),
        receiveWindow: z.literal(WINDOW),
      }).parse(response);
      if (stream.dead || owner !== viewer) {
        channel.close();
        return;
      }
      channel.closed(() => closeStream(owner, id));
      channel.message((data) => {
        if (stream.dead) return;
        if (typeof data === "string") {
          try {
            if (data.length > 256) throw new Error();
            const control = JSON.parse(data);
            if (control.type === "lyre.preview.source-changed") {
              fail(owner, "PREVIEW_SOURCE_CHANGED");
              return;
            }
            if (control.type === "lyre.preview.revoked") {
              fail(owner, "PREVIEW_ACCESS_REVOKED");
              return;
            }
            const credit = PreviewCreditSchema.parse(control);
            if (credit.bytes > stream.sent) throw new Error();
            stream.sent -= credit.bytes;
            native!.grantCredit(id, credit.bytes);
          } catch {
            fail(owner, "PREVIEW_CREDIT_DENIED");
          }
          return;
        }
        if (
          !(data instanceof ArrayBuffer) ||
          data.byteLength === 0 ||
          data.byteLength > FRAME ||
          stream.receiving + data.byteLength > WINDOW ||
          stream.frames >= 64
        ) {
          fail(owner, "PREVIEW_FRAME_DENIED");
          return;
        }
        stream.receiving += data.byteLength;
        stream.frames++;
        // Serialize asynchronous native calls, retaining at most the negotiated window.
        stream.writes = stream.writes
          .then(async () => {
            if (stream.dead) return undefined;
            await native!.writeStream(id, Buffer.from(data).toString("base64"));
            if (stream.dead) return undefined;
            stream.receiving -= data.byteLength;
            stream.frames--;
            await channel.send(
              JSON.stringify({ type: "lyre.preview.credit", bytes: data.byteLength }),
            );
            return undefined;
          })
          .catch(() => closeStream(owner, id));
      });
      native!.startStream(id);
    } catch (error) {
      const current = !stream.dead && viewer === owner;
      queueDiagnostic(owner.connection, owner.remote, {
        occurredAt: Date.now(),
        source: CLIENT_PREVIEW_DIAGNOSTIC_SOURCE_EMIT,
        level: "error",
        code: "PREVIEW_MOBILE_STREAM_FAILED",
      });
      closeStream(owner, id);
      // A retired stream's late answer says nothing about the current lease.
      if (current) handleStreamDenial(owner, previewCode(error));
    }
  }
  function handleStreamDenial(owner: Viewer, code: string): void {
    if (FINAL_PREVIEW_CODES.has(code)) fail(owner, code);
    else if (code === "PREVIEW_ACCESS_DENIED") {
      if (owner.held) fail(owner, code);
      else withdrawDeviceAccess(owner);
    }
  }
  function handleDiagnostic(owner: Viewer, event: Event) {
    const parsed = PreviewDiagnosticEntrySchema.safeParse({
      occurredAt: Date.now(),
      // COMPAT(lyreWireNames): native modules report the current spelling; the wire keeps the v0.1.11 one.
      source: isWireName(CLIENT_PREVIEW_DIAGNOSTIC_SOURCES, event.source)
        ? CLIENT_PREVIEW_DIAGNOSTIC_SOURCE_EMIT
        : event.source,
      level: event.level,
      code: event.code,
      ...(event.line === undefined ? {} : { line: event.line }),
      ...(event.status === undefined ? {} : { status: event.status }),
      ...(event.nativeErrorCode === undefined ? {} : { nativeErrorCode: event.nativeErrorCode }),
      ...(event.messageLength === undefined ? {} : { messageLength: event.messageLength }),
      ...(event.fingerprint === undefined ? {} : { fingerprint: event.fingerprint }),
      ...(event.mainFrame === undefined ? {} : { mainFrame: event.mainFrame }),
      ...(event.rendererCrashed === undefined ? {} : { rendererCrashed: event.rendererCrashed }),
    });
    if (!parsed.success) {
      fail(owner, "PREVIEW_IPC_DENIED");
      return;
    }
    queueDiagnostic(owner.connection, owner.remote, parsed.data);
    // Keep a bounded local copy so the app tools can show the codes a developer
    // needs without opening the host log. Info-level transport notes stay out.
    if (parsed.data.level !== "info") {
      diagnostics.push(parsed.data);
      if (diagnostics.length > 50) diagnostics.shift();
      for (const listener of diagnosticListeners) listener(parsed.data);
    }
    return;
  }
  function handleWorkspace(owner: Viewer, event: Event) {
    if (
      !owner.remote ||
      !["library", "agent", "tools", "screenshot", "capture"].includes(event.streamId)
    )
      return;
    // iOS hands the tools sheet a capture taken while the viewer was still visible.
    const carriesImage = event.streamId === "screenshot" || event.streamId === "capture";
    if (
      carriesImage &&
      (!event.data ||
        event.data.length > 5_400_000 ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(event.data))
    )
      return;
    const request: PreviewWorkspaceRequest = {
      serverId: owner.connection.offer.serverId,
      workspaceId: owner.remote.workspaceId,
      action: event.streamId as PreviewWorkspaceRequest["action"],
      ...(carriesImage ? { imageDataUrl: event.data } : {}),
      expanded: event.data === "true",
    };
    for (const listener of workspaceListeners) listener(request);
    return;
  }
  function handleQuickAccess(owner: Viewer, event: Event) {
    // Quick-access actions exist only for the admitted developer viewer.
    if (!owner.remote || viewer !== owner) return;
    const action = parsePreviewQuickAccessAction(event.streamId, event.data);
    if (!action) return;
    for (const listener of quickAccessListeners) listener(action);
  }
  function handleStatus(owner: Viewer, event: Event) {
    const eventGeneration = Number(event.streamId);
    if (!Number.isSafeInteger(eventGeneration) || eventGeneration < 1) {
      fail(owner, "PREVIEW_IPC_DENIED");
      return;
    }
    if (!owner.suspended) void checkStatus(owner, undefined, eventGeneration);
    return;
  }
  function handleResume(owner: Viewer, event: Event) {
    // Lost contact: the native viewer keeps its document, and every host stream closes.
    const lostContact = event.type === "reconnect" || event.type === "hold";
    if (event.type === "authSuspended") owner.authentication?.suspend(true);
    else if (event.type === "suspended" || lostContact) owner.authentication?.suspend(false);
    const eventGeneration = Number(event.streamId);
    if (!Number.isSafeInteger(eventGeneration) || eventGeneration < 1) {
      fail(owner, "PREVIEW_IPC_DENIED");
      return;
    }
    owner.idle?.check();
    if (viewer !== owner) return;
    if (lostContact && owner.connection.connectionId.startsWith(ACCOUNT_GRANT_PREFIX)) {
      void syncAccountGrants({ serverId: owner.connection.offer.serverId }).catch(() =>
        console.warn("PREVIEW_CONNECTION_FAILED"),
      );
    }
    // Repeated resume ticks keep a hold; any ordinary suspension ends it.
    if (event.type !== "resume") owner.held = event.type === "hold";
    owner.suspended = true;
    owner.pendingStatus = undefined;
    const newGeneration = owner.resumeGeneration !== eventGeneration;
    owner.resumeGeneration = eventGeneration;
    clearTimeout(owner.status);
    // Native resume ticks also drive recovery while React Native's background
    // timers are paused. Cancel an obsolete status exchange before retrying.
    retirePendingStatus(owner, event, newGeneration);
    if (lostContact) for (const id of owner.streams.keys()) closeStream(owner, id);
    if (event.type !== "suspended" && event.type !== "authSuspended")
      void checkStatus(owner, eventGeneration);
    return;
  }
  function retirePendingStatus(owner: Viewer, event: Event, newGeneration: boolean) {
    if (
      newGeneration ||
      event.type === "reconnect" ||
      event.type === "hold" ||
      (owner.statusStartedAt !== undefined && Date.now() - owner.statusStartedAt >= 10000)
    ) {
      owner.statusAbort?.abort();
      owner.statusChannel?.close();
    }
  }
  function handleData(owner: Viewer, event: Event) {
    const stream = owner.streams.get(event.streamId);
    if (!stream || stream.dead || !stream.channel || !event.data || event.data.length > 87384) {
      fail(owner, "PREVIEW_FRAME_DENIED");
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = Buffer.from(event.data, "base64");
    } catch {
      fail(owner, "PREVIEW_FRAME_DENIED");
      return;
    }
    if (bytes.length === 0 || bytes.length > FRAME || stream.sent + bytes.length > WINDOW) {
      fail(owner, "PREVIEW_BUFFER_LIMIT");
      return;
    }
    stream.sent += bytes.length;
    stream.sends = stream.sends
      .then(async () => {
        if (!stream.dead) await stream.channel!.send(Uint8Array.from(bytes).buffer);
        return undefined;
      })
      .catch(() => closeStream(owner, event.streamId));
  }
  function keepViewerRunning(owner: Viewer): void {
    void nativeRequest(owner.connection.offer, {
      type: "lyre.preview.keep-running",
      credential: owner.connection.credential,
      token: owner.token,
      ...(owner.remote ? { remote: owner.remote } : {}),
    })
      .then((response) => {
        if (viewer === owner) {
          const value = z
            .object({ active: z.literal(true), idleDeadlineAt: z.number().optional() })
            .strict()
            .parse(response);
          native!.updateIdleDeadline?.(owner.id, value.idleDeadlineAt ?? 0);
        }
        return undefined;
      })
      .catch(() => {
        if (viewer === owner) native!.idleKeepRunningFailed?.(owner.id);
      });
  }

  function reportViewerInteraction(owner: Viewer): void {
    if (owner.suspended || Date.now() < (owner.lastInteractionSentAt ?? 0) + 1000) return;
    owner.lastInteractionSentAt = Date.now();
    void nativeRequest(owner.connection.offer, {
      type: "lyre.preview.activity",
      credential: owner.connection.credential,
      token: owner.token,
      ...(owner.remote ? { remote: owner.remote } : {}),
    }).catch(() => {
      // The status owner reports a revoked or disconnected lease.
    });
  }

  function recordViewerActivity(owner: Viewer) {
    if (owner.suspended) return false;
    owner.idle?.activity(owner.id);
    if (viewer !== owner) return false;
    for (const listener of interactionListeners) listener(owner.id);
    return true;
  }
  function handleAuthenticationEvent(owner: Viewer, event: Event): boolean {
    if (event.type === "authIntent") {
      if (event.data && !owner.suspended) owner.authentication?.accept(event.data);
      return true;
    }
    if (event.type === "authDocumentChanged") {
      owner.authentication?.documentChanged();
      return true;
    }
    if (event.type === "authAuthorized") {
      owner.authentication?.resumed();
      return true;
    }
    if (
      event.type === "authContinue" ||
      event.type === "authCancel" ||
      event.type === "authReturn"
    ) {
      let action: "continue" | "cancel" | "return" = "return";
      if (event.type === "authContinue") action = "continue";
      else if (event.type === "authCancel") action = "cancel";
      owner.authentication?.action(action, event.streamId);
      return true;
    }
    return false;
  }
  const resumeEvents = new Set([
    "suspended",
    "resume",
    "reconnect",
    "hold",
    "authSuspended",
    "authResume",
  ]);
  native.addListener("onPreviewEvent", (event) => {
    const owner = viewer;
    if (!owner || event.viewerId !== owner.id) return;
    if (handleAuthenticationEvent(owner, event)) return;
    if (event.type === "keepRunning") {
      if (recordViewerActivity(owner)) keepViewerRunning(owner);
      return;
    }
    if (event.type === "interaction") {
      if (recordViewerActivity(owner)) reportViewerInteraction(owner);
      return;
    }
    if (event.type === "diagnostic") {
      handleDiagnostic(owner, event);
      return;
    }
    if (event.type === "workspace") {
      handleWorkspace(owner, event);
      return;
    }
    if (event.type === "quickAccess") {
      handleQuickAccess(owner, event);
      return;
    }
    if (event.type === "status") {
      handleStatus(owner, event);
      return;
    }
    if (resumeEvents.has(event.type)) {
      handleResume(owner, event);
      return;
    }
    if (event.type === "open") {
      if (owner.suspended) {
        native!.closeStream(event.streamId);
        return;
      }
      void openStream(owner, event.streamId);
      return;
    }
    if (event.type === "closedViewer") {
      void closeViewer(owner.id, "PREVIEW_VIEWER_CLOSED");
      return;
    }
    if (event.type === "closed") {
      closeStream(owner, event.streamId);
      return;
    }
    if (event.type === "data") handleData(owner, event);
  });
  async function resolveConnection(
    connectionId: string | undefined,
    remoteInput: Parameters<ClientPreviewBridge["open"]>[0]["remote"],
  ) {
    const remote = remoteInput
      ? PreviewTargetSchema.parse({
          workspaceId: remoteInput.workspaceId,
          scriptName: remoteInput.scriptName,
        })
      : undefined;
    const remoteRecord = remoteInput
      ? await resolveNativeRemotePreview(remoteInput.serverId, {
          // COMPAT(previewOverlayDirect): request the tailnet direct endpoint only from a host
          // that advertises the listener; old hosts never receive the new request field.
          overlayDirect:
            useSessionStore.getState().sessions[remoteInput.serverId]?.serverInfo?.features
              ?.previewOverlayDirect === true,
        })
      : undefined;
    const connection = remoteRecord
      ? { ...remoteRecord, connectionId: remoteRecord.principalId }
      : (await readStoredConnections()).find((entry) => entry.connectionId === connectionId);
    return { remote, connection };
  }
  function reusableViewer(
    connectionId: string | undefined,
    remoteInput: Parameters<ClientPreviewBridge["open"]>[0]["remote"],
  ) {
    if (
      viewer &&
      !remoteInput &&
      !viewer.remote &&
      viewer.connection.connectionId === connectionId &&
      viewer.presentation
    )
      return viewer;
    return undefined;
  }
  function replacementViewer(
    remote: Parameters<ClientPreviewBridge["open"]>[0]["remote"],
    replace?: boolean,
  ) {
    return replace && remote && viewer?.remote ? viewer : undefined;
  }
  async function closePreviousViewer(previous: Viewer | undefined, requestGeneration: number) {
    if (!previous) return;
    await closeViewer(previous.id, "PREVIEW_VIEWER_CLOSED", false);
    if (requestGeneration !== generation) throw new Error("PREVIEW_VIEWER_CLOSED");
  }
  async function presentAdmittedViewer(
    connection: Connection,
    remote: PreviewTarget | undefined,
    lease: z.infer<typeof PreviewLeaseSchema>,
    expanded: boolean | undefined,
    initialPath?: string,
  ) {
    const id = Crypto.randomUUID();
    ownClockDeadline(lease);
    viewer = {
      id,
      connection,
      token: lease.token,
      expiresAt: lease.expiresAt,
      renewable: lease.renewable === true && typeof native!.updateLeaseExpiry === "function",
      idleSettings: lease.idleSettings,
      ...(remote ? { remote } : {}),
      streams: new Map(),
      expiry: setTimeout(
        () => {
          void closeViewer(id, "PREVIEW_SESSION_EXPIRED");
        },
        Math.max(0, lease.expiresAt - Date.now()),
      ),
    };
    const owner = viewer;
    if (supportsAuth) {
      const current = () => {
        if (viewer !== owner || owner.token !== lease.token || Date.now() >= owner.expiresAt)
          throw new Error("PREVIEW_AUTH_CHANGED");
      };
      owner.authentication = new NativePreviewAuthenticationOwner(
        {
          assertCurrent: current,
          async request(input, signal) {
            current();
            signal?.throwIfAborted();
            const reply = await nativeRequest(owner.connection.offer, {
              type: `lyre.preview.auth.${input.operation}`,
              credential: owner.connection.credential,
              token: owner.token,
              ...(owner.remote ? { remote: owner.remote } : {}),
              ...(input.intent ? { intent: input.intent } : {}),
              ...(input.attemptId ? { attemptId: input.attemptId } : {}),
              ...(input.operation === "status" ? { includePreviewAuthentication: true } : {}),
            });
            current();
            signal?.throwIfAborted();
            const denial = PreviewDenialSchema.safeParse(reply);
            if (
              denial.success &&
              input.operation === "status" &&
              denial.data.code === "PREVIEW_ACCESS_DENIED"
            )
              return { type: "lyre.preview.auth.status", state: "unavailable" };
            if (denial.success) throw new Error(denial.data.code);
            return reply;
          },
          async authorize() {
            current();
            if (owner.suspended) throw new Error("PREVIEW_AUTH_CHANGED");
            const reply = await nativeRequest(owner.connection.offer, {
              type: "lyre.preview.status",
              credential: owner.connection.credential,
              token: owner.token,
              ...(owner.remote ? { remote: owner.remote } : {}),
            });
            current();
            if (owner.suspended) throw new Error("PREVIEW_AUTH_CHANGED");
            z.object({ active: z.literal(true) })
              .strict()
              .parse(reply);
          },
          prompt: (json) => {
            current();
            native!.authPrompt!(owner.id, json);
          },
          launch: async (json) => {
            current();
            await native!.authLaunch!(owner.id, json);
            current();
          },
          complete: async (json) => {
            current();
            if (owner.suspended) throw new Error("PREVIEW_AUTH_CHANGED");
            await native!.authComplete!(owner.id, json);
            current();
            if (owner.suspended) throw new Error("PREVIEW_AUTH_CHANGED");
          },
          retire: (scope) => native!.authRetire!(owner.id, JSON.stringify(scope)),
        },
        connection.label,
      );
    }
    try {
      const args = [
        id,
        connection.label,
        lease.expiresAt,
        Boolean(remote),
        expanded ?? false,
      ] as const;
      const presentation =
        initialPath && initialPath !== "/"
          ? await native!.openViewerAtPath!(...args, initialPath)
          : await native!.openViewer(...args);
      if (viewer?.id !== id) throw new Error("PREVIEW_VIEWER_CLOSED");
      viewer.presentation = presentation;
      native!.allowContactHold?.(id);
      viewer.idle = createPreviewIdleController({
        now: Date.now,
        schedule: (callback, delayMs) => {
          const timer = setTimeout(callback, delayMs);
          return () => clearTimeout(timer);
        },
        close: () => {
          void closeViewer(id, "PREVIEW_VIEWER_CLOSED");
        },
      });
      viewer.idle.sync([
        {
          key: id,
          identity: id,
          timeoutMs: previewIdleTimeoutMs(
            "version" in connection.offer ? "local" : "relay",
            lease.idleSettings,
          ),
        },
      ]);
      return presentation;
    } catch (error) {
      await closeViewer(id, "PREVIEW_CLIENT_FAILED");
      throw error;
    }
  }
  bridge = {
    ...simulator.bridge,
    onViewerInteraction: (listener) => {
      interactionListeners.add(listener);
      return () => {
        interactionListeners.delete(listener);
      };
    },
    presentWorkspace: async (workspace, options) => {
      if (phonePreviewV1Unavailable(Platform.OS, "project")) return false;
      const owner = viewer;
      if (
        !owner?.remote ||
        owner.connection.offer.serverId !== workspace.serverId ||
        owner.remote.workspaceId !== workspace.workspaceId
      )
        return false;
      await native.presentViewer(owner.id, presentationMode(options?.expanded));
      return true;
    },
    onWorkspaceRequest: (listener) => {
      workspaceListeners.add(listener);
      return () => {
        workspaceListeners.delete(listener);
      };
    },
    canCapture: () => !!native.captureViewer,
    capture: async () => {
      const owner = viewer;
      // Capture needs an admitted developer viewer and a platform capture path.
      if (!owner?.remote || !native.captureViewer) return false;
      native.captureViewer(owner.id);
      return true;
    },
    previewDiagnostics: () => diagnostics,
    onDiagnostic: (listener) => {
      diagnosticListeners.add(listener);
      return () => {
        diagnosticListeners.delete(listener);
      };
    },
    updateQuickAccess: (payload) => {
      const owner = viewer;
      const activity = payload.activity;
      const json = serializePreviewQuickAccessPayload({
        ...payload,
        activity:
          activity &&
          owner?.connection.offer.serverId === activity.serverId &&
          owner.remote?.workspaceId === activity.workspaceId
            ? activity
            : undefined,
      });
      // Quick access is developer-only display data for the admitted viewer.
      if (!owner?.remote || !json || !native.updateQuickAccess) return;
      native.updateQuickAccess(owner.id, json);
    },
    onQuickAccessAction: (listener) => {
      quickAccessListeners.add(listener);
      return () => {
        quickAccessListeners.delete(listener);
      };
    },
    present: async (remote, options) => {
      if (phonePreviewV1Unavailable(Platform.OS, "project")) return false;
      // A link selects a page; resuming a retained document cannot satisfy that request.
      if (options?.initialPath !== undefined) return false;
      const owner = viewer;
      if (
        !owner ||
        !owner.remote ||
        owner.connection.offer.serverId !== remote.serverId ||
        owner.remote.workspaceId !== remote.workspaceId ||
        owner.remote.scriptName !== remote.scriptName
      )
        return false;
      // Bringing the Activity forward does not grant access: its existing resume handshake
      // leaves the WebView hidden until a fresh host status response authorizes it.
      await native.presentViewer(owner.id, presentationMode(options?.expanded));
      return true;
    },
    hostState: async () => {
      throw new Error("PREVIEW_HOST_UNAVAILABLE");
    },
    approve: async () => {
      throw new Error("PREVIEW_HOST_UNAVAILABLE");
    },
    revoke: async () => {
      throw new Error("PREVIEW_HOST_UNAVAILABLE");
    },
    appIcon: async ({ connectionId }) => {
      const record = (await readStoredConnections()).find(
        (entry) => entry.connectionId === connectionId,
      );
      if (!record) throw new Error("PREVIEW_ACCESS_DENIED");
      const response = await identityRequest(
        record.offer.serverId,
        "preview.link",
        record.credential,
        { type: "lyre.preview.link", credential: record.credential, includeAppIcon: true },
        () => openNativeChannel(record.offer),
        (channel, value) => exchange(channel, value, PREVIEW_APP_ICON_RESPONSE_LIMIT),
        { expectLinked: false },
      );
      return PreviewAppIconResponseSchema.parse(response).appIcon;
    },
    connections: async () =>
      (await readStoredConnections()).map(({ connectionId, label, nativePreview, offer }) => {
        const entry: {
          connectionId: string;
          label: string;
          appOnly?: true;
          serverId: string;
          daemonPublicKeyB64: string;
          nativePreview?: typeof nativePreview;
        } = {
          connectionId,
          label,
          serverId: offer.serverId,
          daemonPublicKeyB64: offer.daemonPublicKeyB64,
        };
        if (!connectionId.startsWith(ACCOUNT_GRANT_PREFIX)) entry.appOnly = true;
        if (nativePreview) entry.nativePreview = nativePreview;
        return entry;
      }),
    ...(native.removeManualConnection
      ? {
          forgetConnection: async (connectionId: string) => {
            if (
              !connectionId ||
              connectionId.startsWith(ACCOUNT_GRANT_PREFIX) ||
              connectionId.length > 200
            )
              throw new Error("PREVIEW_ACCESS_DENIED");
            let records: Connection[];
            try {
              records = await readStoredConnections();
            } catch {
              throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
            }
            const matches = records.filter((record) => record.connectionId === connectionId);
            if (matches.length !== 1) throw new Error("PREVIEW_ACCESS_DENIED");
            const record = matches[0]!;
            try {
              // The secure store compares the exact snapshot before its atomic write.
              await native.removeManualConnection!(JSON.stringify(record));
            } catch (error) {
              if (error instanceof Error && error.message === "PREVIEW_ACCESS_DENIED") throw error;
              // eslint-disable-next-line preserve-caught-error -- Secure-store causes may contain private credentials.
              throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
            }
            if (opening && openingConnectionId === connectionId) generation++;
            simulator.forgetConnection(record);
            const owner = viewer;
            if (
              owner &&
              !owner.remote &&
              owner.connection.connectionId === connectionId &&
              owner.connection.credential === record.credential &&
              owner.connection.offer.serverId === record.offer.serverId
            )
              await closeViewer(owner.id, "PREVIEW_VIEWER_CLOSED", false);
          },
        }
      : {}),
    updateSavedPairings: async () => {
      if (phonePreviewV1Unavailable(Platform.OS, "shared-app")) return;
      for (const record of (await readStoredConnections()).filter(
        (connection) => !connection.connectionId.startsWith(ACCOUNT_GRANT_PREFIX),
      )) {
        if (await sharedAppBlocks.blocked(record.offer.serverId, record.offer.daemonPublicKeyB64))
          continue;
        await identityRequest(
          record.offer.serverId,
          "preview.link",
          record.credential,
          { type: "lyre.preview.link", credential: record.credential },
          () => openNativeChannel(record.offer),
          (channel, value) => exchange(channel, value),
        );
      }
    },
    syncAccountGrants,
    enroll: async (input) => {
      if (phonePreviewV1Unavailable(Platform.OS, "shared-app"))
        throw new PreviewEnrollmentFailure("unknown", "PREVIEW_CLIENT_UNAVAILABLE");
      let request: { code: string; offer: z.infer<typeof Offer> };
      try {
        request = z
          .object({ code: z.string().min(1).max(200), offer: Offer })
          .strict()
          .parse(input);
      } catch {
        throw new PreviewEnrollmentFailure("invitation-validate", "PREVIEW_INVITATION_INVALID");
      }
      let response: unknown;
      try {
        response = await identityRequest(
          request.offer.serverId,
          "preview.enroll",
          request.code,
          { type: "lyre.preview.enroll", code: request.code },
          () =>
            openNativeChannel(request.offer).catch((error: unknown) => {
              throw enrollmentFailure("transport-open", error);
            }),
          (channel, value) =>
            exchange(channel, value).catch((error: unknown) => {
              throw enrollmentFailure("host-exchange", error);
            }),
        );
      } catch (error) {
        throw enrollmentFailure("identity-proof", error);
      }
      let connection: Connection;
      try {
        const result = z
          .object({
            credential: z.string().min(1).max(1024),
            id: z.string().min(1).max(200),
            label: z.string().max(80),
            nativePreview: NativePreviewShareSchema.optional(),
            previewIdleSettings: z.literal(true).optional(),
          })
          .parse(response);
        connection = ConnectionSchema.parse({
          connectionId: result.id,
          label: result.label,
          credential: result.credential,
          offer: request.offer,
          ...(result.nativePreview ? { nativePreview: result.nativePreview } : {}),
          ...(result.previewIdleSettings ? { previewIdleSettings: true } : {}),
        });
      } catch {
        throw new PreviewEnrollmentFailure("response-validate", "PREVIEW_RESPONSE_INVALID");
      }
      try {
        await native.saveConnection(JSON.stringify(connection));
      } catch {
        throw new PreviewEnrollmentFailure("local-save", "PREVIEW_STORAGE_WRITE_FAILED");
      }
      return { connectionId: connection.connectionId, label: connection.label };
    },
    open: async ({ connectionId, remote: remoteInput, expanded, replaceExisting, initialPath }) => {
      if (phonePreviewV1Unavailable(Platform.OS, remoteInput ? "project" : "shared-app"))
        throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
      validateInitialPreviewPath(native, remoteInput, initialPath);
      const existing = reusableViewer(connectionId, remoteInput);
      if (existing) {
        const owner = existing;
        await native.presentViewer(owner.id, presentationMode(expanded));
        return owner.presentation!;
      }
      const replacing = replacementViewer(remoteInput, replaceExisting);
      if ((viewer && !replacing) || opening) throw new Error("PREVIEW_VIEWER_BUSY");
      opening = true;
      const current = ++generation;
      openingServerId = remoteInput?.serverId;
      openingConnectionId = remoteInput ? undefined : connectionId;
      let diagnosticConnection: Connection | undefined;
      let diagnosticRemote: PreviewTarget | undefined;
      try {
        const { remote, connection: resolvedConnection } = await resolveConnection(
          connectionId,
          remoteInput,
        );
        let connection = resolvedConnection;
        diagnosticConnection = connection;
        diagnosticRemote = remote;
        if (current !== generation) throw new Error("PREVIEW_VIEWER_CLOSED");
        if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
        openingServerId = connection.offer.serverId;
        await closePreviousViewer(replacing, current);
        const opened = await nativeRequestWithRoute(connection.offer, {
          type: "lyre.preview.open",
          credential: connection.credential,
          ...(remote ? { remote } : {}),
        });
        connection = { ...connection, offer: opened.offer };
        diagnosticConnection = connection;
        const lease = PreviewLeaseSchema.parse(opened.response);
        if (current !== generation) {
          await nativeRequest(connection.offer, {
            type: "lyre.preview.close",
            credential: connection.credential,
            token: lease.token,
            ...(remote ? { remote } : {}),
          });
          throw new Error("PREVIEW_VIEWER_CLOSED");
        }
        return await presentAdmittedViewer(connection, remote, lease, expanded, initialPath);
      } catch (error) {
        if (
          diagnosticConnection &&
          !(error instanceof Error && error.message === "PREVIEW_VIEWER_CLOSED")
        ) {
          queueDiagnostic(diagnosticConnection, diagnosticRemote, {
            occurredAt: Date.now(),
            source: CLIENT_PREVIEW_DIAGNOSTIC_SOURCE_EMIT,
            level: "error",
            code: "PREVIEW_MOBILE_OPEN_FAILED",
          });
        }
        throw error;
      } finally {
        opening = false;
        openingServerId = undefined;
        openingConnectionId = undefined;
      }
    },
    close: ({ viewerId }) => closeViewer(viewerId, "PREVIEW_VIEWER_CLOSED"),
    closeSharedConnection: async (connectionId) => {
      simulator.closeSharedConnection(connectionId);
      if (opening && openingConnectionId === connectionId) generation++;
      const owner = viewer;
      if (owner && !owner.remote && owner.connection.connectionId === connectionId)
        await closeViewer(owner.id, "PREVIEW_VIEWER_CLOSED", false);
    },
    closeActive: async (input) => {
      simulator.close(input?.serverId);
      if (opening && (!input?.serverId || openingServerId === input.serverId)) generation++;
      const owner = viewer;
      if (!owner || (input?.serverId && owner.connection.offer.serverId !== input.serverId)) return;
      await closeViewer(owner.id, "PREVIEW_VIEWER_CLOSED");
    },
    state: async ({ viewerId }) => {
      const owner = viewer;
      const state = await native.viewerState(viewerId);
      if (!owner || owner.id !== viewerId || viewer !== owner) return state;
      return {
        ...state,
        inactivityRoute:
          "version" in owner.connection.offer ? ("local" as const) : ("relay" as const),
        idleSettings: owner.idleSettings,
      };
    },
  };
  return protectPreviewBridge(bridge, { singleViewer: true });
}
import { identityRequest } from "@/features/pairing/client-identity";

export function getNativeSimulatorBridge() {
  return getClientPreviewBridge();
}
