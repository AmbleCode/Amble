import {
  ManagerScopeSchema,
  ManagerSelectedSourceSchema,
  type ManagerSelectedSource,
} from "@getpaseo/protocol/manager";
import {
  ManagerKnowledgeError,
  type ManagerKnowledgePorts,
  type ManagerKnowledgeRequest,
  type ManagerKnowledgeSelection,
  type ManagerKnowledgeSourceAuthority,
} from "./contracts.js";
import { MANAGER_KNOWLEDGE_LIMITS } from "./formats.js";

export interface ManagerKnowledgeAdmission {
  request: ManagerKnowledgeRequest;
  selection: ManagerKnowledgeSelection;
  sources: ManagerSelectedSource[];
  assertCurrent(): void;
  current(source?: ManagerKnowledgeSourceAuthority): Promise<void>;
}

export async function admitManagerKnowledge(
  ports: ManagerKnowledgePorts,
  request: ManagerKnowledgeRequest,
): Promise<ManagerKnowledgeAdmission> {
  if (request.signal?.aborted) throw new ManagerKnowledgeError("stale");
  if (
    !request.taskId ||
    !Number.isSafeInteger(request.proposalRevision) ||
    request.proposalRevision < 0 ||
    !Number.isSafeInteger(request.manifestRevision) ||
    request.manifestRevision < 0 ||
    !request.sourceIds.length ||
    request.sourceIds.length > MANAGER_KNOWLEDGE_LIMITS.sourcesPerPage ||
    new Set(request.sourceIds).size !== request.sourceIds.length
  )
    throw new ManagerKnowledgeError("unsupported");
  const fixed = { ...request, sourceIds: [...request.sourceIds] };
  const selection = await ports.captureSelection(fixed);
  const parsedScope = ManagerScopeSchema.safeParse(selection.scope);
  if (!parsedScope.success) throw new ManagerKnowledgeError("denied");
  const scope = parsedScope.data;
  const capturedHost = selection.hostId;
  const sources = fixed.sourceIds.map((id) => {
    const matches = selection.sources.filter((source) => source.id === id);
    if (matches.length !== 1) throw new ManagerKnowledgeError("denied");
    const parsedSource = ManagerSelectedSourceSchema.safeParse(matches[0]);
    if (!parsedSource.success) throw new ManagerKnowledgeError("denied");
    const source = parsedSource.data;
    if (
      scope.kind === "project" &&
      (source.projectId !== scope.projectId || source.hostId !== capturedHost)
    )
      throw new ManagerKnowledgeError("denied");
    return source;
  });
  const assertCurrent = () => {
    if (fixed.signal?.aborted) throw new ManagerKnowledgeError("stale");
    selection.assertCurrent();
    if (
      selection.manifestRevision !== fixed.manifestRevision ||
      selection.hostId !== capturedHost ||
      JSON.stringify(ManagerScopeSchema.parse(selection.scope)) !== JSON.stringify(scope)
    )
      throw new ManagerKnowledgeError("stale");
    for (const source of sources) {
      const current = selection.sources.filter((item) => item.id === source.id);
      if (
        current.length !== 1 ||
        JSON.stringify(ManagerSelectedSourceSchema.parse(current[0])) !== JSON.stringify(source)
      )
        throw new ManagerKnowledgeError("stale");
    }
  };
  const current = async (source?: ManagerKnowledgeSourceAuthority) => {
    assertCurrent();
    source?.assertCurrent();
    await selection.recheck();
    assertCurrent();
    source?.assertCurrent();
    if (source) {
      await source.recheck();
      assertCurrent();
      source.assertCurrent();
    }
  };
  await current();
  return { request: fixed, selection, sources, assertCurrent, current };
}
