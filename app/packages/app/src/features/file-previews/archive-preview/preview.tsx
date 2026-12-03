import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import {
  StyleSheet,
  withUnistyles,
  UnistylesRuntime as imperativeUnistylesRuntime,
} from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useTranslation } from "react-i18next";
import {
  ReaderHeader,
  ReaderCopyButton,
  useReaderKeyProps,
} from "@/features/file-previews/reader-chrome";
import { Alert } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ArchiveTree } from "./tree";
import { buildTree, visibleRows, siblingFile, type TreeRow } from "./tree-model";
import { summarizeArchive, memberKind } from "./summary";
import { archiveText } from "./strings";
import { delimiterFor, parseDelimited } from "./csv";
import { ArchiveCsvTable } from "./csv-table";
import type { ArchiveModel, ArchiveTreeRow, MemberPreview } from "./model";
import { useArchiveRuntime } from "./use-archive-runtime";
import { useReaderSource } from "./reader-source";
import type { ReaderSource } from "./reader-source";
import type { ArchiveDecoderRuntime } from "./libarchive-adapter";
import { ArchiveImage } from "./selected-image";
import { previewWithOriginalBytes } from "./decoded-member";
import { SaveMember } from "./save-member";
const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
export interface ArchivePreviewProps {
  bytes: Uint8Array;
  fileName: string;
  enabled?: boolean;
}
interface Load {
  source: ReaderSource;
  model?: ArchiveModel;
  error?: string;
}
interface Navigation {
  autoSelected?: boolean;
  wrap?: boolean;
  memberView?: "table" | "text";
  filter: string;
  selectedPath?: string;
  collapsed: Set<string>;
  scroll: { tree: number; detail: number };
}
interface MemberState {
  bytes?: Uint8Array;
  row: ArchiveTreeRow;
  value?: MemberPreview;
  error?: string;
}
type NavigationUpdate = (update: (previous: Navigation) => Navigation) => void;
function initialNavigation(): Navigation {
  return { filter: "", collapsed: new Set(), scroll: { tree: 0, detail: 0 } };
}
function errorMessage(error: unknown) {
  return error instanceof Error && "code" in error
    ? `${error.message} (${String(error.code)})`
    : "Unable to preview this archive. (ARCHIVE_PREVIEW_FAILED)";
}
function sizeLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1048576).toFixed(1)} MiB`;
}
function ArchiveStatus({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <View style={styles.center}>
      {!error && (
        <ThemedSpinner
          color={imperativeUnistylesRuntime.getTheme().colors.foregroundMuted}
          uniProps={spinnerColor}
        />
      )}
      <Text
        accessibilityRole={error ? "alert" : undefined}
        style={error ? styles.text : styles.muted}
      >
        {text}
      </Text>
    </View>
  );
}

export function ArchivePreview({ bytes, fileName, enabled = true }: ArchivePreviewProps) {
  const { t } = useTranslation();
  const source = useReaderSource(bytes, fileName);
  const lifetime = useRef({ source, enabled, generation: 0 });
  if (lifetime.current.source !== source || lifetime.current.enabled !== enabled)
    lifetime.current = { source, enabled, generation: lifetime.current.generation + 1 };
  const generation = lifetime.current.generation;
  const scopeActive = useCallback(
    () =>
      lifetime.current.source === source &&
      lifetime.current.enabled &&
      lifetime.current.generation === generation,
    [source, generation],
  );
  useEffect(() => {
    lifetime.current.enabled = enabled;
    return () => {
      lifetime.current.enabled = false;
    };
  }, [enabled]);
  const { runtime, decoderSurface } = useArchiveRuntime(source.bytes, enabled, source.fileName);
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;
  // A retained validated model reads through the current authorized generation, never a disposed runtime.
  const linkedRuntime = useMemo<ArchiveDecoderRuntime>(
    () => ({
      scan(input, selected) {
        if (input !== source.bytes) return Promise.reject(new Error("Archive source changed"));
        return runtimeRef.current.scan(input, selected);
      },
    }),
    [source],
  );
  const [load, setLoad] = useState<Load>();
  const [navigation, setNavigation] = useState(() => ({ source, value: initialNavigation() }));
  if (navigation.source !== source) setNavigation({ source, value: initialNavigation() });
  const updateNavigation = useCallback<NavigationUpdate>(
    (update) =>
      setNavigation((previous) =>
        previous.source === source ? { source, value: update(previous.value) } : previous,
      ),
    [source],
  );
  const alreadyLoaded = load?.source === source && !!load.model;
  useEffect(() => {
    if (!enabled || alreadyLoaded) return;
    let active = true;
    const controller = new AbortController();
    async function read() {
      try {
        let model: ArchiveModel;
        if (/\.(7z|rar)$/i.test(source.fileName))
          model = await (
            await import("./libarchive-adapter")
          ).openLibarchive(source.bytes, source.fileName, linkedRuntime);
        else
          model = await (
            await import("./model")
          ).openArchive(source.bytes, source.fileName, controller.signal);
        if (active) setLoad({ source, model });
      } catch (error) {
        if (active) setLoad({ source, error: errorMessage(error) });
      }
    }
    void read();
    return () => {
      active = false;
      controller.abort();
    };
  }, [source, enabled, linkedRuntime, alreadyLoaded]);
  if (!enabled) return null; // Navigation/model stay owner-local; hidden content is not rendered.
  if (!load || load.source !== source)
    return (
      <View style={styles.root}>
        {decoderSurface}
        <ReaderHeader format={fileName.split(".").at(-1)?.toUpperCase()} />
        <ArchiveStatus text={archiveText(t, "archive.loading")} />
      </View>
    );
  if (!load.model)
    return (
      <View style={styles.root}>
        <ReaderHeader format={fileName.split(".").at(-1)?.toUpperCase()} />
        <ArchiveStatus text={load.error || "Unable to preview this archive."} error />
      </View>
    );
  return (
    <View style={styles.root}>
      {decoderSurface}
      <ArchiveContents
        model={load.model}
        navigation={navigation.value}
        updateNavigation={updateNavigation}
        scopeActive={scopeActive}
      />
    </View>
  );
}

function ArchiveContents({
  model,
  navigation,
  updateNavigation,
  scopeActive,
}: {
  scopeActive(): boolean;
  model: ArchiveModel;
  navigation: Navigation;
  updateNavigation: NavigationUpdate;
}) {
  const [paneWidth, setPaneWidth] = useState(0);
  const compact = paneWidth < 700;

  const { t } = useTranslation();
  const text = useCallback(
    (key: Parameters<typeof archiveText>[1], values?: Record<string, string | number>) =>
      archiveText(t, key, values),
    [t],
  );
  const tree = useMemo(
    () => buildTree(model.members, navigation.filter),
    [model, navigation.filter],
  );
  const summary = useMemo(() => summarizeArchive(model.members), [model]);
  useEffect(() => {
    if (
      !paneWidth ||
      compact ||
      navigation.autoSelected ||
      navigation.selectedPath ||
      navigation.filter
    )
      return;
    const first = tree.find(
      (row) =>
        !row.directory &&
        memberKind(row.path) !== "other" &&
        (row.member?.size ?? Infinity) <= (memberKind(row.path) === "text" ? 262144 : 4194304),
    );
    updateNavigation((previous) =>
      previous.autoSelected || previous.selectedPath
        ? previous
        : { ...previous, autoSelected: true, selectedPath: first?.path },
    );
  }, [
    paneWidth,
    compact,
    navigation.autoSelected,
    navigation.selectedPath,
    navigation.filter,
    tree,
    updateNavigation,
  ]);
  const [preview, setPreview] = useState<MemberState>();
  const selected = useMemo(() => {
    const member = model.members.find((item) => item.path === navigation.selectedPath);
    if (!member) return undefined;
    return {
      path: member.path,
      depth: member.path.split("/").length - 1,
      directory: member.directory,
      member,
    };
  }, [model, navigation.selectedPath]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const memberActive = useCallback(
    () => scopeActive() && selectedRef.current === selected,
    [scopeActive, selected],
  );
  useEffect(() => {
    if (!selected?.member || selected.directory || memberKind(selected.path) === "other") return;
    let active = true;
    let held: MemberState | undefined;
    async function readMember() {
      try {
        const { value, bytes } = await previewWithOriginalBytes(
          selected!.member!,
          (await import("./model")).previewArchiveMember,
          () => active && memberActive(),
        );
        if (active && memberActive()) {
          held = { row: selected!, value, bytes };
          setPreview(held);
        }
      } catch (error) {
        if (active) setPreview({ row: selected!, error: errorMessage(error) });
      }
    }
    void readMember();
    return () => {
      active = false;
      if (held) held.bytes = undefined;
    };
  }, [selected, memberActive]);
  const rows = useMemo(
    () => visibleRows(tree, navigation.collapsed, !!navigation.filter.trim()),
    [tree, navigation.collapsed, navigation.filter],
  );
  const toggle = useCallback(
    (path: string, expand: boolean) =>
      updateNavigation((previous) => {
        const collapsed = new Set(previous.collapsed);
        if (expand) collapsed.delete(path);
        else collapsed.add(path);
        return { ...previous, collapsed };
      }),
    [updateNavigation],
  );
  const select = useCallback(
    (row: ArchiveTreeRow) =>
      updateNavigation((previous) => {
        if (row.directory) {
          const collapsed = new Set(previous.collapsed);
          if (collapsed.has(row.path)) collapsed.delete(row.path);
          else collapsed.add(row.path);
          return { ...previous, collapsed };
        }
        if (previous.selectedPath === row.path) return previous;
        return {
          ...previous,
          autoSelected: true,
          selectedPath: row.path,
          scroll: { ...previous.scroll, detail: 0 },
        };
      }),
    [updateNavigation],
  );
  const setFilter = useCallback(
    (filter: string) => updateNavigation((previous) => ({ ...previous, filter })),
    [updateNavigation],
  );
  const back = useCallback(
    () =>
      updateNavigation((previous) => ({
        ...previous,
        autoSelected: true,
        selectedPath: undefined,
      })),
    [updateNavigation],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setPaneWidth(event.nativeEvent.layout.width),
    [],
  );
  const current = preview?.row === selected ? preview : undefined;
  const detailWrap = navigation.wrap ?? true;
  const toggleWrap = useCallback(
    () => updateNavigation((previous) => ({ ...previous, wrap: !(previous.wrap ?? true) })),
    [updateNavigation],
  );
  const setMemberView = useCallback(
    (memberView: "table" | "text") => updateNavigation((previous) => ({ ...previous, memberView })),
    [updateNavigation],
  );
  const onTreeOffset = useCallback(
    (y: number) => {
      navigation.scroll.tree = y;
    },
    [navigation.scroll],
  );
  const empty = useCallback(
    () => <Text style={styles.muted}>{text("archive.filter.none")}</Text>,
    [text],
  );
  const filterInput = useRef<import("@/components/ui/text-input").EditingTextInputHandle>(null);
  const keyProps = useReaderKeyProps((action) => {
    if (action === "find" && (!compact || !selected)) {
      filterInput.current?.focus();
      return true;
    }
    return false;
  });
  return (
    <View style={styles.root} testID="archive-preview" onLayout={onLayout} {...keyProps}>
      <ReaderHeader
        format={model.format}
        fidelityKind="read-only-archive"
        fidelityDetails={[text("archive.fidelity.readOnly"), text("archive.fidelity.solid")]}
      />
      <View style={[styles.body, compact && styles.compact]}>
        {(!compact || !selected) && (
          <View style={[styles.tree, compact && styles.full]}>
            <SearchField
              inputRef={filterInput}
              accessibilityLabel={text("archive.filter.label")}
              clearAccessibilityLabel={text("archive.filter.clear")}
              placeholder={text("archive.filter.placeholder")}
              value={navigation.filter}
              onChangeText={setFilter}
              style={styles.search}
            />
            <Text style={styles.muted}>
              {rows.filter((row) => !row.directory).length} / {summary.files}
            </Text>
            <ArchiveTree
              rows={rows}
              selectedPath={navigation.selectedPath}
              collapsed={navigation.filter.trim() ? new Set() : navigation.collapsed}
              text={text}
              onSelect={select}
              onToggle={toggle}
              initialOffset={navigation.scroll.tree}
              onOffset={onTreeOffset}
              empty={empty}
            />
          </View>
        )}
        {(!compact || selected) && (
          <ArchiveDetail
            selected={selected}
            current={current}
            compact={compact}
            back={back}
            scroll={navigation.scroll}
            model={model}
            previous={siblingFile(tree, navigation.selectedPath, -1)}
            next={siblingFile(tree, navigation.selectedPath, 1)}
            select={select}
            wrap={detailWrap}
            toggleWrap={toggleWrap}
            isActive={memberActive}
            memberView={navigation.memberView ?? "table"}
            setMemberView={setMemberView}
          />
        )}
      </View>
    </View>
  );
}
function ArchiveMemberContent({
  selected,
  current,
  scroll,
  wrap,
  memberView: view,
  setMemberView: setView,
}: {
  memberView: "table" | "text";
  setMemberView(value: "table" | "text"): void;
  wrap: boolean;
  selected: ArchiveTreeRow;
  current?: MemberState;
  scroll: Navigation["scroll"];
}) {
  const { t } = useTranslation();
  const text = useCallback(
    (key: Parameters<typeof archiveText>[1], values?: Record<string, string | number>) =>
      archiveText(t, key, values),
    [t],
  );
  const delimiter = delimiterFor(selected.path);
  const table = useMemo(
    () =>
      current?.value?.kind === "text" && delimiter
        ? parseDelimited(current.value.text, delimiter)
        : null,
    [current?.value, delimiter],
  );
  const scrollView = useRef<ScrollView>(null);
  const initialOffset = useRef(scroll.detail);
  const restored = useRef(false);
  const restoreScroll = useCallback(() => {
    if (!restored.current) {
      restored.current = true;
      scrollView.current?.scrollTo({ y: initialOffset.current, animated: false });
    }
  }, []);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (restored.current || !initialOffset.current) {
        restored.current = true;
        scroll.detail = event.nativeEvent.contentOffset.y;
      }
    },
    [scroll],
  );
  const offset = useMemo(() => ({ x: 0, y: scroll.detail }), [scroll]);
  const viewOptions = useMemo(
    () => [
      { value: "table" as const, label: text("archive.view.table") },
      { value: "text" as const, label: text("archive.view.text") },
    ],
    [text],
  );
  if (memberKind(selected.path) === "other")
    return (
      <View style={styles.content}>
        <Alert
          variant="info"
          title={text("archive.noPreview.title")}
          description={text("archive.noPreview.detail", {
            type: selected.path.split(".").at(-1) ?? text("archive.noPreview.file"),
            size: sizeLabel(selected.member?.size ?? 0),
          })}
        />
      </View>
    );
  if (!current) return <ArchiveStatus text={text("archive.member.loading")} />;
  if (current.error) return <ArchiveStatus text={current.error} error />;
  const value = current.value;
  if (!value) return null;
  let body;
  if (table && view === "table") body = <ArchiveCsvTable table={table} text={text} />;
  else if (value.kind === "text") {
    const content = (
      <Text selectable style={styles.code}>
        {value.text}
      </Text>
    );
    body = wrap ? content : <ScrollView horizontal>{content}</ScrollView>;
  } else body = <ArchiveImage uri={value.uri} path={selected.path} />;
  return (
    <ScrollView
      ref={scrollView}
      testID="archive-member-scroll"
      contentOffset={offset}
      onScroll={onScroll}
      scrollEventThrottle={32}
      onContentSizeChange={restoreScroll}
    >
      <View style={styles.content}>
        {table ? (
          <SegmentedControl
            testID="archive-member-view"
            size="sm"
            value={view}
            onValueChange={setView}
            options={viewOptions}
          />
        ) : null}
        {body}
      </View>
    </ScrollView>
  );
}
function ArchiveDetail({
  selected,
  current,
  compact,
  back,
  scroll,
  model,
  previous,
  next,
  select,
  wrap,
  toggleWrap,
  isActive,
  memberView,
  setMemberView,
}: {
  memberView: "table" | "text";
  setMemberView(value: "table" | "text"): void;
  isActive(): boolean;
  wrap: boolean;
  toggleWrap(): void;
  model: ArchiveModel;
  previous: TreeRow | null;
  next: TreeRow | null;
  select(row: ArchiveTreeRow): void;
  selected?: ArchiveTreeRow;
  current?: MemberState;
  compact: boolean;
  back(): void;
  scroll: Navigation["scroll"];
}) {
  const { t } = useTranslation();
  const text = useCallback(
    (key: Parameters<typeof archiveText>[1], values?: Record<string, string | number>) =>
      archiveText(t, key, values),
    [t],
  );
  const wrapState = useMemo(() => ({ selected: wrap }), [wrap]);
  const copyPath = useCallback(() => selected?.path ?? "", [selected]);
  const copyText = useCallback(
    () => (current?.value?.kind === "text" ? current.value.text : ""),
    [current],
  );
  const previousFile = useCallback(() => {
    if (previous) select(previous);
  }, [previous, select]);
  const nextFile = useCallback(() => {
    if (next) select(next);
  }, [next, select]);
  const summary = summarizeArchive(model.members);
  if (!selected)
    return (
      <View style={styles.detail}>
        <View style={styles.center}>
          <Text style={styles.text}>{text("archive.summary.title")}</Text>
          <Text style={styles.muted}>
            {text("archive.summary.files", { count: summary.files })} ·{" "}
            {text("archive.summary.folders", { count: summary.folders })} ·{" "}
            {text("archive.summary.previewable", { count: summary.previewable })}
          </Text>
          <Text style={styles.muted}>
            {summary.types.map((type) => `${type.label}: ${type.count}`).join(" · ")}
          </Text>
          {summary.largest.map((member) => (
            <Text key={member.path} style={styles.muted}>
              {member.path} · {sizeLabel(member.size)}
            </Text>
          ))}
        </View>
      </View>
    );
  const member = selected.member!;
  return (
    <View style={styles.detail}>
      <View style={styles.memberHeader}>
        {compact && (
          <Button variant="ghost" size="sm" onPress={back}>
            {text("archive.back")}
          </Button>
        )}
        <View style={styles.actions}>
          <ReaderCopyButton label={text("archive.copyPath")} getText={copyPath} />
          <ReaderCopyButton
            label={text("archive.copyText")}
            disabled={current?.value?.kind !== "text"}
            getText={copyText}
          />
          <Button
            size="sm"
            variant="ghost"
            accessibilityState={wrapState}
            disabled={current?.value?.kind !== "text"}
            onPress={toggleWrap}
          >
            {text("archive.wrap")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={text("archive.previousFile")}
            disabled={!previous}
            onPress={previousFile}
          >
            {text("archive.previous")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={text("archive.nextFile")}
            disabled={!next}
            onPress={nextFile}
          >
            {text("archive.next")}
          </Button>
        </View>
        <Text selectable style={styles.text}>
          {selected.path}
        </Text>
        <SaveMember
          key={selected.path}
          bytes={current?.bytes}
          path={selected.path}
          isActive={isActive}
          text={text}
        />
        <Text style={styles.muted}>
          {sizeLabel(member.size)}
          {member.compressedSize === undefined
            ? ""
            : ` · ${sizeLabel(member.compressedSize)} in archive`}
          {member.modified ? ` · ${member.modified}` : ""}
        </Text>
      </View>
      <ArchiveMemberContent
        key={selected.path}
        selected={selected}
        current={current}
        scroll={scroll}
        wrap={wrap}
        memberView={memberView}
        setMemberView={setMemberView}
      />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  header: {
    padding: theme.spacing[3],
    gap: theme.spacing[1],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  body: { flex: 1, minHeight: 0, flexDirection: "row" },
  compact: { flexDirection: "column" },
  tree: {
    width: 280,
    maxWidth: "45%",
    borderRightWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[2],
    gap: theme.spacing[2],
  },
  full: { width: "100%", maxWidth: "100%", flex: 1 },
  // SearchField defaults to flex: 1 for horizontal filter rails. This is a stacked tree.
  search: { maxWidth: "100%", flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
  row: { padding: theme.spacing[2], gap: theme.spacing[1], borderRadius: theme.borderRadius.lg },
  selected: { backgroundColor: theme.colors.surface2 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  detail: { flex: 1, minWidth: 0, minHeight: 0 },
  memberHeader: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  center: {
    flex: 1,
    padding: theme.spacing[4],
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
  content: { padding: theme.spacing[4] },
  code: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.code,
    fontFamily: theme.fontFamily.mono,
  },
  image: { width: "100%", height: 360 },
}));
