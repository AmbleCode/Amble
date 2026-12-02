import { randomUUID } from "node:crypto";
import { buildSerializableConfig } from "../agent-projections.js";
import { parseStoredAgentRecord } from "../agent-storage.js";
import {
  resolveMcpCreateAgent,
  type CreateAgentCommandDependencies,
  type CreateAgentFromMcpInput,
} from "./create.js";

/** Persist an initial conversation without initializing a provider or sending its prompt. */
export async function stageQueuedAgentCommand(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromMcpInput,
) {
  const resolved = await resolveMcpCreateAgent(dependencies, input);
  input.assertCanRun?.();
  if (resolved.createdWorktree)
    throw new Error(
      "AGENT_MULTITASK_DISPATCH_INVALID: Prepare an isolated workspace before queueing this assignment.",
    );
  const id = randomUUID();
  if (await dependencies.agentStorage.get(id))
    throw new Error("AGENT_MULTITASK_DISPATCH_INVALID: Queued worker identity already exists.");
  input.assertCanRun?.();
  const now = new Date().toISOString();
  const record = parseStoredAgentRecord({
    id,
    provider: resolved.config.provider,
    cwd: resolved.config.cwd,
    workspaceId: resolved.createOptions.workspaceId,
    owner: resolved.createOptions.owner,
    labels: resolved.createOptions.labels ?? {},
    config: buildSerializableConfig(resolved.config),
    title: input.title,
    createdAt: now,
    updatedAt: now,
    lastStatus: "idle",
    persistence: null,
    lastUserMessageAt: null,
  });
  await dependencies.agentStorage.upsert(record);
  // The same awaited association boundary retains inspectable IDs on cancellation
  // or failed journal persistence. No provider exists at this point.
  await input.onCreated?.({ agentId: id, createdWorktree: null });
  input.assertCanRun?.();
  return record;
}
