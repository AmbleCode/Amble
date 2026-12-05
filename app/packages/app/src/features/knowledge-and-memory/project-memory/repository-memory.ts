import {
  MEMORY_SCOPE_OWNERS,
  MEMORY_SCOPE_OWNER_EMIT,
  REPOSITORY_MEMORY_OWNERS,
  REPOSITORY_MEMORY_OWNER_EMIT,
} from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import { BRIEF_MAX_BYTES, DecisionSchema, type Decision, type ProjectBrief } from "./brief";
import {
  projectBriefRepository,
  type BriefRepository,
  type BriefSnapshot,
  type MemoryProvenance,
  type ProjectMemoryClient,
} from "./repository";
import { ownedMemoryFile, type JsonSnapshot } from "./storage";

const ScopeSchema = z.strictObject({
  owner: z.enum(MEMORY_SCOPE_OWNERS),
  version: z.literal(1),
  scope: z.enum(["worktree", "repository", "off"]),
});
const emptyScope = (): z.infer<typeof ScopeSchema> => ({
  owner: MEMORY_SCOPE_OWNER_EMIT,
  version: 1,
  scope: "worktree",
});
const ProvenanceSchema = z.strictObject({
  sourceWorktree: z
    .string()
    .min(1)
    .max(200)
    .refine(
      (value) =>
        !/[\\/]/.test(value) &&
        !Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127),
    ),
  authorAgent: z.string().min(1).max(200).nullable(),
  savedAt: z.string().datetime(),
  basedOnRevision: z.string().min(1).max(1000).nullable(),
});
export const RepositoryMemorySchema = z
  .strictObject({
    owner: z.enum(REPOSITORY_MEMORY_OWNERS),
    version: z.literal(1),
    entries: z
      .array(
        z.strictObject({
          decision: DecisionSchema.refine(
            (decision) => decision.kind !== "question" && decision.id.length <= 80,
          ),
          provenance: ProvenanceSchema,
        }),
      )
      .max(40),
  })
  .refine(
    (value) =>
      new Set(value.entries.map((entry) => entry.decision.id)).size === value.entries.length,
  );
type RepositoryMemory = z.infer<typeof RepositoryMemorySchema>;
const emptyRepositoryMemory = (): RepositoryMemory => ({
  owner: REPOSITORY_MEMORY_OWNER_EMIT,
  version: 1,
  entries: [],
});
type Entry = RepositoryMemory["entries"][number];
type ScopeSnapshot = JsonSnapshot<z.infer<typeof ScopeSchema>>;
interface Base {
  local: BriefSnapshot;
  preference: ScopeSnapshot;
  root: string | null;
  worktree: string | null;
  shared: JsonSnapshot<RepositoryMemory> | null;
}
const key = (decision: Decision) =>
  `${decision.kind}:${decision.title.trim().toLocaleLowerCase("en-US")}`;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const label = (path: string) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .at(-1) ?? "worktree";

/** Pure precedence rule. Superseded bytes stay in storage for explicit review/removal. */
export function mergeRepositoryDecisions(local: Decision[], entries: Entry[]) {
  const winners = new Map<string, Entry>();
  for (const entry of entries) {
    const previous = winners.get(key(entry.decision));
    if (
      !previous ||
      Date.parse(entry.provenance.savedAt) > Date.parse(previous.provenance.savedAt) ||
      (Date.parse(entry.provenance.savedAt) === Date.parse(previous.provenance.savedAt) &&
        entry.decision.id > previous.decision.id)
    )
      winners.set(key(entry.decision), entry);
  }
  const localKeys = new Set(local.map(key));
  const visible = [...winners.values()].filter((entry) => !localKeys.has(key(entry.decision)));
  const sources: Record<string, MemoryProvenance> = Object.create(null);
  const sourceIds: Record<string, string> = Object.create(null);
  const ids = new Set(local.map((decision) => decision.id));
  const decisions = [
    ...local,
    ...visible.map((entry) => {
      let id = `repository:${entry.decision.id}`;
      while (ids.has(id)) id = `repository:${id}`;
      ids.add(id);
      sources[id] = entry.provenance;
      sourceIds[id] = entry.decision.id;
      return { ...entry.decision, id };
    }),
  ];
  return { decisions, sources, sourceIds, superseded: entries.length - visible.length };
}

