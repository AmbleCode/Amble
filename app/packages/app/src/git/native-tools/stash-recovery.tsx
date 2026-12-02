import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  GitToolsStashRecoveryCandidates,
  GitToolsStashRecovery,
} from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSessionStore } from "@/stores/session-store";
import { useGitReadRuntime } from "./use-read-runtime";
import type { GitReadPagerState } from "./read-pager";
import { GitReadStatus } from "./read-status";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import type { GitConfirmation } from "./operation-sheet";
import {
  nextStashRecoveryCursor,
  replaceStashRecoveryPage,
  stashRecoveryEligibility,
  stashRecoveryNotice,
} from "./stash-read-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
function useScanClock(expires: number | undefined, active: boolean) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!active || !expires) return;
    const remaining = expires - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setClock(Date.now()), Math.min(remaining + 1, 2147483647));
    return () => clearTimeout(timer);
  }, [active, expires]);
  return Math.max(clock, Date.now());
}
function RecoveryRow({
  candidate,
  page,
  recoverEnabled,
  recoverSupported,
  now,
  review,
  recover,
}: {
  candidate: GitToolsStashRecoveryCandidates["entries"][number];
  page: GitToolsStashRecoveryCandidates;
  recoverEnabled: boolean;
  recoverSupported: boolean;
  now: number;
  review?: (oid: string) => void;
  recover: (candidateId: string) => void;
}) {
  const copy = useGitToolsCopy();
  const open = useCallback(() => review?.(candidate.oid), [review, candidate.oid]);
  const restore = useCallback(
    () => recover(candidate.candidateId),
    [recover, candidate.candidateId],
  );
  const error = stashRecoveryEligibility(page, candidate.candidateId, now);
  return (
    <View style={styles.row} testID={`git-stash-candidate-${candidate.candidateId}`}>
      <View style={styles.rowBody}>
        <Text style={styles.name}>{candidate.subject ?? copy("Subject unavailable")}</Text>
        <Text style={styles.muted}>
          {candidate.oid.slice(0, 7)}
          {candidate.createdAt ? ` · ${candidate.createdAt}` : ""}
        </Text>
        {error ? <Text style={styles.muted}>{copy(error)}</Text> : null}
      </View>
      {review ? (
        <Button size="sm" variant="ghost" onPress={open}>
          {copy("Review stash")}
        </Button>
      ) : null}
      {recoverSupported ? (
        <Button
          size="sm"
          variant="outline"
          onPress={restore}
          disabled={!recoverEnabled || !!error}
          testID={`git-stash-recover-${candidate.candidateId}`}
        >
          {copy("Recover stash reference")}
        </Button>
      ) : null}
    </View>
  );
}
function RecoveryPage({
  page,
  state,
  connected,
  recoverySupported,
  recoverEnabled,
  now,
  review,
  recover,
  previous,
  next,
}: {
  page: GitToolsStashRecoveryCandidates;
  state: GitReadPagerState<GitToolsStashRecoveryCandidates>;
  connected: boolean;
  recoverySupported: boolean;
  recoverEnabled: boolean;
  now: number;
  review?: (oid: string) => void;
  recover: (candidateId: string) => void;
  previous: () => void;
  next: () => void;
}) {
  const copy = useGitToolsCopy();
  return (
    <View style={styles.root}>
      <Text style={[styles.muted, styles.stack]}>
        {copy("{{count}} recovery candidates on this page", { count: page.entries.length })}
      </Text>
      <Text style={[styles.muted, styles.stack]}>
        {copy(
          page.coverage === "complete"
            ? "The scan completed."
            : "This scan is partial. More retained objects may exist.",
        )}
        {copy(" {{count}} objects inspected.", { count: page.scannedCount })}
      </Text>
      {now >= page.expiresAtMs ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("This recovery scan expired. Inspect a fresh scan before recovering.")}
        </Text>
      ) : null}
      {!recoverySupported ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("This computer can inspect candidates but does not support stash recovery.")}
        </Text>
      ) : null}
      <ScrollView>
        {page.entries.map((candidate) => (
          <RecoveryRow
            key={candidate.candidateId}
            candidate={candidate}
            page={page}
            recoverEnabled={recoverEnabled}
            recoverSupported={recoverySupported}
            now={now}
            review={review}
            recover={recover}
          />
        ))}
        {!page.entries.length ? (
          <Text style={[styles.muted, styles.stack]}>
            {copy(
              page.coverage === "complete"
                ? "No recoverable stash objects were found in this scan."
                : "No candidates on this partial page. The scan is not complete.",
            )}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.header}>
        <Button
          variant="ghost"
          size="sm"
          onPress={previous}
          disabled={!state.canPrevious || state.pending || !connected}
        >
          {copy("Previous page")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onPress={next}
          disabled={!state.canNext || state.pending || !connected || now >= page.expiresAtMs}
        >
          {copy("Next page")}
        </Button>
      </View>
    </View>
  );
}

