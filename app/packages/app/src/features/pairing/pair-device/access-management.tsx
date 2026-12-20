import { ChevronRight, RefreshCw } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import * as Clipboard from "expo-clipboard";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { AccessReviewGrants } from "./access-review-grants";
import { EditDeviceTogglesSheet } from "./device-toggles";
import { sessionsOfPrincipal, useDeviceListPage } from "./device-list-context";
import { AccessCheckbox, PairedDeviceRow } from "./paired-device-row";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import type { DaemonSessionSummary } from "@getpaseo/protocol/daemon-clients";
import type { DeviceToggle } from "@getpaseo/protocol/remote-access";
import { TeamDrawer, type TeamDrawerMember, type TeamDrawerTeam } from "./team-drawer";
import { formatTeamInviteExpiry } from "@/features/mobile-viewer/client-preview/team-invitation";
import { useIsCompactFormFactor } from "@/constants/layout";

export interface TeamListEntry {
  id: string;
  label: string;
  memberCount: number;
  expiresAt: number;
  targets: { workspaceId: string; scriptName: string }[];
  invitationActive: boolean;
}

export interface TeamBanEntry {
  publicKey: string;
  label: string;
  scope: "team" | "host";
  teamId?: string;
}
import {
  applyAccessBatch,
  entryKey,
  pairedLabel,
  targetKey,
  type AccessReplacement,
  type AccessResult,
  type PairedEntry,
  type UserTarget,
} from "./batch-access";

type LimitedEntry = PairedEntry & { kind: "owner"; toggles: string[] };
const isLimited = (entry: PairedEntry): entry is LimitedEntry =>
  entry.kind === "owner" && !!entry.toggles;

export type RunAccessAction = (
  action: (publish: (update: () => void) => void, isCurrent: () => boolean) => Promise<void>,
) => Promise<void>;

interface AccessManagementProps {
  entries: PairedEntry[];
  targets: UserTarget[];
  busy: boolean;
  run: RunAccessAction;
  refresh: () => Promise<unknown>;
  revoke: (entry: PairedEntry) => Promise<unknown>;
  invite?: (entry: PairedEntry, target?: UserTarget) => Promise<string>;
  /** Present when the computer can change what a limited device does. */
  setToggles?: (principalId: string, toggles: DeviceToggle[]) => Promise<unknown>;
  /** Present when the computer can change what a paired Owner device holds. */
  setPermissions?: (
    principalId: string,
    permissions: string[],
    connectedAccounts?: boolean,
  ) => Promise<unknown>;
  teams?: TeamListEntry[];
  loadTeamMembers?: (teamId: string) => Promise<TeamDrawerMember[]>;
  loadTeamBans?: (teamId: string) => Promise<TeamBanEntry[]>;
  kickTeamMembers?: (teamId: string, deviceIds: string[]) => Promise<void>;
  banTeamMembers?: (teamId: string, deviceIds: string[]) => Promise<void>;
  unbanTeamBans?: (input: { teamId?: string; publicKey: string }) => Promise<void>;
  deleteTeam?: (teamId: string) => Promise<void>;
  createTeamLink?: (teamId: string, name: string) => void;
  /** Until the records are loaded, their absence says nothing about who is paired. */
  loadState?: "loading" | "loaded" | "failed";
  refreshing?: boolean;
  onRefresh?: () => void;
}

