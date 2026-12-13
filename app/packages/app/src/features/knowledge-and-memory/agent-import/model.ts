// Behaviour adapted from the agent-importers plugin in
// NousResearch/hermes-official-plugins (MIT). See legal/licenses/hermes-official-plugins-2fadff8-MIT.txt.
// Changed for Amble: the plan is built from a read-only host scan and every write goes
// through the existing Memory repository and reviewed setup-import owner.
import type {
  AgentSetupScanResult,
  AgentSetupSkill,
  AgentSetupSource,
  AgentSetupMemoryEntry,
  AgentSetupSourceReport,
} from "@getpaseo/protocol/agent-setup-import";
import type {
  SetupImportPreview,
  SetupImportRequest,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";
import type { Decision, ProjectBrief } from "../project-memory/brief";
import { BRIEF_MAX_BYTES } from "../project-memory/brief";
import type { BriefSnapshot } from "../project-memory/repository";

const MAX_DECISIONS = 40;
const NAMESPACE = /^[a-z][a-z0-9-]{0,63}$/u;
const SOURCE_LABEL: Record<AgentSetupSource, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
};

export interface AgentImportMemoryPort {
  load(): Promise<BriefSnapshot>;
  save(brief: ProjectBrief, expected: BriefSnapshot): Promise<BriefSnapshot>;
}
export interface AgentImportSkillPort {
  preview(request: SetupImportRequest): Promise<SetupImportPreview>;
  apply(
    request: SetupImportRequest,
    expectedRevision: string,
    acknowledgeScan?: boolean,
  ): Promise<SetupImportResult>;
}
export interface AgentImportPorts {
  scan(sources: readonly AgentSetupSource[]): Promise<AgentSetupScanResult>;
  /** Null on hosts that cannot read the project's Memory file. */
  memory: AgentImportMemoryPort | null;
  skill: AgentImportSkillPort | null;
}

export type AgentImportPhase =
  | "idle"
  | "scanning"
  | "select"
  | "reviewing"
  | "review"
  | "applying"
  | "done";

export type MemoryPlanStatus = "new" | "duplicate" | "overflow" | "too-large";
export interface MemoryPlanRow {
  entry: AgentSetupMemoryEntry;
  status: MemoryPlanStatus;
  /** The exact saved entry text, including its provenance line. */
  text: string;
}
export interface SkillPlanRow {
  skill: AgentSetupSkill;
  namespace: string;
  request: SetupImportRequest;
  preview: SetupImportPreview | null;
  error: string | null;
}
export interface AgentImportPlan {
  memory: {
    rows: MemoryPlanRow[];
    /** Free Memory slots before this import. */
    slots: number;
    existing: number;
  };
  skills: SkillPlanRow[];
}
export interface SkillImportOutcome {
  namespace: string;
  status: "imported" | "partial" | "conflict" | "failed";
  detail: string;
}
export interface MemoryImportOutcome {
  status: "imported" | "skipped" | "failed";
  added: number;
  duplicates: number;
  overflow: number;
  tooLarge: number;
}
export interface AgentImportResult {
  memory: MemoryImportOutcome;
  skills: SkillImportOutcome[];
}

export interface AgentImportState {
  phase: AgentImportPhase;
  busy: boolean;
  error: string | null;
  report: AgentSetupScanResult | null;
  requestedSources: AgentSetupSource[];
  selectedEntries: string[];
  selectedSkills: string[];
  /** Per-skill destination name override, keyed by skill id. */
  skillNames: Record<string, string>;
  plan: AgentImportPlan | null;
  reviewed: boolean;
  result: AgentImportResult | null;
}

