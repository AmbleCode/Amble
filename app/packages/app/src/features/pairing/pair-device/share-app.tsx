import { useSessionStore } from "@/stores/session-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { router, type Href } from "expo-router";
import * as Clipboard from "expo-clipboard";
import Share2 from "lucide-react-native/icons/share-2";
import Clock from "lucide-react-native/icons/clock";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { HEADER_CONTROL_HEIGHT, CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuSubTrigger,
  useDropdownMenuClose,
} from "@/components/ui/dropdown-menu";
import { SharePanel } from "@/features/conversations/workspace-share";
import { useHostFeature } from "@/runtime/host-features";
import { StatusBadge } from "@/components/ui/status-badge";
import { FormTextInput } from "@/components/ui/form-field";
import { getDesktopHost } from "@/desktop/host";
import {
  clientPreviewInvitationLink,
  getClientPreviewBridge,
  createRemotePreviewSharing,
} from "@/features/mobile-viewer/client-preview";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { classifyShareFailure } from "./share-failure";
import { PairingLinkQr } from "./invitation-qr";
import {
  hasShareableService,
  resolveWorkspaceShareTarget,
  type ShareAppTarget,
} from "./share-target";
import { ViewerAppMenu } from "./viewer-app-menu";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { useAgentWorkflowTarget } from "@/features/agent-session/agent-workflow-navigation";
import { shareAppPreparation } from "@/features/agent-session/agent-app-actions";
import { confirmDialog } from "@/utils/confirm-dialog";
import { SharedContentSheet } from "./shared-content-sheet";
import {
  shareInventoryRows,
  withoutRevokedDevice,
  type SharedContentRow,
  type SharedDevice,
  type SharedTarget,
} from "./shared-content-model";
import type { TFunction } from "i18next";
import type { Theme } from "@/styles/theme";

const ThemedShare2 = withUnistyles(Share2);
const ThemedChevronDown = withUnistyles(ChevronDown);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const shareDropdownIcon = <ThemedShare2 size={16} uniProps={mutedIconMapping} />;

interface ShareAppProps {
  serverId: string;
  workspaceId: string;
  label: string;
  scriptName?: string;
  /** Only the active workspace's composition registers an agent review target. */
  agentWorkflowActive?: boolean;
  /** A quiet trailing row action: the share glyph and label with no border, for list rows. */
  compact?: boolean;
  /** Overrides the visible label as the control's accessible name, such as "Share Preview". */
  accessibilityLabel?: string;
  hostName?: string;
  /** Workspace sharing includes all the workspace's content. A target-specific entry keeps its form. */
  sharedContent?: boolean;
  /** The chat in view. When set, the Share popover leads with sharing that chat. */
  chatAgentId?: string;
}

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      target: SharedTarget | null;
      targets?: SharedTarget[];
      rows?: SharedContentRow[];
      remotePreview?: boolean;
      itemsFailed?: boolean;
    };

/** App-only recipients are users; the invitation is a single-use link. */
function resolveSavedShareTarget(
  targets: ShareAppTarget[],
  workspaceId: string,
  scriptName: string | undefined,
  selections: { workspaceId: string; scriptName: string }[] | undefined,
) {
  const selected = selections?.find((target) => target.workspaceId === workspaceId)?.scriptName;
  return resolveWorkspaceShareTarget(targets, { workspaceId, scriptName: selected ?? scriptName });
}

interface ShareInvitation {
  mode: "viewer";
  title: string;
  shareLink: string;
  expiresAt?: number;
  recipient?: string;
}

interface ScopedValue<T> {
  scopeKey: string;
  value: T;
}

const IDLE_LOAD: LoadState = { status: "idle" };
/** The longest the sheet shows "Loading" before it offers to try again. */
const LOAD_DEADLINE_MS = 30_000;
/** Add-on items are optional, so they give up first and leave the apps listed. */
const ITEMS_DEADLINE_MS = 20_000;

function withDeadline<T>(request: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SHARE_LOAD_TIMEOUT")), ms);
    void request.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
const noop = () => {};

interface StreamSourceOption {
  id: string;
  displayLabel?: string;
}

const NO_STREAM_SOURCES: readonly StreamSourceOption[] = [];

/** A bridge can throw synchronously; a request must always settle so the in-flight lock clears. */
function callSafely<T>(invoke: () => Promise<T>): Promise<T> {
  try {
    return invoke();
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error("PAIR_DEVICE_FAILED"));
  }
}

/** A value written for another host or workspace is not this scope's to read. */
function scopedValue<T>(value: ScopedValue<T>, scopeKey: string, fallback: T): T {
  return value.scopeKey === scopeKey ? value.value : fallback;
}

function shareCreateLabel(hasInvitation: boolean, t: TFunction): string {
  return hasInvitation ? t("phoneAudit.share.createAnother") : t("phoneAudit.share.createFirst");
}

type PreviewInvitation = Parameters<typeof clientPreviewInvitationLink>[0];

/**
 * Resolve the authority that mints this share, or `null` when it is unavailable, which
 * dispatches nothing. An app-only share never carries scope beyond this app.
 */
function buildShareRequest(input: {
  name: string;
  target: SharedTarget | null;
  /** An explicit owner choice of live stream source for an app-only share; empty means none. */
  streamSourceId?: string;
  approveApp?: (input: {
    workspaceId: string;
    scriptName: string;
    label: string;
    streamScope?: { sourceId: string; grant: "control" };
  }) => Promise<PreviewInvitation>;
}): Promise<ShareInvitation> | null {
  const { name, target, streamSourceId } = input;
  const approveApp = input.approveApp;
  if (!approveApp || !target || target.missing) return null;
  const app = target;
  const expiresAt = Date.now() + 5 * 60_000;
  return callSafely(() =>
    approveApp({
      workspaceId: app.workspaceId,
      scriptName: app.scriptName,
      label: name,
      // An explicit owner choice, never inferred. Without it the share stays
      // web-service only, which the viewer can open solely on this computer.
      ...(streamSourceId && !app.item && !app.publishedBuild
        ? { streamScope: { sourceId: streamSourceId, grant: "control" } }
        : {}),
    }),
  ).then(
    (preview): ShareInvitation => ({
      mode: "viewer",
      title: app.title,
      shareLink: shareableInvitationLink(clientPreviewInvitationLink(preview)),
      expiresAt,
      recipient: name,
    }),
  );
}

/**
 * One place decides whether a create press may reach a host. Every condition is a reason the
 * request would be stale, unauthorized or incomplete, so denying any of them dispatches nothing.
 */
function createBlocked(guard: {
  mounted: boolean;
  sameGeneration: boolean;
  shareable: boolean;
  open: boolean;
  sameScope: boolean;
  inFlight: boolean;
  named: boolean;
  uncertain: boolean;
  hasTarget: boolean;
}): boolean {
  return (
    !guard.hasTarget ||
    !guard.mounted ||
    !guard.sameGeneration ||
    !guard.shareable ||
    !guard.open ||
    !guard.sameScope ||
    guard.inFlight ||
    !guard.named ||
    guard.uncertain
  );
}

