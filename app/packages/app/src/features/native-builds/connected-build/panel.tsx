import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View, ScrollView } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useAddHost } from "@/hosts/add-host";
import { SelectField } from "@/components/ui/select-field";
import { RetainedPanel } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import type { ConnectedBuildPeer, ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type {
  NativePreviewTarget,
  NativePreviewUpdateMode,
} from "@getpaseo/protocol/native-preview-control";
import {
  connectedBuildBusy,
  type ConnectedBuildDestination,
  type ConnectedBuildModel,
  type ConnectedBuildPhase,
  type ConnectedBuildState,
  type ConnectedBuildUnavailableReason,
} from "./model";
import { createRuntimeConnectedBuildModel } from "./runtime";

export interface ConnectedBuildPreviewInput extends ConnectedBuildPeer {
  autoStart: boolean;
  onAutoStartConsumed(): void;
  renderBuildActions?(input: {
    target: NativePreviewTarget;
    updateMode?: NativePreviewUpdateMode;
    active: boolean;
  }): ReactNode;
}
export interface ConnectedBuildPublishInput extends ConnectedBuildDestination {
  receipt: ConnectedBuildReceipt;
  visible: boolean;
  onClose(): void;
  /** Composition must pin current-tree in the existing Publish owner. */
  sourceChoice: "current-tree";
}
export interface ConnectedBuildPanelProps extends ConnectedBuildPeer {
  active?: boolean;
  /** Returns to the project's own computer; offered when that computer is already a Mac. */
  onUseThisComputer?(): void;
  renderPreview(input: ConnectedBuildPreviewInput): ReactNode;
  renderPublish(input: ConnectedBuildPublishInput): ReactNode;
  renderBuildTools?(input: {
    source: ConnectedBuildPeer;
    destination: ConnectedBuildDestination;
    receipt: ConnectedBuildReceipt;
    target: NativePreviewTarget;
    updateMode?: NativePreviewUpdateMode;
    active: boolean;
    verifySource(): Promise<boolean>;
  }): ReactNode;
}
const PHASE_TEXT: Record<ConnectedBuildPhase, string> = {
  idle: "Choose the Mac workspace to receive this project's saved files.",
  "source-review": "Review the permitted files and exclusions before copying them to the Mac.",
  loading: "Loading Mac workspaces…",
  capturing: "Checking saved project files…",
  reviewing: "Checking changes on the Mac…",
  transferring: "Copying changed files…",
  applying: "Applying verified files on the Mac…",
  ready: "Files synchronized. Native preview runs on the selected Mac.",
  conflict:
    "The Mac has changes that this sync would replace. Review them on the Mac or choose another workspace.",
  failed: "Sync could not finish. Check access and project files, then try again.",
  unknown: "The sync result is unknown. Check the transfer before starting another.",
  incomplete: "A verified transfer was interrupted. Finish it to use this source.",
  cancelled: "Sync cancelled. Any applied files remain on the Mac.",
};
export function ConnectedBuildPanel(props: ConnectedBuildPanelProps) {
  return (
    <ConnectedBuildPanelOwner
      key={`${props.serverId}:${props.workspaceId}:${props.projectId}`}
      {...props}
    />
  );
}
function ConnectedBuildPanelOwner({ active = true, ...props }: ConnectedBuildPanelProps) {
  const [model] = useState(() =>
    createRuntimeConnectedBuildModel({
      serverId: props.serverId,
      workspaceId: props.workspaceId,
      projectId: props.projectId,
    }),
  );
  const selectedServerId = useSyncExternalStore(
    model.subscribe,
    () => model.getState().destination?.serverId ?? null,
    () => null,
  );
  useEffect(() => {
    model.setActive(active);
    const runtime = getHostRuntimeStore();
    const unsubscribe = runtime.subscribeHostList(() => model.refresh());
    const unlistenSource = runtime.subscribe(props.serverId, () => model.refresh());
    const unlistenTarget = selectedServerId
      ? runtime.subscribe(selectedServerId, () => model.refresh())
      : () => {};
    return () => {
      unsubscribe();
      unlistenSource();
      unlistenTarget();
    };
  }, [active, model, props.serverId, selectedServerId]);
  useEffect(() => () => model.close(), [model]);
  return (
    <ConnectedBuildView
      model={model}
      active={active}
      renderPreview={props.renderPreview}
      renderPublish={props.renderPublish}
      renderBuildTools={props.renderBuildTools}
      onUseThisComputer={props.onUseThisComputer}
      source={props}
    />
  );
}
export function ConnectedBuildView({
  model,
  active = true,
  renderPreview,
  renderPublish,
  renderBuildTools,
  onUseThisComputer,
  source,
}: {
  model: ConnectedBuildModel;
  active?: boolean;
  onUseThisComputer?: ConnectedBuildPanelProps["onUseThisComputer"];
  renderPreview: ConnectedBuildPanelProps["renderPreview"];
  renderPublish: ConnectedBuildPanelProps["renderPublish"];
  renderBuildTools?: ConnectedBuildPanelProps["renderBuildTools"];
  source?: ConnectedBuildPeer;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const [publishing, setPublishing] = useState(false);
  const destination = state.destination;
  const ready = active && state.phase === "ready" && state.receipt !== null && destination !== null;
  const previewOwner = useRef<ConnectedBuildDestination | null>(null);
  const receiptOwner = useRef<ConnectedBuildReceipt | null>(null);
  if (ready) {
    previewOwner.current = destination;
    receiptOwner.current = state.receipt;
  }
  const retainedPreview = retainedDestination(previewOwner.current, destination);
  const closePublish = useCallback(() => setPublishing(false), []);
  const openPublish = useCallback(async () => {
    if (await model.preparePublish()) setPublishing(true);
  }, [model]);
  const size = compact ? "md" : "sm";
  const noComputer = state.computers.length === 0 && state.computer === null;
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.panel}
      testID="connected-build-panel"
    >
      <View style={styles.header}>
        <Text style={styles.title}>Build on a Mac</Text>
        <Text style={styles.subtitle}>
          Copy this project&apos;s saved files to a paired Mac and preview the app in its iOS
          Simulator.
        </Text>
      </View>
      {noComputer ? (
        <ConnectMacGuide
          state={state}
          model={model}
          size={size}
          onUseThisComputer={onUseThisComputer}
        />
      ) : (
        <View style={styles.card}>
          <DestinationControls state={state} model={model} size={size} onSelection={closePublish} />
          <Text style={styles.note} accessibilityLiveRegion="polite">
            {PHASE_TEXT[state.phase]}
          </Text>
          <SourceStatus state={state} />
          <SyncActions state={state} model={model} active={active} size={size} />
        </View>
      )}
      <LiveUpdateActions state={state} model={model} active={active} size={size} />
      {ready && destination && state.receipt ? (
        <View style={styles.card}>
          <Text style={styles.note}>
            {destination.label} · {state.receipt.files} files · {state.removed} removed
          </Text>
          <Text style={styles.code} selectable>
            Synced files {state.receipt.digest}
          </Text>
        </View>
      ) : null}
      {retainedPreview ? (
        <RetainedPanel
          key={`${retainedPreview.serverId}:${retainedPreview.workspaceId}:${retainedPreview.projectId}`}
          active={active}
          style={styles.preview}
          testID="connected-native-owner"
        >
          {renderPreview({
            serverId: retainedPreview.serverId,
            workspaceId: retainedPreview.workspaceId,
            projectId: retainedPreview.projectId,
            autoStart: ready && state.autoStart,
            onAutoStartConsumed: model.consumeAutoStart,
            renderBuildActions:
              renderBuildTools && receiptOwner.current
                ? (input) =>
                    renderBuildTools({
                      ...input,
                      source: source
                        ? {
                            serverId: source.serverId,
                            workspaceId: source.workspaceId,
                            projectId: source.projectId,
                          }
                        : receiptOwner.current!.source,
                      destination: retainedPreview,
                      receipt: receiptOwner.current!,
                      active: ready && input.active,
                      verifySource: model.preparePublish,
                    })
                : undefined,
          })}
        </RetainedPanel>
      ) : null}
      {retainedPreview && receiptOwner.current ? (
        <View style={styles.result}>
          <Button variant="outline" size={size} onPress={openPublish} disabled={!ready}>
            Review Publish on Mac
          </Button>
          {renderPublish({
            ...retainedPreview,
            receipt: receiptOwner.current,
            visible: publishing,
            onClose: closePublish,
            sourceChoice: "current-tree",
          })}
        </View>
      ) : null}
    </ScrollView>
  );
}
function retainedDestination(
  owner: ConnectedBuildDestination | null,
  destination: ConnectedBuildDestination | null,
) {
  return owner &&
    destination &&
    owner.serverId === destination.serverId &&
    owner.workspaceId === destination.workspaceId &&
    owner.projectId === destination.projectId
    ? owner
    : null;
}
function LiveUpdateActions({
  state,
  model,
  active,
  size,
}: {
  state: ConnectedBuildState;
  model: ConnectedBuildModel;
  active: boolean;
  size: "sm" | "md";
}) {
  const watching = state.liveStatus === "watching" || state.liveStatus === "starting";
  const start = useCallback(() => void model.startAutomaticUpdates(), [model]);
  const stop = useCallback(() => void model.stopAutomaticUpdates(), [model]);
  let message = "Keep saved source changes synchronized with this Mac. Private files stay local.";
  let label = "Enable automatic updates";
  if (watching) {
    message = "Saved changes update this Mac automatically.";
    label = "Stop automatic updates";
  } else if (state.liveStatus === "paused") {
    message = "Automatic updates paused. Review and sync saved files before resuming.";
    label = "Resume automatic updates";
  }
  if (!state.destination || (!state.receipt && !state.liveStatus)) return null;
  return (
    <View style={styles.card} testID="connected-live-updates">
      <Text style={styles.note}>{message}</Text>
      {state.liveCode ? (
        <Text style={styles.code} selectable>
          {state.liveCode}
        </Text>
      ) : null}
      {!state.liveSupported ? (
        <Text style={styles.note}>Both computers need live source updates support.</Text>
      ) : null}
      <Button
        variant="outline"
        size={size}
        onPress={watching ? stop : start}
        disabled={!active || (!watching && (!state.liveSupported || state.phase !== "ready"))}
      >
        {label}
      </Button>
    </View>
  );
}
const UNAVAILABLE_TEXT: Record<ConnectedBuildUnavailableReason, { badge: string; fix: string }> = {
  offline: {
    badge: "Offline",
    fix: "Open Amble on this Mac and keep it awake, then refresh.",
  },
  "needs-update": {
    badge: "Update needed",
    fix: "Update Amble on this Mac to the current version, then refresh.",
  },
  "needs-access": {
    badge: "Access needed",
    fix: "Give this device file access to the Mac in its connection settings, then refresh.",
  },
};
const CONNECT_STEPS = [
  "Install and open Amble on a Mac that has Xcode.",
  "Add that Mac here as a connection and wait for it to show online.",
  "Come back to this tab and refresh. The Mac and its workspaces appear here.",
];
function ConnectMacGuide({
  state,
  model,
  size,
  onUseThisComputer,
}: {
  state: ConnectedBuildState;
  model: ConnectedBuildModel;
  size: "sm" | "md";
  onUseThisComputer?: () => void;
}) {
  const addConnection = useAddHost();
  const refresh = useCallback(() => model.refresh(), [model]);
  return (
    <View style={styles.card} testID="connected-build-guide">
      {state.sourceIsMac ? (
        <>
          <Alert
            variant="success"
            title="This project is already on a Mac"
            description="Amble builds and previews it right here, so there is nothing to sync."
          />
          {onUseThisComputer ? (
            <View style={styles.actions}>
              <Button size={size} onPress={onUseThisComputer}>
                Use this computer
              </Button>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <Text style={styles.cardTitle}>No Mac is ready to build</Text>
          <Text style={styles.note}>
            iOS apps need a Mac with Xcode. This project is not on one, so connect a Mac and Amble
            will sync your saved files to it.
          </Text>
          <View style={styles.steps}>
            {CONNECT_STEPS.map((step, index) => (
              <View key={step} style={styles.step}>
                <Text style={styles.stepNumber}>{index + 1}</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>
        </>
      )}
      {state.unavailableComputers.length ? (
        <View style={styles.steps} testID="connected-build-unavailable">
          {state.unavailableComputers.map((computer) => (
            <View key={computer.serverId} style={styles.unavailable}>
              <View style={styles.unavailableHeader}>
                <Text style={styles.unavailableLabel} numberOfLines={1}>
                  {computer.label}
                </Text>
                <StatusBadge label={UNAVAILABLE_TEXT[computer.reason].badge} variant="warning" />
              </View>
              <Text style={styles.note}>{UNAVAILABLE_TEXT[computer.reason].fix}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.actions}>
        {!state.sourceIsMac ? (
          <Button size={size} onPress={addConnection}>
            Add a Mac
          </Button>
        ) : null}
        <Button variant="outline" size={size} onPress={refresh}>
          Refresh
        </Button>
      </View>
    </View>
  );
}
function DestinationControls({
  state,
  model,
  size,
  onSelection,
}: {
  state: ConnectedBuildState;
  model: ConnectedBuildModel;
  size: "sm" | "md";
  onSelection(): void;
}) {
  const destination = state.destination;
  const busy = connectedBuildBusy(state.phase);
  const sourceLocked = state.phase === "unknown" || state.phase === "incomplete";
  const computerDisplay = useMemo(
    () => (state.computer ? { label: state.computer.label } : null),
    [state.computer],
  );
  const destinationDisplay = useMemo(
    () => (destination ? { label: destination.label } : null),
    [destination],
  );
  const computerOptions = useMemo(
    () =>
      state.computers.map((host) => ({
        id: host.serverId,
        value: host.serverId,
        label: host.label,
      })),
    [state.computers],
  );
  const destinationOptions = useMemo(
    () =>
      state.destinations.map((entry) => ({
        id: entry.workspaceId,
        value: entry.workspaceId,
        label: entry.label,
      })),
    [state.destinations],
  );
  const selectComputer = useCallback(
    (value: string) => {
      onSelection();
      void model.selectComputer(value);
    },
    [model, onSelection],
  );
  const selectDestination = useCallback(
    (value: string) => {
      onSelection();
      model.selectDestination(value);
    },
    [model, onSelection],
  );
  return (
    <>
      <SelectField
        label="Mac"
        value={state.computer?.serverId ?? null}
        selectedDisplay={computerDisplay}
        options={computerOptions}
        onChange={selectComputer}
        placeholder="Choose a connected Mac"
        emptyText="No connected Mac supports project sync"
        disabled={busy || sourceLocked}
        size={size}
        testID="connected-build-computer"
      />
      {state.computer ? (
        <SelectField
          label="Mac workspace"
          value={destination?.workspaceId ?? null}
          selectedDisplay={destinationDisplay}
          options={destinationOptions}
          onChange={selectDestination}
          placeholder="Choose a workspace"
          emptyText="Add a project and workspace on this Mac, then refresh"
          disabled={busy || sourceLocked}
          loading={state.phase === "loading"}
          size={size}
          testID="connected-build-workspace"
        />
      ) : null}
    </>
  );
}
function SourceStatus({ state }: { state: ConnectedBuildState }) {
  return (
    <>
      {state.exclusions &&
      (state.phase === "source-review" || state.exclusions.blockedSourcePaths > 0) ? (
        <View style={styles.result}>
          <Text style={styles.note}>
            {state.files} permitted files · {state.totalBytes.toLocaleString()} bytes ·{" "}
            {state.exclusions.localPaths} local/dependency paths excluded ·{" "}
            {state.exclusions.privatePaths} private paths excluded
          </Text>
          {state.exclusions.blockedSourcePaths ? (
            <Text style={styles.note}>
              {state.exclusions.blockedSourcePaths} source paths are blocked by the private-file
              policy. Review the source project before syncing.
            </Text>
          ) : null}
          {state.exclusions.privatePaths ? (
            <Text style={styles.note}>
              Private configuration stays on this computer. Configure it on the Mac before starting
              the app.
            </Text>
          ) : null}
        </View>
      ) : null}
      {state.modePolicy === "windows-wrappers" ? (
        <Text style={styles.note}>
          Windows sync marks gradlew and .sh/.command wrappers executable. Custom executable
          metadata is unavailable; projects needing it require Mac-local setup.
        </Text>
      ) : null}
      {state.phase === "transferring" ? (
        <Text style={styles.note}>
          {state.transferredBytes.toLocaleString()} / {state.totalBytes.toLocaleString()} bytes
        </Text>
      ) : null}
      {state.code ? (
        <Text style={styles.code} selectable>
          {state.code}
        </Text>
      ) : null}
      {state.conflicts.slice(0, 8).map((name) => (
        <Text key={name} style={styles.code} selectable>
          {name}
        </Text>
      ))}
    </>
  );
}
function SyncActions({
  state,
  model,
  active,
  size,
}: {
  state: ConnectedBuildState;
  model: ConnectedBuildModel;
  active: boolean;
  size: "sm" | "md";
}) {
  const busy = connectedBuildBusy(state.phase);
  const sourceLocked = state.phase === "unknown" || state.phase === "incomplete";
  const destination = state.destination;
  const refresh = useCallback(() => {
    model.refresh();
    if (state.computer) void model.selectComputer(state.computer.serverId);
  }, [model, state.computer]);
  const sync = useCallback(
    () => void model.sync(state.phase === "source-review"),
    [model, state.phase],
  );
  const cancel = useCallback(() => void model.cancel(), [model]);
  const check = useCallback(() => void model.check(), [model]);
  const recover = useCallback(() => void model.recover(), [model]);
  return (
    <View style={styles.actions}>
      <Button variant="outline" size={size} onPress={refresh} disabled={busy || sourceLocked}>
        Refresh
      </Button>
      {!sourceLocked ? (
        <Button
          size={size}
          onPress={sync}
          disabled={!destination || busy || !active}
          loading={busy && state.phase !== "loading"}
        >
          {state.phase === "source-review"
            ? "Sync permitted files to Mac"
            : "Sync and preview on Mac"}
        </Button>
      ) : null}
      {busy ? (
        <Button variant="outline" size={size} onPress={cancel}>
          Cancel sync
        </Button>
      ) : null}
      {state.phase === "unknown" ? (
        <Button size={size} onPress={check}>
          Check transfer
        </Button>
      ) : null}
      {state.phase === "incomplete" ? (
        <Button size={size} onPress={recover}>
          Finish previous sync, then check source
        </Button>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  scroll: { flex: 1, minHeight: 0, minWidth: 0 },
  panel: { gap: theme.spacing[3], minWidth: 0, paddingBottom: theme.spacing[4] },
  header: { gap: theme.spacing[1], minWidth: 0 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  card: {
    gap: theme.spacing[3],
    minWidth: 0,
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  steps: { gap: theme.spacing[2], minWidth: 0 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[3] },
  stepNumber: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    lineHeight: theme.spacing[6],
    textAlign: "center",
    overflow: "hidden",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  stepText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.spacing[6],
  },
  unavailable: {
    gap: theme.spacing[1],
    minWidth: 0,
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
  unavailableHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  unavailableLabel: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  code: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.code,
    fontFamily: theme.fontFamily.mono,
    flexShrink: 1,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  result: { gap: theme.spacing[3], minWidth: 0 },
  preview: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", minWidth: 0 },
}));
