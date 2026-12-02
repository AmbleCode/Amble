import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { CloudCheckpointClient } from "./checkpoint-client";
import {
  openCloudCheckpointModel,
  type CloudCheckpointModel,
  type CloudCheckpointState,
} from "./checkpoint-model";
import { useCloudAccountModel } from "./use-account-model";
import { waitForImportedRevision } from "./import-wait";
import { cloudProjectSyncLabel } from "./project-sync-status";
import type { CloudProjectSyncReport } from "@getpaseo/protocol/cloud-workspace-checkpoints";

export interface CloudCheckpointControlsProps {
  client: CloudCheckpointClient;
  sourceLabel: string;
  cloudLabel: string;
  latestCloudRevision?: string;
  /** Last materialized revision reported by the cloud computer, never the receipt. */
  importedRevision?: string | null;
  /** Asks the account owner for the cloud computer's current imported revision. */
  waitForImport?(revision: string): Promise<string | null>;
  /** Runs after the cloud computer confirms the imported revision. */
  onTransferred?(): void;
  /** Source host advertises `cloudProjectSync`; shows its automatic project sync state. */
  projectSync?: boolean;
}

/** Reads only the host's `sync.status`; a failed read is unavailable, never a stale state. */
function ProjectSyncRow({ client, active }: { client: CloudCheckpointClient; active: boolean }) {
  const [report, setReport] = useState<CloudProjectSyncReport | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const read = async () => {
      let next: CloudProjectSyncReport | null = null;
      try {
        next = await client.request({
          action: "sync.status",
          workspaceId: client.scope.workspaceId,
          cloudComputerId: client.scope.cloudComputerId,
        });
      } catch {
        next = null;
      }
      if (live) setReport(next);
    };
    void read();
    const interval = setInterval(() => void read(), 30_000);
    return () => {
      live = false;
      clearInterval(interval);
    };
  }, [client, active]);
  const label = cloudProjectSyncLabel(report);
  return (
    <SettingsRow
      label="Automatic cloud copy"
      hint={label.hint ? `${label.title} · ${label.hint}` : label.title}
      testID="cloud-project-sync-status"
    />
  );
}

/** Source replacement and account notifications each own their model lifetime. */
export function CloudCheckpointControls(props: CloudCheckpointControlsProps) {
  const [source, setSource] = useState({ client: props.client, revision: 0 });
  if (source.client !== props.client)
    setSource({ client: props.client, revision: source.revision + 1 });
  return (
    <CheckpointAccountScope
      key={JSON.stringify([source.revision, props.client.scope])}
      {...props}
    />
  );
}

function CheckpointAccountScope(props: CloudCheckpointControlsProps) {
  const { model, revision } = useCloudAccountModel(() => openCloudCheckpointModel(props.client));
  return <CheckpointScope key={revision} {...props} model={model} />;
}

function CheckpointText({
  label,
  value,
  edit,
  disabled,
  multiline = false,
}: {
  label: string;
  value: string;
  edit(value: string): void;
  disabled: boolean;
  multiline?: boolean;
}) {
  const ref = useRef<EditingTextInputHandle>(null);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  useEffect(() => {
    if (ref.current && ref.current.getText() !== value) ref.current.replaceText(value);
  }, [value]);
  return (
    <Field label={label}>
      <FormTextInput
        ref={ref}
        initialValue={value}
        onChangeText={edit}
        size={size}
        accessibilityLabel={label}
        editable={!disabled}
        multiline={multiline}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </Field>
  );
}

function departureSuggestion(
  imported: string | null | undefined,
  acknowledged: string | null | undefined,
): string | null {
  if (imported) return imported;
  return acknowledged ?? null;
}

/** Fills the return departure once per transferred revision without overwriting a choice. */
function useDepartureSuggestion(
  model: CloudCheckpointModel,
  suggested: string | null,
  current: string,
) {
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!suggested || suggested === applied.current) return;
    applied.current = suggested;
    if (!current) model.edit("departureRevision", suggested);
  }, [suggested, current, model]);
}

