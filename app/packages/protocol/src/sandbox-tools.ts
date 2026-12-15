import { z } from "zod";

/**
 * The owner's sandboxed agent tools setting. The host reads and writes `sandbox-tools.json` in its
 * Amble home; the client never sees host paths other than the folders the owner typed, and every
 * field in a snapshot is a host report, not a client claim.
 *
 * Off by default. When on, the Amble-run file and shell tools of an agent run in a Docker or Podman
 * container. Tools that run inside a provider's own CLI are not reached.
 */
export const SandboxToolsModeSchema = z.enum(["off", "non-main", "all"]);
export const SandboxToolsScopeSchema = z.enum(["agent", "session", "shared"]);
export const SandboxToolsBackendSchema = z.enum(["auto", "docker", "podman"]);
export const SandboxToolsWorkspaceAccessSchema = z.enum(["none", "ro", "rw"]);

export const SandboxToolsExtraFolderSchema = z
  .object({
    hostPath: z.string().min(1).max(1024),
    containerPath: z.string().min(1).max(1024).optional(),
    readOnly: z.boolean(),
  });

export const SandboxToolsSettingsSchema = z
  .object({
    mode: SandboxToolsModeSchema,
    scope: SandboxToolsScopeSchema,
    backend: SandboxToolsBackendSchema,
    workspaceAccess: SandboxToolsWorkspaceAccessSchema,
    extraFolders: z.array(SandboxToolsExtraFolderSchema).max(32),
    image: z.string().min(1).max(512),
    setupCommand: z.string().max(8192).optional(),
    network: z.string().min(1).max(128),
  });

export const SandboxToolsSnapshotSchema = z
  .object({
    settings: SandboxToolsSettingsSchema,
    fileState: z.enum(["missing", "present", "unreadable", "invalid"]),
    /** Why the saved file was not used. Never carries a path. */
    message: z.string().max(400).optional(),
    /** The engine this computer would use now, or null when neither is running. */
    engine: z.enum(["docker", "podman"]).nullable(),
  });

export const SandboxToolsGetRequestSchema = z
  .object({
    type: z.literal("sandbox.tools.get.request"),
    requestId: z.string().min(1).max(256),
  });

export const SandboxToolsGetResponseSchema = z
  .object({
    type: z.literal("sandbox.tools.get.response"),
    payload: z
      .object({ requestId: z.string().min(1).max(256), snapshot: SandboxToolsSnapshotSchema }),
  });

export const SandboxToolsSetRequestSchema = z
  .object({
    type: z.literal("sandbox.tools.set.request"),
    requestId: z.string().min(1).max(256),
    settings: SandboxToolsSettingsSchema,
  });

export const SandboxToolsSetResponseSchema = z
  .object({
    type: z.literal("sandbox.tools.set.response"),
    payload: z
      .object({ requestId: z.string().min(1).max(256), snapshot: SandboxToolsSnapshotSchema }),
  });

export type SandboxToolsMode = z.infer<typeof SandboxToolsModeSchema>;
export type SandboxToolsSettings = z.infer<typeof SandboxToolsSettingsSchema>;
export type SandboxToolsSnapshot = z.infer<typeof SandboxToolsSnapshotSchema>;
export type SandboxToolsGetRequest = z.infer<typeof SandboxToolsGetRequestSchema>;
export type SandboxToolsSetRequest = z.infer<typeof SandboxToolsSetRequestSchema>;
