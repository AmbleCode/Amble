import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PreviewSimulatorControlNotice } from "./simulator-control-setting";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import Play from "lucide-react-native/icons/play";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { StyleSheet } from "react-native-unistyles";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { NativeSetupGuidance } from "./native-setup";
import {
  createStartAction,
  describeNativeTarget,
  nativeInspectionAction,
  nativeTargetGrant,
} from "./native-target";
import {
  DeviceSizeIcon,
  SimulatorsButton,
  SimulatorsDock,
  targetSizeClass,
  useCanManageSimulators,
} from "@/features/app-development/simulators";
import { NativeProjectSetupPanel } from "./native-project-setup";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  connectSimulatorBridge,
  getNativeSimulatorBridge,
  SimulatorView,
  type SimulatorFooterState,
  type SimulatorViewControls,
} from "@/features/mobile-viewer/client-preview";
import { NativePreviewToolbar, type NativeToolbarObservations } from "./native-preview-toolbar";
import { NativePreviewFooter } from "./native-preview-footer";
import { NativeObservationSidebar, type NativeObservationKind } from "./native-observation-sidebar";
import { NativeBuildDiagnosticsView } from "./native-build-diagnostics";
import { NativeRuntimeConsoleView } from "./native-runtime-console";
import { NativeBuildTimelineView } from "./native-build-timeline";
import { readNativeBuildState } from "./native-build-diagnostics-model";
import { NativeConnectedTargetTools } from "./native-connected-target-tools";
import { createConnectedNativeSync, syncConnectedNativeTarget } from "./native-connected-sync";
import { useConnectedNativeHosts, currentHostRuntime } from "./use-native-host-targets";
import {
  isNativeHostOffline,
  nativeHostStatus,
  nativeTargetOptions,
  startableNativeEntry,
  NativeTargetLeading,
  renderNativeTargetOption,
  type NativeTargetOption,
} from "./native-target-host";
import type { ConnectedBuildModel } from "@/features/native-builds/connected-build";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import { PreviewActionHint } from "./toolbar-layout";
import {
  NativeLaunchHeader,
  NativeLaunchProgress,
  NativePreviewFailure,
  NativeEmptyState,
  NativeReadinessList,
  NativeStatusIcon,
} from "./native-status";
import {
  appendObservedPhase,
  isNativeBusyPhase,
  nativeDiagnosticRemediation,
  nativeLaunchHeadline,
  type NativePreviewPhase,
  type ObservedPhase,
} from "./native-status-model";
import {
  NativePreviewDiagnosticCodeSchema,
  type NativePreviewDiagnosticCode,
  type NativePreviewControlResponse,
  type NativePreviewState,
  type NativePreviewTarget,
  type NativePreviewRequirement,
  type NativePreviewControlRequest,
  type NativeProjectSetup,
  type NativePreviewUpdateMode,
} from "@getpaseo/protocol/native-preview-control";

type ControlResult = NativePreviewControlResponse["payload"]["result"];
type Control = (input: {
  workspaceId: string;
  previewId?: string;
  includeBuildDiagnostics?: boolean;
  includeRuntimeConsole?: boolean;
  includeBuildTimeline?: boolean;
  action: NativePreviewControlRequest["action"];
}) => Promise<NativePreviewControlResponse["payload"]>;
interface PanelTargetEntry {
  key: string;
  remote: boolean;
  hostServerId: string;
  hostLabel: string;
  hostPlatform: string | null;
  workspaceId: string;
  projectId: string;
  target: NativePreviewTarget;
  wireTarget: NativePreviewTarget;
  requirements: NativePreviewRequirement[];
}

const EMPTY_RUN = { startedAt: null, observed: [] } as const;
const MAX_POLLS = 900;
const POLL_DELAY_MS = 1000;
const BUSY_PHASES = new Set<NativePreviewState["phase"]>([
  "preparing",
  "downloading",
  "building",
  "booting",
  "installing",
  "launching",
  "reconnecting",
]);
const SAFE_ERROR = "NATIVE_PREVIEW_FAILED · The native preview could not be prepared.";

function diagnosticCode(value: unknown): NativePreviewDiagnosticCode | undefined {
  const result = NativePreviewDiagnosticCodeSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

function diagnosticText(code: unknown): string | undefined {
  const safe = diagnosticCode(code);
  return safe ? `${safe} · ${nativeDiagnosticRemediation(safe)}` : undefined;
}

function isViewerPhase(phase: NativePreviewState["phase"] | undefined): boolean {
  return phase === "launched" || phase === "connected";
}

function isTerminalPhase(phase: NativePreviewState["phase"] | undefined): boolean {
  return phase === "failed" || phase === "stopped";
}

function isPreviewActive(starting: boolean, monitoring: boolean, hasViewer: boolean): boolean {
  return starting || monitoring || hasViewer;
}

function startBlocked(
  control: Control | undefined,
  selected: string,
  available: boolean,
  running: AbortController | null,
): boolean {
  return !control || !selected || !available || running?.signal.aborted === false;
}

function resultOf(value: unknown): ControlResult | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as { result?: unknown; payload?: { result?: unknown } };
  const result = candidate.payload?.result ?? candidate.result ?? value;
  if (!result || typeof result !== "object") return undefined;
  return result as ControlResult;
}

