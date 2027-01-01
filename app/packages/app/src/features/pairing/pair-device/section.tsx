import { subscribeAddDeviceRequest, useAddSheetClosed } from "./add-device-request";
import { Switch } from "@/components/ui/switch";
import { useSessionStore } from "@/stores/session-store";
import { RelayLinkPlanNotice } from "@/features/account-billing/onboarding-plan-gate/relay-link-notice";
import Check from "lucide-react-native/icons/check";
import MonitorSmartphone from "lucide-react-native/icons/monitor-smartphone";
import SquareTerminal from "lucide-react-native/icons/square-terminal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { OwnerInvitationQr } from "@/features/remote-routes/remote-access/owner-invitation-qr";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FormTextInput } from "@/components/ui/form-field";
import type { Theme } from "@/styles/theme";
import { getDesktopHost } from "@/desktop/host";
import {
  clientPreviewInvitationLink,
  getClientPreviewBridge,
} from "@/features/mobile-viewer/client-preview";
import { formatTeamInviteExpiry } from "@/features/mobile-viewer/client-preview/team-invitation";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { ProjectAccessChoice } from "./project-choice";
import { ConnectionSettingsPanel } from "./connection-settings";
import { usePairDeviceAccessAvailable } from "./availability";
import { AccessManagement, type RunAccessAction } from "./access-management";
import { OwnerDeviceInvitationForm } from "./access-overview";
import { OwnerConnectChoices } from "./local-connect";
import { PairingPermissions } from "./pairing-permissions";
import { FULL_ACCESS_PERMISSIONS, canChangeDevicePermissions } from "@/devices/scope-summary";
import { PairingLinkQr } from "./invitation-qr";
import { SelfHostedRemoteLink } from "./self-hosted-link";
import {
  useTeamAccess,
  type TeamExpiryPreset,
  type TeamInviteResult,
  type TeamStreamSourceState,
} from "./use-team-access";
import { useTurnOnRelay } from "./use-turn-on-relay";
import type { PairedEntry, UserTarget } from "./batch-access";
import { DeviceTogglePicker, useDeviceToggleSupport } from "./device-toggles";
import { useDevicePermissionSupport } from "./access-editor";
import type { DeviceToggle } from "@getpaseo/protocol/remote-access";
import type { DaemonPermission } from "@getpaseo/protocol/daemon-permissions";
import { RefreshDevicesAndApps, updateSavedPairings } from "@/features/pairing/client-identity/ui";
import { RemotePairDeviceAccessSection } from "./remote-management";
import { usePairDeviceServices } from "./services";
import { usePanelVisible } from "@/components/settings/panel-visibility";

const sectionStyle = { gap: 12 };
const hostStyle = { gap: 12 };

type AddMode = "owner" | "limited" | "viewer" | null;
type ViewerMode = "single" | "team";

export function PairDeviceAccessSection({
  serverId = "",
  onPairingComplete,
  includeRemoteUsers = true,
  openAddOnMount = false,
  onAddClosed,
}: {
  serverId?: string;
  includeRemoteUsers?: boolean;
  onPairingComplete?: () => void;
  /** Opens the Add a device sheet immediately; used by Pair a device entry points. */
  openAddOnMount?: boolean;
  onAddClosed?: () => void;
}) {
  const localServerId = useLocalDaemonServerId();
  const available = usePairDeviceAccessAvailable();
  const { t } = useTranslation();
  const selectedServerId = serverId.trim() || localServerId;
  if (!available) return null;
  if (
    localServerId &&
    selectedServerId &&
    selectedServerId !== localServerId &&
    getDesktopHost()?.remoteOwner?.manageHost
  )
    return (
      <RemotePairDeviceAccessSection
        key={selectedServerId}
        serverId={selectedServerId}
        includeUsers={includeRemoteUsers}
        openAddOnMount={openAddOnMount}
        onAddClosed={onAddClosed}
      />
    );
  if (!localServerId || selectedServerId !== localServerId) {
    return (
      <View style={sectionStyle}>
        <RefreshDevicesAndApps />
        <Text testID="pair-device-host-unavailable" style={styles.text}>
          {t("deviceList.error.hostRequired")}
        </Text>
      </View>
    );
  }
  return (
    <LocalPairDeviceAccessSection
      key={localServerId}
      serverId={localServerId}
      onPairingComplete={onPairingComplete}
      openAddOnMount={openAddOnMount}
      onAddClosed={onAddClosed}
    />
  );
}

function usePairDevicePorts() {
  const services = usePairDeviceServices();
  const desktop = getDesktopHost();
  return {
    services,
    manageHost: services?.owner.manageHost,
    remoteOwner: services?.owner ?? desktop?.remoteOwner,
    clientPreview: services?.preview ?? getClientPreviewBridge(),
  };
}

function pairingFailure(error: unknown, remote: boolean, t: TFunction): string {
  if (error instanceof Error && error.message.includes("WEB_ACCESS_UNAVAILABLE")) {
    console.warn("[pair-device] WEB_ACCESS_UNAVAILABLE");
    return t("deviceList.error.webOff");
  }
  // The host refuses the change when it was started with Relay forced off.
  if (error instanceof Error && error.message.includes("daemon launch override")) {
    return t("pairing.device.relayLockedByLaunch", {
      defaultValue:
        "This computer was started with relay forced on or off (AMBLE_RELAY_ENABLED or a relay flag). Remove it, restart the host, then try again. Local-network pairing still works.",
    });
  }
  if (!remote) {
    console.warn("[pair-device] PAIR_DEVICE_FAILED: built-in host");
    return t("deviceList.error.builtInUnreachable");
  }
  // OWNER_REPAIR_REQUIRED: this app holds no pairing for the computer, so nothing was sent.
  if (error instanceof Error && error.message.includes("OWNER_PERMISSIONS_DENIED")) {
    return t("deviceList.error.permissionsDenied");
  }
  if (error instanceof Error && /OWNER_ACCOUNT_DENIED|OWNER_REPAIR_REQUIRED/.test(error.message)) {
    console.warn("[pair-device] OWNER_ACCOUNT_DENIED");
    return t("deviceList.error.needsFullAccess");
  }
  console.warn("[pair-device] PAIR_DEVICE_FAILED");
  return t("deviceList.error.unconfirmed");
}

function ownerInvitationFormProps(
  t: TFunction,
  canChangePermissions: boolean,
  hasPermissions: boolean,
  allPermissionsChosen: boolean,
): { disabled: boolean; description?: string } {
  return {
    disabled: !canChangePermissions || !hasPermissions,
    description: !canChangePermissions
      ? t("deviceList.error.permissionsDenied")
      : allPermissionsChosen
        ? undefined
        : t("deviceList.pairingPermissions.custom"),
  };
}

