import { useEffect, useMemo, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import * as Clipboard from "expo-clipboard";
import { View } from "react-native";
import type { WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { formatShareTime, isLive } from "@/features/conversations/workspace-share/model";
import {
  sharesChanged,
  useOwnerShares,
} from "@/features/conversations/workspace-share/use-owner-shares";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeClient, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  buildHostAgentDetailRoute,
  buildHostWorkspaceRoute,
  buildSettingsHostSectionRoute,
} from "@/utils/host-routes";
import type { ClientPreviewBridge } from "./contracts";
import { getClientPreviewBridge } from "./platform";
import { readSharedAccess } from "./shared-inventory-access";
import {
  SharedInventoryNotice,
  SharedInventoryRow,
  type SharedKind,
  type SharedRowAction,
} from "./shared-inventory-row";
import { teamInvitationLink } from "./team-invitation";

type Teams = Awaited<ReturnType<NonNullable<ClientPreviewBridge["teamList"]>>>["teams"];
type Access = Awaited<ReturnType<typeof readSharedAccess>> & { teams: Teams };
type AccessLoad = () => Promise<Access>;
type HostClient = ReturnType<typeof useHostRuntimeClient>;

interface OutgoingRow {
  id: string;
  kind: SharedKind;
  title: string;
  metadata: string[];
  href?: Href;
  revoke?(): Promise<unknown>;
  copy?(): Promise<void>;
  deviceLabel?: string;
}

export function SharedOutgoing() {
  const { t } = useTranslation();
  const hosts = useHosts();
  const localId = useLocalDaemonServerId();
  if (!hosts.length) return null;
  return (
    <SettingsSection title={t("sharedInventory.outgoing")} flush testID="shared-outgoing">
      {hosts.map(({ serverId, label }) => (
        <SharedHost key={serverId} serverId={serverId} label={label} local={serverId === localId} />
      ))}
    </SettingsSection>
  );
}

function useAccessSnapshot(load: AccessLoad | null) {
  const [snapshot, setSnapshot] = useState<{ load: AccessLoad; value?: Access; failed?: true }>();
  const [revision, setRevision] = useState(0);
  const current = load && snapshot?.load === load ? snapshot : undefined;
  useEffect(() => {
    if (!load) return;
    let currentRequest = true;
    async function read() {
      try {
        const value = await load!();
        if (currentRequest) setSnapshot({ load: load!, value });
      } catch {
        if (currentRequest) setSnapshot({ load: load!, failed: true });
      }
    }
    void read();
    return () => {
      currentRequest = false;
    };
  }, [load, revision]);
  function refresh() {
    if (current?.failed) setSnapshot(undefined);
    setRevision((count) => count + 1);
  }
  return {
    value: current?.value,
    loading: Boolean(load && !current),
    failed: Boolean(current?.failed || current?.value?.partial),
    refresh,
  };
}

function useHostAccess(serverId: string, local: boolean) {
  const focused = useIsFocused();
  const panelActive = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId);
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const canChat =
    info?.permissions?.includes("daemon.manage") === true && info.features?.workspaceShare === true;
  const canManage = info?.permissions?.includes("access.manage") === true;
  const canPreview = canManage && info?.features?.previewAccessManagement === true;
  const canReadItems = canManage && info?.features?.sharedContent === true;
  const bridge = local ? getClientPreviewBridge() : undefined;
  const active = focused && panelActive && connected;
  const load = useMemo(
    () => previewLoader({ active, client, canPreview, canReadItems, bridge }),
    [active, bridge, canPreview, canReadItems, client],
  );
  const remove = useMemo(() => {
    if (canPreview && client) return (id: string) => client.revokePreviewAccess({ deviceId: id });
    if (bridge) return (id: string) => bridge.revoke({ deviceId: id });
    return undefined;
  }, [bridge, canPreview, client]);
  const scope = useMemo(
    () => ({ active, client, remove, canChat }),
    [active, client, remove, canChat],
  );
  return {
    connected,
    info,
    client,
    canChat,
    canPreview: Boolean(load),
    bridge,
    remove,
    scope,
    load,
  };
}

function previewLoader({
  active,
  client,
  bridge,
  canPreview,
  canReadItems,
}: {
  active: boolean;
  client: HostClient;
  bridge?: ClientPreviewBridge;
  canPreview: boolean;
  canReadItems: boolean;
}): AccessLoad | null {
  if (!active) return null;
  const read =
    canPreview && client
      ? () => client.getPreviewAccessState()
      : bridge
        ? () => bridge.hostState()
        : null;
  if (!read) return null;
  const list =
    canReadItems && client ? (id: string) => client.getPreviewSharedContent(id) : undefined;
  return async () => {
    const [grants, teams] = await Promise.allSettled([
      read().then((state) => readSharedAccess(state, list)),
      bridge?.teamList?.(),
    ]);
    if (grants.status === "rejected" && (!bridge?.teamList || teams.status === "rejected")) {
      throw grants.reason;
    }
    return {
      rows: grants.status === "fulfilled" ? grants.value.rows : [],
      teams: teams.status === "fulfilled" ? (teams.value?.teams ?? []) : [],
      partial: teams.status === "rejected" || grants.status === "rejected" || grants.value.partial,
    };
  };
}

