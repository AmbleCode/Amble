import type {
  ManagerPlacement,
  ManagerProposal,
  ManagerTask,
  ManagerTeamEdit,
} from "@getpaseo/protocol/manager";
import { managerDigest } from "./digest.js";

export const fixtureTime = "2026-10-12T12:00:00.000Z";
export const placement = (agentId = "worker"): ManagerPlacement => ({
  hostId: "host",
  projectId: "project",
  workspaceId: "workspace",
  agentId,
  parentAgentId: "original-parent",
});
export const team = (id = "team"): ManagerTeamEdit => ({
  id,
  name: "Research",
  purpose: "Produce evidence-backed reports",
  scope: { kind: "project", hostId: "host", projectId: "project" },
  members: [
    {
      id: `specialist-${id}`,
      role: "Researcher",
      purpose: "Inspect selected evidence",
      resource: { provider: "codex", model: "gpt-6.1-sol", thinkingOptionId: "xhigh" },
      placements: [placement(`worker-${id}`)],
    },
  ],
});
export function proposal(revision = 0): ManagerProposal {
  const body = {
    revision,
    title: "Annual figures",
    outcome: "A verified spreadsheet",
    projects: [
      {
        hostId: "host",
        hostName: "Computer",
        projectId: "project",
        workspaceId: "workspace",
        name: "Finance",
      },
    ],
    teamId: "team",
    teamName: "Research",
    teamPurpose: "Inspect selected evidence",
    sources: [],
    manifestRevision: 0,
    sourceEvidence: [],
    steps: [
      {
        id: "research",
        specialistId: "specialist-team",
        title: "Inspect evidence",
        objective: "Read the selected sources",
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        resource: { provider: "codex", model: "gpt-6.1-sol" },
        dependencyIds: [],
        dependencyFailure: "block" as const,
        expectedOutputs: ["report.xlsx"],
        completionCriteria: ["Each year has a cited value"],
      },
    ],
    reviewer: {
      specialistId: "reviewer",
      role: "Reviewer",
      hostId: "host",
      projectId: "project",
      workspaceId: "workspace",
      resource: { provider: "codex", model: "gpt-6.1-sol" },
      criteria: ["Check citations and all years"],
    },
    limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
    output: { hostId: "host", projectId: "project", workspaceId: "workspace", path: "report.xlsx" },
  };
  return { ...body, digest: managerDigest(body) };
}
export const task = (managerId: string, id = "task"): ManagerTask => ({
  id,
  managerId,
  revision: 0,
  request: "Create a ten-year spreadsheet",
  outcome: "A verified spreadsheet",
  state: "proposed",
  proposal: proposal(),
  resultRevision: 0,
  deliverables: [],
  createdAt: fixtureTime,
  updatedAt: fixtureTime,
});