const messages: Record<string, string> = {
  AGENT_SETUP_UNSUPPORTED:
    "This computer needs a newer Amble host before it can look for another agent's memory and skills.",
  AGENT_SETUP_DENIED: "Access was denied. Check this computer's permissions and try again.",
  AGENT_SETUP_CANCELED: "The scan was canceled.",
  AGENT_SETUP_FAILED: "The scan could not finish. Nothing was written; try again.",
  PROJECT_BRIEF_HOST_UNAVAILABLE: "This computer cannot read the project's Memory file.",
  PROJECT_BRIEF_STORAGE_INVALID:
    "The project's Memory file is not in Amble's format, so it was left unchanged.",
  PROJECT_BRIEF_CONFLICT:
    "Saved Memory changed after the review. Review the import again; nothing was overwritten.",
  PROJECT_BRIEF_LIMIT_EXCEEDED: "The Memory file would be too large. Choose fewer entries.",
  PROJECT_BRIEF_OFFLINE: "Memory is unavailable for this project right now.",
  SETUP_IMPORT_CONFLICT:
    "A skill destination changed after review. Review it again; nothing was overwritten.",
  SETUP_IMPORT_DENIED: "Access was denied for the skill import.",
  SETUP_IMPORT_UNSUPPORTED: "This computer cannot install reviewed skills.",
  SETUP_IMPORT_CREDENTIALS_DENIED: "A skill file looked like a credential and was refused.",
  SETUP_IMPORT_EXECUTABLE_UNSUPPORTED:
    "A skill contains executable or hook content, which Amble does not install.",
  SETUP_IMPORT_SKILL_NONCONFORMANT:
    "A skill does not match the reviewed skill format, so it was refused.",
};
export function agentImportError(error: unknown): string {
  let code = "";
  if (error instanceof Error) code = error.message;
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string")
    code = error.code;
  return (
    messages[code] ??
    "The import could not finish. Nothing else was written; review the result and try again."
  );
}

const normalize = (text: string) => text.replace(/\s+/gu, " ").trim().toLowerCase();

function sourceEntry(
  report: AgentSetupScanResult | null,
  id: string,
): { entry: AgentSetupMemoryEntry; report: AgentSetupSourceReport } | null {
  for (const source of report?.sources ?? []) {
    const entry = source.memory.find((row) => row.id === id);
    if (entry) return { entry, report: source };
  }
  return null;
}
function sourceSkill(report: AgentSetupScanResult | null, id: string): AgentSetupSkill | null {
  for (const source of report?.sources ?? []) {
    const skill = source.skills.find((row) => row.id === id);
    if (skill) return skill;
  }
  return null;
}

function reviewProblem(
  state: AgentImportState,
  entries: readonly AgentSetupMemoryEntry[],
  skills: readonly AgentSetupSkill[],
): string | null {
  if (!entries.length && !skills.length)
    return "Choose at least one memory entry or skill to review.";
  const names = skills.map((skill) => state.skillNames[skill.id] ?? skill.name);
  if (new Set(names).size !== names.length)
    return "Two selected skills would use the same name. Rename one or deselect it.";
  if (names.some((name) => !NAMESPACE.test(name)))
    return "A skill name must be 1-64 lowercase letters, digits and single hyphens.";
  return null;
}

function renamedDefinition(content: string, name: string): string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(content);
  if (!match || !/^name:/mu.test(match[1]!)) return content;
  const block = match[1]!.replace(/^name:.*$/mu, `name: ${name}`);
  return `---\n${block}\n---${content.slice(match[0].length)}`;
}

/**
 * Person-owned review model. A scan only reads; preview builds the exact plan from the
 * reviewed bytes; import writes Memory once and each skill through the reviewed importer.
 */
