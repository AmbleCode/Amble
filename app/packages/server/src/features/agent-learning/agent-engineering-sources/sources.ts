import type { EngineeringWorkspaceAccess } from "../agent-engineering-session/index.js";
import type {
  TaskContextCandidate,
  TaskContextMetadata,
} from "../../agent-session/task-context/index.js";
import type {
  WorkerAssignmentPacket,
  WorkerRetrievalCitation,
  WorkerRetrievalResult,
} from "../../retrieval/worker-retrieval/index.js";
import { WorkerRetrievalDependencyError } from "../../retrieval/worker-retrieval/index.js";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
  SkillCatalogItem,
} from "../../../server/orchestration-skills/index.js";
import {
  readExplorerFileBytes,
  searchWorkspaceFiles,
  type WorkspaceSearchOptions,
} from "../../../server/file-explorer/index.js";
import type {
  SemanticSearchAccess,
  SemanticSearchService,
} from "../../retrieval/semantic-search/index.js";
import { readSelectedKnowledge } from "./knowledge.js";

export interface AgentEngineeringSourcePorts {
  skills: Pick<OrchestrationSkills, "listCatalog" | "readCatalog">;
  resolveProject(projectId: string): Promise<SkillCatalogProject | undefined>;
  /** Current daemon.manage; catalog access never inherits workspace.read. */
  canReadCatalog(access: EngineeringWorkspaceAccess): boolean | Promise<boolean>;
  /** The session's existing policy; undefined has the existing full-Owner meaning. */
  readPolicy(access: EngineeringWorkspaceAccess): WorkspaceSearchOptions["readPolicy"];
  semantic?: {
    service: Pick<SemanticSearchService, "execute" | "assertResponseCurrent">;
    resolveAccess(access: EngineeringWorkspaceAccess): Promise<SemanticSearchAccess | null>;
  };
}
function fail(code: string): never {
  throw new Error(code);
}
const MAX_FILE = 64 * 1024;
const id = (item: SkillCatalogItem) =>
  item.scope === "project"
    ? `project:${encodeURIComponent(item.projectId!)}:${encodeURIComponent(item.id)}`
    : `computer:${encodeURIComponent(item.id)}`;
