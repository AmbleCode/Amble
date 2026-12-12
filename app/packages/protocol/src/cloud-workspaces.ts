import { z } from "zod";
import { HostDirectoryOfferSchema } from "./host-directory.js";
import { OwnerInvitationSchema } from "./remote-access.js";

function containsControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** Independent account control API. Existing daemon handshakes are unchanged. */
const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const Instant = z.string().datetime({ offset: true });
const Money = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const Revision = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const Hash = z.string().regex(/^[a-f0-9]{64}$/);
const Text = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((value) => !containsControlCharacter(value));
const EnvironmentName = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
  .refine((value) => !["__proto__", "constructor", "prototype"].includes(value));
const EnvironmentValue = z
  .string()
  .max(8192)
  .refine((value) => !value.includes("\u0000"));
/** Named variables copied into the cloud host's process environment at startup. */
export const CloudEnvironmentVariablesSchema = z
  .record(EnvironmentName, EnvironmentValue)
  .refine((value) => Object.keys(value).length <= 50, {
    message: "At most 50 environment variables are allowed",
  });

const AdditionalRepositoryUrl = z
  .url()
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      ["github.com", "gitlab.com", "bitbucket.org"].includes(url.hostname)
    );
  });
/** A shell script run once on the cloud computer after its repositories are cloned. */
export const CloudSetupScriptSchema = z
  .string()
  .max(8192)
  .refine((value) => !value.includes("\u0000"), {
    message: "Setup script contains an invalid character",
  });
export const CloudAdditionalRepositorySchema = z
  .object({
    url: AdditionalRepositoryUrl,
    ref: z
      .string()
      .min(1)
      .max(200)
      .regex(/^[A-Za-z0-9][A-Za-z0-9/._-]*$/)
      .optional(),
    /** Directory name beside the primary checkout; never a path. */
    directory: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  })
  .strict();
/** Up to 19 more repositories, so an environment spans 20 repositories in total. */
export const CloudAdditionalRepositoriesSchema = z
  .array(CloudAdditionalRepositorySchema)
  .max(19)
  .refine(
    (items) => new Set(items.map((item) => item.directory.toLowerCase())).size === items.length,
    {
      message: "Repository directories must be unique",
    },
  )
  .refine((items) => items.every((item) => item.directory !== "." && item.directory !== ".."), {
    message: "Repository directory is invalid",
  });

/**
 * Parses lines of "https://host/owner/name[.git] [ref]" into additional repositories.
 * The directory is the repository name. Validation of hosts and uniqueness stays with
 * CloudAdditionalRepositoriesSchema.
 */
export function parseCloudAdditionalRepositories(
  lines: readonly string[],
): z.input<typeof CloudAdditionalRepositorySchema>[] {
  const items: z.input<typeof CloudAdditionalRepositorySchema>[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const [url = "", ref] = line.split(/\s+/);
    const segments = url.replace(/\/+$/, "").split("/");
    const name = (segments[segments.length - 1] ?? "").replace(/\.git$/, "");
    items.push({ url, ...(ref ? { ref } : {}), directory: name });
  }
  return items;
}

export const CloudComputerStatusSchema = z.enum([
  "creating",
  "starting",
  "running",
  "stopping",
  "stopped",
  "deleting",
  "deleted",
  "failed",
  "unknown",
]);
export const CloudCheckpointStatusSchema = z
  .object({
    revision: Hash,
    syncedAt: Instant,
  })
  .strict();
/** Materialized source revision reported by the cloud runtime, not the transfer receipt. */
export const CloudImportedCheckpointSchema = z
  .object({
    revision: Hash,
    importedAt: Instant,
  })
  .strict();
export const CloudComputerSchema = z
  .object({
    id: Id,
    name: Text,
    projectId: Id,
    revision: Revision,
    status: CloudComputerStatusSchema,
    region: Id,
    sizeId: Id,
    storageGiB: z.number().int().min(1).max(16384),
    createdAt: Instant,
    updatedAt: Instant,
    lastActiveAt: Instant.nullable(),
    activeTasks: z.number().int().nonnegative().nullable(),
    connectionReady: z.boolean(),
    lastCheckpoint: CloudCheckpointStatusSchema.nullable(),
    /**
     * COMPAT(cloud-checkpoint-import): added in v0.1.10, present only when the
     * caller requests the capability. Absent means "not reported", not "not imported".
     */
    lastImportedCheckpoint: CloudImportedCheckpointSchema.nullable().optional(),
    diagnosticCode: z
      .string()
      .regex(/^[A-Z0-9_]{1,100}$/)
      .optional(),
  })
  .strict();

