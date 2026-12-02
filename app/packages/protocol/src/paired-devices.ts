import { z } from "zod";
import { DaemonPermissionSchema } from "./daemon-permissions.js";
import { OwnerLanConfigSchema } from "./host-config.js";
import { OwnerLanOfferSchema } from "./owner-lan.js";
import {
  OwnerOverlayAdapterChoiceSchema,
  OwnerOverlayAdapterStateSchema,
} from "./owner-overlay.js";
import { DeveloperApprovalSchema, DeveloperInvitationSchema } from "./developer-access.js";
import { PreviewOfferSchema } from "./client-preview.js";
import {
  TeamSchema,
  TeamCreateRequestSchema,
  TeamInvitationSchema,
  TeamMemberSchema,
  TeamBanListSchema,
  TeamKickRequestSchema,
  TeamUnbanRequestSchema,
} from "./team-access.js";

const Id = z.string().min(1).max(200);
const Empty = z.object({}).strict();
const TeamId = z.object({ teamId: Id }).strict();
const Choice = z
  .object({ interfaceName: z.string().min(1).max(200), address: z.string().min(1).max(45) })
  .strict();
export const LanSettingsStateSchema = z
  .object({
    saved: OwnerLanConfigSchema,
    effective: Choice.extend({ port: z.number().int().min(1).max(65535).optional() }).nullable(),
    choices: z.array(Choice).max(256),
    locked: z.boolean(),
    active: z.boolean(),
    restartRequired: z.boolean(),
    defaulted: z.boolean().optional(),
    code: z.string().max(80).optional(),
    overlay: Choice.extend({
      enabled: z.boolean().optional(),
      active: z.boolean().optional(),
      code: z.string().max(80).optional(),
      applied: z.boolean().optional(),
    })
      .nullable()
      .optional(),
  })
  .strict();
const Network = z
  .object({ owner: LanSettingsStateSchema, preview: LanSettingsStateSchema })
  .strict();
export const PairedDeviceStateSchema = z
  .object({
    serverId: Id,
    permissions: z.array(DaemonPermissionSchema).max(64),
    principals: z
      .array(
        z
          .object({
            id: Id,
            label: z.string().max(80),
            permissions: z.array(DaemonPermissionSchema).max(64),
            projectIds: z.array(Id).max(64).optional(),
            pairedBy: Id.optional(),
            pairedAt: z.number().optional(),
            lastSeenAt: z.number().optional(),
            wakeOnLan: z.boolean().optional(),
            self: z.boolean().optional(),
          })
          .strict(),
      )
      .max(256),
    projects: z.array(z.object({ projectId: Id, title: z.string().max(2000) }).strict()).max(4096),
  })
  .strict();
const TeamList = z
  .object({
    teams: z
      .array(
        TeamSchema.extend({
          memberCount: z.number().int().nonnegative(),
          invitationActive: z.boolean(),
          invitationExpiresAt: z.number().nullable(),
        }).strict(),
      )
      .max(32),
    buildDownloads: z.record(Id, z.literal(true)).optional(),
  })
  .strict();
