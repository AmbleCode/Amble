import { z } from "zod";

/**
 * Temporary containers on a host. The daemon creates disposable Docker or Podman
 * containers that expire on their own; Amble never mounts host paths into them and
 * only manages containers it labeled itself. Responses carry bounded status data:
 * runtime command output and internal paths never travel back to the client.
 *
 * The list request also carries a read-only `scope`. Absent means the Amble-owned
 * temporary set; `"running"` asks for every running container the runtime reports
 * on the host. The running scope is an inventory view only: it never mutates a
 * container Amble did not create.
 */
export const TEMPORARY_CONTAINER_RUNTIMES = ["docker", "podman"] as const;
export const TemporaryContainerRuntimeSchema = z.enum(TEMPORARY_CONTAINER_RUNTIMES);

export const TemporaryContainerIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/);

export const TemporaryContainerImageSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/:@-]*$/);

export const TemporaryContainerNameSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/);

export const TemporaryContainerTtlMinutesSchema = z.number().int().min(1).max(1440);

/**
 * Read scope for `sandbox.container.list`. Omitted keeps the historical
 * temporary-only behavior; `"running"` lists running host containers read-only.
 */
export const TEMPORARY_CONTAINER_LIST_SCOPES = ["temporary", "running", "all"] as const;
export const TemporaryContainerListScopeSchema = z.enum(TEMPORARY_CONTAINER_LIST_SCOPES);

export const CONTAINER_ACTIONS = [
  "start",
  "stop",
  "restart",
  "pause",
  "unpause",
  "remove",
] as const;
export const ContainerActionSchema = z.enum(CONTAINER_ACTIONS);

export const CONTAINER_TOOL_OPERATIONS = [
  "logs",
  "inspect",
  "exec",
  "list-files",
  "read-file",
] as const;
export const ContainerToolOperationSchema = z.enum(CONTAINER_TOOL_OPERATIONS);
export const ContainerPathSchema = z
  .string()
  .min(1)
  .max(500)
  .refine((value) => value.startsWith("/"), "Container paths must be absolute")
  .refine((value) => !value.includes("\0"), "Container paths cannot contain NUL bytes");

export const TemporaryContainerDiagnosticSchema = z
  .object({
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(500),
  })
  .strict();

/** Host-reported availability of a container runtime; never a client-supplied claim. */
export const TemporaryContainerRuntimeStatusSchema = z
  .object({
    available: z.boolean(),
    runtime: TemporaryContainerRuntimeSchema.nullable(),
    version: z.string().max(120).nullable(),
  })
  .strict();

export const TemporaryContainerStatusSchema = z
  .object({
    id: TemporaryContainerIdSchema,
    name: z.string().min(1).max(63),
    image: z.string().min(1).max(200),
    state: z.string().max(40),
    status: z.string().max(200),
    /** Published ports as the runtime reports them; omitted when none are exposed. */
    ports: z.string().max(200).optional(),
    /** Summary fields are optional so older hosts and runtimes remain compatible. */
    command: z.string().max(500).optional(),
    size: z.string().max(120).optional(),
    cpuPercent: z.number().finite().min(0).max(100_000).optional(),
    memoryUsage: z.string().max(120).optional(),
    memoryPercent: z.number().finite().min(0).max(100_000).optional(),
    createdAt: z.string().max(40).nullable(),
    expiresAt: z.string().max(40).nullable(),
  })
  .strict();

export const TemporaryContainerListRequestSchema = z
  .object({
    type: z.literal("sandbox.container.list.request"),
    requestId: z.string().min(1),
    scope: TemporaryContainerListScopeSchema.optional(),
  })
  .strict();