function useAccessManagement({
  entries,
  targets,
  busy,
  run,
  refresh,
  revoke,
  invite,
  setToggles,
  setPermissions,
}: AccessManagementProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<LimitedEntry | null>(null);
  const closeEditing = useCallback(() => setEditing(null), []);
  const saveToggles = useCallback(
    (id: string, toggles: DeviceToggle[]) => {
      if (!setToggles) return;
      void run(async () => {
        await setToggles(id, toggles);
        setEditing(null);
        await refresh();
      });
    },
    [setToggles, run, refresh],
  );
  const savePermissions = useCallback(
    async (id: string, permissions: string[], connectedAccounts?: boolean) => {
      let saved = false;
      await run(async () => {
        await setPermissions?.(id, permissions, connectedAccounts);
        saved = true;
        await refresh();
      });
      return saved;
    },
    [setPermissions, run, refresh],
  );
  const [review, setReview] = useState<{
    kind: "revoke" | "change";
    entries: PairedEntry[];
  } | null>(null);
  const [replacement, setReplacement] = useState<AccessReplacement | null>(null);
  const [results, setResults] = useState<AccessResult[] | null>(null);
  const [message, setMessage] = useState("");
  const selectable = entries.filter((entry) => !entry.self);
  const chosen = selectable.filter((entry) => selected.includes(entryKey(entry)));
  useEffect(() => {
    const keys = new Set(entries.filter((entry) => !entry.self).map(entryKey));
    setSelected((previous) => previous.filter((key) => keys.has(key)));
  }, [entries]);
  const toggle = useCallback((key: string) => {
    setSelected((previous) =>
      previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key],
    );
  }, []);
  const selectAll = useCallback(() => {
    setSelected((previous) =>
      entries.filter((entry) => !entry.self).every((entry) => previous.includes(entryKey(entry)))
        ? []
        : entries.filter((entry) => !entry.self).map(entryKey),
    );
  }, [entries]);
  const openReview = useCallback((kind: "revoke" | "change", selection: PairedEntry[]) => {
    setReview({ kind, entries: selection });
    setReplacement(null);
    setResults(null);
    setMessage("");
  }, []);
  const revokeSelected = useCallback(() => openReview("revoke", chosen), [openReview, chosen]);
  const changeSelected = useCallback(() => openReview("change", chosen), [openReview, chosen]);
  const revokeOne = useCallback(
    (entry: PairedEntry) => openReview("revoke", [entry]),
    [openReview],
  );
  const changeOne = useCallback(
    (entry: PairedEntry) => openReview("change", [entry]),
    [openReview],
  );
  const [selecting, setSelecting] = useState(false);
  const toggleSelecting = useCallback(() => {
    setSelected([]);
    setSelecting((previous) => !previous);
  }, []);
  const editOne = useCallback((entry: PairedEntry) => {
    if (isLimited(entry)) setEditing(entry);
  }, []);
  const close = useCallback(() => {
    if (!busy) setReview(null);
  }, [busy]);
  const selectOwner = useCallback(() => setReplacement({ kind: "owner" }), []);
  const selectUser = useCallback(() => setReplacement({ kind: "user", targets: [] }), []);
  const toggleTarget = useCallback(
    (key: string) => {
      setReplacement((previous) => {
        if (previous?.kind !== "user") return previous;
        const target = targets.find((item) => targetKey(item) === key);
        if (!target) return previous;
        return {
          kind: "user",
          targets: previous.targets.some((item) => targetKey(item) === key)
            ? previous.targets.filter((item) => targetKey(item) !== key)
            : [...previous.targets, target],
        };
      });
    },
    [targets],
  );
  const apply = useCallback(() => {
    if (
      !review ||
      results ||
      !review.entries.length ||
      (review.kind === "change" && (!replacement || !invite))
    )
      return;
    if (
      review.entries.some(
        (entry) => !entries.some((item) => !item.self && entryKey(item) === entryKey(entry)),
      )
    ) {
      console.warn("[pair-device] PAIR_DEVICE_FAILED: access list changed");
      setMessage(t("deviceList.sheet.listChanged"));
      return;
    }
    if (
      replacement?.kind === "user" &&
      (!replacement.targets.length ||
        replacement.targets.some(
          (target) => !targets.some((item) => targetKey(item) === targetKey(target)),
        ))
    )
      return;
    void run(async (publish, isCurrent) => {
      publish(() => {
        setResults([]);
        setMessage("");
      });
      await applyAccessBatch({
        entries: review.entries,
        replacement,
        revoke,
        invite,
        isCurrent,
        publish: (next) => publish(() => setResults(next)),
        ownerTitle: t("deviceList.sheet.fullAccess"),
      });
      if (!isCurrent()) return;
      publish(() => setSelected([]));
      try {
        await refresh();
      } catch {
        console.warn("[pair-device] PAIR_DEVICE_FAILED: list did not refresh");
        publish(() => setMessage(t("deviceList.sheet.refreshFailed")));
      }
    });
  }, [review, results, replacement, entries, targets, run, revoke, invite, refresh, t]);
  const copy = useCallback(
    (link: string) => {
      void run(async (publish) => {
        await Clipboard.setStringAsync(link);
        publish(() => setMessage(t("deviceList.sheet.linkCopied")));
      });
    },
    [run, t],
  );
  const header = useMemo(
    () => ({
      title: t(
        review?.kind === "change" ? "deviceList.changePermissions" : "deviceList.sheet.revokeTitle",
      ),
    }),
    [review?.kind, t],
  );
  const invitations =
    (review?.entries.length ?? 0) * (replacement?.kind === "user" ? replacement.targets.length : 1);
  const canApply =
    !busy &&
    !results &&
    (review?.kind === "revoke" || (!!replacement && invitations > 0 && invitations <= 32));
  return {
    selected,
    review,
    replacement,
    results,
    message,
    chosen,
    selectable,
    toggle,
    selectAll,
    revokeSelected,
    changeSelected,
    revokeOne,
    changeOne,
    selecting: selecting && selectable.length > 0,
    toggleSelecting,
    editOne,
    close,
    selectOwner,
    selectUser,
    toggleTarget,
    apply,
    copy,
    header,
    invitations,
    canApply,
    editing,
    closeEditing,
    saveToggles,
    savePermissions,
  };
}

