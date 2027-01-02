import {
  verifyNearbyOwner,
  requestNearbyOwner,
  requestDirectOwner,
  DirectPairingRequestFailure,
  describeNearbyClient,
} from "@getpaseo/client/internal/owner-nearby";
import log from "electron-log/main";
import { hostname, platform } from "node:os";
import { ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import {
  OwnerAccountEnrollmentSchema,
  OwnerApprovalSchema,
  OwnerLimitedApprovalSchema,
  DevicePermissionsSchema,
  DeviceTogglesSchema,
  OwnerManagementResponseSchema,
} from "@getpaseo/protocol/remote-access";
import { z } from "zod";
import {
  ComputerUseBotsRequestSchema,
  ComputerUseRemoteDesktopRequestSchema,
} from "./computer-use-bots.js";
import { createHash } from "node:crypto";
import { ownerRequest } from "./owner-channel.js";
import {
  OwnerConnectionOfferSchema,
  OwnerEnrollmentInvitationSchema,
} from "@getpaseo/protocol/owner-lan";
import { requestLocalOwner } from "../../../daemon/local-owner-http.js";
import {
  ownerConnections,
  saveOwner,
  forgetOwner,
  requireOwnerStorage,
  OwnerEnrollmentSchema,
} from "./store.js";
import { discoverNearbyHosts, stopNearbyDiscovery, subscribeNearbyHosts } from "./lan-discovery.js";
import { sendWakePacket } from "./wake-sender.js";
import { startDirectPairingNotifications } from "./direct-notifications.js";
import type { AccountHostAdmission } from "../../account-billing/account/index.js";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
export {
  discoverNearbyHosts,
  stopNearbyDiscovery,
  startNearbyBrowser,
  closeNearbyBrowser,
} from "./lan-discovery.js";
export { createOwnerRelaySocket } from "./transport.js";
export { createBrowserTunnelOpener } from "./browser-tunnel.js";
/** Main-only metadata. Pairing secrets stay with this feature's socket factory. */
export function managerPeerOwnerConnections() {
  return ownerConnections()
    .filter(
      (connection) =>
        !connection.developer &&
        (["daemon.manage", "workspace.read", "workspace.write"] as const).every((permission) =>
          connection.permissions.includes(permission),
        ),
    )
    .map((connection) => ({
      principalId: connection.principalId,
      label: connection.label,
      identityKey: createHash("sha256")
        .update(
          JSON.stringify([
            connection.principalId,
            connection.credential,
            connection.permissions,
            connection.offer.daemonPublicKeyB64,
          ]),
        )
        .digest("hex"),
      offer: connection.offer,
      relayOffer: connection.relayOffer,
      lanOffer: connection.lanOffer,
      overlayOffer: connection.overlayOffer,
    }));
}
export type ManagerPeerOwnerConnection = ReturnType<typeof managerPeerOwnerConnections>[number];
export { remotePreviewConnection } from "./preview-connection.js";

/** Forget protected account credentials before attempting remote revocation. */
let accountOwnerCleanup = Promise.resolve();

async function revokeUnusedAccountGrant(offer: RemoteOffer, credential: string) {
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(), 5_000);
  deadline.unref?.();
  try {
    await ownerRequest(offer, { type: "lyre.owner.revoke", credential }, abort.signal);
  } catch {
    // Local refusal is definitive; remote cleanup remains best effort.
  } finally {
    clearTimeout(deadline);
    abort.abort();
  }
}

