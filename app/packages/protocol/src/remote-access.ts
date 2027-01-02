import { z } from "zod";
import { OWNER_V1_KINDS } from "./lyre-wire-names.js";
import { DAEMON_PERMISSIONS, receivedPermissions } from "./daemon-permissions.js";
import { IdentityProofSchema } from "./client-identity.js";
import { OwnerOverlayOfferSchema } from "./owner-overlay-offer.js";
export {
  isSharedRangeOverlayAddress,
  OwnerOverlayOfferSchema,
  type OwnerOverlayOffer,
} from "./owner-overlay-offer.js";
export {
  AuthenticatedOwnerLanOfferSchema,
  type AuthenticatedOwnerLanOffer,
} from "./owner-route.js";

export const RemoteOfferSchema = z
  .object({
    serverId: z.string().min(1).max(200),
    daemonPublicKeyB64: z.string().min(1).max(200),
    relayEndpoint: z
      .string()
      .min(1)
      .max(300)
      .regex(/^[A-Za-z0-9.[\]:-]+$/),
    relayUseTls: z.boolean(),
  })
  .strict();
export const RemotePermissionsSchema = z.array(z.enum(DAEMON_PERMISSIONS)).min(1).max(32);
/** The same list as read by the device or app receiving it. */
export const ReceivedPermissionsSchema = receivedPermissions(RemotePermissionsSchema);
export const OwnerApprovalSchema = z
  .object({
    label: z.string().trim().min(1).max(80).optional(),
    permissions: RemotePermissionsSchema,
  })
  .strict();
/**
 * The names a limited device can be given (ADR-0426). Plain strings on the wire: the host
 * decides which it knows, so a newer name never breaks an older reader.
 * COMPAT(deviceToggles): added in v0.2.5, keep the fields optional until 2027-06-30.
 */
/** What an owner can offer today, and what each one implies. The host enforces all of it. */
export const DEVICE_TOGGLES = [
  "chats.read",
  "chats.send",
  "files.read",
  "files.write",
  "terminal",
  // An Apple Watch asking the computer for a call grant, call memory and start receipts
  // (ADR-0460). It carries no chat, file or terminal access of its own.
  "watch.calls",
] as const;
export type DeviceToggle = (typeof DEVICE_TOGGLES)[number];
export const DEVICE_TOGGLE_RULES: Record<
  DeviceToggle,
  { fullControl: boolean; requires?: DeviceToggle }
> = {
  "chats.read": { fullControl: false },
  "chats.send": { fullControl: true, requires: "chats.read" },
  "files.read": { fullControl: false },
  "files.write": { fullControl: true, requires: "files.read" },
  terminal: { fullControl: true },
  "watch.calls": { fullControl: false, requires: "chats.read" },
};
export const DeviceTogglesSchema = z.array(z.string().min(1).max(40)).min(1).max(32);
export const OwnerLimitedApprovalSchema = z
  .object({
    label: z.string().trim().min(1).max(80).optional(),
    toggles: DeviceTogglesSchema,
  })
  .strict();
/** The permissions a paired device is to hold. The host decides which names it accepts. */
export const DevicePermissionsSchema = z.array(z.string().min(1).max(80)).min(1).max(32);
export const OwnerInvitationSchema = z
  .object({
    kind: z.enum(OWNER_V1_KINDS),
    code: z.preprocess(
      (value) => (typeof value === "number" && Number.isInteger(value) ? String(value) : value),
      z.string().min(1).max(128),
    ),
    offer: RemoteOfferSchema,
    permissions: ReceivedPermissionsSchema,
  })
  .strict();
export type RemoteOffer = z.infer<typeof RemoteOfferSchema>;
export type OwnerInvitation = z.infer<typeof OwnerInvitationSchema>;

/**
 * Owner management requires a saved Full Access owner credential. The account token is
 * optional: an account is never required. Hosts released before ADR-0121 still demand it,
 * so a signed-in client keeps sending it. COMPAT(ownerManageToken): added in v0.2.0,
 * stop sending it after 2027-06-30 once the host floor no longer requires it.
 */
const OwnerManagementAccessTokenSchema = z
  .string()
  .min(20)
  .max(8192)
  .regex(/^[A-Za-z0-9._-]+$/);
