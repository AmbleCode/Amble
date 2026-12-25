import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOrchestrationSkills } from "../../../server/orchestration-skills/index.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import type { EngineeringWorkspaceAccess } from "../agent-engineering-session/index.js";
import type {
  WorkerAssignmentPacket,
  WorkerRetrievalCitation,
  WorkerRetrievalResult,
} from "../../retrieval/worker-retrieval/index.js";
import { createTaskContextService } from "../../agent-session/task-context/index.js";
import { createAgentEngineeringSources } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
function asKnowledgeResult(item: WorkerRetrievalCitation): WorkerRetrievalResult {
  return { ...item, channel: "knowledge" };
}
const packet: WorkerAssignmentPacket = {
  objective: "Fix reconnect",
  ownedArea: "transport",
  knownFiles: ["src/connect.ts"],
  decisions: [],
  evidenceNeeded: ["current reconnect rule"],
};
async function fixture() {
  const root = await createTempDir("amble-engineering-sources-", { cleanup: "manual" });
  roots.push(root);
  const workspace = path.join(root, "project");
  const targets = {
    sourceDir: path.join(root, "bundle"),
    agentsDir: path.join(root, "agents"),
    claudeDir: path.join(root, "claude"),
    codexDir: path.join(root, "codex"),
    installDirs: [path.join(root, "agents"), path.join(root, "claude")],
  };
  for (const folder of [
    targets.sourceDir,
    targets.agentsDir,
    targets.claudeDir,
    targets.codexDir,
    path.join(workspace, ".agents", "skills", "react"),
    path.join(workspace, "src"),
    path.join(workspace, "docs"),
    path.join(workspace, ".amble"),
    path.join(targets.codexDir, "react"),
  ])
    await mkdir(folder, { recursive: true });
  await writeFile(
    path.join(targets.codexDir, "react", "SKILL.md"),
    "---\nname: react\ndescription: React guidance\n---\nComputer conventions",
  );
  await writeFile(
    path.join(workspace, ".agents", "skills", "react", "SKILL.md"),
    "---\nname: react\ndescription: React project guidance\n---\nProject conventions",
  );
  await writeFile(
    path.join(workspace, "src", "connect.ts"),
    "// reconnect keeps current grants\nexport const reconnect = true;\n",
  );
  await writeFile(
    path.join(workspace, "docs", "transport.md"),
    "# Transport\nreconnect retains drafts\n",
  );
  const brief = {
    owner: "amble-project-brief",
    version: 1,
    recall: true,
    decisions: [],
    blockedConversations: [] as string[],
    documents: ["docs/transport.md"],
  };
  await writeFile(path.join(workspace, ".amble", "project-brief.json"), JSON.stringify(brief));
  const skills = createOrchestrationSkills(
    { get: () => ({ skills: { selection: { mode: "all" } } }) } as unknown as DaemonConfigStore,
    () => targets,
  );
  let allowed = true;
  let catalogAllowed = true;
  let policy: ReturnType<Parameters<typeof createAgentEngineeringSources>[0]["readPolicy"]>;
  const access: EngineeringWorkspaceAccess = {
    root: workspace,
    projectId: "p",
    workspaceId: "w",
    agentId: "a",
    current: () => allowed,
    authorize: async () => allowed,
  };
  const resolveProject = vi.fn(async (projectId: string) =>
    projectId === "p" ? { projectId: "p", projectName: "Project", rootPath: workspace } : undefined,
  );
  const adapter = createAgentEngineeringSources({
    skills,
    resolveProject,
    canReadCatalog: () => catalogAllowed,
    readPolicy: () => policy,
  });
  return {
    root: workspace,
    access,
    adapter,
    skills,
    resolveProject,
    brief,
    revoke: () => {
      allowed = false;
    },
    denyCatalog: () => {
      catalogAllowed = false;
    },
    setPolicy: (next: typeof policy) => {
      policy = next;
    },
  };
}
describe("real agent engineering source adapters", () => {
  it("composes the actual catalog with distinct computer/project identities and selected-only resolution", async () => {
    const { adapter, access, skills, resolveProject } = await fixture();
    const reads = vi.spyOn(skills, "readCatalog");
    const list = vi.spyOn(skills, "listCatalog");
    const metadata = await adapter.metadata(access);
    expect(metadata.map((item) => item.id)).toEqual(
      expect.arrayContaining(["computer:codex%3Areact", "project:p:agents%3Areact"]),
    );
    expect(reads).not.toHaveBeenCalled();
    const selected = await adapter.readSelected(access, ["project:p:agents%3Areact"]);
    expect(selected[0].content).toContain("Project conventions");
    expect(reads).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
    expect(resolveProject.mock.calls.every(([projectId]) => projectId === "p")).toBe(true);
    await expect(adapter.readSelected(access, ["project:other:agents%3Areact"])).rejects.toThrow(
      "TASK_CONTEXT_SOURCE_UNAVAILABLE",
    );
  });
  it("binds the real skill revision and flags unavailable companion context", async () => {
    const { adapter, access, root } = await fixture();
    const service = createTaskContextService({
      authorize: async () => {
        if (!access.current()) throw new Error("DENIED");
      },
      metadata: () => adapter.metadata(access),
      readSelected: (_scope, ids) => adapter.readSelected(access, ids),
    });
    const scope = { projectId: "p", workspaceId: "w", agentId: "a" };
    const plan = await service.prepare(scope, {
      objective: "React project",
      mode: "manual",
      selectedIds: ["project:p:agents%3Areact"],
      excludedIds: [],
    });
    await writeFile(
      path.join(root, ".agents", "skills", "react", "SKILL.md"),
      "---\nname: react\ndescription: React project guidance\n---\nChanged conventions",
    );
    await expect(service.assertPlanCurrent(scope, plan.id)).rejects.toThrow(
      "TASK_CONTEXT_PLAN_STALE",
    );
    await writeFile(
      path.join(root, ".agents", "skills", "react", "SKILL.md"),
      "---\nname: react\ndescription: React project guidance\n---\nRead [guide](references/guide.md)",
    );
    const selected = await adapter.readSelected(access, ["project:p:agents%3Areact"]);
    expect(selected[0].unavailable).toBe("TASK_CONTEXT_COMPANIONS_UNAVAILABLE");
    const missing = await service.prepare(scope, {
      objective: "React project",
      mode: "manual",
      selectedIds: ["project:p:agents%3Areact"],
      excludedIds: [],
    });
    expect(missing.selected).toEqual([]);
    expect(missing.excluded[0].reason).toContain("Open Skills");
    expect(missing.excluded[0].reason).not.toContain("references/guide.md");
  });
  it("uses real lexical/selected Knowledge sources and rejects changed exact citations", async () => {
    const { adapter, access, root } = await fixture();
    const lexical = await adapter.search.lexical(access, "reconnect", packet);
    expect(lexical).toContainEqual(
      expect.objectContaining({ path: "src/connect.ts", line: 1, revision: expect.any(String) }),
    );
    const knowledge = await adapter.search.knowledge(access, "reconnect", packet);
    expect(knowledge).toEqual([
      expect.objectContaining({
        path: "docs/transport.md",
        line: 2,
        text: "reconnect retains drafts",
      }),
    ]);
    await adapter.validate(access, knowledge.map(asKnowledgeResult));
    await writeFile(
      path.join(root, "docs", "transport.md"),
      "# Transport\nreconnect changed grants\n",
    );
    await expect(adapter.validate(access, knowledge.map(asKnowledgeResult))).rejects.toThrow(
      "WORKER_RETRIEVAL_SOURCE_CHANGED",
    );
    expect(adapter.search).not.toHaveProperty("semantic");
  });
  it("keeps source-policy, daemon.manage and revocation denials with their existing owners", async () => {
    const { adapter, access, denyCatalog, revoke, setPolicy } = await fixture();
    denyCatalog();
    await expect(adapter.metadata(access)).rejects.toThrow("TASK_CONTEXT_CATALOG_DENIED");
    setPolicy({
      maxBytes: 65536,
      authorizeEntry: async ({ relativePath }) => !relativePath.startsWith(".amble"),
      authorizeRead: async ({ relativePath }) => !relativePath.startsWith(".amble"),
      authorizeListing: async () => true,
    });
    await expect(adapter.search.knowledge(access, "reconnect", packet)).rejects.toMatchObject({
      code: "memory_unavailable",
    });
    revoke();
    await expect(adapter.search.lexical(access, "reconnect", packet)).rejects.toThrow(
      "AGENT_ENGINEERING_DENIED",
    );
  });
  it("reports Off and unresolved repository scope truthfully, including at egress", async () => {
    const { adapter, access, root, brief } = await fixture();
    const results = await adapter.search.knowledge(access, "reconnect", packet);
    brief.blockedConversations.push(access.agentId);
    await writeFile(path.join(root, ".amble", "project-brief.json"), JSON.stringify(brief));
    await expect(adapter.validate(access, results.map(asKnowledgeResult))).rejects.toMatchObject({
      code: "memory_off",
    });
    await writeFile(
      path.join(root, ".amble", "memory-scope.json"),
      JSON.stringify({ owner: "amble-memory-scope", version: 1, scope: "repository" }),
    );
    await expect(adapter.search.knowledge(access, "reconnect", packet)).rejects.toMatchObject({
      code: "repository_unavailable",
    });
  });
});