export function openAgentImport(ports: AgentImportPorts, projectId: string) {
  let state: AgentImportState = {
    phase: "idle",
    busy: false,
    error: null,
    report: null,
    requestedSources: [],
    selectedEntries: [],
    selectedSkills: [],
    skillNames: {},
    plan: null,
    reviewed: false,
    result: null,
  };
  let memoryBase: BriefSnapshot | null = null;
  let generation = 0;
  let active = true;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<AgentImportState>) => {
    if (!active) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const resetPlan = () => {
    generation++;
    memoryBase = null;
    return { plan: null as AgentImportPlan | null, reviewed: false, result: null, error: null };
  };

  const buildSkillRequest = (skill: AgentSetupSkill, namespace: string): SetupImportRequest => ({
    projectId,
    kind: "skill",
    namespace,
    target: "agents",
    targets: ["agents", "claude"],
    source: `${SOURCE_LABEL[skill.source]}: ${skill.origin.path}`,
    files:
      namespace === skill.name
        ? skill.files
        : skill.files.map((file) =>
            file.path === "SKILL.md"
              ? { path: file.path, content: renamedDefinition(file.content, namespace) }
              : file,
          ),
  });

  const planMemory = async (
    selected: AgentSetupMemoryEntry[],
  ): Promise<AgentImportPlan["memory"]> => {
    if (!ports.memory) {
      return { rows: [], slots: 0, existing: 0 };
    }
    const base = await ports.memory.load();
    memoryBase = base;
    const existingText = new Set(base.brief.decisions.map((decision) => normalize(decision.text)));
    const initialSlots = Math.max(0, MAX_DECISIONS - base.brief.decisions.length);
    let slots = initialSlots;
    const rows = selected.map<MemoryPlanRow>((entry) => {
      if (existingText.has(normalize(entry.text)))
        return { entry, status: "duplicate", text: entry.text };
      if (slots <= 0) return { entry, status: "overflow", text: entry.text };
      slots--;
      return { entry, status: "new", text: entry.text };
    });
    const now = new Date().toISOString();
    const added = rows.filter((row) => row.status === "new");
    const budget = () =>
      new TextEncoder().encode(
        JSON.stringify({
          ...base.brief,
          decisions: [...base.brief.decisions, ...decisionsFor(added, now)],
        }),
      ).length;
    while (added.length && budget() > BRIEF_MAX_BYTES) {
      const dropped = added.pop()!;
      dropped.status = "too-large";
    }
    return { rows, slots: initialSlots, existing: base.brief.decisions.length };
  };

  const decisionsFor = (rows: MemoryPlanRow[], now: string): Decision[] =>
    rows
      .filter((row) => row.status === "new")
      .map((row) => ({
        id: `imported-${row.entry.id}`,
        kind: "convention" as const,
        title: row.entry.title.slice(0, 120),
        text: row.text,
        recall: true,
        createdAt: now,
        updatedAt: now,
        origin: { conversationId: null, provider: null, method: "explicit-save" as const },
      }));

  const model = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    activate() {
      active = true;
    },
    close() {
      active = false;
      generation++;
    },
    async scan(sources: AgentSetupSource[] = ["claude-code", "codex", "cursor"]) {
      if (state.busy) return;
      const cleared = resetPlan();
      const current = ++generation;
      publish({
        ...cleared,
        phase: "scanning",
        busy: true,
        requestedSources: sources,
        selectedEntries: [],
        selectedSkills: [],
        skillNames: {},
        report: null,
      });
      try {
        const report = await ports.scan(sources);
        if (!active || current !== generation) return;
        publish({ report, phase: "select", busy: false });
      } catch (error) {
        if (active && current === generation)
          publish({ phase: "idle", busy: false, error: agentImportError(error) });
      }
    },
    toggleEntry(id: string) {
      if (state.busy) return;
      if (!sourceEntry(state.report, id)) return;
      publish({
        ...resetPlan(),
        phase: "select",
        selectedEntries: state.selectedEntries.includes(id)
          ? state.selectedEntries.filter((row) => row !== id)
          : [...state.selectedEntries, id],
      });
    },
    toggleSkill(id: string) {
      if (state.busy) return;
      if (!sourceSkill(state.report, id)) return;
      publish({
        ...resetPlan(),
        phase: "select",
        selectedSkills: state.selectedSkills.includes(id)
          ? state.selectedSkills.filter((row) => row !== id)
          : [...state.selectedSkills, id],
      });
    },
    selectAllEntries() {
      if (state.busy) return;
      const ids = (state.report?.sources ?? []).flatMap((source) =>
        source.memory.map((entry) => entry.id),
      );
      publish({ ...resetPlan(), phase: "select", selectedEntries: ids });
    },
    clearSelection() {
      if (state.busy) return;
      publish({
        ...resetPlan(),
        phase: "select",
        selectedEntries: [],
        selectedSkills: [],
      });
    },
    renameSkill(id: string, namespace: string) {
      if (state.busy) return;
      publish({
        ...resetPlan(),
        phase: "select",
        skillNames: { ...state.skillNames, [id]: namespace },
      });
    },
    back() {
      if (state.busy || !state.report) return;
      publish({ ...resetPlan(), phase: "select" });
    },
    approve(reviewed: boolean) {
      if (state.busy) return;
      publish({ reviewed });
    },
    async review() {
      if (state.busy || !state.report) return;
      const entries = state.selectedEntries
        .map((id) => sourceEntry(state.report, id)?.entry)
        .filter((entry): entry is AgentSetupMemoryEntry => !!entry);
      const skills = state.selectedSkills
        .map((id) => sourceSkill(state.report, id))
        .filter((skill): skill is AgentSetupSkill => !!skill);
      const problem = reviewProblem(state, entries, skills);
      if (problem) {
        publish({ error: problem });
        return;
      }
      if (skills.length && !ports.skill) {
        publish({ error: messages.SETUP_IMPORT_UNSUPPORTED });
        return;
      }
      if (entries.length && !ports.memory) {
        publish({ error: messages.PROJECT_BRIEF_OFFLINE });
        return;
      }
      const current = ++generation;
      publish({ phase: "reviewing", busy: true, error: null, plan: null, reviewed: false });
      try {
        const memory = await planMemory(entries);
        if (!active || current !== generation) return;
        const rows: SkillPlanRow[] = [];
        for (const skill of skills) {
          const namespace = state.skillNames[skill.id] ?? skill.name;
          const request = buildSkillRequest(skill, namespace);
          let preview: SetupImportPreview | null = null;
          let error: string | null = null;
          try {
            preview = await ports.skill!.preview(request);
            if (preview.files.some((file) => file.status === "conflict"))
              error = "The destination already exists. Rename the skill or deselect it.";
          } catch (failure) {
            error = agentImportError(failure);
          }
          if (!active || current !== generation) return;
          rows.push({ skill, namespace, request, preview, error });
        }
        publish({
          phase: "review",
          busy: false,
          plan: { memory, skills: rows },
        });
      } catch (error) {
        if (active && current === generation)
          publish({ phase: "select", busy: false, error: agentImportError(error) });
      }
    },
    async importReviewed() {
      const plan = state.plan;
      if (state.busy || !plan || !state.reviewed || plan.skills.some((row) => row.error)) return;
      const current = ++generation;
      publish({ busy: true, phase: "applying", error: null });
      const now = new Date().toISOString();
      const newRows = plan.memory.rows.filter((row) => row.status === "new");
      let memory: MemoryImportOutcome = {
        status: "skipped",
        added: 0,
        duplicates: plan.memory.rows.filter((row) => row.status === "duplicate").length,
        overflow: plan.memory.rows.filter((row) => row.status === "overflow").length,
        tooLarge: plan.memory.rows.filter((row) => row.status === "too-large").length,
      };
      if (newRows.length && ports.memory) {
        try {
          if (!memoryBase) throw new Error("PROJECT_BRIEF_OFFLINE");
          const decisions = decisionsFor(newRows, now);
          await ports.memory.save(
            { ...memoryBase.brief, decisions: [...memoryBase.brief.decisions, ...decisions] },
            memoryBase,
          );
          memory = { ...memory, status: "imported", added: decisions.length };
        } catch (error) {
          if (!active || current !== generation) return;
          publish({
            busy: false,
            phase: "review",
            error: agentImportError(error),
          });
          return;
        }
      }
      if (!active || current !== generation) return;
      const skills: SkillImportOutcome[] = [];
      for (const row of plan.skills) {
        if (!ports.skill || !row.preview) continue;
        try {
          const result = await ports.skill.apply(
            row.request,
            row.preview.revision,
            row.preview.scan?.requiresAcknowledgement === true,
          );
          skills.push({
            namespace: row.namespace,
            status: result.status,
            detail: result.files
              .filter((file) => file.status !== "imported")
              .map((file) => `${file.path}: ${file.error ?? file.status}`)
              .join("; "),
          });
        } catch (error) {
          skills.push({
            namespace: row.namespace,
            status: "failed",
            detail: agentImportError(error),
          });
        }
        if (!active || current !== generation) return;
      }
      publish({
        busy: false,
        phase: "done",
        reviewed: false,
        result: { memory, skills },
      });
    },
    errorText: agentImportError,
  };
  return model;
}
export type AgentImportModel = ReturnType<typeof openAgentImport>;
