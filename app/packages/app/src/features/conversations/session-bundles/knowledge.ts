import type {
  ProjectMemoryClient,
  BriefRepository,
  BriefSnapshot,
} from "@/features/knowledge-and-memory/project-memory/persistence/index";
import { scopedProjectMemoryRepository } from "@/features/knowledge-and-memory/project-memory/persistence/index";
import { readKnowledgeDocument } from "@/features/retrieval/project-knowledge/retrieval/index";
import type { SessionBundleClient } from "./read";
import {
  sealKnowledgeRecord,
  validKnowledgeIdentity,
  type PortableKnowledgeRecord,
  type PortableKnowledge,
} from "./knowledge-format";

export interface BundleKnowledgeDependencies {
  computerId: string;
  projectId: string;
  workspaceId: string;
  cwd: string;
  client: ProjectMemoryClient & SessionBundleClient;
  isCurrent(): boolean;
}
export interface BundleKnowledgeSnapshot {
  agentId: string;
  snapshot: BriefSnapshot;
  records: PortableKnowledgeRecord[];
  omissions: string[];
}
function fail(code: string): never {
  throw new Error(code);
}
async function resolve(
  deps: BundleKnowledgeDependencies,
  agentId: string,
  memoryClient: ProjectMemoryClient = deps.client,
) {
  if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
  const timeline = await deps.client.fetchAgentTimeline(agentId, {
    direction: "tail",
    limit: 1,
    projection: "canonical",
  });
  const agent = timeline.agent;
  if (
    !deps.isCurrent() ||
    !agent ||
    agent.workspaceId !== deps.workspaceId ||
    agent.cwd !== deps.cwd ||
    timeline.error ||
    timeline.staleCursor
  )
    fail("SESSION_KNOWLEDGE_SCOPE_CHANGED");
  const repository = scopedProjectMemoryRepository(memoryClient, agent.cwd, () => agentId);
  return { agent, repository };
}
function permits(snapshot: BriefSnapshot, agentId: string) {
  return (
    !snapshot.repositoryError &&
    snapshot.scope !== "off" &&
    snapshot.brief.recall &&
    !snapshot.brief.blockedConversations.includes(agentId)
  );
}
function sameSnapshot(a: BriefSnapshot, b: BriefSnapshot) {
  return (
    a.revision === b.revision &&
    a.repositoryRevision === b.repositoryRevision &&
    a.scopeRevision === b.scopeRevision &&
    a.repositoryRoot === b.repositoryRoot &&
    a.scope === b.scope &&
    JSON.stringify(a.brief) === JSON.stringify(b.brief)
  );
}

