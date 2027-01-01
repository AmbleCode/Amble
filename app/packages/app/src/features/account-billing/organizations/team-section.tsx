import { useCallback, useMemo, useState } from "react";
import type {
  Organization,
  OrganizationCommand,
  OrganizationRole,
} from "@getpaseo/protocol/account-organizations";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@/components/settings";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
import { confirmDialog } from "@/utils/confirm-dialog";
import { ComputerSharing } from "./computer-sharing";
import { TeamComputers } from "./team-computers";
import { InviteCard, useRetryIds } from "./invite";
import {
  addTeamComputer,
  clearTeamInvite,
  readTeamInvite,
  usePendingTeamInvite,
} from "./invite-store";
import { canManagePeople, ROLE_LABELS, rolesFor } from "./policy";
import { exchangeOrganization } from "./transport";
import { useTeam, type OrganizationExchange } from "./use-team";

const NOTE =
  "A team is a list of people. Joining one gives nobody access to a computer, project or chat.";

type Run = (command: OrganizationCommand) => Promise<boolean>;

interface TeamProps {
  team: Organization;
  userId: string;
  busy: boolean;
  run: Run;
}

/** Signed-in account's teams. Renders nothing until the account service answers. */
export function TeamSection({
  userId,
  exchange = exchangeOrganization,
}: {
  userId: string;
  exchange?: OrganizationExchange;
}) {
  const { reply, error, busy, run, select, refresh } = useTeam(userId, exchange);
  const teamOptions = useMemo(
    () => (reply?.organizations ?? []).map((team) => ({ value: team.id, label: team.name })),
    [reply],
  );
  const teamIds = useMemo(() => (reply?.organizations ?? []).map((team) => team.id), [reply]);
  if (!reply) return null;
  const team = reply.organization;
  return (
    <SettingsSection title="Team" testID="team-settings">
      <SettingsCard>
        <SettingsRow label="About teams" hint={NOTE} error={error ?? undefined} />
        {team && teamOptions.length > 1 ? (
          <SettingsSelect
            label="Showing"
            value={team.id}
            options={teamOptions}
            onValueChange={select}
          />
        ) : null}
        <SettingsAction label="Latest changes" actionLabel="Refresh" onPress={refresh} />
      </SettingsCard>
      {team ? (
        <TeamDetail team={team} userId={userId} busy={busy} run={run} refresh={refresh} />
      ) : null}
      <ComputerSharing
        key={`share-${team?.id ?? "none"}`}
        team={team}
        userId={userId}
        teamIds={teamIds}
      />
      {team ? <TeamComputers userId={userId} /> : null}
      <JoinTeam busy={busy} run={run} />
      <CreateTeam busy={busy} run={run} />
    </SettingsSection>
  );
}

function TeamDetail(props: TeamProps & { refresh(): void }) {
  const { team } = props;
  return (
    <>
      <Seats {...props} />
      <SettingsCard testID="team-members">
        {team.members.map((member) => (
          <MemberRow key={member.userId} {...props} member={member} />
        ))}
      </SettingsCard>
      {canManagePeople(team.role) ? <InviteCard key={team.id} {...props} /> : null}
      <Danger key={`danger-${team.id}`} {...props} />
    </>
  );
}

function seatText(team: Organization): string {
  if (team.seats.limit > 0) return `${team.seats.used} of ${team.seats.limit} seats used`;
  // iOS sells nothing from inside the app, so it names no plan there.
  return areInAppSubscriptionsEnabled()
    ? "No seats. Inviting people needs the Amble Business plan."
    : "No seats available.";
}

function Seats({ team, busy, run }: TeamProps) {
  const usePlan = useCallback(
    () => void run({ kind: "useMyPlan", orgId: team.id, revision: team.revision }),
    [run, team.id, team.revision],
  );
  const offerPlan =
    team.role === "owner" &&
    !team.billedToMe &&
    !team.seats.limit &&
    areInAppSubscriptionsEnabled();
  return (
    <SettingsCard>
      <SettingsRow label={team.name} hint={`You are ${ROLE_LABELS[team.role].toLowerCase()}`} />
      <SettingsRow label="Seats" hint={seatText(team)} />
      {offerPlan ? (
        <SettingsAction
          label="Pay for this team with your plan"
          actionLabel="Use my Business plan"
          onPress={usePlan}
          disabled={busy}
        />
      ) : null}
    </SettingsCard>
  );
}

function MemberRow({
  team,
  userId,
  busy,
  run,
  member,
}: TeamProps & { member: Organization["members"][number] }) {
  const mine = member.userId === userId;
  const roles = useMemo(
    () => (mine ? [] : rolesFor(team.role, member.role)),
    [member.role, mine, team.role],
  );
  const options = useMemo(
    () => [
      ...roles.map((role) => ({
        value: role as OrganizationRole | "remove",
        label: ROLE_LABELS[role],
      })),
      { value: "remove" as const, label: "Remove from team…" },
    ],
    [roles],
  );
  const change = useCallback(
    async (value: OrganizationRole | "remove") => {
      const target = { orgId: team.id, revision: team.revision, memberId: member.userId };
      if (value === member.role) return;
      if (value === "remove") {
        const confirmed = await confirmDialog({
          title: `Remove ${member.name}?`,
          message:
            "They leave the team and open invitations they sent are cancelled. Anything their messages already did on a computer stays done, including files and programs left running.",
          confirmLabel: "Remove",
          destructive: true,
        });
        if (confirmed) await run({ kind: "removeMember", ...target });
        return;
      }
      if (value === "owner") {
        const confirmed = await confirmDialog({
          title: `Make ${member.name} an owner?`,
          message: "Owners can remove other owners, including you, and delete the team.",
          confirmLabel: "Make owner",
        });
        if (!confirmed) return;
      }
      await run({ kind: "setRole", role: value, ...target });
    },
    [member.name, member.role, member.userId, run, team.id, team.revision],
  );
  const label = mine ? `${member.name} (you)` : member.name;
  if (!roles.length) return <SettingsRow label={label} hint={ROLE_LABELS[member.role]} />;
  return (
    <SettingsSelect
      label={label}
      value={member.role}
      options={options}
      onValueChange={change}
      disabled={busy}
    />
  );
}