function scopeKeyFor(serverId: string, workspaceId: string, scriptName?: string): string {
  return `${serverId.trim()}\u0000${workspaceId.trim()}${
    scriptName === undefined ? "" : `\u0000${scriptName}`
  }`;
}

function shareStreams(target: SharedTarget | null, streams: readonly StreamSourceOption[]) {
  return target?.publishedBuild || target?.item ? NO_STREAM_SOURCES : streams;
}
function shareFormReady(input: boolean, target: ShareAppTarget | null) {
  return input && target !== null && target.available !== false;
}

/** The invitation reports the artifact it actually produced, not a generic "done". */
function readyMessage(name: string): string {
  return `Invitation ready for ${name}. Share the link; it is single-use and expires in five minutes.`;
}

/** An uncertain write is never retried here; the grant must be reviewed where it is listed. */
function unknownMessage(code: string): string {
  // The generic host code does not prove Web Access is off, so this is guidance, not a diagnosis.
  const hint =
    code === "PREVIEW_ACCESS_UNAVAILABLE"
      ? " If Web Access is off, turn it on in Settings > Permissions first."
      : "";
  return `The invitation result is unknown. Review invitations in Manage devices and apps before creating another.${hint} (${code})`;
}

/**
 * The share flow for one workspace's app, bound to the trusted local owner host.
 *
 * The selected host must be the local daemon owner (the same rule Pair Device uses); a remote or
 * unresolved host may not read or share a coincidentally matching local app. Opening the sheet
 * only reads the host's prepared apps. An invitation is minted solely by the explicit Create
 * press, through the app-only `clientPreview.approve`; the Owner bridge is never called.
 *
 * All state is keyed by host + workspace, and every callback carries an epoch plus the sheet
 * generation it was created in. Scope alone is not enough: closing and reopening the same
 * workspace keeps host, workspace and `open` the same, so a callback captured before the close
 * must also be denied its old generation. Closing, reopening, switching host/workspace, losing
 * local-owner availability or unmounting retires the callbacks, so a late result, invite, error,
 * busy flag or synchronous mutation can never land in a later sheet or workspace. The create
 * request locks synchronously before the host call, so two presses in one tick issue one approval.
 */
function supportsRemoteOwnerSharing(
  info:
    | {
        permissions?: readonly string[];
        features?: { previewAccessManagement?: boolean; shareAppAllowed?: boolean };
      }
    | null
    | undefined,
): boolean {
  return (
    info?.features?.previewAccessManagement === true &&
    info.features.shareAppAllowed !== false &&
    (info.permissions?.includes("access.manage") === true ||
      info.permissions?.includes("app.share") === true)
  );
}

function hasLocalOwnerBinding(serverId: string, localServerId: string | null): boolean {
  return localServerId !== null && serverId.length > 0 && serverId === localServerId;
}

function canCreateAppInvitation(
  localOwner: boolean,
  localReady: boolean,
  remoteReady: boolean,
  allowed: boolean,
): boolean {
  return allowed && (localOwner ? localReady : remoteReady);
}

function useShareWorkflowTarget(input: {
  serverId: string;
  workspaceId: string;
  active: boolean;
  appSharingAllowed: boolean;
  connected: boolean;
  busy: boolean;
  sharedContent: boolean;
  openReview(): boolean;
}) {
  const { t } = useTranslation();
  useAgentWorkflowTarget({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    kind: "share-app",
    title: t(input.sharedContent ? "sharedContent.title" : "phoneAudit.share.titleApp"),
    active: input.active,
    status: input.appSharingAllowed && input.connected && !input.busy ? "available" : "unavailable",
    open: input.openReview,
  });
}

function useShareAccess(serverId: string, workspaceId: string, useInventory: boolean) {
  const localServerId = useLocalDaemonServerId();
  const desktopHost = getDesktopHost();
  const localBridge = getClientPreviewBridge();
  const client = useHostRuntimeClient(serverId);
  const remoteSharing = useMemo(
    () => (client ? createRemotePreviewSharing(client) : null),
    [client],
  );
  const boundServerId = serverId.trim();
  const hostConnected = useHostRuntimeIsConnected(boundServerId);
  // Local IPC and authenticated remote access retain separate transport owners.
  const localOwnerBound = hasLocalOwnerBinding(boundServerId, localServerId);
  const remoteOwnerAllowed = useSessionStore((state) =>
    supportsRemoteOwnerSharing(state.sessions[boundServerId]?.serverInfo),
  );
  const shareAllowed = useSessionStore(
    (state) => state.sessions[boundServerId]?.serverInfo?.features?.shareAppAllowed !== false,
  );
  const bridge = localOwnerBound ? localBridge : remoteSharing;
  const hostInfo = useSessionStore((state) => state.sessions[boundServerId]?.serverInfo);
  const canManageAccess = hostInfo?.permissions?.includes("access.manage") === true;
  const canManage = localOwnerBound || canManageAccess;
  const supportsItems =
    useInventory && canManageAccess && hostInfo?.features?.sharedContent === true;
  const workspaceName = useSessionStore((state) => {
    const entry = state.sessions[boundServerId]?.workspaces?.get(workspaceId);
    return entry?.projectCustomName || entry?.projectDisplayName || entry?.name;
  });
  const canShareApp = canCreateAppInvitation(
    localOwnerBound,
    Boolean(desktopHost?.clientPreview && bridge),
    remoteOwnerAllowed && Boolean(bridge),
    shareAllowed,
  );
  const canSelect = useSessionStore(
    (state) =>
      state.sessions[boundServerId]?.serverInfo?.features?.viewerAppSelection === true &&
      state.sessions[boundServerId]?.serverInfo?.permissions?.includes("workspace.write") === true,
  );
  // Gates only the offer to start sharing, never `canShare`: a dropped connection or a stopped
  // script must not close a sheet that holds a freshly created invitation.
  const hasServiceScript = useSessionStore((state) =>
    hasShareableService(state.sessions[boundServerId]?.workspaces?.get(workspaceId)?.scripts),
  );
  const localBuilds = useSessionStore(
    (state) => state.sessions[boundServerId]?.serverInfo?.features?.localPublish === true,
  );
  const hasApp =
    hostConnected && (hasServiceScript || supportsItems || (useInventory && localBuilds));
  return {
    bridge,
    boundServerId,
    canManage,
    canSelect,
    canShareApp,
    client,
    hasApp,
    hostConnected,
    localBridge,
    localBuilds,
    localOwnerBound,
    supportsItems,
    workspaceName,
  };
}