export const OwnerManagementRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("list"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
      // Opt-in so an older client parsing a strict list item schema still
      // receives only the fields it knows. See ADR-0034.
      includePairingFacts: z.boolean().optional(),
      // Opt-in for the same reason: only an app that knows limited devices is told about them.
      includeToggles: z.boolean().optional(),
      // COMPAT(devicePermissions): added in v0.2.7, keep optional until 2027-06-30. Sent only to
      // a host that advertises `devicePermissions`, because an older one refuses the field.
      includePermissions: z.boolean().optional(),
      // COMPAT(deviceConnectedAccounts): added in v0.2.7, keep optional until 2027-06-30. Sent only
      // to a host that advertises `deviceConnectedAccounts`.
      includeConnectedAccounts: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("approve"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
      label: z.string().trim().min(1).max(80),
      // A limited device. An older host refuses the field, so it can never become Full Access.
      toggles: DeviceTogglesSchema.optional(),
      // COMPAT(deviceInvitationPermissions): added in v0.2.7, keep optional until 2027-06-30.
      // The owner set this new device should get; sent only to a host that advertises
      // `deviceInvitationPermissions`, because an older host refuses the field. Without it
      // the invitation grants Full Access.
      permissions: DevicePermissionsSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("permissions"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("set-toggles"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
      principalId: z.string().min(1).max(128),
      toggles: DeviceTogglesSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("set-permissions"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
      principalId: z.string().min(1).max(128),
      permissions: DevicePermissionsSchema,
      // Whether agents this device starts may use the owner's connected accounts. It is not a
      // member of the permission enum: released clients parse that enum strictly.
      connectedAccounts: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("revoke"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
      principalId: z.string().min(1).max(128),
      kind: z.enum(["owner", "user"]),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.manage"),
      action: z.literal("desktop-access"),
      credential: z.string().min(1).max(128),
      accessToken: OwnerManagementAccessTokenSchema.optional(),
      principalId: z.string().min(1).max(128),
      enabled: z.boolean(),
    })
    .strict(),
]);
export const OwnerManagementResponseSchema = z.discriminatedUnion("action", [
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("list"),
      serverId: z.string(),
      principals: z
        .array(
          z
            .object({
              id: z.string(),
              label: z.string(),
              projectIds: z.array(z.string()).optional(),
              self: z.boolean().optional(),
              toggles: z.array(z.string().max(40)).max(32).optional(),
              permissions: z.array(z.string().max(80)).max(32).optional(),
              connectedAccounts: z.boolean().optional(),
              pairedBy: z.string().max(80).optional(),
              pairedAt: z.number().int().nonnegative().optional(),
              lastSeenAt: z.number().int().nonnegative().optional(),
            })
            .strict(),
        )
        .max(256),
      users: z
        .array(
          z
            .object({
              id: z.string(),
              label: z.string(),
              workspaceId: z.string(),
              scriptName: z.string(),
              desktopAccess: z.boolean().optional(),
              pairedBy: z.string().max(80).optional(),
              pairedAt: z.number().int().nonnegative().optional(),
              lastSeenAt: z.number().int().nonnegative().optional(),
            })
            .strict(),
        )
        .max(256),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("approve"),
      invitation: OwnerInvitationSchema,
    })
    .strict(),
  // COMPAT(deviceInvitationPermissions): added in v0.2.7, keep optional until 2027-06-30.
  // Only a host that advertises `deviceInvitationPermissions` answers this action.
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("permissions"),
      permissions: z.array(z.string().max(80)).min(1).max(32),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("set-toggles"),
      ok: z.literal(true),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("set-permissions"),
      ok: z.literal(true),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("revoke"),
      ok: z.literal(true),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.owner.managed"),
      action: z.literal("desktop-access"),
      ok: z.literal(true),
    })
    .strict(),
]);
export type OwnerManagementResponse = z.infer<typeof OwnerManagementResponseSchema>;

/** Authenticated owner routing metadata; null withdraws a previously saved route. */
export const OwnerReadySchema = z
  .object({
    type: z.literal("lyre.owner.ready"),
    relayOffer: RemoteOfferSchema.nullable().optional(),
    overlayOffer: OwnerOverlayOfferSchema.nullable().optional(),
  })
  .strict();

/**
 * Account-authorized owner enrollment. The client proves possession of its device
 * key with an `owner.account` identity challenge and presents a live account
 * session for the host's bound owner account. The host verifies the session and
 * returns an owner credential plus its current relay route. This is not an
 * invitation: a session for any other account is denied.
 */
export const OwnerAccountEnrollRequestSchema = z
  .object({
    type: z.literal("lyre.owner.account"),
    accessToken: z
      .string()
      .min(20)
      .max(8192)
      .regex(/^[A-Za-z0-9._-]+$/),
    identity: IdentityProofSchema,
    deviceModel: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export const OwnerAccountEnrollmentSchema = z
  .object({
    principalId: z.string().min(1).max(200),
    label: z.string().max(80),
    credential: z.string().min(1).max(128),
    permissions: ReceivedPermissionsSchema,
    relayOffer: RemoteOfferSchema.nullable().optional(),
  })
  .strict();
export type OwnerAccountEnrollRequest = z.infer<typeof OwnerAccountEnrollRequestSchema>;
export type OwnerAccountEnrollment = z.infer<typeof OwnerAccountEnrollmentSchema>;
