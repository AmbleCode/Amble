import { subscribeAddDeviceRequest, useAddSheetClosed } from "./add-device-request";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { OwnerInvitationQr } from "@/features/remote-routes/remote-access/owner-invitation-qr";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import type { OwnerInvitation, OwnerManagementResponse } from "@getpaseo/protocol/remote-access";
import { useHosts } from "@/runtime/host-runtime";
import { describeConnectionFailure } from "@/utils/connection-failure";
import { updateSavedPairings } from "@/features/pairing/client-identity/ui";
import { AccessManagement, type RunAccessAction } from "./access-management";
import { OwnerDeviceInvitationForm, PairedDevicesHeader } from "./access-overview";
import { PermissionGroupPicker } from "./permission-group-picker";
import { allPermissionGroupIds, permissionsForGroups } from "./permission-groups";
import type { PairedEntry, UserTarget } from "./batch-access";
import type { DevicePermissionGroupId } from "@getpaseo/protocol/remote-access";
import { managePairedOwnerHost } from "./owner-host-manager";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import { usePanelVisible } from "@/components/settings/panel-visibility";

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
          permissions: item.permissions,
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

function managementFailure(error: unknown, hostLabel: string): string {
  const failure = describeConnectionFailure(error instanceof Error ? error.message : error);
  switch (failure?.code) {
    case "OWNER_ACCOUNT_DENIED":
      return `${hostLabel} requires a saved Full Access connection to manage devices. Check it before retrying. (OWNER_ACCOUNT_DENIED)`;
    case "OWNER_LOCAL_APPROVAL_REQUIRED":
      return `Open ${hostLabel} from the trusted Amble desktop window to manage its devices. (OWNER_LOCAL_APPROVAL_REQUIRED)`;
    case "OWNER_CONNECTION_UNAVAILABLE":
    case "OWNER_CONNECTION_CLOSED":
    case "PREVIEW_TRANSPORT_DISCONNECTED":
    case "PREVIEW_CONNECTION_TIMEOUT":
      return `${hostLabel} did not answer device management. Check that it is online, then retry. (${failure.code})`;
    case "OWNER_ACCOUNT_TIMEOUT":
      return `The account service did not answer while managing ${hostLabel}. Retry after checking your connection. (OWNER_ACCOUNT_TIMEOUT)`;
    default:
      return `${hostLabel} could not complete device management. Check its connection and Full Access before retrying. (CONNECTION_FAILED)`;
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
  const manage = managePairedOwnerHost;
  const visible = usePanelVisible();
  const hosts = useHosts();
  const hostLabel =
    hosts.find((host) => host.serverId === serverId)?.label?.trim() || "The selected computer";
  const generation = useRef(0);
  const refreshSequence = useRef(0);
  const inFlight = useRef(false);
  const [entries, setEntries] = useState<PairedEntry[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "failed">("loading");
  const [label, setLabel] = useState("");
  const [ownerGroups, setOwnerGroups] = useState<DevicePermissionGroupId[]>(allPermissionGroupIds);
  const [addOpen, setAddOpen] = useState(openAddOnMount);
  useAddSheetClosed(addOpen, onAddClosed);
  const [invitation, setInvitation] = useState<OwnerInvitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);

  const refresh = useCallback(async () => {
    const current = generation.current;
    const sequence = ++refreshSequence.current;
    const result = await manage({
      serverId,
      action: "list",
      includePairingFacts: true,
      includePermissions: true,
    });
    if (generation.current !== current || refreshSequence.current !== sequence) return;
    if (result.action !== "list" || result.serverId !== serverId)
      throw new Error("CONNECTION_FAILED");
    setEntries(listedEntries(result).filter((entry) => includeUsers || entry.kind !== "user"));
    setLoadState("loaded");
  }, [includeUsers, manage, serverId]);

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
      setMessage(managementFailure(error, hostLabel));
    });
    return () => {
      active = false;
    };
  }, [hostLabel, refresh, visible]);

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
          setMessage(managementFailure(error, hostLabel));
        });
      } finally {
        inFlight.current = false;
        publish(() => setBusy(false));
      }
    },
    [hostLabel],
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
              ? `Devices and apps refreshed. ${warning}`
              : "Devices, apps and saved pairings refreshed.",
          );
        });
      } finally {
        publish(() => setRefreshing(false));
      }
    });
  }, [refresh, run]);

  const approveOwner = useCallback(() => {
    const permissions = permissionsForGroups(ownerGroups);
    if (!permissions.length) {
      setMessageIsError(false);
      setMessage("Select at least one permission group.");
      return;
    }
    void run(async (publish) => {
      const result = await manage({
        serverId,
        action: "approve",
        label: label.trim(),
        permissions,
      });
      if (result.action !== "approve" || result.invitation.offer.serverId !== serverId)
        throw new Error("CONNECTION_FAILED");
      publish(() => {
        setInvitation(result.invitation);
        setMessage("Pairing code ready. Use it once within five minutes.");
      });
    });
  }, [label, manage, ownerGroups, run, serverId]);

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

  const setPermissions = useCallback(
    async (input: { principalId: string; permissions: string[] }) => {
      const result = await manage({ serverId, action: "set-permissions", ...input });
      if (result.action !== "set-permissions") throw new Error("CONNECTION_FAILED");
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
    () => ({ title: "Add a device", subtitle: <Text style={styles.hint}>{hostLabel}</Text> }),
    [hostLabel],
  );
  const copyLink = useCallback(() => {
    if (!link) return;
    void run(async (publish) => {
      await Clipboard.setStringAsync(link);
      publish(() => setMessage("Pairing link copied."));
    });
  }, [link, run]);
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
          <Text style={styles.heading}>1 · Owner device — choose permissions</Text>
          <OwnerDeviceInvitationForm
            label={label}
            onLabel={setLabel}
            busy={busy}
            issued={!!invitation}
            onApprove={approveOwner}
            permissionSelection={
              <PermissionGroupPicker
                selected={ownerGroups}
                disabled={busy}
                onChange={setOwnerGroups}
                testIDPrefix="owner-permission-group"
              />
            }
          />
          {invitation && link ? (
            <View style={styles.container}>
              <OwnerInvitationQr invitation={JSON.stringify(invitation)} />
              <Text style={styles.heading}>Pairing link</Text>
              <Text selectable style={styles.text}>
                Pairing code: {invitation.code}
              </Text>
              <Text style={styles.hint}>Use this link once within five minutes.</Text>
              <EditingTextInput
                accessibilityLabel="Pairing link"
                initialValue={link}
                editable={false}
                selectTextOnFocus
                style={styles.input}
              />
              <Button disabled={busy} onPress={copyLink}>
                Copy pairing link
              </Button>
            </View>
          ) : null}
          {status}
        </View>
      </AdaptiveModalSheet>
      {!addOpen ? status : null}
      <PairedDevicesHeader busy={busy} refreshing={refreshing} onRefresh={refreshPressed} />
      {loadState === "loaded" ? (
        <AccessManagement
          entries={entries}
          targets={noTargets}
          busy={busy}
          run={run}
          refresh={refresh}
          revoke={revoke}
          setPermissions={setPermissions}
        />
      ) : null}
      {loadState === "loading" ? <Text style={styles.hint}>Loading paired devices…</Text> : null}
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
