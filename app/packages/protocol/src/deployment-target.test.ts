import { describe, expect, test } from "vitest";
import {
  DeploymentConnectRequestSchema,
  DeploymentConnectResponseSchema,
  DeploymentDeployRequestSchema,
  DeploymentDeployResponseSchema,
  DeploymentDiagnosticSchema,
  DeploymentInspectRequestSchema,
  DeploymentInspectResponseSchema,
  DeploymentProjectInventoryRequestSchema,
  DeploymentProjectInventoryResponseSchema,
  DeploymentOverviewResponseSchema,
  DeploymentHistoryResponseSchema,
  DeploymentLogsRequestSchema,
  DeploymentLogsResponseSchema,
  DeploymentProjectCreateRequestSchema,
  DeploymentApplicationCreateRequestSchema,
  DeploymentApplicationSourceSaveRequestSchema,
  DeploymentApplicationInspectResponseSchema,
  DeploymentApplicationBuildSaveRequestSchema,
  DeploymentApplicationDomainsResponseSchema,
  DeploymentApplicationDomainCreateRequestSchema,
  DeploymentApplicationDomainChangeRequestSchema,
  DeploymentApplicationVariablesResponseSchema,
  DeploymentApplicationVariableSetRequestSchema,
  DeploymentApplicationVariableSetResponseSchema,
  DeploymentApplicationVariableVerifyResponseSchema,
  DeploymentApplicationActionRequestSchema,
  DeploymentApplicationActionResponseSchema,
  DeploymentApplicationDeleteRequestSchema,
  DeploymentApplicationRuntimeLogsRequestSchema,
  DeploymentApplicationRuntimeLogsResponseSchema,
  DeploymentRollbackListResponseSchema,
  DeploymentRollbackApplyRequestSchema,
  DeploymentApplicationMonitoringResponseSchema,
  DeploymentApplicationQueueResponseSchema,
  DeploymentApplicationMountsResponseSchema,
  DeploymentSavedTargetsRequestSchema,
  DeploymentSavedTargetsResponseSchema,
  DeploymentRemoveRequestSchema,
  DeploymentRemoveResponseSchema,
  DeploymentSignInRequestSchema,
  DeploymentSignUpRequestSchema,
  DeploymentBootstrapResponseSchema,
} from "./deployment-target.js";

const connectRequest = {
  type: "deployment.target.connect.request",
  requestId: "r1",
  address: "https://deploy.example.com",
  credential: "token",
};

test("queue and mount responses refuse opaque provider fields", () => {
  const base = { requestId: "r1", targetId: "t1", status: "connected", truncated: false };
  const queue = {
    type: "deployment.application.queue.read.response",
    payload: {
      ...base,
      entries: [
        { id: "job-1", state: "active", queuedAt: null, startedAt: null, finishedAt: null },
      ],
    },
  };
  expect(DeploymentApplicationQueueResponseSchema.safeParse(queue).success).toBe(true);
  expect(
    DeploymentApplicationQueueResponseSchema.safeParse({
      ...queue,
      payload: {
        ...queue.payload,
        entries: [{ ...queue.payload.entries[0], data: { token: "private" } }],
      },
    }).success,
  ).toBe(false);
  const mounts = {
    type: "deployment.application.mounts.list.response",
    payload: {
      ...base,
      mounts: [{ id: "mount-1", type: "volume", mountPath: "/data", volumeName: "app-data" }],
    },
  };
  expect(DeploymentApplicationMountsResponseSchema.safeParse(mounts).success).toBe(true);
  expect(
    DeploymentApplicationMountsResponseSchema.safeParse({
      ...mounts,
      payload: {
        ...mounts.payload,
        mounts: [{ ...mounts.payload.mounts[0], hostPath: "/private" }],
      },
    }).success,
  ).toBe(false);
});