interface TeamDrawerScope {
  teamId: string;
  members: AccessManagementProps["loadTeamMembers"];
  bans: AccessManagementProps["loadTeamBans"];
}

/** A drawer opening, not just its team ID, owns reads and delayed actions. */
function useTeamDrawer(props: AccessManagementProps) {
  const {
    loadTeamMembers,
    loadTeamBans,
    run,
    refresh,
    busy,
    kickTeamMembers,
    banTeamMembers,
    unbanTeamBans,
    deleteTeam,
  } = props;
  const [scope, setScope] = useState<TeamDrawerScope | null>(null);
  const [drawerMembers, setDrawerMembers] = useState<TeamDrawerMember[]>([]);
  const [drawerBans, setDrawerBans] = useState<TeamBanEntry[]>([]);
  const currentScope = useRef<TeamDrawerScope | null>(null);
  const request = useRef(0);
  const mounted = useRef(true);
  const loaders = useRef({ members: loadTeamMembers, bans: loadTeamBans });
  loaders.current = { members: loadTeamMembers, bans: loadTeamBans };
  const isCurrentScope = useCallback(
    (candidate: TeamDrawerScope | null): boolean =>
      mounted.current &&
      candidate !== null &&
      currentScope.current === candidate &&
      loaders.current.members === candidate.members &&
      loaders.current.bans === candidate.bans,
    [],
  );
  const closeTeamDrawer = useCallback(() => {
    currentScope.current = null;
    request.current++;
    setScope(null);
    setDrawerMembers([]);
    setDrawerBans([]);
  }, []);
  const loadDrawer = useCallback(
    async (candidate: TeamDrawerScope, ownerCurrent: () => boolean = () => true) => {
      const sequence = ++request.current;
      const current = () =>
        ownerCurrent() && isCurrentScope(candidate) && request.current === sequence;
      try {
        const members = (await candidate.members?.(candidate.teamId)) ?? [];
        if (current()) setDrawerMembers(members);
      } catch {
        if (current()) setDrawerMembers([]);
      }
      if (!current()) return;
      try {
        const bans = (await candidate.bans?.(candidate.teamId)) ?? [];
        if (current()) setDrawerBans(bans);
      } catch {
        if (current()) setDrawerBans([]);
      }
    },
    [isCurrentScope],
  );
  const openTeamDrawer = useCallback(
    (teamId: string) => {
      const next = { teamId, members: loadTeamMembers, bans: loadTeamBans };
      currentScope.current = next;
      setScope(next);
      setDrawerMembers([]);
      setDrawerBans([]);
      void loadDrawer(next);
    },
    [loadTeamMembers, loadTeamBans, loadDrawer],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      currentScope.current = null;
    };
  }, []);
  useEffect(() => {
    const previous = currentScope.current;
    if (previous && !isCurrentScope(previous)) openTeamDrawer(previous.teamId);
  }, [loadTeamMembers, loadTeamBans, isCurrentScope, openTeamDrawer]);
  useEffect(() => {
    if (scope && !props.teams?.some((team) => team.id === scope.teamId)) closeTeamDrawer();
  }, [props.teams, scope, closeTeamDrawer]);

  const runDrawerAction = useCallback(
    (action: (publish: (update: () => void) => void, current: () => boolean) => Promise<void>) => {
      if (busy || !isCurrentScope(scope)) return Promise.resolve();
      return run(async (publish, isCurrent) => {
        const current = () => isCurrent() && isCurrentScope(scope);
        if (current()) await action(publish, current);
      });
    },
    [busy, scope, run, isCurrentScope],
  );
  const reloadAfter = useCallback(
    async (mutation: () => Promise<void> | undefined, current: () => boolean) => {
      await mutation();
      if (!current()) return;
      await refresh();
      if (current() && scope) await loadDrawer(scope, current);
    },
    [refresh, scope, loadDrawer],
  );
  const kickMembers = useCallback(
    (teamId: string, deviceIds: string[]) => {
      if (
        scope?.teamId !== teamId ||
        !deviceIds.every((id) => drawerMembers.some((m) => m.id === id))
      )
        return Promise.resolve();
      return runDrawerAction((_publish, current) =>
        reloadAfter(() => kickTeamMembers?.(teamId, deviceIds), current),
      );
    },
    [scope, drawerMembers, runDrawerAction, reloadAfter, kickTeamMembers],
  );
  const banMembers = useCallback(
    (teamId: string, deviceIds: string[]) => {
      if (
        scope?.teamId !== teamId ||
        !deviceIds.every((id) => drawerMembers.some((m) => m.id === id))
      )
        return Promise.resolve();
      return runDrawerAction((_publish, current) =>
        reloadAfter(() => banTeamMembers?.(teamId, deviceIds), current),
      );
    },
    [scope, drawerMembers, runDrawerAction, reloadAfter, banTeamMembers],
  );
  const unbanOne = useCallback(
    (ban: TeamBanEntry) => {
      if (!drawerBans.includes(ban) || (ban.scope === "team" && ban.teamId !== scope?.teamId))
        return Promise.resolve();
      return runDrawerAction((_publish, current) =>
        reloadAfter(
          () =>
            unbanTeamBans?.({
              ...(ban.scope === "team" ? { teamId: ban.teamId } : {}),
              publicKey: ban.publicKey,
            }),
          current,
        ),
      );
    },
    [drawerBans, scope, runDrawerAction, reloadAfter, unbanTeamBans],
  );
  const removeTeam = useCallback(
    (teamId: string) => {
      if (teamId !== scope?.teamId) return Promise.resolve();
      return runDrawerAction(async (publish, current) => {
        await deleteTeam?.(teamId);
        if (!current()) return;
        await refresh();
        if (current()) publish(closeTeamDrawer);
      });
    },
    [scope, runDrawerAction, deleteTeam, refresh, closeTeamDrawer],
  );
  return {
    openTeamId: scope?.teamId ?? null,
    drawerMembers: isCurrentScope(scope) ? drawerMembers : [],
    drawerBans: isCurrentScope(scope) ? drawerBans : [],
    openTeamDrawer,
    closeTeamDrawer,
    kickMembers,
    banMembers,
    unbanOne,
    removeTeam,
  };
}

