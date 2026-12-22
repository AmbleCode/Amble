import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  readTestEvidence,
  removeTestEvidence,
  type TestEvidence,
  type TestEvidenceRun,
  type TestEvidenceScope,
} from "@/features/verification/project-tests";
import type { LibraryArtifact } from "@/features/agent-session/artifacts-library";
import type { VerificationRunJournal } from "./persistence";
import type { VerificationRun, VerificationScope } from "./model";
import { sanitizeVerificationRun } from "./model";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";

// A Windows host names one folder with either slash, so paths are compared, not spelled.
const samePath = (left: string, right: string) =>
  normalizeWorkspacePath(left) === normalizeWorkspacePath(right);

export type VerificationClient = Pick<
  DaemonClient,
  | "fetchWorkspaces"
  | "getCheckoutStatus"
  | "fetchAgent"
  | "fetchAgentHistory"
  | "fetchAgentTimeline"
  | "readFile"
  | "deleteFileEntry"
  | "listTerminals"
  | "createTerminal"
>;
export function verificationClient(value: unknown): VerificationClient | null {
  const client = value as Partial<VerificationClient> | null;
  return client &&
    [
      "fetchWorkspaces",
      "getCheckoutStatus",
      "fetchAgent",
      "fetchAgentHistory",
      "fetchAgentTimeline",
      "readFile",
      "deleteFileEntry",
      "listTerminals",
    ].every((key) => typeof client[key as keyof VerificationClient] === "function")
    ? (client as VerificationClient)
    : null;
}