function limitedInvitationFormProps(
  t: TFunction,
  canChangePermissions: boolean,
): { disabled: boolean; description?: string } {
  return {
    disabled: !canChangePermissions,
    description: !canChangePermissions ? t("deviceList.error.permissionsDenied") : undefined,
  };
}

export function LocalPairDeviceAccessSection({
  serverId,
  onPairingComplete,
  openAddOnMount = false,
  onAddClosed,
}: {
  serverId: string;
  onPairingComplete?: () => void;
  openAddOnMount?: boolean;
  onAddClosed?: () => void;
}) {
  const { services, remoteOwner, clientPreview } = usePairDevicePorts();
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const generation = useRef(0);
  const refreshSequence = useRef(0);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState("");
  const [addOpen, setAddOpen] = useState(openAddOnMount);
  useAddSheetClosed(addOpen, onAddClosed);
  const [addMode, setAddMode] = useState<AddMode>(null);
  const [devLabel, setDevLabel] = useState("");
  const [ownerLabel, setOwnerLabel] = useState("");
  const [issued, setIssued] = useState("");
  const [viewerInvitations, setViewerInvitations] = useState<
    { title: string; shareLink: string }[]
  >([]);
  const [paired, setPaired] = useState<PairedEntry[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "failed">("loading");
  // Kept apart from `status` so that any later successful load takes it away.
  const [loadFailed, setLoadFailed] = useState(false);
  const [viewerMode, setViewerMode] = useState<ViewerMode>("single");
  const [limitedToggles, setLimitedToggles] = useState<DeviceToggle[]>([]);
  const deviceToggles = useDeviceToggleSupport(serverId, remoteOwner ?? null);
  const setDevicePermissions = useDevicePermissionSupport(serverId, remoteOwner ?? null);
  const canChangePermissions = useSessionStore((state) =>
    canChangeDevicePermissions(state.sessions[serverId]?.serverInfo?.permissions),
  );
  const [ownerPermissions, setOwnerPermissions] = useState<DaemonPermission[]>([]);
  /** Null until the person changes the choice; then it holds exactly what they ticked. */
  const [selectedPermissions, setSelectedPermissions] = useState<string[] | null>(null);
  const availablePermissions = useMemo(
    () => (ownerPermissions.length ? ownerPermissions : FULL_ACCESS_PERMISSIONS),
    [ownerPermissions],
  );
  const effectivePermissions = useMemo(
    () =>
      selectedPermissions === null
        ? [...availablePermissions]
        : availablePermissions.filter((permission) => selectedPermissions.includes(permission)),
    [availablePermissions, selectedPermissions],
  );
  const allPermissionsChosen =
    availablePermissions.length > 0 &&
    availablePermissions.every((permission) => effectivePermissions.includes(permission));
  const ownerInviteForm = ownerInvitationFormProps(
    t,
    canChangePermissions,
    effectivePermissions.length > 0,
    allPermissionsChosen,
  );
  const limitedInviteForm = limitedInvitationFormProps(t, canChangePermissions);
  const negotiatedBuilds = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.localPublish === true,
  );
  const [buildDownloadsSupported, setBuildDownloadsSupported] = useState(false);
  const [targets, setTargets] = useState<UserTarget[]>([]);
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const pairingBaseline = useRef<Set<string> | null>(null);

  const run = useCallback(
    async (action: Parameters<RunAccessAction>[0]) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const current = generation.current;
      const publish = (update: () => void) => {
        if (generation.current === current) update();
      };
      setBusy(true);
      setStatus("");
      try {
        await action(publish, () => generation.current === current);
      } catch (error) {
        publish(() => setStatus(pairingFailure(error, !!services, t)));
      } finally {
        publish(() => {
          inFlight.current = false;
          setBusy(false);
        });
      }
    },
    [services, t],
  );

  const turnOnRelay = useTurnOnRelay(serverId);
  const teamAccess = useTeamAccess({
    turnOnRelay,
    clientPreview,
    targets,
    selectedTargets,
    busy,
    buildDownloadsSupported,
    run,
    setStatus,
  });
  const buildOptions = useMemo(
    () => ({
      allPublished: teamAccess.allPublished,
      eligible: teamAccess.downloadsEligible,
      enabled: teamAccess.allowBuildDownloads,
      change: teamAccess.setAllowBuildDownloads,
    }),
    [
      teamAccess.allPublished,
      teamAccess.downloadsEligible,
      teamAccess.allowBuildDownloads,
      teamAccess.setAllowBuildDownloads,
    ],
  );
  const { setTeamEntries, setTeamStreamSources } = teamAccess;

  const refresh = useCallback(async () => {
    if (!remoteOwner || !clientPreview) return;
    const current = generation.current;
    const sequence = ++refreshSequence.current;
    const [ownerState, previewState, teamState, streamState] = await Promise.all([
      remoteOwner.hostState(),
      clientPreview.hostState(negotiatedBuilds ? { includeBuildDownloads: true } : undefined),
      clientPreview
        .teamList?.(negotiatedBuilds ? { includeBuildDownloads: true } : undefined)
        .catch(() => undefined) ?? Promise.resolve(undefined),
      // `streamSources` is optional on the bridge. A host without it is too old to
      // name a team's stream; a host that answers with an empty list has none
      // configured. Those are different faults and must not collapse into one empty
      // picker, so the absent method is read before the call rather than inferred
      // from the result.
      clientPreview.streamSources
        ? clientPreview.streamSources().then(
            (sources): TeamStreamSourceState => ({ status: "ready", sources }),
            (): TeamStreamSourceState => ({ status: "unavailable" }),
          )
        : Promise.resolve<TeamStreamSourceState>({ status: "unsupported" }),
    ]);
    if (generation.current !== current || sequence !== refreshSequence.current) return;
    const entries: PairedEntry[] = [
      ...ownerState.principals.map<PairedEntry>((principal) => ({
        kind: "owner" as const,
        id: principal.id,
        label: principal.label,
        self: principal.id === services?.selfId,
        wakeOnLan: principal.wakeOnLan === true,
        toggles: principal.toggles,
        permissions: principal.permissions,
        connectedAccounts: (principal as { connectedAccounts?: boolean }).connectedAccounts,
        pairedBy: principal.pairedBy,
        pairedAt: principal.pairedAt,
        lastSeenAt: principal.lastSeenAt,
      })),
      ...previewState.devices.map<PairedEntry>((device) => ({
        kind: "user" as const,
        id: device.id,
        label: device.label,
        pairedBy: device.pairedBy,
        pairedAt: device.pairedAt,
        lastSeenAt: device.lastSeenAt,
        app:
          previewState.targets.find(
            (target) =>
              target.workspaceId === device.workspaceId && target.scriptName === device.scriptName,
          )?.title ?? device.scriptName,
      })),
    ];
    setPaired(entries);
    setLoadState("loaded");
    setLoadFailed(false);
    setOwnerPermissions(ownerState.permissions ?? []);
    setTargets(previewState.targets);
    setBuildDownloadsSupported(previewState.buildDownloadsSupported === true);
    setTeamEntries(teamState?.teams ?? []);
    setTeamStreamSources(streamState);
    return entries;
  }, [
    remoteOwner,
    clientPreview,
    setTeamEntries,
    setTeamStreamSources,
    negotiatedBuilds,
    services,
  ]);

  const linkExistingTeam = useCallback(
    (teamId: string, name: string) => teamAccess.createTeamLink(teamId, name, refresh),
    [teamAccess, refresh],
  );

  const refreshPressed = useCallback(() => {
    void run(async (publish) => {
      const current = generation.current;
      publish(() => setRefreshing(true));
      try {
        const warning = await updateSavedPairings();
        if (generation.current !== current) return;
        await refresh();
        publish(() =>
          setStatus(
            warning
              ? t("deviceList.add.refreshedWith", { warning })
              : t("deviceList.add.refreshed"),
          ),
        );
      } finally {
        publish(() => setRefreshing(false));
      }
    });
  }, [run, refresh, t]);

  const approveOwner = useCallback(() => {
    const label = ownerLabel.trim();
    if (!remoteOwner || !label) return;
    if (!canChangePermissions) {
      setStatus(t("deviceList.error.permissionsDenied"));
      return;
    }
    if (addMode !== "limited" && !effectivePermissions.length) return;
    void run(async (publish) => {
      await turnOnRelay();
      const offer = await remoteOwner.approve(
        addMode === "limited"
          ? { label, toggles: limitedToggles }
          : { label, permissions: effectivePermissions },
      );
      const baseline = new Set(paired.map((entry) => `${entry.kind}:${entry.id}`));
      publish(() => {
        pairingBaseline.current = baseline;
        setIssued(JSON.stringify(offer));
        setStatus(
          t(addMode === "limited" ? "deviceList.add.limitedReady" : "deviceList.add.fullReady"),
        );
      });
    });
  }, [
    run,
    remoteOwner,
    effectivePermissions,
    paired,
    ownerLabel,
    addMode,
    limitedToggles,
    canChangePermissions,
    turnOnRelay,
    t,
  ]);

  const copyOwnerLink = useCallback(() => {
    void run(async (publish) => {
      await Clipboard.setStringAsync(shareableInvitationLink(ownerInvitationLink(issued)));
      publish(() => setStatus(t("deviceList.add.linkCopied")));
    });
  }, [run, issued, t]);

  const toggleTarget = useCallback(
    (key: string) =>
      setSelectedTargets((ids) =>
        ids.includes(key) ? ids.filter((value) => value !== key) : [...ids, key],
      ),
    [],
  );

  const approveUser = useCallback(() => {
    if (!clientPreview || !devLabel.trim()) return;
    if (!selectedTargets.length) return;
    void run(async (publish) => {
      const label = devLabel.trim();
      const userInvitations: string[] = [];
      const links: { title: string; shareLink: string }[] = [];
      publish(() => setViewerInvitations([]));
      await turnOnRelay();
      for (const target of targets.filter((item) =>
        selectedTargets.includes(`${item.workspaceId}:${item.scriptName}`),
      )) {
        const preview = await clientPreview.approve({
          workspaceId: target.workspaceId,
          scriptName: target.scriptName,
          label,
        });
        const link = clientPreviewInvitationLink(preview);
        userInvitations.push(link);
        links.push({ title: target.title, shareLink: shareableInvitationLink(link) });
        const completed = [...links];
        publish(() => setViewerInvitations(completed));
      }
      const baseline = new Set(paired.map((entry) => `${entry.kind}:${entry.id}`));
      publish(() => {
        setStatus(t("deviceList.add.invitationsReady", { name: label }));
        if (userInvitations.length) {
          pairingBaseline.current = baseline;
          setIssued(userInvitations[userInvitations.length - 1]);
        }
      });
      await refresh();
    });
  }, [run, clientPreview, devLabel, selectedTargets, targets, refresh, paired, turnOnRelay, t]);

  const createTeamLink = useCallback(() => teamAccess.approveTeam(refresh), [teamAccess, refresh]);

  const revoke = useCallback(
    async (entry: PairedEntry) => {
      if (!remoteOwner || !clientPreview) throw new Error("PAIR_DEVICE_FAILED");
      if (entry.kind === "owner") return remoteOwner.revoke({ principalId: entry.id });
      return clientPreview.revoke({ deviceId: entry.id });
    },
    [remoteOwner, clientPreview],
  );

  const inviteReplacement = useCallback(
    async (entry: PairedEntry, target?: UserTarget) => {
      if (!remoteOwner || !clientPreview) throw new Error("PAIR_DEVICE_FAILED");
      await turnOnRelay();
      if (target)
        return shareableInvitationLink(
          clientPreviewInvitationLink(
            await clientPreview.approve({
              workspaceId: target.workspaceId,
              scriptName: target.scriptName,
              label: entry.label,
            }),
          ),
        );
      return shareableInvitationLink(
        ownerInvitationLink(
          JSON.stringify(
            await remoteOwner.approve({
              label: entry.label,
              permissions: ownerPermissions,
            }),
          ),
        ),
      );
    },
    [remoteOwner, clientPreview, ownerPermissions, turnOnRelay],
  );

  useEffect(() => {
    if (!visible) return;
    const current = ++generation.current;
    inFlight.current = false;
    setBusy(false);
    setRefreshing(false);
    void refresh().catch(() => {
      if (generation.current !== current) return;
      setLoadState((previous) => (previous === "loaded" ? previous : "failed"));
      setLoadFailed(true);
    });
    return () => {
      generation.current = current + 1;
    };
  }, [refresh, serverId, services, visible]);

  useEffect(() => {
    if (!addOpen) return;
    if (addMode !== "owner" || !issued || !pairingBaseline.current || !onPairingComplete) return;
    let active = true;
    // Invitation links are single-use and expire five minutes after creation.
    // Bound completion polling to the same window so a lost invitation stops
    // polling instead of retrying the host indefinitely.
    const deadline = Date.now() + 5 * 60_000;
    const check = async () => {
      try {
        const entries = await refresh();
        if (
          active &&
          entries?.some((entry) => !pairingBaseline.current?.has(`${entry.kind}:${entry.id}`))
        ) {
          pairingBaseline.current = null;
          setIssued("");
          setAddOpen(false);
          onPairingComplete();
        }
      } catch {
        // The normal status/refresh controls remain available while the host reconnects.
      }
      if (!active) return;
      if (Date.now() >= deadline) {
        pairingBaseline.current = null;
        setIssued("");
        setStatus(t("deviceList.add.expired"));
        return;
      }
      timer = setTimeout(() => void check(), 750);
    };
    let timer = setTimeout(() => void check(), 750);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [addOpen, addMode, issued, onPairingComplete, refresh, t]);

  const addHeader = useMemo<SheetHeader>(
    () => ({
      title: t("deviceList.add.title"),
      subtitle: <Text style={styles.hint}>{t("deviceList.add.subtitle")}</Text>,
    }),
    [t],
  );

  const hasDesktopHost = Boolean(remoteOwner && clientPreview);

  const showAdd = useCallback(() => setAddOpen(true), []);
  useEffect(() => subscribeAddDeviceRequest(serverId, showAdd), [serverId, showAdd]);
  const hideAdd = useCallback(() => setAddOpen(false), []);
  const localPaired = useCallback(async () => {
    setAddOpen(false);
    await refresh();
    onPairingComplete?.();
  }, [refresh, onPairingComplete]);
  // Adding a device must not itself mint a pairing code. The six-digit code is
  // issued only by the Nearby/local panel; this remote flow creates an
  // invitation link/QR on an explicit action.
  const selectOwner = useCallback(() => {
    setAddMode("owner");
    setIssued("");
    setStatus("");
  }, []);
  const selectLimited = useCallback(() => {
    setAddMode("limited");
    setIssued("");
    setStatus("");
  }, []);
  // A new choice needs a new invitation, so the one on screen goes.
  const changeLimitedToggles = useCallback((next: DeviceToggle[]) => {
    setLimitedToggles(next);
    setIssued("");
    setStatus("");
  }, []);
  const selectViewer = useCallback(() => {
    setAddMode("viewer");
    setIssued("");
    setStatus("");
  }, []);
  // A permission change needs a new invitation, so the one on screen goes.
  const changeOwnerPermissions = useCallback((next: string[]) => {
    setSelectedPermissions(next);
    setIssued("");
    setStatus("");
  }, []);
  const copyViewerLink = useCallback(
    (link: string) => {
      void run(async (publish) => {
        await Clipboard.setStringAsync(link);
        publish(() => setStatus(t("deviceList.add.linkCopied")));
      });
    },
    [run, t],
  );

  const teamStream = useMemo(
    () => ({
      state: teamAccess.teamStreamSources,
      choice: teamAccess.teamStreamSourceId,
      onChoice: teamAccess.setTeamStreamSourceId,
    }),
    [teamAccess.teamStreamSources, teamAccess.teamStreamSourceId, teamAccess.setTeamStreamSourceId],
  );

  if (!hasDesktopHost)
    return (
      <View style={sectionStyle}>
        <RefreshDevicesAndApps />
        <Text testID="pair-device-access-section" style={styles.text}>
          {t("deviceList.error.hostDisconnected")}
        </Text>
      </View>
    );

  const shownStatus = statusOrLoadError(t, status, loadFailed, !!services);
  const canApproveUser = !busy && !!devLabel.trim() && selectedTargets.length > 0;
  const {
    teamName,
    setTeamName,
    teamExpiry,
    setTeamExpiry,
    teamCustomHours,
    setTeamCustomHours,
    teamResult,
    teams,
    canCreateTeam,
    loadTeamMembers,
    kickTeamMembers,
    banTeamMembers,
    loadTeamBans,
    unbanTeamBans,
    deleteTeam,
    copyTeamLink,
  } = teamAccess;

  return (
    <View
      testID={services ? "remote-paired-device-access" : "pair-device-access-section"}
      style={sectionStyle}
    >
      <AdaptiveModalSheet
        header={addHeader}
        visible={addOpen && visible}
        onClose={hideAdd}
        testID="pair-device-add-sheet"
      >
        <View style={hostStyle}>
          <Text style={styles.heading}>{t("deviceList.add.stepAccess")}</Text>
          <AccessChoiceCard
            testID="pair-device-type-owner"
            accessibilityLabel={t("deviceList.sheet.fullAccess")}
            title={t("deviceList.sheet.fullAccess")}
            description={t("deviceList.add.ownerDescription")}
            can={t("deviceList.add.ownerCan")}
            cannot={t("deviceList.add.ownerCannot")}
            iconKind="owner"
            selected={addMode === "owner"}
            disabled={busy}
            onSelect={selectOwner}
          />
          <LimitedChoice
            visible={deviceToggles.supported}
            selected={addMode === "limited"}
            busy={busy}
            onSelect={selectLimited}
          />
          <AccessChoiceCard
            testID="pair-device-type-viewer"
            accessibilityLabel={t("deviceList.add.viewerLabel")}
            title={t("deviceList.sheet.viewer")}
            description={t("deviceList.add.viewerDescription")}
            can={t("deviceList.add.viewerCan")}
            cannot={t("deviceList.add.viewerCannot")}
            iconKind="viewer"
            selected={addMode === "viewer"}
            disabled={busy}
            onSelect={selectViewer}
          />

          <LimitedPlanNotice addMode={addMode} serverId={serverId} />

          <OwnerConnectChoices
            open={addOpen}
            addMode={addMode}
            serverId={serverId}
            remoteManaged={!!services}
            onPaired={localPaired}
          >
            <RelayLinkPlanNotice serverId={serverId} />
            <PairingPermissions
              available={availablePermissions}
              selected={effectivePermissions}
              disabled={busy}
              onChange={changeOwnerPermissions}
            />
            <OwnerDeviceInvitationForm
              label={ownerLabel}
              onLabel={setOwnerLabel}
              busy={busy}
              issued={!!issued}
              onApprove={approveOwner}
              {...ownerInviteForm}
            />
            <DeviceInvitationResult
              issued={issued}
              addMode={addMode}
              busy={busy}
              onCopy={copyOwnerLink}
            />
          </OwnerConnectChoices>

          <LimitedStep
            visible={addMode === "limited"}
            selected={limitedToggles}
            onSelected={changeLimitedToggles}
            label={ownerLabel}
            onLabel={setOwnerLabel}
            busy={busy}
            issued={!!issued}
            onApprove={approveOwner}
            {...limitedInviteForm}
          />

          {addMode === "viewer" ? (
            <ViewerInviteBody
              serverId={serverId}
              viewerMode={viewerMode}
              onViewerMode={setViewerMode}
              devLabel={devLabel}
              onDevLabel={setDevLabel}
              targets={targets}
              selectedTargets={selectedTargets}
              busy={busy}
              onToggleTarget={toggleTarget}
              canApproveUser={canApproveUser}
              onApproveUser={approveUser}
              viewerInvitations={viewerInvitations}
              teamName={teamName}
              onTeamName={setTeamName}
              teamStream={teamStream}
              teamExpiry={teamExpiry}
              onTeamExpiry={setTeamExpiry}
              teamCustomHours={teamCustomHours}
              onTeamCustomHours={setTeamCustomHours}
              canCreateTeam={canCreateTeam}
              onCreateTeam={createTeamLink}
              hasTeamResult={!!teamResult}
              buildOptions={buildOptions}
            />
          ) : null}

          <LimitedInvitationResult
            issued={issued}
            addMode={addMode}
            busy={busy}
            onCopy={copyOwnerLink}
          />
          {addMode === "viewer" && viewerInvitations.length > 0 ? (
            <View style={styles.group}>
              <Text style={styles.heading}>{t("deviceList.add.stepShareUser")}</Text>
              <Text style={styles.hint}>{t("deviceList.add.shareUserHint")}</Text>
              <Text style={styles.hint}>{t("deviceList.add.pendingHint")}</Text>
              {viewerInvitations.map(({ title, shareLink }) => (
                <ViewerInvitation
                  key={shareLink}
                  title={title}
                  shareLink={shareLink}
                  busy={busy}
                  onCopy={copyViewerLink}
                />
              ))}
            </View>
          ) : null}
          <TeamShareResult teamResult={teamResult} busy={busy} onCopy={copyTeamLink} />
          {showsOwnerLink(addMode, issued) ||
          (addMode === "viewer" && (viewerInvitations.length > 0 || !!teamResult)) ? (
            <SelfHostedRemoteLink lead={t("deviceList.add.selfHostedLead")} />
          ) : null}
          <PairingStatus message={shownStatus} />
        </View>
      </AdaptiveModalSheet>

      <PairingStatus message={shownStatus} hidden={addOpen} testID="pair-device-status" />

      <AccessManagement
        loadState={loadState}
        refreshing={refreshing}
        onRefresh={refreshPressed}
        entries={paired}
        targets={targets}
        busy={busy}
        run={run}
        refresh={refresh}
        revoke={revoke}
        invite={canChangePermissions ? inviteReplacement : undefined}
        setToggles={deviceToggles.save}
        setPermissions={setDevicePermissions}
        teams={teams}
        loadTeamMembers={loadTeamMembers}
        loadTeamBans={loadTeamBans}
        kickTeamMembers={kickTeamMembers}
        banTeamMembers={banTeamMembers}
        unbanTeamBans={unbanTeamBans}
        deleteTeam={deleteTeam}
        createTeamLink={linkExistingTeam}
      />
      <View style={styles.connectionSettings}>
        <ConnectionSettingsPanel />
      </View>
    </View>
  );
}

