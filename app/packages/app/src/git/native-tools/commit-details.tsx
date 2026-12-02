import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsCommitFiles, GitToolsCommitFileDiff } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { GitImmutableDiff } from "./immutable-diff";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
type File = GitToolsCommitFiles["files"][number];
function CommitFileRow({
  file,
  selected,
  select,
  history,
  blame,
}: {
  file: File;
  selected: boolean;
  select: (path: string) => void;
  history?: (path: string) => void;
  blame?: (path: string) => void;
}) {
  const copy = useGitToolsCopy();
  const open = useCallback(() => select(file.path), [select, file.path]);
  const showHistory = useCallback(() => history?.(file.path), [history, file.path]);
  const showBlame = useCallback(() => blame?.(file.path), [blame, file.path]);
  const label = copy(
    { A: "Added", M: "Modified", D: "Deleted", T: "Type changed", R: "Renamed" }[file.status],
  );
  return (
    <View style={[styles.row, selected && styles.selected]}>
      <Button
        variant="ghost"
        size="sm"
        onPress={open}
        style={styles.readPath}
        testID={`git-commit-file-${file.path}`}
      >
        {file.originalPath ? `${file.originalPath} → ${file.path}` : file.path}
      </Button>
      <View>
        <Text style={styles.muted}>{label}</Text>
        <Text style={styles.muted}>{`+${file.additions ?? "—"} −${file.deletions ?? "—"}`}</Text>
        {file.binary === true ? <Text style={styles.muted}>{copy("Binary")}</Text> : null}
      </View>
      {history || blame ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            accessibilityRole="button"
            style={styles.touchMenuControl}
            accessibilityLabel={`${copy("More")} · ${file.path}`}
          >
            <Text style={styles.text}>{copy("More")}</Text>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {history ? (
              <DropdownMenuItem onSelect={showHistory}>
                {copy("History of this file")}
              </DropdownMenuItem>
            ) : null}
            {blame ? (
              <DropdownMenuItem onSelect={showBlame}>
                {copy("Blame at this commit")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </View>
  );
}
function CommitFileBody({
  serverId,
  workspaceId,
  oid,
  parent,
  file,
}: {
  serverId: string;
  workspaceId: string;
  oid: string;
  parent: number | null;
  file: File;
}) {
  const read = useCallback(
    (client: DaemonClient) =>
      client.workspaceGitToolsCommitFileDiff(workspaceId, {
        oid,
        path: file.path,
        ...(parent ? { parent } : {}),
      }),
    [workspaceId, oid, parent, file.path],
  );
  const runtime = useGitReadRuntime<GitToolsCommitFileDiff>({
    serverId,
    workspaceId,
    feature: "gitToolsCommitDetails",
    queryKey: JSON.stringify([oid, parent, file.path]),
    enabled: true,
    read,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  return (
    <View style={styles.root}>
      <GitReadStatus state={runtime.state} retry={refresh} />
      {runtime.state.page ? <GitImmutableDiff file={runtime.state.page.file} /> : null}
    </View>
  );
}
export function GitCommitDetails({
  serverId,
  workspaceId,
  oid,
  parent,
  selectedPath,
  onParent,
  onSelectPath,
  onFileHistory,
  onBlame,
}: {
  serverId: string;
  workspaceId: string;
  oid: string;
  parent: number | null;
  selectedPath: string | null;
  onParent: (parent: number) => void;
  onSelectPath: (path: string) => void;
  onFileHistory?: (path: string) => void;
  onBlame?: (path: string) => void;
}) {
  const copy = useGitToolsCopy();
  const read = useCallback(
    (client: DaemonClient) =>
      client.workspaceGitToolsCommitFiles(workspaceId, { oid, ...(parent ? { parent } : {}) }),
    [workspaceId, oid, parent],
  );
  const runtime = useGitReadRuntime<GitToolsCommitFiles>({
    serverId,
    workspaceId,
    feature: "gitToolsCommitDetails",
    queryKey: JSON.stringify([oid, parent]),
    enabled: true,
    read,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const page = runtime.state.page;
  const selected = page?.files.find((file) => file.path === selectedPath);
  const options = useMemo(
    () =>
      page?.parents.map((parentOid, index) => ({
        id: String(index + 1),
        value: String(index + 1),
        label: `${index + 1} · ${parentOid.slice(0, 7)}`,
      })) ?? [],
    [page?.parents],
  );
  const pickParent = useCallback((value: string) => onParent(Number(value)), [onParent]);
  const selectedDisplay = useMemo(
    () => ({ label: String(page?.parentIndex ?? 1) }),
    [page?.parentIndex],
  );
  const comparison = copy(comparisonLabel(page), { parent: page?.parentIndex ?? 1 });
  return (
    <View style={styles.root} testID="git-commit-details">
      <GitReadStatus state={runtime.state} retry={refresh} />
      {page ? (
        <>
          <View style={styles.stack}>
            <Text style={styles.muted}>{comparison}</Text>
            {page.parents.length > 1 ? (
              <SelectField
                field={false}
                label={copy("Compare with parent")}
                title={copy("Compare with parent")}
                value={String(page.parentIndex ?? 1)}
                selectedDisplay={selectedDisplay}
                options={options}
                onChange={pickParent}
                placeholder={copy("Choose parent")}
                emptyText=""
                size="sm"
              />
            ) : null}
          </View>
          <ScrollView
            style={selected ? styles.readList : styles.root}
            keyboardShouldPersistTaps="handled"
          >
            {page.files.map((file) => (
              <CommitFileRow
                key={file.path}
                file={file}
                selected={file.path === selectedPath}
                select={onSelectPath}
                history={onFileHistory}
                blame={onBlame}
              />
            ))}
            {!page.files.length ? (
              <Text style={[styles.muted, styles.stack]}>
                {copy("No file changes in this comparison.")}
              </Text>
            ) : null}
          </ScrollView>
          {selected ? (
            <CommitFileBody
              key={`${oid}:${parent}:${selected.path}`}
              serverId={serverId}
              workspaceId={workspaceId}
              oid={oid}
              parent={parent}
              file={selected}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}
function comparisonLabel(page: GitToolsCommitFiles | null) {
  if (page?.comparison === "root") return "Compared with an empty tree";
  if (page?.comparison === "first-parent") return "Compared with parent 1 (first parent)";
  return "Compared with parent {{parent}}";
}