function errorText(value: unknown): string {
  const result = resultOf(value);
  if (result?.ok === false) {
    if (typeof result.code === "string" && result.code.startsWith("CONNECTED_BUILD_"))
      return `${result.code} · The project files could not be synchronized to the connected computer.`;
    if (result.code === "NATIVE_TARGET_DENIED")
      return "NATIVE_TARGET_DENIED · This native preview is not available for this project.";
    if (result.code === "NATIVE_PREVIEW_BUSY")
      return `NATIVE_PREVIEW_BUSY · ${nativeDiagnosticRemediation(result.code)}`;
    if (result.code === "NATIVE_PREVIEW_UNAVAILABLE")
      return "NATIVE_PREVIEW_UNAVAILABLE · Native preview is unavailable on this host.";
  }
  return diagnosticText(result?.ok === false ? result.code : undefined) ?? SAFE_ERROR;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      finish();
    };
    timer = setTimeout(finish, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function pollNativePreview(
  control: Control,
  workspaceId: string,
  initial: NativePreviewState | null,
  signal: AbortSignal,
  current: () => boolean,
  onState: (state: NativePreviewState | null) => void,
  readState: (value: unknown) => NativePreviewState | null,
  waitVisible: (signal: AbortSignal) => Promise<void>,
): Promise<NativePreviewState | null> {
  let state = initial;
  for (let poll = 0; poll < MAX_POLLS; poll++) {
    if (!current()) return null;
    if (state && !BUSY_PHASES.has(state.phase)) return state;
    await waitVisible(signal);
    if (!current()) return null;
    await delay(POLL_DELAY_MS, signal);
    await waitVisible(signal);
    if (!current()) return null;
    const status = resultOf(await control({ workspaceId, action: { kind: "status" } }));
    if (!current()) return null;
    if (!status?.ok) throw new Error(errorText(status));
    state = readState(status.state);
    onState(state);
    if (!state || !BUSY_PHASES.has(state.phase)) return state;
  }
  throw new Error(SAFE_ERROR);
}

function isCurrentPhase(state: NativePreviewState | null): boolean {
  return isViewerPhase(state?.phase);
}

function displayStartFailure(cause: unknown): string {
  const code = cause instanceof Error ? cause.message.split(" · ")[0] : undefined;
  if (code && /^CONNECTED_BUILD_[A-Z_]+$/u.test(code)) return errorText({ ok: false, code });
  return errorText({ ok: false, code });
}

function launchFailure(state: NativePreviewState | null): string {
  return diagnosticText(state?.code) ?? SAFE_ERROR;
}

function panelFailure(error: string, state: NativePreviewState | null): string | undefined {
  return error || (state?.phase === "failed" && state.code ? launchFailure(state) : undefined);
}

function panelStyles(fillAvailableSpace: boolean, hasViewer: boolean) {
  return [styles.panel, !fillAvailableSpace && !hasViewer && styles.companionPanel];
}

function nativePreviewControl(client: unknown): Control | undefined {
  return (client as { nativePreview?: { control?: Control } } | null)?.nativePreview?.control;
}

function mismatchedWorkspaceResponse(
  response: unknown,
  workspaceId: string,
  previewId: string | undefined,
): boolean {
  if (!response || typeof response !== "object" || !("workspaceId" in response)) return false;
  const payload = response as { workspaceId?: string; previewId?: string };
  return (
    payload.workspaceId !== workspaceId ||
    (previewId !== undefined && payload.previewId !== previewId)
  );
}

async function callEntryControl(input: {
  entry: PanelTargetEntry;
  action: NativePreviewControlRequest["action"];
  previewId: string | undefined;
  localControl: Control | undefined;
}): Promise<NativePreviewControlResponse["payload"]> {
  const { entry, action, previewId, localControl } = input;
  if (!entry.remote) {
    if (!localControl) throw new Error("NATIVE_PREVIEW_FAILED");
    return localControl({ workspaceId: entry.workspaceId, action });
  }
  const remoteClient = currentHostRuntime()?.getClient?.(entry.hostServerId) as
    | {
        nativePreview?: { control?: Control };
        getLastServerInfoMessage?(): { features?: Record<string, boolean | undefined> } | null;
      }
    | null
    | undefined;
  const remoteControl = remoteClient?.nativePreview?.control;
  if (typeof remoteControl !== "function") throw new Error("NATIVE_PREVIEW_FAILED");
  const features = remoteClient?.getLastServerInfoMessage?.()?.features ?? {};
  const response = await remoteControl({
    workspaceId: entry.workspaceId,
    ...(previewId ? { previewId } : {}),
    ...(features.nativeBuildDiagnostics === true ? { includeBuildDiagnostics: true } : {}),
    ...(features.nativeRuntimeConsole === true ? { includeRuntimeConsole: true } : {}),
    ...(features.nativeBuildTimeline === true ? { includeBuildTimeline: true } : {}),
    action,
  });
  if (mismatchedWorkspaceResponse(response, entry.workspaceId, previewId))
    throw new Error("NATIVE_TARGET_DENIED");
  return response as NativePreviewControlResponse["payload"];
}

async function prepareRemoteEntry(input: {
  entry: PanelTargetEntry;
  source: { serverId: string; workspaceId: string; projectId: string };
  models: Map<string, ConnectedBuildModel>;
  onCreated(): void;
}): Promise<void> {
  const { entry, source, models, onCreated } = input;
  if (!entry.remote) return;
  const modelKey = `${entry.hostServerId}:${entry.workspaceId}`;
  let model = models.get(modelKey);
  if (!model) {
    model = createConnectedNativeSync(source);
    models.set(modelKey, model);
    onCreated();
  }
  await syncConnectedNativeTarget(model, {
    serverId: entry.hostServerId,
    workspaceId: entry.workspaceId,
    projectId: entry.projectId,
  });
}

export interface NativePreviewStartPanelProps {
  serverId: string;
  workspaceId: string;
  projectId: string;
  /** The adaptive sheet already owns the content gutter. */
  contentInset?: boolean;
  /** Companion controls share the pane with the stopped web app. */
  fillAvailableSpace?: boolean;
  previewId?: string;
  onTargetChange?(target: NativePreviewTarget | undefined): void;
  onDetected?(detected: boolean): void;
  autoStart?: boolean;
  onAutoStartConsumed?(): void;
  onOpenSource?(location: WorkspaceFileLocation): void;
  onConnectedOpenSource?(
    location: WorkspaceFileLocation,
    peer: { serverId: string; workspaceId: string; projectId: string },
  ): void;
  renderConnectedPublish?(input: {
    model: ConnectedBuildModel;
    target: NativePreviewTarget;
    active: boolean;
  }): React.ReactNode;
  renderBuildActions?(input: {
    target: NativePreviewTarget;
    updateMode?: NativePreviewUpdateMode;
    active: boolean;
  }): React.ReactNode;
}

function setupPlatformFor(
  target: NativePreviewTarget | undefined,
  requirements: NativePreviewRequirement[],
) {
  return target?.platform ?? requirements.find((item) => item.platform)?.platform;
}

// eslint-disable-next-line complexity -- one Native surface owns local and connected target state; protocol, sync and routing helpers stay module-level.
export function NativePreviewStartPanel({
  serverId,
  workspaceId,
  projectId,
  contentInset,
  fillAvailableSpace = true,
  previewId,
  onTargetChange,
  onDetected,
  autoStart = false,
  onAutoStartConsumed,
  onOpenSource,
  onConnectedOpenSource,
  renderConnectedPublish,
  renderBuildActions,
}: NativePreviewStartPanelProps) {
  const compact = useIsCompactFormFactor();
  const client = useHostRuntimeClient(serverId);
  const projectSetupSupported = useHostFeature(serverId, "nativeProjectSetup");
  const diagnosticsSupported = useHostFeature(serverId, "nativeBuildDiagnostics");
  const liveUpdatesSupported = useHostFeature(serverId, "nativePreviewLiveUpdates");
  const runtimeSupported = useHostFeature(serverId, "nativeRuntimeConsole");
  const timelineSupported = useHostFeature(serverId, "nativeBuildTimeline");
  const flutterSupported = useHostFeature(serverId, "nativeFlutter");
  const observationCapabilities = useRef({ runtimeSupported, timelineSupported });
  observationCapabilities.current = { runtimeSupported, timelineSupported };
  const flutterCapability = useRef(flutterSupported);
  flutterCapability.current = flutterSupported;
  const flutterInspected = useRef(false);
  const diagnosticsCapability = useRef(diagnosticsSupported);
  diagnosticsCapability.current = diagnosticsSupported;
  const [updateMode, setUpdateMode] = useState<NativePreviewUpdateMode>("live");
  const watchSupported = useHostFeature(serverId, "nativeWatchPreview");
  const wearSupported = useHostFeature(serverId, "nativeWearPreview");
  const wearCapability = useRef(wearSupported);
  wearCapability.current = wearSupported;
  const wearInspected = useRef(false);
  const watchCapability = useRef(watchSupported);
  watchCapability.current = watchSupported;
  const watchInspected = useRef(false);
  const setupSupported = useRef(projectSetupSupported);
  setupSupported.current = projectSetupSupported;
  const setupInspected = useRef(false);
  const rawControl = nativePreviewControl(client);
  const control = useMemo<Control | undefined>(
    () =>
      rawControl
        ? async (input) => {
            const response = await rawControl({
              ...input,
              ...(previewId ? { previewId } : {}),
              ...(diagnosticsCapability.current ? { includeBuildDiagnostics: true } : {}),
              ...(observationCapabilities.current.runtimeSupported
                ? { includeRuntimeConsole: true }
                : {}),
              ...(observationCapabilities.current.timelineSupported
                ? { includeBuildTimeline: true }
                : {}),
            });
            if (
              "result" in response &&
              (response.workspaceId !== input.workspaceId || response.previewId !== previewId)
            )
              throw new Error("NATIVE_TARGET_DENIED");
            return response;
          }
        : undefined,
    [rawControl, previewId],
  );
  const callEntry = useCallback(
    (entry: PanelTargetEntry, action: NativePreviewControlRequest["action"]) =>
      callEntryControl({ entry, action, previewId, localControl: control }),
    [control, previewId],
  );
  const connected = useConnectedNativeHosts({ serverId, workspaceId, projectId });
  const refreshConnected = connected.refresh;
  const autoConsumed = useRef(false);
  const consumeAutoStart = useCallback(() => {
    if (autoConsumed.current) return;
    autoConsumed.current = true;
    onAutoStartConsumed?.();
  }, [onAutoStartConsumed]);
  const visible = useRetainedPanelActive();
  const visibility = useRef({ active: visible, wake: new Set<() => void>() });
  visibility.current.active = visible;
  useEffect(() => {
    if (visible) for (const wake of visibility.current.wake) wake();
  }, [visible]);
  const waitVisible = useCallback((signal: AbortSignal): Promise<void> => {
    if (visibility.current.active || signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const wake = () => {
        visibility.current.wake.delete(wake);
        signal.removeEventListener("abort", wake);
        resolve();
      };
      visibility.current.wake.add(wake);
      signal.addEventListener("abort", wake, { once: true });
    });
  }, []);
  const generation = useRef(0);
  const mountedControl = useRef<{ workspaceId: string; previewId?: string } | null>(null);
  const running = useRef<AbortController | null>(null);
  const [targets, setTargets] = useState<NativePreviewTarget[]>([]);
  const [requirements, setRequirements] = useState<NativePreviewRequirement[]>([]);
  const [projectSetup, setProjectSetup] = useState<NativeProjectSetup>();
  const [selected, setSelected] = useState("");
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [state, setState] = useState<NativePreviewState | null>(null);
  const stateRef = useRef<NativePreviewState | null>(null);
  stateRef.current = state;
  const runtime = currentHostRuntime();
  const localHostLabel =
    runtime?.getHosts?.()?.find((host) => host.serverId === serverId)?.label ?? "This computer";
  const entries = useMemo<PanelTargetEntry[]>(() => {
    const local = targets.map((target) => ({
      key: target.id,
      remote: false,
      hostServerId: serverId,
      hostLabel: localHostLabel,
      hostPlatform: null,
      workspaceId,
      projectId,
      wireTarget: target,
      requirements,
    }));
    const remote = connected.discovery.targets.map((item) => ({
      key: `remote:${item.hostServerId}:${item.workspaceId}:${item.target.id}`,
      remote: true,
      hostServerId: item.hostServerId,
      hostLabel: item.hostLabel,
      hostPlatform: item.hostPlatform,
      workspaceId: item.workspaceId,
      projectId: item.projectId,
      wireTarget: item.target,
      requirements: item.requirements,
    }));
    const hosts = new Set([...local, ...remote].map((entry) => entry.hostServerId));
    const withLabel = (entry: Omit<PanelTargetEntry, "target">) => ({
      ...entry,
      target: {
        ...entry.wireTarget,
        id: entry.key,
        label:
          hosts.size > 1
            ? `${entry.wireTarget.label} · ${entry.hostLabel}`.slice(0, 256)
            : entry.wireTarget.label,
      },
    });
    return [...local.map(withLabel), ...remote.map(withLabel)];
  }, [
    targets,
    requirements,
    connected.discovery.targets,
    serverId,
    workspaceId,
    projectId,
    localHostLabel,
  ]);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const selectedEntry = entries.find((entry) => entry.key === selected);
  const selectedEntryRef = useRef<PanelTargetEntry | undefined>(selectedEntry);
  selectedEntryRef.current = selectedEntry;
  const readState = useCallback(
    (value: unknown) => {
      const route = selectedEntryRef.current;
      return readNativeBuildState(
        value,
        {
          projectId: route?.projectId ?? projectId,
          workspaceId: route?.workspaceId ?? workspaceId,
          targetId: route?.wireTarget.id ?? selectedRef.current,
        },
        stateRef.current,
      );
    },
    [projectId, workspaceId],
  );
  const [error, setError] = useState("");
  // Starts true so the first render never claims "nothing found" before inspection runs.
  const [inspecting, setInspecting] = useState(true);
  const checking = inspecting || connected.loading;
  const [starting, setStarting] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [viewer, setViewer] = useState<{ targetId: string } | null>(null);
  const [monitoring, setMonitoring] = useState(false);
  const [observation, setObservation] = useState<NativeObservationKind | null>(null);
  const [run, setRun] = useState<{
    startedAt: number | null;
    observed: readonly ObservedPhase[];
  }>(EMPTY_RUN);
  const phase = state?.phase;
  useEffect(() => {
    setRun((current) => {
      const observed = appendObservedPhase(current.observed, phase);
      return observed === current.observed ? current : { ...current, observed };
    });
  }, [phase]);
  useEffect(() => {
    if (checking) return;
    setSelected((current) =>
      entries.some((entry) => entry.key === current)
        ? current
        : ((
            entries.find(
              (entry) => !isNativeHostOffline(currentHostRuntime(), entry.hostServerId),
            ) ?? entries[0]
          )?.key ?? ""),
    );
  }, [checking, entries]);
  const connectedModelsRef = useRef(new Map<string, ConnectedBuildModel>());
  const [, setConnectedModelsVersion] = useState(0);
  const selectedModel = selectedEntry?.remote
    ? connectedModelsRef.current.get(`${selectedEntry.hostServerId}:${selectedEntry.workspaceId}`)
    : undefined;
  const selectedTarget = selectedEntry?.target;
  const canSelectUpdateMode =
    Boolean(selectedEntry) &&
    !selectedEntry?.remote &&
    supportsUpdateMode(liveUpdatesSupported, projectSetup, selectedTarget);
  useEffect(() => onTargetChange?.(selectedTarget), [selectedTarget, onTargetChange]);
  // A computer's status changes without its device list changing, so it is part of the key.
  const hostStatuses = [
    ...entries.map((entry) => entry.hostServerId),
    ...connected.offlineHosts.map((host) => host.serverId),
  ]
    .map((id) => nativeHostStatus(runtime, id) ?? "")
    .join();
  const targetOptions = useMemo(
    () => nativeTargetOptions(currentHostRuntime(), entries, connected.offlineHosts, hostStatuses),
    [entries, connected.offlineHosts, hostStatuses],
  );
  const selectedOffline = selectedEntry
    ? isNativeHostOffline(runtime, selectedEntry.hostServerId)
    : false;
  const selectedDisplay = useMemo(() => {
    if (!selectedEntry) return null;
    const lines = describeNativeTarget(selectedEntry.wireTarget.label, selectedEntry.hostLabel);
    const subtitle = selectedOffline ? `${lines.subtitle} · Offline` : lines.subtitle;
    return { label: lines.title, description: subtitle, spoken: selectedEntry.target.label };
  }, [selectedEntry, selectedOffline]);
  const targetIcon = useMemo(
    () =>
      selectedEntry ? (
        <NativeTargetLeading serverId={selectedEntry.hostServerId}>
          <DeviceSizeIcon sizeClass={targetSizeClass(selectedEntry.wireTarget)} size={20} />
        </NativeTargetLeading>
      ) : null,
    [selectedEntry],
  );
  const simulators = useSimulatorsEntry({
    serverId: selectedEntry?.hostServerId ?? serverId,
    workspaceId: selectedEntry?.workspaceId ?? workspaceId,
    hostLabel: selectedEntry?.hostLabel ?? localHostLabel,
  });
  useEffect(
    () => onDetected?.(entries.length > 0 || Boolean(projectSetup)),
    [onDetected, entries.length, projectSetup],
  );
  const setupPlatform = setupPlatformFor(
    selectedTarget,
    selectedEntry?.requirements ?? requirements,
  );
  const relevantRequirements = useMemo(
    () =>
      selectedEntry?.remote
        ? selectedEntry.requirements
        : requirements.filter(
            (item) =>
              !item.platform || !selectedTarget || item.platform === selectedTarget.platform,
          ),
    [requirements, selectedEntry, selectedTarget],
  );
  const available = useMemo(
    () =>
      relevantRequirements.every(
        (item) =>
          item.status === "ready" || (item.status === "missing" && item.id === "android-target"),
      ),
    [relevantRequirements],
  );

  useEffect(() => {
    if (!control || !monitoring || !visible) return;
    const abort = new AbortController();
    const generationAtStart = generation.current;
    const monitor = async () => {
      while (!abort.signal.aborted && generation.current === generationAtStart) {
        await delay(POLL_DELAY_MS, abort.signal);
        if (abort.signal.aborted || generation.current !== generationAtStart) return;
        try {
          const entry = selectedEntryRef.current;
          if (!entry) return;
          const result = resultOf(await callEntry(entry, { kind: "status" }));
          if (abort.signal.aborted || generation.current !== generationAtStart) return;
          if (!result?.ok) throw new Error(errorText(result));
          const next = readState(result.state);
          setState((current) =>
            current &&
            next &&
            current.revision === next.revision &&
            (current.idleDeadlineAt ?? 0) > (next.idleDeadlineAt ?? 0)
              ? current
              : next,
          );
          if (isTerminalPhase(next?.phase)) {
            setViewer(null);
            setMonitoring(false);
            return;
          }
          if (next && BUSY_PHASES.has(next.phase)) setViewer(null);
          else if (isViewerPhase(next?.phase))
            setViewer((current) => current ?? { targetId: entry.key });
        } catch {
          if (!abort.signal.aborted && generation.current === generationAtStart)
            setError(SAFE_ERROR);
          return;
        }
      }
    };
    void monitor();
    return () => abort.abort();
  }, [callEntry, control, monitoring, visible, readState]);

  const stopEntry = useCallback(
    async (entry: PanelTargetEntry | undefined, signal?: AbortSignal) => {
      if (!entry) return;
      const attempt = generation.current;
      try {
        const result = await callEntry(entry, { kind: "stop" });
        if (signal?.aborted || generation.current !== attempt) return;
        const stopResult = resultOf(result);
        if (stopResult?.ok === false) setError(errorText(result));
        else if (stopResult?.ok === true && stopResult.state) {
          const stopped = readState(stopResult.state);
          if (!(stateRef.current?.phase === "failed" && stopped?.phase === "stopped"))
            setState(stopped);
        }
      } catch {
        if (!signal?.aborted && generation.current === attempt) setError(SAFE_ERROR);
      }
    },
    [callEntry, readState],
  );
  const stop = useCallback(
    async (signal?: AbortSignal) => stopEntry(selectedEntryRef.current, signal),
    [stopEntry],
  );

  useEffect(() => {
    const owner = { workspaceId, previewId };
    mountedControl.current = owner;
    const attempt = ++generation.current;
    const abort = new AbortController();
    running.current = abort;
    setTargets([]);
    setRequirements([]);
    setProjectSetup(undefined);
    setSelected("");
    setState(null);
    setViewer(null);
    setReloading(false);
    setError("");
    if (!control) return () => abort.abort();
    const includeProjectSetup = setupSupported.current;
    const includeWatchos = watchCapability.current;
    const includeWearos = wearCapability.current;
    setupInspected.current = includeProjectSetup;
    watchInspected.current = includeWatchos;
    wearInspected.current = includeWearos;
    flutterInspected.current = flutterCapability.current;
    setInspecting(true);
    void (async () => {
      try {
        const response = await control({
          workspaceId,
          action: {
            ...nativeInspectionAction(includeProjectSetup, includeWatchos, includeWearos),
            ...(flutterCapability.current ? { includeFlutter: true } : {}),
          },
        });
        if (abort.signal.aborted || generation.current !== attempt) return;
        const result = resultOf(response);
        if (!result?.ok) {
          setError(errorText(response));
          return;
        }
        setTargets(result.inventory?.targets ?? []);
        setRequirements(result.inventory?.requirements ?? []);
        setProjectSetup(result.inventory?.projectSetup);
        setSelected(result.inventory?.targets[0]?.id ?? "");
      } catch {
        if (!abort.signal.aborted && generation.current === attempt) setError(SAFE_ERROR);
      } finally {
        if (!abort.signal.aborted && generation.current === attempt) setInspecting(false);
        if (running.current === abort) running.current = null;
      }
    })();
    return () => {
      abort.abort();
      setMonitoring(false);
      running.current?.abort();
      running.current = null;
      // Closing a tab releases its reservation; stopping the app keeps the tab reusable.
      if (previewId) {
        mountedControl.current = null;
        queueMicrotask(() => {
          // React may replay setup immediately; that screen still owns this reservation.
          const next = mountedControl.current;
          if (next?.workspaceId === workspaceId && next.previewId === previewId) return;
          const entry = selectedEntryRef.current;
          if (entry?.remote) void callEntry(entry, { kind: "close" }).catch(() => {});
          else void control?.({ workspaceId, action: { kind: "close" } }).catch(() => {});
        });
      } else void stop(abort.signal);
    };
  }, [callEntry, control, stop, workspaceId, previewId]);

  useEffect(
    () => () => {
      for (const model of connectedModelsRef.current.values()) model.close();
      connectedModelsRef.current.clear();
    },
    [projectId, serverId, workspaceId],
  );

  const refreshReadiness = useCallback(async () => {
    if (!control || checking || isPreviewActive(starting, monitoring, Boolean(viewer))) return;
    refreshConnected();
    const attempt = ++generation.current;
    const abort = new AbortController();
    running.current = abort;
    setInspecting(true);
    setError("");
    try {
      const result = resultOf(
        await control({
          workspaceId,
          action: {
            ...nativeInspectionAction(projectSetupSupported, watchSupported, wearSupported),
            ...(flutterCapability.current ? { includeFlutter: true } : {}),
          },
        }),
      );
      if (abort.signal.aborted || generation.current !== attempt) return;
      if (!result?.ok) {
        setError(errorText(result));
        return;
      }
      const next = result.inventory?.targets ?? [];
      setTargets(next);
      setRequirements(result.inventory?.requirements ?? []);
      setProjectSetup(result.inventory?.projectSetup);
    } catch {
      if (!abort.signal.aborted && generation.current === attempt) setError(SAFE_ERROR);
    } finally {
      if (!abort.signal.aborted && generation.current === attempt) setInspecting(false);
      if (running.current === abort) running.current = null;
    }
  }, [
    refreshConnected,
    control,
    checking,
    monitoring,
    starting,
    viewer,
    workspaceId,
    projectSetupSupported,
    watchSupported,
    wearSupported,
  ]);

  // A capability snapshot updates setup availability, not the app's lifecycle.
  // If the flag arrives after connection, refresh metadata only once while idle.
  useEffect(() => {
    if (
      (!(projectSetupSupported && !setupInspected.current) &&
        !(watchSupported && !watchInspected.current) &&
        !(wearSupported && !wearInspected.current) &&
        !(flutterSupported && !flutterInspected.current)) ||
      !control ||
      starting ||
      inspecting ||
      monitoring ||
      viewer
    )
      return;
    setupInspected.current = projectSetupSupported;
    watchInspected.current = watchSupported;
    wearInspected.current = wearSupported;
    flutterInspected.current = flutterSupported;
    void refreshReadiness();
  }, [
    projectSetupSupported,
    watchSupported,
    wearSupported,
    flutterSupported,
    control,
    starting,
    inspecting,
    monitoring,
    viewer,
    refreshReadiness,
  ]);

  const start = useCallback(async () => {
    if (startBlocked(control, selected, available, running.current)) return;
    const entry = startableNativeEntry(currentHostRuntime(), entriesRef.current, selected);
    if (!entry) return;
    consumeAutoStart();
    const abort = new AbortController();
    running.current = abort;
    const attempt = ++generation.current;
    setError("");
    setMonitoring(false);
    setViewer(null);
    setStarting(true);
    setRun({ startedAt: Date.now(), observed: [] });
    setState({
      projectId: entry.projectId,
      workspaceId: entry.workspaceId,
      targetId: entry.wireTarget.id,
      revision: 0,
      phase: "preparing",
    });
    try {
      await prepareRemoteEntry({
        entry,
        source: { serverId, workspaceId, projectId },
        models: connectedModelsRef.current,
        onCreated: () => setConnectedModelsVersion((value) => value + 1),
      });
      if (abort.signal.aborted || generation.current !== attempt) return;
      const target = entry.wireTarget;
      const response = await callEntry(entry, {
        ...createStartAction(target, target.id),
        ...(target.framework === "flutter" && flutterCapability.current
          ? { includeFlutter: true }
          : {}),
        ...(canSelectUpdateMode ? { updateMode } : {}),
      });
      if (abort.signal.aborted || generation.current !== attempt) return;
      const result = resultOf(response);
      if (!result?.ok) throw new Error(errorText(response));
      const lastState = await pollNativePreview(
        (input) => callEntry(entry, input.action),
        entry.workspaceId,
        readState(result.state),
        abort.signal,
        () => !abort.signal.aborted && generation.current === attempt,
        setState,
        readState,
        waitVisible,
      );
      if (abort.signal.aborted || generation.current !== attempt) return;
      stateRef.current = lastState;
      setState(lastState);
      if (!isCurrentPhase(lastState)) throw new Error(launchFailure(lastState));
      setViewer({ targetId: entry.key });
      setMonitoring(true);
    } catch (cause) {
      if (!abort.signal.aborted && generation.current === attempt) {
        setError(displayStartFailure(cause));
        await stopEntry(entry, abort.signal);
      }
    } finally {
      if (running.current === abort) running.current = null;
      if (generation.current === attempt) setStarting(false);
    }
  }, [
    available,
    callEntry,
    canSelectUpdateMode,
    consumeAutoStart,
    control,
    projectId,
    readState,
    selected,
    serverId,
    stopEntry,
    updateMode,
    waitVisible,
    workspaceId,
  ]);

  useEffect(() => {
    const setupBlocked =
      !selectedEntry?.remote &&
      projectSetup &&
      (!projectSetup.cliReady ||
        projectSetup.platforms.some(
          (item) => item.platform === selectedTarget?.platform && item.status !== "present",
        ));
    if (
      !autoStart ||
      autoConsumed.current ||
      !visible ||
      checking ||
      !control ||
      !selectedTarget ||
      !available ||
      setupBlocked ||
      error ||
      state ||
      starting ||
      monitoring ||
      viewer ||
      running.current
    )
      return;
    consumeAutoStart();
    void start();
  }, [
    autoStart,
    available,
    checking,
    consumeAutoStart,
    control,
    error,
    monitoring,
    projectSetup,
    selectedEntry,
    selectedTarget,
    start,
    starting,
    state,
    viewer,
    visible,
  ]);

  const selectTarget = useCallback(
    (targetId: string) => {
      if (targetId === selected) return;
      const previous = selectedEntryRef.current;
      generation.current += 1;
      running.current?.abort();
      running.current = null;
      setStarting(false);
      setMonitoring(false);
      setReloading(false);
      setSelected(targetId);
      setState(null);
      setViewer(null);
      void stopEntry(previous);
    },
    [selected, stopEntry],
  );
  const cancel = useCallback(() => {
    consumeAutoStart();
    generation.current += 1;
    running.current?.abort();
    running.current = null;
    setStarting(false);
    setMonitoring(false);
    setReloading(false);
    setViewer(null);
    void stop();
  }, [consumeAutoStart, stop]);
  const startPreview = useCallback(() => void start(), [start]);
  const restart = useCallback(async () => {
    const entry = selectedEntryRef.current;
    if (!entry || (!entry.remote && !control) || running.current || starting) return;
    const abort = new AbortController();
    const attempt = ++generation.current;
    running.current = abort;
    setStarting(true);
    setMonitoring(false);
    setError("");
    try {
      const response = await callEntry(entry, { kind: "stop" });
      if (abort.signal.aborted || generation.current !== attempt) return;
      if (!resultOf(response)?.ok) {
        setError(errorText(response));
        setMonitoring(isViewerPhase(stateRef.current?.phase));
        return;
      }
      running.current = null;
      setViewer(null);
      await start();
    } catch (cause) {
      if (!abort.signal.aborted && generation.current === attempt) {
        setError(displayStartFailure(cause));
        setMonitoring(isViewerPhase(stateRef.current?.phase));
      }
    } finally {
      if (running.current === abort) running.current = null;
      if (generation.current === attempt) setStarting(false);
    }
  }, [callEntry, control, start, starting]);
  const restartPreview = useCallback(() => void restart(), [restart]);
  const reload = useCallback(
    async (mode: "hot-reload" | "hot-restart") => {
      const entry = selectedEntryRef.current;
      if (
        !entry ||
        (!entry.remote && !control) ||
        reloading ||
        !visible ||
        selectedTarget?.framework !== "flutter" ||
        !flutterCapability.current
      )
        return;
      const attempt = generation.current;
      setReloading(true);
      try {
        const result = resultOf(await callEntry(entry, { kind: "reload", mode }));
        if (attempt !== generation.current || !visibility.current.active) return;
        if (!result?.ok) {
          setError(errorText(result));
          return;
        }
        const next = readState(result.state);
        if (next) setState(next);
      } catch {
        if (attempt === generation.current && visibility.current.active) setError(SAFE_ERROR);
      } finally {
        if (attempt === generation.current) setReloading(false);
      }
    },
    [callEntry, control, reloading, visible, selectedTarget, readState],
  );
  const bridge = getNativeSimulatorBridge();
  const viewerEntry = viewer
    ? (entries.find((entry) => entry.key === viewer.targetId) ?? selectedEntry)
    : undefined;
  const nativeTarget = useMemo(
    () =>
      viewer && viewerEntry
        ? {
            serverId: viewerEntry.hostServerId,
            target: {
              target: {
                workspaceId: viewerEntry.workspaceId,
                scriptName: `native-${viewerEntry.wireTarget.id}${previewId ? `-${previewId}` : ""}`,
              },
              scope: {
                projectId: viewerEntry.projectId,
                targetId: viewerEntry.wireTarget.id,
                grant: nativeTargetGrant(viewerEntry.wireTarget),
              },
            },
          }
        : null,
    [previewId, viewer, viewerEntry],
  );
  const connect = useMemo(
    () =>
      nativeTarget && bridge
        ? (signal: AbortSignal) => connectSimulatorBridge(bridge, nativeTarget, signal)
        : undefined,
    [bridge, nativeTarget],
  );
  const setupRequest = useCallback(
    async (action: NativePreviewControlRequest["action"]) => {
      const entry = selectedEntryRef.current;
      if (entry) return resultOf(await callEntry(entry, action));
      return control ? resultOf(await control({ workspaceId, action })) : undefined;
    },
    [callEntry, control, workspaceId],
  );
  const recheck = useCallback(() => void refreshReadiness(), [refreshReadiness]);
  const keepRunning = useCallback(async () => {
    const entry = selectedEntryRef.current;
    if (!entry || (!entry.remote && !control) || !isViewerPhase(state?.phase)) return;
    const attempt = generation.current;
    try {
      const result = resultOf(await callEntry(entry, { kind: "keep-running" }));
      if (attempt !== generation.current) return;
      if (!result?.ok) throw new Error(errorText(result));
      const next = readState(result.state);
      if (next) setState(next);
    } catch {
      if (attempt === generation.current) setError(SAFE_ERROR);
    }
  }, [callEntry, control, state?.phase, readState]);
  const targetPicker = useMemo(
    () => (
      <SelectField
        label="Native preview target"
        field={false}
        size={compact ? "md" : "sm"}
        value={selected || null}
        selectedDisplay={selectedDisplay}
        options={targetOptions}
        renderOption={renderNativeTargetOption}
        onChange={selectTarget}
        placeholder="Choose a simulator"
        emptyText="No native targets available"
        disabled={starting}
        triggerLeading={targetIcon}
      />
    ),
    [compact, selected, selectedDisplay, targetOptions, selectTarget, starting, targetIcon],
  );
  const activeEntry = viewerEntry ?? selectedEntry;
  const activeTargetId = activeEntry?.wireTarget.id ?? viewer?.targetId ?? selected;
  const deviceLabel = activeEntry?.target.label;
  const issueCount = state?.buildDiagnostics?.issues.length ?? 0;
  const diagnosticsEnabled = selectedEntry?.remote ? true : diagnosticsSupported;
  const toggleObservation = useCallback(
    (kind: NativeObservationKind) => setObservation((current) => (current === kind ? null : kind)),
    [],
  );
  const closeObservation = useCallback(() => setObservation(null), []);
  const observations = useMemo<NativeToolbarObservations>(
    () => ({
      issues: { available: diagnosticsEnabled, count: issueCount },
      timeline: { available: timelineSupported },
      console: { available: runtimeSupported },
      open: observation,
      toggle: toggleObservation,
    }),
    [
      diagnosticsEnabled,
      issueCount,
      timelineSupported,
      runtimeSupported,
      observation,
      toggleObservation,
    ],
  );
  useEffect(() => {
    if (!viewer) setObservation(null);
  }, [viewer]);
  const simulatorsButton = simulators.button;
  const renderNativeToolbar = useCallback(
    (controls: SimulatorViewControls) => (
      <NativePreviewToolbar
        serverId={serverId}
        workspaceId={workspaceId}
        projectId={projectId}
        targetId={activeTargetId}
        controls={controls}
        onStop={cancel}
        onRestart={restartPreview}
        busy={starting}
        picker={targetPicker}
        deviceLabel={deviceLabel}
        observations={observations}
        trailing={simulatorsButton(compact)}
      />
    ),
    [
      compact,
      simulatorsButton,
      serverId,
      workspaceId,
      projectId,
      activeTargetId,
      cancel,
      restartPreview,
      starting,
      targetPicker,
      deviceLabel,
      observations,
    ],
  );
  const failure = panelFailure(error, state);
  const openSource =
    selectedEntry?.remote && onConnectedOpenSource
      ? (location: WorkspaceFileLocation) =>
          onConnectedOpenSource(location, {
            serverId: selectedEntry.hostServerId,
            workspaceId: selectedEntry.workspaceId,
            projectId: selectedEntry.projectId,
          })
      : onOpenSource;
  const meaningfulRequirements = requirements.filter((item) => item.status !== "ready");
  const localHasProject =
    targets.length > 0 || meaningfulRequirements.length > 0 || Boolean(projectSetup);
  const sourcePlatform =
    runtime?.getClient?.(serverId)?.getLastServerInfoMessage?.()?.platform ?? null;
  // The source client's platform is read for empty-state wording only; no request is sent.
  const emptyReason: "no-project" | "no-mac" | "no-device" = !localHasProject
    ? "no-project"
    : (() => {
        const platforms = new Set<string>([
          ...targets.map((target) => target.platform),
          ...meaningfulRequirements.flatMap((item) => (item.platform ? [item.platform] : [])),
          ...(projectSetup?.platforms.map((item) => item.platform) ?? []),
        ]);
        const iosOnly =
          platforms.has("ios") && !platforms.has("android") && !platforms.has("wearos");
        const connectedMac = connected.discovery.connectedMac || sourcePlatform === "macos";
        return iosOnly && !connectedMac ? "no-mac" : "no-device";
      })();
  const localUnsupportedOnly = requirements.every(
    (item) => item.status === "ready" || item.status === "unsupported",
  );
  const hasContent =
    checking ||
    entries.length > 0 ||
    Boolean(error) ||
    Boolean(projectSetup) ||
    !localUnsupportedOnly;
  const passive = passiveView({
    hasControl: Boolean(control),
    full: fillAvailableSpace,
    inspecting: checking,
    emptyReason,
    visible: Boolean(control) && hasContent,
    onRefresh: recheck,
  });
  // A companion stays silent. The full view can still show a disconnected computer's inventory.
  if (passive === null) return passive;
  const simulatorEntry = simulators.button();
  if (passive !== undefined)
    return (
      <View style={styles.frame} onLayout={simulators.measure}>
        <View style={styles.main}>
          {simulatorEntry ? <View style={styles.passiveActions}>{simulatorEntry}</View> : null}
          {passive}
        </View>
        {simulators.dock}
      </View>
    );
  const view = launchView({
    viewing: Boolean(connect),
    starting,
    phase,
    failure,
    run,
    headline: {
      inspecting: checking,
      targetCount: entries.length,
      available,
      projectSetup: Boolean(projectSetup && projectSetupSupported),
      failed: Boolean(failure),
    },
  });
  return (
    <View
      style={panelStyles(fillAvailableSpace, Boolean(connect))}
      testID="native-preview-start-panel"
      onLayout={simulators.measure}
    >
      <View style={styles.main}>
        <ScrollView
          style={connect ? styles.hidden : styles.setup}
          contentContainerStyle={styles.panelContent(contentInset)}
        >
          <View style={styles.column}>
            {!connect && simulatorEntry ? (
              <View style={styles.entryRow}>{simulatorEntry}</View>
            ) : null}
            <NativeLaunchHeader headline={view.headline} phase={view.headerPhase} />
            <NativeLaunchProgress
              visible={view.launching}
              phase={view.progressPhase}
              observed={run.observed}
              startedAt={view.startedAt}
            />
            <NativePreviewFailure
              diagnostic={view.pageFailure}
              issues={state?.buildDiagnostics?.issues}
            />
            <NativePanelBuildDiagnostics
              workspaceId={selectedEntry?.workspaceId ?? workspaceId}
              state={state}
              enabled={selectedEntry?.remote ? true : diagnosticsSupported}
              visible={!connect}
              onOpenSource={openSource}
            />
            <NativeTargetField
              options={targetOptions}
              value={selected}
              selectedDisplay={selectedDisplay}
              onChange={selectTarget}
              disabled={checking}
              leading={targetIcon}
            />
            <NativeUpdateModeField
              visible={canSelectUpdateMode}
              value={updateMode}
              onChange={setUpdateMode}
              disabled={updateModeLocked(checking, starting, monitoring, viewer)}
            />
            <NativeViewOnlyNote target={selectedTarget} />
            <NativePanelActions
              externalActionsProvided={Boolean(renderBuildActions)}
              available={available && Boolean(selected) && !selectedOffline}
              inspecting={checking}
              starting={starting}
              active={monitoring || Boolean(viewer)}
              start={startPreview}
              stop={cancel}
              refresh={recheck}
            />
            <NativeReadinessList requirements={relevantRequirements} />
            {projectSetup && projectSetupSupported && !selectedEntry?.remote ? (
              <NativeProjectSetupPanel
                key={`${serverId}:${workspaceId}`}
                project={projectSetup}
                request={setupRequest}
                recheck={recheck}
                disabled={isPreviewActive(starting, monitoring, Boolean(viewer))}
              />
            ) : null}
            <NativeSetupGuidance
              key={workspaceId}
              platform={setupPlatform}
              requirements={relevantRequirements}
              request={setupRequest}
            />
          </View>
        </ScrollView>
        <NativeBuildActionsSlot
          target={selectedTarget}
          render={renderBuildActions}
          updateMode={canSelectUpdateMode ? updateMode : undefined}
          active={visible && !checking}
        />
        {selectedEntry?.remote && selectedEntry.hostPlatform === "macos" && selectedModel ? (
          <>
            <NativeConnectedTargetTools
              model={selectedModel}
              source={{ serverId, workspaceId, projectId }}
              target={selectedEntry.wireTarget}
              updateMode={canSelectUpdateMode ? updateMode : undefined}
              active={visible && !checking}
            />
            {renderConnectedPublish?.({
              model: selectedModel,
              target: selectedEntry.wireTarget,
              active: visible && !checking,
            })}
          </>
        ) : null}
        <NativePanelActions
          externalActionsProvided={Boolean(renderBuildActions)}
          externalSlot
          connected={Boolean(connect)}
          available={available && Boolean(selected) && !selectedOffline}
          inspecting={checking}
          starting={starting}
          active={monitoring || Boolean(viewer)}
          start={startPreview}
          stop={cancel}
          refresh={recheck}
        />
        {entries.length ? (
          <View style={connect ? styles.viewerRow : undefined}>
            <View style={connect ? styles.viewerMain : undefined}>
              <NativeRunStatus
                state={state}
                connect={connect}
                onKeepRunning={keepRunning}
                renderToolbar={renderNativeToolbar}
                deviceLabel={deviceLabel}
                appleHostId={
                  activeEntry?.wireTarget.platform === "ios" ||
                  activeEntry?.wireTarget.platform === "watchos"
                    ? activeEntry.hostServerId
                    : undefined
                }
              />
            </View>
            {connect && observation ? (
              <NativeObservationSidebar
                kind={observation}
                state={state}
                onClose={closeObservation}
                onOpenSource={openSource}
              />
            ) : null}
          </View>
        ) : null}
        <NativePreviewFailure
          diagnostic={view.viewerFailure}
          issues={state?.buildDiagnostics?.issues}
        />
        <NativeFlutterReloadActions
          target={selectedTarget}
          phase={phase}
          enabled={flutterSupported}
          busy={reloading}
          onReload={reload}
        />
        <NativeRunObservations
          visible={!connect}
          state={state}
          runtimeEnabled={runtimeSupported}
          timelineEnabled={timelineSupported}
          onOpenSource={openSource}
        />
      </View>
      {simulators.dock}
    </View>
  );
}