function statusOrLoadError(t: TFunction, status: string, failed: boolean, remote: boolean) {
  if (status || !failed) return status;
  return t(remote ? "deviceList.error.loadFailedRemote" : "deviceList.error.loadFailedLocal");
}

/** Full Access shows its link and notice inside the Remote group; limited devices show them here. */
function LimitedPlanNotice({ addMode, serverId }: { addMode: AddMode; serverId: string }) {
  if (addMode !== "limited") return null;
  return <RelayLinkPlanNotice serverId={serverId} />;
}

function LimitedInvitationResult(props: Parameters<typeof DeviceInvitationResult>[0]) {
  if (props.addMode !== "limited") return null;
  return <DeviceInvitationResult {...props} />;
}

/** Full Access and limited devices pair with the same kind of link. */
function showsOwnerLink(addMode: AddMode, issued: string) {
  return !!issued && (addMode === "owner" || addMode === "limited");
}

function LimitedChoice({
  visible,
  selected,
  busy,
  onSelect,
}: {
  visible: boolean;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  return (
    <AccessChoiceCard
      testID="pair-device-type-limited"
      accessibilityLabel={t("deviceList.add.limitedTitle")}
      title={t("deviceList.add.limitedTitle")}
      description={t("deviceList.add.limitedDescription")}
      can={t("deviceList.add.limitedCan")}
      cannot={t("deviceList.add.limitedCannot")}
      iconKind="owner"
      selected={selected}
      disabled={busy}
      onSelect={onSelect}
    />
  );
}

function LimitedStep({
  visible,
  selected,
  onSelected,
  label,
  onLabel,
  busy,
  issued,
  onApprove,
  disabled = false,
  description,
}: {
  visible: boolean;
  selected: DeviceToggle[];
  onSelected: (next: DeviceToggle[]) => void;
  label: string;
  onLabel: (value: string) => void;
  busy: boolean;
  issued: boolean;
  onApprove: () => void;
  disabled?: boolean;
  description?: string;
}) {
  if (!visible) return null;
  return (
    <>
      <DeviceTogglePicker selected={selected} disabled={busy || disabled} onChange={onSelected} />
      <OwnerDeviceInvitationForm
        limited
        label={label}
        onLabel={onLabel}
        busy={busy || disabled || !selected.length}
        issued={issued}
        onApprove={onApprove}
        disabled={disabled || !selected.length}
        description={description}
      />
    </>
  );
}

function DeviceInvitationResult({
  issued,
  addMode,
  busy,
  onCopy,
}: {
  issued: string;
  addMode: AddMode;
  busy: boolean;
  onCopy: () => void;
}) {
  const { t } = useTranslation();
  if (!showsOwnerLink(addMode, issued)) return null;
  return (
    <View style={styles.group}>
      <View testID="pair-device-owner-qr" style={styles.qrWrap}>
        <OwnerInvitationQr invitation={issued} />
      </View>
      <Text style={styles.heading}>{t("deviceList.add.linkTitle")}</Text>
      <Text style={styles.hint}>{t("deviceList.add.linkOnce")}</Text>
      <FormTextInput
        accessibilityLabel={t("deviceList.add.linkTitle")}
        testID="pair-device-owner-link"
        initialValue={shareableInvitationLink(ownerInvitationLink(issued))}
        readOnly
        multiline={false}
        numberOfLines={1}
        scrollEnabled
        selectTextOnFocus
        style={styles.input}
      />
      <Button testID="pair-device-copy-invitation" disabled={busy} onPress={onCopy}>
        {t("deviceList.add.copyLink")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    minHeight: 64,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: "transparent",
  },
  choiceSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.surface2,
  },
  choiceHover: {
    backgroundColor: theme.colors.surface2,
  },
  choicePressed: {
    backgroundColor: theme.colors.surface3,
  },
  choiceDisabled: {
    opacity: theme.opacity[50],
  },
  choiceIcon: { width: theme.iconSize.lg, alignItems: "center", flexShrink: 0 },
  choiceLabel: { flex: 1, minWidth: 0 },
  choiceTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  choiceHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[0.5],
  },
  choiceCheck: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.base,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  choiceCheckSelected: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  // Matches the Share app stream block so both pickers read as one pattern.
  streamBlock: { gap: theme.spacing[2] },
  streamRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  group: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
  },
  qrWrap: { alignItems: "center" },
  connectionSettings: {
    marginTop: theme.spacing[4],
    paddingTop: theme.spacing[4],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing[3],
  },
  text: { color: theme.colors.foreground },
  heading: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.semibold,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm, lineHeight: 21 },
  input: {
    color: theme.colors.foreground,
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    minWidth: 0,
  },
}));

