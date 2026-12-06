import { z } from "zod";

/**
 * Self-hosted publishing against a Dokploy instance owned by the user. These
 * target requests manage the API connection and bounded deployment data; the
 * selected host's optional persistent service lifecycle has a separate contract.
 * Saved addresses and credentials never travel back to the client.
 */
export const DEPLOYMENT_TARGET_KINDS = ["dokploy"] as const;
export const DeploymentTargetKindSchema = z.enum(DEPLOYMENT_TARGET_KINDS);

export const DeploymentTargetIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);

export const DeploymentSavedTargetsRequestSchema = z
  .object({ type: z.literal("deployment.targets.list.request"), requestId: z.string().min(1) })
  .strict();

export const DeploymentSavedTargetsResponseSchema = z
  .object({
    type: z.literal("deployment.targets.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targets: z
          .array(
            z.object({ id: DeploymentTargetIdSchema, kind: DeploymentTargetKindSchema }).strict(),
          )
          .max(20),
      })
      .strict(),
  })
  .strict();

export const DeploymentDiagnosticSchema = z
  .object({
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(500),
  })
  .strict();

/** Host-reported reachability of a saved target; never a client-supplied claim. */
export const DeploymentConnectionStatusSchema = z.enum([
  "connected",
  "unreachable",
  "unauthorized",
  "invalid",
]);

export const DeploymentConnectRequestSchema = z
  .object({
    type: z.literal("deployment.target.connect.request"),
    requestId: z.string().min(1),
    kind: DeploymentTargetKindSchema.optional(),
    targetId: DeploymentTargetIdSchema.optional(),
    address: z.string().min(1).max(2048),
    credential: z.string().min(1).max(8192),
  })
  .strict();

