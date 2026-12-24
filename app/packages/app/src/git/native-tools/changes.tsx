import { useGitToolsCopy } from "./use-copy";
import { useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import type { GitToolsModel, GitToolsState } from "./model";
import { commitDraftError } from "./commit-model";
import { filesOnSide, reviewHunks, reviewDiffFile, selectableLineIds } from "./diff-model";
import { GitImmutableDiff } from "./immutable-diff";
import { GitHunkLines } from "./line-review";
import { GitLineActions } from "./line-actions";
import type { GitConfirmation } from "./operation-sheet";
import { gitToolsStyles as styles } from "./styles";
import { GitFileReadMenu, type GitFileReadActions } from "./file-read-menu";
import { GitDesktopFiles, gitDesktopStyles } from "./desktop-files";
import { compactBranchLabel } from "@/git/compact-layout";

type Side = "staged" | "working";
type File = GitToolsSnapshot["files"][number];
function fileActionLabel(conflict: boolean, side: Side) {
  if (conflict) return "Mark resolved";
  return side === "staged" ? "Unstage" : "Stage";
}
function commitContext(state: GitToolsState, available: boolean) {
  const snapshot = state.snapshot;
  return {
    head: snapshot?.head ?? null,
    stagedCount: snapshot?.stagedCount ?? 0,
    conflictCount: snapshot?.files.filter((file) => file.conflict).length ?? 0,
    operation: snapshot?.inProgress ?? null,
    available,
    pending: state.pending,
  };
}
function manualCommitError(state: GitToolsState, enabled: boolean) {
  if (state.pending) return "A repository operation is running.";
  if (state.load === "loading") return "Refreshing repository data…";
  if (state.load === "error") return "Refresh repository data before committing.";
  return commitDraftError(state.draft, commitContext(state, enabled));
}
function statusLabel(file: File, side: Side) {
  if (file.conflict) return "Conflict";
  return (
    {
      A: "Added",
      D: "Deleted",
      R: "Renamed",
      C: "Copied",
      M: "Modified",
      T: "Type changed",
      "?": "Untracked",
    }[side === "staged" ? file.indexStatus : file.workingStatus] ?? "Changed"
  );
}

function FileRow({
  file,
  side,
  selected,
  enabled,
  size,
  select,
  execute,
  openFile,
  readActions,
}: {
  file: File;
  side: Side;
  selected: boolean;
  enabled: boolean;
  size: "sm" | "md";
  select: (path: string, side: Side) => void;
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  openFile: (path: string) => void;
  readActions?: GitFileReadActions;
}) {
  const copy = useGitToolsCopy();
  const fileReadActions = useMemo(
    () =>
      readActions
        ? {
            history: readActions.history,
            blame: readActions.blame,
            lfs: readActions.lfs,
            versions: file.conflict ? readActions.versions : undefined,
          }
        : undefined,
    [readActions, file.conflict],
  );
  const pathParts = file.path.split("/");
  const basename = pathParts.pop();
  const onPress = useCallback(() => select(file.path, side), [select, file.path, side]);
  const toggle = useCallback(() => {
    void execute({ kind: side === "staged" ? "unstage" : "stage", paths: [file.path] });
  }, [execute, side, file.path]);
  const resolve = useCallback(() => openFile(file.path), [openFile, file.path]);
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
  const selectionState = useMemo(() => ({ selected }), [selected]);
  const actionLabel = copy(fileActionLabel(file.conflict, side));
  const status = copy(statusLabel(file, side));
  const fullPath = file.originalPath ? `${file.originalPath} ${copy("→")} ${file.path}` : file.path;
  return (
    <View style={[styles.row, selected && styles.selected]}>
      <Pressable
        style={styles.rowBody}
        accessibilityRole="button"
        accessibilityLabel={`${status} ${fullPath}, ${copy(side === "working" ? "Working" : "Staged")}`}
        accessibilityState={selectionState}
        onPress={onPress}
        {...keyboardProps}
        testID={`git-tools-file-${side}-${file.path}`}
      >
        <Text style={styles.name} numberOfLines={1}>
          {basename}
        </Text>
        {pathParts.length ? (
          <Text style={styles.muted} numberOfLines={1} ellipsizeMode="middle">
            {pathParts.join("/")}
          </Text>
        ) : null}
        {file.originalPath ? (
          <Text style={styles.muted} numberOfLines={1} selectable>
            {fullPath}
          </Text>
        ) : null}
        <Text style={styles.muted}>{status}</Text>
      </Pressable>
      {file.conflict ? (
        <Button
          size={size}
          variant="ghost"
          onPress={resolve}
          testID={`git-tools-resolve-${file.path}`}
        >
          {copy("Open to resolve")}
        </Button>
      ) : null}
      <Button
        size={size}
        variant="ghost"
        style={size === "md" ? styles.toggle : undefined}
        onPress={toggle}
        disabled={!enabled}
        accessibilityLabel={`${actionLabel} ${file.path}`}
        testID={`git-tools-stage-toggle-${side}-${file.path}`}
      >
        {actionLabel}
      </Button>
      {side === "working" ? <GitFileReadMenu path={file.path} actions={fileReadActions} /> : null}
    </View>
  );
}

type CommitKeyPress = (event: {
  nativeEvent: { key: string; ctrlKey?: boolean; metaKey?: boolean; isComposing?: boolean };
  preventDefault?: () => void;
}) => void;

/**
 * Narrow commit form. The summary stays visible in a pinned bar; description and
 * amend options expand inside that same bar so they push the list instead of
 * covering it.
 */
function CompactCommitBar({
  state,
  error,
  size,
  summaryInput,
  bodyInput,
  summary,
  body,
  keyPress,
  amend,
  submit,
  expanded,
  onToggleExpanded,
  compactCommitLabel,
  branch,
  copy,
}: {
  state: GitToolsState;
  error: string | null;
  size: "sm" | "md";
  summaryInput: RefObject<EditingTextInputHandle | null>;
  bodyInput: RefObject<EditingTextInputHandle | null>;
  summary: (value: string) => void;
  body: (value: string) => void;
  keyPress: CommitKeyPress;
  amend: (value: boolean) => void;
  submit: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  compactCommitLabel: string;
  branch: string | null;
  copy: ReturnType<typeof useGitToolsCopy>;
}) {
  const expandedState = useMemo(() => ({ expanded }), [expanded]);
  return (
    <View style={styles.compactCommitBar} testID="git-tools-commit-composer">
      {expanded ? (
        <View style={styles.compactCommitExpanded}>
          <FormTextInput
            ref={bodyInput}
            size={size}
            initialValue={state.draft.body}
            resetKey={state.draftReset}
            onChangeText={body}
            multiline
            onKeyPress={keyPress}
            placeholder={copy("Description")}
            accessibilityLabel={copy("Description")}
            style={styles.compactDescription}
            testID="git-tools-body"
          />
          <Text style={styles.muted}>{copy("Commit options")}</Text>
          <CommitAmendOptions state={state} onAmend={amend} />
        </View>
      ) : null}
      <View style={styles.compactCommitRow}>
        <Button
          variant="ghost"
          size="md"
          leftIcon={expanded ? ChevronDown : ChevronRight}
          accessibilityLabel={`${copy("Description")}, ${copy("Commit options")}`}
          accessibilityState={expandedState}
          onPress={onToggleExpanded}
          style={styles.compactDetailsButton}
          testID="git-tools-commit-details"
        />
        <FormTextInput
          ref={summaryInput}
          size={size}
          initialValue={state.draft.summary}
          resetKey={state.draftReset}
          onChangeText={summary}
          onKeyPress={keyPress}
          placeholder={copy("Summary (required)")}
          accessibilityLabel={copy("Summary")}
          style={styles.compactSummary}
          testID="git-tools-summary"
        />
        <Button
          variant="default"
          size={size}
          onPress={submit}
          disabled={!!error}
          loading={state.pending}
          accessibilityLabel={
            branch ? copy("Commit to {{branch}}", { branch }) : compactCommitLabel
          }
          style={styles.compactCommitAction}
          testID="git-tools-commit"
        >
          {compactCommitLabel}
        </Button>
      </View>
      {state.draft.summary.length > 72 ? (
        <Text style={styles.compactCounter}>{state.draft.summary.length}/500</Text>
      ) : null}
      {error ? (
        <Text
          style={styles.muted}
          accessibilityLiveRegion="polite"
          testID="git-tools-commit-reason"
        >
          {copy(error)}
        </Text>
      ) : null}
    </View>
  );
}

function CommitComposer({
  state,
  model,
  enabled,
  confirm,
  desktop = false,
  compactLayout = false,
}: {
  state: GitToolsState;
  model: GitToolsModel;
  enabled: boolean;
  confirm: (value: GitConfirmation) => void;
  desktop?: boolean;
  compactLayout?: boolean;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [description, setDescription] = useState(!!state.draft.body);
  const [options, setOptions] = useState(state.draft.amend);
  // A saved body or amend choice must stay visible; otherwise the details stay
  // collapsed so the changed-file list keeps the height on phones.
  const [compactExpanded, setCompactExpanded] = useState(
    () => Boolean(state.draft.body) || state.draft.amend,
  );
  const toggleOptions = useCallback(() => setOptions((value) => !value), []);
  const toggleCompactExpanded = useCallback(() => setCompactExpanded((value) => !value), []);
  const summaryInput = useRef<EditingTextInputHandle>(null);
  const bodyInput = useRef<EditingTextInputHandle>(null);
  const prefill = useRef<string | null>(null);
  const snapshot = state.snapshot;
  const error = manualCommitError(state, enabled);
  const summary = useCallback(
    (value: string) => model.editDraft({ ...model.getState().draft, summary: value }),
    [model],
  );
  const body = useCallback(
    (value: string) => model.editDraft({ ...model.getState().draft, body: value }),
    [model],
  );
  const toggleDescription = useCallback(() => setDescription((value) => !value), []);
  const amend = useCallback(
    (value: boolean) => {
      const draft = model.getState().draft;
      let nextSummary = draft.summary;
      if (value && !draft.summary && !draft.body) {
        nextSummary = snapshot?.history[0]?.subject ?? "";
        prefill.current = nextSummary;
      }
      if (!value && prefill.current !== null && draft.summary === prefill.current && !draft.body)
        nextSummary = "";
      if (!value) prefill.current = null;
      if (nextSummary !== draft.summary) summaryInput.current?.replaceText(nextSummary);
      model.editDraft({ ...draft, summary: nextSummary, amend: value });
    },
    [model, snapshot],
  );
  const submit = useCallback(() => {
    const current = model.getState();
    const exactDraft = {
      ...current.draft,
      summary: summaryInput.current?.getText() ?? current.draft.summary,
      body: bodyInput.current?.getText() ?? current.draft.body,
    };
    model.editDraft(exactDraft);
    if (commitDraftError(exactDraft, commitContext(current, enabled)) || !current.snapshot) return;
    const operation: GitToolsOperation = {
      kind: "commit",
      summary: exactDraft.summary,
      ...(exactDraft.body ? { body: exactDraft.body } : {}),
      amend: exactDraft.amend,
    };
    if (exactDraft.amend)
      confirm({
        operation,
        snapshot: current.snapshot,
        title: "Amend last commit",
        message: copy(
          "Replace {{sha}} with the staged contents and this message. If already shared, other people may still have the previous commit.",
          { sha: current.snapshot.head?.slice(0, 7) ?? "" },
        ),
      });
    else void model.execute(operation);
  }, [enabled, model, confirm, copy]);
  const keyPress = useCallback(
    (event: {
      nativeEvent: { key: string; ctrlKey?: boolean; metaKey?: boolean; isComposing?: boolean };
      preventDefault?: () => void;
    }) => {
      if (event.nativeEvent.isComposing) return;
      if (
        event.nativeEvent.key === "Enter" &&
        (event.nativeEvent.ctrlKey || event.nativeEvent.metaKey)
      ) {
        event.preventDefault?.();
        submit();
      }
    },
    [submit],
  );
  const summaryCounter = useMemo(
    () =>
      state.draft.summary.length > 72 ? (
        <Text style={styles.muted}>{state.draft.summary.length}/500</Text>
      ) : undefined,
    [state.draft.summary.length],
  );
  const compactCommitLabel = useMemo(() => {
    const branch = compactBranchLabel(snapshot?.branch ?? null, 12);
    return branch
      ? copy("Commit to {{branch}}", { branch })
      : copy("Commit {{count}} staged files", { count: snapshot?.stagedCount ?? 0 });
  }, [snapshot?.branch, snapshot?.stagedCount, copy]);
  if (compactLayout)
    return (
      <CompactCommitBar
        state={state}
        error={error}
        size={size}
        summaryInput={summaryInput}
        bodyInput={bodyInput}
        summary={summary}
        body={body}
        keyPress={keyPress}
        amend={amend}
        submit={submit}
        expanded={compactExpanded}
        onToggleExpanded={toggleCompactExpanded}
        compactCommitLabel={compactCommitLabel}
        branch={snapshot?.branch ?? null}
        copy={copy}
      />
    );
  return (
    <WideCommitComposer
      state={state}
      desktop={desktop}
      size={size}
      summaryInput={summaryInput}
      bodyInput={bodyInput}
      summary={summary}
      body={body}
      keyPress={keyPress}
      description={description}
      toggleDescription={toggleDescription}
      options={options}
      toggleOptions={toggleOptions}
      amend={amend}
      submit={submit}
      error={error}
      snapshot={snapshot}
      summaryCounter={summaryCounter}
      copy={copy}
    />
  );
}

function WideCommitComposer({
  state,
  desktop,
  size,
  summaryInput,
  bodyInput,
  summary,
  body,
  keyPress,
  description,
  toggleDescription,
  options,
  toggleOptions,
  amend,
  submit,
  error,
  snapshot,
  summaryCounter,
  copy,
}: {
  state: GitToolsState;
  desktop: boolean;
  size: "sm" | "md";
  summaryInput: RefObject<EditingTextInputHandle | null>;
  bodyInput: RefObject<EditingTextInputHandle | null>;
  summary: (value: string) => void;
  body: (value: string) => void;
  keyPress: CommitKeyPress;
  description: boolean;
  toggleDescription: () => void;
  options: boolean;
  toggleOptions: () => void;
  amend: (value: boolean) => void;
  submit: () => void;
  error: string | null;
  snapshot: GitToolsState["snapshot"];
  summaryCounter: ReactNode;
  copy: ReturnType<typeof useGitToolsCopy>;
}) {
  return (
    <View
      style={desktop ? gitDesktopStyles.footer : styles.footer}
      testID="git-tools-commit-composer"
    >
      {desktop ? (
        <FormTextInput
          ref={summaryInput}
          size={size}
          initialValue={state.draft.summary}
          resetKey={state.draftReset}
          onChangeText={summary}
          onKeyPress={keyPress}
          placeholder={copy("Summary (required)")}
          accessibilityLabel={copy("Summary")}
          testID="git-tools-summary"
        />
      ) : (
        <Field label={copy("Summary")} trailing={summaryCounter}>
          <FormTextInput
            ref={summaryInput}
            size={size}
            initialValue={state.draft.summary}
            resetKey={state.draftReset}
            onChangeText={summary}
            onKeyPress={keyPress}
            accessibilityLabel={copy("Summary")}
            testID="git-tools-summary"
          />
        </Field>
      )}
      {!desktop ? (
        <Button size={size} variant="ghost" onPress={toggleDescription}>
          {copy(description ? "Hide description" : "Add description")}
        </Button>
      ) : null}
      {desktop ? (
        <FormTextInput
          ref={bodyInput}
          size={size}
          initialValue={state.draft.body}
          resetKey={state.draftReset}
          onChangeText={body}
          multiline
          onKeyPress={keyPress}
          placeholder={copy("Description")}
          accessibilityLabel={copy("Description")}
          style={gitDesktopStyles.description}
          testID="git-tools-body"
        />
      ) : null}
      {!desktop && description ? (
        <Field label={copy("Description")}>
          <FormTextInput
            ref={bodyInput}
            size={size}
            initialValue={state.draft.body}
            resetKey={state.draftReset}
            onChangeText={body}
            multiline
            onKeyPress={keyPress}
            accessibilityLabel={copy("Description")}
            testID="git-tools-body"
          />
        </Field>
      ) : null}
      {desktop ? (
        <CommitOptionsToggle open={options} touch={size === "md"} onToggle={toggleOptions} />
      ) : null}
      {!desktop || options ? <CommitAmendOptions state={state} onAmend={amend} /> : null}
      <Button
        variant={desktop ? "default" : undefined}
        onPress={submit}
        size={desktop ? size : "md"}
        style={desktop ? gitDesktopStyles.commit : undefined}
        disabled={!!error}
        loading={state.pending}
        testID="git-tools-commit"
      >
        {state.draft.amend ? copy("Amend last commit") : commitButtonLabel(desktop, snapshot, copy)}
      </Button>
      {error ? (
        <Text
          style={styles.muted}
          accessibilityLiveRegion="polite"
          testID="git-tools-commit-reason"
        >
          {copy(error)}
        </Text>
      ) : null}
      {!desktop ? (
        <Text style={styles.muted}>
          {copy("Git actions ▸ Commit stages everything and writes a message for you.")}
        </Text>
      ) : null}
    </View>
  );
}

/** Discloses the guarded Amend controls; phones get the shared 44-point target. */
function CommitOptionsToggle({
  open,
  touch,
  onToggle,
}: {
  open: boolean;
  touch: boolean;
  onToggle: () => void;
}) {
  const copy = useGitToolsCopy();
  const state = useMemo(() => ({ expanded: open }), [open]);
  return (
    <Button
      size={touch ? "md" : "sm"}
      variant="ghost"
      leftIcon={open ? ChevronDown : ChevronRight}
      style={[gitDesktopStyles.options, touch && gitDesktopStyles.touchOptions]}
      onPress={onToggle}
      accessibilityState={state}
    >
      {copy("Commit options")}
    </Button>
  );
}

function CommitAmendOptions({
  state,
  onAmend,
}: {
  state: GitToolsState;
  onAmend: (value: boolean) => void;
}) {
  const copy = useGitToolsCopy();
  const snapshot = state.snapshot;
  return (
    <>
      <View style={styles.actions}>
        <Switch
          value={state.draft.amend}
          onValueChange={onAmend}
          disabled={state.pending}
          accessibilityLabel={copy("Amend last commit")}
          testID="git-tools-amend"
        />
        <Text style={styles.text}>{copy("Amend last commit")}</Text>
      </View>
      {state.draft.amend ? (
        <View style={styles.warning}>
          <Text style={styles.muted}>
            {copy(
              "Amending replaces {{sha}} “{{subject}}”. If already pushed, others may have it and you will need to force-push, which is not available here.",
              {
                sha: snapshot?.head?.slice(0, 7) ?? "",
                subject: snapshot?.history[0]?.subject ?? "",
              },
            )}
          </Text>
          {!snapshot?.stagedCount ? (
            <Text style={styles.muted}>{copy("Message only — no staged changes included.")}</Text>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

/** The side switch and file action share one size, with touch targets on phones. */
function reviewHeaderSize(compact: boolean, paneHeader?: boolean) {
  if (compact) return "md";
  return paneHeader ? "sm" : "sm";
}

function desktopActionSize(compact: boolean, desktop?: boolean) {
  if (compact) return "md";
  return desktop ? "sm" : "sm";
}

function commitButtonLabel(
  desktop: boolean,
  snapshot: GitToolsSnapshot | null,
  copy: ReturnType<typeof useGitToolsCopy>,
) {
  if (desktop && snapshot?.branch) return copy("Commit to {{branch}}", { branch: snapshot.branch });
  return copy("Commit {{count}} staged files", { count: snapshot?.stagedCount ?? 0 });
}

function DiffHunk({
  hunk,
  side,
  enabled,
  stage,
  state,
  model,
  selecting,
  desktop,
  showLines = true,
}: {
  state: GitToolsState;
  model: GitToolsModel;
  selecting: boolean;
  hunk: ReturnType<typeof reviewHunks>[number];
  side: Side;
  enabled: boolean;
  stage: (id: string) => void;
  desktop?: boolean;
  showLines?: boolean;
}) {
  const copy = useGitToolsCopy();
  const compact = useIsCompactFormFactor();
  const press = useCallback(() => stage(hunk.id), [stage, hunk.id]);
  const desktopHeader = desktop && !compact;
  const lines = (
    <GitHunkLines
      hunk={hunk}
      selecting={
        selecting &&
        !state.lineSelectionUnavailable &&
        (state.lineSelectionSupported || (state.discardSupported && state.side === "working"))
      }
      selectedIds={state.selectedLineIds}
      enabled={enabled}
      toggle={model.toggleLine}
    />
  );
  const visibleLines = showLines ? lines : null;
  return (
    <View style={hunkStyle(desktop, desktopHeader)} testID={`git-tools-hunk-${hunk.id}`}>
      <View style={desktopHeader ? gitDesktopStyles.hunkHeader : styles.actions}>
        <Text
          style={[styles.mono, desktopHeader ? gitDesktopStyles.hunkHeaderText : styles.path]}
          numberOfLines={desktopHeader ? 1 : undefined}
        >
          {hunk.header}
        </Text>
        <Button
          variant="outline"
          size={desktopActionSize(compact, desktop)}
          style={compact ? styles.toggle : undefined}
          onPress={press}
          disabled={!enabled}
          testID={`git-tools-hunk-action-${hunk.id.slice(0, 8)}`}
        >
          {copy(side === "working" ? "Stage hunk" : "Unstage hunk")}
        </Button>
      </View>
      {desktopHeader ? (
        <View style={gitDesktopStyles.hunkLines}>{visibleLines}</View>
      ) : (
        visibleLines
      )}
    </View>
  );
}

function hunkStyle(desktop?: boolean, desktopHeader?: boolean) {
  if (desktopHeader) return gitDesktopStyles.hunk;
  return desktop ? gitDesktopStyles.compactHunk : styles.hunk;
}

function DiffReviewHeader({
  compactLayout,
  paneHeader,
  compact,
  headerSize,
  back,
  pathLabel,
  side,
  sideOptions,
  changeSide,
  fileStage,
  stageDisabled,
  copy,
}: {
  compactLayout: boolean;
  paneHeader: boolean;
  compact: boolean;
  headerSize: ReturnType<typeof reviewHeaderSize>;
  back?: () => void;
  pathLabel: string;
  side: Side;
  sideOptions: { value: Side; label: string; testID: string }[];
  changeSide: (side: Side) => void;
  fileStage: () => void;
  stageDisabled: boolean;
  copy: ReturnType<typeof useGitToolsCopy>;
}) {
  if (compactLayout)
    return (
      <View style={styles.compactDiffBar} testID="git-tools-diff-actions">
        <View style={styles.compactDiffTopRow}>
          {back ? (
            <Button
              variant="ghost"
              size={compact ? "md" : "sm"}
              style={styles.readBack}
              onPress={back}
            >
              {copy("‹ All files")}
            </Button>
          ) : null}
          <Text
            style={[styles.name, styles.compactDiffPath]}
            numberOfLines={1}
            ellipsizeMode="middle"
            selectable
          >
            {pathLabel}
          </Text>
        </View>
        <View style={styles.compactDiffControlRow}>
          <SegmentedControl
            size={compact ? "md" : "sm"}
            value={side}
            options={sideOptions}
            onValueChange={changeSide}
          />
          <Button
            variant="outline"
            size={compact ? "md" : "sm"}
            onPress={fileStage}
            disabled={stageDisabled}
            testID={side === "working" ? "git-tools-stage-file" : "git-tools-unstage-file"}
          >
            {copy(side === "working" ? "Stage file" : "Unstage file")}
          </Button>
        </View>
      </View>
    );
  return (
    <View style={paneHeader ? gitDesktopStyles.diffHeader : styles.stack}>
      {back ? (
        <Button variant="ghost" size={compact ? "md" : "sm"} style={styles.readBack} onPress={back}>
          {copy("‹ All files")}
        </Button>
      ) : null}
      <Text style={[styles.name, paneHeader && gitDesktopStyles.diffPath]} selectable>
        {pathLabel}
      </Text>
      <View style={styles.actions}>
        <SegmentedControl
          size={headerSize}
          value={side}
          options={sideOptions}
          onValueChange={changeSide}
        />
        <Button
          variant="outline"
          size={headerSize}
          onPress={fileStage}
          disabled={stageDisabled}
          testID={side === "working" ? "git-tools-stage-file" : "git-tools-unstage-file"}
        >
          {copy(side === "working" ? "Stage file" : "Unstage file")}
        </Button>
      </View>
    </View>
  );
}

function DiffReview({
  state,
  model,
  enabled,
  select,
  back,
  confirm,
  emptyContent,
  desktop,
  compactLayout = false,
}: {
  state: GitToolsState;
  model: GitToolsModel;
  enabled: boolean;
  select: (path: string | null, side: Side) => void;
  back?: () => void;
  confirm: (value: GitConfirmation) => void;
  emptyContent?: ReactNode;
  desktop?: boolean;
  compactLayout?: boolean;
}) {
  const copy = useGitToolsCopy();
  const compact = useIsCompactFormFactor();
  const [selecting, setSelecting] = useState(false);
  const paneHeader = desktop && !back && !compactLayout;
  const headerSize = reviewHeaderSize(compact, paneHeader);
  const sideOptions = useMemo(
    () => [
      { value: "working" as const, label: copy("Working"), testID: "git-tools-working" },
      { value: "staged" as const, label: copy("Staged"), testID: "git-tools-staged" },
    ],
    [copy],
  );
  const changeSide = useCallback(
    (side: Side) => select(state.selectedPath, side),
    [select, state.selectedPath],
  );
  const diff = state.diff;
  const originalPath = state.snapshot?.files.find(
    (file) => file.path === state.selectedPath,
  )?.originalPath;

  const stage = useCallback(
    (id: string) => {
      if (!diff || !enabled) return;
      void model.execute({
        kind: diff.side === "working" ? "stageHunks" : "unstageHunks",
        path: diff.path,
        diffToken: diff.diffToken,
        hunkIds: [id],
      });
    },
    [diff, enabled, model],
  );
  const fileStage = useCallback(() => {
    if (state.selectedPath)
      void model.execute({
        kind: state.side === "working" ? "stage" : "unstage",
        paths: [state.selectedPath],
      });
  }, [model, state.selectedPath, state.side]);
  const pathLabel = originalPath
    ? `${originalPath} ${copy("→")} ${state.selectedPath}`
    : (state.selectedPath ?? "");
  const stageDisabled = !enabled || state.deniedPath === state.selectedPath;
  if (!state.selectedPath || state.snapshot?.files.length === 0)
    return (
      emptyContent ?? (
        <View style={styles.stack}>
          <Text style={styles.muted}>
            {copy("Select a file to review its working or staged changes.")}
          </Text>
        </View>
      )
    );
  return (
    <View style={styles.root} testID="git-tools-diff">
      {compactLayout ? (
        <DiffReviewHeader
          compactLayout
          paneHeader={false}
          compact={compact}
          headerSize={headerSize}
          back={back}
          pathLabel={pathLabel}
          side={state.side}
          sideOptions={sideOptions}
          changeSide={changeSide}
          fileStage={fileStage}
          stageDisabled={stageDisabled}
          copy={copy}
        />
      ) : null}
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.diffReviewContent}
        keyboardShouldPersistTaps="handled"
        testID="git-tools-diff-scroll"
      >
        {compactLayout ? null : (
          <DiffReviewHeader
            compactLayout={false}
            paneHeader={paneHeader ?? false}
            compact={compact}
            headerSize={headerSize}
            back={back}
            pathLabel={pathLabel}
            side={state.side}
            sideOptions={sideOptions}
            changeSide={changeSide}
            fileStage={fileStage}
            stageDisabled={stageDisabled}
            copy={copy}
          />
        )}
        <GitLineActions
          state={state}
          model={model}
          enabled={enabled}
          selecting={selecting}
          onSelecting={setSelecting}
          confirm={confirm}
        />
        <GitDiffContent
          state={state}
          model={model}
          selecting={selecting}
          enabled={enabled}
          stage={stage}
          desktop={desktop}
        />
      </ScrollView>
    </View>
  );
}

export function GitChanges({
  state,
  model,
  wide,
  enabled,
  select,
  openFile,
  confirm,
  reviewOpen,
  onCloseReview,
  readActions,
  desktop = false,
  railHeader,
  query = "",
  onQueryChange,
  emptyContent,
}: {
  state: GitToolsState;
  model: GitToolsModel;
  wide: boolean;
  enabled: boolean;
  select: (path: string | null, side: Side) => void;
  openFile: (path: string) => void;
  confirm: (value: GitConfirmation) => void;
  reviewOpen: boolean;
  onCloseReview: () => void;
  readActions?: GitFileReadActions;
  desktop?: boolean;
  railHeader?: ReactNode;
  query?: string;
  onQueryChange?: (query: string) => void;
  emptyContent?: ReactNode;
}) {
  const copy = useGitToolsCopy();
  const [bulk, setBulk] = useState<string | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const bulkRun = useRef(false);
  const controlsEnabled = enabled && !bulkPending;
  const snapshot = state.snapshot;
  const execute = useCallback((operation: GitToolsOperation) => model.execute(operation), [model]);
  const onBulk = useCallback(
    async (side: Side) => {
      if (!snapshot || !enabled || bulkRun.current) return;
      const paths = filesOnSide(snapshot, side)
        .filter((file) => !file.conflict)
        .map((file) => file.path);
      bulkRun.current = true;
      setBulkPending(true);
      setBulk(
        copy(side === "working" ? "Staging {{count}} files…" : "Unstaging {{count}} files…", {
          count: paths.length,
        }),
      );
      try {
        for (let index = 0; index < paths.length; index += 200) {
          const succeeded = await model.execute(
            {
              kind: side === "working" ? "stage" : "unstage",
              paths: paths.slice(index, index + 200),
            },
            model.getState().snapshot,
            true,
          );
          if (!succeeded) {
            model.reportNotice(
              copy(
                "Only {{completed}} of {{total}} files were processed. Refresh and inspect the index before retrying.",
                { completed: index, total: paths.length },
              ),
            );
            return;
          }
        }
        model.reportNotice(
          copy(side === "working" ? "Staged {{count}} files." : "Unstaged {{count}} files.", {
            count: paths.length,
          }),
        );
      } finally {
        bulkRun.current = false;
        setBulkPending(false);
        setBulk(null);
      }
    },
    [snapshot, enabled, model, copy],
  );
  const stageAll = useCallback(() => {
    void onBulk("working");
  }, [onBulk]);
  const unstageAll = useCallback(() => {
    void onBulk("staged");
  }, [onBulk]);
  const lists =
    desktop && snapshot && onQueryChange ? (
      <GitDesktopFiles
        snapshot={snapshot}
        selectedPath={state.selectedPath}
        selectedSide={state.side}
        enabled={controlsEnabled}
        deniedPath={state.deniedPath}
        select={select}
        execute={execute}
        openFile={openFile}
        readActions={readActions}
        query={query}
        onQueryChange={onQueryChange}
        header={railHeader}
        stageAll={stageAll}
        unstageAll={unstageAll}
        progress={bulk}
      />
    ) : (
      <LegacyFiles
        state={state}
        controlsEnabled={controlsEnabled}
        bulk={bulk}
        stageAll={stageAll}
        unstageAll={unstageAll}
        select={select}
        execute={execute}
        openFile={openFile}
        readActions={readActions}
      />
    );
  return (
    <View style={styles.root} testID="git-tools-view-changes">
      {wide ? (
        <View style={styles.columns}>
          <View style={desktop ? gitDesktopStyles.rail : styles.rail}>
            {lists}
            <CommitComposer
              state={state}
              model={model}
              enabled={controlsEnabled}
              confirm={confirm}
              desktop={desktop}
            />
          </View>
          <View style={desktop ? gitDesktopStyles.detail : styles.root}>
            <DiffReview
              state={state}
              model={model}
              enabled={controlsEnabled}
              select={select}
              confirm={confirm}
              emptyContent={emptyContent}
              desktop={desktop}
            />
          </View>
        </View>
      ) : (
        <>
          {reviewOpen && state.selectedPath ? (
            <DiffReview
              state={state}
              model={model}
              enabled={controlsEnabled}
              select={select}
              back={onCloseReview}
              confirm={confirm}
              emptyContent={emptyContent}
              desktop={desktop}
              compactLayout
            />
          ) : (
            lists
          )}
          <CommitComposer
            state={state}
            model={model}
            enabled={controlsEnabled}
            confirm={confirm}
            desktop={desktop}
            compactLayout
          />
        </>
      )}
    </View>
  );
}

function LegacyFiles({
  state,
  controlsEnabled,
  bulk,
  stageAll,
  unstageAll,
  select,
  execute,
  openFile,
  readActions,
}: {
  state: GitToolsState;
  controlsEnabled: boolean;
  bulk: string | null;
  stageAll: () => void;
  unstageAll: () => void;
  select: (path: string | null, side: Side) => void;
  execute: (operation: GitToolsOperation) => Promise<boolean>;
  openFile: (path: string) => void;
  readActions?: GitFileReadActions;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const snapshot = state.snapshot;
  const conflicts = snapshot?.files.filter((file) => file.conflict) ?? [];
  const staged = snapshot ? filesOnSide(snapshot, "staged") : [];
  const working = snapshot ? filesOnSide(snapshot, "working").filter((file) => !file.conflict) : [];
  return (
    <ScrollView style={styles.root}>
      {bulk ? (
        <Text style={[styles.muted, styles.stack]} accessibilityLiveRegion="polite">
          {bulk}
        </Text>
      ) : null}
      {conflicts.length ? (
        <>
          <View style={styles.header}>
            <Text style={styles.name}>
              {copy("Conflicts ({{count}})", { count: conflicts.length })}
            </Text>
          </View>
          {conflicts.map((file) => (
            <FileRow
              key={file.path}
              file={file}
              side="working"
              selected={state.selectedPath === file.path}
              enabled={controlsEnabled && state.deniedPath !== file.path}
              size={size}
              select={select}
              execute={execute}
              openFile={openFile}
              readActions={readActions}
            />
          ))}
        </>
      ) : null}
      <View style={styles.header}>
        <Text style={styles.name}>{copy("Staged ({{count}})", { count: staged.length })}</Text>
        <Button
          size={size}
          variant="ghost"
          onPress={unstageAll}
          disabled={!controlsEnabled || !staged.length}
        >
          {copy("Unstage all")}
        </Button>
      </View>
      {staged.map((file) => (
        <FileRow
          key={file.path}
          file={file}
          side="staged"
          selected={state.selectedPath === file.path && state.side === "staged"}
          enabled={controlsEnabled && state.deniedPath !== file.path}
          size={size}
          select={select}
          execute={execute}
          openFile={openFile}
          readActions={readActions}
        />
      ))}
      <View style={styles.header}>
        <Text style={styles.name}>{copy("Changes ({{count}})", { count: working.length })}</Text>
        <Button
          size={size}
          variant="ghost"
          onPress={stageAll}
          disabled={!controlsEnabled || !working.length}
        >
          {copy("Stage all")}
        </Button>
      </View>
      {working.map((file) => (
        <FileRow
          key={file.path}
          file={file}
          side="working"
          selected={state.selectedPath === file.path && state.side === "working"}
          enabled={controlsEnabled && state.deniedPath !== file.path}
          size={size}
          select={select}
          execute={execute}
          openFile={openFile}
          readActions={readActions}
        />
      ))}
      {!snapshot?.files.length ? (
        <Text style={[styles.muted, styles.stack]}>{copy("No uncommitted changes.")}</Text>
      ) : null}
    </ScrollView>
  );
}

function GitDiffContent({
  state,
  model,
  selecting,
  enabled,
  stage,
  desktop,
}: {
  model: GitToolsModel;
  selecting: boolean;
  state: GitToolsState;
  enabled: boolean;
  stage: (id: string) => void;
  desktop?: boolean;
}) {
  const copy = useGitToolsCopy();
  const diff = state.diff;
  const hunks = useMemo(() => (diff ? reviewHunks(diff) : []), [diff]);
  const lineIds = useMemo(() => (diff ? selectableLineIds(diff) : []), [diff]);
  const originalPath = state.snapshot?.files.find(
    (file) => file.path === state.selectedPath,
  )?.originalPath;
  const file = useMemo(
    () => (diff ? reviewDiffFile(diff, originalPath) : null),
    [diff, originalPath],
  );
  const retry = useCallback(() => {
    void model.retryDiff();
  }, [model]);
  if (state.diffLoad === "loading")
    return <Text style={[styles.muted, styles.stack]}>{copy("Loading diff…")}</Text>;
  if (state.diffLoad === "error")
    return (
      <View style={styles.stack} testID="git-tools-diff-error">
        <Text style={styles.muted}>
          {copy(
            state.diffNotice ??
              "GIT_TOOLS_DIFF_FAILED: This diff could not be loaded. Refresh and select the file again.",
          )}
        </Text>
        <Button
          variant="outline"
          size="sm"
          disabled={!model.canRefresh()}
          onPress={retry}
          testID="git-tools-retry-diff"
        >
          {copy("Retry")}
        </Button>
      </View>
    );
  if (state.diffLoad === "idle" && !diff) return null;
  const lineSelecting = selecting && lineIds.length > 0;
  if (hunks.length && lineSelecting)
    return (
      <ScrollView
        style={styles.diffDocumentViewport}
        keyboardShouldPersistTaps="handled"
        testID="git-tools-line-review-scroll"
      >
        {hunks.map((hunk) => (
          <DiffHunk
            key={hunk.id}
            hunk={hunk}
            model={model}
            state={state}
            selecting={lineSelecting}
            side={state.side}
            enabled={enabled && state.diffLoad === "loaded"}
            stage={stage}
            desktop={desktop}
          />
        ))}
      </ScrollView>
    );
  if (file && (hunks.length || file.status === "binary"))
    return (
      <View style={styles.diffDocumentViewport} testID="git-tools-diff-document">
        {hunks.length ? (
          <ScrollView
            horizontal
            style={styles.diffHunkToolbar}
            contentContainerStyle={styles.diffHunkActions}
          >
            {hunks.map((hunk) => (
              <DiffHunk
                key={hunk.id}
                hunk={hunk}
                model={model}
                state={state}
                selecting={false}
                side={state.side}
                enabled={enabled && state.diffLoad === "loaded"}
                stage={stage}
                desktop={desktop}
                showLines={false}
              />
            ))}
          </ScrollView>
        ) : null}
        <GitImmutableDiff key={`${file.path}:${state.side}`} file={file} />
      </View>
    );
  return (
    <View style={styles.stack}>
      <Text style={styles.muted}>
        {copy(
          diff?.text
            ? "Hunk staging is not available for this file; use Stage file or Unstage file."
            : "No changes on this side of the file.",
        )}
      </Text>
      {diff?.text ? <ScrollableCodeSurface>{diff.text}</ScrollableCodeSurface> : null}
    </View>
  );
}