// Failures that read as errors. The wording regex covers messages from other modules.
const ERROR_STATUS_KEYS = [
  "accountDenied",
  "localApproval",
  "noAnswer",
  "accountTimeout",
  "managementFailed",
  "webOff",
  "builtInUnreachable",
  "needsFullAccess",
  "unconfirmed",
  "loadFailedRemote",
  "loadFailedLocal",
  "hostRequired",
  "hostDisconnected",
  "lanMaybeDisconnected",
  "lanFailed",
];

function PairingStatus({
  message,
  hidden,
  testID,
}: {
  message: string;
  hidden?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  if (!message || hidden) return null;
  const isError =
    ERROR_STATUS_KEYS.some((key) => message === t(`deviceList.error.${key}`)) ||
    /failed|could not|unavailable/i.test(message);
  return (
    <Text
      testID={testID}
      accessibilityRole={isError ? "alert" : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.hint, isError && styles.error]}
    >
      {message}
    </Text>
  );
}

const ThemedSquareTerminal = withUnistyles(SquareTerminal);
const ThemedMonitorSmartphone = withUnistyles(MonitorSmartphone);
const ThemedChoiceCheck = withUnistyles(Check);

const selectedIconMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
  size: theme.iconSize.lg,
});
const mutedIconMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.lg,
});
const checkIconMapping = (theme: Theme) => ({ color: theme.colors.accentForeground });

