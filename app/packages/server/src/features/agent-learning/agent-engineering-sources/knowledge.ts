import { MEMORY_SCOPE_OWNERS } from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import { BriefSchema } from "@getpaseo/protocol/project-memory";
import { readProjectData } from "@getpaseo/protocol/project-data-folder";
import type { EngineeringWorkspaceAccess } from "../agent-engineering-session/index.js";
import { WorkerRetrievalDependencyError } from "../../retrieval/worker-retrieval/index.js";

const scopeSchema = z.strictObject({
  owner: z.enum(MEMORY_SCOPE_OWNERS),
  version: z.literal(1),
  scope: z.enum(["worktree", "repository", "off"]),
});
type Read = (path: string, maxBytes: number) => Promise<{ text: string; revision: string }>;
/** Canonical Memory brief contract, read through the existing project gateway. No writer. */
export async function readSelectedKnowledge(access: EngineeringWorkspaceAccess, read: Read) {
  let scope: z.infer<typeof scopeSchema>["scope"] = "worktree";
  let scopeRevision: string | null = null;
  try {
    const preference = await readProjectData("memory-scope.json", (path) => read(path, 4096));
    scope = scopeSchema.parse(JSON.parse(preference.text)).scope;
    scopeRevision = preference.revision;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      throw new WorkerRetrievalDependencyError("memory_unavailable");
  }
  if (scope === "off") throw new WorkerRetrievalDependencyError("memory_off");
  // Repository decisions need the canonical common-dir root; never silently use a local substitute.
  if (scope === "repository") throw new WorkerRetrievalDependencyError("repository_unavailable");
  let raw: Awaited<ReturnType<Read>>;
  try {
    raw = await readProjectData("project-brief.json", (path) => read(path, 128 * 1024));
  } catch {
    throw new WorkerRetrievalDependencyError("memory_unavailable");
  }
  let brief: z.infer<typeof BriefSchema>;
  try {
    brief = BriefSchema.parse(JSON.parse(raw.text));
  } catch {
    throw new WorkerRetrievalDependencyError("memory_unavailable");
  }
  if (!brief.recall || brief.blockedConversations.includes(access.agentId))
    throw new WorkerRetrievalDependencyError("memory_off");
  return { documents: brief.documents, revision: raw.revision, scopeRevision, scope };
}