const metadata = (item: SkillCatalogItem): TaskContextMetadata => ({
  id: id(item),
  kind: "skill",
  title: item.name,
  description: item.description,
  revision: item.revision,
  scope: item.scope === "project" ? `project:${item.projectId}` : "computer",
  ...(!item.installed ? { manualOnly: true } : {}),
});
function companionReferences(content: string) {
  const links = [...content.matchAll(/\[[^\]]*\]\(([^\s)#]+)(?:#[^\s)]*)?\)/g)].map(
    (match) => match[1]!,
  );
  const paths = [
    ...content.matchAll(/(?:^|[\s`"'(])((?:references|scripts|assets)\/[\w./-]+)/g),
  ].map((match) => match[1]!);
  return [
    ...new Set(
      [...links, ...paths].filter(
        (file) => !/^(?:https?:|mailto:|#)/i.test(file) && file !== "SKILL.md",
      ),
    ),
  ];
}

/** Production adapters only: no registry, orchestrator, index, approval or writer. */
export function createAgentEngineeringSources(ports: AgentEngineeringSourcePorts) {
  async function authorize(access: EngineeringWorkspaceAccess) {
    if (!access.current() || !(await access.authorize()) || !access.current())
      fail("AGENT_ENGINEERING_DENIED");
  }
  async function list(access: EngineeringWorkspaceAccess) {
    await authorize(access);
    if (!(await ports.canReadCatalog(access))) fail("TASK_CONTEXT_CATALOG_DENIED");
    const project = await ports.resolveProject(access.projectId);
    if (!project || project.projectId !== access.projectId) fail("TASK_CONTEXT_SOURCE_UNAVAILABLE");
    const items = (await ports.skills.listCatalog([project])).filter(
      (item) => item.scope === "computer" || item.projectId === access.projectId,
    );
    if (items.length > 200) fail("TASK_CONTEXT_CATALOG_LIMIT");
    await authorize(access);
    if (!(await ports.canReadCatalog(access))) fail("TASK_CONTEXT_CATALOG_DENIED");
    return { project, items };
  }
  async function read(access: EngineeringWorkspaceAccess, path: string, maxBytes = MAX_FILE) {
    await authorize(access);
    const policy = ports.readPolicy(access);
    if (policy && !(await policy.authorizeRead({ root: access.root, relativePath: path })))
      fail("WORKER_RETRIEVAL_SOURCE_DENIED");
    const file = await readExplorerFileBytes({
      root: access.root,
      relativePath: path,
      maxBytes: Math.min(maxBytes, policy?.maxBytes ?? maxBytes),
    });
    if (file.kind !== "text" || !file.revision || file.bytes.length > maxBytes)
      fail("WORKER_RETRIEVAL_SOURCE_UNAVAILABLE");
    await authorize(access);
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(file.bytes),
      revision: file.revision,
    };
  }
  const knowledge = (access: EngineeringWorkspaceAccess) =>
    readSelectedKnowledge(access, (path, maxBytes) => read(access, path, maxBytes));
  async function lexical(
    access: EngineeringWorkspaceAccess,
    query: string,
    _packet: WorkerAssignmentPacket,
  ) {
    await authorize(access);
    const found = await searchWorkspaceFiles({
      cwd: access.root,
      query,
      mode: "text",
      limit: 30,
      readPolicy: ports.readPolicy(access),
    });
    await authorize(access);
    const files = new Map<string, Awaited<ReturnType<typeof read>>>();
    const results: WorkerRetrievalCitation[] = [];
    for (const match of found.results) {
      if (!match.line || results.length >= 30) continue;
      let file = files.get(match.path);
      if (!file) {
        file = await read(access, match.path);
        files.set(match.path, file);
      }
      const text = file.text.split(/\r?\n/)[match.line - 1];
      if (
        text === undefined ||
        text.length > 1600 ||
        !text.toLowerCase().includes(query.trim().toLowerCase())
      )
        continue;
      results.push({ path: match.path, line: match.line, revision: file.revision, text });
    }
    await authorize(access);
    return results;
  }
  async function selectedKnowledge(
    access: EngineeringWorkspaceAccess,
    query: string,
    _packet: WorkerAssignmentPacket,
  ) {
    const selection = await knowledge(access);
    const results: WorkerRetrievalCitation[] = [];
    for (const path of selection.documents) {
      let file: Awaited<ReturnType<typeof read>>;
      try {
        file = await read(access, path);
      } catch {
        await authorize(access);
        throw new WorkerRetrievalDependencyError("source_unavailable", path);
      }
      const lines = file.text.split(/\r?\n/);
      for (let index = 0; index < lines.length; index++) {
        const text = lines[index]!;
        if (text.length > 1600 || !text.toLowerCase().includes(query.trim().toLowerCase()))
          continue;
        results.push({ path, line: index + 1, revision: file.revision, text });
        if (results.length >= 30) break;
      }
      if (results.length >= 30) break;
    }
    await authorize(access);
    return results;
  }
  async function semantic(
    access: EngineeringWorkspaceAccess,
    query: string,
    _packet: WorkerAssignmentPacket,
  ) {
    if (!ports.semantic) throw new WorkerRetrievalDependencyError("semantic_unavailable");
    await authorize(access);
    const sourceAccess = await ports.semantic.resolveAccess(access);
    const response = await ports.semantic.service.execute(sourceAccess, {
      action: "search",
      query,
      limit: 12,
    });
    if (!response.enabled || response.code || !["ready", "partial"].includes(response.status))
      throw new WorkerRetrievalDependencyError("semantic_unavailable");
    await ports.semantic.service.assertResponseCurrent(sourceAccess, response);
    await authorize(access);
    return (response.results ?? [])
      .filter((item) => item.text.length <= 1600)
      .map(({ path, line, endLine, revision, text }) => ({ path, line, endLine, revision, text }));
  }
  return {
    async metadata(access: EngineeringWorkspaceAccess) {
      return (await list(access)).items.map(metadata);
    },
    async readSelected(
      access: EngineeringWorkspaceAccess,
      ids: string[],
    ): Promise<TaskContextCandidate[]> {
      if (ids.length > 24 || new Set(ids).size !== ids.length) fail("TASK_CONTEXT_REQUEST_INVALID");
      await authorize(access);
      if (!(await ports.canReadCatalog(access))) fail("TASK_CONTEXT_CATALOG_DENIED");
      const project = await ports.resolveProject(access.projectId);
      if (!project || project.projectId !== access.projectId)
        fail("TASK_CONTEXT_SOURCE_UNAVAILABLE");
      const results: TaskContextCandidate[] = [];
      for (const selectedId of ids) {
        const projectPrefix = `project:${encodeURIComponent(access.projectId)}:`;
        const projectScoped = selectedId.startsWith(projectPrefix);
        if (!projectScoped && !selectedId.startsWith("computer:"))
          fail("TASK_CONTEXT_SOURCE_UNAVAILABLE");
        const encodedId = selectedId.slice(
          projectScoped ? projectPrefix.length : "computer:".length,
        );
        let nativeId = "";
        try {
          nativeId = decodeURIComponent(encodedId);
        } catch {
          fail("TASK_CONTEXT_SOURCE_UNAVAILABLE");
        }
        if (!nativeId || encodeURIComponent(nativeId) !== encodedId)
          fail("TASK_CONTEXT_SOURCE_UNAVAILABLE");
        const detail = await ports.skills.readCatalog(
          nativeId,
          projectScoped ? project : undefined,
        );
        await authorize(access);
        if (!(await ports.canReadCatalog(access))) fail("TASK_CONTEXT_CATALOG_DENIED");
        if (
          !detail ||
          id(detail) !== selectedId ||
          (projectScoped && detail.projectId !== access.projectId)
        )
          fail("TASK_CONTEXT_SOURCE_UNAVAILABLE");
        const companions = companionReferences(detail.content);
        results.push({
          ...metadata(detail),
          content: detail.content,
          ...(companions.length ? { unavailable: "TASK_CONTEXT_COMPANIONS_UNAVAILABLE" } : {}),
        });
      }
      return results;
    },
    search: { lexical, knowledge: selectedKnowledge, ...(ports.semantic ? { semantic } : {}) },
    async validate(access: EngineeringWorkspaceAccess, results: readonly WorkerRetrievalResult[]) {
      await authorize(access);
      const selected = results.some((item) => item.channel === "knowledge")
        ? await knowledge(access)
        : null;
      const semanticResults = results.filter((item) => item.channel === "semantic");
      for (const item of results.filter((entry) => entry.channel !== "semantic")) {
        if (item.channel === "knowledge" && !selected!.documents.includes(item.path))
          fail("WORKER_RETRIEVAL_SOURCE_CHANGED");
        const file = await read(access, item.path);
        const text = file.text
          .split(/\r?\n/)
          .slice(item.line - 1, item.endLine ?? item.line)
          .join("\n");
        if (file.revision !== item.revision || text !== item.text)
          fail("WORKER_RETRIEVAL_SOURCE_CHANGED");
      }
      if (semanticResults.length) {
        if (!ports.semantic) fail("WORKER_RETRIEVAL_SEMANTIC_UNAVAILABLE");
        const sourceAccess = await ports.semantic.resolveAccess(access);
        for (let index = 0; index < semanticResults.length; index += 12) {
          const batch = semanticResults.slice(index, index + 12);
          const response = await ports.semantic.service.execute(sourceAccess, {
            action: "resolve",
            results: batch.map(({ path, line, endLine, revision }) => ({
              path,
              line,
              endLine: endLine ?? line,
              revision,
            })),
          });
          if (
            response.code ||
            response.results?.length !== batch.length ||
            batch.some(
              (item) =>
                !response.results!.some(
                  (fresh) =>
                    fresh.path === item.path &&
                    fresh.line === item.line &&
                    fresh.revision === item.revision &&
                    fresh.text === item.text,
                ),
            )
          )
            fail("WORKER_RETRIEVAL_SOURCE_CHANGED");
          await ports.semantic.service.assertResponseCurrent(sourceAccess, response);
        }
      }
      await authorize(access);
    },
  };
}