function AccessChoiceCard({
  testID,
  accessibilityLabel,
  title,
  description,
  can,
  cannot,
  iconKind,
  selected,
  disabled,
  onSelect,
}: {
  testID: string;
  accessibilityLabel: string;
  title: string;
  description: string;
  can: string;
  cannot: string;
  iconKind: "owner" | "viewer";
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const accessibilityState = useMemo(() => ({ selected, disabled }), [selected, disabled]);
  const cardStyle = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.choice,
      selected && styles.choiceSelected,
      Boolean(hovered) && !selected && styles.choiceHover,
      pressed && !selected && styles.choicePressed,
      disabled && styles.choiceDisabled,
    ],
    [selected, disabled],
  );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      aria-selected={selected}
      disabled={disabled}
      onPress={onSelect}
      style={cardStyle}
    >
      <View style={styles.choiceIcon}>
        {iconKind === "owner" ? (
          <ThemedSquareTerminal uniProps={selected ? selectedIconMapping : mutedIconMapping} />
        ) : (
          <ThemedMonitorSmartphone uniProps={selected ? selectedIconMapping : mutedIconMapping} />
        )}
      </View>
      <View style={styles.choiceLabel}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceHint}>{description}</Text>
        <Text style={styles.choiceHint}>{t("deviceList.add.can", { what: can })}</Text>
        <Text style={styles.choiceHint}>{t("deviceList.add.cannot", { what: cannot })}</Text>
      </View>
      <View style={[styles.choiceCheck, selected && styles.choiceCheckSelected]}>
        {selected ? <ThemedChoiceCheck size={12} uniProps={checkIconMapping} /> : null}
      </View>
    </Pressable>
  );
}