export const CloudWorkspaceCatalogSchema = z
  .object({
    available: z.boolean(),
    provider: z.string().max(80),
    regions: z.array(z.object({ id: Id, label: Text }).strict()).max(100),
    sizes: z
      .array(
        z
          .object({
            id: Id,
            label: Text,
            cpus: z.number().int().min(1).max(128),
            memoryMiB: z.number().int().min(256).max(1048576),
            computeHourlyCents: Money.nullable(),
          })
          .strict(),
      )
      .max(100),
    storageMonthlyCentsPerGiB: Money.nullable(),
    currency: z.literal("USD"),
    minStorageGiB: z.number().int().min(1).max(16384).optional(),
    maxStorageGiB: z.number().int().nonnegative().max(16384),
    maxComputers: z.number().int().nonnegative().max(1000),
  })
  .strict();
export const CloudWorkspaceUsageSchema = z
  .object({
    periodStart: Instant,
    periodEnd: Instant,
    computeSeconds: z.number().finite().nonnegative(),
    storageBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    estimatedCostCents: Money.nullable(),
    reservedCents: Money,
    budgetCents: Money.nullable(),
    /**
     * Account-scoped continuity preference. Absent on older control services and
     * records, which means enabled. The phone watcher must not start a computer
     * after the owner turned this off.
     */
    fallbackEnabled: z.boolean().optional(),
    /**
     * Outbound data over the trailing allowance window (ADR-0105).
     * COMPAT(cloudEgressMeter): added 2026-11-19. A control service returns it only to callers
     * that send `egress-meter` in x-amble-cloud-features, so an older strict client never sees
     * an unknown key. Keep optional until every supported client sends the feature.
     */
    egress: z
      .object({
        usedBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        limitBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
        state: z.enum(["ok", "warning", "exhausted"]),
        observedAt: Instant.optional(),
      })
      .strict()
      .optional(),
    asOf: Instant,
  })
  .strict();
const Amount = z.number().finite().nonnegative();
/**
 * The account's own paid-term meter over the control service's trailing allowance window. The
 * window rolls with time, so there is no reset instant. Unknown keys are dropped, not refused,
 * so a newer control service stays readable. `allowance` is absent when none is configured.
 * COMPAT(cloudUsageMeter): added 2026-12-08; a client treats a refused read as unavailable.
 */
export const CloudWorkspaceMeterSchema = z.object({
  periodStart: Instant,
  periodEnd: Instant,
  runningSeconds: Amount,
  /** At least one interval had no confirmed end (including a computer running now). */
  includesConservativeIntervals: z.boolean(),
  retainedDisks: Amount,
  retainedStorageGiB: Amount,
  allowance: z.object({ runningSecondsPerMonth: Amount, storageGiB: Amount }).optional(),
});
export type CloudWorkspaceMeter = z.infer<typeof CloudWorkspaceMeterSchema>;

export const CloudWorkspaceListSchema = z
  .object({
    computers: z.array(CloudComputerSchema).max(1000),
    usage: CloudWorkspaceUsageSchema,
  })
  .strict();

export const CloudEnvironmentSchema = z
  .object({
    id: Id,
    name: Text,
    projectId: Id,
    revision: Revision,
    region: Id,
    repositoryUrl: z.string().max(2048).optional(),
    repositoryRef: z.string().max(200).optional(),
    /** Repositories beyond the primary; absent from older control services. */
    additionalRepositoryCount: z.number().int().nonnegative().max(19).optional(),
    hasSetupScript: z.boolean().optional(),
    variableCount: z.number().int().nonnegative().max(50),
    secretCount: z.number().int().nonnegative().max(50),
    createdAt: Instant,
    updatedAt: Instant,
  })
  .strict();
export const CloudEnvironmentListSchema = z
  .object({ environments: z.array(CloudEnvironmentSchema).max(100) })
  .strict();