export function GitStashRecovery({
  serverId,
  workspaceId,
  snapshot,
  enabled,
  confirm,
  review,
  onBack,
}: {
  serverId: string;
  workspaceId: string;
  snapshot: GitToolsSnapshot;
  enabled: boolean;
  confirm: (confirmation: GitConfirmation) => void;
  review?: (oid: string) => void;
  onBack: () => void;
}) {
  const copy = useGitToolsCopy();
  const compact = useIsCompactFormFactor();
  const read = useCallback(
    (client: DaemonClient, cursor?: string) =>
      client.workspaceGitToolsStashRecoveryCandidates(workspaceId, {
        limit: 25,
        ...(cursor ? { cursor } : {}),
      }),
    [workspaceId],
  );
  const runtime = useGitReadRuntime<GitToolsStashRecoveryCandidates>({
    serverId,
    workspaceId,
    feature: "gitToolsStashRecoveryCandidates",
    queryKey: "stash-recovery",
    enabled: true,
    read,
    nextCursor: nextStashRecoveryCursor,
    mergePages: replaceStashRecoveryPage,
  });
  const recoverySupported = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.features?.gitToolsStashRecovery === true,
  );
  const page = runtime.state.page;
  const now = useScanClock(page?.expiresAtMs, runtime.active);
  const [receipt, setReceipt] = useState<{
    owner: typeof runtime.model;
    result: GitToolsStashRecovery;
  } | null>(null);
  const retry = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const next = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const previous = useCallback(() => {
    void runtime.model.previous();
  }, [runtime.model]);
  const receive = useCallback(
    (result: GitToolsStashRecovery) => {
      const current = runtime.model.getState();
      if (current.load === "loaded" && current.page === page)
        setReceipt({ owner: runtime.model, result });
    },
    [runtime.model, page],
  );
  const recover = useCallback(
    (candidateId: string) => {
      if (
        !page ||
        !enabled ||
        !recoverySupported ||
        runtime.state.load !== "loaded" ||
        stashRecoveryEligibility(page, candidateId, Date.now())
      )
        return;
      const candidate = page.entries.find((entry) => entry.candidateId === candidateId);
      if (!candidate) return;
      confirm({
        title: copy("Recover stash reference"),
        message: copy(
          "Store {{oid}} as a stash reference. This does not apply it, restore the index, or delete the source object.",
          { oid: candidate.oid.slice(0, 7) },
        ),
        operation: { kind: "stashRecover", candidateId, scanToken: page.scanToken, confirm: true },
        snapshot,
        receiveStashRecovery: receive,
        eligibility: {
          expiresAtMs: page.expiresAtMs,
          check: () => {
            const current = runtime.model.getState();
            if (current.load !== "loaded" || current.page !== page)
              return "This recovery scan changed or expired. Inspect a fresh scan before recovering.";
            if (
              useSessionStore.getState().sessions[serverId]?.serverInfo?.features
                ?.gitToolsStashRecovery !== true
            )
              return "This computer can inspect candidates but does not support stash recovery.";
            return stashRecoveryEligibility(page, candidateId, Date.now());
          },
          subscribe: (listener) => {
            const stopRead = runtime.model.subscribe(listener);
            const stopSession = useSessionStore.subscribe(listener);
            return () => {
              stopRead();
              stopSession();
            };
          },
        },
      });
    },
    [
      page,
      enabled,
      recoverySupported,
      runtime.state.load,
      runtime.model,
      serverId,
      confirm,
      snapshot,
      receive,
      copy,
    ],
  );
  const recoverEnabled =
    enabled && recoverySupported && runtime.state.load === "loaded" && !runtime.state.pending;
  return (
    <View style={styles.root} testID="git-stash-recovery">
      <View style={styles.header}>
        <Button variant="ghost" size={compact ? "md" : "sm"} onPress={onBack}>
          {copy("‹ Stashes")}
        </Button>
        <Button
          variant="outline"
          size={compact ? "md" : "sm"}
          onPress={retry}
          disabled={
            !runtime.connected || !runtime.supported || !runtime.authorized || runtime.state.pending
          }
        >
          {copy("Scan again")}
        </Button>
      </View>
      <Text style={[styles.muted, styles.stack]}>
        {copy(
          "Find retained stash objects and recover a reference. Recovery does not apply their changes.",
        )}
      </Text>
      <GitReadStatus state={runtime.state} retry={retry} />
      {receipt?.owner === runtime.model && page ? (
        <Text style={[styles.muted, styles.stack]} accessibilityLiveRegion="polite">
          {copy(stashRecoveryNotice(receipt.result))}
          {` · ${receipt.result.oid.slice(0, 7)}`}
        </Text>
      ) : null}
      {page ? (
        <RecoveryPage
          page={page}
          state={runtime.state}
          connected={runtime.connected}
          recoverySupported={recoverySupported}
          recoverEnabled={recoverEnabled}
          now={now}
          review={review}
          recover={recover}
          previous={previous}
          next={next}
        />
      ) : null}
    </View>
  );
}
