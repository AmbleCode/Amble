import { subscribeAddDeviceRequest, useAddSheetClosed } from "./add-device-request";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { OwnerInvitationQr } from "@/features/remote-routes/remote-access/owner-invitation-qr";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import type { OwnerInvitation, OwnerManagementResponse } from "@getpaseo/protocol/remote-access";
import { useHosts } from "@/runtime/host-runtime";
import { describeConnectionFailure } from "@/utils/connection-failure";
import { updateSavedPairings } from "@/features/pairing/client-identity/ui";
import { AccessManagement, type RunAccessAction } from "./access-management";
import { OwnerDeviceInvitationForm } from "./access-overview";
import { PairingPermissions } from "./pairing-permissions";
import { FULL_ACCESS_PERMISSIONS, canChangeDevicePermissions } from "@/devices/scope-summary";
import type { PairedEntry, UserTarget } from "./batch-access";
import { managePairedOwnerHost } from "./owner-host-manager";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import type { DeviceToggle } from "@getpaseo/protocol/remote-access";
import { useSessionStore } from "@/stores/session-store";
import { RelayLinkPlanNotice } from "@/features/account-billing/onboarding-plan-gate/relay-link-notice";

const noTargets: UserTarget[] = [];

function listedEntries(
  result: Extract<OwnerManagementResponse, { action: "list" }>,
): PairedEntry[] {
  return [
    ...result.principals
      .filter((item) => !item.projectIds)
      .map(
        (item): PairedEntry => ({
          id: item.id,
          label: item.label,
          kind: "owner" as const,
          self: item.self,
          toggles: item.toggles,
          permissions: item.permissions,
          connectedAccounts: item.connectedAccounts,
          pairedBy: item.pairedBy,
          pairedAt: item.pairedAt,
          lastSeenAt: item.lastSeenAt,
        }),
      ),
    ...result.users.map(
      (item): PairedEntry => ({
        id: item.id,
        label: item.label,
        kind: "user",
        app: item.scriptName,
        pairedBy: item.pairedBy,
        pairedAt: item.pairedAt,
        lastSeenAt: item.lastSeenAt,
      }),
    ),
  ];
}

function permissionManagementActions(
  canChangePermissions: boolean,
  togglesSupported: boolean,
  permissionsSupported: boolean,
) {
  return {
    toggles: togglesSupported && canChangePermissions,
    permissions: permissionsSupported && canChangePermissions,
  };
}

function ownerInvitationFormState(input: {
  t: TFunction;
  canChangePermissions: boolean;
  invitationPermissionsSupported: boolean;
  hasPermissions: boolean;
  allPermissionsChosen: boolean;
}): { disabled: boolean; description?: string } {
  return {
    disabled:
      !input.canChangePermissions ||
      (input.invitationPermissionsSupported && !input.hasPermissions),
    description: !input.canChangePermissions
      ? input.t("deviceList.error.permissionsDenied")
      : input.invitationPermissionsSupported && !input.allPermissionsChosen
        ? input.t("deviceList.pairingPermissions.custom")
        : undefined,
  };
}

function managementFailure(error: unknown, host: string, t: TFunction): string {
  const failure = describeConnectionFailure(error instanceof Error ? error.message : error);
  console.warn(`[pair-device] device management failed: ${failure?.code ?? "CONNECTION_FAILED"}`);
  switch (failure?.code) {
    case "OWNER_ACCOUNT_DENIED":
      return t("deviceList.error.accountDenied", { host });
    case "OWNER_PERMISSIONS_DENIED":
      return t("deviceList.error.permissionsDenied");
    case "OWNER_LOCAL_APPROVAL_REQUIRED":
      return t("deviceList.error.localApproval", { host });
    case "OWNER_CONNECTION_UNAVAILABLE":
    case "OWNER_CONNECTION_CLOSED":
    case "PREVIEW_TRANSPORT_DISCONNECTED":
    case "PREVIEW_CONNECTION_TIMEOUT":
      return t("deviceList.error.noAnswer", { host });
    case "OWNER_ACCOUNT_TIMEOUT":
      return t("deviceList.error.accountTimeout", { host });
    default:
      return t("deviceList.error.managementFailed", { host });
  }
}

/** Management is routed to the selected host; every operation is authorized there. */
export function RemotePairDeviceAccessSection({
  serverId,
  includeUsers = true,
  openAddOnMount = false,
  onAddClosed,
}: {
  serverId: string;
  includeUsers?: boolean;
  openAddOnMount?: boolean;
  onAddClosed?: () => void;
}) {
  const accountGeneration = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  return (
    <RemotePairDeviceAccessForHost
      key={`${serverId}:${accountGeneration}`}
      serverId={serverId}
      includeUsers={includeUsers}
      openAddOnMount={openAddOnMount}
      onAddClosed={onAddClosed}
    />
  );
}

