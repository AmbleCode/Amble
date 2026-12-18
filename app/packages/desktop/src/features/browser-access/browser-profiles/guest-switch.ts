import { z } from "zod";
import type { BrowserProfileGuestSwitchRequest } from "./contracts.js";

export const BROWSER_PROFILE_GUEST_SWITCH_CHANNEL = "paseo:browser:profile-guest-switch";
const token = z.string().uuid();
const id = z.string().min(1).max(256);
const contentsId = z.number().int().positive();
const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("prepare"),
    token,
    browserId: id,
    serverId: id,
    workspaceId: id,
    webContentsId: contentsId,
    previousWebContentsId: contentsId.nullable(),
  }),
  z.strictObject({ action: z.literal("commit"), token }),
  z.strictObject({ action: z.literal("cancel"), token }),
  z.strictObject({ action: z.literal("finish"), token }),
]);
type Preparation = Extract<BrowserProfileGuestSwitchRequest, { action: "prepare" }>;
interface GuestRegistration {
  browserId: string;
  serverId: string;
  workspaceId: string;
  webContentsId: number;
}
interface Registry {
  getWebContentsIdForBrowserInHostWindow(hostId: number, browserId: string): number | null;
  getScope(browserId: string): { serverId: string; workspaceId: string } | null;
  unregisterWebContents(webContentsId: number): void;
}

function sameScope(
  registered: { serverId: string; workspaceId: string } | null,
  requested: { serverId: string; workspaceId: string },
): boolean {
  return (
    registered !== null &&
    registered.serverId === requested.serverId &&
    registered.workspaceId === requested.workspaceId
  );
}

interface PendingSwitch {
  owner: number;
  request: Preparation;
  committed: boolean;
  expiresAt: number;
}

/** Main-owned registration transaction. Prepare never replaces the canonical guest.
 * Native validation/registration are synchronous so admission and compare-and-set
 * cannot yield between checking the old mapping and publishing the new mapping.
 */
export function createBrowserProfileGuestSwitches<Event>(options: {
  registry: Registry;
  requireCaller(event: Event): { id: number };
  validateOrdinaryGuest(event: Event, registration: GuestRegistration): void;
  registerOrdinaryGuest(event: Event, registration: GuestRegistration): void;
  now?: () => number;
}) {
  const pending = new Map<string, PendingSwitch>();
  const cancelled = new Map<string, number>();
  const now = options.now ?? Date.now;
  let disposed = false;
  const fail = (): never => {
    throw new Error("BROWSER_PROFILE_SWITCH_STALE");
  };
  function prune() {
    // A committed transaction cannot expire into an apparent successful cancel:
    // the renderer may still need to restore its visible old guest after timeout.
    for (const [key, value] of pending)
      if (!value.committed && value.expiresAt <= now()) pending.delete(key);
    for (const [key, expiresAt] of cancelled) if (expiresAt <= now()) cancelled.delete(key);
  }

  function cancel(
    event: Event,
    owner: number,
    requestToken: string,
    transaction: PendingSwitch | undefined,
  ): void {
    if (!transaction) {
      // A cancellation arriving before a delayed prepare must still win.
      if (cancelled.has(requestToken)) return;
      if (cancelled.size + pending.size >= 128) return fail();
      cancelled.set(requestToken, now() + 60_000);
      return;
    }
    const { browserId, serverId, workspaceId, webContentsId, previousWebContentsId } =
      transaction.request;
    const current = options.registry.getWebContentsIdForBrowserInHostWindow(owner, browserId);
    if (transaction.committed && current === webContentsId) {
      if (previousWebContentsId === null) options.registry.unregisterWebContents(webContentsId);
      else {
        const previous = {
          browserId,
          serverId,
          workspaceId,
          webContentsId: previousWebContentsId,
        };
        options.validateOrdinaryGuest(event, previous);
        options.registerOrdinaryGuest(event, previous);
      }
    } else if (current !== previousWebContentsId) return fail();
    pending.delete(requestToken);
    cancelled.set(requestToken, now() + 60_000);
  }
  return {
    handle(event: Event, raw: unknown): void {
      const caller = options.requireCaller(event); // Before parsing or registry/guest access.
      if (disposed) return fail();
      const request = requestSchema.parse(raw);
      prune();
      if (request.action === "prepare") {
        if (
          cancelled.has(request.token) ||
          pending.has(request.token) ||
          pending.size + cancelled.size >= 128
        )
          return fail();
        const { browserId, serverId, workspaceId, previousWebContentsId } = request;
        if (
          options.registry.getWebContentsIdForBrowserInHostWindow(caller.id, browserId) !==
          previousWebContentsId
        )
          return fail();
        if (previousWebContentsId !== null) {
          if (!sameScope(options.registry.getScope(browserId), { serverId, workspaceId })) {
            return fail();
          }
          options.validateOrdinaryGuest(event, {
            browserId,
            serverId,
            workspaceId,
            webContentsId: previousWebContentsId,
          });
        }
        options.validateOrdinaryGuest(event, request);
        pending.set(request.token, {
          owner: caller.id,
          request,
          committed: false,
          expiresAt: now() + 60_000,
        });
        return;
      }
      const transaction = pending.get(request.token);
      if (transaction && transaction.owner !== caller.id) return fail();
      if (request.action === "cancel") {
        return cancel(event, caller.id, request.token, transaction);
      }
      if (!transaction) return fail();
      const { browserId, webContentsId, previousWebContentsId } = transaction.request;
      const current = options.registry.getWebContentsIdForBrowserInHostWindow(caller.id, browserId);
      if (request.action === "commit") {
        if (transaction.committed) {
          if (current !== webContentsId) return fail();
          return;
        }
        if (current !== previousWebContentsId) return fail();
        options.validateOrdinaryGuest(event, transaction.request);
        try {
          options.registerOrdinaryGuest(event, transaction.request);
        } finally {
          // A post-registration native hook can fail after canonical publication.
          // Cancellation must still know that restoration is required.
          transaction.committed =
            options.registry.getWebContentsIdForBrowserInHostWindow(caller.id, browserId) ===
            webContentsId;
        }
        return;
      }
      if (!transaction.committed || current !== webContentsId) return fail();
      pending.delete(request.token);
    },
    forgetCaller(owner: number) {
      // A closing window owns no usable old guest to restore. Its normal host
      // unregister path removes canonical state; pending tokens confer no access.
      for (const [key, value] of pending) if (value.owner === owner) pending.delete(key);
    },
    forgetBrowser(owner: number, browserId: string) {
      for (const [key, value] of pending)
        if (value.owner === owner && value.request.browserId === browserId) {
          pending.delete(key);
          cancelled.set(key, now() + 60_000);
        }
    },
    dispose() {
      disposed = true;
      pending.clear();
      cancelled.clear();
    },
  };
}
