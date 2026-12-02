import { randomUUID } from "node:crypto";
import {
  AgentPublishError,
  GetPublishPreparationSchema,
  InspectPublishSchema,
  PreparePublishSchema,
  assertPublishAccess,
  type AgentPublishAccess,
  type AgentPublishOperations,
  type AgentPublishPreparation,
} from "./contracts.js";

interface PendingPreparation {
  owner: string;
  selection: string;
  expiresAt: number;
  promise: Promise<AgentPublishPreparation>;
}
const clone = <T>(value: T): T => structuredClone(value);
const ownerOf = (access: AgentPublishAccess) =>
  JSON.stringify([
    access.agentId,
    access.workspaceId,
    access.projectId,
    access.cwd,
    access.scopeId,
  ]);
function parse<T>(
  schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
  input: unknown,
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new AgentPublishError("AGENT_PUBLISH_INVALID");
  return parsed.data;
}

/** In-memory review information only. There is intentionally no execute/approve API. */
export function createAgentPublishService(options: {
  operations: AgentPublishOperations;
  now?: () => number;
  preparationTtlMs?: number;
  maxPreparations?: number;
}) {
  const now = options.now ?? Date.now;
  const ttl = Math.min(Math.max(options.preparationTtlMs ?? 15 * 60_000, 1), 15 * 60_000);
  const limit = Math.min(Math.max(options.maxPreparations ?? 64, 1), 64);
  const requests = new Map<string, PendingPreparation>();
  const preparations = new Map<string, { owner: string; value: AgentPublishPreparation }>();
  let disposed = false;
  let activeInspections = 0;
  async function inspectOwned(
    access: AgentPublishAccess,
    selection: Parameters<AgentPublishOperations["inspect"]>[1],
    signal?: AbortSignal,
  ) {
    if (activeInspections >= 2) throw new AgentPublishError("AGENT_PUBLISH_BUSY");
    activeInspections++;
    try {
      return await options.operations.inspect(access, selection, signal);
    } finally {
      activeInspections--;
    }
  }
  function requireAccess(access: AgentPublishAccess | null): AgentPublishAccess {
    if (disposed) throw new AgentPublishError("AGENT_PUBLISH_UNAVAILABLE");
    if (!access) throw new AgentPublishError("AGENT_PUBLISH_DENIED");
    return access;
  }
  function checkSize(value: unknown) {
    if (Buffer.byteLength(JSON.stringify(value)) > 128 * 1024)
      throw new AgentPublishError("AGENT_PUBLISH_LIMIT");
  }
  function prune() {
    for (const [key, record] of requests) if (record.expiresAt <= now()) requests.delete(key);
    for (const [key, record] of preparations)
      if (Date.parse(record.value.expiresAt) <= now()) preparations.delete(key);
  }
  return {
    async inspect(rawAccess: AgentPublishAccess | null, raw: unknown, signal?: AbortSignal) {
      const access = requireAccess(rawAccess);
      await assertPublishAccess(access, signal);
      const { selection } = parse(InspectPublishSchema, raw);
      const inspection = await inspectOwned(access, selection, signal);
      checkSize(inspection);
      await assertPublishAccess(access, signal);
      requireAccess(access);
      return clone({ workspaceId: access.workspaceId, projectId: access.projectId, inspection });
    },
    async prepare(
      rawAccess: AgentPublishAccess | null,
      raw: unknown,
      signal?: AbortSignal,
    ): Promise<AgentPublishPreparation> {
      const access = requireAccess(rawAccess);
      await assertPublishAccess(access, signal);
      const input = parse(PreparePublishSchema, raw);
      const owner = ownerOf(access);
      const key = JSON.stringify([owner, input.requestId]);
      prune();
      let record = requests.get(key);
      if (record && record.selection !== JSON.stringify(input.selection))
        throw new AgentPublishError("AGENT_PUBLISH_REQUEST_CONFLICT");
      if (!record) {
        if (
          requests.size >= limit ||
          [...requests.values()].filter((entry) => entry.owner === owner).length >= 16
        )
          throw new AgentPublishError("AGENT_PUBLISH_LIMIT");
        const promise = (async () => {
          const inspection = clone(await inspectOwned(access, input.selection, signal));
          await assertPublishAccess(access, signal);
          requireAccess(access);
          const created = now();
          const prepared: AgentPublishPreparation = {
            preparationId: randomUUID(),
            requestId: input.requestId,
            workspaceId: access.workspaceId,
            projectId: access.projectId,
            createdAt: new Date(created).toISOString(),
            expiresAt: new Date(created + ttl).toISOString(),
            status: "requires-owner-review",
            executable: false,
            code: "AGENT_PUBLISH_APPROVAL_UNAVAILABLE",
            selection: clone(input.selection),
            inspection,
            handoff: {
              surface: "publish",
              workspaceId: access.workspaceId,
              instruction:
                "Open Publish for this workspace, select these choices and review the fresh host check before the owner runs it. This preparation is not an approval or execution receipt.",
            },
          };
          checkSize(prepared);
          preparations.set(prepared.preparationId, { owner, value: prepared });
          const current = requests.get(key);
          if (current) current.expiresAt = created + ttl;
          return prepared;
        })();
        record = {
          owner,
          selection: JSON.stringify(input.selection),
          expiresAt: Infinity,
          promise,
        };
        requests.set(key, record);
        // Failed read-only preparations may be retried; no release command has run.
        void promise.catch(() => {
          if (requests.get(key)?.promise === promise) requests.delete(key);
        });
      }
      const prepared = await record.promise;
      await assertPublishAccess(access, signal);
      requireAccess(access);
      if (Date.parse(prepared.expiresAt) <= now())
        throw new AgentPublishError("AGENT_PUBLISH_PREPARATION_EXPIRED");
      return clone(prepared);
    },
    async get(
      rawAccess: AgentPublishAccess | null,
      raw: unknown,
      signal?: AbortSignal,
    ): Promise<AgentPublishPreparation> {
      const access = requireAccess(rawAccess);
      await assertPublishAccess(access, signal);
      const { preparationId } = parse(GetPublishPreparationSchema, raw);
      const stored = preparations.get(preparationId);
      if (!stored || stored.owner !== ownerOf(access))
        throw new AgentPublishError("AGENT_PUBLISH_PREPARATION_MISSING");
      if (Date.parse(stored.value.expiresAt) <= now())
        throw new AgentPublishError("AGENT_PUBLISH_PREPARATION_EXPIRED");
      await assertPublishAccess(access, signal);
      requireAccess(access);
      if (Date.parse(stored.value.expiresAt) <= now())
        throw new AgentPublishError("AGENT_PUBLISH_PREPARATION_EXPIRED");
      return clone(stored.value);
    },
    dispose() {
      disposed = true;
      requests.clear();
      preparations.clear();
    },
  };
}
export type AgentPublishService = ReturnType<typeof createAgentPublishService>;
