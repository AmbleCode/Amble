import { approvePreviewTeam } from "./team-management.js";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import {
  TeamBanRequestSchema,
  TeamDeleteRequestSchema,
  TeamKickRequestSchema,
  TeamUnbanRequestSchema,
} from "@getpaseo/protocol/team-access";
import type { PrivatePreviewHost } from "./host.js";
import type { ViewerAppControl } from "./viewer-app-control.js";
import { isLocalPublishTarget } from "../../store-publishing/local-publish/index.js";
import { approvePreviewInvitation, PreviewOwnerApprovalSchema } from "./owner-approval.js";
import {
  NativePreviewOwnerGrantScopeSchema,
  type NativePreviewOwnerGrantScope,
} from "@getpaseo/protocol/native-preview";
import type { PreviewLanSettings } from "./lan-settings.js";
import { isLocalIpcSocket } from "../../password-connections/local-socket.js";

function teamErrorCode(error: unknown, fallback: string): string {
  if (
    error instanceof Error &&
    /^(TEAM_[A-Z_]+|TEAM[A-Z_]*DENIED|PREVIEW_TARGET_DENIED|PREVIEW_ACCESS_DENIED)$/.test(
      error.message,
    )
  )
    return error.message;
  return fallback;
}

function previewOfferUnavailable(error: unknown): boolean {
  return error instanceof Error && error.message === "PREVIEW_ACCESS_UNAVAILABLE";
}
export const requirePreviewLocalOwner: RequestHandler = (req, res, next) => {
  if (!isLocalIpcSocket(req.socket)) {
    res.status(403).json({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
    return;
  }
  next();
};

export function createPreviewOwnerRoutes(deps: {
  host: PrivatePreviewHost;
  viewerApps?: ViewerAppControl;
  available?(target: { workspaceId: string; scriptName: string }): Promise<boolean>;
  targets(
    includeBuildVersions?: boolean,
  ): Promise<Array<{ workspaceId: string; scriptName: string; title: string }>>;
  nativeTargets?(): Promise<
    Array<{
      workspaceId: string;
      scriptName: string;
      projectId: string;
      targetId: string;
      title: string;
    }>
  >;
  offer(): unknown;
  /** Offer used when minting a single-app invitation; defaults to `offer`. */
  approvalOffer?(): unknown;
  /** Host-configured stream sources an app-only share may be pointed at. */
  streamSources?(): Promise<readonly { id: string; displayLabel?: string }[]>;
  /**
   * Explicit native-preview grants for owner/developer pairings. Without an
   * entry the owner family is denied native preview, which is the intended
   * default: a workspace permission narrows a grant, never stands in for one.
   */
  ownerNativeGrants?: {
    assign(principalId: string, scopes: readonly NativePreviewOwnerGrantScope[]): void;
    revoke(principalId: string): void;
    list(principalId: string): NativePreviewOwnerGrantScope[];
  };
  lan?: PreviewLanSettings;
}) {
  const router = Router();
  // Only display metadata leaves the local-owner boundary; source paths stay here.
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers
  router.get("/stream-sources", async (_req, res) => {
    try {
      if (!deps.streamSources) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      const sources = await deps.streamSources();
      res.json(
        sources.map(({ id, displayLabel }) => (displayLabel ? { id, displayLabel } : { id })),
      );
    } catch {
      res.status(503).json({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
    }
  });
  router.get("/viewer-apps", (_req, res) => {
    res.json({ selections: deps.host.viewerApps.list() });
  });
  // The router's local-owner gate runs before parsing or dispatch.
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers
  router.post("/viewer-apps", async (req, res) => {
    try {
      const input = z
        .object({
          workspaceId: z.string().min(1).max(200),
          scriptName: z.string().min(1).max(200),
          expectedScriptName: z.string().min(1).max(200).nullable(),
          includeBuildVersions: z.literal(true).optional(),
        })
        .strict()
        .parse(req.body);
      if (!deps.viewerApps) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      const result = await deps.viewerApps.handle(
        {
          ...input,
          type: "preview.viewer-app.request",
          operation: "select",
          requestId: "local-owner",
        },
        async () => {},
      );
      res.json({
        changed:
          result.viewers !== undefined &&
          (result.viewers > 0 || input.expectedScriptName !== input.scriptName),
        viewers: result.viewers ?? 0,
      });
    } catch {
      res.status(403).json({ code: "PREVIEW_TARGET_DENIED" });
    }
  });
  router.get("/lan", (_req, res) => {
    try {
      if (!deps.lan) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      res.json(deps.lan.state());
    } catch {
      res.status(503).json({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
    }
  });
  router.post("/lan", (req, res) => {
    if (!deps.lan) {
      res.status(503).json({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
      return;
    }
    void deps.lan.save(req.body).then(
      (state) => res.json(state),
      () => res.status(403).json({ code: "PREVIEW_ACCESS_DENIED" }),
    );
  });
  // bootstrap admits this entire router on local IPC only, before body parsing.
  router.post("/entitlement", (req, res) => {
    deps.host.entitlement.update(req.body);
    res.json({ remotePreview: deps.host.entitlement.limits().relayLivePreview });
  });
  // Every rejection is caught and returned through the existing bounded owner response.
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers
  router.get("/", async (req, res) => {
    try {
      const includeBuildDownloads = req.query.includeBuildDownloads === "true";
      const includeBuildVersions = req.query.includeBuildVersions === "true";
      const targets = await deps.targets(includeBuildVersions);
      res.json({
        remotePreview: deps.host.entitlement.limits().relayLivePreview,
        targets: includeBuildDownloads
          ? await Promise.all(
              targets.map(async (target) => ({
                ...target,
                ...(includeBuildVersions && deps.available
                  ? { available: await deps.available(target) }
                  : {}),
                ...(isLocalPublishTarget(target) ? { publishedBuild: true } : {}),
                ...((await deps.host.buildDownloadAvailable(target))
                  ? { buildDownloads: true }
                  : {}),
              })),
            )
          : targets,
        ...(includeBuildDownloads && deps.host.supportsBuildDownloads()
          ? { buildDownloadsSupported: true }
          : {}),
        nativeTargets: deps.nativeTargets ? await deps.nativeTargets() : [],
        devices: deps.host.access.list().map((d) => ({
          id: d.id,
          label: d.label,
          pairedBy: d.pairedBy,
          pairedAt: d.pairedAt,
          lastSeenAt: d.lastSeenAt,
          workspaceId: d.target.workspaceId,
          scriptName: d.target.scriptName,
          launchPolicy: d.launchPolicy,
          nativeScope: d.nativeScope,
          desktopAccess: d.desktopAccess === true,
        })),
      });
    } catch {
      res.status(503).json({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
    }
  });
  // The bounded owner handler catches every rejection and returns the public denial.
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers
  router.post("/approve", async (req, res) => {
    try {
      const input = PreviewOwnerApprovalSchema.parse(req.body);
      res.json(
        await approvePreviewInvitation(
          { ...deps, offer: deps.approvalOffer ?? deps.offer },
          input,
          () => {},
        ),
      );
    } catch (error) {
      if (error instanceof Error && error.message === "WEB_ACCESS_UNAVAILABLE") {
        res.status(409).json({ code: "WEB_ACCESS_UNAVAILABLE" });
        return;
      }
      const unavailable = previewOfferUnavailable(error);
      res
        .status(unavailable ? 503 : 403)
        .json({ code: unavailable ? "PREVIEW_ACCESS_UNAVAILABLE" : "PREVIEW_ACCESS_DENIED" });
    }
  });
  router.post("/revoke", (req, res) => {
    try {
      const input = z
        .object({ deviceId: z.string().max(200) })
        .strict()
        .parse(req.body);
      deps.host.access.revoke(input.deviceId);
      res.json({ ok: true });
    } catch {
      res.status(403).json({ code: "PREVIEW_ACCESS_DENIED" });
    }
  });
  router.post("/desktop-access", (req, res) => {
    try {
      const input = z
        .object({ deviceId: z.string().min(1).max(200), enabled: z.boolean() })
        .strict()
        .parse(req.body);
      deps.host.access.setDesktopAccess(input.deviceId, input.enabled);
      res.json({ ok: true });
    } catch {
      res.status(403).json({ code: "PREVIEW_ACCESS_DENIED" });
    }
  });
  router.post("/teams/list", (req, res) => {
    try {
      const requested = req.body?.includeBuildDownloads === true;
      res.json({
        teams: deps.host.teams.listTeams().map((team) => {
          const invitation = deps.host.teams.activeInvitation(team.id);
          return Object.assign({}, team, {
            memberCount: deps.host.teams.members(team.id).length,
            invitationActive: invitation.active,
            invitationExpiresAt: invitation.expiresAt,
          });
        }),
        ...(requested && deps.host.supportsBuildDownloads()
          ? { buildDownloads: deps.host.teams.buildDownloadPreferences() }
          : {}),
      });
    } catch {
      res.status(503).json({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
    }
  });
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers
  router.post("/teams/create", async (req, res) => {
    try {
      res.json(await approvePreviewTeam(deps, req.body));
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  router.post("/teams/invitation", (req, res) => {
    try {
      const input = z
        .object({ teamId: z.string().max(200) })
        .strict()
        .parse(req.body);
      const offer = deps.offer();
      res.json({ ...deps.host.teams.createInvitation(input.teamId), offer });
    } catch (error) {
      if (previewOfferUnavailable(error)) {
        res.status(503).json({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
      } else {
        res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
      }
    }
  });
  router.post("/teams/members", (req, res) => {
    try {
      const input = z
        .object({ teamId: z.string().max(200) })
        .strict()
        .parse(req.body);
      res.json({ members: deps.host.teams.members(input.teamId) });
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  router.post("/teams/kick", (req, res) => {
    try {
      const input = TeamKickRequestSchema.parse(req.body);
      deps.host.teams.kick(input.teamId, input.deviceId);
      res.json({ ok: true });
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  router.post("/teams/ban", (req, res) => {
    try {
      const input = TeamBanRequestSchema.parse(req.body);
      deps.host.teams.ban(input.teamId, input.deviceId);
      res.json({ ok: true });
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  router.post("/teams/bans", (req, res) => {
    try {
      const input = z
        .object({ teamId: z.string().min(1).max(128).optional() })
        .strict()
        .parse(req.body);
      res.json({ bans: deps.host.teams.listBans(input.teamId) });
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  router.post("/teams/unban", (req, res) => {
    try {
      const input = TeamUnbanRequestSchema.parse(req.body);
      deps.host.teams.unban(input.teamId, input.publicKey);
      res.json({ ok: true });
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  router.post("/teams/delete", (req, res) => {
    try {
      const input = TeamDeleteRequestSchema.parse(req.body);
      deps.host.teams.deleteTeam(input.teamId);
      res.json({ ok: true });
    } catch (error) {
      res.status(403).json({ code: teamErrorCode(error, "PREVIEW_ACCESS_DENIED") });
    }
  });
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers
  router.post("/native-preview-grants", (req, res) => {
    const grants = deps.ownerNativeGrants;
    if (!grants) {
      res.status(403).json({ code: "OWNER_CREDENTIAL_DENIED" });
      return;
    }
    try {
      const input = z
        .object({
          principalId: z.string().min(1).max(200),
          scopes: z.array(NativePreviewOwnerGrantScopeSchema).max(16),
        })
        .strict()
        .parse(req.body);
      if (input.scopes.length === 0) grants.revoke(input.principalId);
      else grants.assign(input.principalId, input.scopes);
      res.json({ ok: true, grants: grants.list(input.principalId) });
    } catch {
      res.status(403).json({ code: "OWNER_CREDENTIAL_DENIED" });
    }
  });
  router.get("/native-preview-grants", (req, res) => {
    const grants = deps.ownerNativeGrants;
    if (!grants) {
      res.status(403).json({ code: "OWNER_CREDENTIAL_DENIED" });
      return;
    }
    const principalId = typeof req.query.principalId === "string" ? req.query.principalId : "";
    if (!principalId || principalId.length > 200) {
      res.status(403).json({ code: "OWNER_CREDENTIAL_DENIED" });
      return;
    }
    res.json({ grants: grants.list(principalId) });
  });
  return router;
}