/** A GitHub account or organization the person connected so cloud computers can read its repositories. */
export const CloudGithubInstallationSchema = z
  .object({
    installationId: z.number().int().positive(),
    login: z.string().min(1).max(100),
    connectedAt: Instant,
  })
  .strict();
export const CloudGithubInstallationListSchema = z
  .object({ installations: z.array(CloudGithubInstallationSchema).max(20) })
  .strict();
/** Only ever a GitHub App install page, so the client can open it without further checks. */
export const CloudGithubInstallIntentSchema = z
  .object({
    url: z
      .url()
      .max(2048)
      .refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === "https:" &&
          url.hostname === "github.com" &&
          !url.username &&
          !url.password &&
          /^\/apps\/[A-Za-z0-9-]{1,100}\/installations\/new$/u.test(url.pathname)
        );
      }),
    expiresAt: Instant,
  })
  .strict();
export const CloudGithubRemoveSchema = z
  .object({ installationId: z.number().int().positive() })
  .strict();
export const CloudGithubRemovedSchema = z.object({ removed: z.literal(true) }).strict();
export const CloudEnvironmentSaveSchema = z
  .object({
    name: Text,
    projectId: Id,
    computerId: Id,
    expectedComputerRevision: Revision,
  })
  .strict();
export const CloudEnvironmentDeleteSchema = z
  .object({ projectId: Id, expectedRevision: Revision })
  .strict();

export const CloudWorkspaceCreateSchema = z
  .object({
    name: Text,
    projectId: Id,
    /** Reuse a saved environment's region, repository, variables and sealed secrets. */
    environmentId: Id.optional(),
    region: Id,
    sizeId: Id,
    storageGiB: z.number().int().min(1).max(16384),
    repositoryUrl: z
      .url()
      .max(2048)
      .refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash
        );
      })
      .optional(),
    repositoryRef: z
      .string()
      .min(1)
      .max(200)
      .regex(/^[A-Za-z0-9][A-Za-z0-9/._-]*$/)
      .optional(),
    /** Non-secret variables copied to the cloud host's process environment. */
    additionalRepositories: CloudAdditionalRepositoriesSchema.optional(),
    /** Runs once after cloning, with the computer's variables and secrets in its environment. */
    setupScript: CloudSetupScriptSchema.optional(),
    variables: CloudEnvironmentVariablesSchema.optional(),
    /** Write-only secrets sealed by the control service and delivered at bootstrap. */
    secrets: CloudEnvironmentVariablesSchema.optional(),
    /**
     * Create the new computer's disk from a snapshot of another of this account's computers (ADR-0155).
     * The source is never modified. COMPAT(cloudRestoreFromSnapshot): added 2026-11-19; optional.
     */
    restoreFrom: z.object({ computerId: Id, snapshotId: Id }).strict().optional(),
    acknowledgeCloudExecution: z.literal(true),
  })
  .strict();
export const CloudVolumeSnapshotSchema = z
  .object({
    id: Id,
    status: Text,
    createdAt: z.string().max(64).optional(),
    sizeBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    /** Only a completed snapshot can be restored. */
    restorable: z.boolean(),
  })
  .strict();
export const CloudSnapshotListSchema = z
  .object({ snapshots: z.array(CloudVolumeSnapshotSchema).max(1000) })
  .strict();
export const CloudWorkspaceMutationSchema = z.object({ expectedRevision: Revision }).strict();
export const CloudWorkspaceStopSchema = CloudWorkspaceMutationSchema.extend({
  confirmStopActiveTasks: z.boolean().default(false),
  /** Explicit recovery only: owned VM stop without a healthy daemon/task flush. */
  confirmStopUnknownWorkload: z.boolean().default(false),
}).strict();
/** Changes the size of a stopped computer; applies from its next start. */
export const CloudWorkspaceResizeSchema = CloudWorkspaceMutationSchema.extend({
  sizeId: Id,
}).strict();
export const CloudWorkspaceDeleteSchema = CloudWorkspaceMutationSchema.extend({
  deleteStorage: z.boolean().default(false),
  confirmDelete: z.literal(true),
}).strict();
export const CloudWorkspaceBudgetSchema = z
  .object({
    budgetCents: Money,
    acknowledgeStorageCharges: z.literal(true),
    /** Optional continuity preference saved with the account budget. */
    fallbackEnabled: z.boolean().optional(),
  })
  .strict();