/** Room for the list beside a stream that is still usable. */
const SIDE_BY_SIDE_WIDTH = 760;

/**
 * The way into the computer's simulators: a button, and the panel it opens beside the preview or in
 * a sheet. Looking at devices never changes what the preview builds or runs.
 */
function useSimulatorsEntry(input: { serverId: string; workspaceId: string; hostLabel: string }) {
  const compact = useIsCompactFormFactor();
  const allowed = useCanManageSimulators(input.serverId);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [width, setWidth] = useState(0);
  const ref = useRef<View>(null);
  const toggle = useCallback(() => {
    setUsed(true);
    setOpen((value) => !value);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    ref.current?.focus?.();
  }, []);
  const measure = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const button = useCallback(
    (iconOnly?: boolean) =>
      allowed ? (
        <SimulatorsButton ref={ref} open={open} iconOnly={iconOnly} onPress={toggle} />
      ) : null,
    [allowed, open, toggle],
  );
  const dock =
    used && allowed ? (
      <SimulatorsDock
        key={input.serverId}
        serverId={input.serverId}
        workspaceId={input.workspaceId}
        hostLabel={input.hostLabel}
        open={open}
        wide={!compact && width >= SIDE_BY_SIDE_WIDTH}
        onClose={close}
      />
    ) : null;
  return { button, dock, measure };
}