export function useShareAppSheet({
  serverId,
  workspaceId,
  scriptName,
  agentWorkflowActive = false,
  hostName,
  sharedContent = false,
}: Omit<ShareAppProps, "label">) {
  const { t } = useTranslation();
  const useInventory = sharedContent && scriptName === undefined;
  const {
    bridge,
    boundServerId,
    canManage,
    canSelect,
    canShareApp,
    client,
    hasApp,
    hostConnected,
    localBridge,
    localBuilds,
    localOwnerBound,
    supportsItems,
    workspaceName,
  } = useShareAccess(serverId, workspaceId, useInventory);
  const canShare = canShareApp;
  // Uncertain grants stay blocked across presentations; only the open form gets a new identity.
  const scopeKey = scopeKeyFor(boundServerId, workspaceId, scriptName);

  const [openScope, setOpenScope] = useState<string | null>(null);
  const [load, setLoad] = useState<ScopedValue<LoadState>>({ scopeKey, value: IDLE_LOAD });
  const [invite, setInvite] = useState<ScopedValue<ShareInvitation | null>>({
    scopeKey,
    value: null,
  });
  const [statusMessage, setStatusMessage] = useState<ScopedValue<string>>({
    scopeKey,
    value: "",
  });
  const [label, setLabel] = useState<ScopedValue<string>>({ scopeKey, value: "" });
  const [streamChoice, setStreamChoice] = useState<ScopedValue<string>>({ scopeKey, value: "" });
  // The app the owner picked in this form when the workspace has several prepared apps.
  const [pickedScript, setPickedScript] = useState<ScopedValue<string>>({ scopeKey, value: "" });
  const [streamSources, setStreamSources] = useState<ScopedValue<StreamSourceOption[]>>({
    scopeKey,
    value: [],
  });
  const [busyToken, setBusyToken] = useState<{ scopeKey: string; id: number } | null>(null);
  const [unknownResult, setUnknownResult] = useState<ScopedValue<boolean>>({
    scopeKey,
    value: false,
  });
  const [revokeBusy, setRevokeBusy] = useState(false);
  const revokeGeneration = useRef<number | null>(null);
  const unknownCodesRef = useRef(new Map<string, string>());

  const [loadAttempt, setLoadAttempt] = useState(0);
  const retryLoad = useCallback(() => setLoadAttempt((attempt) => attempt + 1), []);

  const epochRef = useRef(0);
  const requestIdRef = useRef(0);
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;

  // A sheet generation identifies one open/close cycle of one host+workspace scope. Scope alone
  // cannot: closing and reopening the same workspace leaves host, workspace and `open` unchanged,
  // so a callback captured before the close would otherwise act in the new sheet with its old
  // target or invitation. `generation` is state so the callbacks re-bind on every cycle; the ref
  // is the truthful value the synchronous guard reads.
  const [generation, setGeneration] = useState(0);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  // The generation whose create request is currently in flight. Set before calling the host, so two
  // presses in the same tick cannot both reach it; cleared only by that same generation.
  const inFlightGenerationRef = useRef<number | null>(null);

  const bumpEpoch = useCallback(() => {
    epochRef.current += 1;
    return epochRef.current;
  }, []);

  const bumpGeneration = useCallback(() => {
    generationRef.current += 1;
    setGeneration(generationRef.current);
    return generationRef.current;
  }, []);

  const clearInFlight = useCallback(() => {
    inFlightGenerationRef.current = null;
  }, []);

  // Retire every in-flight callback on unmount, including the synchronous ones: the refs stay at
  // their last render values, so the mounted flag is what denies a callback invoked after unmount.
  // The setup sets it true again so React StrictMode's setup/cleanup/setup cycle cannot leave the
  // hook permanently "unmounted".
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      epochRef.current += 1;
      generationRef.current += 1;
    };
  }, []);

  // Host/workspace/availability changes close and clear the form. `open` is
  // derived from `openScope === scopeKey`, so it is closed on the same render, not one
  // effect later.
  useEffect(() => {
    bumpEpoch();
    bumpGeneration();
    clearInFlight();
    setOpenScope(null);
    setLoad({ scopeKey, value: IDLE_LOAD });
    setInvite({ scopeKey, value: null });
    setStatusMessage({ scopeKey, value: "" });
    setLabel({ scopeKey, value: "" });
    setBusyToken(null);
    setUnknownResult({ scopeKey, value: unknownCodesRef.current.has(scopeKey) });
  }, [bumpEpoch, bumpGeneration, canShare, clearInFlight, scopeKey]);

  const open = canShare && openScope === scopeKey;
  // State written for a previous host or workspace reads as its idle value, never as this scope's.
  const rawLoadValue = scopedValue(load, scopeKey, IDLE_LOAD);
  const pickedScriptValue = scopedValue(pickedScript, scopeKey, "");
  // Several prepared apps resolve to none; an explicit pick in this form chooses one of them.
  const loadValue = useMemo<LoadState>(() => {
    if (rawLoadValue.status !== "ready" || !pickedScriptValue) {
      return rawLoadValue;
    }
    const picked = (rawLoadValue.rows?.map(({ target }) => target) ?? rawLoadValue.targets)?.find(
      (entry) => entry.scriptName === pickedScriptValue,
    );
    return picked ? { ...rawLoadValue, target: picked } : rawLoadValue;
  }, [rawLoadValue, pickedScriptValue]);
  const invitation = scopedValue(invite, scopeKey, null);
  const status = scopedValue(statusMessage, scopeKey, "");
  const labelValue = scopedValue(label, scopeKey, "");
  const streamChoiceValue = scopedValue(streamChoice, scopeKey, "");
  const streamOptions: readonly StreamSourceOption[] = scopedValue(
    streamSources,
    scopeKey,
    NO_STREAM_SOURCES as StreamSourceOption[],
  );
  const busy =
    busyToken?.scopeKey === scopeKey || (revokeBusy && revokeGeneration.current === generation);
  const unknown = scopedValue(unknownResult, scopeKey, false);

  // Synchronous actions can be invoked from a callback captured in an earlier render (a stale DOM
  // handler, an imperative call, or a queued press). Read the latest scope, sheet state and
  // availability from refs so the guard is honest regardless of render timing, not just the values
  // captured when the callback was created.
  const canShareRef = useRef(canShare);
  canShareRef.current = canShare;
  const openRef = useRef(open);
  openRef.current = open;
  // A late result is only publishable while its own epoch, scope and sheet generation are still
  // the current ones. Reading the refs at call time keeps this honest for a stale DOM handler, an
  // imperative call or a queued press, not just the values captured when the callback was created.
  const isCurrent = useCallback(
    (epoch: number, requestScope: string, requestGeneration: number) =>
      epochRef.current === epoch &&
      scopeKeyRef.current === requestScope &&
      generationRef.current === requestGeneration,
    [],
  );

  const openSheet = useCallback(() => {
    if (!canShare) {
      return;
    }
    bumpEpoch();
    bumpGeneration();
    clearInFlight();
    setOpenScope(scopeKey);
    const unknownCode = unknownCodesRef.current.get(scopeKey);
    if (unknownCode) {
      setUnknownResult({ scopeKey, value: true });
      setStatusMessage({
        scopeKey,
        value: useInventory ? t("sharedContent.unknown") : unknownMessage(unknownCode),
      });
    }
  }, [bumpEpoch, bumpGeneration, canShare, clearInFlight, scopeKey, t, useInventory]);

  const closeSheet = useCallback(() => {
    bumpEpoch();
    bumpGeneration();
    clearInFlight();
    setOpenScope(null);
    setLoad({ scopeKey, value: IDLE_LOAD });
    setInvite({ scopeKey, value: null });
    setStatusMessage({ scopeKey, value: "" });
    setBusyToken(null);
  }, [bumpEpoch, bumpGeneration, clearInFlight, scopeKey]);

  const handlePickApp = useCallback(
    (pickedName: string) => {
      if (
        !mountedRef.current ||
        generationRef.current !== generation ||
        busy ||
        inFlightGenerationRef.current !== null ||
        revokeGeneration.current === generation
      )
        return;
      setPickedScript({ scopeKey, value: pickedName });
      // A stream choice and invitation belong to the app they were made for.
      setStreamChoice({ scopeKey, value: "" });
      setInvite({ scopeKey, value: null });
      if (!unknownCodesRef.current.has(scopeKey)) setStatusMessage({ scopeKey, value: "" });
      bumpGeneration();
    },
    [bumpGeneration, busy, generation, scopeKey],
  );

  const prepareAppReview = useCallback(() => {
    const preparation = shareAppPreparation({
      active: agentWorkflowActive && mountedRef.current && scopeKeyRef.current === scopeKey,
      connected: hostConnected,
      appSharingAllowed: canShareApp && hasApp,
      projectOnly: false,
      inFlight: inFlightGenerationRef.current !== null || busy,
      open,
      mode: "viewer",
    });
    if (preparation === "unavailable") return false;
    if (preparation === "already-open") return true;
    openSheet();
    return true;
  }, [agentWorkflowActive, hostConnected, canShareApp, hasApp, busy, open, scopeKey, openSheet]);
  useShareWorkflowTarget({
    serverId: boundServerId,
    workspaceId,
    active: agentWorkflowActive,
    appSharingAllowed: canShareApp && hasApp,
    connected: hostConnected,
    busy,
    sharedContent: useInventory,
    openReview: prepareAppReview,
  });

  const handleLabelChange = useCallback(
    (value: string) => setLabel({ scopeKey, value }),
    [scopeKey],
  );

  const handleStreamChoice = useCallback(
    (sourceId: string) => {
      // Tapping the active source clears it, so "view only in Amble" is reachable
      // without a separate control. State is keyed by scope like every other
      // value here, so a late tap cannot write into a reopened sheet.
      setStreamChoice((current) => ({
        scopeKey,
        value: current.scopeKey === scopeKey && current.value === sourceId ? "" : sourceId,
      }));
    },
    [scopeKey],
  );

  useEffect(() => {
    if (!open || !canShare || !bridge) {
      return;
    }
    const epoch = bumpEpoch();
    const requestScope = scopeKey;
    setLoad({ scopeKey: requestScope, value: { status: "loading" } });
    setInvite({ scopeKey: requestScope, value: null });
    if (!unknownCodesRef.current.has(requestScope))
      setStatusMessage({ scopeKey: requestScope, value: "" });
    const getItems =
      supportsItems && client
        ? withDeadline(client.getPreviewSharedContent(workspaceId), ITEMS_DEADLINE_MS).then(
            (items) => ({ items, failed: false }),
            () => ({ items: [], failed: true }),
          )
        : Promise.resolve({ items: [], failed: false });
    Promise.all([
      bridge
        .hostState(
          localBuilds
            ? {
                includeBuildDownloads: true,
                ...(useInventory && { includeBuildVersions: true as const }),
              }
            : undefined,
        )
        .then(async (hostState) => ({
          hostState,
          viewerApps: await bridge.viewerApps?.().catch(() => null),
        })),
      getItems,
    ])
      .then(([{ hostState, viewerApps }, { items, failed }]) => {
        if (epochRef.current !== epoch || scopeKeyRef.current !== requestScope) return;
        setLoad({
          scopeKey: requestScope,
          value: {
            status: "ready",
            target: resolveSavedShareTarget(
              hostState.targets,
              workspaceId,
              scriptName,
              viewerApps?.selections,
            ),
            targets: hostState.targets.filter(
              (target) =>
                target.workspaceId === workspaceId &&
                (scriptName === undefined || target.scriptName === scriptName),
            ),
            ...(useInventory && {
              rows: shareInventoryRows(
                workspaceId,
                hostState,
                items,
                canManage,
                viewerApps?.selections.find((selection) => selection.workspaceId === workspaceId)
                  ?.scriptName,
              ),
              remotePreview:
                "remotePreview" in hostState && typeof hostState.remotePreview === "boolean"
                  ? hostState.remotePreview
                  : undefined,
              itemsFailed: failed,
            }),
          },
        });
        // Stream sources are read after the target resolves; a failure here fails the load
        // the same way a host-state failure does.
        return Promise.resolve(bridge.streamSources?.() ?? []).then((sources) => {
          if (epochRef.current !== epoch || scopeKeyRef.current !== requestScope) return undefined;
          setStreamSources({ scopeKey: requestScope, value: [...sources] });
          return undefined;
        });
      })
      .catch(() => {
        if (epochRef.current !== epoch || scopeKeyRef.current !== requestScope) return;
        setLoad({ scopeKey: requestScope, value: { status: "error" } });
      });
  }, [
    bumpEpoch,
    bridge,
    canShare,
    canSelect,
    open,
    scopeKey,
    workspaceId,
    scriptName,
    localBuilds,
    client,
    supportsItems,
    useInventory,
    canManage,
    loadAttempt,
  ]);

  // A host that is slow or never answers must not leave the sheet loading. The timer outlives a
  // restarted load, and a late answer still replaces the error.
  const loading = open && (rawLoadValue.status === "idle" || rawLoadValue.status === "loading");
  useEffect(() => {
    if (!loading) return undefined;
    const timer = setTimeout(
      () => setLoad({ scopeKey, value: { status: "error" } }),
      LOAD_DEADLINE_MS,
    );
    return () => clearTimeout(timer);
  }, [loading, loadAttempt, scopeKey]);

  /**
   * Take ownership of a dispatched request: lock the generation, mark the result unknown, and
   * publish the outcome only while this epoch, scope and generation are still current. A create
   * that loses its response leaves the sheet blocked rather than offering to try again.
   */
  const runShareRequest = useCallback(
    (
      requestScope: string,
      requestGeneration: number,
      request: Promise<ShareInvitation>,
      appOnly: boolean,
    ) => {
      const epoch = bumpEpoch();
      const requestId = ++requestIdRef.current;
      // Lock synchronously, before the host call, so a second press in the same tick is denied even
      // though no re-render has flipped the rendered busy flag yet.
      inFlightGenerationRef.current = requestGeneration;
      // Once dispatched, closing the sheet cannot prove the invitation was not created.
      unknownCodesRef.current.set(requestScope, "PAIR_DEVICE_FAILED");
      setBusyToken({ scopeKey: requestScope, id: requestId });
      setInvite({ scopeKey: requestScope, value: null });
      setStatusMessage({ scopeKey: requestScope, value: "" });
      request
        .then((result) => {
          if (!isCurrent(epoch, requestScope, requestGeneration)) {
            return;
          }
          unknownCodesRef.current.delete(requestScope);
          setUnknownResult({ scopeKey: requestScope, value: false });
          setInvite({ scopeKey: requestScope, value: result });
          if (!useInventory)
            setStatusMessage({ scopeKey: requestScope, value: readyMessage(result.title) });
          return undefined;
        })
        .catch((error: unknown) => {
          if (!isCurrent(epoch, requestScope, requestGeneration)) {
            return;
          }
          const failure = classifyShareFailure(error, appOnly);
          if (failure.kind === "refused") {
            // The host answered and declined: nothing was created, so the form stays usable.
            unknownCodesRef.current.delete(requestScope);
            setUnknownResult({ scopeKey: requestScope, value: false });
            setStatusMessage({
              scopeKey: requestScope,
              value: useInventory ? t("sharedContent.webAccess") : failure.message,
            });
            return;
          }
          unknownCodesRef.current.set(requestScope, failure.code);
          setUnknownResult({ scopeKey: requestScope, value: true });
          setStatusMessage({
            scopeKey: requestScope,
            value: useInventory ? t("sharedContent.unknown") : unknownMessage(failure.code),
          });
        })
        .finally(() => {
          // Clear only this generation's lock; a replacement request owns its own.
          if (inFlightGenerationRef.current === requestGeneration) {
            inFlightGenerationRef.current = null;
          }
          if (!isCurrent(epoch, requestScope, requestGeneration)) {
            return;
          }
          setBusyToken((current) => (current?.id === requestId ? null : current));
        });
    },
    [bumpEpoch, isCurrent, t, useInventory],
  );

  const createInvitation = useCallback(() => {
    const requestScope = scopeKey;
    const requestGeneration = generation;
    const target = loadValue.status === "ready" ? loadValue.target : null;
    const name = labelValue.trim();
    if (
      createBlocked({
        mounted: mountedRef.current,
        sameGeneration: generationRef.current === requestGeneration,
        shareable: canShareRef.current,
        open: openRef.current,
        sameScope: scopeKeyRef.current === requestScope,
        inFlight:
          inFlightGenerationRef.current === requestGeneration ||
          revokeGeneration.current === requestGeneration,
        named: name.length > 0,
        uncertain: unknownCodesRef.current.has(requestScope),
        hasTarget:
          target !== null &&
          target.available !== false &&
          !target.needsViewerSelection &&
          (!target.item || supportsItems),
      })
    ) {
      return;
    }
    if (!hostConnected) {
      setStatusMessage({
        scopeKey: requestScope,
        value: useInventory
          ? t("sharedContent.offline")
          : "The selected computer is unavailable. Reconnect it before creating an invitation.",
      });
      return;
    }
    // Resolve the authority before anything is dispatched; `null` means it is unavailable and
    // nothing was sent.
    const request = buildShareRequest({
      name,
      target,
      streamSourceId: streamChoiceValue,
      // Add-on items use the negotiated owner session. Older desktop IPC only approves apps.
      approveApp: target?.item
        ? client?.approvePreviewAccess.bind(client)
        : bridge?.approve.bind(bridge),
    });
    if (!request) {
      return;
    }
    runShareRequest(requestScope, requestGeneration, request, true);
  }, [
    bridge,
    client,
    hostConnected,
    labelValue,
    loadValue,
    scopeKey,
    streamChoiceValue,
    generation,
    runShareRequest,
    supportsItems,
    t,
    useInventory,
  ]);

  const copyInvitation = useCallback(() => {
    const requestScope = scopeKey;
    const requestGeneration = generation;
    if (
      !mountedRef.current ||
      generationRef.current !== requestGeneration ||
      !canShareRef.current ||
      !openRef.current ||
      scopeKeyRef.current !== requestScope ||
      !invitation ||
      (useInventory && invitation.expiresAt !== undefined && Date.now() >= invitation.expiresAt)
    ) {
      return;
    }
    const epoch = epochRef.current;
    const copyValue = invitation.shareLink;
    void Clipboard.setStringAsync(copyValue)
      .then(() => {
        if (!isCurrent(epoch, requestScope, requestGeneration)) {
          return;
        }
        setStatusMessage({
          scopeKey: requestScope,
          value: useInventory ? t("sharedContent.copied") : "Invitation link copied.",
        });
        return undefined;
      })
      .catch(() => {
        if (!isCurrent(epoch, requestScope, requestGeneration)) {
          return;
        }
        setStatusMessage({
          scopeKey: requestScope,
          value: useInventory ? t("sharedContent.copyError") : "Couldn't copy the invitation link.",
        });
      });
  }, [invitation, scopeKey, generation, isCurrent, t, useInventory]);

  const resetInvitation = useCallback(() => {
    if (generationRef.current !== generation || busy || !openRef.current) return;
    setInvite({ scopeKey, value: null });
    setLabel({ scopeKey, value: "" });
    setStatusMessage({ scopeKey, value: "" });
  }, [busy, generation, scopeKey]);

  const revoke = useCallback(
    async (device: SharedDevice) => {
      const remove = localOwnerBound
        ? localBridge?.revoke.bind(localBridge)
        : client?.revokePreviewAccess.bind(client);
      const epoch = epochRef.current;
      const stillCurrent = () =>
        mountedRef.current &&
        isCurrent(epoch, scopeKey, generation) &&
        canShareRef.current &&
        openRef.current;
      if (
        !remove ||
        !canManage ||
        !hostConnected ||
        !stillCurrent() ||
        revokeGeneration.current !== null ||
        inFlightGenerationRef.current !== null
      )
        return;
      revokeGeneration.current = generation;
      setRevokeBusy(true);
      try {
        const confirmed = await confirmDialog({
          title: t("sharedContent.revokeTitle"),
          message: t("sharedContent.revokeMessage", { device: device.label }),
          confirmLabel: t("sharedContent.revoke"),
          cancelLabel: t("common.actions.cancel"),
          destructive: true,
        });
        if (!confirmed || !stillCurrent()) return;
        await remove({ deviceId: device.id });
        if (!isCurrent(epoch, scopeKey, generation)) return;
        setLoad((current) =>
          current.scopeKey === scopeKey && current.value.status === "ready"
            ? {
                ...current,
                value: {
                  ...current.value,
                  rows: withoutRevokedDevice(current.value.rows ?? [], device.id),
                },
              }
            : current,
        );
      } catch {
        if (isCurrent(epoch, scopeKey, generation))
          setStatusMessage({ scopeKey, value: t("sharedContent.revokeError") });
      } finally {
        if (revokeGeneration.current === generation) {
          revokeGeneration.current = null;
          if (mountedRef.current) setRevokeBusy(false);
        }
      }
    },
    [
      canManage,
      client,
      generation,
      hostConnected,
      isCurrent,
      localBridge,
      localOwnerBound,
      scopeKey,
      t,
    ],
  );

  const openSharingSettings = useCallback(() => {
    bumpEpoch();
    bumpGeneration();
    clearInFlight();
    setOpenScope(null);
    router.push(buildSettingsHostSectionRoute(boundServerId, "daemon") as Href);
  }, [boundServerId, bumpEpoch, bumpGeneration, clearInFlight]);

  return {
    canShare,
    hasApp,
    canSelect,
    openSheet,
    menu: (
      <ViewerAppMenu
        serverId={boundServerId}
        workspaceId={workspaceId}
        onInvite={canShare ? openSheet : undefined}
        sharedContent={useInventory}
      />
    ),
    sheet: useInventory ? (
      <SharedContentSheet
        key={scopeKey}
        visible={open}
        onClose={closeSheet}
        onRetry={retryLoad}
        context={[hostName, workspaceName].filter(Boolean).join(" · ")}
        state={loadValue}
        label={labelValue}
        onLabel={handleLabelChange}
        busy={busy}
        unknown={unknown}
        status={status}
        invitation={invitation}
        onCreate={createInvitation}
        onCopy={copyInvitation}
        onResetInvitation={resetInvitation}
        onOpenSettings={openSharingSettings}
        streamChoice={streamChoiceValue}
        streamSources={
          canManage
            ? shareStreams(loadValue.status === "ready" ? loadValue.target : null, streamOptions)
            : NO_STREAM_SOURCES
        }
        onStreamChoice={handleStreamChoice}
        onSelect={handlePickApp}
        onRevoke={canManage ? revoke : undefined}
      />
    ) : (
      <ShareAppSheet
        visible={open}
        onClose={closeSheet}
        onRetry={retryLoad}
        state={loadValue}
        label={labelValue}
        onLabel={handleLabelChange}
        busy={busy}
        unknown={unknown}
        status={status}
        invitation={invitation}
        onCreate={createInvitation}
        onCopy={copyInvitation}
        onOpenSettings={openSharingSettings}
        streamChoice={streamChoiceValue}
        streamSources={streamOptions}
        onStreamChoice={handleStreamChoice}
        onPickApp={handlePickApp}
      />
    ),
  };
}