export const CloudWorkspaceMutationResultSchema = z
  .object({
    computer: CloudComputerSchema,
    operationId: Id,
  })
  .strict();
export const CloudWorkspaceConnectionSchema = z.union([
  z.object({ offer: HostDirectoryOfferSchema, expiresAt: Instant }).strict(),
  z.object({ invitation: OwnerInvitationSchema, expiresAt: Instant }).strict(),
]);
export const CloudWorkspaceCheckpointBindingRequestSchema = z
  .object({
    sourceHostId: Id,
    localWorkspaceId: Id,
    localProjectId: Id,
    // COMPAT(cloudProjectSync): added 2026-11-07; retain through 2027-11-07. Requests a
    // durable 30-day automatic sync grant. Send only after the control service's
    // checkpoint-grants list route answers 200; older controls reject this field.
    automaticSync: z.literal(true).optional(),
  })
  .strict();
export const CloudWorkspaceCheckpointBindingSchema = z
  .object({
    bindingToken: z.string().min(32).max(256),
    expiresAt: Instant,
    // COMPAT(cloudProjectSync): present only for automatic sync grants.
    automaticSync: z
      .object({ grantId: Id, expiresAt: Instant, renewAfter: Instant })
      .strict()
      .optional(),
  })
  .strict();
export const CloudWorkspaceErrorSchema = z
  .object({
    error: z
      .object({
        code: z.string().regex(/^[A-Z0-9_]{1,100}$/),
        message: z.string().min(1).max(300),
        retryable: z.boolean(),
        operationId: Id.optional(),
      })
      .strict(),
  })
  .strict();

const RelativePath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value.includes("\\") &&
      !value.includes(":") &&
      !containsControlCharacter(value) &&
      value.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
  );
export const CloudCheckpointPrepareSchema = z
  .object({
    paths: z.array(RelativePath).min(1).max(1000),
    parentRevision: Hash.optional(),
  })
  .strict();
export const CloudCheckpointReviewActionSchema = z.object({ reviewId: Id }).strict();
export const CloudCheckpointRevisionActionSchema = z.object({ revision: Hash }).strict();
export const CloudCheckpointReturnSchema = z
  .object({
    departureRevision: Hash,
    returnRevision: Hash,
  })
  .strict();
export const CloudCheckpointContinuousSchema = z
  .object({
    enabled: z.boolean(),
    revision: Hash.optional(),
    intervalMs: z.number().int().min(30000).max(86400000).optional(),
  })
  .strict();

/** Bounded, account-owned grant metadata. Credentials never cross this response. */
export const CloudCheckpointGrantsSchema = z
  .object({
    grants: z
      .array(
        z
          .object({
            grantId: Id,
            sourceHostId: Id,
            localWorkspaceId: Id,
            localProjectId: Id,
            cloudComputerId: Id,
            createdAt: Instant,
            renewedAt: Instant,
            expiresAt: Instant,
            renewAfter: Instant,
            lastUsedAt: Instant.nullable(),
          })
          .strict(),
      )
      .max(50),
  })
  .strict();

/** Downloading a stopped computer's files after the plan ended, without renewing (ADR-0340).
 * Not strict, and the reason and failure are open strings, so a newer control service can add to it. */
export const CloudExportStatusSchema = z.object({
  /** An export can be started now. */
  eligible: z.boolean(),
  reason: z.string().max(64).optional(),
  state: z.enum(["none", "preparing", "ready", "downloading", "finishing", "done", "failed"]),
  /** One-use address, present only in the `ready` state. */
  downloadUrl: z.string().url().max(2048).startsWith("https://").optional(),
  expiresAt: Instant.optional(),
  deletionAt: Instant.optional(),
  failure: z.string().max(64).optional(),
  /** Items the archive could not read. */
  warnings: z.number().int().nonnegative().optional(),
});

