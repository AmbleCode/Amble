import {
  PreviewAppIconResponseSchema,
  PREVIEW_APP_ICON_RESPONSE_LIMIT,
} from "@getpaseo/protocol/preview-app-icon";
import { PreviewStreamScopeSchema } from "@getpaseo/protocol/client-preview";
import { PreviewAuthIntentSchema } from "@getpaseo/protocol/preview-authentication";
import { app, ipcMain, type WebContents } from "electron";
import { parsePairingRefreshInput, blockedPreviewSender } from "./blocked-senders";
import { z } from "zod";
import { PreviewTargetSchema } from "@getpaseo/protocol/client-preview";
import {
  NativePreviewShareSchema,
  NativePreviewGrantScopeSchema,
} from "@getpaseo/protocol/native-preview";
import { previewRequest } from "./transport.js";
export {
  registerPreviewRtcIpc,
  PREVIEW_RTC_HOST_EVENT,
  PREVIEW_RTC_START_COMMAND,
  PREVIEW_RTC_FORWARD_COMMAND,
  PREVIEW_RTC_STOP_COMMAND,
  PREVIEW_RTC_STATUS_COMMAND,
} from "./rtc-host-ipc.js";
import { Offer, connections, save, requireSecureStorage, type Connection } from "./credentials.js";
import {
  openViewer,
  closeAllPreviewViewers,
  closePreviewViewer,
  previewViewerState,
  previewViewerAuthentication,
  launchPreviewViewerAuthentication,
  keepPreviewViewerRunning,
  trackRemotePreviewResolution,
} from "./viewer.js";
import { requestLocalOwner } from "../../../daemon/local-owner-http.js";
import { registerNativeSimulatorIpc } from "./simulator.js";
import { localSimulatorConnection } from "./local-simulator.js";
export {
  allowPrivatePreviewAttach,
  bindPrivatePreviewGuest,
  privatePreviewProfile,
  closeRemotePreviewViewers,
  movePrivatePreviewViewer,
} from "./viewer.js";
export { openRenderedBrowser } from "./rendered-browser.js";
export type {
  RenderedBrowser,
  RenderedBrowserInput,
  RenderedBrowserInputEvent,
} from "./rendered-browser.js";
const publicConnection = (connection: Connection) => ({
  connectionId: connection.connectionId,
  label: connection.label,
  serverId: connection.offer.serverId,
  daemonPublicKeyB64: connection.offer.daemonPublicKeyB64,
  ...(!connection.connectionId.startsWith("account:") ? { appOnly: true as const } : {}),
  ...(connection.nativePreview ? { nativePreview: connection.nativePreview } : {}),
});
const ownerRequest = (route: string, body?: unknown) =>
  requestLocalOwner("client-preview", route, body);
