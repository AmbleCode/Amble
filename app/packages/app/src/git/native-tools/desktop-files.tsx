import { useCallback, useMemo, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import FilePlus2 from "lucide-react-native/icons/file-plus-corner";
import FileX2 from "lucide-react-native/icons/file-x-corner";
import FilePenLine from "lucide-react-native/icons/file-pen-line";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { GitToolsSnapshot, GitToolsOperation } from "@getpaseo/protocol/git-tools";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS, mapLayout } from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import { GitFileReadMenu, type GitFileReadActions } from "./file-read-menu";
import { filesOnSide } from "./diff-model";
import { useGitToolsCopy } from "./use-copy";

type File = GitToolsSnapshot["files"][number];
type Side = "working" | "staged";
const ThemedCheck = withUnistyles(Check, (theme) => ({ color: theme.colors.accentForeground }));
const ThemedMinus = withUnistyles(Minus, (theme) => ({ color: theme.colors.accentForeground }));
const ThemedAdded = withUnistyles(FilePlus2, (theme) => ({ color: theme.colors.statusSuccess }));
const ThemedDeleted = withUnistyles(FileX2, (theme) => ({ color: theme.colors.statusDanger }));
const ThemedModified = withUnistyles(FilePenLine, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

export function filterDesktopFiles(files: readonly File[], query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return files.filter(
    (file) =>
      !needle || `${file.path} ${file.originalPath ?? ""}`.toLocaleLowerCase().includes(needle),
  );
}

/** Keeps the file name readable: the directory (and any rename source) truncates first. */
function FilePath({ file }: { file: File }) {
  const copy = useGitToolsCopy();
  const slash = file.path.lastIndexOf("/");
  const directory = slash >= 0 ? file.path.slice(0, slash + 1) : "";
  const prefix = file.originalPath ? `${file.originalPath} ${copy("→")} ${directory}` : directory;
  return (
    <View style={styles.pathRow}>
      {prefix ? (
        <Text style={styles.directory} numberOfLines={1}>
          {prefix}
        </Text>
      ) : null}
      <Text style={styles.basename} numberOfLines={1}>
        {file.path.slice(slash + 1)}
      </Text>
    </View>
  );
}

function FileStatus({ file }: { file: File }) {
  if (file.workingStatus === "D" || file.indexStatus === "D") return <ThemedDeleted size={14} />;
  if (file.indexStatus === "?" || file.indexStatus === "A") return <ThemedAdded size={14} />;
  return <ThemedModified size={14} />;
}

function DesktopFileRow({
  file,
  staged,
  working,
  selected,
  selectedSide,
  enabled,
  select,
  execute,
  openFile,
  readActions,
}: {
  file: File;
  staged: boolean;
  working: boolean;
  selected: boolean;
  selectedSide: Side;
  enabled: boolean;
  select: (path: string, side: Side) => void;
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  openFile: (path: string) => void;
  readActions?: GitFileReadActions;
}) {
  const copy = useGitToolsCopy();
  const compact = useIsCompactFormFactor();
  const defaultSide = working ? "working" : "staged";
  const side = selected ? selectedSide : defaultSide;
  const checked = staged && working ? ("mixed" as const) : staged;
  const checkboxState = useMemo(() => ({ checked, disabled: !enabled }), [checked, enabled]);
  const boxStyle = useMemo(
    () => [styles.checkbox, checked !== false && styles.checkboxChecked],
    [checked],
  );
  const selectionState = useMemo(() => ({ selected }), [selected]);
  const toggle = useCallback(() => {
    void execute({ kind: staged && !working ? "unstage" : "stage", paths: [file.path] });
  }, [execute, staged, working, file.path]);
  const keyPress = useCallback(
    (event: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
      if (event.nativeEvent.key === " " && enabled) {
        event.preventDefault?.();
        toggle();
      }
    },
    [enabled, toggle],
  );
  const keyboardProps = useMemo(() => ({ onKeyDown: keyPress }), [keyPress]);
  const choose = useCallback(() => select(file.path, side), [select, file.path, side]);
  const resolve = useCallback(() => openFile(file.path), [openFile, file.path]);
  const toggleLabel = staged && !working ? copy("Unstage") : copy("Stage");
  const fullPath = file.originalPath ? `${file.originalPath} ${copy("→")} ${file.path}` : file.path;
  const label = file.conflict ? copy("Mark resolved") : toggleLabel;
  const reads = useMemo(
    () =>
      readActions
        ? { ...readActions, versions: file.conflict ? readActions.versions : undefined }
        : undefined,
    [readActions, file.conflict],
  );
  return (
    <View style={[styles.row, compact && styles.touchRow, selected && styles.selected]}>
      <Pressable
        onPress={toggle}
        disabled={!enabled}
        accessibilityRole="checkbox"
        accessibilityLabel={`${label} ${file.path}`}
        accessibilityState={checkboxState}
        aria-checked={checked}
        aria-disabled={!enabled}
        {...keyboardProps}
        style={[styles.checkboxTarget, compact && styles.touchCheckbox]}
        testID={`git-tools-stage-toggle-${side}-${file.path}`}
      >
        <View style={boxStyle}>
          {checked === "mixed" ? <ThemedMinus size={12} /> : null}
          {checked === true ? <ThemedCheck size={12} /> : null}
        </View>
      </Pressable>
      <Pressable
        style={styles.file}
        onPress={choose}
        accessibilityRole="button"
        accessibilityState={selectionState}
        aria-pressed={selected}
        accessibilityLabel={`${file.conflict ? copy("Conflict") : copy("Changed")} ${fullPath}, ${copy(side === "working" ? "Working" : "Staged")}`}
        testID={`git-tools-file-${side}-${file.path}`}
      >
        <FilePath file={file} />
        {file.conflict ? <Text style={styles.muted}>{copy("Conflict")}</Text> : null}
        <FileStatus file={file} />
      </Pressable>
      {file.conflict ? (
        <Button size={compact ? "md" : "sm"} variant="ghost" onPress={resolve}>
          {copy("Open to resolve")}
        </Button>
      ) : null}
      {working ? <GitFileReadMenu path={file.path} actions={reads} /> : null}
    </View>
  );
}

export function GitDesktopFiles({
  snapshot,
  selectedPath,
  selectedSide,
  deniedPath,
  enabled,
  select,
  execute,
  openFile,
  readActions,
  query,
  onQueryChange,
  header,
  progress,
  stageAll,
  unstageAll,
}: {
  snapshot: GitToolsSnapshot;
  selectedPath: string | null;
  selectedSide: Side;
  enabled: boolean;
  deniedPath?: string | null;
  select: (path: string, side: Side) => void;
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  openFile: (path: string) => void;
  readActions?: GitFileReadActions;
  query: string;
  onQueryChange: (query: string) => void;
  header?: ReactNode;
  progress?: string | null;
  stageAll: () => void;
  unstageAll: () => void;
}) {
  const copy = useGitToolsCopy();
  const bulkSize = useIsCompactFormFactor() ? "md" : "sm";
  const files = useMemo(() => filterDesktopFiles(snapshot.files, query), [snapshot.files, query]);
  const staged = useMemo(
    () => new Set(filesOnSide(snapshot, "staged").map((file) => file.path)),
    [snapshot],
  );
  const working = useMemo(
    () => new Set(filesOnSide(snapshot, "working").map((file) => file.path)),
    [snapshot],
  );
  return (
    <View style={styles.root} testID="repository-file-rail">
      {header}
      <View style={styles.filter}>
        <SearchField
          value={query}
          onChangeText={onQueryChange}
          placeholder={copy("Filter")}
          accessibilityLabel={copy("Filter changed files")}
          clearAccessibilityLabel={copy("Clear search")}
          style={styles.search}
          testID="repository-changes-filter"
        />
      </View>
      <View style={styles.count}>
        <Text style={styles.muted}>
          {copy("{{count}} changed files", { count: snapshot.files.length })}
        </Text>
        <View style={styles.bulk}>
          <Button
            size={bulkSize}
            variant="ghost"
            onPress={stageAll}
            disabled={!enabled || !working.size}
          >
            {copy("Stage all")}
          </Button>
          {staged.size ? (
            <Button size={bulkSize} variant="ghost" onPress={unstageAll} disabled={!enabled}>
              {copy("Unstage all")}
            </Button>
          ) : null}
        </View>
      </View>
      <ScrollView style={styles.root} keyboardShouldPersistTaps="handled">
        {progress ? (
          <Text style={styles.empty} accessibilityLiveRegion="polite">
            {progress}
          </Text>
        ) : null}
        {files.map((file) => (
          <DesktopFileRow
            key={file.path}
            file={file}
            staged={staged.has(file.path)}
            working={working.has(file.path)}
            selected={selectedPath === file.path}
            selectedSide={selectedSide}
            enabled={enabled && deniedPath !== file.path}
            select={select}
            execute={execute}
            openFile={openFile}
            readActions={readActions}
          />
        ))}
        {query && !files.length ? (
          <Text style={styles.empty}>{copy("No files match this filter.")}</Text>
        ) : null}
        {!snapshot.files.length ? (
          <Text style={styles.empty}>{copy("No local changes")}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

export const gitDesktopStyles = StyleSheet.create((theme) => ({
  commit: { borderRadius: theme.borderRadius.md },
  rail: {
    width: 320,
    minHeight: 0,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  footer: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  description: { minHeight: theme.spacing[16] },
  // Disclosure text sits on the field rail; its hover area grows outward.
  options: { alignSelf: "flex-start", marginHorizontal: -theme.spacing[2] },
  // The md touch target pads 4 points more than xs; keep the glyph on the same rail.
  touchOptions: { marginHorizontal: -theme.spacing[3] },
  detail: { flex: 1, minWidth: 0, backgroundColor: theme.colors.surface0 },
  // Pane chrome above the diff: one bottom border, path and its actions on one line.
  diffHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: theme.spacing[12],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1.5],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  diffPath: { flex: 1, minWidth: 160 },
  hunk: {
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  hunkHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  hunkHeaderText: { flex: 1, minWidth: 0, color: theme.colors.foregroundMuted },
  hunkLines: { paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[1] },
  compactHunk: {
    padding: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
}));
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0 },
  filter: {
    paddingHorizontal: theme.spacing[3],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
  search: { flexGrow: 0, maxWidth: "100%" },
  count: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[1],
    minHeight: mapLayout(CONTROL_HEIGHTS.sm, (height) => height + theme.spacing[2]),
    paddingLeft: theme.spacing[3],
    paddingRight: theme.spacing[2],
    paddingBottom: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  bulk: { flexDirection: "row", flexWrap: "wrap" },
  // Every row reserves the selection border, so selecting a file never moves its content.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: CONTROL_HEIGHTS.sm,
    paddingRight: theme.spacing[3],
    borderLeftWidth: theme.borderWidth[2],
    borderLeftColor: "transparent",
  },
  touchRow: { minHeight: CONTROL_HEIGHTS.md },
  // Puts the box on the filter's 12-point rail despite the reserved selection border.
  checkboxTarget: {
    alignSelf: "stretch",
    paddingLeft: theme.spacing[3] - theme.borderWidth[2],
    paddingRight: theme.spacing[2],
    alignItems: "center",
    justifyContent: "center",
  },
  touchCheckbox: { minHeight: CONTROL_HEIGHTS.md, minWidth: CONTROL_HEIGHTS.md },
  checkbox: {
    width: theme.iconSize.sm,
    height: theme.iconSize.sm,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.foregroundMuted,
    borderRadius: theme.borderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  file: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    alignSelf: "stretch",
  },
  pathRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  directory: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  basename: {
    flexShrink: 0,
    maxWidth: "100%",
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  muted: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  // Same selection treatment as History rows in the shared rail.
  selected: {
    backgroundColor: theme.colors.surface3,
    borderLeftColor: theme.colors.foregroundMuted,
  },
  empty: {
    padding: theme.spacing[3],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
