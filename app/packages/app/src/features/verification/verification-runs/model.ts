import { Buffer } from "buffer";
import { z } from "zod";
import {
  isEvidencePath,
  parseTestEvidence,
  type TestEvidence,
  type TestEvidenceRun,
  type TestEvidenceScope,
} from "@/features/verification/project-tests";
import type { LibraryArtifact } from "@/features/agent-session/artifacts-library";

export const MAX_RUNS_PER_SCOPE = 100;
export const MAX_RUNS = 500;
export const MAX_STORAGE_CHARS = 4 * 1024 * 1024;
export const MAX_RUN_REFS = 8;
export interface VerificationScope extends TestEvidenceScope {
  projectId: string;
}
export interface VerificationRun {
  scope: VerificationScope;
  run: TestEvidenceRun;
  result: TestEvidence | null;
  savedAt: string;
  conversationId: string | null;
  artifacts: LibraryArtifact[];
  /** Session projection only; never persisted as authority. */
  referencesUnavailable?: boolean;
}
export const verificationScopeKey = (scope: VerificationScope) =>
  JSON.stringify([scope.serverId, scope.projectId, scope.workspaceId, scope.cwd]);
export const verificationRunKey = (entry: VerificationRun) =>
  JSON.stringify([verificationScopeKey(entry.scope), entry.run.runId]);

const text = z.string().min(1).max(4096);
const date = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const file = {
  id: text,
  label: z.string().max(4096),
  path: text,
  mimeType: text,
  byteSize: z.number().nonnegative().optional(),
  capturedAt: z.number().finite().optional(),
};
const reference = z.object({
  serverId: text,
  serverName: z.string().max(4096),
  agentId: text,
  agentTitle: z.string().max(4096),
  projectId: text,
  projectName: z.string().max(4096),
  workspaceId: text,
  workspaceName: z.string().max(4096),
  cwd: text,
  archived: z.boolean(),
  key: text,
  mentionedAt: z.number().finite(),
  cursor: z.object({ epoch: text, seq: z.number().int().nonnegative() }),
  artifact: z.discriminatedUnion("kind", [
    z.object({ ...file, kind: z.literal("generated"), cwd: text, tier: z.literal("deliverable") }),
    z.object({ ...file, kind: z.literal("working"), cwd: text, tier: z.literal("working") }),
    z.object({ ...file, kind: z.literal("file") }),
    z.object({ ...file, kind: z.literal("recording") }),
    z.object({
      kind: z.literal("screenshot"),
      id: text,
      label: z.string().max(4096),
      capturedAt: z.number().finite().optional(),
    }),
  ]),
});
const entry = z.object({
  scope: z.object({ serverId: text, projectId: text, workspaceId: text, cwd: text }),
  run: z.object({ runId: z.string().regex(/^[a-f0-9]{32}$/), terminalId: text, path: text }),
  result: z.unknown(),
  savedAt: date,
  conversationId: text.nullable(),
  artifacts: z.array(z.unknown()).max(MAX_RUN_REFS),
});

/** Whitelist metadata again on both write and restore. No freshness, bytes or credentials survive. */
export function sanitizeVerificationRun(value: unknown): VerificationRun | null {
  const parsed = entry.safeParse(value);
  if (!parsed.success) return null;
  const row = parsed.data;
  if (!isEvidencePath(row.run.path, row.run.runId)) return null;
  let result: TestEvidence | null = null;
  try {
    if (row.result !== null)
      result = parseTestEvidence(Buffer.from(JSON.stringify(row.result)), row.run.runId);
  } catch {
    return null;
  }
  if (row.result !== null && !result) return null;
  const artifacts: LibraryArtifact[] = [];
  for (const candidate of row.artifacts) {
    const ref = reference.safeParse(candidate);
    if (!ref.success) continue;
    const item = ref.data;
    if (
      item.serverId !== row.scope.serverId ||
      item.projectId !== row.scope.projectId ||
      item.workspaceId !== row.scope.workspaceId ||
      item.cwd !== row.scope.cwd ||
      item.agentId !== row.conversationId
    )
      continue;
    if (
      (item.artifact.kind === "generated" || item.artifact.kind === "working") &&
      item.artifact.cwd !== row.scope.cwd
    )
      continue;
    if (!artifacts.some((old) => old.key === item.key)) artifacts.push(item);
  }
  return { ...row, result, artifacts };
}

export function boundVerificationRuns(rows: readonly VerificationRun[]): VerificationRun[] {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const bounded: VerificationRun[] = [];
  for (const row of [...rows].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))) {
    const key = verificationRunKey(row),
      scope = verificationScopeKey(row.scope);
    if (seen.has(key) || (counts.get(scope) ?? 0) >= MAX_RUNS_PER_SCOPE) continue;
    seen.add(key);
    counts.set(scope, (counts.get(scope) ?? 0) + 1);
    bounded.push(row);
    if (bounded.length >= MAX_RUNS) break;
  }
  while (JSON.stringify({ version: 1, entries: bounded }).length > MAX_STORAGE_CHARS) bounded.pop();
  return bounded;
}