function chatRows(
  shares: readonly WorkspaceShareSummary[],
  now: number,
  client: HostClient,
  serverId: string,
  t: TFunction,
  time: (at: number) => string,
): OutgoingRow[] {
  if (!client) return [];
  return shares
    .filter((share) => isLive(share) && share.expiresAt > now)
    .map((share) => ({
      id: `chat:${share.id}`,
      kind: "chat",
      title: share.title,
      metadata: [
        t("sharedChat.accessLink"),
        t(share.mode === "view" ? "sharedInventory.viewOnly" : "sharedInventory.canSend"),
        t("sharedInventory.sharedOn", { time: time(share.createdAt) }),
        t("sharedChat.endsAt", { time: time(share.expiresAt) }),
      ],
      href: buildHostAgentDetailRoute(serverId, share.agentId, share.workspaceId) as Href,
      revoke: () => client.revokeWorkspaceShare(share.id),
    }));
}

function grantRows(
  access: Access | undefined,
  remove: ((id: string) => Promise<unknown>) | undefined,
  serverId: string,
  t: TFunction,
  time: (at: number) => string,
): OutgoingRow[] {
  return (access?.rows ?? []).map(({ device, kind, title, knownWorkspace }) => ({
    id: `grant:${device.id}`,
    kind,
    title: title || t("sharedInventory.unlabeled"),
    metadata: [
      device.label,
      device.pairedAt === undefined
        ? ""
        : t("sharedInventory.deviceSince", { time: time(device.pairedAt) }),
    ],
    href: knownWorkspace
      ? (buildHostWorkspaceRoute(serverId, device.workspaceId) as Href)
      : undefined,
    revoke: remove ? () => remove(device.id) : undefined,
    deviceLabel: device.label,
  }));
}

function teamCopy(bridge: ClientPreviewBridge | undefined, team: Teams[number]) {
  const expiresAt = team.invitationExpiresAt;
  if (!bridge?.teamInvitation || !team.invitationActive || !expiresAt || expiresAt <= Date.now())
    return;
  return async () => {
    if (expiresAt <= Date.now()) throw new Error("TEAM_INVITE_EXPIRED");
    const invitation = await bridge.teamInvitation!({ teamId: team.id });
    await Clipboard.setStringAsync(shareableInvitationLink(teamInvitationLink(invitation)));
  };
}

function teamRows(
  access: Access | undefined,
  bridge: ClientPreviewBridge | undefined,
  management: Href,
  t: TFunction,
  time: (at: number) => string,
): OutgoingRow[] {
  return (access?.teams ?? []).map((team) => ({
    id: `team:${team.id}`,
    kind: "team",
    title: team.name,
    metadata: [
      t("sharedInventory.teamMembers", { count: team.memberCount }),
      team.invitationActive && team.invitationExpiresAt
        ? t("sharedInventory.inviteExpires", { time: time(team.invitationExpiresAt) })
        : "",
    ],
    href: management,
    copy: teamCopy(bridge, team),
    revoke: bridge?.teamDelete
      ? async () => {
          const result = await bridge.teamDelete!({ teamId: team.id });
          if (!result.ok) throw new Error("TEAM_DELETE_FAILED");
        }
      : undefined,
  }));
}