const NATIVE_UPDATE_OPTIONS = [
  { id: "live", value: "live" as const, label: "Live updates" },
  { id: "bundled", value: "bundled" as const, label: "Bundled build" },
];

function NativePanelActions({
  externalActionsProvided,
  externalSlot = false,
  connected = false,
  ...props
}: Parameters<typeof NativePreviewActions>[0] & {
  externalActionsProvided: boolean;
  externalSlot?: boolean;
  connected?: boolean;
}) {
  if (externalActionsProvided !== externalSlot || (externalSlot && connected)) return null;
  return <NativePreviewActions {...props} />;
}

function NativeBuildActionsSlot({
  target,
  render,
  updateMode,
  active,
}: {
  target?: NativePreviewTarget;
  render?: NativePreviewStartPanelProps["renderBuildActions"];
  updateMode?: NativePreviewUpdateMode;
  active: boolean;
}) {
  if (!target || !render) return null;
  return <View>{render({ target, updateMode, active })}</View>;
}
function NativeRunObservations({
  visible,
  state,
  runtimeEnabled,
  timelineEnabled,
  onOpenSource,
}: {
  /** Once the preview is open these live behind icons in its top bar instead. */
  visible: boolean;
  state: NativePreviewState | null;
  runtimeEnabled: boolean;
  timelineEnabled: boolean;
  onOpenSource?: NativePreviewStartPanelProps["onOpenSource"];
}) {
  if (!visible) return null;
  return (
    <View style={styles.observations}>
      {timelineEnabled ? <NativeBuildTimelineView snapshot={state?.buildTimeline} /> : null}
      {runtimeEnabled ? (
        <NativeRuntimeConsoleView snapshot={state?.runtimeConsole} onOpenSource={onOpenSource} />
      ) : null}
    </View>
  );
}
function NativeFlutterReloadActions({
  target,
  phase,
  enabled,
  busy,
  onReload,
}: {
  target?: NativePreviewTarget;
  phase: NativePreviewPhase | undefined;
  enabled: boolean;
  busy: boolean;
  onReload(mode: "hot-reload" | "hot-restart"): Promise<void>;
}) {
  const compact = useIsCompactFormFactor();
  const hotReload = useCallback(() => void onReload("hot-reload"), [onReload]);
  const hotRestart = useCallback(() => void onReload("hot-restart"), [onReload]);
  if (!enabled || target?.framework !== "flutter" || !isViewerPhase(phase)) return null;
  return (
    <View style={styles.actions}>
      <Button variant="outline" size={compact ? "md" : "sm"} disabled={busy} onPress={hotReload}>
        Hot reload
      </Button>
      <Button variant="outline" size={compact ? "md" : "sm"} disabled={busy} onPress={hotRestart}>
        Hot restart
      </Button>
    </View>
  );
}

