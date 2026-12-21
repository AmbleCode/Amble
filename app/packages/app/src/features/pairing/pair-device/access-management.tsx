import { Check, ChevronRight, Square } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import * as Clipboard from "expo-clipboard";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import type { DevicePermissionGroupId } from "@getpaseo/protocol/remote-access";
import { AccessReviewGrants } from "./access-review-grants";
import { PermissionGroupPicker } from "./permission-group-picker";
import {
  allPermissionGroupIds,
  describeDevicePermissions,
  groupsForPermissions,
  permissionsForGroups,
} from "./permission-groups";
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
  type AccessInvite,
  type AccessReplacement,
  type AccessResult,
  type PairedEntry,
  type UserTarget,
} from "./batch-access";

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
  invite?: AccessInvite;
  setPermissions?: (input: { principalId: string; permissions: string[] }) => Promise<unknown>;
  teams?: TeamListEntry[];
  loadTeamMembers?: (teamId: string) => Promise<TeamDrawerMember[]>;
  loadTeamBans?: (teamId: string) => Promise<TeamBanEntry[]>;
  kickTeamMembers?: (teamId: string, deviceIds: string[]) => Promise<void>;
  banTeamMembers?: (teamId: string, deviceIds: string[]) => Promise<void>;
  unbanTeamBans?: (input: { teamId?: string; publicKey: string }) => Promise<void>;
  deleteTeam?: (teamId: string) => Promise<void>;
  createTeamLink?: (teamId: string, name: string) => void;
}

