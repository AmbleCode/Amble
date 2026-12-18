import {
  PreviewAccessApprovalSchema,
  PreviewAccessInvitationSchema,
  PreviewAccessRevocationSchema,
  PreviewAccessStateSchema,
  SharedContentItemSchema,
  type PreviewAccessApproval,
  type PreviewAccessInvitation,
  type PreviewAccessRevocation,
  type PreviewAccessState,
  type SharedContentItem,
} from "@getpaseo/protocol/preview-access";
import {
  approvePreviewInvitation,
  type PreviewOwnerApprovalDependencies,
} from "./owner-approval.js";
import type { PreviewTarget } from "./sessions.js";
import { isSharedItemTarget } from "./shared-item-target.js";
import { isLocalPublishTarget } from "../../store-publishing/local-publish/index.js";

export interface PreviewAccessManagement {
  state(assertAuthorized: () => void): Promise<PreviewAccessState>;
  approve(
    input: PreviewAccessApproval,
    assertAuthorized: () => void,
  ): Promise<PreviewAccessInvitation>;
  revoke(input: PreviewAccessRevocation, assertAuthorized: () => void): { ok: true };
  content(workspaceId: string, assertAuthorized: () => void): Promise<SharedContentItem[]>;
}

export function createPreviewAccessManagement(
  deps: Omit<PreviewOwnerApprovalDependencies, "targets" | "nativeTargets" | "sharedContent"> & {
    sharedContent?: PreviewOwnerApprovalDependencies["sharedContent"] & {
      offered(workspaceId: string): Promise<SharedContentItem[]>;
    };
    targets(
      includeBuildVersions?: boolean,
    ): Promise<Array<Omit<PreviewAccessState["targets"][number], "available">>>;
    nativeTargets?(): Promise<
      Array<PreviewTarget & { projectId: string; targetId: string; title: string }>
    >;
    available(target: PreviewTarget): Promise<boolean>;
  },
): PreviewAccessManagement {
  return {
    async state(assertAuthorized) {
      assertAuthorized();
      const configured = await deps.targets(true);
      assertAuthorized();
      const targets = await Promise.all(
        configured.map(async (target) => {
          const result: PreviewAccessState["targets"][number] = {
            workspaceId: target.workspaceId,
            scriptName: target.scriptName,
            title: target.title,
            available: await deps.available(target),
          };
          if (isLocalPublishTarget(target)) result.publishedBuild = true;
          if (target.buildVersion) result.buildVersion = target.buildVersion;
          if (await deps.host.buildDownloadAvailable(target)) result.buildDownloads = true;
          return result;
        }),
      );
      assertAuthorized();
      const nativeTargets = deps.nativeTargets ? await deps.nativeTargets() : [];
      assertAuthorized();
      const sources = deps.streamSources ? await deps.streamSources() : [];
      assertAuthorized();
      return PreviewAccessStateSchema.parse({
        remotePreview: deps.host.entitlement.limits().relayLivePreview,
        ...(deps.host.supportsBuildDownloads() ? { buildDownloadsSupported: true } : {}),
        targets,
        nativeTargets: nativeTargets.map(
          ({ workspaceId, scriptName, projectId, targetId, title }) => ({
            workspaceId,
            scriptName,
            projectId,
            targetId,
            title,
          }),
        ),
        devices: deps.host.access.list().map((device) => ({
          id: device.id,
          label: device.label,
          pairedBy: device.pairedBy,
          pairedAt: device.pairedAt,
          lastSeenAt: device.lastSeenAt,
          workspaceId: device.target.workspaceId,
          scriptName: device.target.scriptName,
          launchPolicy: device.launchPolicy,
          nativeScope: device.nativeScope,
          desktopAccess: device.desktopAccess === true,
        })),
        selections: deps.host.viewerApps.list(),
        streamSources: sources.map(({ id, displayLabel }) =>
          displayLabel ? { id, displayLabel } : { id },
        ),
      });
    },
    async approve(input, assertAuthorized) {
      assertAuthorized();
      const parsed = PreviewAccessApprovalSchema.parse(input);
      const result = await approvePreviewInvitation(
        // Validate the offer before issuance on this typed wire path.
        { ...deps, offer: () => PreviewAccessInvitationSchema.shape.offer.parse(deps.offer()) },
        parsed,
        assertAuthorized,
        // A shared item is checked against its add-on's own list instead.
        isSharedItemTarget(parsed) ? undefined : deps.available,
      );
      assertAuthorized();
      return PreviewAccessInvitationSchema.parse(result);
    },
    async content(workspaceId, assertAuthorized) {
      assertAuthorized();
      const items = deps.sharedContent ? await deps.sharedContent.offered(workspaceId) : [];
      assertAuthorized();
      // Host file names never leave this computer.
      return items.map((item) => SharedContentItemSchema.parse(item));
    },
    revoke(input, assertAuthorized) {
      assertAuthorized();
      const parsed = PreviewAccessRevocationSchema.parse(input);
      assertAuthorized();
      deps.host.access.revoke(parsed.deviceId);
      return { ok: true };
    },
  };
}
