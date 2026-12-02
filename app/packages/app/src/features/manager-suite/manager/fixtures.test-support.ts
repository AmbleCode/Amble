import {
  ManagerSnapshotSchema,
  type ManagerSnapshot,
  type ManagerTask,
} from "@getpaseo/protocol/manager";

/** Protocol-validated transport fixtures; never imported by a production surface. */
export function managerFixture(): ManagerSnapshot {
  const resource = { provider: "codex", model: "test-model" };
  const target = { hostId: "host", projectId: "project", workspaceId: "workspace" };
  const task: ManagerTask = {
    id: "task",
    revision: 2,
    managerId: "manager",
    request: "Create the requested workbook",
    outcome: "A reviewed workbook",
    state: "awaiting_approval",
    resultRevision: 0,
    deliverables: [],
    createdAt: "2026-10-12T10:00:00.000Z",
    updatedAt: "2026-10-12T10:00:00.000Z",
    proposal: {
      revision: 1,
      digest: "a".repeat(64),
      title: "Workbook",
      outcome: "A reviewed workbook",
      projects: [{ ...target, name: "Project", hostName: "Computer" }],
      teamId: "team",
      teamName: "Reporting",
      teamPurpose: "Create the requested workbook",
      sources: [],
      manifestRevision: 0,
      sourceEvidence: [],
      steps: [
        {
          ...target,
          id: "step",
          specialistId: "producer",
          title: "Create workbook",
          objective: "Create the requested workbook",
          resource,
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: ["result.xlsx"],
          completionCriteria: ["Requested workbook exists"],
        },
      ],
      reviewer: {
        ...target,
        specialistId: "reviewer",
        role: "Reviewer",
        resource,
        criteria: ["Inspect workbook"],
      },
      limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
      output: { ...target, path: "result.xlsx" },
    },
  };
  return ManagerSnapshotSchema.parse({
    version: 1,
    revision: 3,
    manager: {
      id: "manager",
      hostId: "host",
      agentId: "agent",
      workspaceId: "workspace",
      scope: { kind: "project", projectId: "project", workspaceId: "workspace", agentId: "agent" },
    },
    teams: [],
    tasks: [task],
    support: {
      coordinatorSupported: true,
      backgroundSupported: false,
      remoteSupported: false,
      supportedProviders: ["codex"],
      reasons: [],
    },
    nextCursor: null,
    projects: [{ ...target, name: "Project", revision: 0, description: "", sources: [] }],
  });
}

/** Host-style reservation data; creating a project is outside this UI transport fixture. */
export function managerNewProjectFixture(): ManagerSnapshot {
  const snapshot = managerFixture();
  const task = snapshot.tasks[0];
  const prospective = {
    hostId: "host",
    projectId: "reserved-report-project",
    workspaceId: "reserved-report-workspace",
  };
  return ManagerSnapshotSchema.parse({
    ...snapshot,
    manager: { ...snapshot.manager, scope: { kind: "host" } },
    tasks: [
      {
        ...task,
        proposal: {
          ...task.proposal,
          newProject: { name: "Reports", purpose: "Verified reports for the next ten years" },
          projects: [
            ...task.proposal.projects,
            { ...prospective, name: "Reports", hostName: "Computer" },
          ],
          steps: task.proposal.steps.map((step) => ({ ...step, ...prospective })),
          reviewer: { ...task.proposal.reviewer, ...prospective },
          output: { ...prospective, path: "exports/report.xlsx" },
        },
      },
    ],
  });
}
