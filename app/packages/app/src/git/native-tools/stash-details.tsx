import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitToolsStashDetails } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { GitStashFileDiff } from "./stash-file-diff";
import type { GitStashSelection } from "./stash-selection";
import { selectedStashComponent } from "./stash-read-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
type StashFile = GitToolsStashDetails["components"][number]["files"][number];
function StashFileRow({ file, select }: { file: StashFile; select: (path: string) => void }) {
  const copy = useGitToolsCopy();
  const open = useCallback(() => select(file.path), [select, file.path]);
  const status = { A: "Added", M: "Modified", D: "Deleted", T: "Type changed", R: "Renamed" }[
    file.status
  ];
  return (
    <View style={styles.row}>
      <Button
        variant="ghost"
        size="sm"
        onPress={open}
        style={styles.readPath}
        testID={`git-stash-file-${file.path}`}
      >
        {file.originalPath ? `${file.originalPath} → ${file.path}` : file.path}
      </Button>
      <View>
        <Text style={styles.muted}>{copy(status)}</Text>
        <Text style={styles.muted}>{`+${file.additions ?? "—"} −${file.deletions ?? "—"}`}</Text>
        {file.binary === true ? <Text style={styles.muted}>{copy("Binary")}</Text> : null}
      </View>
    </View>
  );
}
export function GitStashDetails({
  serverId,
  workspaceId,
  selection,
  onChange,
  onBack,
}: {
  serverId: string;
  workspaceId: string;
  selection: GitStashSelection & { oid: string };
  onChange: (selection: GitStashSelection) => void;
  onBack: () => void;
}) {
  const copy = useGitToolsCopy();
  const compact = useIsCompactFormFactor();
  const read = useCallback(
    (client: DaemonClient) =>
      client.workspaceGitToolsStashDetails(workspaceId, { oid: selection.oid }),
    [workspaceId, selection.oid],
  );
  const runtime = useGitReadRuntime<GitToolsStashDetails>({
    serverId,
    workspaceId,
    feature: "gitToolsStashDetails",
    queryKey: selection.oid,
    enabled: true,
    read,
  });
  const retry = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const selectSide = useCallback(
    (side: GitStashSelection["side"]) => onChange({ ...selection, side, path: null }),
    [selection, onChange],
  );
  const selectFile = useCallback(
    (path: string) => onChange({ ...selection, path }),
    [selection, onChange],
  );
  const options = useMemo(
    () => [
      { id: "index" as const, value: "index" as const, label: copy("Staged in stash") },
      { id: "working" as const, value: "working" as const, label: copy("Working in stash") },
      { id: "untracked" as const, value: "untracked" as const, label: copy("Untracked in stash") },
    ],
    [copy],
  );
  const display = useMemo(
    () => ({
      label:
        options.find((option) => option.id === selection.side)?.label ?? copy("Stash component"),
    }),
    [options, selection.side, copy],
  );
  const page = runtime.state.page;
  const membership = useMemo(() => {
    if (!page) return null;
    if (page.membership.kind === "listed")
      return copy("Currently listed as stash {{index}}", { index: page.membership.index });
    return copy(
      page.membership.kind === "absent"
        ? "This object is not currently listed as a stash."
        : "This object has multiple stash entries. Choose an explicit list entry for stash actions.",
    );
  }, [page, copy]);
  const component = page ? selectedStashComponent(page, selection) : null;
  const selected = component?.files.find((file) => file.path === selection.path);
  return (
    <View style={styles.root} testID="git-stash-details">
      <View style={styles.header}>
        <Button variant="ghost" size={compact ? "md" : "sm"} onPress={onBack}>
          {copy("‹ Stashes")}
        </Button>
        <Text style={styles.mono}>{selection.oid.slice(0, 7)}</Text>
      </View>
      <GitReadStatus state={runtime.state} retry={retry} />
      {page ? (
        <>
          <View style={styles.stack}>
            <Text style={styles.name}>{page.subject ?? copy("Subject unavailable")}</Text>
            <Text style={styles.muted}>{page.createdAt ?? copy("Date unavailable")}</Text>
            <Text style={styles.muted}>{membership}</Text>
            <SelectField
              field={false}
              size={compact ? "md" : "sm"}
              label={copy("Stash component")}
              title={copy("Stash component")}
              value={selection.side}
              selectedDisplay={display}
              options={options}
              onChange={selectSide}
              placeholder={copy("Stash component")}
              emptyText=""
            />
          </View>
          <ScrollView style={styles.readList}>
            {component?.files.map((file) => (
              <StashFileRow key={file.path} file={file} select={selectFile} />
            ))}
            {component && !component.files.length ? (
              <Text style={[styles.muted, styles.stack]}>
                {copy(
                  component.presence === "absent"
                    ? "This stash has no untracked-file component."
                    : "No file changes in this stash component.",
                )}
              </Text>
            ) : null}
          </ScrollView>
          {selected ? (
            <GitStashFileDiff
              serverId={serverId}
              workspaceId={workspaceId}
              oid={selection.oid}
              side={selection.side}
              path={selected.path}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}
