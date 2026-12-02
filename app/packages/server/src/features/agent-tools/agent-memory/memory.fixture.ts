import {
  ProjectLessonsService,
  AgentMemoryError,
  memoryDigest,
  type ProjectLessonsPorts,
  type ProjectLessonsState,
  type MemoryAccess,
  type MemorySnapshot,
  type MemoryConsent,
  type MemoryScan,
  type MemoryEvidence,
} from "../../knowledge-and-memory/project-lessons/index.js";

export const evidence: MemoryEvidence = {
  projectId: "project",
  conversationId: "chat",
  messageId: "m1",
  revision: "source1",
};
export function memoryFixture() {
  let serial = 0;
  const f = {
    state: null as ProjectLessonsState | null,
    memory: {
      enabled: true,
      revision: "memory1",
      entries: [
        {
          id: "entry",
          title: "Tests",
          text: "Run affected tests.",
          revision: "entry1",
          enabled: true,
          evidence: [evidence],
        },
      ],
    } as MemorySnapshot,
    consent: { enabled: true, revision: "consent1", sessionSnapshot: true } as MemoryConsent,
    allowed: true,
    memoryEnabled: true,
    validEvidence: true,
    scan: { findings: [], severity: "none" } as MemoryScan,
    scanHook: undefined as (() => void) | undefined,
    beforeApply: undefined as (() => void) | undefined,
    failProposalSave: false,
    applyCount: 0,
    scans: [] as string[],
    applications: new Map<string, string>(),
  };
  const access: MemoryAccess = {
    scope: { kind: "project", projectId: "project" },
    ownerId: "account",
    actor: "agent",
    agentId: "agent",
    authorize: async () => f.allowed,
    memoryEnabled: async () => f.memoryEnabled,
  };
  const ports: ProjectLessonsPorts = {
    load: async () => structuredClone(f.state),
    save: async (_id, next, expected) => {
      if (f.failProposalSave) {
        f.failProposalSave = false;
        throw new Error("sidecar save failed");
      }
      if ((f.state?.revision ?? 0) !== expected) throw new AgentMemoryError("CONFLICT");
      f.state = structuredClone(next);
    },
    readEvidence: async () => {
      throw Error("unused legacy evidence");
    },
    readMemory: async () => {
      throw Error("unused legacy memory");
    },
    saveDecision: async () => {
      throw Error("unused legacy save");
    },
    disableDecisions: async () => {
      throw Error("unused legacy disable");
    },
    now: () => 0,
    newId: () => `id-${++serial}`,
    memoryChanges: {
      readConsent: async () => structuredClone(f.consent),
      readMemory: async () => structuredClone(f.memory),
      validateEvidence: async (_access, ref) =>
        f.validEvidence && ref.projectId === "project" && ref.revision === "source1",
      scanContent: async (text) => {
        f.scans.push(text);
        f.scanHook?.();
        return structuredClone(f.scan);
      },
      apply: async (_access, proposal, authorizeWrite) => {
        f.beforeApply?.();
        await authorizeWrite();
        if (f.applications.get(proposal.id) === proposal.digest) return;
        if (f.memory.revision !== proposal.memoryRevision) throw new AgentMemoryError("CONFLICT");
        const change = proposal.change;
        const previous = f.memory.entries.find((row) => row.id === change.entry.id);
        if (change.action !== "add" && previous?.revision !== change.expectedEntryRevision)
          throw new AgentMemoryError("CONFLICT");
        f.applyCount++;
        f.memory = {
          ...f.memory,
          revision: `memory${f.applyCount + 1}`,
          entries: f.memory.entries.filter((row) => row.id !== change.entry.id),
        };
        if (change.action !== "remove")
          f.memory.entries.push({ ...change.entry, revision: memoryDigest(proposal) });
        f.applications.set(proposal.id, proposal.digest);
      },
    },
  };
  return {
    f,
    access,
    ports,
    service: new ProjectLessonsService(ports),
    owner: { ...access, actor: "owner" as const },
  };
}
