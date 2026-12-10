import { useCallback, useMemo, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import type {
  Organization,
  OrganizationCommand,
  OrganizationInviteRole,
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

function newId(): string {
  return globalThis.crypto.randomUUID();
}

/** Reuses the same ids while the same request is unconfirmed, so a retry cannot duplicate it. */
function useRetryIds() {
  const pending = useRef<{ key: string; first: string; second: string } | null>(null);
  return useMemo(
    () => ({
      for(key: string) {
        if (pending.current?.key !== key)
          pending.current = { key, first: newId(), second: newId() };
        return pending.current;
      },
      done() {
        pending.current = null;
      },
    }),
    [],
  );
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
      {team ? <TeamDetail team={team} userId={userId} busy={busy} run={run} /> : null}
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

function TeamDetail(props: TeamProps) {
  const { team } = props;
  return (
    <>
      <Seats {...props} />
      <SettingsCard testID="team-members">
        {team.members.map((member) => (
          <MemberRow key={member.userId} {...props} member={member} />
        ))}
      </SettingsCard>
      {canManagePeople(team.role) ? <Invitations key={team.id} {...props} /> : null}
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

const INVITE_ROLES: { value: OrganizationInviteRole; label: string }[] = [
  { value: "member", label: ROLE_LABELS.member },
  { value: "admin", label: ROLE_LABELS.admin },
];

function Invitations({ team, busy, run }: TeamProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationInviteRole>("member");
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState(0);
  const ids = useRetryIds();
  const chooseRole = useCallback((value: OrganizationInviteRole) => setRole(value), []);
  const address = email.trim();
  // A code anyone can use makes a member, never an admin.
  const needsEmail = role === "admin" && !address;
  const invite = useCallback(async () => {
    const retry = ids.for(`${team.id}:${address}:${role}`);
    setCode(null);
    const sent = await run({
      kind: "invite",
      orgId: team.id,
      revision: team.revision,
      inviteId: retry.first,
      code: retry.second,
      role,
      email: address || null,
    });
    if (!sent) return;
    ids.done();
    setCode(retry.second);
    setCopied(false);
    setEmail("");
    setForm((value) => value + 1);
  }, [address, ids, role, run, team.id, team.revision]);
  const copy = useCallback(async () => {
    if (!code) return;
    await Clipboard.setStringAsync(code);
    setCopied(true);
  }, [code]);
  return (
    <SettingsCard testID="team-invitations">
      <SettingsInput
        key={form}
        label="Their email"
        hint="Only an account with this email can use the code. Leave empty to make a code for whoever uses it first."
        initialValue=""
        onChangeText={setEmail}
        placeholder="name@example.com"
        disabled={busy}
      />
      <SettingsSelect
        label="Joins as"
        value={role}
        options={INVITE_ROLES}
        onValueChange={chooseRole}
      />
      <SettingsAction
        label="Invite someone"
        hint={needsEmail ? "Inviting an admin needs their email." : "Codes work once, for 7 days."}
        actionLabel="Make invite code"
        onPress={invite}
        disabled={busy || needsEmail}
      />
      {code ? (
        <SettingsAction
          label="Invite code"
          hint={`${code}\nSend it to them now. It is not shown again.`}
          actionLabel={copied ? "Copied" : "Copy code"}
          onPress={copy}
        />
      ) : null}
      {team.invites.map((pending) => (
        <PendingInvite key={pending.id} team={team} busy={busy} run={run} invite={pending} />
      ))}
    </SettingsCard>
  );
}

function PendingInvite({
  team,
  busy,
  run,
  invite,
}: Omit<TeamProps, "userId"> & { invite: Organization["invites"][number] }) {
  const cancel = useCallback(
    () =>
      void run({
        kind: "cancelInvite",
        orgId: team.id,
        revision: team.revision,
        inviteId: invite.id,
      }),
    [invite.id, run, team.id, team.revision],
  );
  return (
    <SettingsAction
      label={invite.email ?? "Open invite code"}
      hint={`${ROLE_LABELS[invite.role]} · expires ${new Date(invite.expiresAt).toLocaleDateString()}`}
      actionLabel="Cancel invite"
      onPress={cancel}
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

function JoinTeam({ busy, run }: { busy: boolean; run: Run }) {
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [form, setForm] = useState(0);
  const ready = !!code.trim() && !!displayName.trim();
  const join = useCallback(async () => {
    const joined = await run({
      kind: "join",
      code: code.trim().toLowerCase(),
      displayName: displayName.trim(),
    });
    if (!joined) return;
    setCode("");
    setDisplayName("");
    setForm((value) => value + 1);
  }, [code, displayName, run]);
  return (
    <SettingsCard testID="team-join">
      <SettingsInput
        key={`code-${form}`}
        label="Invite code"
        initialValue=""
        onChangeText={setCode}
        disabled={busy}
      />
      <SettingsInput
        key={`name-${form}`}
        label="Your name in the team"
        initialValue=""
        onChangeText={setDisplayName}
        disabled={busy}
      />
      <SettingsAction
        label="Join a team"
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