function CheckpointScope({
  model,
  client,
  projectSync,
  sourceLabel,
  cloudLabel,
  latestCloudRevision,
  importedRevision,
  waitForImport,
  onTransferred,
}: CloudCheckpointControlsProps & { model: CloudCheckpointModel }) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  useEffect(() => () => model.detach(), [model]);
  const [importWait, setImportWait] = useState<{
    revision: string;
    phase: "waiting" | "ready" | "unconfirmed";
  } | null>(null);
  const importLifetime = useRef(0);
  const retireImportWait = useCallback(() => {
    importLifetime.current++;
  }, []);
  useEffect(() => retireImportWait, [retireImportWait]);
  const visible = usePanelVisible();
  const retainedActive = useRetainedPanelActive();
  const active = visible && retainedActive;
  const size = useIsCompactFormFactor() ? "md" : "sm";
  useEffect(() => {
    model.setActive(active);
    if (!active) {
      setImportWait((previous) =>
        previous?.phase === "waiting" ? { ...previous, phase: "unconfirmed" } : previous,
      );
      return;
    }
    const interval = setInterval(() => {
      if (!model.getState().busy) void model.refresh();
    }, 30_000);
    return () => {
      clearInterval(interval);
      model.setActive(false);
      retireImportWait();
    };
  }, [model, active, retireImportWait]);
  useDepartureSuggestion(
    model,
    departureSuggestion(importedRevision, state.status?.lastSuccessfulSync?.revision),
    state.departureRevision,
  );
  const blocked = state.busy || state.unknown;
  const send = useCallback(async () => {
    const review = state.review;
    if (!review || !active) return;
    const generation = ++importLifetime.current;
    await model.withReview(async () => {
      if (
        await confirmDialog({
          title: "Send checkpoint to cloud?",
          message: `${sourceLabel} \u2192 ${cloudLabel}\n${review.manifest.files.length} selected files, ${review.manifest.totalBytes.toLocaleString()} bytes.\nThis sends the reviewed project files and Git metadata. Common credential and dependency paths are excluded; inspect your selected files for other secrets.`,
          confirmLabel: "Create and send checkpoint",
          cancelLabel: "Keep reviewing",
        })
      ) {
        if (generation !== importLifetime.current) return;
        await model.send(review);
        const after = model.getState();
        if (generation !== importLifetime.current || after.error || after.unknown || !waitForImport)
          return;
        setImportWait({ revision: review.revision, phase: "waiting" });
        const result = await waitForImportedRevision({
          revision: review.revision,
          poll: () => waitForImport(review.revision),
          isCurrent: () => generation === importLifetime.current,
        });
        if (generation !== importLifetime.current) return;
        setImportWait({ revision: review.revision, phase: result });
        if (result === "ready") onTransferred?.();
      }
    });
  }, [state.review, model, sourceLabel, cloudLabel, waitForImport, onTransferred, active]);
  const restore = useCallback(async () => {
    const review = state.returnReview;
    if (!review) return;
    const safe = review.files.filter((file) => file.action === "apply").length;
    const conflicts = review.files.filter((file) => file.action === "conflict").length;
    await model.withReview(async () => {
      if (
        await confirmDialog({
          title: "Apply cloud changes locally?",
          message: `${cloudLabel} → ${sourceLabel}\nApply ${safe} safe file changes. ${conflicts} conflicting files remain for manual resolution. Local edits are checked again before writes. Git branches and history are not overwritten.`,
          confirmLabel: "Apply safe changes",
          cancelLabel: "Keep reviewing",
        })
      )
        await model.applyReturn(review);
    });
  }, [state.returnReview, model, sourceLabel, cloudLabel]);
  const continuous = useCallback(async () => {
    const enabled = state.status?.continuous.enabled === true;
    await model.withReview(async () => {
      if (
        !enabled &&
        !(await confirmDialog({
          title: "Keep reviewed files in sync?",
          message: `${sourceLabel} sends changes to the last reviewed file set every minute while it is available. Review files for secrets before enabling. Cloud work continues independently when this source computer disconnects.`,
          confirmLabel: "Enable continuous checkpointing",
          cancelLabel: "Cancel",
        }))
      )
        return;
      await model.continuous(!enabled);
    });
  }, [state.status?.continuous.enabled, model, sourceLabel]);
  const refreshStatus = useCallback(() => {
    void (state.unknown ? model.checkUnknown() : model.refresh());
  }, [state.unknown, model]);
  const editPaths = useCallback((value: string) => model.edit("pathsText", value), [model]);
  const editDeparture = useCallback(
    (value: string) => model.edit("departureRevision", value),
    [model],
  );
  const editReturn = useCallback((value: string) => model.edit("returnRevision", value), [model]);
  const prepareCheckpoint = useCallback(() => {
    void model.prepare();
  }, [model]);
  const sendCheckpoint = useCallback(() => {
    void send();
  }, [send]);
  const toggleContinuous = useCallback(() => {
    void continuous();
  }, [continuous]);
  const prepareReturn = useCallback(() => {
    void model.prepareReturn();
  }, [model]);
  const applyReturn = useCallback(() => {
    void restore();
  }, [restore]);
  const applyLatest = useCallback(() => {
    if (latestCloudRevision) model.edit("returnRevision", latestCloudRevision);
  }, [model, latestCloudRevision]);
  const refreshControl = useMemo(
    () => (
      <Button size={size} variant="ghost" disabled={state.busy} onPress={refreshStatus}>
        Refresh checkpoint status
      </Button>
    ),
    [size, state.busy, refreshStatus],
  );
  const revisionHint = useMemo(() => {
    if (!state.status?.lastSuccessfulSync) return undefined;
    return (
      <Text selectable style={settingsStyles.rowHint}>
        {state.status.lastSuccessfulSync.revision}
      </Text>
    );
  }, [state.status?.lastSuccessfulSync]);
  return (
    <SettingsSection title="Checkpoints and return" trailing={refreshControl}>
      <SettingsCard>
        <SettingsRow
          label={`${sourceLabel} → ${cloudLabel}`}
          hint={checkpointStatusHint(state)}
          error={
            state.error
              ? `Checkpoint unavailable. Check source computer access and prepare a fresh review (${state.error})`
              : undefined
          }
        />
        {projectSync ? <ProjectSyncRow client={client} active={active} /> : null}
        {state.status?.lastSuccessfulSync ? (
          <SettingsRow label="Last successful checkpoint revision" hint={revisionHint} />
        ) : null}
        <CloudImportStatus
          acknowledgedRevision={state.status?.lastSuccessfulSync?.revision ?? null}
          importedRevision={importedRevision}
          wait={importWait}
        />
        {state.unknown ? (
          <SettingsRow
            label="Checkpoint operation result unknown"
            hint="Refresh status and inspect the last successful sync before preparing a new review. The previous write is not replayed"
          />
        ) : null}
        <SettingsRow
          label="Send local work"
          layout="stacked"
          hint="Select project-relative files, one per line. Common credential and dependency paths are excluded; other secrets may still be present"
        >
          <View style={styles.form}>
            <CheckpointText
              label="Files to checkpoint"
              value={state.pathsText}
              edit={editPaths}
              disabled={blocked}
              multiline
            />
            <Button
              size={size}
              variant="outline"
              disabled={blocked || !state.pathsText}
              onPress={prepareCheckpoint}
            >
              Review checkpoint
            </Button>
            <CheckpointSendReview
              review={state.review}
              blocked={blocked}
              size={size}
              onSend={sendCheckpoint}
            />
          </View>
        </SettingsRow>
        <CheckpointContinuous
          state={state}
          blocked={blocked}
          size={size}
          onToggle={toggleContinuous}
        />
        <SettingsRow
          label="Return cloud work"
          layout="stacked"
          hint="Compare against the departure checkpoint, which defaults to the last transferred revision. Conflicting local edits are kept for manual resolution"
        >
          <View style={styles.form}>
            <CheckpointText
              label="Departure checkpoint revision"
              value={state.departureRevision}
              edit={editDeparture}
              disabled={blocked}
            />
            <CheckpointText
              label="Cloud return checkpoint revision"
              value={state.returnRevision}
              edit={editReturn}
              disabled={blocked}
            />
            {latestCloudRevision ? (
              <Button size={size} variant="ghost" disabled={blocked} onPress={applyLatest}>
                Use latest reported cloud checkpoint
              </Button>
            ) : null}
            <Button
              size={size}
              variant="outline"
              disabled={blocked || !state.departureRevision || !state.returnRevision}
              onPress={prepareReturn}
            >
              Review cloud return
            </Button>
            <CheckpointReturnReview
              returnReview={state.returnReview}
              blocked={blocked}
              size={size}
              onApply={applyReturn}
            />
            <CheckpointReturnResult result={state.returnResult} />
          </View>
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}