function RemotePairDeviceAccessForHost({
  serverId,
  includeUsers,
  openAddOnMount,
  onAddClosed,
}: {
  serverId: string;
  includeUsers: boolean;
  openAddOnMount: boolean;
  onAddClosed?: () => void;
}) {
  const { t } = useTranslation();
  const manage = managePairedOwnerHost;
  const visible = usePanelVisible();
  const hosts = useHosts();
  const hostLabel =
    hosts.find((host) => host.serverId === serverId)?.label?.trim() ||
    t("deviceList.add.hostFallback");
  const generation = useRef(0);
  const refreshSequence = useRef(0);
  const inFlight = useRef(false);
  const [entries, setEntries] = useState<PairedEntry[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "failed">("loading");
  const [label, setLabel] = useState("");
  const [addOpen, setAddOpen] = useState(openAddOnMount);
  useAddSheetClosed(addOpen, onAddClosed);
  const [invitation, setInvitation] = useState<OwnerInvitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const togglesSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.deviceToggles === true,
  );
  const permissionsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.devicePermissions === true,
  );
  const canChangePermissions = useSessionStore((state) =>
    canChangeDevicePermissions(state.sessions[serverId]?.serverInfo?.permissions),
  );
  const invitationPermissionsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.deviceInvitationPermissions === true,
  );
  const connectedAccountsSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.deviceConnectedAccounts === true,
  );
  const [availablePermissions, setAvailablePermissions] = useState<string[]>([
    ...FULL_ACCESS_PERMISSIONS,
  ]);
  /** Null until the person changes the choice; then it holds exactly what they ticked. */
  const [selectedPermissions, setSelectedPermissions] = useState<string[] | null>(null);
  const effectivePermissions = useMemo(
    () =>
      selectedPermissions === null
        ? availablePermissions
        : availablePermissions.filter((permission) => selectedPermissions.includes(permission)),
    [availablePermissions, selectedPermissions],
  );
  const allPermissionsChosen =
    availablePermissions.length > 0 &&
    availablePermissions.every((permission) => effectivePermissions.includes(permission));
  const permissionActions = permissionManagementActions(
    canChangePermissions,
    togglesSupported,
    permissionsSupported,
  );
  const ownerFormState = ownerInvitationFormState({
    t,
    canChangePermissions,
    invitationPermissionsSupported,
    hasPermissions: effectivePermissions.length > 0,
    allPermissionsChosen,
  });
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);

  const refresh = useCallback(async () => {
    const current = generation.current;
    const sequence = ++refreshSequence.current;
    const result = await manage({
      serverId,
      action: "list",
      includePairingFacts: true,
      ...(togglesSupported ? { includeToggles: true as const } : {}),
      ...(permissionsSupported ? { includePermissions: true as const } : {}),
      ...(connectedAccountsSupported ? { includeConnectedAccounts: true as const } : {}),
    });
    if (generation.current !== current || refreshSequence.current !== sequence) return;
    if (result.action !== "list" || result.serverId !== serverId)
      throw new Error("CONNECTION_FAILED");
    setEntries(listedEntries(result).filter((entry) => includeUsers || entry.kind !== "user"));
    setLoadState("loaded");
  }, [
    connectedAccountsSupported,
    includeUsers,
    manage,
    permissionsSupported,
    serverId,
    togglesSupported,
  ]);

  const setDevicePermissions = useCallback(
    async (principalId: string, permissions: string[], connectedAccounts?: boolean) => {
      await manage({
        serverId,
        action: "set-permissions",
        principalId,
        permissions,
        ...(connectedAccounts === undefined ? {} : { connectedAccounts }),
      });
    },
    [manage, serverId],
  );

  const setDeviceToggles = useCallback(
    async (principalId: string, toggles: DeviceToggle[]) => {
      await manage({ serverId, action: "set-toggles", principalId, toggles });
    },
    [manage, serverId],
  );

  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const current = generation.current;
    const sequence = refreshSequence.current + 1;
    void refresh().catch((error) => {
      if (!active || generation.current !== current || refreshSequence.current !== sequence) return;
      setLoadState("failed");
      setMessageIsError(true);
      setMessage(managementFailure(error, hostLabel, t));
    });
    return () => {
      active = false;
    };
  }, [hostLabel, refresh, visible, t]);

  const run = useCallback<RunAccessAction>(
    async (action) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const current = generation.current;
      const isCurrent = () => generation.current === current;
      const publish = (update: () => void) => {
        if (isCurrent()) update();
      };
      setBusy(true);
      setMessage("");
      setMessageIsError(false);
      try {
        await action(publish, isCurrent);
      } catch (error) {
        publish(() => {
          setMessageIsError(true);
          setMessage(managementFailure(error, hostLabel, t));
        });
      } finally {
        inFlight.current = false;
        publish(() => setBusy(false));
      }
    },
    [hostLabel, t],
  );

  const refreshPressed = useCallback(() => {
    void run(async (publish, isCurrent) => {
      publish(() => setRefreshing(true));
      try {
        const warning = await updateSavedPairings();
        if (!isCurrent()) return;
        await refresh();
        publish(() => {
          setMessageIsError(!!warning);
          setMessage(
            warning
              ? t("deviceList.add.refreshedWith", { warning })
              : t("deviceList.add.refreshed"),
          );
        });
      } finally {
        publish(() => setRefreshing(false));
      }
    });
  }, [refresh, run, t]);

  const approveOwner = useCallback(() => {
    if (!canChangePermissions) {
      setMessageIsError(true);
      setMessage(t("deviceList.error.permissionsDenied"));
      return;
    }
    if (invitationPermissionsSupported && !effectivePermissions.length) return;
    void run(async (publish) => {
      const result = await manage({
        serverId,
        action: "approve",
        label: label.trim(),
        ...(invitationPermissionsSupported ? { permissions: effectivePermissions } : {}),
      });
      if (result.action !== "approve" || result.invitation.offer.serverId !== serverId)
        throw new Error("CONNECTION_FAILED");
      publish(() => {
        setInvitation(result.invitation);
        setMessage(t("deviceList.add.codeReady"));
      });
    });
  }, [
    canChangePermissions,
    effectivePermissions,
    invitationPermissionsSupported,
    label,
    manage,
    run,
    serverId,
    t,
  ]);
  const changePermissions = useCallback((next: string[]) => {
    setSelectedPermissions(next);
    setInvitation(null);
    setMessage("");
    setMessageIsError(false);
  }, []);
  // The host lists the permissions it can grant, so this app never offers one it lacks.
  useEffect(() => {
    if (!visible || !invitationPermissionsSupported) return;
    let active = true;
    void manage({ serverId, action: "permissions" })
      .then((result) => {
        if (active && result.action === "permissions") setAvailablePermissions(result.permissions);
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [invitationPermissionsSupported, manage, serverId, visible]);

  const revoke = useCallback(
    async (entry: PairedEntry) => {
      if (entry.self) throw new Error("CONNECTION_FAILED");
      const result = await manage({
        serverId,
        action: "revoke",
        principalId: entry.id,
        kind: entry.kind === "user" ? "user" : "owner",
      });
      if (result.action !== "revoke") throw new Error("CONNECTION_FAILED");
    },
    [manage, serverId],
  );

  const link = invitation
    ? shareableInvitationLink(ownerInvitationLink(JSON.stringify(invitation)))
    : null;
  const openAdd = useCallback(() => setAddOpen(true), []);
  useEffect(() => subscribeAddDeviceRequest(serverId, openAdd), [serverId, openAdd]);
  const closeAdd = useCallback(() => {
    if (!busy) setAddOpen(false);
  }, [busy]);
  const sheetHeader = useMemo(
    () => ({
      title: t("deviceList.add.title"),
      subtitle: <Text style={styles.hint}>{hostLabel}</Text>,
    }),
    [hostLabel, t],
  );
  const copyLink = useCallback(() => {
    if (!link) return;
    void run(async (publish) => {
      await Clipboard.setStringAsync(link);
      publish(() => setMessage(t("deviceList.add.linkCopied")));
    });
  }, [link, run, t]);
  const status = message ? (
    <Text accessibilityRole="alert" style={messageIsError ? styles.error : styles.hint}>
      {message}
    </Text>
  ) : null;
  return (
    <View testID="remote-owner-device-access" style={styles.container}>
      <AdaptiveModalSheet
        visible={addOpen && visible}
        onClose={closeAdd}
        header={sheetHeader}
        testID="pair-device-add-sheet"
      >
        <View style={styles.container}>
          <Text style={styles.heading}>{t("deviceList.add.stepAccess")}</Text>
          {invitationPermissionsSupported ? (
            <PairingPermissions
              available={availablePermissions}
              selected={effectivePermissions}
              disabled={busy}
              onChange={changePermissions}
            />
          ) : null}
          <RelayLinkPlanNotice serverId={serverId} />
          <OwnerDeviceInvitationForm
            label={label}
            onLabel={setLabel}
            busy={busy}
            issued={!!invitation}
            onApprove={approveOwner}
            disabled={ownerFormState.disabled}
            description={ownerFormState.description}
          />
          {invitation && link ? (
            <View style={styles.container}>
              <OwnerInvitationQr invitation={JSON.stringify(invitation)} />
              <Text style={styles.heading}>{t("deviceList.add.linkTitle")}</Text>
              <Text selectable style={styles.text}>
                {t("deviceList.add.code", { code: invitation.code })}
              </Text>
              <Text style={styles.hint}>{t("deviceList.add.linkOnce")}</Text>
              <FormTextInput
                accessibilityLabel={t("deviceList.add.linkTitle")}
                initialValue={link}
                readOnly
                selectTextOnFocus
                style={styles.input}
              />
              <Button disabled={busy} onPress={copyLink}>
                {t("deviceList.add.copyLink")}
              </Button>
            </View>
          ) : null}
          {status}
        </View>
      </AdaptiveModalSheet>
      {!addOpen ? status : null}
      <AccessManagement
        entries={entries}
        targets={noTargets}
        busy={busy}
        run={run}
        refresh={refresh}
        revoke={revoke}
        setToggles={permissionActions.toggles ? setDeviceToggles : undefined}
        setPermissions={permissionActions.permissions ? setDevicePermissions : undefined}
        loadState={loadState}
        refreshing={refreshing}
        onRefresh={refreshPressed}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[3] },
  text: { color: theme.colors.foreground },
  heading: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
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