/** Explicitly reads only selected Memory/Knowledge owners in the current workspace. */
export async function loadBundleKnowledge(
  deps: BundleKnowledgeDependencies,
  agentId: string,
): Promise<BundleKnowledgeSnapshot> {
  const { agent, repository } = await resolve(deps, agentId);
  const snapshot = await repository.load();
  if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
  if (!permits(snapshot, agentId)) fail("SESSION_KNOWLEDGE_RECALL_DISABLED");
  const records: PortableKnowledgeRecord[] = [];
  const omissions = [
    "Native provider history, resume handles, tools and executable trust are excluded",
    "Unselected conversations and private project files are excluded",
  ];
  for (const decision of snapshot.brief.decisions.filter((item) => item.recall)) {
    const provenance = snapshot.sources?.[decision.id];
    records.push(
      sealKnowledgeRecord({
        kind: "decision",
        sourceId: decision.id,
        title: decision.title,
        text: decision.text,
        revision:
          (provenance ? snapshot.repositoryRevision : snapshot.revision) ??
          fail("SESSION_KNOWLEDGE_REVISION_UNAVAILABLE"),
        scope: provenance ? "repository" : "worktree",
        trust: "unreviewed-reference",
        status: "active",
        supersededBy: null,
        origin: {
          computerId: deps.computerId,
          projectId: deps.projectId,
          workspaceId: deps.workspaceId,
          conversationId: decision.origin.conversationId,
          provider: decision.origin.provider,
          savedAt: decision.updatedAt,
          sourceWorktree: provenance?.sourceWorktree ?? null,
        },
        path: null,
        line: null,
      }),
    );
  }
  for (const path of snapshot.brief.documents) {
    try {
      if (!deps.client.readFile) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
      const file = await readKnowledgeDocument(
        { readFile: deps.client.readFile!.bind(deps.client) },
        deps.cwd,
        path,
      );
      if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
      records.push(
        sealKnowledgeRecord({
          kind: "source",
          sourceId: path,
          title: path.split("/").at(-1)!.slice(0, 120),
          text: "Selected Knowledge reference. Resolve the current source before using it as a citation.",
          revision: file.revision,
          scope: "worktree",
          trust: "unreviewed-reference",
          status: "active",
          supersededBy: null,
          origin: {
            computerId: deps.computerId,
            projectId: deps.projectId,
            workspaceId: deps.workspaceId,
            conversationId: agentId,
            provider: agent.provider,
            savedAt: new Date().toISOString(),
            sourceWorktree: null,
          },
          path,
          line: null,
        }),
      );
    } catch {
      omissions.push(`Unavailable selected source: ${path}`);
    }
  }
  if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
  return { agentId, snapshot, records, omissions };
}
export async function selectBundleKnowledge(
  deps: BundleKnowledgeDependencies,
  base: BundleKnowledgeSnapshot,
  identities: string[],
): Promise<PortableKnowledge> {
  if (
    !identities.length ||
    identities.length > 40 ||
    new Set(identities).size !== identities.length
  )
    fail("SESSION_KNOWLEDGE_SELECTION_INVALID");
  const { repository } = await resolve(deps, base.agentId);
  const fresh = await repository.load();
  if (!sameSnapshot(base.snapshot, fresh) || !permits(fresh, base.agentId))
    fail("SESSION_KNOWLEDGE_CHANGED_RELOAD");
  const records = identities.map(
    (identity) =>
      base.records.find((record) => record.identity === identity) ??
      fail("SESSION_KNOWLEDGE_SELECTION_INVALID"),
  );
  for (const record of records) {
    if (record.kind !== "source") continue;
    if (!deps.client.readFile) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
    const file = await readKnowledgeDocument(
      { readFile: deps.client.readFile!.bind(deps.client) },
      deps.cwd,
      record.path!,
    );
    if (file.revision !== record.revision) fail("SESSION_KNOWLEDGE_CHANGED_RELOAD");
  }
  if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
  return {
    records: structuredClone(records),
    omissions: [
      ...base.omissions,
      `${base.records.length - records.length} available records were not selected`,
    ],
  };
}
export interface KnowledgeImportPreview {
  record: PortableKnowledgeRecord;
  source: "current" | "unavailable" | "changed" | "foreign";
  contribution: string;
  canPropose: boolean;
}
function decisionAvailability(
  snapshot: BriefSnapshot,
  record: PortableKnowledgeRecord,
): KnowledgeImportPreview["source"] {
  const original = snapshot.brief.decisions.find((item) => item.id === record.sourceId);
  if (!original) return "unavailable";
  const revision = record.scope === "repository" ? snapshot.repositoryRevision : snapshot.revision;
  if (
    !original.recall ||
    original.text !== record.text ||
    original.title !== record.title ||
    revision !== record.revision
  )
    return "changed";
  return "current";
}
async function sourceAvailability(
  deps: BundleKnowledgeDependencies,
  snapshot: BriefSnapshot,
  record: PortableKnowledgeRecord,
): Promise<KnowledgeImportPreview["source"]> {
  if (!record.path || !snapshot.brief.documents.includes(record.path) || !deps.client.readFile)
    return "unavailable";
  try {
    const file = await readKnowledgeDocument(
      { readFile: deps.client.readFile.bind(deps.client) },
      deps.cwd,
      record.path,
    );
    return file.revision === record.revision ? "current" : "changed";
  } catch {
    return "unavailable";
  }
}
export async function previewKnowledgeImport(
  deps: BundleKnowledgeDependencies,
  agentId: string,
  record: PortableKnowledgeRecord,
): Promise<KnowledgeImportPreview> {
  if (!validKnowledgeIdentity(record)) fail("SESSION_KNOWLEDGE_IDENTITY_INVALID");
  const { repository } = await resolve(deps, agentId);
  const snapshot = await repository.load();
  if (!permits(snapshot, agentId)) fail("SESSION_KNOWLEDGE_RECALL_DISABLED");
  let source: KnowledgeImportPreview["source"] = "foreign";
  const originalScope =
    record.origin.computerId === deps.computerId &&
    record.origin.projectId === deps.projectId &&
    record.origin.workspaceId === deps.workspaceId;
  if (originalScope && record.kind === "decision") {
    source = decisionAvailability(snapshot, record);
  } else if (originalScope && record.kind === "source") {
    source = await sourceAvailability(deps, snapshot, record);
  }
  if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
  const contribution = [
    record.text,
    `Imported unreviewed reference ${record.identity}.`,
    `Origin computer ${record.origin.computerId}; project ${record.origin.projectId}; workspace ${record.origin.workspaceId}; ${record.scope}; revision ${record.revision}.`,
    `Original source ${source}; status ${record.status}${record.supersededBy ? `; superseded by ${record.supersededBy}` : ""}. Original conversation ${record.origin.conversationId ?? "manual"}; provider ${record.origin.provider ?? "unspecified"}.`,
    "Current destination instructions and permissions apply. This import does not transfer native history or executable trust.",
  ].join("\n\n");
  return {
    record,
    source,
    contribution,
    canPropose: record.kind === "decision" && record.status === "active" && source !== "changed",
  };
}
function contributionMemoryClient(
  client: ProjectMemoryClient,
  assertCurrent: () => void,
  authorize: () => Promise<void>,
): ProjectMemoryClient {
  const forward =
    <Args extends unknown[], Result>(
      operation: (...args: Args) => Promise<Result>,
      mutation = false,
    ) =>
    async (...args: Args): Promise<Result> => {
      if (mutation) await authorize();
      assertCurrent();
      const result = await operation(...args);
      assertCurrent();
      return result;
    };
  return {
    listDirectory: forward(client.listDirectory.bind(client)),
    ...(client.readFile ? { readFile: forward(client.readFile.bind(client)) } : {}),
    ...(client.writeFile ? { writeFile: forward(client.writeFile.bind(client), true) } : {}),
    ...(client.createFileEntry
      ? { createFileEntry: forward(client.createFileEntry.bind(client), true) }
      : {}),
    ...(client.getCheckoutStatus
      ? { getCheckoutStatus: forward(client.getCheckoutStatus.bind(client)) }
      : {}),
  };
}
/** Reuse Memory's canonical revision-guarded save; no alternate import writer. */
export async function destinationMemoryRepository(
  deps: BundleKnowledgeDependencies,
  agentId: string,
): Promise<BriefRepository> {
  const owner = {
    client: deps.client,
    computerId: deps.computerId,
    projectId: deps.projectId,
    workspaceId: deps.workspaceId,
    cwd: deps.cwd,
  };
  const assertCurrent = () => {
    if (!deps.isCurrent()) fail("SESSION_KNOWLEDGE_UNAVAILABLE");
    if (
      deps.client !== owner.client ||
      deps.computerId !== owner.computerId ||
      deps.projectId !== owner.projectId ||
      deps.workspaceId !== owner.workspaceId ||
      deps.cwd !== owner.cwd
    )
      fail("SESSION_KNOWLEDGE_SCOPE_CHANGED");
  };
  const authorize = async () => {
    assertCurrent();
    await resolve(deps, agentId);
    assertCurrent();
  };
  const client = contributionMemoryClient(owner.client, assertCurrent, authorize);
  const { repository } = await resolve(deps, agentId, client);
  assertCurrent();
  const setScope = repository.setScope?.bind(repository);
  const setScopePort: BriefRepository["setScope"] = setScope
    ? async (scope, expected) => {
        await authorize();
        const snapshot = await setScope(scope, expected);
        assertCurrent();
        return snapshot;
      }
    : undefined;
  return {
    load: async () => {
      await authorize();
      const snapshot = await repository.load();
      assertCurrent();
      return snapshot;
    },
    save: async (brief, expected) => {
      await authorize();
      const snapshot = await repository.save(brief, expected);
      assertCurrent();
      return snapshot;
    },
    ...(setScopePort ? { setScope: setScopePort } : {}),
  };
}