export function AccessManagement(props: AccessManagementProps) {
  const model = useAccessManagement(props);
  const { t } = useTranslation();
  const { busy, createTeamLink } = props;
  const { editing, closeEditing, saveToggles, savePermissions } = model;
  const saveEditingPermissions = useCallback(
    async (id: string, permissions: string[], connectedAccounts?: boolean) => {
      const saved = await savePermissions(id, permissions, connectedAccounts);
      if (saved) closeEditing();
    },
    [closeEditing, savePermissions],
  );
  const teams = useMemo(() => props.teams ?? [], [props.teams]);
  const {
    openTeamId,
    drawerMembers,
    drawerBans,
    openTeamDrawer,
    closeTeamDrawer,
    kickMembers,
    banMembers,
    unbanOne,
    removeTeam,
  } = useTeamDrawer(props);
  const openTeam: TeamListEntry | null = useMemo(
    () => teams.find((team) => team.id === openTeamId) ?? null,
    [teams, openTeamId],
  );
  const copyTeamLink = useCallback(
    (team: TeamListEntry) => createTeamLink?.(team.id, team.label),
    [createTeamLink],
  );
  const drawerTeam: TeamDrawerTeam | null = useMemo(
    () =>
      openTeam ? { id: openTeam.id, label: openTeam.label, expiresAt: openTeam.expiresAt } : null,
    [openTeam],
  );
  return (
    <View style={styles.stack}>
      <DeviceList props={props} model={model} />
      {teams.length > 0 ? (
        <View testID="pair-device-teams-list" style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t("deviceList.team.listTitle")}
          </Text>
          <Text style={styles.hint}>
            {t(
              teams.length === 1
                ? "deviceList.team.listSummaryOne"
                : "deviceList.team.listSummaryMany",
              { count: teams.length },
            )}
          </Text>
          {teams.map((team) => (
            <TeamRow
              key={team.id}
              team={team}
              targets={props.targets}
              busy={busy}
              onOpen={openTeamDrawer}
              onCopyLink={copyTeamLink}
            />
          ))}
        </View>
      ) : null}
      <AccessReview model={model} busy={busy} targets={props.targets} />
      {editing ? (
        <EditDeviceTogglesSheet
          key={editing.id}
          device={editing}
          busy={busy}
          onClose={closeEditing}
          onSave={saveToggles}
          heldPermissions={editing.permissions}
          connectedAccounts={editing.connectedAccounts}
          onSavePermissions={props.setPermissions ? saveEditingPermissions : undefined}
        />
      ) : null}
      <TeamDrawer
        team={drawerTeam}
        members={drawerMembers}
        bans={drawerBans}
        busy={busy}
        onClose={closeTeamDrawer}
        onKick={kickMembers}
        onBan={banMembers}
        onUnban={unbanOne}
        onDelete={removeTeam}
      />
    </View>
  );
}