export const DeploymentConnectResponseSchema = z
  .object({
    type: z.literal("deployment.target.connect.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        kind: DeploymentTargetKindSchema,
        status: DeploymentConnectionStatusSchema,
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentDeployStatusSchema = z.enum(["succeeded", "failed", "uncertain"]);

/**
 * Bounded capability report for a connected instance. `verified` means the live
 * instance document lists every operation Amble requires; `version-only` means the
 * document could not be checked; `unsupported` means a required operation is
 * missing and the integration must refuse rather than fail later.
 */
export const DeploymentTargetCapabilitySchema = z.enum(["verified", "version-only", "unsupported"]);

export const DeploymentInspectRequestSchema = z
  .object({
    type: z.literal("deployment.target.inspect.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
  })
  .strict();

export const DeploymentInspectResponseSchema = z
  .object({
    type: z.literal("deployment.target.inspect.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        capability: DeploymentTargetCapabilitySchema.optional(),
        version: z.string().min(1).max(64).optional(),
        missing: z.array(z.string().min(1).max(80)).max(20).optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

/** Read-only, deliberately narrow projection of Dokploy's project tree. */
export const DeploymentProjectInventoryRequestSchema = z
  .object({
    type: z.literal("deployment.projects.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
  })
  .strict();

export const DeploymentProjectInventoryResponseSchema = z
  .object({
    type: z.literal("deployment.projects.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        projects: z
          .array(
            z
              .object({
                id: z.string().min(1).max(200),
                name: z.string().min(1).max(200),
                environments: z
                  .array(
                    z
                      .object({
                        id: z.string().min(1).max(200),
                        name: z.string().min(1).max(200),
                        applications: z
                          .array(
                            z
                              .object({
                                id: z.string().min(1).max(200),
                                name: z.string().min(1).max(200),
                                status: z.string().min(1).max(80).nullable(),
                              })
                              .strict(),
                          )
                          .max(200),
                        services: z
                          .array(
                            z
                              .object({
                                kind: z.enum([
                                  "compose",
                                  "postgres",
                                  "mysql",
                                  "mariadb",
                                  "mongo",
                                  "redis",
                                  "libsql",
                                ]),
                                id: z.string().min(1).max(200),
                                name: z.string().min(1).max(200).nullable(),
                                status: z.string().min(1).max(80).nullable(),
                              })
                              .strict(),
                          )
                          .max(1400)
                          .optional(),
                      })
                      .strict(),
                  )
                  .max(100),
              })
              .strict(),
          )
          .max(100),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

/** Pinned Dokploy project.homeStats projection; no provider object crosses the host. */
export const DeploymentOverviewRequestSchema = z
  .object({
    type: z.literal("deployment.overview.read.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
  })
  .strict();

export const DeploymentOverviewStatsSchema = z
  .object({
    projects: z.number().int().min(0).max(1_000_000_000),
    environments: z.number().int().min(0).max(1_000_000_000),
    applications: z.number().int().min(0).max(1_000_000_000),
    compose: z.number().int().min(0).max(1_000_000_000),
    databases: z.number().int().min(0).max(1_000_000_000),
    services: z.number().int().min(0).max(1_000_000_000),
    status: z
      .object({
        running: z.number().int().min(0).max(1_000_000_000),
        error: z.number().int().min(0).max(1_000_000_000),
        idle: z.number().int().min(0).max(1_000_000_000),
      })
      .strict(),
  })
  .strict();

export const DeploymentOverviewResponseSchema = z
  .object({
    type: z.literal("deployment.overview.read.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        stats: DeploymentOverviewStatsSchema.nullable(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentHistoryRequestSchema = z
  .object({
    type: z.literal("deployment.history.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    serviceKind: z.enum(["application", "compose"]),
    serviceId: z.string().min(1).max(200),
  })
  .strict();

export const DeploymentHistoryResponseSchema = z
  .object({
    type: z.literal("deployment.history.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        deployments: z
          .array(
            z
              .object({
                id: z.string().min(1).max(200),
                status: z.string().min(1).max(80),
                createdAt: z.string().min(1).max(80).nullable(),
              })
              .strict(),
          )
          .max(30),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentLogsRequestSchema = z
  .object({
    type: z.literal("deployment.logs.read.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    deploymentId: z.string().min(1).max(200),
    tail: z.number().int().min(1).max(200),
  })
  .strict();

export const DeploymentLogsResponseSchema = z
  .object({
    type: z.literal("deployment.logs.read.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        lines: z.array(z.string().max(4000)).max(200),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentProjectCreateRequestSchema = z
  .object({
    type: z.literal("deployment.project.create.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    name: z.string().trim().min(1).max(100),
    consent: z.literal(true),
  })
  .strict();

export const DeploymentProjectCreateResponseSchema = z
  .object({
    type: z.literal("deployment.project.create.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["created", "failed", "uncertain"]),
        projectId: z.string().min(1).max(200).optional(),
        environmentId: z.string().min(1).max(200).optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationCreateRequestSchema = z
  .object({
    type: z.literal("deployment.application.create.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    environmentId: z.string().min(1).max(200),
    name: z.string().trim().min(1).max(100),
    sourceType: z.enum(["github", "gitlab", "bitbucket", "gitea", "git", "docker", "drop"]),
    consent: z.literal(true),
  })
  .strict();

export const DeploymentApplicationCreateResponseSchema = z
  .object({
    type: z.literal("deployment.application.create.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["created", "failed", "uncertain"]),
        applicationId: z.string().min(1).max(200).optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationSourceSaveRequestSchema = z
  .object({
    type: z.literal("deployment.application.source.save.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    source: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("git"),
          url: z.string().url().max(2048),
          branch: z.string().min(1).max(200),
        })
        .strict(),
      z.object({ kind: z.literal("docker"), image: z.string().min(1).max(500) }).strict(),
    ]),
    consent: z.literal(true),
  })
  .strict();

export const DeploymentApplicationSourceSaveResponseSchema = z
  .object({
    type: z.literal("deployment.application.source.save.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["saved", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationInspectRequestSchema = z
  .object({
    type: z.literal("deployment.application.inspect.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();

export const DeploymentApplicationInspectResponseSchema = z
  .object({
    type: z.literal("deployment.application.inspect.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        application: z
          .object({
            id: z.string().min(1).max(200),
            name: z.string().min(1).max(200),
            sourceType: z.enum(["github", "gitlab", "bitbucket", "gitea", "git", "docker", "drop"]),
            gitHost: z.string().max(255).nullable(),
            gitBranch: z.string().max(200).nullable(),
            dockerImage: z.string().max(500).nullable(),
            buildType: z.string().max(80).nullable(),
            connectedSource: z
              .object({
                kind: z.enum(["github", "gitlab", "gitea", "bitbucket"]),
                providerId: z.string().min(1).max(200),
                repository: z.string().min(1).max(200),
                owner: z.string().min(1).max(200),
                branch: z.string().min(1).max(200),
              })
              .strict()
              .nullable()
              .optional(),
          })
          .strict()
          .optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationBuildSaveRequestSchema = z
  .object({
    type: z.literal("deployment.application.build.save.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    build: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("nixpacks") }).strict(),
      z
        .object({ kind: z.literal("heroku_buildpacks"), version: z.string().min(1).max(80) })
        .strict(),
      z.object({ kind: z.literal("paketo_buildpacks") }).strict(),
      z.object({ kind: z.literal("railpack"), version: z.string().min(1).max(80) }).strict(),
      z
        .object({
          kind: z.literal("dockerfile"),
          file: z.string().min(1).max(250),
          context: z.string().min(1).max(250),
        })
        .strict(),
      z
        .object({
          kind: z.literal("static"),
          directory: z.string().min(1).max(250),
          spa: z.boolean(),
        })
        .strict(),
    ]),
    consent: z.literal(true),
  })
  .strict();

export const DeploymentApplicationBuildSaveResponseSchema = z
  .object({
    type: z.literal("deployment.application.build.save.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["saved", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationDomainsRequestSchema = z
  .object({
    type: z.literal("deployment.application.domains.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();

export const DeploymentApplicationDomainsResponseSchema = z
  .object({
    type: z.literal("deployment.application.domains.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        domains: z
          .array(
            z
              .object({
                id: z.string().min(1).max(200),
                host: z.string().min(1).max(253),
                path: z.string().max(250).nullable(),
                port: z.number().int().min(1).max(65535).nullable(),
                https: z.boolean(),
                enabled: z.boolean().nullable(),
              })
              .strict(),
          )
          .max(100),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationDomainCreateRequestSchema = z
  .object({
    type: z.literal("deployment.application.domain.create.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    host: z.string().min(1).max(253),
    path: z.string().min(1).max(250),
    port: z.number().int().min(1).max(65535),
    https: z.boolean(),
    consent: z.literal(true),
  })
  .strict();

export const DeploymentApplicationDomainCreateResponseSchema = z
  .object({
    type: z.literal("deployment.application.domain.create.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["created", "failed", "uncertain"]),
        domainId: z.string().min(1).max(200).optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationDomainChangeRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      type: z.literal("deployment.application.domain.change.request"),
      action: z.literal("update"),
      requestId: z.string().min(1),
      targetId: DeploymentTargetIdSchema,
      applicationId: z.string().min(1).max(200),
      domainId: z.string().min(1).max(200),
      host: z.string().min(1).max(253),
      path: z.string().min(1).max(250),
      port: z.number().int().min(1).max(65535),
      tls: z.enum(["keep", "http", "letsencrypt"]),
      consent: z.literal(true),
    })
    .strict(),
  z
    .object({
      type: z.literal("deployment.application.domain.change.request"),
      action: z.literal("delete"),
      requestId: z.string().min(1),
      targetId: DeploymentTargetIdSchema,
      applicationId: z.string().min(1).max(200),
      domainId: z.string().min(1).max(200),
      consent: z.literal(true),
    })
    .strict(),
]);
export const DeploymentApplicationDomainChangeResponseSchema = z
  .object({
    type: z.literal("deployment.application.domain.change.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["updated", "deleted", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

const DeploymentVariableScopeSchema = z.enum(["runtime", "build-arg", "build-secret"]);
const DeploymentVariableKeySchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,99}$/);
const DeploymentVariableValueSchema = z
  .string()
  .max(4096)
  .refine((value) => !value.includes("\r") && !value.includes("\n") && !value.includes("\0"));

export const DeploymentApplicationVariablesRequestSchema = z
  .object({
    type: z.literal("deployment.application.variables.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentApplicationVariablesResponseSchema = z
  .object({
    type: z.literal("deployment.application.variables.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        keys: z
          .array(
            z
              .object({ scope: DeploymentVariableScopeSchema, name: DeploymentVariableKeySchema })
              .strict(),
          )
          .max(300),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentApplicationVariableSetRequestSchema = z
  .object({
    type: z.literal("deployment.application.variable.set.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    scope: DeploymentVariableScopeSchema,
    name: DeploymentVariableKeySchema,
    value: DeploymentVariableValueSchema,
    consent: z.literal(true),
  })
  .strict();
export const DeploymentApplicationVariableSetResponseSchema = z
  .object({
    type: z.literal("deployment.application.variable.set.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["saved", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentApplicationVariableVerifyRequestSchema = z
  .object({
    type: z.literal("deployment.application.variable.verify.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    scope: DeploymentVariableScopeSchema,
    name: DeploymentVariableKeySchema,
    value: DeploymentVariableValueSchema,
  })
  .strict();
export const DeploymentApplicationVariableVerifyResponseSchema = z
  .object({
    type: z.literal("deployment.application.variable.verify.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        matches: z.boolean().optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

/** Application controls are scoped to one saved target and selected application. */
export const DeploymentApplicationActionRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      type: z.literal("deployment.application.action.request"),
      requestId: z.string().min(1),
      targetId: DeploymentTargetIdSchema,
      applicationId: z.string().min(1).max(200),
      action: z.enum(["start", "stop", "redeploy"]),
      consent: z.literal(true),
    })
    .strict(),
  z
    .object({
      type: z.literal("deployment.application.action.request"),
      requestId: z.string().min(1),
      targetId: DeploymentTargetIdSchema,
      applicationId: z.string().min(1).max(200),
      action: z.literal("cancel"),
      deploymentId: z.string().min(1).max(200),
      consent: z.literal(true),
    })
    .strict(),
]);
export const DeploymentApplicationActionResponseSchema = z
  .object({
    type: z.literal("deployment.application.action.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["started", "stopped", "queued", "cancelled", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentApplicationDeleteRequestSchema = z
  .object({
    type: z.literal("deployment.application.delete.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    confirmName: z.string().min(1).max(200),
    consent: z.literal(true),
  })
  .strict();
export const DeploymentApplicationDeleteResponseSchema = z
  .object({
    type: z.literal("deployment.application.delete.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["deleted", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentApplicationRuntimeLogsRequestSchema = z
  .object({
    type: z.literal("deployment.application.runtime-logs.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    tail: z.number().int().min(1).max(200),
  })
  .strict();
export const DeploymentApplicationRuntimeLogsResponseSchema = z
  .object({
    type: z.literal("deployment.application.runtime-logs.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        lines: z.array(z.string().max(4000)).max(200),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

/** Rollback snapshots are projected without Dokploy's fullContext or image. */
export const DeploymentRollbackListRequestSchema = z
  .object({
    type: z.literal("deployment.rollback.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentRollbackListResponseSchema = z
  .object({
    type: z.literal("deployment.rollback.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        rollbacks: z
          .array(
            z
              .object({
                id: z.string().min(1).max(200),
                deploymentId: z.string().min(1).max(200),
                version: z.number().int().min(1),
                createdAt: z.string().min(1).max(80).nullable(),
              })
              .strict(),
          )
          .max(30),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentRollbackApplyRequestSchema = z
  .object({
    type: z.literal("deployment.rollback.apply.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    rollbackId: z.string().min(1).max(200),
    consent: z.literal(true),
  })
  .strict();
export const DeploymentRollbackApplyResponseSchema = z
  .object({
    type: z.literal("deployment.rollback.apply.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["requested", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationMonitoringRequestSchema = z
  .object({
    type: z.literal("deployment.application.monitoring.read.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();
const DeploymentMonitoringSampleSchema = z
  .object({ time: z.string().min(1).max(80), value: z.string().min(1).max(100) })
  .strict();
export const DeploymentApplicationMonitoringResponseSchema = z
  .object({
    type: z.literal("deployment.application.monitoring.read.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        state: z.enum(["running", "not-running"]).nullable(),
        series: z
          .object({
            cpu: z.array(DeploymentMonitoringSampleSchema).max(60),
            memory: z.array(DeploymentMonitoringSampleSchema).max(60),
            network: z.array(DeploymentMonitoringSampleSchema).max(60),
            block: z.array(DeploymentMonitoringSampleSchema).max(60),
            disk: z.array(DeploymentMonitoringSampleSchema).max(60),
          })
          .strict(),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentConnectedProviderKindSchema = z.enum([
  "github",
  "gitlab",
  "gitea",
  "bitbucket",
]);
const DeploymentConnectedProviderSchema = z
  .object({
    kind: DeploymentConnectedProviderKindSchema,
    id: z.string().min(1).max(200),
    name: z.string().min(1).max(200),
  })
  .strict();
const DeploymentConnectedRepositorySchema = z
  .object({
    key: z.string().min(1).max(500),
    name: z.string().min(1).max(200),
    owner: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentConnectedProvidersRequestSchema = z
  .object({
    type: z.literal("deployment.connected.providers.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
  })
  .strict();
export const DeploymentConnectedProvidersResponseSchema = z
  .object({
    type: z.literal("deployment.connected.providers.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        providers: z.array(DeploymentConnectedProviderSchema).max(160),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentConnectedRepositoriesRequestSchema = z
  .object({
    type: z.literal("deployment.connected.repositories.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    kind: DeploymentConnectedProviderKindSchema,
    providerId: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentConnectedRepositoriesResponseSchema = z
  .object({
    type: z.literal("deployment.connected.repositories.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        repositories: z.array(DeploymentConnectedRepositorySchema).max(100),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentConnectedBranchesRequestSchema = z
  .object({
    type: z.literal("deployment.connected.branches.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    kind: DeploymentConnectedProviderKindSchema,
    providerId: z.string().min(1).max(200),
    repositoryKey: z.string().min(1).max(500),
  })
  .strict();
export const DeploymentConnectedBranchesResponseSchema = z
  .object({
    type: z.literal("deployment.connected.branches.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        branches: z.array(z.string().min(1).max(200)).max(100),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentConnectedSourceSaveRequestSchema = z
  .object({
    type: z.literal("deployment.connected.source.save.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    kind: DeploymentConnectedProviderKindSchema,
    providerId: z.string().min(1).max(200),
    repositoryKey: z.string().min(1).max(500),
    branch: z
      .string()
      .min(1)
      .max(200)
      .regex(/^[a-zA-Z0-9._\-/#]+$/),
    consent: z.literal(true),
  })
  .strict();
export const DeploymentConnectedSourceSaveResponseSchema = z
  .object({
    type: z.literal("deployment.connected.source.save.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        outcome: z.enum(["saved", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

/** Selected-app projections only: the instance queue and raw mounts stay on the host. */
export const DeploymentApplicationQueueRequestSchema = z
  .object({
    type: z.literal("deployment.application.queue.read.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentApplicationQueueResponseSchema = z
  .object({
    type: z.literal("deployment.application.queue.read.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        entries: z
          .array(
            z
              .object({
                id: z.string().min(1).max(200),
                state: z.enum([
                  "waiting",
                  "active",
                  "completed",
                  "failed",
                  "delayed",
                  "paused",
                  "unknown",
                ]),
                queuedAt: z.string().min(1).max(80).nullable(),
                startedAt: z.string().min(1).max(80).nullable(),
                finishedAt: z.string().min(1).max(80).nullable(),
              })
              .strict(),
          )
          .max(100),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentApplicationMountsRequestSchema = z
  .object({
    type: z.literal("deployment.application.mounts.list.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentApplicationMountsResponseSchema = z
  .object({
    type: z.literal("deployment.application.mounts.list.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        mounts: z
          .array(
            z
              .object({
                id: z.string().min(1).max(200),
                type: z.enum(["bind", "volume", "file"]),
                mountPath: z.string().min(1).max(500),
                volumeName: z.string().min(1).max(200).nullable(),
              })
              .strict(),
          )
          .max(100),
        truncated: z.boolean(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentApplicationAdvancedRequestSchema = z
  .object({
    type: z.literal("deployment.application.advanced.read.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
  })
  .strict();
export const DeploymentApplicationAdvancedSettingsSchema = z
  .object({
    description: z.string().max(500).nullable(),
    command: z.string().max(500).nullable(),
    replicas: z.number().int().min(0).max(100).nullable(),
    memoryLimit: z.string().max(40).nullable(),
    cpuLimit: z.string().max(40).nullable(),
    autoDeploy: z.boolean().nullable(),
    rollbackActive: z.boolean().nullable(),
  })
  .strict();
export const DeploymentApplicationAdvancedResponseSchema = z
  .object({
    type: z.literal("deployment.application.advanced.read.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentConnectionStatusSchema,
        settings: DeploymentApplicationAdvancedSettingsSchema.nullable(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();
export const DeploymentApplicationAdvancedSaveRequestSchema = z
  .object({
    type: z.literal("deployment.application.advanced.save.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    applicationId: z.string().min(1).max(200),
    field: z.enum([
      "description",
      "command",
      "replicas",
      "memoryLimit",
      "cpuLimit",
      "autoDeploy",
      "rollbackActive",
    ]),
    // The adapter checks field-specific value syntax before any Dokploy write.
    value: z.union([z.string().max(500), z.number().int().min(1).max(100), z.boolean(), z.null()]),
    consent: z.literal(true),
  })
  .strict();
export const DeploymentApplicationAdvancedSaveResponseSchema = z
  .object({
    type: z.literal("deployment.application.advanced.save.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        field: z.enum([
          "description",
          "command",
          "replicas",
          "memoryLimit",
          "cpuLimit",
          "autoDeploy",
          "rollbackActive",
        ]),
        outcome: z.enum(["saved", "failed", "uncertain"]),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentRemoveRequestSchema = z
  .object({
    type: z.literal("deployment.target.remove.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
  })
  .strict();

export const DeploymentRemoveResponseSchema = z
  .object({
    type: z.literal("deployment.target.remove.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: z.enum(["removed", "missing"]),
      })
      .strict(),
  })
  .strict();

/**
 * First-admin bootstrap. `uncertain` means Amble could not confirm whether the
 * instance created the key, so the target is not saved and the user must check
 * the instance before retrying. The password never travels back in a response.
 */
export const DeploymentBootstrapStatusSchema = z.enum([
  "connected",
  "unreachable",
  "unauthorized",
  "invalid",
  "uncertain",
]);

export const DeploymentSignUpRequestSchema = z
  .object({
    type: z.literal("deployment.target.signup.request"),
    requestId: z.string().min(1),
    kind: DeploymentTargetKindSchema.optional(),
    targetId: DeploymentTargetIdSchema.optional(),
    address: z.string().min(1).max(2048),
    email: z.string().min(3).max(320),
    password: z.string().min(8).max(256),
    name: z.string().min(1).max(200),
  })
  .strict();

export const DeploymentSignInRequestSchema = z
  .object({
    type: z.literal("deployment.target.signin.request"),
    requestId: z.string().min(1),
    kind: DeploymentTargetKindSchema.optional(),
    targetId: DeploymentTargetIdSchema.optional(),
    address: z.string().min(1).max(2048),
    email: z.string().min(3).max(320),
    password: z.string().min(8).max(256),
  })
  .strict();

export const DeploymentBootstrapResponseSchema = z
  .object({
    type: z.literal("deployment.target.bootstrap.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        kind: DeploymentTargetKindSchema,
        status: DeploymentBootstrapStatusSchema,
        capability: DeploymentTargetCapabilitySchema.optional(),
        version: z.string().min(1).max(64).optional(),
        missing: z.array(z.string().min(1).max(80)).max(20).optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const DeploymentDeployRequestSchema = z
  .object({
    type: z.literal("deployment.project.deploy.request"),
    requestId: z.string().min(1),
    targetId: DeploymentTargetIdSchema,
    projectId: z.string().min(1).max(200),
    ref: z.string().min(1).max(200).optional(),
  })
  .strict();

export const DeploymentDeployResponseSchema = z
  .object({
    type: z.literal("deployment.project.deploy.response"),
    payload: z
      .object({
        requestId: z.string().min(1),
        targetId: DeploymentTargetIdSchema,
        status: DeploymentDeployStatusSchema,
        deployId: z.string().min(1).max(200).optional(),
        url: z.string().min(1).max(2048).optional(),
        logs: z.array(z.string().max(4000)).max(200).optional(),
        diagnostic: DeploymentDiagnosticSchema.optional(),
      })
      .strict(),
  })
  .strict();

export type DeploymentTargetKind = z.infer<typeof DeploymentTargetKindSchema>;
export type DeploymentSavedTargetsRequest = z.infer<typeof DeploymentSavedTargetsRequestSchema>;
export type DeploymentSavedTargetsResponse = z.infer<typeof DeploymentSavedTargetsResponseSchema>;
export type DeploymentDiagnostic = z.infer<typeof DeploymentDiagnosticSchema>;
export type DeploymentConnectionStatus = z.infer<typeof DeploymentConnectionStatusSchema>;
export type DeploymentDeployStatus = z.infer<typeof DeploymentDeployStatusSchema>;
export type DeploymentTargetCapability = z.infer<typeof DeploymentTargetCapabilitySchema>;
export type DeploymentConnectRequest = z.infer<typeof DeploymentConnectRequestSchema>;
export type DeploymentConnectResponse = z.infer<typeof DeploymentConnectResponseSchema>;
export type DeploymentDeployRequest = z.infer<typeof DeploymentDeployRequestSchema>;
export type DeploymentDeployResponse = z.infer<typeof DeploymentDeployResponseSchema>;
export type DeploymentInspectRequest = z.infer<typeof DeploymentInspectRequestSchema>;
export type DeploymentInspectResponse = z.infer<typeof DeploymentInspectResponseSchema>;
export type DeploymentProjectInventoryRequest = z.infer<
  typeof DeploymentProjectInventoryRequestSchema
>;
export type DeploymentProjectInventoryResponse = z.infer<
  typeof DeploymentProjectInventoryResponseSchema
>;
export type DeploymentProjectInventoryResult = Omit<
  DeploymentProjectInventoryResponse["payload"],
  "requestId"
>;
export type DeploymentOverviewRequest = z.infer<typeof DeploymentOverviewRequestSchema>;
export type DeploymentOverviewResponse = z.infer<typeof DeploymentOverviewResponseSchema>;
export type DeploymentOverviewResult = Omit<DeploymentOverviewResponse["payload"], "requestId">;
export type DeploymentHistoryRequest = z.infer<typeof DeploymentHistoryRequestSchema>;
export type DeploymentHistoryResponse = z.infer<typeof DeploymentHistoryResponseSchema>;
export type DeploymentHistoryResult = Omit<DeploymentHistoryResponse["payload"], "requestId">;
export type DeploymentLogsRequest = z.infer<typeof DeploymentLogsRequestSchema>;
export type DeploymentLogsResponse = z.infer<typeof DeploymentLogsResponseSchema>;
export type DeploymentLogsResult = Omit<DeploymentLogsResponse["payload"], "requestId">;
export type DeploymentProjectCreateRequest = z.infer<typeof DeploymentProjectCreateRequestSchema>;
export type DeploymentProjectCreateResponse = z.infer<typeof DeploymentProjectCreateResponseSchema>;
export type DeploymentProjectCreateResult = Omit<
  DeploymentProjectCreateResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationCreateRequest = z.infer<
  typeof DeploymentApplicationCreateRequestSchema
>;
export type DeploymentApplicationCreateResponse = z.infer<
  typeof DeploymentApplicationCreateResponseSchema
>;
export type DeploymentApplicationCreateResult = Omit<
  DeploymentApplicationCreateResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationSourceSaveRequest = z.infer<
  typeof DeploymentApplicationSourceSaveRequestSchema
>;
export type DeploymentApplicationSourceSaveResponse = z.infer<
  typeof DeploymentApplicationSourceSaveResponseSchema
>;
export type DeploymentApplicationSourceSaveResult = Omit<
  DeploymentApplicationSourceSaveResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationInspectRequest = z.infer<
  typeof DeploymentApplicationInspectRequestSchema
>;
export type DeploymentApplicationInspectResponse = z.infer<
  typeof DeploymentApplicationInspectResponseSchema
>;
export type DeploymentApplicationInspectResult = Omit<
  DeploymentApplicationInspectResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationBuildSaveRequest = z.infer<
  typeof DeploymentApplicationBuildSaveRequestSchema
>;
export type DeploymentApplicationBuildSaveResponse = z.infer<
  typeof DeploymentApplicationBuildSaveResponseSchema
>;
export type DeploymentApplicationBuildSaveResult = Omit<
  DeploymentApplicationBuildSaveResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationDomainsRequest = z.infer<
  typeof DeploymentApplicationDomainsRequestSchema
>;
export type DeploymentApplicationDomainsResponse = z.infer<
  typeof DeploymentApplicationDomainsResponseSchema
>;
export type DeploymentApplicationDomainsResult = Omit<
  DeploymentApplicationDomainsResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationDomainCreateRequest = z.infer<
  typeof DeploymentApplicationDomainCreateRequestSchema
>;
export type DeploymentApplicationDomainCreateResponse = z.infer<
  typeof DeploymentApplicationDomainCreateResponseSchema
>;
export type DeploymentApplicationDomainCreateResult = Omit<
  DeploymentApplicationDomainCreateResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationDomainChangeRequest = z.infer<
  typeof DeploymentApplicationDomainChangeRequestSchema
>;
export type DeploymentApplicationDomainChangeResponse = z.infer<
  typeof DeploymentApplicationDomainChangeResponseSchema
>;
export type DeploymentApplicationDomainChangeResult = Omit<
  DeploymentApplicationDomainChangeResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationVariablesResponse = z.infer<
  typeof DeploymentApplicationVariablesResponseSchema
>;
export type DeploymentApplicationVariablesResult = Omit<
  DeploymentApplicationVariablesResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationVariableSetResponse = z.infer<
  typeof DeploymentApplicationVariableSetResponseSchema
>;
export type DeploymentApplicationVariableSetResult = Omit<
  DeploymentApplicationVariableSetResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationVariableVerifyResponse = z.infer<
  typeof DeploymentApplicationVariableVerifyResponseSchema
>;
export type DeploymentApplicationVariableVerifyResult = Omit<
  DeploymentApplicationVariableVerifyResponse["payload"],
  "requestId"
>;
export type DeploymentApplicationActionResponse = z.infer<
  typeof DeploymentApplicationActionResponseSchema
>;
export type DeploymentApplicationDeleteResponse = z.infer<
  typeof DeploymentApplicationDeleteResponseSchema
>;
export type DeploymentApplicationRuntimeLogsResponse = z.infer<
  typeof DeploymentApplicationRuntimeLogsResponseSchema
>;
export type DeploymentRollbackListResult = Omit<
  z.infer<typeof DeploymentRollbackListResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentRollbackApplyResult = Omit<
  z.infer<typeof DeploymentRollbackApplyResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentApplicationMonitoringResult = Omit<
  z.infer<typeof DeploymentApplicationMonitoringResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentApplicationAdvancedResult = Omit<
  z.infer<typeof DeploymentApplicationAdvancedResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentApplicationAdvancedSaveResult = Omit<
  z.infer<typeof DeploymentApplicationAdvancedSaveResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentConnectedProvidersResult = Omit<
  z.infer<typeof DeploymentConnectedProvidersResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentConnectedRepositoriesResult = Omit<
  z.infer<typeof DeploymentConnectedRepositoriesResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentConnectedBranchesResult = Omit<
  z.infer<typeof DeploymentConnectedBranchesResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentConnectedSourceSaveResult = Omit<
  z.infer<typeof DeploymentConnectedSourceSaveResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentApplicationQueueResult = Omit<
  z.infer<typeof DeploymentApplicationQueueResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentApplicationMountsResult = Omit<
  z.infer<typeof DeploymentApplicationMountsResponseSchema>["payload"],
  "requestId"
>;
export type DeploymentRemoveRequest = z.infer<typeof DeploymentRemoveRequestSchema>;
export type DeploymentRemoveResponse = z.infer<typeof DeploymentRemoveResponseSchema>;
export type DeploymentBootstrapStatus = z.infer<typeof DeploymentBootstrapStatusSchema>;
export type DeploymentSignUpRequest = z.infer<typeof DeploymentSignUpRequestSchema>;
export type DeploymentSignInRequest = z.infer<typeof DeploymentSignInRequestSchema>;
export type DeploymentBootstrapResponse = z.infer<typeof DeploymentBootstrapResponseSchema>;
export type DeploymentConnectResult = Omit<DeploymentConnectResponse["payload"], "requestId">;
export type DeploymentDeployResult = Omit<DeploymentDeployResponse["payload"], "requestId">;
export type DeploymentInspectResult = Omit<DeploymentInspectResponse["payload"], "requestId">;
export type DeploymentRemoveResult = Omit<DeploymentRemoveResponse["payload"], "requestId">;
export type DeploymentBootstrapResult = Omit<DeploymentBootstrapResponse["payload"], "requestId">;