function ViewerInviteBody({
  serverId,
  viewerMode,
  onViewerMode,
  devLabel,
  onDevLabel,
  targets,
  selectedTargets,
  busy,
  onToggleTarget,
  canApproveUser,
  onApproveUser,
  viewerInvitations,
  teamName,
  onTeamName,
  teamStream,
  teamExpiry,
  onTeamExpiry,
  teamCustomHours,
  onTeamCustomHours,
  canCreateTeam,
  onCreateTeam,
  hasTeamResult,
  buildOptions,
}: {
  serverId: string;
  viewerMode: ViewerMode;
  onViewerMode: (value: ViewerMode) => void;
  devLabel: string;
  onDevLabel: (value: string) => void;
  targets: UserTarget[];
  selectedTargets: string[];
  busy: boolean;
  onToggleTarget: (key: string) => void;
  canApproveUser: boolean;
  onApproveUser: () => void;
  viewerInvitations: { title: string; shareLink: string }[];
  teamName: string;
  onTeamName: (value: string) => void;
  teamStream: TeamStreamControl;
  teamExpiry: TeamExpiryPreset;
  onTeamExpiry: (value: TeamExpiryPreset) => void;
  teamCustomHours: string;
  onTeamCustomHours: (value: string) => void;
  canCreateTeam: boolean;
  onCreateTeam: () => void;
  hasTeamResult: boolean;
  buildOptions?: {
    allPublished: boolean;
    eligible: boolean;
    enabled: boolean;
    change(value: boolean): void;
  };
}) {
  const { t } = useTranslation();
  return (
    <View style={hostStyle}>
      <Text style={styles.text}>{t("deviceList.add.viewerIntro")}</Text>
      <SegmentedControl
        testID="pair-device-viewer-mode"
        size="sm"
        value={viewerMode}
        onValueChange={onViewerMode}
        options={[
          {
            value: "single",
            label: t("deviceList.add.inviteOne"),
            testID: "pair-device-viewer-single",
          },
          {
            value: "team",
            label: t("deviceList.add.inviteTeam"),
            testID: "pair-device-viewer-team",
          },
        ]}
      />
      {viewerMode === "single" ? (
        <View style={hostStyle}>
          <Text style={styles.heading}>{t("deviceList.add.stepUserName")}</Text>
          <FormTextInput
            accessibilityLabel={t("deviceList.add.viewerNameLabel")}
            maxLength={80}
            editable={!busy}
            placeholder={t("deviceList.add.viewerPlaceholder")}
            initialValue={devLabel}
            onChangeText={onDevLabel}
            style={styles.input}
          />
          <Text style={styles.heading}>{t("deviceList.add.stepApps")}</Text>
          {targets.map((target) => (
            <ViewerTarget
              serverId={serverId}
              key={`${target.workspaceId}:${target.scriptName}`}
              target={target}
              selectedTargets={selectedTargets}
              busy={busy}
              onToggle={onToggleTarget}
            />
          ))}
          {targets.length === 0 ? (
            <Text style={styles.hint}>{t("deviceList.add.noApps")}</Text>
          ) : null}
          <Button
            testID="pair-device-app-approve"
            disabled={!canApproveUser}
            onPress={onApproveUser}
          >
            {t(
              viewerInvitations.length
                ? "deviceList.add.createNewInvites"
                : "deviceList.add.createInvites",
            )}
          </Button>
          <Text style={styles.hint}>
            {appsSelected(selectedTargets.length, t)} · {t("deviceList.add.perApp")}
          </Text>
        </View>
      ) : (
        <TeamInviteForm
          serverId={serverId}
          teamName={teamName}
          onTeamName={onTeamName}
          targets={targets}
          selectedTargets={selectedTargets}
          busy={busy}
          onToggleTarget={onToggleTarget}
          stream={teamStream}
          expiry={teamExpiry}
          onExpiry={onTeamExpiry}
          customHours={teamCustomHours}
          onCustomHours={onTeamCustomHours}
          canCreate={canCreateTeam}
          onCreate={onCreateTeam}
          hasResult={hasTeamResult}
          buildOptions={buildOptions}
        />
      )}
    </View>
  );
}
function appsSelected(count: number, t: TFunction) {
  if (count === 1) return t("deviceList.add.appSelectedOne");
  return t("deviceList.add.appSelectedMany", { count });
}