/** Current host replies, never a cached name or pairing, authorize a restored scope. */
export async function authorizeVerificationScope(
  client: VerificationClient,
  scope: TestEvidenceScope & { projectId?: string },
  current: () => boolean,
): Promise<VerificationScope> {
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (let pageNumber = 0; pageNumber < 20 && current(); pageNumber++) {
    const page = await client.fetchWorkspaces({
      ...(scope.projectId ? { filter: { projectId: scope.projectId } } : {}),
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    if (!current()) throw new Error("VERIFICATION_RUNS_RETIRED");
    const found = page.entries.find(
      (item) =>
        item.id === scope.workspaceId &&
        samePath(item.workspaceDirectory, scope.cwd) &&
        (!scope.projectId || item.projectId === scope.projectId),
    );
    if (found?.projectId) {
      const status = await client.getCheckoutStatus(scope.cwd);
      if (!current()) throw new Error("VERIFICATION_RUNS_RETIRED");
      if (status.error) throw new Error("VERIFICATION_RUNS_ACCESS_DENIED");
      return {
        serverId: scope.serverId,
        cwd: scope.cwd,
        workspaceId: scope.workspaceId,
        projectId: found.projectId,
      };
    }
    if (!page.pageInfo.hasMore) throw new Error("VERIFICATION_RUNS_ACCESS_DENIED");
    const next = page.pageInfo.nextCursor;
    if (!next || seen.has(next)) break;
    seen.add(next);
    cursor = next;
  }
  throw new Error("VERIFICATION_RUNS_UNAVAILABLE");
}

export async function authorizeVerificationConversation(
  client: VerificationClient,
  scope: VerificationScope,
  agentId: string,
  current: () => boolean,
): Promise<void> {
  await authorizeVerificationScope(client, scope, current);
  const detail = await client.fetchAgent(agentId);
  if (
    !current() ||
    !detail ||
    detail.agent.id !== agentId ||
    !samePath(detail.agent.cwd, scope.cwd) ||
    detail.agent.workspaceId !== scope.workspaceId
  )
    throw new Error("VERIFICATION_RUNS_REFERENCE_UNAVAILABLE");
  await authorizeVerificationScope(client, scope, current);
}

export async function rememberVerificationStart(input: {
  client: unknown;
  scope: TestEvidenceScope;
  run: TestEvidenceRun;
  journal: VerificationRunJournal;
  current: () => boolean;
}): Promise<boolean> {
  const client = verificationClient(input.client);
  if (!client) return false;
  try {
    const scope = await authorizeVerificationScope(client, input.scope, input.current);
    return input.journal.save(
      {
        scope,
        run: input.run,
        result: null,
        savedAt: new Date().toISOString(),
        conversationId: null,
        artifacts: [],
      },
      input.current,
    );
  } catch {
    return false;
  }
}

/** Receipt deletion is ordered after durable acknowledgement and a fresh scope authorization. */
export async function retainVerificationReceipt(input: {
  client: VerificationClient;
  scope: VerificationScope;
  run: TestEvidenceRun;
  result: TestEvidence;
  journal: VerificationRunJournal;
  current: () => boolean;
}): Promise<boolean> {
  const { client, scope, run, result, journal, current } = input;
  if (!current()) return false;
  if (await journal.isForgotten(scope, run.runId)) return true;
  await authorizeVerificationScope(client, scope, current);
  const saved = await journal.saveReceipt(
    { scope, run, result, savedAt: new Date().toISOString() },
    current,
  );
  if (saved && current() && result.finishedAt) {
    try {
      await removeTestEvidence(client, scope.cwd, run);
    } catch {
      /* Saved history survives; exact receipt cleanup can be retried. */
    }
  }
  return saved;
}

export async function collectPendingVerificationRuns(input: {
  client: VerificationClient;
  scope: VerificationScope;
  journal: VerificationRunJournal;
  latestRunId?: string;
  current: () => boolean;
}): Promise<boolean> {
  let saved = true;
  const pending = (await input.journal.read(input.scope))
    .filter((row) => !row.result?.finishedAt && row.run.runId !== input.latestRunId)
    .slice(0, 32);
  for (const row of pending) {
    if (!input.current()) return false;
    const result = await readTestEvidence(input.client, input.scope.cwd, row.run);
    if (result && input.current())
      saved = (await retainVerificationReceipt({ ...input, run: row.run, result })) && saved;
  }
  return saved;
}

export async function linkVerificationReferences(input: {
  client: VerificationClient;
  row: VerificationRun;
  conversationId: string;
  artifacts: readonly LibraryArtifact[];
  journal: VerificationRunJournal;
  current: () => boolean;
}): Promise<boolean> {
  await authorizeVerificationConversation(
    input.client,
    input.row.scope,
    input.conversationId,
    input.current,
  );
  if (input.artifacts.length > 8) return false;
  const linked = sanitizeVerificationRun({
    ...input.row,
    conversationId: input.conversationId,
    artifacts: [...input.artifacts],
  });
  if (!linked || linked.artifacts.length !== input.artifacts.length) return false;
  return input.journal.saveReferences(linked, input.current);
}

/** Do not render saved reference labels until their exact source conversation is authorized now. */
export async function readAuthorizedVerificationRuns(
  client: VerificationClient,
  scope: VerificationScope,
  journal: VerificationRunJournal,
  current: () => boolean,
): Promise<VerificationRun[]> {
  const rows = await journal.read(scope);
  const allowed = new Map<string, boolean>();
  for (const row of rows) {
    if (!current()) throw new Error("VERIFICATION_RUNS_RETIRED");
    if (!row.conversationId || allowed.has(row.conversationId)) continue;
    try {
      const detail = await client.fetchAgent(row.conversationId);
      allowed.set(
        row.conversationId,
        Boolean(
          detail &&
          detail.agent.id === row.conversationId &&
          detail.agent.workspaceId === scope.workspaceId &&
          samePath(detail.agent.cwd, scope.cwd),
        ),
      );
    } catch {
      allowed.set(row.conversationId, false);
    }
  }
  await authorizeVerificationScope(client, scope, current);
  return rows.map((row) =>
    row.conversationId && !allowed.get(row.conversationId)
      ? Object.assign({}, row, {
          conversationId: null,
          artifacts: [],
          referencesUnavailable: true,
        })
      : row,
  );
}