/** Main-owned desktop bridge: the renderer supplies no destination or credentials. */
export const CloudWorkspaceBridgeRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("catalog") }).strict(),
  z.object({ action: z.literal("list") }).strict(),
  z.object({ action: z.literal("meter") }).strict(),
  // COMPAT(cloud-sync-grant-probe): added in v0.2.0; retain until 2027-05-14
  // and the control floor supports durable grants. Previous controls receive only
  // this GET, never an unsupported automaticSync binding mutation.
  z.object({ action: z.literal("checkpoint-grants") }).strict(),
  z.object({ action: z.literal("environments") }).strict(),
  z.object({ action: z.literal("github") }).strict(),
  z.object({ action: z.literal("github-install"), requestId: Id }).strict(),
  z
    .object({ action: z.literal("github-remove"), requestId: Id, input: CloudGithubRemoveSchema })
    .strict(),
  z
    .object({
      action: z.literal("environment-save"),
      requestId: Id,
      input: CloudEnvironmentSaveSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("environment-delete"),
      id: Id,
      requestId: Id,
      input: CloudEnvironmentDeleteSchema,
    })
    .strict(),
  z
    .object({ action: z.literal("create"), requestId: Id, input: CloudWorkspaceCreateSchema })
    .strict(),
  z.object({ action: z.literal("get"), id: Id }).strict(),
  /** ADR-0340. An older control service answers 404, which clients treat as not offered. */
  z.object({ action: z.literal("export-status"), id: Id }).strict(),
  z.object({ action: z.literal("export"), id: Id, requestId: Id }).strict(),
  z.object({ action: z.literal("export-cancel"), id: Id, requestId: Id }).strict(),
  /** Snapshots a new computer can be created from (`create` with `restoreFrom`), ADR-0155. */
  z.object({ action: z.literal("snapshots"), id: Id }).strict(),
  z
    .object({
      action: z.enum(["start", "reconcile"]),
      id: Id,
      requestId: Id,
      input: CloudWorkspaceMutationSchema,
    })
    .strict(),
  z
    .object({ action: z.literal("stop"), id: Id, requestId: Id, input: CloudWorkspaceStopSchema })
    .strict(),
  z
    .object({
      action: z.literal("resize"),
      id: Id,
      requestId: Id,
      input: CloudWorkspaceResizeSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("delete"),
      id: Id,
      requestId: Id,
      input: CloudWorkspaceDeleteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("connection"),
      id: Id,
      requestId: Id,
      input: CloudWorkspaceMutationSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("checkpoint-binding"),
      id: Id,
      requestId: Id,
      input: CloudWorkspaceCheckpointBindingRequestSchema,
    })
    .strict(),
  z
    .object({ action: z.literal("budget"), requestId: Id, input: CloudWorkspaceBudgetSchema })
    .strict(),
]);
export function cloudWorkspaceRequestRoute(request: CloudWorkspaceBridgeRequest): {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  requestId?: string;
} {
  switch (request.action) {
    case "catalog":
      return { method: "GET", path: "/v1/cloud-workspaces/catalog" };
    case "list":
      return { method: "GET", path: "/v1/cloud-workspaces" };
    case "meter":
      return { method: "GET", path: "/v1/cloud-workspaces/meter" };
    case "checkpoint-grants":
      return { method: "GET", path: "/v1/cloud-workspaces/checkpoint-grants" };
    case "environments":
      return { method: "GET", path: "/v1/cloud-workspaces/environments" };
    case "github":
      return { method: "GET", path: "/v1/cloud-workspaces/github" };
    case "github-install":
      return {
        method: "POST",
        path: "/v1/cloud-workspaces/github/install-intent",
        body: {},
        requestId: request.requestId,
      };
    case "github-remove":
      return {
        method: "POST",
        path: "/v1/cloud-workspaces/github/remove",
        body: request.input,
        requestId: request.requestId,
      };
    case "environment-save":
      return {
        method: "POST",
        path: "/v1/cloud-workspaces/environments",
        body: request.input,
        requestId: request.requestId,
      };
    case "environment-delete":
      return {
        method: "POST",
        path: `/v1/cloud-workspaces/environments/${encodeURIComponent(request.id)}/delete`,
        body: request.input,
        requestId: request.requestId,
      };
    case "get":
      return { method: "GET", path: `/v1/cloud-workspaces/${encodeURIComponent(request.id)}` };
    case "snapshots":
      return {
        method: "GET",
        path: `/v1/cloud-workspaces/${encodeURIComponent(request.id)}/snapshots`,
      };
    case "export-status":
      return {
        method: "GET",
        path: `/v1/cloud-workspaces/${encodeURIComponent(request.id)}/export`,
      };
    case "export":
    case "export-cancel":
      return {
        method: "POST",
        path: `/v1/cloud-workspaces/${encodeURIComponent(request.id)}/export${request.action === "export" ? "" : "/cancel"}`,
        body: {},
        requestId: request.requestId,
      };
    case "create":
      return {
        method: "POST",
        path: "/v1/cloud-workspaces",
        body: request.input,
        requestId: request.requestId,
      };
    case "budget":
      return {
        method: "POST",
        path: "/v1/cloud-workspaces/budget",
        body: request.input,
        requestId: request.requestId,
      };
    default:
      return {
        method: "POST",
        path: `/v1/cloud-workspaces/${encodeURIComponent(request.id)}/${request.action}`,
        body: request.input,
        requestId: request.requestId,
      };
  }
}