const NO_SESSIONS: readonly DaemonSessionSummary[] = [];

/** The device in use first, then connected, then offline. */
function rank(sessions: readonly DaemonSessionSummary[], self: boolean): number {
  if (self || sessions.some((item) => item.isCurrentSession)) return 0;
  return sessions.length ? 1 : 2;
}

function useDeviceRows(
  props: AccessManagementProps,
  model: ReturnType<typeof useAccessManagement>,
) {
  const page = useDeviceListPage();
  const loadState = props.loadState ?? "loaded";
  const sessions = page?.sessions ?? NO_SESSIONS;
  const paired = (loadState === "loaded" ? props.entries : []).map((entry) => {
    const own = entry.kind === "owner" ? sessionsOfPrincipal(sessions, entry.id) : [];
    return { entry, sessions: own, rank: rank(own, entry.self === true) };
  });
  const claimed = new Set(paired.flatMap((row) => row.sessions.map((item) => item.sessionId)));
  const unclaimed = sessions.filter((item) => !item.servesHostLink && !claimed.has(item.sessionId));
  const pairedRow = (row: (typeof paired)[number]) => (
    <PairedDeviceRow
      key={entryKey(row.entry)}
      entry={row.entry}
      sessions={row.sessions}
      known={page?.known ?? false}
      describeSession={page?.describeSession}
      selecting={model.selecting}
      checked={model.selected.includes(entryKey(row.entry))}
      busy={props.busy}
      toggle={model.toggle}
      revoke={model.revokeOne}
      change={props.invite ? model.changeOne : undefined}
      edit={props.setToggles && isLimited(row.entry) ? model.editOne : undefined}
      savePermissions={props.setPermissions ? model.savePermissions : undefined}
    />
  );
  const rows: React.ReactNode[] = [];
  for (const level of [0, 1, 2]) {
    for (const item of unclaimed)
      if (rank([item], false) === level) rows.push(page?.renderSession(item));
    for (const row of paired) if (row.rank === level) rows.push(pairedRow(row));
  }
  return { page, loadState, rows };
}