function Danger({ team, busy, run }: TeamProps) {
  const [name, setName] = useState(team.name);
  const current = useMemo(
    () => ({ orgId: team.id, revision: team.revision }),
    [team.id, team.revision],
  );
  const rename = useCallback(
    () => void run({ kind: "rename", name: name.trim(), ...current }),
    [current, name, run],
  );
  const leave = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: `Leave ${team.name}?`,
      message: "You will need a new invite to join again.",
      confirmLabel: "Leave",
      destructive: true,
    });
    if (confirmed) await run({ kind: "leave", ...current });
  }, [current, run, team.name]);
  const remove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: `Delete ${team.name}?`,
      message: "Everyone is removed from the team. This cannot be undone.",
      confirmLabel: "Delete team",
      destructive: true,
    });
    if (confirmed) await run({ kind: "delete", ...current });
  }, [current, run, team.name]);
  return (
    <SettingsCard>
      {team.role === "owner" ? (
        <SettingsInput
          label="Team name"
          initialValue={team.name}
          onChangeText={setName}
          disabled={busy}
        />
      ) : null}
      {team.role === "owner" ? (
        <SettingsAction
          label="Save the new name"
          actionLabel="Rename"
          onPress={rename}
          disabled={busy || !name.trim() || name.trim() === team.name}
        />
      ) : null}
      <SettingsAction label="Leave this team" actionLabel="Leave" onPress={leave} disabled={busy} />
      {team.role === "owner" ? (
        <SettingsAction
          label="Delete this team"
          actionLabel="Delete team"
          onPress={remove}
          disabled={busy}
        />
      ) : null}
    </SettingsCard>
  );
}

/** Accepts an invite link, or an older bare code. Joining gives no access by itself. */
function JoinTeam({ busy, run }: { busy: boolean; run: Run }) {
  const pending = usePendingTeamInvite();
  const [text, setText] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [form, setForm] = useState(0);
  const invite = pending ?? readTeamInvite(text);
  const ready = !!invite && !!displayName.trim();
  const join = useCallback(async () => {
    if (!invite) return;
    // The computer's address grants nothing, so it is kept even when they are already a member.
    if (invite.computer) await addTeamComputer(invite.computer);
    const joined = await run({
      kind: "join",
      code: invite.code,
      displayName: displayName.trim(),
    });
    if (!joined) return;
    await clearTeamInvite();
    setText("");
    setDisplayName("");
    setForm((value) => value + 1);
  }, [displayName, invite, run]);
  const dismiss = useCallback(() => void clearTeamInvite(), []);
  return (
    <SettingsCard testID="team-join">
      {pending ? (
        <SettingsAction
          label={
            pending.computer
              ? `You are invited to ${pending.computer.label || "a shared computer"}`
              : "You are invited to a team"
          }
          hint="Join, then its owner gives you access."
          actionLabel="Dismiss"
          onPress={dismiss}
        />
      ) : (
        <SettingsInput
          key={`code-${form}`}
          label="Invite link"
          initialValue=""
          onChangeText={setText}
          disabled={busy}
        />
      )}
      <SettingsInput
        key={`name-${form}`}
        label="Your name in the team"
        initialValue=""
        onChangeText={setDisplayName}
        disabled={busy}
      />
      <SettingsAction
        label="Join a team"
        error={!pending && text.trim() && !invite ? "That is not an invite link." : undefined}
        actionLabel="Join"
        onPress={join}
        disabled={busy || !ready}
      />
    </SettingsCard>
  );
}

function CreateTeam({ busy, run }: { busy: boolean; run: Run }) {
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [form, setForm] = useState(0);
  const ids = useRetryIds();
  const ready = !!name.trim() && !!displayName.trim();
  const create = useCallback(async () => {
    const retry = ids.for(`${name.trim()}:${displayName.trim()}`);
    const created = await run({
      kind: "create",
      orgId: retry.first,
      name: name.trim(),
      displayName: displayName.trim(),
    });
    if (!created) return;
    ids.done();
    setName("");
    setDisplayName("");
    setForm((value) => value + 1);
  }, [displayName, ids, name, run]);
  return (
    <SettingsCard testID="team-create">
      <SettingsInput
        key={`team-${form}`}
        label="New team name"
        initialValue=""
        onChangeText={setName}
        disabled={busy}
      />
      <SettingsInput
        key={`owner-${form}`}
        label="Your name in it"
        initialValue=""
        onChangeText={setDisplayName}
        disabled={busy}
      />
      <SettingsAction
        label="Create a team"
        actionLabel="Create"
        onPress={create}
        disabled={busy || !ready}
      />
    </SettingsCard>
  );
}
