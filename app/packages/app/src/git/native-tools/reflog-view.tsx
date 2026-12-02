import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsReflogDetails } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { OpenOperation } from "./management";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { GitRefQueryField } from "./ref-query-field";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

const nextCursor = (page: GitToolsReflogDetails) => page.nextCursor;
function ReflogRow({
  item,
  enabled,
  open,
}: {
  item: GitToolsReflogDetails["entries"][number];
  enabled: boolean;
  open: OpenOperation;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const recover = useCallback(() => open("reflogRestore", { oid: item.oid }), [open, item.oid]);
  return (
    <View style={styles.row} testID={`git-reflog-${item.entryId}`}>
      <View style={styles.rowBody}>
        <Text style={styles.name}>{item.subject ?? copy("Subject unavailable")}</Text>
        <Text selectable style={styles.mono}>
          {item.selector} · {item.oid}
        </Text>
        {item.createdAt ? <Text style={styles.muted}>{item.createdAt}</Text> : null}
      </View>
      <Button size={size} variant="ghost" onPress={recover} disabled={!enabled}>
        {copy("Create branch here…")}
      </Button>
    </View>
  );
}
export function GitReflogView({
  serverId,
  workspaceId,
  enabled,
  open,
}: {
  serverId: string;
  workspaceId: string;
  enabled: boolean;
  open: OpenOperation;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [ref, setRef] = useState("HEAD");
  const read = useCallback(
    (client: DaemonClient, cursor?: string) =>
      client.workspaceGitToolsReflogDetails(workspaceId, {
        ref,
        limit: 100,
        ...(cursor ? { cursor } : {}),
      }),
    [workspaceId, ref],
  );
  const runtime = useGitReadRuntime({
    serverId,
    workspaceId,
    feature: "gitToolsReflogDetails",
    queryKey: JSON.stringify(["reflog", ref]),
    enabled: true,
    read,
    nextCursor,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const next = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const previous = useCallback(() => {
    void runtime.model.previous();
  }, [runtime.model]);
  const page = runtime.state.page;
  return (
    <View style={styles.root} testID="git-reflog-details">
      <GitRefQueryField
        kind="reflogDetails"
        initialRef={ref}
        pending={runtime.state.pending}
        available={runtime.connected && runtime.authorized}
        onSubmit={setRef}
      />
      <GitReadStatus state={runtime.state} retry={refresh} />
      {page ? (
        <>
          <Text style={[styles.muted, styles.stack]}>
            {copy("Reflog for {{ref}} at {{oid}}", {
              ref: page.ref,
              oid: page.resolvedOid?.slice(0, 7) ?? copy("Unavailable"),
            })}
          </Text>
          <Text style={[styles.muted, styles.stack]}>
            {copy("{{count}} reflog entries observed", { count: page.totalObserved })}
          </Text>
          {page.coverage === "bounded" ? (
            <Text style={[styles.muted, styles.stack]}>
              {copy("This reflog observation is bounded. Older entries may exist.")}
            </Text>
          ) : null}
          <ScrollView>
            {page.entries.map((item) => (
              <ReflogRow
                key={item.entryId}
                item={item}
                enabled={enabled && runtime.state.load === "loaded"}
                open={open}
              />
            ))}
            {!page.entries.length ? (
              <Text style={[styles.muted, styles.stack]}>
                {copy("No entries on this reflog page.")}
              </Text>
            ) : null}
          </ScrollView>
        </>
      ) : null}
      <View style={styles.header}>
        <Button
          variant="ghost"
          size={size}
          onPress={previous}
          disabled={!runtime.state.canPrevious || runtime.state.pending}
        >
          {copy("Previous page")}
        </Button>
        <Button
          variant="outline"
          size={size}
          onPress={next}
          disabled={!runtime.state.canNext || runtime.state.pending}
        >
          {copy("Next page")}
        </Button>
        <Button
          variant="ghost"
          size={size}
          onPress={refresh}
          disabled={!runtime.connected || runtime.state.pending}
        >
          {copy("Refresh")}
        </Button>
      </View>
    </View>
  );
}
