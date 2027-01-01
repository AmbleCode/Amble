import { renamedWebStorage } from "@/storage/legacy-key-fallback";
import { PreviewAppIconResponseSchema } from "@getpaseo/protocol/preview-app-icon";
import { z } from "zod";
import { PreviewIdleSettingsSchema } from "@getpaseo/protocol/preview-idle";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { NativePreviewShareSchema } from "@getpaseo/protocol/native-preview";
import type { ClientPreviewBridge } from "./contracts";
import { createIframePreviewAuthentication } from "@/features/mobile-viewer/preview-authentication";
import { installationIdentity } from "@/features/pairing/client-identity";
import { matchesAppSender } from "./blocked-senders";
import { performIdentityOperation } from "@getpaseo/relay/e2ee";
import { isLocalPreviewHost } from "@/utils/local-preview-origin";
import { createNativeSimulatorViewerOwner } from "./simulator-native-owner";
import {
  diagnoseNativePreviewAsync,
  nativePreviewBrowserOperation,
  type NativePreviewDiagnosticObserver,
} from "@getpaseo/client/native-preview";
import {
  resolveNativeRemotePreview,
  registerRemotePreviewCleanup,
} from "@/features/remote-routes/remote-access/client";

// Compatibility: enrolled app users retain the original storage key and open-tester wire operation.
const storageKey = "amble.browser.tester-connections.v1";
const connectionSchema = z.object({
  connectionId: z.string().min(1).max(200),
  label: z.string().max(80),
  credential: z.string().min(1).max(128),
  offer: PreviewOfferSchema,
  nativePreview: NativePreviewShareSchema.optional(),
  previewIdleSettings: z.literal(true).optional(),
});