export function registerPrivatePreviewIpc(
  isTrustedOwner: (sender: WebContents) => boolean,
  remoteConnection: (
    serverId: string,
  ) => Promise<(Pick<Connection, "credential" | "offer"> & { isCurrent(): boolean }) | undefined>,
) {
  registerNativeSimulatorIpc(isTrustedOwner, {
    connections,
    remoteConnection,
    localConnection: localSimulatorConnection,
  });
  const handle = (
    name: string,
    fn: (sender: WebContents, input: unknown) => Promise<unknown> | unknown,
  ) =>
    ipcMain.handle(`lyre:client-preview:${name}`, (event, input) => {
      if (
        event.sender.getType() !== "window" ||
        event.senderFrame !== event.sender.mainFrame ||
        !isTrustedOwner(event.sender)
      )
        throw new Error("PREVIEW_OWNER_REQUIRED");
      return fn(event.sender, input);
    });
  handle("hostState", (_sender, input) => {
    if (input === undefined) return ownerRequest("/");
    const parsed = z
      .object({
        includeBuildDownloads: z.literal(true),
        includeBuildVersions: z.literal(true).optional(),
      })
      .strict()
      .parse(input);
    return ownerRequest(
      `/?includeBuildDownloads=true${parsed.includeBuildVersions ? "&includeBuildVersions=true" : ""}`,
    );
  });
  handle("streamSources", () => ownerRequest("/stream-sources"));
  handle("viewerApps", () => ownerRequest("/viewer-apps"));
  handle("selectViewerApp", (_sender, input) =>
    ownerRequest(
      "/viewer-apps",
      z
        .object({
          workspaceId: z.string().min(1).max(200),
          scriptName: z.string().min(1).max(200),
          expectedScriptName: z.string().min(1).max(200).nullable(),
          includeBuildVersions: z.literal(true).optional(),
        })
        .strict()
        .parse(input),
    ),
  );
  handle("desktopAccess", (_sender, input) =>
    ownerRequest(
      "/desktop-access",
      z
        .object({ deviceId: z.string().min(1).max(200), enabled: z.boolean() })
        .strict()
        .parse(input),
    ),
  );
  handle("lanState", () => ownerRequest("/lan"));
  handle("saveLan", (_sender, input) => ownerRequest("/lan", input));
  handle("approve", (_sender, input) =>
    ownerRequest(
      "/approve",
      z
        .object({
          workspaceId: z.string(),
          scriptName: z.string(),
          label: z.string(),
          nativeScope: NativePreviewGrantScopeSchema.optional(),
          streamScope: PreviewStreamScopeSchema.optional(),
        })
        .strict()
        .parse(input),
    ),
  );
  handle("revoke", (_sender, input) =>
    ownerRequest("/revoke", z.object({ deviceId: z.string() }).strict().parse(input)),
  );
  handle("teamList", (_sender, input) =>
    ownerRequest(
      "/teams/list",
      input === undefined
        ? {}
        : z
            .object({ includeBuildDownloads: z.literal(true) })
            .strict()
            .parse(input),
    ),
  );
  handle("teamCreate", (_sender, input) => ownerRequest("/teams/create", input));
  handle("teamInvitation", (_sender, input) =>
    ownerRequest("/teams/invitation", z.object({ teamId: z.string() }).strict().parse(input)),
  );
  handle("teamMembers", (_sender, input) =>
    ownerRequest("/teams/members", z.object({ teamId: z.string() }).strict().parse(input)),
  );
  handle("teamKick", (_sender, input) =>
    ownerRequest(
      "/teams/kick",
      z.object({ teamId: z.string(), deviceId: z.string() }).strict().parse(input),
    ),
  );
  handle("teamBan", (_sender, input) =>
    ownerRequest(
      "/teams/ban",
      z.object({ teamId: z.string(), deviceId: z.string() }).strict().parse(input),
    ),
  );
  handle("teamBans", (_sender, input) =>
    ownerRequest("/teams/bans", z.object({ teamId: z.string().optional() }).strict().parse(input)),
  );
  handle("teamUnban", (_sender, input) =>
    ownerRequest(
      "/teams/unban",
      z.object({ teamId: z.string().optional(), publicKey: z.string() }).strict().parse(input),
    ),
  );
  handle("teamDelete", (_sender, input) =>
    ownerRequest("/teams/delete", z.object({ teamId: z.string() }).strict().parse(input)),
  );
  handle("updateSavedPairings", async (_sender, input) => {
    const { blockedSenders } = parsePairingRefreshInput(input);
    for (const record of connections()) {
      if (blockedPreviewSender(blockedSenders, record.offer)) continue;
      await previewRequest(record.offer, {
        type: "lyre.preview.link",
        credential: record.credential,
      });
    }
  });
  handle("enroll", async (_sender, input) => {
    const request = z
      .object({ code: z.string().max(128), offer: Offer })
      .strict()
      .parse(input);
    requireSecureStorage();
    const result = z
      .object({
        credential: z.string(),
        id: z.string(),
        label: z.string(),
        nativePreview: NativePreviewShareSchema.optional(),
        previewIdleSettings: z.literal(true).optional(),
      })
      .parse(
        await previewRequest(request.offer, { type: "lyre.preview.enroll", code: request.code }),
      );
    const connection = {
      connectionId: result.id,
      label: result.label,
      credential: result.credential,
      offer: request.offer,
      ...(result.nativePreview ? { nativePreview: result.nativePreview } : {}),
      ...(result.previewIdleSettings ? { previewIdleSettings: true as const } : {}),
    };
    save([...connections(), connection]);
    return publicConnection(connection);
  });
  handle("enrollTeam", async (_sender, input) => {
    const request = z
      .object({ code: z.string().max(128), offer: Offer })
      .strict()
      .parse(input);
    requireSecureStorage();
    const result = z
      .object({
        teamId: z.string().min(1).max(128),
        devices: z
          .array(z.object({ credential: z.string(), id: z.string(), label: z.string() }).strict())
          .min(1)
          .max(256),
      })
      .strict()
      .parse(
        await previewRequest(request.offer, { type: "lyre.preview.enroll", code: request.code }),
      );
    const next = connections().filter(
      (connection) => !result.devices.some((device) => device.id === connection.connectionId),
    );
    const created = result.devices.map((device) => ({
      connectionId: device.id,
      label: device.label,
      credential: device.credential,
      offer: request.offer,
    }));
    save([...next, ...created]);
    return { connections: created.map(publicConnection) };
  });
  handle("connections", () => connections().map(publicConnection));
  handle("appIcon", async (_sender, input) => {
    const { connectionId } = z
      .object({ connectionId: z.string().min(1).max(200) })
      .strict()
      .parse(input);
    const connection = connections().find((entry) => entry.connectionId === connectionId);
    if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
    const response = await previewRequest(
      connection.offer,
      {
        type: "lyre.preview.link",
        credential: connection.credential,
        includeAppIcon: true,
      },
      undefined,
      { maxResponseChars: PREVIEW_APP_ICON_RESPONSE_LIMIT },
    );
    return PreviewAppIconResponseSchema.parse(response).appIcon;
  });
  handle("desktopEligibility", async (_sender, input) => {
    const { connectionId } = z
      .object({ connectionId: z.string().min(1).max(200) })
      .strict()
      .parse(input);
    const connection = connections().find((entry) => entry.connectionId === connectionId);
    if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
    const response = await previewRequest(connection.offer, {
      type: "lyre.preview.desktop-access",
      credential: connection.credential,
    });
    const result = z
      .object({ type: z.literal("lyre.preview.desktop-access"), enabled: z.boolean() })
      .strict()
      .parse(response);
    return { enabled: result.enabled };
  });
  handle("open", async (sender, input) => {
    const remote = z
      .object({
        serverId: z.string().min(1).max(200),
        target: PreviewTargetSchema,
        browserId: z.string().min(1).max(200),
      })
      .strict()
      .safeParse(input);
    if (remote.success) {
      const pending = trackRemotePreviewResolution(remote.data.serverId);
      try {
        const connection = await remoteConnection(remote.data.serverId);
        if (!connection || connection.offer.serverId !== remote.data.serverId)
          throw new Error("PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE");
        return await openViewer(sender, connection, remote.data.browserId, remote.data.target, {
          serverId: remote.data.serverId,
          isCurrent: () => {
            try {
              return pending.isCurrent() && !sender.isDestroyed() && connection.isCurrent();
            } catch {
              return false;
            }
          },
        });
      } finally {
        pending.dispose();
      }
    }
    const request = z
      .object({ connectionId: z.string(), browserId: z.string() })
      .strict()
      .parse(input);
    const connection = connections().find((c) => c.connectionId === request.connectionId);
    if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
    return openViewer(sender, connection, request.browserId);
  });
  handle("close", (sender, input) => {
    const { viewerId } = z.object({ viewerId: z.string() }).parse(input);
    closePreviewViewer(sender.id, viewerId);
  });
  handle("state", (sender, input) => {
    const { viewerId } = z.object({ viewerId: z.string() }).parse(input);
    return previewViewerState(sender.id, viewerId);
  });
  handle("keep-running", (sender, input) => {
    const { viewerId } = z.object({ viewerId: z.string() }).parse(input);
    return keepPreviewViewerRunning(sender.id, viewerId);
  });
  for (const operation of ["status", "begin", "complete", "cancel"] as const) {
    handle(`auth-${operation}`, (sender, input) => {
      const request = z
        .object({
          viewerId: z.string().uuid(),
          attemptId: z
            .string()
            .min(32)
            .max(128)
            .regex(/^[A-Za-z0-9_-]+$/)
            .optional(),
          intent: PreviewAuthIntentSchema.optional(),
        })
        .strict()
        .parse(input);
      if (
        (operation === "begin" && !request.intent) ||
        ((operation === "complete" || operation === "cancel") && !request.attemptId)
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      return previewViewerAuthentication(
        sender.id,
        request.viewerId,
        operation,
        request.attemptId,
        request.intent,
      );
    });
  }
  app.on("before-quit", closeAllPreviewViewers);
  handle("auth-launch", (sender, input) => {
    const value = z
      .object({
        viewerId: z.string().uuid(),
        attemptId: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/),
      })
      .strict()
      .parse(input);
    return launchPreviewViewerAuthentication(sender.id, value.viewerId, value.attemptId);
  });
}