function SelectionActions({
  invite,
  busy,
  model,
}: {
  invite: boolean;
  busy: boolean;
  model: ReturnType<typeof useAccessManagement>;
}) {
  const { t } = useTranslation();
  const { selecting, selectable, chosen } = model;
  if (!selecting) return null;
  return (
    <View style={styles.actions}>
      <View style={styles.selectionSummary} testID="pair-device-selection-summary">
        <Button variant="outline" size="sm" disabled={busy} onPress={model.selectAll}>
          {chosen.length === selectable.length
            ? t("deviceList.clearSelection")
            : t("deviceList.selectAll")}
        </Button>
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {t("deviceList.selected", { count: chosen.length })}
        </Text>
      </View>
      <View style={styles.selectionActions} testID="pair-device-selection-actions">
        {invite ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !chosen.length}
            onPress={model.changeSelected}
          >
            {t("deviceList.changePermissions")}
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !chosen.length}
          onPress={model.revokeSelected}
        >
          {t("deviceList.revokeSelected")}
        </Button>
      </View>
    </View>
  );
}

/** The one device list: live sessions and paired records, drawn as the same kind of row. */
function DeviceList({
  props,
  model,
}: {
  props: AccessManagementProps;
  model: ReturnType<typeof useAccessManagement>;
}) {
  const { t } = useTranslation();
  const { busy, refreshing, onRefresh } = props;
  const compact = useIsCompactFormFactor();
  const { page, loadState, rows } = useDeviceRows(props, model);
  const { selecting, toggleSelecting } = model;
  const canSelect = model.selectable.length > 0;
  const trailing = useMemo(
    () => (
      <View style={[styles.selectionActions, styles.headingActions]}>
        {canSelect ? (
          <Button variant="ghost" size="sm" disabled={busy} onPress={toggleSelecting}>
            {selecting ? t("deviceList.done") : t("deviceList.select")}
          </Button>
        ) : null}
        {onRefresh ? (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={RefreshCw}
            loading={refreshing}
            disabled={busy}
            accessibilityLabel={t("deviceList.refresh")}
            onPress={onRefresh}
          >
            {compact ? undefined : t("deviceList.refresh")}
          </Button>
        ) : null}
      </View>
    ),
    [canSelect, busy, toggleSelecting, selecting, t, onRefresh, refreshing, compact],
  );
  return (
    <>
      <SettingsSection title={t("deviceList.title")} trailing={trailing}>
        <SelectionActions invite={!!props.invite} busy={busy} model={model} />
        <SettingsCard testID="pair-device-paired-list">
          {page?.status}
          {rows}
          {loadState === "loading" ? <SettingsRow label={t("deviceList.loading")} /> : null}
          {loadState === "loaded" && !rows.length && !page?.status ? (
            <SettingsRow
              testID="pair-device-empty"
              label={t("deviceList.emptyTitle")}
              hint={t("deviceList.emptyHint")}
            />
          ) : null}
        </SettingsCard>
      </SettingsSection>
      {page?.hosts}
    </>
  );
}