export function cloudWorkspaceResponseSchema(request: CloudWorkspaceBridgeRequest): z.ZodType {
  switch (request.action) {
    case "catalog":
      return CloudWorkspaceCatalogSchema;
    case "checkpoint-grants":
      return CloudCheckpointGrantsSchema;
    case "environments":
      return CloudEnvironmentListSchema;
    case "github":
      return CloudGithubInstallationListSchema;
    case "github-install":
      return CloudGithubInstallIntentSchema;
    case "github-remove":
      return CloudGithubRemovedSchema;
    case "environment-save":
    case "environment-delete":
      return CloudEnvironmentSchema;
    case "list":
      return CloudWorkspaceListSchema;
    case "meter":
      return CloudWorkspaceMeterSchema;
    case "get":
      return CloudComputerSchema;
    case "snapshots":
      return CloudSnapshotListSchema;
    case "budget":
      return CloudWorkspaceUsageSchema;
    case "connection":
      return CloudWorkspaceConnectionSchema;
    case "checkpoint-binding":
      return CloudWorkspaceCheckpointBindingSchema;
    case "export-status":
    case "export":
    case "export-cancel":
      return CloudExportStatusSchema;
    default:
      return CloudWorkspaceMutationResultSchema;
  }
}

export type CloudComputer = z.infer<typeof CloudComputerSchema>;
export type CloudImportedCheckpoint = z.infer<typeof CloudImportedCheckpointSchema>;
export type CloudComputerStatus = z.infer<typeof CloudComputerStatusSchema>;
export type CloudWorkspaceCatalog = z.infer<typeof CloudWorkspaceCatalogSchema>;
export type CloudWorkspaceUsage = z.infer<typeof CloudWorkspaceUsageSchema>;
export type CloudWorkspaceList = z.infer<typeof CloudWorkspaceListSchema>;
export type CloudEnvironment = z.infer<typeof CloudEnvironmentSchema>;
export type CloudEnvironmentList = z.infer<typeof CloudEnvironmentListSchema>;
export type CloudGithubInstallation = z.infer<typeof CloudGithubInstallationSchema>;
export type CloudGithubInstallationList = z.infer<typeof CloudGithubInstallationListSchema>;
export type CloudGithubInstallIntent = z.infer<typeof CloudGithubInstallIntentSchema>;
export type CloudEnvironmentSave = z.infer<typeof CloudEnvironmentSaveSchema>;
export type CloudEnvironmentDelete = z.infer<typeof CloudEnvironmentDeleteSchema>;
export type CloudWorkspaceCreate = z.infer<typeof CloudWorkspaceCreateSchema>;
export type CloudWorkspaceMutation = z.infer<typeof CloudWorkspaceMutationSchema>;
export type CloudWorkspaceStop = z.infer<typeof CloudWorkspaceStopSchema>;
export type CloudWorkspaceResize = z.infer<typeof CloudWorkspaceResizeSchema>;
export type CloudWorkspaceDelete = z.infer<typeof CloudWorkspaceDeleteSchema>;
export type CloudWorkspaceBudget = z.infer<typeof CloudWorkspaceBudgetSchema>;
export type CloudWorkspaceMutationResult = z.infer<typeof CloudWorkspaceMutationResultSchema>;
export type CloudWorkspaceConnection = z.infer<typeof CloudWorkspaceConnectionSchema>;
export type CloudWorkspaceBridgeRequest = z.infer<typeof CloudWorkspaceBridgeRequestSchema>;
export type CloudExportStatus = z.infer<typeof CloudExportStatusSchema>;