function accountRelayMatchesIdentity(offer: RemoteOffer, relayOffer?: RemoteOffer | null) {
  return (
    !relayOffer ||
    (relayOffer.serverId === offer.serverId &&
      relayOffer.daemonPublicKeyB64 === offer.daemonPublicKeyB64)
  );
}
export function forgetAccountOwnerHosts(
  retirePreviews: (serverId: string) => void,
  accessToken?: string,
  onForgetHost?: (serverId: string) => void,
): Promise<void> {
  accountOwnerCleanup = accountOwnerCleanup
    .catch(() => {})
    .then(() => removeAccountOwnerHosts(retirePreviews, accessToken, onForgetHost));
  return accountOwnerCleanup;
}
async function removeAccountOwnerHosts(
  retirePreviews: (serverId: string) => void,
  accessToken?: string,
  onForgetHost?: (serverId: string) => void,
): Promise<void> {
  const records = ownerConnections();
  const accountRecords = [];
  for (const record of records) {
    if (record.accountPaired) {
      accountRecords.push(record);
      continue;
    }
    if (record.accountPaired !== undefined || !accessToken) continue;
    try {
      const facts = OwnerManagementResponseSchema.parse(
        await ownerRequest(
          record.offer,
          {
            type: "lyre.owner.manage",
            credential: record.credential,
            accessToken,
            action: "list",
            includePairingFacts: true,
          },
          undefined,
          { routes: record, maxResponseChars: 65536 },
        ),
      );
      if (
        facts.action === "list" &&
        facts.principals.some(
          (principal) =>
            principal.id === record.principalId && principal.pairedBy === "Owner account",
        )
      )
        accountRecords.push(record);
    } catch {
      /* Offline legacy records have no trustworthy provenance. */
    }
  }
  const removals = accountRecords.map((record) => {
    if (forgetOwner(record.offer.serverId, record)) {
      retirePreviews(record.offer.serverId);
      onForgetHost?.(record.offer.serverId);
    }
    return ownerRequest(
      record.offer,
      { type: "lyre.owner.revoke", credential: record.credential },
      undefined,
      { routes: record },
    ).catch(() => undefined);
  });
  await Promise.all(removals);
}
const platformNames: Record<string, string> = {
  darwin: "macOS",
  win32: "Windows",
  linux: "Linux",
};
/**
 * Display name for this computer in another host's paired-device list. A name
 * typed on the invitation wins at enrollment; this is the fallback and the only
 * source for account admission and code-based Nearby pairing. Never authority.
 */