function AppChoiceRow({
  entry,
  onPick,
}: {
  entry: ShareAppTarget;
  onPick: (scriptName: string) => void;
}) {
  const pick = useCallback(() => onPick(entry.scriptName), [onPick, entry.scriptName]);
  return (
    <Button
      variant="outline"
      testID={`workspace-share-app-choice-${entry.scriptName}`}
      accessibilityLabel={entry.title}
      onPress={pick}
    >
      {entry.title}
    </Button>
  );
}

function ShareResolution({
  state,
  target,
  onOpenSettings,
  onRetry,
  onPickApp,
}: {
  state: LoadState;
  target: ShareAppTarget | null;
  onOpenSettings(): void;
  onRetry(): void;
  onPickApp?: (scriptName: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {state.status === "loading" ? (
        <Text style={styles.hint}>{t("phoneAudit.share.loadingApps")}</Text>
      ) : null}
      {state.status === "error" ? (
        <>
          <Text style={styles.hint}>{t("phoneAudit.share.appsUnreachable")}</Text>
          <Button variant="outline" size="sm" onPress={onRetry} testID="workspace-share-app-retry">
            {t("common.actions.retry")}
          </Button>
        </>
      ) : null}
      {state.status === "ready" && !target ? (
        <>
          <Text style={styles.hint}>
            {(state.targets?.length ?? 0) > 1
              ? t(onPickApp ? "phoneAudit.share.chooseAppHere" : "phoneAudit.share.chooseApp")
              : t("phoneAudit.share.noApp")}
          </Text>
          {onPickApp && (state.targets?.length ?? 0) > 1 ? (
            <View style={styles.targetChoices} testID="workspace-share-app-choices">
              {state.targets?.map((entry) => (
                <AppChoiceRow key={entry.scriptName} entry={entry} onPick={onPickApp} />
              ))}
            </View>
          ) : null}
          <Button
            variant="ghost"
            leftIcon={ArrowUpRight}
            style={styles.manageButton}
            testID="workspace-share-app-manage"
            onPress={onOpenSettings}
          >
            {t("phoneAudit.share.manage")}
          </Button>
        </>
      ) : null}
    </>
  );
}

export function ShareAppSheet({
  visible,
  onClose,
  onRetry,
  state,
  label,
  onLabel,
  busy,
  unknown,
  status,
  invitation,
  onCreate,
  onCopy,
  onOpenSettings,
  streamChoice = "",
  streamSources = NO_STREAM_SOURCES,
  onStreamChoice = noop,
  onPickApp,
}: {
  visible: boolean;
  onClose: () => void;
  onRetry: () => void;
  state: LoadState;
  label: string;
  onLabel: (value: string) => void;
  busy: boolean;
  unknown: boolean;
  status: string;
  invitation: ShareInvitation | null;
  onCreate: () => void;
  onCopy: () => void;
  onOpenSettings: () => void;
  streamChoice?: string;
  streamSources?: readonly StreamSourceOption[];
  onStreamChoice?: (sourceId: string) => void;
  onPickApp?: (scriptName: string) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const target = state.status === "ready" ? state.target : null;
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("phoneAudit.share.titleApp"),
      subtitle: <Text style={styles.hint}>{t("phoneAudit.share.subtitleApp")}</Text>,
    }),
    [t],
  );
  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={onClose}
      webOverlay
      testID="workspace-share-app-sheet"
    >
      <View style={[styles.body, compact && styles.bodyCompact]}>
        <ShareResolution
          onRetry={onRetry}
          state={state}
          target={target}
          onOpenSettings={onOpenSettings}
          onPickApp={onPickApp}
        />
        {target ? (
          <ShareAppBody
            target={target}
            compact={compact}
            label={label}
            onLabel={onLabel}
            busy={busy}
            unknown={unknown}
            invitation={invitation}
            createLabel={shareCreateLabel(invitation !== null, t)}
            onClose={onClose}
            onCreate={onCreate}
            onCopy={onCopy}
            onOpenSettings={onOpenSettings}
            streamChoice={streamChoice}
            streamSources={shareStreams(target, streamSources)}
            onStreamChoice={onStreamChoice}
          />
        ) : null}
        {status ? (
          <Text
            testID="workspace-share-app-status"
            style={styles.hint}
            accessibilityLiveRegion="polite"
          >
            {status}
          </Text>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

/**
 * Everything below a resolved app: who it is shared with, at what scope, and the pending result.
 * Kept separate from the sheet shell so the load states stay readable and the scope controls keep
 * their own owner.
 */
function hasShareFormInput(busy: boolean, unknown: boolean, label: string): boolean {
  return !busy && !unknown && label.trim().length > 0;
}

function ShareAppBody({
  target,
  compact,
  label,
  onLabel,
  busy,
  unknown,
  invitation,
  createLabel,
  onClose,
  onCreate,
  onCopy,
  onOpenSettings,
  streamChoice,
  streamSources,
  onStreamChoice,
}: {
  target: ShareAppTarget | null;
  compact: boolean;
  label: string;
  onLabel: (value: string) => void;
  busy: boolean;
  unknown: boolean;
  invitation: ShareInvitation | null;
  createLabel: string;
  onClose: () => void;
  onCreate: () => void;
  onCopy: () => void;
  onOpenSettings: () => void;
  streamChoice: string;
  streamSources: readonly StreamSourceOption[];
  onStreamChoice: (sourceId: string) => void;
}) {
  const { t } = useTranslation();
  const canCreate = shareFormReady(hasShareFormInput(busy, unknown, label), target);
  const title = target?.title ?? "App";
  return (
    <>
      <View style={styles.appCard} testID="workspace-share-app-target">
        <View style={styles.appIcon}>
          <Text style={styles.appInitial}>{Array.from(title.trim())[0]?.toUpperCase() || "A"}</Text>
        </View>
        <View style={styles.appBody}>
          <Text style={styles.appTitle} numberOfLines={2}>
            {title}
          </Text>
          <View style={styles.badgeWrap}>
            <StatusBadge label={t("phoneAudit.share.badgeApp")} variant="muted" />
          </View>
        </View>
      </View>
      <Text style={styles.text}>{t("phoneAudit.share.appPrivate")}</Text>
      {target?.available === false ? (
        <Text style={styles.hint} accessibilityRole="alert">
          {t("phoneAudit.share.appUnavailable")}
        </Text>
      ) : null}
      <Text style={styles.heading}>{t("phoneAudit.share.nameApp")}</Text>
      <FormTextInput
        accessibilityLabel={t("phoneAudit.share.nameAppA11y")}
        accessibilityHint={t("phoneAudit.share.enableHint", { action: createLabel })}
        testID="workspace-share-app-label"
        maxLength={80}
        editable={!busy}
        placeholder={t("phoneAudit.share.placeholderApp")}
        initialValue={label}
        onChangeText={onLabel}
        style={styles.input}
      />
      {!label.trim() ? (
        <Text style={styles.hint} testID="workspace-share-app-label-hint">
          {t("phoneAudit.share.hintApp")}
        </Text>
      ) : null}
      {/*
        The owner names the stream source rather than letting the host infer one: a share
        targets a workspace and script, a stream source names a host capture target, and
        guessing could bind a viewer to an app the owner never chose to share. A live stream
        is part of an app-only share.
      */}
      {streamSources.length > 0 ? (
        <ShareStreamScope
          sources={streamSources}
          selected={streamChoice}
          onChoice={onStreamChoice}
        />
      ) : null}
      <View style={styles.lifetimeRow} testID="workspace-share-app-lifetime">
        <Clock size={14} color={styles.lifetimeText.color} />
        <Text style={styles.lifetimeText}>{t("phoneAudit.share.lifetimeApp")}</Text>
      </View>
      <ShareAppFooter
        compact={compact}
        canCreate={canCreate}
        createLabel={createLabel}
        onClose={onClose}
        onCreate={onCreate}
        onOpenSettings={onOpenSettings}
      />
      {invitation ? (
        <ShareInvitationResult invitation={invitation} busy={busy} onCopy={onCopy} />
      ) : null}
    </>
  );
}

function ShareStreamScope({
  sources,
  selected,
  onChoice,
}: {
  sources: readonly StreamSourceOption[];
  selected: string;
  onChoice: (sourceId: string) => void;
}) {
  const { t } = useTranslation();
  const clearChoice = useCallback(() => onChoice(""), [onChoice]);
  return (
    <View style={styles.streamBlock}>
      <Text style={styles.heading}>{t("phoneAudit.share.streamHeading")}</Text>
      <Text style={styles.hint}>{t("phoneAudit.share.streamBody")}</Text>
      <View style={styles.streamRow}>
        <Button
          testID="workspace-share-app-stream-off"
          onPress={clearChoice}
          variant={selected ? "outline" : "default"}
        >
          {t("phoneAudit.share.viewOnly")}
        </Button>
        {sources.map((source) => (
          <ShareStreamChoice
            key={source.id}
            source={source}
            selected={selected === source.id}
            onChoice={onChoice}
          />
        ))}
      </View>
      {selected ? (
        <Text style={styles.hint} testID="workspace-share-app-stream-hint">
          {t("phoneAudit.share.streamIncluded")}
        </Text>
      ) : null}
    </View>
  );
}

function ShareStreamChoice({
  source,
  selected,
  onChoice,
}: {
  source: StreamSourceOption;
  selected: boolean;
  onChoice: (sourceId: string) => void;
}) {
  const choose = useCallback(() => onChoice(source.id), [onChoice, source.id]);
  return (
    <Button
      testID={`workspace-share-app-stream-${source.id}`}
      onPress={choose}
      variant={selected ? "default" : "outline"}
    >
      {source.displayLabel || source.id}
    </Button>
  );
}

/** One emphasized action per sheet; the management link follows the compact layout. */
function ShareAppFooter({
  compact,
  canCreate,
  createLabel,
  onClose,
  onCreate,
  onOpenSettings,
}: {
  compact: boolean;
  canCreate: boolean;
  createLabel: string;
  onClose: () => void;
  onCreate: () => void;
  onOpenSettings: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={[styles.footerRow, compact && styles.footerCompact]}>
      {compact ? null : (
        <Button
          variant="ghost"
          leftIcon={ArrowUpRight}
          style={styles.manageButton}
          textStyle={styles.footerButtonText}
          testID="workspace-share-app-manage"
          onPress={onOpenSettings}
        >
          {t("phoneAudit.share.manage")}
        </Button>
      )}
      <View style={styles.footerActions}>
        <Button
          variant="outline"
          style={compact && styles.footerActionCompact}
          textStyle={styles.footerButtonText}
          testID="workspace-share-app-cancel"
          onPress={onClose}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          style={compact && styles.footerActionCompact}
          textStyle={styles.footerButtonText}
          testID="workspace-share-app-create"
          disabled={!canCreate}
          onPress={onCreate}
        >
          {createLabel}
        </Button>
      </View>
      {compact ? (
        <Button
          variant="ghost"
          leftIcon={ArrowUpRight}
          style={styles.manageCompact}
          textStyle={styles.footerButtonText}
          testID="workspace-share-app-manage"
          onPress={onOpenSettings}
        >
          {t("phoneAudit.share.manage")}
        </Button>
      ) : null}
    </View>
  );
}

/**
 * Each invitation keeps its own scope while presenting a validated sharing link.
 */
function ShareInvitationResult({
  invitation,
  busy,
  onCopy,
}: {
  invitation: ShareInvitation;
  busy: boolean;
  onCopy: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.result}>
      <PairingLinkQr
        link={invitation.shareLink}
        testID="workspace-share-app-qr"
        accessibilityLabel={t("phoneAudit.share.qrLabel", { title: invitation.title })}
        caption={t("phoneAudit.share.qrCaption", { title: invitation.title })}
      />
      <FormTextInput
        accessibilityLabel={t("phoneAudit.share.appLinkLabel")}
        testID="workspace-share-app-link"
        initialValue={invitation.shareLink}
        readOnly
        multiline={false}
        numberOfLines={1}
        scrollEnabled
        selectTextOnFocus
        style={styles.input}
      />
      <Button testID="workspace-share-app-copy" disabled={busy} onPress={onCopy}>
        {t("phoneAudit.share.copyLink")}
      </Button>
    </View>
  );
}

/** The popover's content. It sits inside the menu, so it can close the menu on its own. */
function SharePopoverBody({
  serverId,
  agentId,
  hostName,
  onOpenContent,
}: {
  serverId: string;
  agentId: string;
  hostName?: string;
  onOpenContent?: () => void;
}) {
  const close = useDropdownMenuClose();
  const openContent = useCallback(() => {
    close();
    onOpenContent?.();
  }, [close, onOpenContent]);
  return (
    <SharePanel
      serverId={serverId}
      agentId={agentId}
      hostName={hostName}
      onClose={close}
      onOpenContent={onOpenContent ? openContent : undefined}
    />
  );
}

export function ShareAppButton({
  serverId,
  workspaceId,
  scriptName,
  label,
  compact = false,
  accessibilityLabel,
  hostName,
  sharedContent = false,
  chatAgentId,
}: ShareAppProps) {
  const { t } = useTranslation();
  const compactForm = useIsCompactFormFactor();
  const share = useShareAppSheet({ serverId, workspaceId, scriptName, hostName, sharedContent });
  const chatShared = useHostFeature(serverId, "workspaceShare");
  const chatOffered = chatAgentId !== undefined && chatShared;
  const triggerStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      compact ? styles.rowTrigger : styles.trigger,
      !compact && compactForm && styles.triggerCompactForm,
      (Boolean(hovered) || pressed) && styles.triggerHovered,
    ],
    [compact, compactForm],
  );
  if (!share.canShare && !chatOffered) {
    return null;
  }
  // A caller naming a script took it from the host's own app list; a workspace-wide button
  // appears only when that workspace has an app or a chat that can be shared. The sheet stays
  // mounted either way.
  const offered = scriptName !== undefined || share.hasApp || chatOffered;
  return (
    <>
      {offered ? (
        <DropdownMenu compactMode={isWeb ? "popover" : "sheet"}>
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            testID="workspace-share-app-button"
            style={triggerStyle}
          >
            <ThemedShare2 size={compact ? 16 : 14} uniProps={mutedIconMapping} />
            <Text style={compact ? styles.rowTriggerText : styles.triggerText}>{label}</Text>
            {compact ? null : <ThemedChevronDown size={14} uniProps={mutedIconMapping} />}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            width={chatOffered ? 380 : 320}
            fullWidth={compactForm}
            scrollable
            sheetTitle={t(sharedContent ? "sharedContent.title" : "phoneAudit.share.titleApp")}
          >
            {chatOffered ? (
              <SharePopoverBody
                serverId={serverId}
                agentId={chatAgentId}
                hostName={hostName}
                onOpenContent={share.canShare && share.hasApp ? share.openSheet : undefined}
              />
            ) : (
              <ViewerAppMenu
                serverId={serverId}
                workspaceId={workspaceId}
                sharedContent={sharedContent}
                onInvite={share.canShare ? share.openSheet : undefined}
              />
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {share.sheet}
    </>
  );
}

/**
 * The menu row only. The sheet has to render outside the dropdown surface, so the menu that owns
 * the row also owns the `useShareAppSheet().sheet` element — see workspace-header-menu.tsx.
 */
export function ShareAppDropdownItem({
  label,
  onSelect,
}: {
  label: string;
  onSelect?: () => void;
}) {
  if (onSelect)
    return (
      <DropdownMenuItem
        testID="workspace-header-share-app"
        leading={shareDropdownIcon}
        onSelect={onSelect}
      >
        {label}
      </DropdownMenuItem>
    );
  return (
    <DropdownMenuSubTrigger
      id="share-app"
      testID="workspace-header-share-app"
      leading={shareDropdownIcon}
    >
      {label}
    </DropdownMenuSubTrigger>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    height: HEADER_CONTROL_HEIGHT,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    flexShrink: 0,
  },
  triggerCompactForm: { paddingHorizontal: theme.spacing[3] },
  triggerHovered: { backgroundColor: theme.colors.surface2 },
  rowTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: CONTROL_HEIGHTS.md,
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.full,
    backgroundColor: "transparent",
    flexShrink: 0,
  },
  rowTriggerText: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  triggerText: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  // Match the settled form height while hostState resolves so the centered card stays put.
  // Measured from the settled card in share-app.browser.test.tsx at 1440px and at the
  // 360px compact layout; the guard there fails if the form outgrows either figure.
  body: { gap: theme.spacing[3], minHeight: 390 },
  bodyCompact: { minHeight: 448 },
  targetChoices: { gap: theme.spacing[2] },
  appCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface1,
  },
  appIcon: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface3,
  },
  appInitial: { color: theme.colors.foreground, fontSize: theme.fontSize.lg, fontWeight: "600" },
  appBody: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  badgeWrap: { alignSelf: "flex-start" },
  appTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  lifetimeRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  lifetimeText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  footerCompact: { flexDirection: "column", alignItems: "stretch" },
  footerActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    flexShrink: 0,
    gap: theme.spacing[2],
  },
  footerActionCompact: { flex: 1, minWidth: 0 },
  footerButtonText: { flexShrink: 1 },
  manageButton: { alignSelf: "flex-start", flexShrink: 1, minWidth: 0 },
  manageCompact: { alignSelf: "stretch" },
  result: { gap: theme.spacing[3] },
  heading: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
  streamBlock: { gap: theme.spacing[2] },
  streamRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, lineHeight: 21 },
  emphasis: { fontWeight: theme.fontWeight.semibold },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
  input: {
    color: theme.colors.foreground,
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    minWidth: 0,
  },
}));