function checkpointStatusHint(state: CloudCheckpointState): string {
  if (state.phase === "loading") return "Loading checkpoint status...";
  if (state.phase === "error" && !state.status) return "Checkpoint status unavailable";
  if (state.status?.lastSuccessfulSync)
    return `Last successful sync: ${new Date(state.status.lastSuccessfulSync.syncedAt).toLocaleString()}`;
  return "No successful checkpoint reported";
}

/** Transfer success and materialization are separate claims; only the runtime reports the latter. */
function CloudImportStatus({
  acknowledgedRevision,
  importedRevision,
  wait,
}: {
  acknowledgedRevision: string | null;
  importedRevision?: string | null;
  wait: { revision: string; phase: "waiting" | "ready" | "unconfirmed" } | null;
}) {
  const current = wait?.revision === acknowledgedRevision ? wait.phase : null;
  const phase =
    acknowledgedRevision && importedRevision === acknowledgedRevision
      ? "ready"
      : (current ?? (acknowledgedRevision ? "waiting" : "none"));
  if (phase === "ready")
    return (
      <SettingsRow
        label="Files ready in cloud"
        hint="The cloud computer reported importing the acknowledged checkpoint"
      />
    );
  if (phase === "waiting")
    return (
      <SettingsRow
        label="Transferring files to cloud"
        hint="Waiting for the cloud computer to import the acknowledged checkpoint. Work started there now may not include these files"
      />
    );
  if (phase === "unconfirmed")
    return (
      <SettingsRow
        label="Cloud import not confirmed"
        hint="The checkpoint was transferred, but the cloud computer has not reported importing it. Refresh checkpoint status before starting work"
      />
    );
  return null;
}

