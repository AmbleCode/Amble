import { vi } from "vitest";
import type {
  CanonicalSnapshot,
  LearnedSkill,
  LearningAccess,
  LearningLoopPorts,
  LearningPolicy,
  MaintenanceObservation,
} from "./contracts.js";

export function canonical<T>(items: T[]): CanonicalSnapshot<T> {
  return { items, current: async () => true };
}
export const learner = {
  agentId: "learner",
  provider: "chosen-provider",
  model: "chosen-cheaper-model",
  tokenBudget: 65536,
};
export const content =
  "---\nname: testing\ndescription: Repeatable testing workflow\n---\n\nUse focused tests and preserve evidence.\n";
export const review = {
  source: { kind: "notes" as const, text: "Use focused tests." },
  learner,
  consentId: "owner-consent",
  focus: "",
};
export const skill: LearnedSkill = {
  id: "skill-id",
  title: "Testing",
  skillName: "testing",
  revision: "v1",
  scope: "project",
  origin: "agent",
  pinned: false,
  createdAt: "2026-10-01T00:00:00.000Z",
  status: "active",
  evidence: [{ kind: "message", ref: "message:1" }],
  content,
};
export const observation: MaintenanceObservation = {
  skillName: "testing",
  revision: "v1",
  freshness: "current",
  coverage: "complete",
  observedUse: false,
  windowStart: "2026-09-01T00:00:00.000Z",
  windowEnd: "2026-10-27T00:00:00.000Z",
  evidence: [{ kind: "run", ref: "run:1" }],
};
export function fixture() {
  let policy: LearningPolicy | null = null;
  let allowed = true;
  const access: LearningAccess = {
    ownerId: "owner",
    projectId: "project",
    agentId: "caller",
    actor: "owner",
    current: () => allowed,
    authorize: async () => allowed,
  };
  const ports: LearningLoopPorts = {
    readEvidence: vi.fn(async () => ({
      documents: [{ ref: "notes:1", revision: "r1", text: review.source.text }],
      current: async () => true,
    })),
    validateLearner: vi.fn(async () => true),
    assertDisclosureConsent: vi.fn(async () => {}),
    delegate: vi.fn(async () => ({
      skills: [
        { skillName: "testing", content, references: [], rationale: "Repeated testing lesson" },
      ],
      memories: [],
    })),
    scanContent: vi.fn(() => ({ findings: [], severity: "none" as const })),
    submitSkillProposal: vi.fn(async () => ({
      proposalId: "skill-proposal",
      status: "pending" as const,
    })),
    submitMemoryProposal: vi.fn(async () => ({
      proposalId: "memory-proposal",
      status: "pending" as const,
    })),
    readPolicy: vi.fn(async () => policy),
    savePolicy: vi.fn(async (_access: LearningAccess, next: LearningPolicy, expected: number) => {
      if ((policy?.revision ?? 0) !== expected) throw new Error("CAS_CONFLICT");
      policy = next;
    }),
    readSchedule: vi.fn(async (scope: LearningAccess, scheduleId: string) => ({
      id: scheduleId,
      enabled: true,
      projectId: scope.projectId,
      purpose: "skill-curator",
    })),
    assertScheduledRun: vi.fn(async () => {}),
    listProposals: vi.fn(async () => canonical([])),
    listSkills: vi.fn(async () => canonical([structuredClone(skill)])),
    listMemories: vi.fn(async () => canonical([])),
    readEffectiveness: vi.fn(async () => canonical([structuredClone(observation)])),
    now: () => Date.parse("2026-10-27T01:00:00.000Z"),
  };
  return {
    access,
    ports,
    revoke: () => {
      allowed = false;
    },
    setPolicy: (value: LearningPolicy) => {
      policy = value;
    },
  };
}