function TeamRow({
  team,
  targets,
  busy,
  onOpen,
  onCopyLink,
}: {
  team: TeamListEntry;
  targets: UserTarget[];
  busy: boolean;
  onOpen: (teamId: string) => void;
  onCopyLink: (team: TeamListEntry) => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(team.id), [onOpen, team.id]);
  const copy = useCallback(() => onCopyLink(team), [onCopyLink, team]);
  const apps = team.targets
    .map(
      (target) =>
        targets.find(
          (item) =>
            item.workspaceId === target.workspaceId && item.scriptName === target.scriptName,
        )?.title ?? target.scriptName,
    )
    .join(", ");
  const members = `${team.memberCount} ${t(
    team.memberCount === 1 ? "deviceList.team.memberOne" : "deviceList.team.memberMany",
  )}`;
  return (
    <View style={styles.teamRow}>
      <PressHighlight
        testID={`pair-device-team-row-${team.id}`}
        accessibilityRole="button"
        accessibilityLabel={t("deviceList.team.rowLabel", {
          name: team.label,
          members,
          apps,
        })}
        disabled={busy}
        onPress={open}
        style={styles.teamOpen}
        highlightStyle={styles.teamOpenPressed}
      >
        <View style={styles.teamLabel}>
          <Text style={styles.label}>{team.label}</Text>
          <Text style={styles.hint}>
            {members} · {apps}
          </Text>
          <Text style={styles.hint}>
            {team.invitationActive
              ? formatTeamInviteExpiry(team.expiresAt)
              : t("deviceList.team.noActiveLink")}
          </Text>
        </View>
        <ChevronRight size={14} color={styles.hint.color} />
      </PressHighlight>
      <Button
        testID={`pair-device-team-link-${team.id}`}
        variant="outline"
        size="sm"
        disabled={busy}
        onPress={copy}
        accessibilityLabel={t(
          team.invitationActive ? "deviceList.team.copyLinkFor" : "deviceList.team.createLinkFor",
          { name: team.label },
        )}
      >
        {t(
          team.invitationActive
            ? "deviceList.team.copyLinkShort"
            : "deviceList.team.createLinkShort",
        )}
      </Button>
    </View>
  );
}