export function createBrowserUserBridge(
  backing: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  rawRequest: (body: unknown) => Promise<unknown>,
  identity: typeof installationIdentity = installationIdentity,
  observe?: NativePreviewDiagnosticObserver,
  browser: Window | undefined = typeof window === "undefined" ? undefined : window,
): ClientPreviewBridge {
  const storage = renamedWebStorage(backing);
  const authentication = new Map<string, ReturnType<typeof createIframePreviewAuthentication>>();
  const savedViewers = new Map<string, { connectionId: string; credential: string }>();
  const connectionRevisions = new Map<string, number>();
  const request = (body: unknown) =>
    diagnoseNativePreviewAsync(
      observe,
      "browser-request",
      () => rawRequest(body),
      nativePreviewBrowserOperation(body),
    );
  const connections = () =>
    z
      .array(connectionSchema)
      .max(256)
      .parse(JSON.parse(storage.getItem(storageKey) ?? "[]"));
  const simulator = createNativeSimulatorViewerOwner({
    observe,
    connections: async () => connections(),
    remoteConnection: resolveNativeRemotePreview,
    background: (close) => {
      const unwatchIdentity = registerRemotePreviewCleanup(async () => close());
      const hidden = () => {
        if (document.visibilityState !== "visible") close();
      };
      const pageHidden = () => close();
      document.addEventListener("visibilitychange", hidden);
      window.addEventListener("pagehide", pageHidden);
      return () => {
        unwatchIdentity();
        document.removeEventListener("visibilitychange", hidden);
        window.removeEventListener("pagehide", pageHidden);
      };
    },
  });
  const unavailable = async (): Promise<never> => {
    throw new Error("PREVIEW_ACCESS_DENIED");
  };
  async function provenRequest(
    offer: z.infer<typeof PreviewOfferSchema>,
    operation: string,
    authority: string,
    input: Record<string, unknown>,
  ) {
    const key = await identity();
    let ticket: string | undefined;
    return performIdentityOperation(
      async (value) => {
        const message = value as { type?: string };
        if (message.type === "lyre.identity.challenge") {
          const begun = z
            .object({ ticket: z.string().regex(/^[a-f0-9]{48}$/), challenge: z.unknown() })
            .strict()
            .parse(await request({ operation: "identity-begin", offer, request: value }));
          ticket = begun.ticket;
          return begun.challenge;
        }
        return request({ operation: "identity-finish", ticket, input: value });
      },
      key,
      offer.serverId,
      operation,
      authority,
      input,
      { expectLinked: input.includeAppIcon !== true },
    ).finally(async () => {
      if (ticket) await request({ operation: "identity-cancel", ticket }).catch(() => undefined);
    });
  }
  return {
    ...simulator.bridge,
    async updateSavedPairings(input) {
      for (const record of connections()) {
        if (
          input?.blockedSenders.some((sender) =>
            matchesAppSender(sender, record.offer.serverId, record.offer.daemonPublicKeyB64),
          )
        )
          continue;
        await provenRequest(record.offer, "preview.link", record.credential, {
          type: "lyre.preview.link",
          credential: record.credential,
        });
      }
    },
    hostState: unavailable,
    approve: unavailable,
    revoke: unavailable,
    async enroll(input) {
      const saved = connections();
      if (saved.length >= 256) throw new Error("PREVIEW_ACCESS_DENIED");
      // Prove this origin can save credentials before consuming the one-use invitation.
      const probe = `${storageKey}.probe`;
      try {
        storage.setItem(probe, "1");
        if (storage.getItem(probe) !== "1") throw new Error();
        storage.removeItem(probe);
      } catch {
        throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
      }
      const proven = await provenRequest(input.offer, "preview.enroll", input.code, {
        type: "lyre.preview.enroll",
        code: input.code,
      });
      const result = z
        .object({
          credential: z.string().min(1).max(128),
          id: z.string().min(1).max(200),
          label: z.string().max(80),
          nativePreview: NativePreviewShareSchema.optional(),
          previewIdleSettings: z.literal(true).optional(),
        })
        .parse(proven);
      const connection = connectionSchema.parse({
        ...result,
        connectionId: result.id,
        offer: input.offer,
      });
      storage.setItem(
        storageKey,
        JSON.stringify([
          ...connections().filter((entry) => entry.connectionId !== connection.connectionId),
          connection,
        ]),
      );
      return { connectionId: connection.connectionId, label: connection.label };
    },
    async enrollTeam(input) {
      const saved = connections();
      if (saved.length >= 256) throw new Error("PREVIEW_ACCESS_DENIED");
      const probe = `${storageKey}.probe`;
      try {
        storage.setItem(probe, "1");
        if (storage.getItem(probe) !== "1") throw new Error();
        storage.removeItem(probe);
      } catch {
        throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
      }
      const proven = await provenRequest(input.offer, "preview.enroll", input.code, {
        type: "lyre.preview.enroll",
        code: input.code,
      });
      const result = z
        .object({
          teamId: z.string().min(1).max(128),
          devices: z
            .array(
              z
                .object({
                  credential: z.string().min(1).max(128),
                  id: z.string().min(1).max(200),
                  label: z.string().max(80),
                })
                .strict(),
            )
            .min(1)
            .max(256),
        })
        .strict()
        .parse(proven);
      const next = connections().filter(
        (entry) => !result.devices.some((device) => device.id === entry.connectionId),
      );
      const created = result.devices.map((device) =>
        connectionSchema.parse({
          connectionId: device.id,
          label: device.label,
          credential: device.credential,
          offer: input.offer,
        }),
      );
      storage.setItem(storageKey, JSON.stringify([...next, ...created]));
      return {
        connections: created.map((connection) => ({
          connectionId: connection.connectionId,
          label: connection.label,
        })),
      };
    },
    async appIcon({ connectionId }) {
      const connection = connections().find((entry) => entry.connectionId === connectionId);
      if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
      const response = await provenRequest(
        connection.offer,
        "preview.link",
        connection.credential,
        {
          type: "lyre.preview.link",
          credential: connection.credential,
          includeAppIcon: true,
        },
      );
      return PreviewAppIconResponseSchema.parse(response).appIcon;
    },
    async connections() {
      return connections().map(({ connectionId, label, nativePreview, offer }) => {
        const result: {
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
        if (!connectionId.startsWith("account:")) result.appOnly = true;
        if (nativePreview) result.nativePreview = nativePreview;
        return result;
      });
    },
    async forgetConnection(connectionId) {
      if (!connectionId || connectionId.startsWith("account:") || connectionId.length > 200)
        throw new Error("PREVIEW_ACCESS_DENIED");
      let saved: z.infer<typeof connectionSchema>[];
      try {
        saved = connections();
      } catch {
        throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
      }
      const matches = saved.filter((record) => record.connectionId === connectionId);
      if (matches.length !== 1) throw new Error("PREVIEW_ACCESS_DENIED");
      const record = matches[0]!;
      try {
        storage.setItem(storageKey, JSON.stringify(saved.filter((entry) => entry !== record)));
      } catch {
        throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
      }
      connectionRevisions.set(connectionId, (connectionRevisions.get(connectionId) ?? 0) + 1);
      simulator.forgetConnection(record);
      for (const [viewerId, owner] of savedViewers) {
        if (owner.connectionId !== connectionId || owner.credential !== record.credential) continue;
        authentication.get(viewerId)?.close();
        authentication.delete(viewerId);
        savedViewers.delete(viewerId);
        await request({ operation: "close", viewerId }).catch(() =>
          console.warn("PREVIEW_LEASE_CLOSE_UNAVAILABLE"),
        );
      }
    },
    async open(input) {
      if (input.remote) throw new Error("PREVIEW_ACCESS_DENIED");
      const connection = connections().find((entry) => entry.connectionId === input.connectionId);
      if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
      const revision = connectionRevisions.get(connection.connectionId) ?? 0;
      const result = z
        .object({ viewerId: z.string(), url: z.string(), partition: z.string() })
        .parse(
          await request({
            operation: "open-tester",
            input: {
              offer: connection.offer,
              credential: connection.credential,
            },
          }),
        );
      const url = new URL(result.url);
      if (url.protocol !== "http:" || !/^[a-f0-9]{48}\.localhost$/.test(url.hostname) || !url.port)
        throw new Error("PREVIEW_ACCESS_DENIED");
      if (revision !== (connectionRevisions.get(connection.connectionId) ?? 0)) {
        await request({ operation: "close", viewerId: result.viewerId }).catch(() => undefined);
        throw new Error("PREVIEW_VIEWER_CLOSED");
      }
      savedViewers.set(result.viewerId, {
        connectionId: connection.connectionId,
        credential: connection.credential,
      });
      if (browser)
        authentication.set(
          result.viewerId,
          createIframePreviewAuthentication(
            url.origin,
            (control) =>
              request({ operation: "authentication", viewerId: result.viewerId, input: control }),
            browser,
          ),
        );
      return result;
    },
    async close({ viewerId }) {
      authentication.get(viewerId)?.close();
      authentication.delete(viewerId);
      savedViewers.delete(viewerId);
      await request({ operation: "close", viewerId });
    },
    async state({ viewerId }) {
      return z
        .object({
          state: z.enum(["loading", "ready", "disconnected", "revoked", "error"]),
          inactivityRoute: z.enum(["local", "relay"]).optional(),
          idleSettings: PreviewIdleSettingsSchema.optional(),
          code: z.string().optional(),
        })
        .parse(await request({ operation: "state", viewerId }));
    },
    authentication: (viewerId) => authentication.get(viewerId)?.port,
    attachFrame: ({ viewerId, frame }) => authentication.get(viewerId)?.attach(frame),
  };
}

let bridge: ClientPreviewBridge | undefined;
export function getBrowserUserBridge(observe?: NativePreviewDiagnosticObserver) {
  if (typeof window === "undefined" || !isLocalPreviewHost(window.location)) return undefined;
  return (bridge ??= createBrowserUserBridge(
    window.localStorage,
    async (body) => {
      const response = await fetch("/__lyre/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Amble-Preview-Control": "1",
          "X-Lyre-Preview-Control": "1",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(
          value.code === "PREVIEW_PAID_REQUIRED" ? value.code : "PREVIEW_ACCESS_DENIED",
        );
      return value;
    },
    undefined,
    observe,
  ));
}
