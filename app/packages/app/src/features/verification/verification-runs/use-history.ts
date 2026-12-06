import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import type { LibraryArtifact } from "@/features/agent-session/artifacts-library";
import type {
  TestEvidence,
  TestEvidenceRun,
  TestEvidenceScope,
} from "@/features/verification/project-tests";
import {
  authorizeVerificationConversation,
  authorizeVerificationScope,
  collectPendingVerificationRuns,
  linkVerificationReferences,
  readAuthorizedVerificationRuns,
  retainVerificationReceipt,
  verificationClient,
} from "./controller";
import { verificationRunJournal } from "./local";
import type { VerificationRun, VerificationScope } from "./model";
import type { VerificationRunJournal } from "./persistence";

export interface VerificationHistoryContext {
  projectId?: string;
  authorityRevision?: string | number;
  access?: "allowed" | "denied" | "offline";
  isCurrentAuthority?: () => boolean;
  conversationId?: string;
  artifacts?: readonly LibraryArtifact[];
}
interface HistorySnapshot {
  owner: object | null;
  status: "checking" | "ready" | "unavailable" | "denied";
  scope: VerificationScope | null;
  entries: VerificationRun[];
  saveFailed: boolean;
}

export function useVerificationRunHistory(
  value: unknown,
  scope: TestEvidenceScope,
  visible: boolean,
  context?: VerificationHistoryContext,
  latestPendingRunId?: string,
  journal: VerificationRunJournal = verificationRunJournal,
) {
  const client = verificationClient(value);
  const [accountRevision, setAccountRevision] = useState(0);
  const accountGeneration = getAccountSessionGeneration();
  const scopeIdentity = JSON.stringify([
    scope.serverId,
    scope.workspaceId,
    scope.cwd,
    context?.projectId,
  ]);
  const owner = useMemo(
    () => ({
      value,
      scopeIdentity,
      visible,
      authorityRevision: context?.authorityRevision,
      isCurrentAuthority: context?.isCurrentAuthority,
      access: context?.access,
      conversationId: context?.conversationId,
      accountRevision,
      accountGeneration,
      journal,
    }),
    [
      value,
      scopeIdentity,
      visible,
      context?.authorityRevision,
      context?.isCurrentAuthority,
      context?.access,
      context?.conversationId,
      accountRevision,
      accountGeneration,
      journal,
    ],
  );
  const active = useRef<object | null>(null);
  const requests = useRef(0);
  active.current = owner;
  // The epoch fences account changes without requiring an account for local work.
  const current = useCallback(
    () =>
      active.current === owner &&
      visible &&
      getAccountSessionGeneration() === accountGeneration &&
      context?.access !== "denied" &&
      context?.access !== "offline" &&
      (context?.isCurrentAuthority?.() ?? true),
    [owner, visible, accountGeneration, context?.access, context?.isCurrentAuthority],
  );
  const scoped = useMemo(
    () => ({
      serverId: scope.serverId,
      workspaceId: scope.workspaceId,
      cwd: scope.cwd,
      ...(context?.projectId ? { projectId: context.projectId } : {}),
    }),
    [scope.serverId, scope.workspaceId, scope.cwd, context?.projectId],
  );
  const [snapshot, setSnapshot] = useState<HistorySnapshot>({
    owner: null,
    status: "checking",
    scope: null,
    entries: [],
    saveFailed: false,
  });
  const [selection, setSelection] = useState<{ owner: object; runId: string | null } | null>(null);
  const selectedId = selection?.owner === owner ? selection.runId : null;
  useEffect(
    () =>
      subscribeAccountSession(() => {
        active.current = null;
        setAccountRevision((revision) => revision + 1);
      }),
    [],
  );
  const refresh = useCallback(async () => {
    if (!client || !current()) return;
    let request = ++requests.current;
    const accepted = () => current() && request === requests.current;
    setSnapshot({ owner, status: "checking", scope: null, entries: [], saveFailed: false });
    try {
      const authorized = await authorizeVerificationScope(client, scoped, current);
      const saved = await collectPendingVerificationRuns({
        client,
        scope: authorized,
        journal,
        latestRunId: latestPendingRunId,
        current,
      });
      if (!current()) return;
      // Publication order begins after owned mutations, immediately before reading the displayed rows.
      request = ++requests.current;
      const entries = await readAuthorizedVerificationRuns(client, authorized, journal, current);
      if (accepted())
        setSnapshot({ owner, status: "ready", scope: authorized, entries, saveFailed: !saved });
    } catch (error) {
      if (!accepted()) return;
      // Denial retires the visible projection. Only an explicit Forget may mutate saved history.
      if (accepted())
        setSnapshot({
          owner,
          status:
            error instanceof Error && error.message === "VERIFICATION_RUNS_ACCESS_DENIED"
              ? "denied"
              : "unavailable",
          scope: null,
          entries: [],
          saveFailed: false,
        });
    }
  }, [client, current, owner, scoped, journal, latestPendingRunId]);
  useEffect(() => {
    active.current = owner;
    if (visible && client) void refresh();
    return () => {
      if (active.current === owner) active.current = null;
    };
  }, [owner, visible, client, refresh]);
  const capture = useCallback(
    async (run: TestEvidenceRun, result: TestEvidence): Promise<boolean> => {
      if (!client || !current()) return false;
      let request = ++requests.current;
      const accepted = () => current() && request === requests.current;
      try {
        const authorized = await authorizeVerificationScope(client, scoped, current);
        const saved = await retainVerificationReceipt({
          client,
          scope: authorized,
          run,
          result,
          journal,
          current,
        });
        if (!current()) return saved;
        request = ++requests.current;
        const entries = await readAuthorizedVerificationRuns(client, authorized, journal, current);
        if (accepted())
          setSnapshot({ owner, status: "ready", scope: authorized, entries, saveFailed: !saved });
        return saved;
      } catch {
        if (accepted())
          setSnapshot({ owner, status: "unavailable", scope: null, entries: [], saveFailed: true });
        return false;
      }
    },
    [client, current, scoped, journal, owner],
  );
  const entries =
    snapshot.owner === owner && visible && client && current() ? snapshot.entries : [];
  const authorizedScope = snapshot.owner === owner && current() ? snapshot.scope : null;
  const selected = entries.find((row) => row.run.runId === selectedId) ?? null;
  const select = useCallback(
    (runId: string | null) => {
      if (current()) setSelection({ owner, runId });
    },
    [current, owner],
  );
  const forget = useCallback(
    async (row: VerificationRun) => {
      if (!client || !current()) return false;
      try {
        await authorizeVerificationScope(client, row.scope, current);
        const forgotten = await journal.forget(row.scope, row.run.runId, current);
        if (forgotten && current()) {
          select(null);
          await refresh();
        }
        return forgotten;
      } catch {
        return false;
      }
    },
    [client, current, journal, select, refresh],
  );
  const authorizeReference = useCallback(
    async (row: VerificationRun) => {
      if (!client || !current() || !row.conversationId)
        throw new Error("VERIFICATION_RUNS_REFERENCE_UNAVAILABLE");
      await authorizeVerificationConversation(client, row.scope, row.conversationId, current);
    },
    [client, current],
  );
  const link = useCallback(
    async (row: VerificationRun, ids: readonly string[]) => {
      if (!client || !current() || !context?.conversationId) return false;
      const refs = [
        ...new Map(
          (context.artifacts ?? [])
            .filter((ref) => ids.includes(ref.artifact.id) && ref.cursor)
            .map((ref) => [ref.artifact.id, ref]),
        ).values(),
      ];
      // A draft image or unloaded canonical row is not fabricated into a saved reference.
      if (ids.length && refs.length !== new Set(ids).size) return false;
      try {
        const saved = await linkVerificationReferences({
          client,
          row,
          conversationId: context.conversationId,
          artifacts: refs,
          journal,
          current,
        });
        if (saved && current()) await refresh();
        return saved;
      } catch {
        return false;
      }
    },
    [client, current, context?.conversationId, context?.artifacts, journal, refresh],
  );
  return {
    entries,
    selected,
    select,
    refresh,
    capture,
    forget,
    link,
    authorizeReference,
    current,
    client,
    selectedId,
    scope: authorizedScope,
    owner,
    status:
      value === null || context?.access === "offline"
        ? ("offline" as const)
        : context?.access === "denied" ||
            (context?.isCurrentAuthority && !context.isCurrentAuthority())
          ? ("denied" as const)
          : !client
            ? ("unavailable" as const)
            : snapshot.owner === owner
              ? snapshot.status
              : ("checking" as const),
    saveFailed: snapshot.owner === owner && snapshot.saveFailed,
    canLink: Boolean(context?.conversationId),
  };
}