function supportsUpdateMode(
  supported: boolean,
  setup: NativeProjectSetup | undefined,
  target: NativePreviewTarget | undefined,
): boolean {
  return (
    supported &&
    setup?.kind === "expo" &&
    target?.framework !== "flutter" &&
    (target?.platform === "ios" || target?.platform === "android")
  );
}

function updateModeLocked(
  inspecting: boolean,
  starting: boolean,
  monitoring: boolean,
  viewer: unknown,
): boolean {
  return inspecting || starting || monitoring || Boolean(viewer);
}

function NativeUpdateModeField({
  visible,
  value,
  onChange,
  disabled,
}: {
  visible: boolean;
  value: NativePreviewUpdateMode;
  onChange(value: NativePreviewUpdateMode): void;
  disabled: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const selectedDisplay = useMemo(
    () => ({ label: value === "live" ? "Live updates" : "Bundled build" }),
    [value],
  );
  if (!visible) return null;
  return (
    <SelectField<NativePreviewUpdateMode>
      label="Native preview updates"
      field={false}
      size={compact ? "md" : "sm"}
      value={value}
      selectedDisplay={selectedDisplay}
      options={NATIVE_UPDATE_OPTIONS}
      onChange={onChange}
      placeholder="Choose update mode"
      emptyText="No update modes available"
      disabled={disabled}
    />
  );
}

function NativePanelBuildDiagnostics({
  workspaceId,
  state,
  enabled,
  visible,
  onOpenSource,
}: {
  workspaceId: string;
  state: NativePreviewState | null;
  enabled: boolean;
  visible: boolean;
  onOpenSource?: NativePreviewStartPanelProps["onOpenSource"];
}) {
  if (!enabled || !visible) return null;
  return (
    <NativeBuildDiagnosticsView
      key={`${workspaceId}:${state?.revision ?? 0}`}
      snapshot={state?.buildDiagnostics}
      onOpenSource={onOpenSource}
    />
  );
}

function NativeViewOnlyNote({ target }: { target: NativePreviewTarget | undefined }) {
  if (target?.platform === "watchos" && target.viewOnly)
    return (
      <Text style={styles.note}>
        Watch preview is view-only. Touch and Digital Crown controls are not available yet.
      </Text>
    );
  if (target?.platform === "wearos" && target.viewOnly)
    return (
      <Text style={styles.note}>
        Wear OS preview is view-only. Touch and rotary controls are not available yet.
      </Text>
    );
  return null;
}

/**
 * Launch page presentation. While the viewer is open the setup page is hidden, so a
 * failure is shown below the viewer instead; elapsed time belongs to a user-started launch.
 */
function launchView(input: {
  viewing: boolean;
  starting: boolean;
  phase: NativePreviewPhase | undefined;
  failure: string | undefined;
  run: { startedAt: number | null };
  headline: Parameters<typeof nativeLaunchHeadline>[0];
}) {
  const launching = !input.viewing && (input.starting || isNativeBusyPhase(input.phase));
  return {
    launching,
    headline: nativeLaunchHeadline({ ...input.headline, launching }),
    headerPhase: launching ? undefined : input.phase,
    progressPhase: input.phase ?? ("preparing" as const),
    startedAt: input.starting ? input.run.startedAt : null,
    pageFailure: input.viewing ? undefined : input.failure,
    viewerFailure: input.viewing ? input.failure : undefined,
  };
}

/**
 * Non-launch states. `undefined` means the launch page should render. Companion panels
 * stay silent so the Script start state keeps the pane; the full Native view explains why
 * there is nothing to launch.
 */
function passiveView(input: {
  hasControl: boolean;
  full: boolean;
  inspecting: boolean;
  emptyReason: "no-project" | "no-mac" | "no-device";
  visible: boolean;
  onRefresh(): void;
}): React.ReactElement | null | undefined {
  if (!input.hasControl) return input.full ? <NativeEmptyState kind="unavailable" /> : null;
  if (input.visible) return undefined;
  if (input.inspecting)
    return (
      <View style={styles.inspection}>
        <NativeStatusIcon tone="busy" />
        <Text style={styles.note} accessibilityLiveRegion="polite">
          Checking native preview...
        </Text>
      </View>
    );
  return input.full ? (
    <NativeEmptyState kind="empty" reason={input.emptyReason} onRefresh={input.onRefresh} />
  ) : null;
}

function NativeTargetField({
  options,
  value,
  selectedDisplay,
  onChange,
  disabled,
  leading,
}: {
  options: NativeTargetOption[];
  value: string;
  selectedDisplay: { label: string; description?: string; spoken?: string } | null;
  onChange(value: string): void;
  disabled: boolean;
  leading?: React.ReactNode;
}) {
  if (!options.length) return null;
  return (
    <SelectField
      label="Native preview target"
      field={false}
      value={value || null}
      selectedDisplay={selectedDisplay}
      options={options}
      renderOption={renderNativeTargetOption}
      onChange={onChange}
      placeholder="Choose a simulator"
      emptyText="No native targets available"
      disabled={disabled}
      triggerLeading={leading}
      triggerTwoLines
    />
  );
}

function NativePreviewActions({
  available,
  inspecting,
  starting,
  active,
  start,
  stop,
  refresh,
}: {
  available: boolean;
  inspecting: boolean;
  starting: boolean;
  active: boolean;
  start(): void;
  stop(): void;
  refresh(): void;
}) {
  return (
    <View style={styles.actions}>
      <PreviewActionHint label="Build and open the selected native app">
        <Button
          accessibilityLabel="Start native preview"
          disabled={!available || inspecting || starting}
          onPress={start}
          leftIcon={Play}
          style={styles.action}
        >
          Start
        </Button>
      </PreviewActionHint>
      <PreviewActionHint label={starting ? "Cancel native preview" : "Stop native app"}>
        <Button
          accessibilityLabel={starting ? "Cancel native preview" : "Stop native app"}
          disabled={!starting && !active}
          onPress={stop}
          variant="outline"
          style={styles.action}
        >
          {starting ? "Cancel" : "Stop"}
        </Button>
      </PreviewActionHint>
      <PreviewActionHint label="Check targets and setup again">
        <Button
          accessibilityLabel="Refresh"
          disabled={inspecting || starting || active}
          onPress={refresh}
          variant="ghost"
          leftIcon={RefreshCw}
          loading={inspecting}
          style={styles.action}
        />
      </PreviewActionHint>
    </View>
  );
}

function NativeRunStatus({
  state,
  connect,
  onKeepRunning,
  renderToolbar,
  deviceLabel,
  appleHostId,
}: {
  deviceLabel?: string;
  /** The computer running an Apple preview. */
  appleHostId?: string;
  state: NativePreviewState | null;
  connect?: React.ComponentProps<typeof SimulatorView>["connect"];
  onKeepRunning(): void;
  renderToolbar: React.ComponentProps<typeof SimulatorView>["renderToolbar"];
}) {
  const visible = useRetainedPanelActive();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!visible || !state?.idleDeadlineAt || !isViewerPhase(state.phase)) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state?.idleDeadlineAt, state?.phase, visible]);
  const secondsLeft = state?.idleDeadlineAt
    ? Math.max(0, Math.ceil((state.idleDeadlineAt - now) / 1000))
    : null;
  return (
    <>
      {secondsLeft !== null && secondsLeft <= 30 && isViewerPhase(state?.phase) ? (
        <View style={styles.actions}>
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            {secondsLeft > 0
              ? `App stops in ${secondsLeft} seconds without interaction.`
              : "Stopping idle app..."}
          </Text>
          {secondsLeft > 0 ? (
            <PreviewActionHint label="Extend the app's idle deadline">
              <Button accessibilityLabel="Keep native app running" onPress={onKeepRunning}>
                Keep running
              </Button>
            </PreviewActionHint>
          ) : null}
        </View>
      ) : null}
      {state?.idleStopped ? (
        <Alert
          variant="info"
          description="App stopped after inactivity. Start it again when ready."
        />
      ) : null}
      {connect && appleHostId ? <PreviewSimulatorControlNotice serverId={appleHostId} /> : null}
      {connect ? (
        <SimulatorView
          connect={connect}
          title="Native app preview"
          deviceLabel={deviceLabel}
          showStopControl={false}
          showTitle={false}
          renderToolbar={renderToolbar}
          renderFooter={renderNativeFooter}
        />
      ) : null}
    </>
  );
}

