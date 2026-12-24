import { z } from "zod";
import {
  NativePreviewGrantScopeSchema,
  NativePreviewOwnerGrantsSchema,
} from "@getpaseo/protocol/native-preview";
import { PreviewStreamScopeSchema } from "@getpaseo/protocol/client-preview";
// Pairing storage outlives any one daemon build. Preserve bounded permission names
// introduced by a newer build so rollback can start and deny capabilities it does
// not understand. Protocol admission remains strict; runtime users must project
// this stored list through the permissions supported by their own build.
const StoredPermissionsSchema = z
  .array(
    z
      .string()
      .regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/)
      .max(80),
  )
  .min(1)
  .max(32);

export const PrincipalSchema = z.object({
  id: z.string(),
  label: z.string(),
  hash: z.string().length(64),
  permissions: StoredPermissionsSchema,
  revoked: z.boolean(),
  pairedBy: z.string().max(80).optional(),
  pairedAt: z.number().int().nonnegative().optional(),
  lastSeenAt: z.number().int().nonnegative().optional(),
  // Per-device Wake-on-LAN opt-in. Absent on existing records means off; only the
  // host-local owner route sets it. Revoking the principal drops the opt-in.
  wakeOnLan: z.boolean().optional(),
  projectIds: z.array(z.string()).min(1).max(64).optional(),
  /**
   * Set when a retired Developer record was converted to a Viewer (owner decision 2026-11-16,
   * ADR-0146). A Viewer pairing keeps its credential, identity link and explicit
   * `nativePreviewGrants`, and holds no host permission: `permissions` stays the single
   * least-privilege marker `daemon.read` so a rollback to an older daemon (which drops this
   * field) still parses and cannot be wider than the Developer record was.
   *
   * COMPAT(developerRole): remove after 2027-05-16 with the Developer wire values.
   */
  viewer: z.literal(true).optional(),
  /**
   * What the owner let a limited device do (ADR-0426). Only ever set together with `viewer`, so
   * an older daemon, which drops this field, treats the device as a Viewer. Names this build
   * does not know give nothing.
   */
  toggles: z.array(z.string().max(40)).max(32).optional(),
  /**
   * Whether agents this device starts may use the owner's connected accounts. Absent means the
   * default: on for Full Access, off for a limited device.
   *
   * COMPAT(deviceConnectedAccounts): added in v0.2.7. An older daemon drops the field.
   */
  connectedAccounts: z.boolean().optional(),
  /**
   * Marks a stored Owner permission list as chosen explicitly after `permissions.manage`
   * existed, so startup projection never backfills that permission into a list the owner
   * narrowed. Absent on records from earlier versions.
   *
   * COMPAT(permissionsManage): added in v0.2.7. An older daemon drops the field.
   */
  permissionSetExplicit: z.literal(true).optional(),
  /**
   * Marks a stored Owner permission list as written after Remote Desktop viewing (`desktop.use`)
   * and controlling (`desktop.control`) became separate grants. Absent on records from earlier
   * versions, where `desktop.use` meant both, so startup projection keeps what those devices
   * could do. An explicit edit or a new invitation sets it, and the list is then authoritative.
   *
   * COMPAT(desktopControl): added in v0.2.8. An older daemon drops the field.
   */
  desktopControlSplit: z.literal(true).optional(),
  // Account this principal was enrolled through, when it was. Optional so pairing
  // storage written by an older daemon still parses; a manually paired owner has
  // no account link and is never retired by an account switch.
  accountId: z.string().uuid().optional(),
  /**
   * Explicit owner-assigned native preview grants for this pairing. Absent on
   * every record written before the field existed, and absent means no native
   * preview at all: the check fails closed rather than falling back to the
   * principal's workspace permissions.
   *
   * COMPAT(owner-native-preview-grant): added in 0.9.7-beta.50, remove after
   * 2027-03-26. Optional and never required, so an older daemon parses this
   * record; because `PrincipalSchema` is not strict it drops the field, which
   * denies native preview on rollback instead of widening it.
   */
  nativePreviewGrants: NativePreviewOwnerGrantsSchema.optional(),
});
export const PreviewLaunchPolicySchema = z.enum(["start-or-attach", "attach-only"]);
export const DeviceSchema = z.object({
  id: z.string(),
  label: z.string().max(80),
  hash: z.string().length(64),
  target: z.object({ workspaceId: z.string(), scriptName: z.string() }),
  revoked: z.boolean(),
  pairedBy: z.string().max(80).optional(),
  pairedAt: z.number().int().nonnegative().optional(),
  lastSeenAt: z.number().int().nonnegative().optional(),
  launchPolicy: PreviewLaunchPolicySchema.default("start-or-attach"),
  nativeScope: NativePreviewGrantScopeSchema.optional(),
  /**
   * The single stream source this app-only share may be viewed through, and the
   * interaction level the owner chose. Absent on an older or web-only share,
   * which stays confined to the host's loopback viewer. It is an explicit owner
   * choice, never inferred from the share's target.
   */
  streamScope: PreviewStreamScopeSchema.optional(),
  // Explicit owner-granted whole-desktop scope. Absent legacy app shares remain app-only.
  desktopAccess: z.literal(true).optional(),
  // Separately owner-approved packaged builds; existing app use never implies this scope.
  allowBuildDownloads: z.literal(true).optional(),
});
export type Principal = z.infer<typeof PrincipalSchema>;
export type Device = z.infer<typeof DeviceSchema>;
export type Family = "owner" | "preview";
export const SnapshotSchema = z
  .object({
    version: z.literal(1),
    generation: z.number().int().nonnegative(),
    owners: z.array(PrincipalSchema).max(256),
    previews: z.array(DeviceSchema).max(256),
    links: z
      .array(
        z
          .object({
            family: z.enum(["owner", "preview"]),
            grantId: z.string(),
            publicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
          })
          .strict(),
      )
      .max(512),
  })
  .strict()
  .superRefine((value, context) => {
    for (const family of ["owner", "preview"] as const) {
      const grants = family === "owner" ? value.owners : value.previews;
      if (new Set(grants.map((grant) => grant.id)).size !== grants.length)
        context.addIssue({ code: "custom", message: "duplicate grant" });
      const links = value.links.filter((link) => link.family === family);
      if (
        new Set(links.map((link) => link.grantId)).size !== links.length ||
        links.some((link) => !grants.some((grant) => grant.id === link.grantId))
      )
        context.addIssue({ code: "custom", message: "invalid links" });
    }
  });
export type PairingState = z.infer<typeof SnapshotSchema>;