function deviceLabel() {
  const name = hostname()
    .replace(/\.local$/i, "")
    .trim();
  if (!name) return "Desktop";
  const os = platform();
  return `${name} (${platformNames[os] ?? os})`.slice(0, 80);
}
export function registerRemoteOwnerIpc(
  trusted: (sender: WebContents) => boolean,
  retirePreviews: (serverId: string) => void = () => {},
  /**
   * Main-only account bearer for account-scoped admission. The renderer names an
   * offer; Main supplies the bearer, so no token ever reaches the renderer.
   */
  accountAuthorization: () => { accessToken: string } | null = () => null,
  authorizeHostAdmission?: (offer: RemoteOffer) => Promise<AccountHostAdmission>,
  onForgetHost?: (serverId: string) => void,
) {
  startDirectPairingNotifications();
  const discoveryUnsubscribes = new Map<number, () => void>();
  const releaseDiscovery = (sender: WebContents) => {
    const unsubscribe = discoveryUnsubscribes.get(sender.id);
    if (!unsubscribe) return;
    discoveryUnsubscribes.delete(sender.id);
    unsubscribe();
  };
  const handle = (name: string, fn: (input: unknown, event: IpcMainInvokeEvent) => unknown) =>
    ipcMain.handle("lyre:remote-owner:" + name, (event, input) => {
      if (
        event.sender.getType() !== "window" ||
        event.senderFrame !== event.sender.mainFrame ||
        !trusted(event.sender)
      )
        throw new Error("OWNER_LOCAL_APPROVAL_REQUIRED");
      return fn(input, event);
    });
  handle("hostState", () => requestLocalOwner("remote-access", "/"));
  handle("manageHost", async (input) => {
    const request = z
      .discriminatedUnion("action", [
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("list"),
            includePairingFacts: z.literal(true).optional(),
            includeToggles: z.literal(true).optional(),
            includePermissions: z.literal(true).optional(),
            includeConnectedAccounts: z.literal(true).optional(),
          })
          .strict(),
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("set-permissions"),
            principalId: z.string().min(1).max(128),
            permissions: DevicePermissionsSchema,
            connectedAccounts: z.boolean().optional(),
          })
          .strict(),
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("approve"),
            label: z.string().trim().min(1).max(80),
            toggles: DeviceTogglesSchema.optional(),
            // COMPAT(deviceInvitationPermissions): added in v0.2.7, optional until 2027-06-30.
            permissions: DevicePermissionsSchema.optional(),
          })
          .strict(),
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("permissions"),
          })
          .strict(),
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("set-toggles"),
            principalId: z.string().min(1).max(128),
            toggles: DeviceTogglesSchema,
          })
          .strict(),
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("revoke"),
            principalId: z.string().min(1).max(128),
            kind: z.enum(["owner", "user"]),
          })
          .strict(),
        z
          .object({
            serverId: z.string().min(1).max(200),
            action: z.literal("desktop-access"),
            principalId: z.string().min(1).max(128),
            enabled: z.boolean(),
          })
          .strict(),
      ])
      .parse(input);
    const record = ownerConnections().find((item) => item.offer.serverId === request.serverId);
    if (!record || record.developer) throw new Error("OWNER_ACCOUNT_DENIED");
    // ADR-0121: an account is optional. Send its token when signed in, because hosts
    // released before the change still require it.
    const accessToken = accountAuthorization()?.accessToken;
    const { serverId: _serverId, ...action } = request;
    const send = (operation: typeof action) =>
      ownerRequest(
        record.offer,
        {
          type: "lyre.owner.manage",
          credential: record.credential,
          ...(accessToken ? { accessToken } : {}),
          ...operation,
        },
        undefined,
        { routes: record, maxResponseChars: 65536 },
      );
    let raw: unknown;
    try {
      raw = await send(action);
    } catch (error) {
      if (action.action !== "list" || !action.includePairingFacts) throw error;
      // COMPAT(paired-facts-list): added in v0.1.4, remove after 2027-03-25 once host floor >= v0.1.4.
      raw = await send({ action: "list" });
    }
    // An older host can send a bounded denial before closing the channel.
    if (
      action.action === "list" &&
      action.includePairingFacts &&
      raw &&
      typeof raw === "object" &&
      (raw as { type?: unknown; code?: unknown }).type === "lyre.identity.denied" &&
      (raw as { code?: unknown }).code === "OWNER_ADMISSION_DENIED"
    ) {
      // COMPAT(paired-facts-denial): added in v0.1.4, remove after 2027-03-25 once host floor >= v0.1.4.
      raw = await send({ action: "list" });
    }
    const response = OwnerManagementResponseSchema.parse(raw);
    if (
      response.action !== request.action ||
      (response.action === "list" && response.serverId !== request.serverId)
    )
      throw new Error("OWNER_ACCOUNT_DENIED");
    return response;
  });
  handle("lanState", () => requestLocalOwner("remote-access", "/lan"));
  handle("saveLan", (input) => requestLocalOwner("remote-access", "/lan", input));
  handle("saveOverlay", (input) => requestLocalOwner("remote-access", "/overlay", input));
  handle("lanPin", () => requestLocalOwner("remote-access", "/lan-pin"));
  handle("prepareNearby", () => requestLocalOwner("remote-access", "/nearby-code", {}));
  handle("nearbyState", (input) => requestLocalOwner("remote-access", "/nearby-state", input));
  handle("requestNearby", (input) => {
    const { baseUrl } = z
      .object({ baseUrl: z.string().max(200) })
      .strict()
      .parse(input);
    let os: string = platform();
    if (os === "darwin") os = "macos";
    if (os === "win32") os = "windows";
    return requestNearbyOwner({
      baseUrl,
      client: describeNearbyClient(hostname(), os),
    });
  });
  handle("requestDirect", async (input) => {
    try {
      await requestDirectOwner(input);
    } catch (error) {
      if (error instanceof DirectPairingRequestFailure) {
        // Keep the client-facing compatibility code. Log only a bounded stage and
        // HTTP status; never log the address, response body or pairing material.
        log.warn("Direct pairing request failed", { stage: error.stage, status: error.status });
      }
      throw error;
    }
  });
  handle("verifyNearby", (input) => verifyNearbyOwner(input));
  handle("approve", (input) => {
    // A limited device names toggles instead of permissions (ADR-0426).
    const limited = OwnerLimitedApprovalSchema.safeParse(input);
    return requestLocalOwner(
      "remote-access",
      "/approve",
      limited.success ? limited.data : OwnerApprovalSchema.parse(input),
    );
  });
  handle("setToggles", (input) =>
    requestLocalOwner(
      "remote-access",
      "/toggles",
      z
        .object({ principalId: z.string().min(1).max(128), toggles: DeviceTogglesSchema })
        .strict()
        .parse(input),
    ),
  );
  handle("setPermissions", (input) =>
    requestLocalOwner(
      "remote-access",
      "/permissions",
      z
        .object({
          principalId: z.string().min(1).max(128),
          permissions: DevicePermissionsSchema,
          connectedAccounts: z.boolean().optional(),
        })
        .strict()
        .parse(input),
    ),
  );
  handle("revoke", (input) =>
    requestLocalOwner(
      "remote-access",
      "/revoke",
      z.object({ principalId: z.string() }).strict().parse(input),
    ),
  );
  handle("setWake", (input) =>
    requestLocalOwner(
      "remote-access",
      "/wake",
      z
        .object({ principalId: z.string().min(1).max(128), enabled: z.boolean() })
        .strict()
        .parse(input),
    ),
  );
  handle("lockedHost", (input) => {
    if (input === undefined) return requestLocalOwner("locked-host", "/");
    const requested = z
      .union([
        z.object({ enabled: z.boolean() }).strict(),
        z.object({ desktopEnabled: z.boolean() }).strict(),
      ])
      .safeParse(input);
    if (!requested.success) throw new Error("LOCKED_HOST_REQUEST_INVALID");
    return requestLocalOwner("locked-host", "/", requested.data);
  });
  handle("webAccess", (input) => {
    if (input === undefined) return requestLocalOwner("web-access", "/");
    const requested = z.object({ enabled: z.boolean() }).strict().safeParse(input);
    if (!requested.success) throw new Error("WEB_ACCESS_REQUEST_INVALID");
    return requestLocalOwner("web-access", "/", requested.data);
  });
  handle("browserAccess", (input) => {
    if (input === undefined) return requestLocalOwner("browser-access", "/");
    const requested = z
      .object({
        mode: z.enum(["all", "listed"]),
        grants: z
          .array(
            z
              .object({
                kind: z.enum(["agent", "workspace"]),
                id: z.string().trim().min(1).max(256),
              })
              .strict(),
          )
          .max(200),
      })
      .strict()
      .safeParse(input);
    if (!requested.success) throw new Error("BROWSER_ACCESS_REQUEST_INVALID");
    return requestLocalOwner("browser-access", "/", requested.data);
  });
  handle("amblePermissions", (input) => {
    if (input === undefined) return requestLocalOwner("amble-permissions", "/");
    const requested = z.object({ on: z.boolean() }).strict().safeParse(input);
    if (!requested.success) throw new Error("AMBLE_PERMISSIONS_REQUEST_INVALID");
    return requestLocalOwner("amble-permissions", "/", requested.data);
  });
  handle("browserPressGuard", (input) => {
    if (input === undefined) return requestLocalOwner("browser-press-guard", "/");
    const requested = z
      .union([
        z.object({ level: z.enum(["ask", "every", "never"]) }).strict(),
        z.object({ askUnattended: z.boolean() }).strict(),
        z.object({ parentAnswers: z.boolean() }).strict(),
        z
          .object({
            card: z.enum(["script", "send", "upload", "delete", "keys"]),
            ask: z.boolean(),
          })
          .strict(),
        z
          .object({ field: z.enum(["password", "code"]), mode: z.enum(["scripts", "ask", "off"]) })
          .strict(),
        z.object({ payments: z.enum(["ask", "off"]) }).strict(),
        z.object({ askAll: z.boolean() }).strict(),
        z
          .object({
            forget: z
              .object({
                site: z.string().min(1).max(253),
                kind: z.enum(["spend", "send", "delete", "script", "press"]),
              })
              .strict(),
          })
          .strict(),
      ])
      .safeParse(input);
    if (!requested.success) throw new Error("BROWSER_PRESS_GUARD_REQUEST_INVALID");
    return requestLocalOwner("browser-press-guard", "/", requested.data);
  });
  handle("computerUse", (input) => {
    if (input === undefined) return requestLocalOwner("computer-use", "/");
    const remote = ComputerUseRemoteDesktopRequestSchema.safeParse(input);
    if (remote.success) {
      if ("readRemoteDesktop" in remote.data)
        return requestLocalOwner("computer-use", "/remote-desktop");
      return requestLocalOwner("computer-use", "/remote-desktop", {
        enabled: remote.data.remoteDesktopEnabled,
      });
    }
    const bots = ComputerUseBotsRequestSchema.safeParse(input);
    if (bots.success) {
      if ("listBots" in bots.data) return requestLocalOwner("computer-use", "/bots");
      return requestLocalOwner("computer-use", "/bots", {
        agentId: bots.data.agentId,
        enabled: bots.data.botEnabled,
      });
    }
    const requested = z
      .object({
        enabled: z.boolean(),
        appAllowlist: z.array(z.string()).optional(),
        ambleControl: z
          .object({
            enabled: z.boolean(),
            mode: z.enum(["ask", "allowed_apps"]),
            bots: z.boolean().optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .safeParse(input);
    if (!requested.success) throw new Error("COMPUTER_USE_REQUEST_INVALID");
    return requestLocalOwner("computer-use", "/", requested.data);
  });
  handle("computerUseApps", async () => {
    const result = z
      .object({ apps: z.array(z.string().max(200)).max(1000) })
      .parse(await requestLocalOwner("computer-use", "/apps"));
    return result;
  });
  handle("computerUseTalk", (input) => {
    const request = z
      .object({
        action: z.literal("request"),
        command: z.string().max(2100),
        app: z.string().max(120),
        mode: z.enum(["dry-run", "live"]),
      })
      .strict()
      .safeParse(input);
    if (request.success)
      return requestLocalOwner("computer-use", "/talk", {
        command: request.data.command,
        app: request.data.app,
        mode: request.data.mode,
      });
    const confirm = z
      .object({
        action: z.literal("confirm"),
        token: z.string().min(1).max(120),
        approve: z.boolean(),
      })
      .strict()
      .safeParse(input);
    if (confirm.success)
      return requestLocalOwner("computer-use", "/talk/confirm", {
        token: confirm.data.token,
        approve: confirm.data.approve,
      });
    const stop = z
      .object({ action: z.literal("stop") })
      .strict()
      .safeParse(input);
    if (stop.success) return requestLocalOwner("computer-use", "/talk/stop", {});
    throw new Error("COMPUTER_USE_REQUEST_INVALID");
  });
  handle("publicLinks", (input) => {
    if (input === undefined) return requestLocalOwner("public-links", "/");
    const requested = z
      .object({
        action: z.enum(["enable", "copy", "stop"]),
        workspaceId: z.string().min(1).max(200),
        scriptName: z.string().min(1).max(200),
        expiresAt: z.number().int().positive().nullable().optional(),
      })
      .strict()
      .safeParse(input);
    if (!requested.success) throw new Error("PUBLIC_LINK_REQUEST_INVALID");
    return requestLocalOwner("public-links", "/", requested.data);
  });
  handle("updateSavedPairings", async () => {
    for (const record of ownerConnections())
      await ownerRequest(
        record.offer,
        { type: "lyre.owner.link", credential: record.credential },
        undefined,
        { routes: record },
      );
  });
  handle("enroll", async (input) => {
    requireOwnerStorage();
    const invitation = OwnerEnrollmentInvitationSchema.parse(input);
    retirePreviews(invitation.offer.serverId);
    const result = OwnerEnrollmentSchema.parse(
      await ownerRequest(invitation.offer, {
        type: "lyre.owner.enroll",
        code: invitation.code,
        deviceModel: deviceLabel(),
      }),
    );
    if (
      result.permissions.length !== invitation.permissions.length ||
      result.permissions.some((p) => !invitation.permissions.includes(p))
    )
      throw new Error("OWNER_PERMISSION_MISMATCH");
    // The server derives the grant kind from its own invitation record. A
    // developer code wrapped in an owner invitation must never enroll here.
    if (result.developer) throw new Error("OWNER_PERMISSION_MISMATCH");
    saveOwner({ ...result, accountPaired: false, offer: invitation.offer });
    retirePreviews(invitation.offer.serverId);
    return { serverId: invitation.offer.serverId, label: result.label, offer: invitation.offer };
  });
  /**
   * Account-scoped admission for a host that already bound this account as its
   * owner. The renderer may only name an offer from the account directory; the
   * bearer comes from Main's live session, so an untrusted renderer cannot pair
   * itself to an arbitrary host by supplying its own token.
   */
  handle("enrollAccount", async (input) => {
    const initialAccessToken = accountAuthorization()?.accessToken;
    await accountOwnerCleanup;
    requireOwnerStorage();
    const { offer } = z.object({ offer: OwnerConnectionOfferSchema }).strict().parse(input);
    const accessToken = accountAuthorization()?.accessToken;
    if (!accessToken || accessToken !== initialAccessToken)
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!authorizeHostAdmission) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
    if ("kind" in offer) throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
    const admission = await authorizeHostAdmission(offer);
    const current = () =>
      admission.isCurrent() && accountAuthorization()?.accessToken === accessToken;
    if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    // Main re-reads its protected pin too; renderer registry decisions cannot
    // authorize silently replacing a saved computer's identity.
    const saved = ownerConnections().filter((record) => record.offer.serverId === offer.serverId);
    const savedIdentity = (records: ReturnType<typeof ownerConnections>) =>
      JSON.stringify(
        records.map((record) => [
          record.principalId,
          record.credential,
          record.offer.daemonPublicKeyB64,
        ]),
      );
    const previousIdentity = savedIdentity(saved);
    if (
      saved.some((record) => record.offer.daemonPublicKeyB64 !== admission.offer.daemonPublicKeyB64)
    )
      throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
    const canonicalOffer = admission.offer;
    retirePreviews(canonicalOffer.serverId);
    const requestAbort = new AbortController();
    const cancel = () => requestAbort.abort();
    admission.signal.addEventListener("abort", cancel, { once: true });
    const deadline = setTimeout(cancel, 30_000);
    deadline.unref?.();
    try {
      if (admission.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const response = await ownerRequest(
        canonicalOffer,
        { type: "lyre.owner.account", accessToken, deviceModel: deviceLabel() },
        requestAbort.signal,
        { maxResponseChars: 65536 },
      ).catch((error: unknown) => {
        const code = error instanceof Error ? error.message : "";
        throw new Error(
          [
            "ACCOUNT_AUTH_REQUIRED",
            "OWNER_ACCOUNT_DENIED",
            "PAIRING_IDENTITY_DENIED",
            "PREVIEW_CONNECTION_TIMEOUT",
            "PREVIEW_DISCONNECTED",
            "PREVIEW_RESPONSE_INVALID",
            "E2EE_UPDATE_REQUIRED",
          ].includes(code)
            ? code
            : "ACCOUNT_ACCESS_UNAVAILABLE",
        );
      });
      const parsed = OwnerAccountEnrollmentSchema.safeParse(response);
      if (!parsed.success) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      const result = parsed.data;
      const { relayOffer, ...record } = result;
      if (requestAbort.signal.aborted || !current()) {
        await revokeUnusedAccountGrant(canonicalOffer, record.credential);
        throw new Error(current() ? "ACCOUNT_ACCESS_UNAVAILABLE" : "ACCOUNT_AUTH_REQUIRED");
      }
      if (!accountRelayMatchesIdentity(canonicalOffer, relayOffer)) {
        await revokeUnusedAccountGrant(canonicalOffer, record.credential);
        throw new Error("OWNER_ENROLLMENT_HOST_MISMATCH");
      }
      if (
        savedIdentity(
          ownerConnections().filter(
            (savedRecord) => savedRecord.offer.serverId === canonicalOffer.serverId,
          ),
        ) !== previousIdentity
      ) {
        await revokeUnusedAccountGrant(canonicalOffer, record.credential);
        throw new Error("OWNER_ENROLLMENT_BUSY");
      }
      saveOwner({
        ...record,
        accountPaired: true,
        offer: canonicalOffer,
        ...(relayOffer ? { relayOffer } : {}),
      });
      retirePreviews(canonicalOffer.serverId);
      return {
        serverId: canonicalOffer.serverId,
        label: result.label,
        offer: canonicalOffer,
        relayOffer: relayOffer ?? null,
      };
    } finally {
      clearTimeout(deadline);
      admission.signal.removeEventListener("abort", cancel);
      requestAbort.abort();
    }
  });
  handle("connections", () =>
    ownerConnections().map((c) => ({
      principalId: c.principalId,
      serverId: c.offer.serverId,
      label: c.label,
      offer: c.offer,
      accountPaired: c.accountPaired,
    })),
  );
  handle("forgetHost", async (input) => {
    const { serverId } = z
      .object({ serverId: z.string().min(1).max(200) })
      .strict()
      .parse(input);
    const record = ownerConnections().find((c) => c.offer.serverId === serverId);
    if (record) {
      try {
        await ownerRequest(
          record.offer,
          { type: "lyre.owner.revoke", credential: record.credential },
          undefined,
          { routes: record },
        );
      } catch {
        // Offline host: still forget locally. The host keeps its entry until its
        // owner removes it from the paired list; the client reports this state.
      }
    }
    forgetOwner(serverId);
    onForgetHost?.(serverId);
    return { removed: true };
  });
  handle("discoverHosts", () => discoverNearbyHosts());
  /**
   * Stream parsed hosts to the requesting window while it searches. The passive
   * browser keeps running after the subscription ends, so the next search
   * answers from a warm cache.
   */
  handle("startDiscovery", (_input, event) => {
    const sender = event.sender;
    releaseDiscovery(sender);
    const unsubscribe = subscribeNearbyHosts((hosts) => {
      if (!sender.isDestroyed()) sender.send("lyre:remote-owner:discoveryUpdate", hosts);
    });
    discoveryUnsubscribes.set(sender.id, unsubscribe);
    sender.once("destroyed", () => releaseDiscovery(sender));
    return undefined;
  });
  handle("stopDiscovery", (_input, event) => {
    releaseDiscovery(event.sender);
    stopNearbyDiscovery();
  });
  handle("sendWake", (input) =>
    sendWakePacket(
      z
        .object({
          mac: z.string().min(1).max(64),
          destinations: z.array(z.string().min(1).max(64)).min(1).max(32),
        })
        .strict()
        .parse(input),
    ),
  );
}