function useAccessManagement({
  entries,
  targets,
  busy,
  run,
  refresh,
  revoke,
  invite,
  setPermissions,
}: AccessManagementProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [review, setReview] = useState<{
    kind: "revoke" | "change";
    entries: PairedEntry[];
  } | null>(null);
  const [replacement, setReplacement] = useState<AccessReplacement | null>(null);
  const [results, setResults] = useState<AccessResult[] | null>(null);
  const [message, setMessage] = useState("");
  const [editingEntry, setEditingEntry] = useState<PairedEntry | null>(null);
  const [editGroups, setEditGroups] = useState<DevicePermissionGroupId[]>([]);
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
  const close = useCallback(() => {
    if (!busy) setReview(null);
  }, [busy]);
  const selectOwner = useCallback(
    () => setReplacement({ kind: "owner", groups: allPermissionGroupIds() }),
    [],
  );
  const selectUser = useCallback(() => setReplacement({ kind: "user", targets: [] }), []);
  const setOwnerGroups = useCallback((groups: DevicePermissionGroupId[]) => {
    setReplacement((previous) => (previous?.kind === "owner" ? { ...previous, groups } : previous));
  }, []);
  const startEdit = useCallback((entry: PairedEntry) => {
    setEditingEntry(entry);
    setEditGroups(entry.kind === "owner" ? groupsForPermissions(entry.permissions ?? []) : []);
    setMessage("");
  }, []);
  const closeEdit = useCallback(() => {
    if (busy) return;
    setEditingEntry(null);
    setEditGroups([]);
  }, [busy]);
  const saveEdit = useCallback(() => {
    if (!editingEntry || !editGroups.length || !setPermissions) return;
    if (
      !entries.some(
        (item) => item.kind === "owner" && !item.self && entryKey(item) === entryKey(editingEntry),
      )
    ) {
      setMessage(
        "The access list changed. Close this editor and select the current device. (PAIR_DEVICE_FAILED)",
      );
      return;
    }
    const target = editingEntry;
    const permissions = permissionsForGroups(editGroups);
    void run(async (publish, isCurrent) => {
      await setPermissions({ principalId: target.id, permissions });
      if (!isCurrent()) return;
      publish(() => {
        setEditingEntry(null);
        setEditGroups([]);
      });
      try {
        await refresh();
      } catch {
        publish(() =>
          setMessage("The list could not refresh. Changes may already apply. (PAIR_DEVICE_FAILED)"),
        );
      }
    });
  }, [editingEntry, editGroups, setPermissions, entries, run, refresh]);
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
      (review.kind === "change" &&
        (!replacement || !invite || (replacement.kind === "owner" && !replacement.groups?.length)))
    )
      return;
    if (
      review.entries.some(
        (entry) => !entries.some((item) => !item.self && entryKey(item) === entryKey(entry)),
      )
    ) {
      setMessage(
        "The access list changed. Close this review and select the current grants. (PAIR_DEVICE_FAILED)",
      );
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
      });
      if (!isCurrent()) return;
      publish(() => setSelected([]));
      try {
        await refresh();
      } catch {
        publish(() =>
          setMessage(
            "The list could not refresh. Results below reflect the completed requests. (PAIR_DEVICE_FAILED)",
          ),
        );
      }
    });
  }, [review, results, replacement, entries, targets, run, revoke, invite, refresh]);
  const copy = useCallback(
    (link: string) => {
      void run(async (publish) => {
        await Clipboard.setStringAsync(link);
        publish(() => setMessage("Invitation link copied."));
      });
    },
    [run],
  );
  const header = useMemo(
    () => ({ title: review?.kind === "change" ? "Change permissions" : "Revoke access" }),
    [review?.kind],
  );
  const invitations =
    (review?.entries.length ?? 0) * (replacement?.kind === "user" ? replacement.targets.length : 1);
  const ownerReplacementReady =
    replacement?.kind !== "owner" || (replacement.groups?.length ?? 0) > 0;
  const canApply =
    !busy &&
    !results &&
    (review?.kind === "revoke" ||
      (!!replacement && ownerReplacementReady && invitations > 0 && invitations <= 32));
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
    close,
    selectOwner,
    selectUser,
    setOwnerGroups,
    editingEntry,
    editGroups,
    setEditGroups,
    startEdit,
    closeEdit,
    saveEdit,
    toggleTarget,
    apply,
    copy,
    header,
    invitations,
    canApply,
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
  const compact = useIsCompactFormFactor();
  const model = useAccessManagement(props);
  const { entries, busy, createTeamLink } = props;
  const {
    selected,
    chosen,
    selectable,
    toggle,
    selectAll,
    revokeSelected,
    changeSelected,
    revokeOne,
    message,
    editingEntry,
    editGroups,
    setEditGroups,
    startEdit,
    closeEdit,
    saveEdit,
  } = model;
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
      {teams.length > 0 ? (
        <View testID="pair-device-teams-list" style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            Teams
          </Text>
          <Text style={styles.hint}>
            {teams.length} {teams.length === 1 ? "team" : "teams"} · members join with the team link
            and cannot be promoted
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
      {entries.length > 0 ? (
        <>
          {selectable.length > 0 ? (
            <View style={styles.actions}>
              <View style={styles.selectionSummary} testID="pair-device-selection-summary">
                <Button variant="outline" size="sm" disabled={busy} onPress={selectAll}>
                  {chosen.length === selectable.length ? "Clear selection" : "Select all"}
                </Button>
                <Text style={styles.hint} accessibilityLiveRegion="polite">
                  {chosen.length} selected
                </Text>
              </View>
              <View style={styles.selectionActions} testID="pair-device-selection-actions">
                {props.invite ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !chosen.length}
                    onPress={changeSelected}
                  >
                    Change permissions
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || !chosen.length}
                  onPress={revokeSelected}
                >
                  Revoke selected
                </Button>
              </View>
            </View>
          ) : null}
          <View testID="pair-device-paired-list" style={styles.stack}>
            <AccessGroup
              title="Viewers"
              entries={entries.filter((entry) => entry.kind === "user")}
              selected={selected}
              busy={busy}
              toggle={toggle}
              revoke={revokeOne}
              compact={compact}
            />
            <AccessGroup
              title="Full Access devices"
              entries={entries.filter((entry) => entry.kind === "owner")}
              selected={selected}
              busy={busy}
              toggle={toggle}
              revoke={revokeOne}
              onEdit={props.setPermissions ? startEdit : undefined}
              compact={compact}
            />
          </View>
        </>
      ) : (
        <View testID="pair-device-empty" style={styles.empty}>
          <Text style={styles.emptyTitle}>No devices paired yet</Text>
          <Text style={styles.emptyHint}>
            Add a device above to choose its access to this computer.
          </Text>
        </View>
      )}
      {message && !model.review ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      <AccessReview model={model} busy={busy} targets={props.targets} />
      <EditAccessSheet
        entry={editingEntry}
        groups={editGroups}
        busy={busy}
        onChange={setEditGroups}
        onClose={closeEdit}
        onSave={saveEdit}
      />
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
  return (
    <View style={styles.teamRow}>
      <PressHighlight
        testID={`pair-device-team-row-${team.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${team.label} team · ${team.memberCount} members · ${apps}`}
        disabled={busy}
        onPress={open}
        style={styles.teamOpen}
        highlightStyle={styles.teamOpenPressed}
      >
        <View style={styles.teamLabel}>
          <Text style={styles.label}>{team.label}</Text>
          <Text style={styles.hint}>
            {team.memberCount} {team.memberCount === 1 ? "member" : "members"} · {apps}
          </Text>
          <Text style={styles.hint}>
            {team.invitationActive
              ? formatTeamInviteExpiry(team.expiresAt)
              : "No active link · create one to invite"}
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
        accessibilityLabel={`${team.invitationActive ? "Copy" : "Create"} team link for ${
          team.label
        }`}
      >
        {team.invitationActive ? "Copy link" : "Create link"}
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
          {results ? "Done" : "Cancel"}
        </Button>
        {!results ? (
          <Button
            disabled={!canApply}
            variant="destructive"
            onPress={apply}
            style={compact && styles.reviewButtonCompact}
          >
            {review?.kind === "change"
              ? "Revoke and create invitations"
              : `Revoke ${count} ${count === 1 ? "grant" : "grants"}`}
          </Button>
        ) : null}
      </View>
    ),
    [compact, results, busy, close, canApply, apply, review?.kind, count],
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
            title="Selected access will end"
            description="The selected grants will no longer be able to reconnect. Other grants on the same device stay unchanged."
          />
        ) : null}
        {!results && review ? <AccessReviewGrants entries={review.entries} /> : null}
        {!results && review?.kind === "change" ? (
          <ReplacementChoices model={model} targets={targets} busy={busy} />
        ) : null}
        {results ? (
          <>
            <Text style={styles.text} accessibilityLiveRegion="polite">
              {busy ? "Updating access…" : "Requests finished."}{" "}
              {results.filter((result) => result.revoked).length} of {review?.entries.length} grants
              revoked.
            </Text>
            <AccessResults results={results} busy={busy} copy={copy} />
            {review?.kind === "change" ? (
              <Text style={styles.hint}>
                Share each new invitation with its intended device. New access starts only after the
                device joins.
              </Text>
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

function ReplacementChoices({
  model,
  targets,
  busy,
}: {
  model: ReturnType<typeof useAccessManagement>;
  targets: UserTarget[];
  busy: boolean;
}) {
  const { replacement, selectOwner, selectUser, setOwnerGroups, toggleTarget, invitations } = model;
  return (
    <>
      <Text style={styles.text}>Replace the selected grants with:</Text>
      <AccessCheckbox
        label="Full Access"
        checked={replacement?.kind === "owner"}
        disabled={busy}
        onToggle={selectOwner}
      />
      <AccessCheckbox
        label="Viewer"
        checked={replacement?.kind === "user"}
        disabled={busy}
        onToggle={selectUser}
      />
      {replacement?.kind === "owner" ? (
        <>
          <Text style={styles.hint}>
            These devices will join as Owner devices with the permission groups you choose. Uncheck
            a group to limit what they can do on this computer.
          </Text>
          <PermissionGroupPicker
            selected={replacement.groups ?? []}
            disabled={busy}
            onChange={setOwnerGroups}
            testIDPrefix="replace-permission-group"
          />
          {!replacement.groups?.length ? (
            <Text style={styles.hint}>Select at least one permission group.</Text>
          ) : null}
        </>
      ) : null}
      {replacement?.kind === "user" ? (
        <>
          <Text style={styles.hint}>
            Choose the apps each selected grant will allow. Agents, source files, terminals and host
            settings stay private.
          </Text>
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
          {!targets.length ? (
            <Text style={styles.hint}>Prepare an app preview first so it can be shared.</Text>
          ) : null}
        </>
      ) : null}
      <Text style={styles.hint}>
        Old access will be revoked first. Each device must accept a new invitation to regain access.
        Links are single-use and expire after five minutes. Other grants on the same device remain
        unchanged.
      </Text>
      {invitations > 32 ? (
        <Text style={styles.hint}>
          Choose fewer grants or apps (up to 32 invitations at a time).
        </Text>
      ) : null}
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
  return (
    <>
      {results.map((result) => (
        <View key={entryKey(result.entry)} style={styles.group}>
          <Text style={styles.text}>{pairedLabel(result.entry)}</Text>
          <Text style={styles.hint}>
            {result.revoked
              ? "Old access revoked."
              : "Revocation was not confirmed. Refresh the list before retrying. (PAIR_DEVICE_FAILED)"}
          </Text>
          {result.failedInvitations > 0 ? (
            <Text style={styles.hint}>
              {result.failedInvitations} invitations could not be prepared. Old access stays
              revoked. Use Add a device to create new invitations. (PAIR_DEVICE_FAILED)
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
  const onCopy = useCallback(() => copy(link), [copy, link]);
  return (
    <Button variant="outline" disabled={busy} onPress={onCopy}>
      Copy invitation · {title}
    </Button>
  );
}

function AccessGroup({
  title,
  entries,
  selected,
  busy,
  toggle,
  revoke,
  onEdit,
  compact,
}: {
  title: string;
  entries: PairedEntry[];
  selected: string[];
  busy: boolean;
  toggle: (key: string) => void;
  revoke: (entry: PairedEntry) => void;
  onEdit?: (entry: PairedEntry) => void;
  compact: boolean;
}) {
  if (!entries.length) return null;
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      <Text style={styles.hint}>
        {entries.length} {entries.length === 1 ? "access grant" : "access grants"}
      </Text>
      {entries.map((entry, index) => (
        <AccessRow
          key={entryKey(entry)}
          entry={entry}
          checked={selected.includes(entryKey(entry))}
          busy={busy}
          toggle={toggle}
          revoke={revoke}
          onEdit={onEdit}
          compact={compact}
          separated={index > 0}
        />
      ))}
    </View>
  );
}

function AccessRow({
  entry,
  checked,
  busy,
  toggle,
  revoke,
  onEdit,
  compact,
  separated,
}: {
  entry: PairedEntry;
  checked: boolean;
  busy: boolean;
  toggle: (key: string) => void;
  revoke: (entry: PairedEntry) => void;
  onEdit?: (entry: PairedEntry) => void;
  compact: boolean;
  separated: boolean;
}) {
  const onRevoke = useCallback(() => revoke(entry), [revoke, entry]);
  const onEditPress = useCallback(() => onEdit?.(entry), [onEdit, entry]);
  const accessSummary =
    entry.kind === "owner" ? describeDevicePermissions(entry.permissions) : null;
  return (
    <View
      testID={`access-row-${entryKey(entry)}`}
      style={[styles.row, compact && styles.rowCompact, separated && styles.rowSeparated]}
    >
      <View style={[styles.deviceContent, compact && styles.deviceContentCompact]}>
        <View style={styles.identity}>
          {entry.self ? (
            <Text style={styles.label}>{entry.label}</Text>
          ) : (
            <AccessCheckbox
              value={entryKey(entry)}
              label={`${entry.label} · ${entry.id.slice(0, 8)}${
                entry.kind === "user" ? ` · ${entry.app}` : ""
              }`}
              checked={checked}
              disabled={busy}
              onToggle={toggle}
            />
          )}
        </View>
        <View style={[styles.facts, !entry.self && styles.factsIndent]}>
          {accessSummary ? (
            <Text style={styles.hint} testID={`access-permissions-${entryKey(entry)}`}>
              {accessSummary}
            </Text>
          ) : null}
          {entry.pairedBy ? <Text style={styles.hint}>Paired by {entry.pairedBy}</Text> : null}
          {entry.pairedAt ? (
            <Text style={styles.hint}>Paired {new Date(entry.pairedAt).toLocaleString()}</Text>
          ) : null}
          {entry.lastSeenAt ? (
            <Text style={styles.hint}>Last seen {new Date(entry.lastSeenAt).toLocaleString()}</Text>
          ) : null}
        </View>
      </View>
      <View
        testID={`access-actions-${entryKey(entry)}`}
        style={[styles.deviceActions, compact && styles.deviceActionsCompact]}
      >
        {entry.self ? (
          <Text style={styles.hint}>This device</Text>
        ) : (
          <>
            {onEdit && entry.kind === "owner" && entry.permissions !== undefined ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onPress={onEditPress}
                accessibilityLabel={`Edit access for ${entry.label}`}
              >
                Edit access
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onPress={onRevoke}
              accessibilityLabel={`Revoke ${entry.label}`}
            >
              Revoke
            </Button>
          </>
        )}
      </View>
    </View>
  );
}

function EditAccessSheet({
  entry,
  groups,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  entry: PairedEntry | null;
  groups: DevicePermissionGroupId[];
  busy: boolean;
  onChange: (next: DevicePermissionGroupId[]) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <AdaptiveModalSheet
      header={{ title: entry ? `Edit permissions — ${entry.label}` : "Edit permissions" }}
      visible={!!entry}
      onClose={onClose}
      testID="pair-device-edit-permissions"
    >
      {entry ? (
        <View style={styles.reviewContent}>
          <Text style={styles.text}>
            Choose which permission groups {entry.label} can use. Changes apply to its current
            connection.
          </Text>
          <PermissionGroupPicker selected={groups} disabled={busy} onChange={onChange} />
          {!groups.length ? (
            <Text style={styles.hint}>Select at least one permission group.</Text>
          ) : null}
          <View style={styles.editActions}>
            <Button variant="outline" disabled={busy} onPress={onClose}>
              Cancel
            </Button>
            <Button disabled={busy || !groups.length} onPress={onSave}>
              Save permissions
            </Button>
          </View>
        </View>
      ) : null}
    </AdaptiveModalSheet>
  );
}

function AccessCheckbox({
  label,
  value = label,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  value?: string;
  checked: boolean;
  disabled: boolean;
  onToggle: (value: string) => void;
}) {
  const toggle = useCallback(() => onToggle(value), [onToggle, value]);
  const state = useMemo(() => ({ checked, disabled }), [checked, disabled]);
  return (
    <PressHighlight
      testID={`access-select-${value}`}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={state}
      aria-checked={checked}
      disabled={disabled}
      onPress={toggle}
      highlightStyle={styles.checkboxPressed}
      style={styles.checkbox}
    >
      {checked ? (
        <Check size={20} color={styles.text.color} />
      ) : (
        <Square size={20} color={styles.text.color} />
      )}
      <Text style={styles.label}>{label}</Text>
    </PressHighlight>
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
  editActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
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
  row: { flexDirection: "row", gap: theme.spacing[3], alignItems: "flex-start" },
  rowCompact: { flexDirection: "column", gap: theme.spacing[2] },
  rowSeparated: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  deviceContent: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  deviceContentCompact: { flex: 0, width: "100%" },
  identity: { flexDirection: "row", gap: theme.spacing[2], alignItems: "center", minHeight: 44 },
  facts: { gap: theme.spacing[1], minWidth: 0 },
  factsIndent: { paddingLeft: theme.iconSize.md + theme.spacing[3] },
  deviceActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
    alignContent: "center",
    minHeight: 44,
  },
  deviceActionsCompact: { alignSelf: "flex-end" },
  checkbox: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "center",
    flexShrink: 1,
    flexGrow: 1,
    minWidth: 0,
    minHeight: 44,
  },
  checkboxPressed: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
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
  empty: {
    gap: theme.spacing[1],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    alignItems: "center",
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  emptyHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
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