const Ok = z.object({ ok: z.literal(true) }).strict();
export const PairedDeviceOperationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("state"), input: Empty }).strict(),
  // COMPAT(developerRole): hosts answer DEVELOPER_ACCESS_DENIED (ADR-0146); remove after 2027-05-16.
  z.object({ action: z.literal("developer-approve"), input: DeveloperApprovalSchema }).strict(),
  z
    .object({
      action: z.literal("wake"),
      input: z.object({ principalId: Id, enabled: z.boolean() }).strict(),
    })
    .strict(),
  z.object({ action: z.literal("network-state"), input: Empty }).strict(),
  z
    .object({
      action: z.literal("network-save"),
      input: z
        .object({
          owner: OwnerLanConfigSchema.optional(),
          preview: OwnerLanConfigSchema.optional(),
        })
        .strict()
        .refine((v) => v.owner !== undefined || v.preview !== undefined),
    })
    .strict(),
  z
    .object({
      action: z.literal("overlay-save"),
      input: z.object({ enabled: z.boolean() }).strict(),
    })
    .strict(),
  // COMPAT(ownerOverlayAdapter): added 2026-11-25 (ADR-0323). Older hosts reject the unknown
  // action and the client hides the picker; `overlay-save` and network state are unchanged.
  z.object({ action: z.literal("overlay-adapters"), input: Empty }).strict(),
  z
    .object({
      action: z.literal("overlay-adapter-save"),
      input: z.object({ adapter: OwnerOverlayAdapterChoiceSchema.nullable() }).strict(),
    })
    .strict(),
  z.object({ action: z.literal("network-pin"), input: Empty }).strict(),
  z.object({ action: z.literal("team-list"), input: Empty }).strict(),
  z.object({ action: z.literal("team-create"), input: TeamCreateRequestSchema }).strict(),
  z.object({ action: z.literal("team-invitation"), input: TeamId }).strict(),
  z.object({ action: z.literal("team-members"), input: TeamId }).strict(),
  z.object({ action: z.literal("team-kick"), input: TeamKickRequestSchema }).strict(),
  z.object({ action: z.literal("team-ban"), input: TeamKickRequestSchema }).strict(),
  z
    .object({ action: z.literal("team-bans"), input: z.object({ teamId: Id.optional() }).strict() })
    .strict(),
  z.object({ action: z.literal("team-unban"), input: TeamUnbanRequestSchema }).strict(),
  z.object({ action: z.literal("team-delete"), input: TeamId }).strict(),
]);
export const PairedDeviceResultSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("state"), value: PairedDeviceStateSchema }).strict(),
  z.object({ action: z.literal("developer-approve"), value: DeveloperInvitationSchema }).strict(),
  z.object({ action: z.literal("wake"), value: Ok }).strict(),
  z.object({ action: z.literal("network-state"), value: Network }).strict(),
  z.object({ action: z.literal("network-save"), value: Network }).strict(),
  z.object({ action: z.literal("overlay-save"), value: LanSettingsStateSchema }).strict(),
  z
    .object({ action: z.literal("overlay-adapters"), value: OwnerOverlayAdapterStateSchema })
    .strict(),
  z
    .object({ action: z.literal("overlay-adapter-save"), value: OwnerOverlayAdapterStateSchema })
    .strict(),
  z.object({ action: z.literal("network-pin"), value: OwnerLanOfferSchema }).strict(),
  z.object({ action: z.literal("team-list"), value: TeamList }).strict(),
  z
    .object({ action: z.literal("team-create"), value: z.object({ team: TeamSchema }).strict() })
    .strict(),
  z
    .object({
      action: z.literal("team-invitation"),
      value: TeamInvitationSchema.extend({ offer: PreviewOfferSchema }).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("team-members"),
      value: z.object({ members: z.array(TeamMemberSchema).max(1024) }).strict(),
    })
    .strict(),
  z.object({ action: z.literal("team-kick"), value: Ok }).strict(),
  z.object({ action: z.literal("team-ban"), value: Ok }).strict(),
  z.object({ action: z.literal("team-bans"), value: TeamBanListSchema }).strict(),
  z.object({ action: z.literal("team-unban"), value: Ok }).strict(),
  z.object({ action: z.literal("team-delete"), value: Ok }).strict(),
]);
export type PairedDeviceOperation = z.infer<typeof PairedDeviceOperationSchema>;
export type PairedDeviceResult = z.infer<typeof PairedDeviceResultSchema>;
export type PairedDeviceState = z.infer<typeof PairedDeviceStateSchema>;
export const PairedDeviceRequestSchema = z
  .object({
    type: z.literal("paired.devices.request"),
    requestId: Id,
    operation: PairedDeviceOperationSchema,
  })
  .strict();
export const PairedDeviceResponseSchema = z
  .object({
    type: z.literal("paired.devices.response"),
    payload: z.object({ requestId: Id, result: PairedDeviceResultSchema }).strict(),
  })
  .strict();
