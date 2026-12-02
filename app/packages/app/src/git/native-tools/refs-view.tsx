import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  GitToolsOperation,
  GitToolsRefDetails,
  GitToolsRefsDetails,
  GitToolsSnapshot,
} from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSessionStore } from "@/stores/session-store";
import { BranchRow } from "./branch-row";
import type { OpenOperation } from "./management";
import type { GitToolsGuard } from "./model";
import { GitRefFacts } from "./refs-facts";
import { legacyGitNameAllowed } from "./refs-actions";
import { selectGitRef } from "./refs-selection";
import { GitTrackingSheet, type GitTrackingRequest } from "./tracking-sheet";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { GitRefQueryField } from "./ref-query-field";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

const nextCursor = (page: GitToolsRefsDetails) => page.nextCursor;
type Execute = (operation: GitToolsOperation, guard?: GitToolsGuard) => Promise<boolean>;
interface RefRowsProps {
  mode: "branches" | "tags";
  enabled: boolean;
  open: OpenOperation;
  compare?: (ref: string) => void;
  rewrite?: () => void;
  tracking?: (ref: string) => void;
}
function RefRow({
  row,
  enabled,
  open,
  compare,
  rewrite,
  tracking,
}: Omit<RefRowsProps, "mode"> & { row: GitToolsRefDetails }) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const shortName = row.ref.replace(/^refs\/(heads|remotes|tags)\//u, "");
  const nameAllowed = legacyGitNameAllowed(shortName);
  const branch = useMemo(
    () => ({
      name: shortName,
      oid: row.oid,
      remote: row.kind === "remote",
      current: row.occupancy.current,
      checkedOutElsewhere: row.occupancy.elsewhere,
    }),
    [shortName, row],
  );
  const configure = useCallback(() => tracking?.(row.ref), [tracking, row.ref]);
  const remove = useCallback(() => open("tagDelete", { name: shortName }), [open, shortName]);
  if (row.kind === "tag")
    return (
      <View style={styles.row} testID={`git-ref-${row.ref}`}>
        <View style={styles.rowBody}>
          <Text style={styles.name}>{shortName}</Text>
          <GitRefFacts row={row} />
          {!nameAllowed ? (
            <Text style={styles.muted}>
              {copy("Name-based actions are unavailable for this reference name.")}
            </Text>
          ) : null}
        </View>
        <Button size={size} variant="ghost" onPress={remove} disabled={!enabled || !nameAllowed}>
          {copy("Delete…")}
        </Button>
      </View>
    );
  return (
    <BranchRow
      branch={branch}
      metadata={row}
      open={open}
      enabled={enabled}
      compare={row.commitOid ? compare : undefined}
      rewrite={rewrite}
      tracking={row.kind === "local" && tracking ? configure : undefined}
    />
  );
}
function RefRows({ page, mode, ...props }: RefRowsProps & { page: GitToolsRefsDetails }) {
  const copy = useGitToolsCopy();
  const rows = page.rows.filter((row) =>
    mode === "tags" ? row.kind === "tag" : row.kind !== "tag",
  );
  return (
    <ScrollView style={styles.root}>
      <Text style={[styles.muted, styles.stack]}>
        {copy("{{count}} references on this page; {{total}} in this observation", {
          count: page.rows.length,
          total: page.totalCount,
        })}
      </Text>
      {page.base.oid ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy("Compared with {{ref}} at {{oid}}", {
            ref: page.base.ref ?? "HEAD",
            oid: page.base.oid.slice(0, 7),
          })}
        </Text>
      ) : null}
      {rows.map((row) => (
        <RefRow key={row.ref} row={row} {...props} />
      ))}
      {!rows.length ? (
        <Text style={[styles.muted, styles.stack]}>
          {copy(
            mode === "tags"
              ? "No tags on this reference page."
              : "No branches on this reference page.",
          )}
        </Text>
      ) : null}
    </ScrollView>
  );
}
export function GitRefsView({
  serverId,
  workspaceId,
  snapshot,
  execute,
  notice,
  ...rows
}: RefRowsProps & {
  serverId: string;
  workspaceId: string;
  snapshot: GitToolsSnapshot;
  execute?: Execute;
  notice?: string | null;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [base, setBase] = useState<string | null>(null);
  const read = useCallback(
    (client: DaemonClient, cursor?: string) =>
      client.workspaceGitToolsRefsDetails(workspaceId, {
        ...(base === null ? {} : { base }),
        limit: 100,
        ...(cursor ? { cursor } : {}),
      }),
    [workspaceId, base],
  );
  const runtime = useGitReadRuntime({
    serverId,
    workspaceId,
    feature: "gitToolsRefsDetails",
    queryKey: JSON.stringify(["refs-details", base]),
    // A delivered snapshot is also the repository owner's explicit refresh event.
    // HEAD or the token alone cannot represent a same-state error retry.
    refreshGeneration: snapshot,
    enabled: true,
    read,
    nextCursor,
  });
  const trackingSupported = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.features?.gitToolsBranchTracking === true,
  );
  const [request, setRequest] = useState<{
    owner: typeof runtime.model;
    review: GitTrackingRequest;
  } | null>(null);
  const page = runtime.state.page;
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const next = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const previous = useCallback(() => {
    void runtime.model.previous();
  }, [runtime.model]);
  const configure = useCallback(
    (ref: string) => {
      if (!page || !rows.enabled || !trackingSupported || runtime.state.load !== "loaded") return;
      const branch = selectGitRef(JSON.stringify([serverId, workspaceId]), page, ref);
      if (branch) setRequest({ owner: runtime.model, review: { page, branch, snapshot } });
    },
    [
      page,
      rows.enabled,
      trackingSupported,
      runtime.state.load,
      runtime.model,
      serverId,
      workspaceId,
      snapshot,
    ],
  );
  const close = useCallback(
    () => setRequest((current) => (current === request ? null : current)),
    [request],
  );
  const check = useCallback(() => {
    const current = runtime.model.getState();
    return (
      request?.owner === runtime.model &&
      current.load === "loaded" &&
      current.page?.refsToken === request.review.page.refsToken &&
      useSessionStore.getState().sessions[serverId]?.serverInfo?.features
        ?.gitToolsBranchTracking === true
    );
  }, [request, runtime.model, serverId]);
  const submit = useCallback(
    async (operation: GitToolsOperation, guard: GitToolsGuard) => {
      if (!execute || !check()) return false;
      const completed = await execute(operation, guard);
      if (completed && check()) void runtime.model.refresh();
      return completed;
    },
    [execute, check, runtime.model],
  );
  return (
    <View style={styles.root} testID={`git-refs-${rows.mode}`}>
      <GitRefQueryField
        kind="refsDetails"
        initialRef={base ?? "HEAD"}
        pending={runtime.state.pending}
        available={runtime.connected && runtime.authorized}
        onSubmit={setBase}
      />
      <GitReadStatus state={runtime.state} retry={refresh} />
      {page ? (
        <RefRows
          {...rows}
          page={page}
          enabled={rows.enabled && runtime.state.load === "loaded"}
          tracking={trackingSupported && execute ? configure : undefined}
        />
      ) : null}
      <View style={styles.header}>
        <Button
          size={size}
          variant="ghost"
          onPress={previous}
          disabled={!runtime.state.canPrevious || runtime.state.pending}
        >
          {copy("Previous page")}
        </Button>
        <Button
          size={size}
          variant="outline"
          onPress={next}
          disabled={!runtime.state.canNext || runtime.state.pending}
        >
          {copy("Next page")}
        </Button>
        <Button
          size={size}
          variant="ghost"
          onPress={refresh}
          disabled={!runtime.connected || runtime.state.pending}
        >
          {copy("Refresh")}
        </Button>
      </View>
      {request?.owner === runtime.model && page ? (
        <GitTrackingSheet
          request={request.review}
          page={page}
          visible={runtime.active}
          enabled={rows.enabled && runtime.connected && trackingSupported}
          check={check}
          execute={submit}
          notice={notice}
          onClose={close}
          previous={previous}
          next={next}
          canPrevious={runtime.state.canPrevious}
          canNext={runtime.state.canNext}
        />
      ) : null}
    </View>
  );
}