/** Git identity is host-owned; every subsequent file operation is separately authorized. */
async function resolveRepository(client: ProjectMemoryClient, cwd: string) {
  if (!client.getCheckoutStatus) throw new Error("PROJECT_BRIEF_REPOSITORY_UNAVAILABLE");
  const checkout = await client.getCheckoutStatus(cwd);
  if (checkout.error || !checkout.isGit || !checkout.repoRoot || !checkout.mainRepoRoot)
    throw new Error("PROJECT_BRIEF_REPOSITORY_UNAVAILABLE");
  const main = await client.getCheckoutStatus(checkout.mainRepoRoot);
  if (
    main.error ||
    !main.isGit ||
    main.repoRoot !== checkout.mainRepoRoot ||
    main.mainRepoRoot !== checkout.mainRepoRoot
  )
    throw new Error("PROJECT_BRIEF_REPOSITORY_UNAVAILABLE");
  return { root: checkout.mainRepoRoot, worktree: label(checkout.repoRoot) };
}

function updateRepositoryEntries(
  entries: Entry[],
  rawId: string,
  decision: Decision | undefined,
  fromRepository: boolean,
  base: Base,
  authorAgent: () => string | null,
): Entry[] {
  const previous = entries.find((entry) => entry.decision.id === rawId);
  if (!fromRepository && previous) throw new Error("PROJECT_BRIEF_CONFLICT");
  const retained = entries.filter((entry) => entry.decision.id !== rawId);
  if (!decision) return retained;
  if (decision.kind === "question") throw new Error("PROJECT_BRIEF_STABLE_DECISIONS_ONLY");
  if (
    (!previous || key(previous.decision) !== key(decision)) &&
    retained.some((entry) => key(entry.decision) === key(decision))
  )
    throw new Error("PROJECT_BRIEF_DUPLICATE_DECISION");
  if (!base.worktree || !base.shared) throw new Error("PROJECT_BRIEF_REPOSITORY_UNAVAILABLE");
  return [
    ...retained,
    {
      decision: { ...decision, id: rawId },
      provenance: {
        sourceWorktree: base.worktree,
        authorAgent: authorAgent(),
        savedAt: new Date().toISOString(),
        basedOnRevision: base.shared.revision,
      },
    },
  ];
}

function applyDecisionChanges(
  next: ProjectBrief,
  expected: BriefSnapshot,
  base: Base,
  authorAgent: () => string | null,
) {
  const local = new Map(base.local.brief.decisions.map((decision) => [decision.id, decision]));
  let entries = [...(base.shared?.brief.entries ?? [])];
  const before = new Map(expected.brief.decisions.map((decision) => [decision.id, decision]));
  const after = new Map(next.decisions.map((decision) => [decision.id, decision]));
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const decision = after.get(id);
    if (equal(before.get(id), decision)) continue;
    const fromRepository = !!expected.sourceIds && Object.hasOwn(expected.sourceIds, id);
    const shared = fromRepository || (!before.has(id) && expected.scope === "repository");
    if (!shared) {
      if (decision) local.set(id, decision);
      else local.delete(id);
      continue;
    }
    const rawId = fromRepository ? expected.sourceIds![id]! : id;
    entries = updateRepositoryEntries(entries, rawId, decision, fromRepository, base, authorAgent);
  }
  return { local: [...local.values()], entries };
}