function TeamShareResult({
  teamResult,
  busy,
  onCopy,
}: {
  teamResult: TeamInviteResult | null;
  busy: boolean;
  onCopy: () => void;
}) {
  const { t } = useTranslation();
  if (!teamResult) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{t("deviceList.team.shareTitle")}</Text>
      <Text style={styles.hint}>{t("deviceList.team.shareBody")}</Text>
      <PairingLinkQr
        link={teamResult.shareLink}
        testID="pair-device-team-qr"
        accessibilityLabel={t("deviceList.team.qrLabel", { name: teamResult.name })}
        caption={t("deviceList.team.qrCaption", { name: teamResult.name })}
      />
      <FormTextInput
        accessibilityLabel={t("deviceList.team.linkLabel")}
        testID="pair-device-team-link"
        initialValue={teamResult.shareLink}
        readOnly
        multiline={false}
        numberOfLines={1}
        scrollEnabled
        selectTextOnFocus
        style={styles.input}
      />
      <Text testID="pair-device-team-expiry-text" style={styles.hint}>
        {formatTeamInviteExpiry(teamResult.expiresAt)}
      </Text>
      <Button testID="pair-device-team-copy" disabled={busy} onPress={onCopy}>
        {t("deviceList.team.copyLink")}
      </Button>
    </View>
  );
}

/** The owner's stream choice for the whole team, with the host's answer behind it. */
interface TeamStreamControl {
  state: TeamStreamSourceState;
  choice: string;
  onChoice: (sourceId: string) => void;
}

/**
 * Why no source can be chosen, per host answer. These are three different actions
 * for the owner, so they are three different sentences rather than one empty picker.
 */
const TEAM_STREAM_BLOCKED_KEYS: Record<
  Exclude<TeamStreamSourceState["status"], "ready">,
  string
> = {
  loading: "deviceList.team.streamLoading",
  unsupported: "deviceList.team.streamUnsupported",
  unavailable: "deviceList.team.streamUnavailable",
};

function TeamStreamSourceButton({
  source,
  selected,
  busy,
  onChoice,
}: {
  source: { id: string; displayLabel?: string };
  selected: boolean;
  busy: boolean;
  onChoice: (sourceId: string) => void;
}) {
  const press = useCallback(() => onChoice(source.id), [onChoice, source.id]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      testID={`pair-device-team-stream-${source.id}`}
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      disabled={busy}
      variant={selected ? "default" : "outline"}
      onPress={press}
    >
      {source.displayLabel || source.id}
    </Button>
  );
}

/**
 * The one live stream every member of the team may use. Unlike Share app there is no
 * "no stream" choice: a team link with no source renders on the host's own machine and
 * nowhere else, so the source is stated rather than defaulted. A host that cannot
 * report its sources, or has none configured, is said so in words instead of offering
 * a picker with nothing in it.
 */