function checkpointReturnAction(action: string): string {
  if (action === "conflict") return "Conflict — kept locally";
  if (action === "apply") return "Apply cloud change";
  return "Unchanged";
}

function CheckpointSendReview({
  review,
  blocked,
  size,
  onSend,
}: {
  review: CloudCheckpointState["review"];
  blocked: boolean;
  size: "md" | "sm";
  onSend(): void;
}) {
  if (!review) return null;
  return (
    <>
      <Text selectable style={settingsStyles.rowHint}>
        Revision: {review.revision}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {review.manifest.files.length} files · {review.manifest.totalBytes.toLocaleString()} bytes ·{" "}
        {review.manifest.git.dirty ? "Includes uncommitted edits" : "Git working tree clean"}
      </Text>
      <View style={styles.files}>
        {review.manifest.files.map((file) => (
          <Text selectable style={settingsStyles.rowHint} key={file.path}>
            {file.path} · {file.sha256 === null ? "Deleted" : `${file.bytes} bytes`}
          </Text>
        ))}
      </View>
      <Button size={size} variant="outline" disabled={blocked} onPress={onSend}>
        Create and send checkpoint
      </Button>
    </>
  );
}

function CheckpointReturnReview({
  returnReview,
  blocked,
  size,
  onApply,
}: {
  returnReview: CloudCheckpointState["returnReview"];
  blocked: boolean;
  size: "md" | "sm";
  onApply(): void;
}) {
  if (!returnReview) return null;
  return (
    <>
      {returnReview.gitConflict ? (
        <Text style={settingsStyles.rowHint}>
          Git history differs. Branches and commits require separate reconciliation
        </Text>
      ) : null}
      <View style={styles.files}>
        {returnReview.files.map((file) => (
          <Text style={settingsStyles.rowHint} key={file.path}>
            {file.path} · {checkpointReturnAction(file.action)}
          </Text>
        ))}
      </View>
      <Button
        size={size}
        variant="outline"
        disabled={blocked || !returnReview.files.some((file) => file.action === "apply")}
        onPress={onApply}
      >
        Apply safe changes
      </Button>
    </>
  );
}

function CheckpointReturnResult({ result }: { result: CloudCheckpointState["returnResult"] }) {
  if (!result) return null;
  return (
    <View>
      <Text style={settingsStyles.rowTitle}>
        {result.status === "applied" ? "Cloud changes applied" : "Cloud return needs attention"}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {result.applied.length} applied · {result.conflicts.length} conflicts ·{" "}
        {result.failed.length} failed
      </Text>
      {[...result.conflicts, ...result.failed].map((path) => (
        <Text key={path} selectable style={settingsStyles.rowHint}>
          {path}
        </Text>
      ))}
      {result.code ? <Text style={settingsStyles.diagnosticCode}>{result.code}</Text> : null}
    </View>
  );
}

function CheckpointContinuous({
  state,
  blocked,
  size,
  onToggle,
}: {
  state: CloudCheckpointState;
  blocked: boolean;
  size: "md" | "sm";
  onToggle(): void;
}) {
  return (
    <SettingsRow
      label="Continuous checkpointing"
      hint={
        state.status?.continuous.enabled
          ? `On · ${state.status.continuous.paths.length} reviewed paths`
          : "Off · send a reviewed checkpoint before enabling"
      }
      error={state.status?.continuous.lastError ?? undefined}
      layout="stacked"
    >
      <Button
        size={size}
        variant="outline"
        disabled={
          blocked ||
          (!state.status?.continuous.enabled &&
            !state.committedRevision &&
            !state.status?.lastSuccessfulSync)
        }
        onPress={onToggle}
      >
        {state.status?.continuous.enabled
          ? "Stop continuous checkpointing"
          : "Enable continuous checkpointing"}
      </Button>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { width: "100%", gap: theme.spacing[3] },
  files: { gap: theme.spacing[1] },
}));