export function scopedProjectMemoryRepository(
  client: ProjectMemoryClient,
  cwd: string,
  authorAgent: () => string | null,
): BriefRepository {
  const localRepository = projectBriefRepository(client, cwd);
  const preferences = ownedMemoryFile(
    client,
    cwd,
    "memory-scope.json",
    ScopeSchema,
    emptyScope,
    4096,
  );
  const sharedRepository = (root: string) =>
    ownedMemoryFile(
      client,
      root,
      "repository-brief.json",
      RepositoryMemorySchema,
      emptyRepositoryMemory,
      BRIEF_MAX_BYTES,
    );
  const bases = new WeakMap<BriefSnapshot, Base>();

  const load = async (): Promise<BriefSnapshot> => {
    const local = await localRepository.load();
    const preference = await preferences.load();
    const scope = preference.brief.scope;
    const base: Base = { local, preference, root: null, worktree: null, shared: null };
    let repositoryError: string | null = null;
    if (scope === "repository") {
      try {
        const identity = await resolveRepository(client, cwd);
        base.root = identity.root;
        base.worktree = identity.worktree;
        base.shared = await sharedRepository(identity.root).load();
      } catch {
        // No local fallback masquerades as successfully loaded repository memory.
        repositoryError = "PROJECT_BRIEF_REPOSITORY_UNAVAILABLE";
      }
    }
    const merged = mergeRepositoryDecisions(
      local.brief.decisions,
      base.shared?.brief.entries ?? [],
    );
    const unavailable = scope === "off" || !!repositoryError;
    const result: BriefSnapshot = {
      ...local,
      brief: {
        ...local.brief,
        decisions: unavailable ? [] : merged.decisions,
        recall: !unavailable && local.brief.recall,
      },
      scopeRevision: preference.revision,
      repositoryRoot: base.root,
      scope,
      sources: merged.sources,
      sourceIds: merged.sourceIds,
      repositoryRevision: base.shared?.revision ?? null,
      superseded: merged.superseded,
      repositoryError,
    };
    bases.set(result, base);
    return result;
  };

  const validate = async (expected: BriefSnapshot, includeRepository: boolean) => {
    const base = bases.get(expected);
    if (!base) throw new Error("PROJECT_BRIEF_CONFLICT");
    const preference = await preferences.load();
    const local = await localRepository.load();
    if (preference.revision !== base.preference.revision || local.revision !== base.local.revision)
      throw new Error("PROJECT_BRIEF_CONFLICT");
    if (includeRepository) {
      if (!base.root || !base.shared) throw new Error("PROJECT_BRIEF_REPOSITORY_UNAVAILABLE");
      const identity = await resolveRepository(client, cwd);
      if (
        identity.root !== base.root ||
        (await sharedRepository(identity.root).load()).revision !== base.shared.revision
      )
        throw new Error("PROJECT_BRIEF_CONFLICT");
    }
    return base;
  };

  return {
    load,
    async setScope(scope, expected) {
      const parsed = ScopeSchema.parse({ ...emptyScope(), scope });
      const base = await validate(expected, false);
      if (scope === "repository") {
        const identity = await resolveRepository(client, cwd);
        await sharedRepository(identity.root).load();
      }
      await preferences.save(parsed, base.preference);
      return load();
    },
    async save(next, expected) {
      const author = authorAgent();
      const scope = expected.scope ?? "worktree";
      const decisionsChanged = !equal(next.decisions, expected.brief.decisions);
      if (decisionsChanged && scope === "off") throw new Error("PROJECT_BRIEF_MEMORY_OFF");
      const base = await validate(expected, scope === "repository" && decisionsChanged);
      const changes = applyDecisionChanges(next, expected, base, () => author);
      const local: ProjectBrief = {
        ...base.local.brief,
        decisions: changes.local,
        recall: scope === "off" || expected.repositoryError ? base.local.brief.recall : next.recall,
        documents: next.documents,
        blockedConversations: next.blockedConversations,
      };
      const localChanged = !equal(local, base.local.brief);
      const sharedChanged = !equal(changes.entries, base.shared?.brief.entries ?? []);
      // Existing UI operations update one file at a time; refuse an unsupported multi-file mutation.
      if (localChanged && sharedChanged) throw new Error("PROJECT_BRIEF_CONFLICT");
      if (sharedChanged)
        await sharedRepository(base.root!).save(
          { ...emptyRepositoryMemory(), entries: changes.entries },
          base.shared!,
        );
      if (localChanged) await localRepository.save(local, base.local);
      return load();
    },
  };
}