export const TemporaryContainerListResponseSchema = z
  .object({
    type: z.literal("sandbox.container.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        runtime: TemporaryContainerRuntimeStatusSchema,
        containers: z.array(TemporaryContainerStatusSchema).max(100),
        diagnostic: TemporaryContainerDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const TemporaryContainerCreateRequestSchema = z
  .object({
    type: z.literal("sandbox.container.create.request"),
    requestId: z.string().min(1),
    image: TemporaryContainerImageSchema,
    name: TemporaryContainerNameSchema.optional(),
    ttlMinutes: TemporaryContainerTtlMinutesSchema,
  })
  .strict();

export const TemporaryContainerCreateResponseSchema = z
  .object({
    type: z.literal("sandbox.container.create.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        container: TemporaryContainerStatusSchema,
      })
      .strict(),
  })
  .strict();

export const TemporaryContainerRemoveRequestSchema = z
  .object({
    type: z.literal("sandbox.container.remove.request"),
    requestId: z.string().min(1),
    containerId: TemporaryContainerIdSchema,
  })
  .strict();

export const TemporaryContainerRemoveResponseSchema = z
  .object({
    type: z.literal("sandbox.container.remove.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        containerId: TemporaryContainerIdSchema,
        removed: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const ContainerActionRequestSchema = z
  .object({
    type: z.literal("sandbox.container.action.request"),
    requestId: z.string().min(1),
    containerId: TemporaryContainerIdSchema,
    action: ContainerActionSchema,
  })
  .strict();

export const ContainerActionResponseSchema = z
  .object({
    type: z.literal("sandbox.container.action.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        containerId: TemporaryContainerIdSchema,
        action: ContainerActionSchema,
        succeeded: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const ContainerToolRequestSchema = z.discriminatedUnion("operation", [
  z
    .object({
      type: z.literal("sandbox.container.tool.request"),
      requestId: z.string().min(1),
      containerId: TemporaryContainerIdSchema,
      operation: z.literal("logs"),
      tail: z.number().int().min(1).max(2000).default(200),
    })
    .strict(),
  z
    .object({
      type: z.literal("sandbox.container.tool.request"),
      requestId: z.string().min(1),
      containerId: TemporaryContainerIdSchema,
      operation: z.literal("inspect"),
    })
    .strict(),
  z
    .object({
      type: z.literal("sandbox.container.tool.request"),
      requestId: z.string().min(1),
      containerId: TemporaryContainerIdSchema,
      operation: z.literal("exec"),
      command: z.string().trim().min(1).max(2000),
    })
    .strict(),
  z
    .object({
      type: z.literal("sandbox.container.tool.request"),
      requestId: z.string().min(1),
      containerId: TemporaryContainerIdSchema,
      operation: z.enum(["list-files", "read-file"]),
      path: ContainerPathSchema,
    })
    .strict(),
]);

export const ContainerToolResponseSchema = z
  .object({
    type: z.literal("sandbox.container.tool.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        containerId: TemporaryContainerIdSchema,
        operation: ContainerToolOperationSchema,
        output: z.string().max(128 * 1024),
        truncated: z.boolean(),
      })
      .strict(),
  })
  .strict();

export type TemporaryContainerRuntime = z.infer<typeof TemporaryContainerRuntimeSchema>;
export type TemporaryContainerListScope = z.infer<typeof TemporaryContainerListScopeSchema>;
export type ContainerAction = z.infer<typeof ContainerActionSchema>;
export type ContainerToolOperation = z.infer<typeof ContainerToolOperationSchema>;
export type TemporaryContainerDiagnostic = z.infer<typeof TemporaryContainerDiagnosticSchema>;
export type TemporaryContainerRuntimeStatus = z.infer<typeof TemporaryContainerRuntimeStatusSchema>;
export type TemporaryContainerStatus = z.infer<typeof TemporaryContainerStatusSchema>;
export type TemporaryContainerListRequest = z.infer<typeof TemporaryContainerListRequestSchema>;
export type TemporaryContainerListResponse = z.infer<typeof TemporaryContainerListResponseSchema>;
export type TemporaryContainerCreateRequest = z.infer<typeof TemporaryContainerCreateRequestSchema>;
export type TemporaryContainerCreateResponse = z.infer<
  typeof TemporaryContainerCreateResponseSchema
>;
export type TemporaryContainerRemoveRequest = z.infer<typeof TemporaryContainerRemoveRequestSchema>;
export type TemporaryContainerRemoveResponse = z.infer<
  typeof TemporaryContainerRemoveResponseSchema
>;
export type ContainerActionRequest = z.infer<typeof ContainerActionRequestSchema>;
export type ContainerActionResponse = z.infer<typeof ContainerActionResponseSchema>;
export type ContainerToolRequest = z.infer<typeof ContainerToolRequestSchema>;
export type ContainerToolResponse = z.infer<typeof ContainerToolResponseSchema>;
export type TemporaryContainerListResult = Omit<
  TemporaryContainerListResponse["payload"],
  "requestId"
>;
export type TemporaryContainerCreateResult = Omit<
  TemporaryContainerCreateResponse["payload"],
  "requestId"
>;
export type TemporaryContainerRemoveResult = Omit<
  TemporaryContainerRemoveResponse["payload"],
  "requestId"
>;
export type ContainerActionResult = Omit<ContainerActionResponse["payload"], "requestId">;
export type ContainerToolResult = Omit<ContainerToolResponse["payload"], "requestId">;