test("application actions are scoped, reviewed and credential-free on the response path", () => {
  const base = {
    type: "deployment.application.action.request",
    requestId: "r1",
    targetId: "t1",
    applicationId: "a1",
  };
  expect(
    DeploymentApplicationActionRequestSchema.safeParse({
      ...base,
      action: "cancel",
      deploymentId: "d1",
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationActionRequestSchema.safeParse({ ...base, action: "cancel", consent: true })
      .success,
  ).toBe(false);
  expect(
    DeploymentApplicationActionRequestSchema.safeParse({
      ...base,
      action: "cancel",
      deploymentId: "d1",
      consent: true,
    }).success,
  ).toBe(true);
  expect(
    DeploymentApplicationActionRequestSchema.safeParse({
      ...base,
      action: "start",
      consent: true,
      deploymentId: "d1",
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationActionResponseSchema.safeParse({
      type: "deployment.application.action.response",
      payload: { requestId: "r1", targetId: "t1", outcome: "queued", credential: "secret" },
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationDeleteRequestSchema.safeParse({
      type: "deployment.application.delete.request",
      requestId: "r1",
      targetId: "t1",
      applicationId: "a1",
      confirmName: "Web",
      consent: true,
    }).success,
  ).toBe(true);
  expect(
    DeploymentApplicationRuntimeLogsRequestSchema.safeParse({
      type: "deployment.application.runtime-logs.request",
      requestId: "r1",
      targetId: "t1",
      applicationId: "a1",
      tail: 201,
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationRuntimeLogsResponseSchema.safeParse({
      type: "deployment.application.runtime-logs.response",
      payload: {
        requestId: "r1",
        targetId: "t1",
        status: "connected",
        lines: ["ok"],
        credential: "secret",
      },
    }).success,
  ).toBe(false);
});

test("rollback requests require review and responses reject provider snapshot context", () => {
  const request = {
    type: "deployment.rollback.apply.request",
    requestId: "r1",
    targetId: "t1",
    applicationId: "a1",
    rollbackId: "rb-1",
  };
  expect(DeploymentRollbackApplyRequestSchema.safeParse(request).success).toBe(false);
  expect(
    DeploymentRollbackApplyRequestSchema.safeParse({ ...request, consent: true }).success,
  ).toBe(true);
  const response = {
    type: "deployment.rollback.list.response",
    payload: {
      requestId: "r1",
      targetId: "t1",
      status: "connected",
      truncated: false,
      rollbacks: [{ id: "rb-1", deploymentId: "d1", version: 2, createdAt: null }],
    },
  };
  expect(DeploymentRollbackListResponseSchema.safeParse(response).success).toBe(true);
  expect(
    DeploymentRollbackListResponseSchema.safeParse({
      ...response,
      payload: {
        ...response.payload,
        rollbacks: [{ ...response.payload.rollbacks[0], fullContext: { secret: "hidden" } }],
      },
    }).success,
  ).toBe(false);
});

test("monitoring response carries bounded sample values only", () => {
  const payload = {
    requestId: "r1",
    targetId: "t1",
    status: "connected",
    state: "running",
    truncated: false,
    series: {
      cpu: [{ time: "2026-09-23T12:00:00Z", value: "12.5%" }],
      memory: [],
      network: [],
      block: [],
      disk: [],
    },
  };
  expect(
    DeploymentApplicationMonitoringResponseSchema.safeParse({
      type: "deployment.application.monitoring.read.response",
      payload,
    }).success,
  ).toBe(true);
  expect(
    DeploymentApplicationMonitoringResponseSchema.safeParse({
      type: "deployment.application.monitoring.read.response",
      payload: {
        ...payload,
        series: { ...payload.series, cpu: [{ ...payload.series.cpu[0], secret: "hidden" }] },
      },
    }).success,
  ).toBe(false);
});

test("variable writes require review consent and responses cannot carry values", () => {
  const request = {
    type: "deployment.application.variable.set.request",
    requestId: "r1",
    targetId: "t1",
    applicationId: "a1",
    scope: "build-secret",
    name: "TOKEN",
    value: "hidden",
  };
  expect(DeploymentApplicationVariableSetRequestSchema.safeParse(request).success).toBe(false);
  expect(
    DeploymentApplicationVariableSetRequestSchema.parse({ ...request, consent: true }),
  ).toMatchObject(request);
  expect(
    DeploymentApplicationVariableSetRequestSchema.safeParse({
      ...request,
      consent: true,
      value: "line\nbreak",
    }).success,
  ).toBe(false);
  const response = {
    type: "deployment.application.variable.set.response",
    payload: { requestId: "r1", targetId: "t1", outcome: "saved" },
  };
  expect(
    DeploymentApplicationVariableSetResponseSchema.safeParse({
      ...response,
      payload: { ...response.payload, value: "hidden" },
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationVariablesResponseSchema.safeParse({
      type: "deployment.application.variables.list.response",
      payload: {
        requestId: "r1",
        targetId: "t1",
        status: "connected",
        keys: [{ scope: "runtime", name: "TOKEN", value: "hidden" }],
        truncated: false,
      },
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationVariableVerifyResponseSchema.safeParse({
      type: "deployment.application.variable.verify.response",
      payload: {
        requestId: "r1",
        targetId: "t1",
        status: "connected",
        matches: true,
        value: "hidden",
      },
    }).success,
  ).toBe(false);
});

test("domain updates and deletion require explicit consent and bounded scoped IDs", () => {
  const base = {
    type: "deployment.application.domain.change.request",
    requestId: "r1",
    targetId: "t1",
    applicationId: "a1",
    domainId: "d1",
  };
  expect(
    DeploymentApplicationDomainChangeRequestSchema.safeParse({ ...base, action: "delete" }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationDomainChangeRequestSchema.safeParse({
      ...base,
      action: "delete",
      consent: true,
    }).success,
  ).toBe(true);
  expect(
    DeploymentApplicationDomainChangeRequestSchema.safeParse({
      ...base,
      action: "update",
      consent: true,
      host: "app.example.com",
      path: "/",
      port: 3000,
      tls: "keep",
    }).success,
  ).toBe(true);
  expect(
    DeploymentApplicationDomainChangeRequestSchema.safeParse({
      ...base,
      action: "update",
      consent: true,
      host: "app.example.com",
      path: "/",
      port: 0,
      tls: "keep",
    }).success,
  ).toBe(false);
});

const deployRequest = {
  type: "deployment.project.deploy.request",
  requestId: "r2",
  targetId: "dokploy-1",
  projectId: "app-123",
  ref: "main",
};

test("deployment log tail contract bounds requests and responses", () => {
  const request = {
    type: "deployment.logs.read.request",
    requestId: "logs-1",
    targetId: "t1",
    deploymentId: "dep-1",
    tail: 200,
  };
  expect(DeploymentLogsRequestSchema.safeParse(request).success).toBe(true);
  expect(DeploymentLogsRequestSchema.safeParse({ ...request, tail: 201 }).success).toBe(false);
  expect(
    DeploymentLogsResponseSchema.safeParse({
      type: "deployment.logs.read.response",
      payload: { requestId: "logs-1", targetId: "t1", status: "connected", lines: ["ready"] },
    }).success,
  ).toBe(true);
  expect(
    DeploymentLogsResponseSchema.safeParse({
      type: "deployment.logs.read.response",
      payload: {
        requestId: "logs-1",
        targetId: "t1",
        status: "connected",
        lines: ["x".repeat(4001)],
      },
    }).success,
  ).toBe(false);
});

test("creation contracts require explicit consent and reject raw provider fields", () => {
  const project = {
    type: "deployment.project.create.request",
    requestId: "p",
    targetId: "t1",
    name: "Site",
    consent: true,
  };
  expect(DeploymentProjectCreateRequestSchema.safeParse(project).success).toBe(true);
  expect(
    DeploymentProjectCreateRequestSchema.safeParse({ ...project, consent: false }).success,
  ).toBe(false);
  const application = {
    type: "deployment.application.create.request",
    requestId: "a",
    targetId: "t1",
    environmentId: "env-1",
    name: "Web",
    sourceType: "git",
    consent: true,
  };
  expect(DeploymentApplicationCreateRequestSchema.safeParse(application).success).toBe(true);
  expect(
    DeploymentApplicationCreateRequestSchema.safeParse({ ...application, sourceType: "shell" })
      .success,
  ).toBe(false);
  expect(
    DeploymentApplicationCreateRequestSchema.safeParse({ ...application, credential: "secret" })
      .success,
  ).toBe(false);
});

test("source configuration only accepts reviewed Git and Docker fields with consent", () => {
  const request = {
    type: "deployment.application.source.save.request",
    requestId: "s",
    targetId: "t1",
    applicationId: "app-1",
    source: { kind: "git", url: "https://example.com/repo.git", branch: "main" },
    consent: true,
  };
  expect(DeploymentApplicationSourceSaveRequestSchema.safeParse(request).success).toBe(true);
  expect(
    DeploymentApplicationSourceSaveRequestSchema.safeParse({ ...request, consent: false }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationSourceSaveRequestSchema.safeParse({
      ...request,
      source: { ...request.source, token: "secret" },
    }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationSourceSaveRequestSchema.safeParse({
      ...request,
      source: { kind: "shell", command: "echo" },
    }).success,
  ).toBe(false);
});

test("application inspection rejects raw environment and provider objects", () => {
  const response = {
    type: "deployment.application.inspect.response",
    payload: {
      requestId: "i",
      targetId: "t1",
      status: "connected",
      application: {
        id: "a1",
        name: "Web",
        sourceType: "git",
        gitHost: "example.com",
        gitBranch: "main",
        dockerImage: null,
        buildType: "nixpacks",
      },
    },
  };
  expect(DeploymentApplicationInspectResponseSchema.safeParse(response).success).toBe(true);
  expect(
    DeploymentApplicationInspectResponseSchema.safeParse({
      ...response,
      payload: {
        ...response.payload,
        application: { ...response.payload.application, env: "SECRET=value" },
      },
    }).success,
  ).toBe(false);
});

test("build configuration accepts only reviewed build variants with consent", () => {
  const request = {
    type: "deployment.application.build.save.request",
    requestId: "b",
    targetId: "t1",
    applicationId: "a1",
    build: { kind: "static", directory: "dist", spa: true },
    consent: true,
  };
  expect(DeploymentApplicationBuildSaveRequestSchema.safeParse(request).success).toBe(true);
  expect(
    DeploymentApplicationBuildSaveRequestSchema.safeParse({ ...request, consent: false }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationBuildSaveRequestSchema.safeParse({
      ...request,
      build: { ...request.build, command: "sh" },
    }).success,
  ).toBe(false);
});

test("domain contracts bound inventory and require reviewed creation consent", () => {
  const request = {
    type: "deployment.application.domain.create.request",
    requestId: "d",
    targetId: "t1",
    applicationId: "a1",
    host: "app.example.com",
    path: "/",
    port: 3000,
    https: true,
    consent: true,
  };
  expect(DeploymentApplicationDomainCreateRequestSchema.safeParse(request).success).toBe(true);
  expect(
    DeploymentApplicationDomainCreateRequestSchema.safeParse({ ...request, consent: false })
      .success,
  ).toBe(false);
  expect(
    DeploymentApplicationDomainCreateRequestSchema.safeParse({ ...request, port: 70000 }).success,
  ).toBe(false);
  expect(
    DeploymentApplicationDomainsResponseSchema.safeParse({
      type: "deployment.application.domains.list.response",
      payload: {
        requestId: "d",
        targetId: "t1",
        status: "connected",
        domains: [
          { id: "one", host: "app.example.com", path: "/", port: 3000, https: true, enabled: true },
        ],
        truncated: false,
      },
    }).success,
  ).toBe(true);
});

test("saved-target and project inventory contracts omit addresses and reject raw provider fields", () => {
  expect(
    DeploymentSavedTargetsRequestSchema.parse({
      type: "deployment.targets.list.request",
      requestId: "list-1",
    }).requestId,
  ).toBe("list-1");
  expect(
    DeploymentSavedTargetsResponseSchema.safeParse({
      type: "deployment.targets.list.response",
      payload: {
        requestId: "list-1",
        targets: [{ id: "t1", kind: "dokploy", address: "https://secret.example" }],
      },
    }).success,
  ).toBe(false);
  expect(
    DeploymentProjectInventoryRequestSchema.parse({
      type: "deployment.projects.list.request",
      requestId: "project-1",
      targetId: "t1",
    }).targetId,
  ).toBe("t1");
  expect(
    DeploymentProjectInventoryResponseSchema.safeParse({
      type: "deployment.projects.list.response",
      payload: {
        requestId: "project-1",
        targetId: "t1",
        status: "connected",
        truncated: false,
        projects: [{ id: "p1", name: "Site", environments: [], env: "TOKEN=secret" }],
      },
    }).success,
  ).toBe(false);
  const inventory = {
    type: "deployment.projects.list.response",
    payload: {
      requestId: "project-1",
      targetId: "t1",
      status: "connected",
      truncated: false,
      projects: [
        {
          id: "p1",
          name: "Site",
          environments: [
            {
              id: "e1",
              name: "Production",
              applications: [],
              services: [{ kind: "postgres", id: "db1", name: null, status: null }],
            },
          ],
        },
      ],
    },
  };
  expect(DeploymentProjectInventoryResponseSchema.safeParse(inventory).success).toBe(true);
  expect(
    DeploymentProjectInventoryResponseSchema.safeParse({
      ...inventory,
      payload: {
        ...inventory.payload,
        projects: [
          {
            ...inventory.payload.projects[0],
            environments: [
              {
                ...inventory.payload.projects[0].environments[0],
                services: [
                  { kind: "postgres", id: "db1", name: null, status: null, password: "secret" },
                ],
              },
            ],
          },
        ],
      },
    }).success,
  ).toBe(false);
});

describe("deployment target protocol", () => {
  test("history accepts only bounded deployment fields", () => {
    const response = {
      type: "deployment.history.list.response",
      payload: {
        requestId: "r1",
        targetId: "t1",
        status: "connected",
        truncated: false,
        deployments: [{ id: "d1", status: "done", createdAt: null }],
      },
    };
    expect(DeploymentHistoryResponseSchema.safeParse(response).success).toBe(true);
    expect(
      DeploymentHistoryResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          deployments: [{ ...response.payload.deployments[0], logPath: "/secret" }],
        },
      }).success,
    ).toBe(false);
  });
  test("overview rejects extra provider data", () => {
    const response = {
      type: "deployment.overview.read.response",
      payload: {
        requestId: "r1",
        targetId: "t1",
        status: "connected",
        stats: {
          projects: 1,
          environments: 1,
          applications: 1,
          compose: 0,
          databases: 0,
          services: 1,
          status: { running: 1, error: 0, idle: 0 },
        },
      },
    };
    expect(DeploymentOverviewResponseSchema.safeParse(response).success).toBe(true);
    expect(
      DeploymentOverviewResponseSchema.safeParse({
        ...response,
        payload: { ...response.payload, stats: { ...response.payload.stats, token: "hidden" } },
      }).success,
    ).toBe(false);
  });
  test("accepts a bounded connect request with optional kind and id", () => {
    expect(DeploymentConnectRequestSchema.parse(connectRequest)).toMatchObject({
      address: "https://deploy.example.com",
    });
    expect(
      DeploymentConnectRequestSchema.parse({
        ...connectRequest,
        kind: "dokploy",
        targetId: "dokploy-1",
      }),
    ).toMatchObject({ kind: "dokploy", targetId: "dokploy-1" });
  });

  test("rejects an unknown field, unknown kind, and an unsafe target id", () => {
    expect(
      DeploymentConnectRequestSchema.safeParse({ ...connectRequest, extra: true }).success,
    ).toBe(false);
    expect(
      DeploymentConnectRequestSchema.safeParse({ ...connectRequest, kind: "other" }).success,
    ).toBe(false);
    expect(
      DeploymentConnectRequestSchema.safeParse({ ...connectRequest, targetId: "../escape" })
        .success,
    ).toBe(false);
    expect(
      DeploymentConnectRequestSchema.safeParse({ ...connectRequest, credential: "" }).success,
    ).toBe(false);
  });

  test("connect response carries an id and status but never the address or token", () => {
    const parsed = DeploymentConnectResponseSchema.parse({
      type: "deployment.target.connect.response",
      payload: {
        requestId: "r1",
        targetId: "dokploy-1",
        kind: "dokploy",
        status: "connected",
      },
    });
    expect(parsed.payload).not.toHaveProperty("address");
    expect(parsed.payload).not.toHaveProperty("credential");
    expect(
      DeploymentConnectResponseSchema.safeParse({
        type: "deployment.target.connect.response",
        payload: {
          requestId: "r1",
          targetId: "dokploy-1",
          kind: "dokploy",
          status: "connected",
          address: "https://deploy.example.com",
        },
      }).success,
    ).toBe(false);
  });

  test("accepts a bounded deploy request and response", () => {
    expect(DeploymentDeployRequestSchema.parse(deployRequest)).toMatchObject({
      targetId: "dokploy-1",
      projectId: "app-123",
    });
    const parsed = DeploymentDeployResponseSchema.parse({
      type: "deployment.project.deploy.response",
      payload: {
        requestId: "r2",
        targetId: "dokploy-1",
        status: "succeeded",
        deployId: "dep-9",
        url: "https://app.example.com",
        logs: ["build ok", "deployed"],
      },
    });
    expect(parsed.payload.logs).toHaveLength(2);
    expect(
      DeploymentDeployResponseSchema.safeParse({
        type: "deployment.project.deploy.response",
        payload: { requestId: "r2", targetId: "dokploy-1", status: "unknown" },
      }).success,
    ).toBe(false);
  });

  test("caps logs and diagnostics and strips unexpected fields", () => {
    expect(
      DeploymentDeployResponseSchema.safeParse({
        type: "deployment.project.deploy.response",
        payload: {
          requestId: "r2",
          targetId: "dokploy-1",
          status: "failed",
          logs: Array.from({ length: 201 }, () => "line"),
        },
      }).success,
    ).toBe(false);
    expect(
      DeploymentDiagnosticSchema.safeParse({
        code: "DOKPLOY_FAILED",
        message: "Failed",
        token: "secret",
      }).success,
    ).toBe(false);
    expect(DeploymentDiagnosticSchema.safeParse({ code: "", message: "x" }).success).toBe(false);
  });

  test("accepts a bounded inspect request and response with version and capability", () => {
    expect(
      DeploymentInspectRequestSchema.parse({
        type: "deployment.target.inspect.request",
        requestId: "r3",
        targetId: "dokploy-1",
      }),
    ).toMatchObject({ targetId: "dokploy-1" });
    const parsed = DeploymentInspectResponseSchema.parse({
      type: "deployment.target.inspect.response",
      payload: {
        requestId: "r3",
        targetId: "dokploy-1",
        status: "connected",
        capability: "unsupported",
        version: "0.28.1",
        missing: ["deployment.readLogs"],
      },
    });
    expect(parsed.payload).toMatchObject({ capability: "unsupported", version: "0.28.1" });
    expect(
      DeploymentInspectResponseSchema.safeParse({
        type: "deployment.target.inspect.response",
        payload: {
          requestId: "r3",
          targetId: "dokploy-1",
          status: "connected",
          capability: "maybe",
        },
      }).success,
    ).toBe(false);
    expect(
      DeploymentInspectResponseSchema.safeParse({
        type: "deployment.target.inspect.response",
        payload: {
          requestId: "r3",
          targetId: "dokploy-1",
          status: "connected",
          missing: Array.from({ length: 21 }, (_, index) => `op-${index}`),
        },
      }).success,
    ).toBe(false);
  });

  test("accepts only removed or missing for a target removal", () => {
    expect(
      DeploymentRemoveRequestSchema.parse({
        type: "deployment.target.remove.request",
        requestId: "r4",
        targetId: "dokploy-1",
      }),
    ).toMatchObject({ targetId: "dokploy-1" });
    expect(
      DeploymentRemoveResponseSchema.parse({
        type: "deployment.target.remove.response",
        payload: { requestId: "r4", targetId: "dokploy-1", status: "removed" },
      }).payload.status,
    ).toBe("removed");
    expect(
      DeploymentRemoveResponseSchema.safeParse({
        type: "deployment.target.remove.response",
        payload: { requestId: "r4", targetId: "dokploy-1", status: "failed" },
      }).success,
    ).toBe(false);
  });

  test("accepts a bounded sign-up request and rejects short passwords", () => {
    expect(
      DeploymentSignUpRequestSchema.parse({
        type: "deployment.target.signup.request",
        requestId: "r5",
        address: "https://deploy.example.com",
        email: "admin@amble.test",
        password: "AmbleTest12345!",
        name: "Amble Admin",
      }),
    ).toMatchObject({ email: "admin@amble.test" });
    expect(
      DeploymentSignUpRequestSchema.safeParse({
        type: "deployment.target.signup.request",
        requestId: "r5",
        address: "https://deploy.example.com",
        email: "admin@amble.test",
        password: "short",
        name: "Amble Admin",
      }).success,
    ).toBe(false);
    expect(
      DeploymentSignUpRequestSchema.safeParse({
        type: "deployment.target.signup.request",
        requestId: "r5",
        address: "https://deploy.example.com",
        email: "admin@amble.test",
        password: "AmbleTest12345!",
        name: "",
      }).success,
    ).toBe(false);
  });

  test("accepts a bounded sign-in request and a bootstrap response without the password", () => {
    expect(
      DeploymentSignInRequestSchema.parse({
        type: "deployment.target.signin.request",
        requestId: "r6",
        address: "https://deploy.example.com",
        email: "admin@amble.test",
        password: "AmbleTest12345!",
      }),
    ).toMatchObject({ email: "admin@amble.test" });
    const parsed = DeploymentBootstrapResponseSchema.parse({
      type: "deployment.target.bootstrap.response",
      payload: {
        requestId: "r6",
        targetId: "dokploy-1",
        kind: "dokploy",
        status: "connected",
        capability: "verified",
        version: "v0.30.7",
      },
    });
    expect(parsed.payload).not.toHaveProperty("password");
    expect(
      DeploymentBootstrapResponseSchema.parse({
        type: "deployment.target.bootstrap.response",
        payload: {
          requestId: "r6",
          targetId: "dokploy-1",
          kind: "dokploy",
          status: "uncertain",
          diagnostic: { code: "DOKPLOY_UNCERTAIN", message: "Check the instance." },
        },
      }).payload.status,
    ).toBe("uncertain");
    expect(
      DeploymentBootstrapResponseSchema.safeParse({
        type: "deployment.target.bootstrap.response",
        payload: { requestId: "r6", targetId: "dokploy-1", kind: "dokploy", status: "saved" },
      }).success,
    ).toBe(false);
  });
});
