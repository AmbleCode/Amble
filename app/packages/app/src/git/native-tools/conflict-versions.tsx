import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitConflictVersions } from "@getpaseo/protocol/git-tools";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectField } from "@/components/ui/select-field";
import { Button } from "@/components/ui/button";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { useGitToolsCopy } from "./use-copy";
import type { GitToolsModel, GitToolsState } from "./model";
import type { GitConfirmation } from "./operation-sheet";
import { gitToolsStyles as styles } from "./styles";
type Side = GitConflictVersions["versions"][number]["side"];
export function GitConflictVersionsView({
  scope,
  path,
  model,
  state,
  enabled,
  confirm,
  onBack,
}: {
  scope: { serverId: string; workspaceId: string };
  path: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  confirm: (value: GitConfirmation) => void;
  onBack: () => void;
}) {
  const copy = useGitToolsCopy();
  const [side, select] = useState<Side>("ours");
  const [width, setWidth] = useState(0);
  const layout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const read = useCallback(
    (client: DaemonClient) => client.workspaceGitToolsConflictVersions(scope.workspaceId, { path }),
    [scope.workspaceId, path],
  );
  const runtime = useGitReadRuntime({
    ...scope,
    feature: "gitToolsConflictVersions",
    queryKey: path,
    enabled: true,
    sourceAuthorized: state.load !== "denied",
    read,
  });
  useEffect(() => {
    if (runtime.active && !state.pending) void runtime.model.refresh();
  }, [runtime.active, runtime.model, state.pending, state.snapshot?.stateToken]);
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const page = runtime.state.page;
  const version = page?.versions.find((item) => item.side === side);
  const options = useMemo(
    () =>
      page
        ? (["base", "ours", "theirs"] as const).map((value) => ({
            id: value,
            value,
            label: copy(page.labels[value]),
          }))
        : [],
    [page, copy],
  );
  const selectedDisplay = useMemo(
    () => ({ label: page ? copy(page.labels[side]) : "" }),
    [page, side, copy],
  );
  const useVersion = useCallback(() => {
    const snapshot = model.getState().snapshot;
    if (!page || !version || !snapshot || !enabled || runtime.state.load !== "loaded") return;
    confirm({
      operation: {
        kind: "conflictUseVersion",
        path,
        conflictToken: page.conflictToken,
        versionId: version.versionId,
        expectedFileRevision: page.fileRevision,
        confirm: true,
      },
      snapshot,
      title: copy("Use {{label}} version", { label: copy(page.labels[side]) }),
      message: copy(
        "Apply the reviewed version to {{path}} through the file owner. An absent side deletes the file. This does not stage or continue the operation.",
        { path },
      ),
    });
  }, [page, version, model, enabled, runtime.state.load, confirm, path, copy, side]);
  const reason =
    version?.reasonCode ??
    (version?.kind === "binary" ? "Binary versions cannot be applied by this view." : null);
  return (
    <View style={styles.root} onLayout={layout} testID="git-conflict-versions">
      <View style={styles.stack}>
        <Button variant="ghost" style={styles.readBack} onPress={onBack}>
          {copy("‹ All files")}
        </Button>
        <Text style={styles.name} selectable>
          {path}
        </Text>
      </View>
      <GitReadStatus state={runtime.state} retry={refresh} />
      {page ? (
        <>
          <View style={styles.stack}>
            {width < 300 ? (
              <SelectField
                field={false}
                label={copy("Conflict version")}
                title={copy("Conflict version")}
                options={options}
                value={side}
                selectedDisplay={selectedDisplay}
                onChange={select}
                placeholder=""
                emptyText=""
              />
            ) : (
              <SegmentedControl options={options} value={side} onValueChange={select} />
            )}
          </View>
          <ScrollableCodeSurface testID="git-conflict-version-text">
            <ConflictVersionBody version={version} reason={reason} />
          </ScrollableCodeSurface>
          <View style={styles.footer}>
            <Text style={styles.muted}>
              {copy("Stage the file to mark it resolved. Choosing a version does not stage it.")}
            </Text>
            {reason ? <Text style={styles.muted}>{copy(reason)}</Text> : null}
            <Button
              onPress={useVersion}
              disabled={!canApplyVersion(enabled, state.pending, runtime.state.load, version)}
              testID="git-conflict-use-version"
            >
              {copy("Use {{label}} version", { label: selectedDisplay.label })}
            </Button>
          </View>
        </>
      ) : null}
    </View>
  );
}

type Version = GitConflictVersions["versions"][number];
function canApplyVersion(
  enabled: boolean,
  pending: boolean,
  load: string,
  version: Version | undefined,
) {
  return (
    enabled &&
    !pending &&
    load === "loaded" &&
    !!version &&
    version.kind !== "unavailable" &&
    version.kind !== "binary"
  );
}
function ConflictVersionBody({
  version,
  reason,
}: {
  version: Version | undefined;
  reason: string | null;
}) {
  const copy = useGitToolsCopy();
  if (version?.kind === "text")
    return (
      <Text style={styles.mono} selectable>
        {version.text === ""
          ? copy("Empty text version")
          : (version.text ?? copy("This version is unavailable."))}
      </Text>
    );
  let message = reason ?? "This version is unavailable.";
  if (version?.kind === "absent") message = "This side deletes the file.";
  if (version?.kind === "binary") message = "Binary version";
  return <Text style={styles.muted}>{copy(message)}</Text>;
}