function TeamStreamPicker({
  state,
  choice,
  busy,
  onChoice,
}: {
  state: TeamStreamSourceState;
  choice: string;
  busy: boolean;
  onChoice: (sourceId: string) => void;
}) {
  const { t } = useTranslation();
  const heading = t("deviceList.team.streamHeading");
  if (state.status !== "ready") {
    return (
      <View style={styles.streamBlock} testID="pair-device-team-stream-blocked">
        <Text style={styles.heading}>{heading}</Text>
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {t(TEAM_STREAM_BLOCKED_KEYS[state.status])}
        </Text>
      </View>
    );
  }
  if (!state.sources.length) {
    return (
      <View style={styles.streamBlock} testID="pair-device-team-stream-none">
        <Text style={styles.heading}>{heading}</Text>
        <Text style={styles.hint}>{t("deviceList.team.streamNone")}</Text>
      </View>
    );
  }
  return (
    <View style={styles.streamBlock} testID="pair-device-team-stream-picker">
      <Text style={styles.heading}>{heading}</Text>
      <Text style={styles.hint}>{t("deviceList.team.streamHint")}</Text>
      <View style={styles.streamRow}>
        {state.sources.map((source) => (
          <TeamStreamSourceButton
            key={source.id}
            source={source}
            selected={choice === source.id}
            busy={busy}
            onChoice={onChoice}
          />
        ))}
      </View>
      {choice ? (
        <Text style={styles.hint} testID="pair-device-team-stream-hint">
          {t("deviceList.team.streamSelected")}
        </Text>
      ) : (
        <Text style={styles.hint} testID="pair-device-team-stream-required">
          {t("deviceList.team.streamRequired")}
        </Text>
      )}
    </View>
  );
}
function TeamInviteForm({
  serverId,
  teamName,
  onTeamName,
  targets,
  selectedTargets,
  busy,
  onToggleTarget,
  stream,
  expiry,
  onExpiry,
  customHours,
  onCustomHours,
  canCreate,
  onCreate,
  hasResult,
  buildOptions,
}: {
  serverId: string;
  teamName: string;
  onTeamName: (value: string) => void;
  targets: UserTarget[];
  selectedTargets: string[];
  busy: boolean;
  onToggleTarget: (key: string) => void;
  stream: TeamStreamControl;
  expiry: TeamExpiryPreset;
  onExpiry: (value: TeamExpiryPreset) => void;
  customHours: string;
  onCustomHours: (value: string) => void;
  canCreate: boolean;
  onCreate: () => void;
  hasResult: boolean;
  buildOptions?: {
    allPublished: boolean;
    eligible: boolean;
    enabled: boolean;
    change(value: boolean): void;
  };
}) {
  const { t } = useTranslation();
  return (
    <View style={hostStyle}>
      <Text style={styles.heading}>{t("deviceList.team.stepName")}</Text>
      <FormTextInput
        accessibilityLabel={t("deviceList.team.nameLabel")}
        testID="pair-device-team-name"
        maxLength={80}
        editable={!busy}
        placeholder={t("deviceList.team.namePlaceholder")}
        initialValue={teamName}
        onChangeText={onTeamName}
        style={styles.input}
      />
      <Text style={styles.heading}>{t("deviceList.add.stepApps")}</Text>
      {targets.map((target) => (
        <ViewerTarget
          serverId={serverId}
          key={`${target.workspaceId}:${target.scriptName}`}
          target={target}
          selectedTargets={selectedTargets}
          busy={busy}
          onToggle={onToggleTarget}
        />
      ))}
      {targets.length === 0 ? <Text style={styles.hint}>{t("deviceList.add.noApps")}</Text> : null}
      {buildOptions?.allPublished ? (
        <Text style={styles.hint}>{t("deviceList.team.allPublished")}</Text>
      ) : (
        <TeamStreamPicker
          state={stream.state}
          choice={stream.choice}
          busy={busy}
          onChoice={stream.onChoice}
        />
      )}
      {buildOptions?.eligible ? (
        <View style={hostStyle}>
          <Text style={styles.text}>{t("deviceList.team.buildDownloads")}</Text>
          <Switch
            value={buildOptions.enabled}
            onValueChange={buildOptions.change}
            disabled={busy}
            accessibilityLabel={t("deviceList.team.buildDownloads")}
            testID="team-build-downloads"
          />
          <Text style={styles.hint}>{t("deviceList.team.buildDownloadsHint")}</Text>
        </View>
      ) : null}
      <Text style={styles.heading}>{t("deviceList.team.stepExpiry")}</Text>
      <SegmentedControl
        testID="pair-device-team-expiry"
        size="sm"
        value={expiry}
        onValueChange={onExpiry}
        options={[
          {
            value: "1h",
            label: t("deviceList.team.expiry1h"),
            testID: "pair-device-team-expiry-1h",
          },
          {
            value: "24h",
            label: t("deviceList.team.expiry24h"),
            testID: "pair-device-team-expiry-24h",
          },
          {
            value: "7d",
            label: t("deviceList.team.expiry7d"),
            testID: "pair-device-team-expiry-7d",
          },
          {
            value: "custom",
            label: t("deviceList.team.expiryCustom"),
            testID: "pair-device-team-expiry-custom",
          },
        ]}
      />
      {expiry === "custom" ? (
        <FormTextInput
          accessibilityLabel={t("deviceList.team.customExpiryLabel")}
          testID="pair-device-team-custom-hours"
          editable={!busy}
          placeholder={t("deviceList.team.customExpiryPlaceholder")}
          initialValue={customHours}
          onChangeText={onCustomHours}
          style={styles.input}
        />
      ) : null}
      <Text style={styles.hint}>{t("deviceList.team.expiryHint")}</Text>
      <Button testID="pair-device-team-create" disabled={!canCreate} onPress={onCreate}>
        {t(hasResult ? "deviceList.team.createNewLink" : "deviceList.team.createLink")}
      </Button>
      <Text style={styles.hint}>
        {appsSelected(selectedTargets.length, t)} · {t("deviceList.add.perTeam")}
      </Text>
    </View>
  );
}
function ViewerTarget({
  serverId,
  target,
  selectedTargets,
  busy,
  onToggle,
}: {
  serverId: string;
  target: UserTarget;
  selectedTargets: string[];
  busy: boolean;
  onToggle: (key: string) => void;
}) {
  const targetKey = `${target.workspaceId}:${target.scriptName}`;
  return (
    <ProjectAccessChoice
      serverId={serverId}
      id={targetKey}
      workspaceId={target.workspaceId}
      title={target.title}
      selected={selectedTargets.includes(targetKey)}
      busy={busy}
      onToggle={onToggle}
      testID={`pair-device-app-viewer-${targetKey}`}
    />
  );
}

function ViewerInvitation({
  title,
  shareLink,
  busy,
  onCopy,
}: {
  title: string;
  shareLink: string;
  busy: boolean;
  onCopy: (link: string) => void;
}) {
  const { t } = useTranslation();
  const copy = useCallback(() => onCopy(shareLink), [onCopy, shareLink]);
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{title}</Text>
      <PairingLinkQr
        link={shareLink}
        testID={`pair-device-viewer-qr-${title}`}
        accessibilityLabel={t("deviceList.add.appQrLabel", { title })}
        caption={t("deviceList.add.appQrCaption", { title })}
      />
      <FormTextInput
        accessibilityLabel={t("deviceList.add.appLinkLabel", { title })}
        initialValue={shareLink}
        readOnly
        style={styles.input}
      />
      <Button
        variant="outline"
        disabled={busy}
        onPress={copy}
        accessibilityLabel={t("deviceList.add.copyFor", { title })}
      >
        {t("deviceList.add.copyAppLink")}
      </Button>
    </View>
  );
}
