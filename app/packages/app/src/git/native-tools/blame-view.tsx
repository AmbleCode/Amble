import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useGitRepositoryReads } from "./use-repository-reads";
import { GitReadStatus } from "./read-status";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export function GitBlameView({
  serverId,
  workspaceId,
  path,
  oid,
  startLine,
  count,
  onRangeChange,
  onBack,
  onOpenCommit,
}: {
  serverId: string;
  workspaceId: string;
  path: string;
  oid: string;
  startLine: number;
  count: number;
  onRangeChange: (startLine: number) => void;
  onBack: () => void;
  onOpenCommit: (oid: string) => void;
}) {
  const copy = useGitToolsCopy();
  const [focused, setFocused] = useState(false);
  const focus = useCallback(() => setFocused(true), []);
  const blur = useCallback(() => setFocused(false), []);
  const query = useMemo(
    () => ({ kind: "blame" as const, path, ref: oid, startLine, count }),
    [path, oid, startLine, count],
  );
  const runtime = useGitRepositoryReads({
    serverId,
    workspaceId,
    kind: "blame",
    query,
    revision: 0,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const next = useCallback(
    () => onRangeChange(startLine + count),
    [onRangeChange, startLine, count],
  );
  const previous = useCallback(
    () => onRangeChange(Math.max(1, startLine - count)),
    [onRangeChange, startLine, count],
  );
  const page = runtime.state.page?.kind === "blame" ? runtime.state.page.data : null;
  return (
    <View style={styles.root} testID="git-blame">
      <View style={styles.stack}>
        <Button variant="ghost" style={styles.readBack} onPress={onBack}>
          {copy("Back to commit")}
        </Button>
        <Text style={styles.name} selectable>
          {copy("Blame · {{path}} @ {{oid}}", { path, oid: oid.slice(0, 7) })}
        </Text>
      </View>
      <GitReadStatus state={runtime.state} retry={refresh} />
      <ScrollView
        style={[styles.root, focused && styles.readFocused]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
        tabIndex={0}
        accessibilityRole="list"
        accessibilityLabel={copy("Blame · {{path}} @ {{oid}}", { path, oid: oid.slice(0, 7) })}
        onFocus={focus}
        onBlur={blur}
        testID="git-blame-lines"
      >
        {page?.lines.map((line) => (
          <BlameLine key={line.line} line={line} open={onOpenCommit} />
        ))}
        {page?.lines.length === 0 ? (
          <Text style={styles.muted}>{copy("No lines in this range.")}</Text>
        ) : null}
      </ScrollView>
      <View style={styles.header}>
        {startLine > 1 ? (
          <Button variant="outline" onPress={previous} disabled={runtime.state.pending}>
            {copy("Previous lines")}
          </Button>
        ) : null}
        {page?.lines.length === count ? (
          <Button variant="outline" onPress={next} disabled={runtime.state.load !== "loaded"}>
            {copy("Load next lines")}
          </Button>
        ) : null}
      </View>
    </View>
  );
}
function BlameLine({
  line,
  open,
}: {
  line: import("@getpaseo/protocol/git-tools").GitToolsBlame["lines"][number];
  open: (oid: string) => void;
}) {
  const onPress = useCallback(() => open(line.oid), [open, line.oid]);
  return (
    <View style={styles.stack}>
      <Button
        variant="ghost"
        size="sm"
        style={styles.readMetadata}
        onPress={onPress}
      >{`${line.line} · ${line.oid.slice(0, 7)} · ${line.authorName}`}</Button>
      <Text style={styles.mono} selectable>
        {line.text}
      </Text>
    </View>
  );
}
