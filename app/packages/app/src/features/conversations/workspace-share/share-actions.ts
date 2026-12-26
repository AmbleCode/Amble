import { useCallback, useEffect, useState } from "react";
import type { WorkspaceShareMode, WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { SHARE_DURATION_CHOICES, shareErrorCode, type ShareDurationChoice } from "./model";
import { sharesChanged, type useOwnerShares } from "./use-owner-shares";

type OwnerClient = ReturnType<typeof useOwnerShares>["client"];

export interface Inspection {
  code: string | null;
  /** The chat's permission mode now, named in the warning. */
  mode: string | null;
  lanOnly: boolean;
}

/** Asks the computer about the chat again whenever `revision` changes. */
function useInspection(
  client: OwnerClient,
  agentId: string,
  revision: string,
  onError: (code: string) => void,
): Inspection | null {
  const [inspection, setInspection] = useState<Inspection | null>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    void client.inspectWorkspaceShare(agentId).then(
      (result) => {
        if (current)
          setInspection({
            code: result.code,
            mode: result.mode ?? null,
            lanOnly: result.reachable.lan && !result.reachable.relay,
          });
        return undefined;
      },
      (error: unknown) => {
        if (current) onError(shareErrorCode(error));
      },
    );
    return () => {
      current = false;
    };
  }, [agentId, client, onError, revision]);
  return inspection;
}

/** The Owner's actions on this chat's share. */
export function useShareActions(
  client: OwnerClient,
  serverId: string,
  agentId: string,
  share: WorkspaceShareSummary | null,
) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // A failed action asks the computer again, so a changed chat is described afresh.
  const [attempt, setAttempt] = useState(0);
  const live = share !== null && share.state !== "ended";
  const inspection = useInspection(
    client,
    agentId,
    `${live}:${share?.state ?? ""}:${attempt}`,
    setFailure,
  );

  const act = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      setFailure(null);
      try {
        await work();
      } catch (error) {
        setFailure(shareErrorCode(error));
        setAttempt((value) => value + 1);
      } finally {
        setBusy(false);
        sharesChanged(serverId);
      }
    },
    [serverId],
  );

  const create = useCallback(
    (choice: { mode: WorkspaceShareMode; duration: ShareDurationChoice }) =>
      void act(async () => {
        // Pressing Create, with the list of what the link allows in view, is the Owner accepting
        // it; the computer still refuses without that acceptance.
        const durationMs = SHARE_DURATION_CHOICES.find((c) => c.value === choice.duration)?.ms;
        const created = await client!.createWorkspaceShare(agentId, true, {
          mode: choice.mode,
          durationMs,
        });
        setLink(created.invitation);
      }),
    [act, agentId, client],
  );
  const stop = useCallback(
    (target: WorkspaceShareSummary) =>
      void act(async () => {
        await client!.revokeWorkspaceShare(target.id);
        setLink(null);
      }),
    [act, client],
  );
  const renew = useCallback(
    (target: WorkspaceShareSummary) =>
      void act(async () => {
        await client!.renewWorkspaceShare(target.id);
      }),
    [act, client],
  );

  return { ready: Boolean(client), inspection, link, busy, failure, create, stop, renew };
}
