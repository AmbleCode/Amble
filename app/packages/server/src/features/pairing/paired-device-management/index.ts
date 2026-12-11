import {
  PairedDeviceOperationSchema,
  PairedDeviceResultSchema,
  type PairedDeviceOperation,
  type PairedDeviceResult,
} from "@getpaseo/protocol/paired-devices";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { OwnerLanOffer } from "@getpaseo/protocol/owner-lan";
import {
  type createRemoteOwnerRoutes,
  type OwnerLanSettings,
} from "../../remote-routes/remote-access/index.js";
type RemoteAccess = Parameters<typeof createRemoteOwnerRoutes>[0];
import {
  approvePreviewTeam,
  type PrivatePreviewHost,
  type PreviewLanSettings,
  type PreviewTarget,
} from "../../mobile-viewer/client-preview/index.js";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";

export interface PairedDeviceManagement {
  execute(
    operation: PairedDeviceOperation,
    assertAuthorized: () => void,
  ): Promise<PairedDeviceResult>;
}

export function createPairedDeviceManagement(deps: {
  serverId: string;
  access: RemoteAccess;
  ownerLan: OwnerLanSettings;
  previewLan: PreviewLanSettings;
  preview: PrivatePreviewHost;
  projects(): Promise<Array<{ projectId: string; title: string }>>;
  targets(): Promise<PreviewTarget[]>;
  streamSources(): Promise<Array<{ id: string }>>;
  ownerOffer(): RemoteOffer;
  previewOffer(): PreviewOffer;
  pin(): OwnerLanOffer;
}): PairedDeviceManagement {
  const network = () => ({ owner: deps.ownerLan.state(), preview: deps.previewLan.state() });
  async function executeTeam(
    operation: Extract<PairedDeviceOperation, { action: `team-${string}` }>,
    assertAuthorized: () => void,
  ): Promise<unknown> {
    let value: unknown;
    switch (operation.action) {
      case "team-list":
        value = {
          teams: deps.preview.teams.listTeams().map((team) => {
            const invitation = deps.preview.teams.activeInvitation(team.id);
            return Object.assign({}, team, {
              memberCount: deps.preview.teams.members(team.id).length,
              invitationActive: invitation.active,
              invitationExpiresAt: invitation.expiresAt,
            });
          }),
          ...(deps.preview.supportsBuildDownloads()
            ? { buildDownloads: deps.preview.teams.buildDownloadPreferences() }
            : {}),
        };
        break;
      case "team-create":
        value = await approvePreviewTeam(
          { host: deps.preview, targets: deps.targets, streamSources: deps.streamSources },
          operation.input,
          assertAuthorized,
        );
        break;
      case "team-invitation": {
        const offer = deps.previewOffer();
        assertAuthorized();
        value = { ...deps.preview.teams.createInvitation(operation.input.teamId), offer };
        break;
      }
      case "team-members":
        value = { members: deps.preview.teams.members(operation.input.teamId) };
        break;
      case "team-kick":
        deps.preview.teams.kick(operation.input.teamId, operation.input.deviceId);
        value = { ok: true };
        break;
      case "team-ban":
        deps.preview.teams.ban(operation.input.teamId, operation.input.deviceId);
        value = { ok: true };
        break;
      case "team-bans":
        value = { bans: deps.preview.teams.listBans(operation.input.teamId) };
        break;
      case "team-unban":
        deps.preview.teams.unban(operation.input.teamId, operation.input.publicKey);
        value = { ok: true };
        break;
      case "team-delete":
        deps.preview.teams.deleteTeam(operation.input.teamId);
        value = { ok: true };
        break;
    }
    return value;
  }
  return {
    async execute(raw, assertAuthorized) {
      assertAuthorized();
      const operation = PairedDeviceOperationSchema.parse(raw);
      let value: unknown;
      switch (operation.action) {
        case "state": {
          const projects = await deps.projects();
          assertAuthorized();
          value = {
            serverId: deps.serverId,
            permissions: OWNER_PERMISSIONS,
            principals: deps.access
              .list()
              .map(
                ({
                  id,
                  label,
                  permissions,
                  projectIds,
                  pairedBy,
                  pairedAt,
                  lastSeenAt,
                  wakeOnLan,
                  toggles,
                }) => ({
                  id,
                  // This reply has no field for toggles, and a limited device must not read as
                  // Full Access. An app that knows them takes the name from the owner list.
                  label: toggles ? `${label.slice(0, 70)} (limited)` : label,
                  permissions,
                  projectIds,
                  pairedBy,
                  pairedAt,
                  lastSeenAt,
                  wakeOnLan,
                }),
              ),
            projects,
          };
          break;
        }
        case "developer-approve": {
          // The Developer role is retired (owner decision 2026-11-16): only Owner and Viewer can
          // be granted. COMPAT(developerRole): the wire operation stays parseable for previous-release
          // clients, but this host no longer issues a Developer invitation.
          assertAuthorized();
          throw new Error("DEVELOPER_ACCESS_DENIED");
        }
        case "wake": {
          assertAuthorized();
          if (!deps.access.setWakeEnabled(operation.input.principalId, operation.input.enabled))
            throw new Error("WAKE_SETTING_FAILED");
          value = { ok: true };
          break;
        }
        case "network-state":
          value = network();
          break;
        case "network-save": {
          const { owner, preview } = operation.input;
          // Validate every submitted draft before any persistence or listener withdrawal.
          if (owner) deps.ownerLan.validate(owner);
          if (preview) deps.previewLan.validate(preview);
          const ownerChoice = owner ?? deps.ownerLan.state().saved;
          const previewChoice = preview ?? deps.previewLan.state().saved;
          if (
            ownerChoice.enabled &&
            previewChoice.enabled &&
            ownerChoice.address === previewChoice.address &&
            ownerChoice.port === previewChoice.port
          )
            throw new Error("OWNER_LAN_DENIED");
          assertAuthorized();
          if (preview) await deps.previewLan.save(preview);
          assertAuthorized();
          // Owner withdrawal may end the requesting connection. Never replay this write.
          if (owner) await deps.ownerLan.save(owner);
          assertAuthorized();
          value = network();
          break;
        }
        case "overlay-save":
          value = await deps.ownerLan.saveOverlay(operation.input);
          break;
        case "overlay-adapters":
          value = await deps.ownerLan.saveOverlayRequest({ list: true });
          break;
        case "overlay-adapter-save":
          value = await deps.ownerLan.saveOverlayRequest(operation.input);
          break;
        case "network-pin":
          value = deps.pin();
          break;
        default:
          value = await executeTeam(operation, assertAuthorized);
          break;
      }
      assertAuthorized();
      return PairedDeviceResultSchema.parse({ action: operation.action, value });
    },
  };
}