function useOutgoingActions(scope: object, onStop: (row: OutgoingRow) => void) {
  const { t } = useTranslation();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [status, setStatus] = useState<"stopError" | "copyError" | "copied" | null>(null);
  const [stopped, setStopped] = useState<ReadonlySet<string>>(() => new Set());
  const pending = useRef(false);
  const lifetime = useRef({ currentScope: false });
  useEffect(() => {
    const view = { currentScope: true };
    lifetime.current = view;
    setBusyId(null);
    setStatus(null);
    return () => {
      view.currentScope = false;
    };
  }, [scope]);

  async function run(
    row: OutgoingRow,
    type: "stop" | "copy",
    act: (valid: () => boolean) => Promise<boolean>,
  ) {
    if (pending.current || !lifetime.current.currentScope) return;
    pending.current = true;
    const view = lifetime.current;
    setBusyId(row.id);
    setStatus(null);
    try {
      const done = await act(() => view.currentScope);
      if (!done || !view.currentScope) return;
      if (type === "copy") setStatus("copied");
      else {
        setStopped((previous) => new Set([...previous, row.id]));
        onStop(row);
      }
    } catch {
      if (view.currentScope) setStatus(type === "copy" ? "copyError" : "stopError");
    } finally {
      pending.current = false;
      if (view.currentScope) setBusyId(null);
    }
  }

  function menu(row: OutgoingRow): SharedRowAction[] {
    const { copy, revoke } = row;
    const actions: SharedRowAction[] = [];
    if (copy)
      actions.push({
        label: t("sharedChat.copy"),
        run: () =>
          void run(row, "copy", async () => {
            await copy();
            return true;
          }),
      });
    if (revoke)
      actions.push({
        label: t("sharedInventory.stop"),
        destructive: true,
        run: () =>
          void run(row, "stop", async (valid) => {
            const confirmed = await confirmDialog({
              title: t("sharedInventory.stopTitle", { title: row.title }),
              message:
                row.deviceLabel !== undefined
                  ? t("sharedInventory.stopDeviceDetail", { device: row.deviceLabel })
                  : t(
                      row.kind === "team"
                        ? "sharedInventory.stopTeamDetail"
                        : "sharedInventory.stopChatDetail",
                    ),
              confirmLabel: t("sharedInventory.stop"),
              cancelLabel: t("common.actions.cancel"),
              destructive: true,
            });
            if (!confirmed || !valid()) return false;
            await revoke();
            return true;
          }),
      });
    return actions;
  }
  return { stopped, busyId, status, menu };
}

function hostInventoryNotice(
  t: TFunction,
  {
    connected,
    loading,
    failed,
    hasRows,
    openSettings,
    refresh,
  }: {
    connected: boolean;
    loading: boolean;
    failed: boolean;
    hasRows: boolean;
    openSettings(): void;
    refresh(): void;
  },
) {
  if (!connected)
    return (
      <SharedInventoryNotice
        title={t("sharedInventory.offline")}
        action={{ label: t("sharedInventory.openComputerSettings"), run: openSettings }}
      />
    );
  if (failed)
    return (
      <SharedInventoryNotice
        title={t("sharedInventory.outgoingError")}
        error
        action={{ label: t("sharedChat.retry"), run: refresh }}
      />
    );
  if (loading)
    return <SharedInventoryNotice title={t("sharedInventory.outgoingLoading")} loading />;
  if (!hasRows) return <SharedInventoryNotice title={t("sharedInventory.outgoingEmpty")} />;
  return null;
}

function SharedHost({
  serverId,
  label,
  local,
}: {
  serverId: string;
  label: string;
  local: boolean;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const host = useHostAccess(serverId, local);
  const { refresh: refreshChats, ...chats } = useOwnerShares(
    serverId,
    host.scope.active && host.canChat,
  );
  const access = useAccessSnapshot(host.load);
  const actions = useOutgoingActions(host.scope, (row) => {
    if (row.kind === "chat") sharesChanged(serverId);
    else access.refresh();
  });
  const management = buildSettingsHostSectionRoute(serverId, "devices") as Href;
  const openSettings = () => router.push(management);
  const time = (at: number) => formatShareTime(at, i18n.language);
  const rows = host.connected
    ? [
        ...chatRows(chats.shares, chats.now, host.canChat ? host.client : null, serverId, t, time),
        ...grantRows(access.value, host.remove, serverId, t, time),
        ...teamRows(access.value, host.bridge, management, t, time),
      ].filter((row) => !actions.stopped.has(row.id))
    : [];
  if (host.connected && host.info && !host.canChat && !host.canPreview) return null;

  const loading = !host.info || (host.canChat && !chats.loaded) || access.loading;
  const failed = Boolean(chats.error || access.failed);
  const notice = hostInventoryNotice(t, {
    connected: host.connected,
    loading,
    failed,
    hasRows: rows.length > 0,
    openSettings,
    refresh: () => {
      access.refresh();
      void refreshChats();
    },
  });
  return (
    <SettingsSection title={label} flush>
      <SettingsCard>
        {rows.map((row) => {
          const { href } = row;
          return (
            <SharedInventoryRow
              key={row.id}
              kind={row.kind}
              title={row.title}
              metadata={row.metadata}
              busy={actions.busyId === row.id}
              open={
                href ? { label: t("sharedChat.open"), run: () => router.push(href) } : undefined
              }
              actions={actions.menu(row)}
              testID={`shared-outgoing-${row.id}`}
            />
          );
        })}
        {notice}
        {actions.status ? (
          <SharedInventoryNotice
            title={t(`sharedInventory.${actions.status}`)}
            error={actions.status !== "copied"}
          />
        ) : null}
      </SettingsCard>
      {host.canPreview ? (
        <View style={{ alignItems: "flex-start" }}>
          <Button variant="ghost" onPress={openSettings}>
            {t("sharedInventory.manage")}
          </Button>
        </View>
      ) : null}
    </SettingsSection>
  );
}