function AccessReview({
  model,
  busy,
  targets,
}: {
  model: ReturnType<typeof useAccessManagement>;
  busy: boolean;
  targets: UserTarget[];
}) {
  const { review, results, message, close, apply, copy, header, canApply } = model;
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const count = review?.entries.length ?? 0;
  const footer = useMemo(
    () => (
      <View style={[styles.reviewActions, compact && styles.reviewActionsCompact]}>
        <Button
          variant="outline"
          disabled={busy}
          onPress={close}
          style={compact && styles.reviewButtonCompact}
        >
          {t(results ? "deviceList.done" : "deviceList.sheet.cancel")}
        </Button>
        {!results ? (
          <Button
            disabled={!canApply}
            variant="destructive"
            onPress={apply}
            style={compact && styles.reviewButtonCompact}
          >
            {revokeActionLabel(review?.kind, count, t)}
          </Button>
        ) : null}
      </View>
    ),
    [compact, results, busy, close, canApply, apply, review?.kind, count, t],
  );
  return (
    <AdaptiveModalSheet
      header={header}
      visible={!!review}
      onClose={close}
      testID="pair-device-access-review"
      footerContainerStyle={styles.reviewFooter}
      footer={footer}
    >
      <View style={styles.reviewContent}>
        {!results && review?.kind === "revoke" ? (
          <Alert
            variant="warning"
            title={t("deviceList.sheet.endTitle")}
            description={t("deviceList.sheet.endBody")}
          />
        ) : null}
        {!results && review ? <AccessReviewGrants entries={review.entries} /> : null}
        {!results && review?.kind === "change" ? (
          <ReplacementChoices model={model} targets={targets} busy={busy} />
        ) : null}
        {results ? (
          <>
            <Text style={styles.text} accessibilityLiveRegion="polite">
              {t(busy ? "deviceList.sheet.updating" : "deviceList.sheet.finished")}{" "}
              {t("deviceList.sheet.revokedCount", {
                revoked: results.filter((result) => result.revoked).length,
                total: review?.entries.length,
              })}
            </Text>
            <AccessResults results={results} busy={busy} copy={copy} />
            {review?.kind === "change" ? (
              <Text style={styles.hint}>{t("deviceList.sheet.shareNew")}</Text>
            ) : null}
          </>
        ) : null}
        {message ? (
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function revokeActionLabel(kind: "revoke" | "change" | undefined, count: number, t: TFunction) {
  if (kind === "change") return t("deviceList.sheet.revokeAndInvite");
  if (count === 1) return t("deviceList.sheet.revokeOne");
  return t("deviceList.sheet.revokeMany", { count });
}

function ReplacementChoices({
  model,
  targets,
  busy,
}: {
  model: ReturnType<typeof useAccessManagement>;
  targets: UserTarget[];
  busy: boolean;
}) {
  const { t } = useTranslation();
  const { replacement, selectOwner, selectUser, toggleTarget, invitations } = model;
  return (
    <>
      <Text style={styles.text}>{t("deviceList.sheet.replaceWith")}</Text>
      <AccessCheckbox
        label={t("deviceList.sheet.fullAccess")}
        checked={replacement?.kind === "owner"}
        disabled={busy}
        onToggle={selectOwner}
      />
      <AccessCheckbox
        label={t("deviceList.sheet.viewer")}
        checked={replacement?.kind === "user"}
        disabled={busy}
        onToggle={selectUser}
      />
      {replacement?.kind === "owner" ? (
        <Text style={styles.hint}>{t("deviceList.sheet.ownerHint")}</Text>
      ) : null}
      {replacement?.kind === "user" ? (
        <>
          <Text style={styles.hint}>{t("deviceList.sheet.userHint")}</Text>
          {targets.map((target) => (
            <AccessCheckbox
              key={targetKey(target)}
              value={targetKey(target)}
              label={target.title}
              checked={replacement.targets.some((item) => targetKey(item) === targetKey(target))}
              disabled={busy}
              onToggle={toggleTarget}
            />
          ))}
          {!targets.length ? <Text style={styles.hint}>{t("deviceList.sheet.noApps")}</Text> : null}
        </>
      ) : null}
      <Text style={styles.hint}>{t("deviceList.sheet.revokedFirst")}</Text>
      {invitations > 32 ? <Text style={styles.hint}>{t("deviceList.sheet.tooMany")}</Text> : null}
    </>
  );
}

function AccessResults({
  results,
  busy,
  copy,
}: {
  results: AccessResult[];
  busy: boolean;
  copy: (link: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {results.map((result) => (
        <View key={entryKey(result.entry)} style={styles.group}>
          <Text style={styles.text}>{pairedLabel(result.entry, t)}</Text>
          <Text style={styles.hint}>
            {t(result.revoked ? "deviceList.sheet.oldRevoked" : "deviceList.sheet.notConfirmed")}
          </Text>
          {result.failedInvitations > 0 ? (
            <Text style={styles.hint}>
              {t("deviceList.sheet.invitesFailed", { count: result.failedInvitations })}
            </Text>
          ) : null}
          {result.invitations.map((invitation) => (
            <InvitationLink
              key={invitation.link}
              title={invitation.title}
              link={invitation.link}
              busy={busy}
              copy={copy}
            />
          ))}
        </View>
      ))}
    </>
  );
}

function InvitationLink({
  title,
  link,
  busy,
  copy,
}: {
  title: string;
  link: string;
  busy: boolean;
  copy: (link: string) => void;
}) {
  const { t } = useTranslation();
  const onCopy = useCallback(() => copy(link), [copy, link]);
  return (
    <Button variant="outline" disabled={busy} onPress={onCopy}>
      {t("deviceList.sheet.copyInvitation", { title })}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  reviewContent: { gap: theme.spacing[4] },
  reviewFooter: { flexShrink: 0 },
  reviewActions: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  reviewActionsCompact: { flexDirection: "column-reverse", alignItems: "stretch" },
  reviewButtonCompact: { width: "100%" },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: theme.spacing[3],
    rowGap: theme.spacing[2],
  },
  selectionSummary: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  selectionActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
  // Section headings own a single line; a wrapped second control would spill into the card.
  headingActions: { flexWrap: "nowrap", marginLeft: 0 },
  label: { color: theme.colors.foreground, flex: 1, minWidth: 0 },
  teamRow: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "center",
  },
  teamOpen: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    minHeight: 44,
  },
  teamOpenPressed: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
  teamLabel: { flex: 1, minWidth: 0 },
  text: { color: theme.colors.foreground },
  heading: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
  group: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
  },
}));