function renderNativeFooter(footer: SimulatorFooterState) {
  return <NativePreviewFooter {...footer} />;
}

const styles = StyleSheet.create((theme) => ({
  viewerRow: { flex: 1, minHeight: 0, flexDirection: "row" },
  viewerMain: { flex: 1, minWidth: 0, minHeight: 0 },
  panel: { flex: 1, minHeight: 0, width: "100%", flexDirection: "row" },
  frame: { flex: 1, minHeight: 0, width: "100%", flexDirection: "row" },
  main: { flexGrow: 1, flexShrink: 1, minWidth: 0, minHeight: 0 },
  entryRow: { flexDirection: "row", justifyContent: "flex-end", marginBottom: -theme.spacing[2] },
  passiveActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
  },
  companionPanel: { flexGrow: 0, flexBasis: "auto", maxHeight: "50%" },
  inspection: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  setup: { flex: 1 },
  hidden: { display: "none" },
  panelContent: (contentInset?: boolean) => ({
    flexGrow: 1,
    padding: contentInset === false ? 0 : theme.spacing[4],
  }),
  // A readable launch column on wide panes; full width in narrow panes and sheets.
  column: { width: "100%", maxWidth: 560, alignSelf: "center", gap: theme.spacing[4] },
  // The timeline and console sit under the page, on the same centred column as its content.
  observations: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[3],
    gap: theme.spacing[2],
  },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  // Retain the field-height touch target while fitting the three short actions
  // inside the narrow sheet's content rail. Enlarged text can still wrap.
  action: { maxWidth: "100%", paddingHorizontal: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
