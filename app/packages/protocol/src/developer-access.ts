import { z } from "zod";
import { DEVELOPER_V1_KINDS } from "./amble-wire-names.js";
import { RemoteOfferSchema, RemotePermissionsSchema } from "./remote-access.js";

/*
 * COMPAT(developerRole): the Developer access role is retired (ADR-0146, owner decision
 * 2026-11-16). Hosts no longer issue or accept Developer invitations and read stored Developer
 * records as Viewers; the schemas below stay parseable only so older peers and saved records
 * still validate. Remove after 2027-05-16. Conversion lives in the host and app layers, never
 * in these schemas.
 */
export const DEVELOPER_PERMISSIONS = ["workspace.read", "workspace.write", "daemon.read"] as const;
export const DeveloperPermissionsSchema = RemotePermissionsSchema.refine(
  (permissions) =>
    permissions.length === DEVELOPER_PERMISSIONS.length &&
    DEVELOPER_PERMISSIONS.every((permission) => permissions.includes(permission)),
  "DEVELOPER_PERMISSION_MISMATCH",
);

export const DEVELOPER_EXECUTION_DISCLOSURE =
  "Selected projects limit Amble API, source and session access. Agent commands execute with the host account's permissions. Only approve developers you trust with that execution access.";

export const DeveloperScopeSchema = z
  .object({
    principalId: z.string().min(1).max(128),
    projectIds: z.array(z.string().min(1).max(128)).min(1).max(64),
  })
  .strict();

export const DeveloperApprovalSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    projectIds: z.array(z.string().min(1).max(128)).min(1).max(64),
    confirmHostExecution: z.literal(true),
  })
  .strict();

export const DeveloperInvitationSchema = z
  .object({
    kind: z.enum(DEVELOPER_V1_KINDS),
    code: z.string().min(1).max(128),
    offer: RemoteOfferSchema,
    projectIds: z.array(z.string().min(1).max(128)).min(1).max(64),
  })
  .strict();

export type DeveloperScope = z.infer<typeof DeveloperScopeSchema>;
export type DeveloperInvitation = z.infer<typeof DeveloperInvitationSchema>;
