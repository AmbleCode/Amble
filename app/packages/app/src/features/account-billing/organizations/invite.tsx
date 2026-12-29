// The one invite link: a single-use team code and, when made from a shared computer, where to find
// it. Accepting it joins the team and nothing else; the computer's owner then gives access.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import type {
  Organization,
  OrganizationCommand,
  OrganizationInviteRole,
} from "@getpaseo/protocol/account-organizations";
import type { TeamComputerLink } from "@getpaseo/protocol/team-member";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { PairingLinkQr } from "@/features/pairing/pair-device/invitation-qr";
import { ROLE_LABELS } from "./policy";
import { rememberOffer, teamInviteLink } from "./invite-store";

const REFRESH_MS = 10_000;

const INVITE_ROLES: { value: OrganizationInviteRole; label: string }[] = [
  { value: "member", label: ROLE_LABELS.member },
  { value: "admin", label: ROLE_LABELS.admin },
];

const OFFER_LEVELS: { value: "read" | "send"; label: string }[] = [
  { value: "read", label: "Viewer: read chats" },
  { value: "send", label: "Collaborator: read and send" },
];

export interface InviteProject {
  key: string;
  name: string;
  ids: string[];
}

/** The computer the link leads to, and the projects that can be offered on it. */
export interface InviteComputer {
  serverId: string;
  link: TeamComputerLink;
  projects: InviteProject[];
  /** Projects ticked to begin with, such as the one Share was opened from. */
  preselected: readonly string[];
}

export interface InviteProps {
  team: Organization;
  busy: boolean;
  run(command: OrganizationCommand): Promise<boolean>;
  refresh(): void;
  computer?: InviteComputer;
}

/** One person is one seat on the paying plan, however many computers or projects they reach. */
function whoPays(team: Organization): string {
  const whose = team.billedToMe ? "your" : "the team's";
  return `One of ${whose} Business seats, ${team.seats.used} of ${team.seats.limit} used. They pay nothing.`;
}

function newId(): string {
  return globalThis.crypto.randomUUID();
}

/** Reuses the same ids while the same request is unconfirmed, so a retry cannot duplicate it. */
export function useRetryIds() {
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

interface Made {
  inviteId: string;
  link: string;
}

export function InviteCard({ team, busy, run, refresh, computer }: InviteProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationInviteRole>("member");
  const [level, setLevel] = useState<"read" | "send">("read");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [form, setForm] = useState(0);
  const ids = useRetryIds();
  const chosen = useMemo(
    () => picked ?? [...(computer?.preselected ?? [])],
    [picked, computer?.preselected],
  );
  const address = email.trim();
  // A link anyone can use makes a member, never an admin.
  const needsEmail = role === "admin" && !address;

  const chooseRole = useCallback(
    (next: string) => setRole(next === "admin" ? "admin" : "member"),
    [],
  );
  const chooseLevel = useCallback(
    (next: string) => setLevel(next === "send" ? "send" : "read"),
    [],
  );

  const invite = useCallback(async () => {
    const retry = ids.for(`${team.id}:${address}:${role}`);
    setMade(null);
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
    if (computer)
      await rememberOffer(retry.first, {
        serverId: computer.serverId,
        level,
        projectIds: chosen,
      });
    setMade({ inviteId: retry.first, link: teamInviteLink(retry.second, computer?.link) });
    setEmail("");
    setForm((value) => value + 1);
  }, [address, chosen, computer, ids, level, role, run, team.id, team.revision]);

  const toggleProject = useCallback(
    (projectIds: string[], on: boolean) =>
      setPicked(
        on
          ? [...new Set([...chosen, ...projectIds])]
          : chosen.filter((id) => !projectIds.includes(id)),
      ),
    [chosen],
  );

  return (
    <SettingsCard testID="team-invitations">
      <SettingsInput
        key={form}
        label="Their email"
        hint="Only an account with this email can use the link. Empty: whoever opens it first."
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
      {computer ? (
        <>
          {computer.projects.map((project) => (
            <ProjectChoice
              key={project.key}
              project={project}
              chosen={chosen}
              change={toggleProject}
            />
          ))}
          <SettingsSelect
            label="Access to offer"
            hint="Nothing is given until you tap Give access after they join."
            value={level}
            options={OFFER_LEVELS}
            onValueChange={chooseLevel}
          />
        </>
      ) : null}
      <SettingsRow label={whoPays(team)} />
      <SettingsAction
        label={computer ? "Invite someone to this computer" : "Invite someone to the team"}
        hint={
          needsEmail
            ? "Inviting an admin needs their email."
            : "Works once: 7 days with an email, 24 hours without."
        }
        actionLabel="Make invite link"
        onPress={invite}
        disabled={busy || needsEmail}
      />
      {made ? <MadeInvite made={made} team={team} refresh={refresh} /> : null}
      {team.invites.map((pending) => (
        <PendingInvite key={pending.id} team={team} busy={busy} run={run} invite={pending} />
      ))}
    </SettingsCard>
  );
}

function ProjectChoice({
  project,
  chosen,
  change,
}: {
  project: InviteProject;
  chosen: readonly string[];
  change(ids: string[], on: boolean): void;
}) {
  const toggle = useCallback((on: boolean) => change(project.ids, on), [change, project.ids]);
  return (
    <SettingsSwitch
      label={`Offer chats in ${project.name}`}
      value={project.ids.some((id) => chosen.includes(id))}
      onValueChange={toggle}
    />
  );
}

/** Where the invitation stands, from what the account service last said. */
function inviteState(team: Organization, inviteId: string): string {
  const joined = team.members.find((member) => member.inviteId === inviteId);
  if (joined) return `${joined.name} joined.`;
  if (team.invites.some((pending) => pending.id === inviteId)) return "Waiting for them to join.";
  return "This link no longer works.";
}

function MadeInvite({ made, team, refresh }: { made: Made; team: Organization; refresh(): void }) {
  const [copied, setCopied] = useState(false);
  const waiting = team.invites.some((pending) => pending.id === made.inviteId);
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => latest.current(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [waiting]);
  const copy = useCallback(async () => {
    await Clipboard.setStringAsync(made.link);
    setCopied(true);
  }, [made.link]);
  return (
    <>
      <SettingsAction
        label="Invite link"
        hint="Send it now. It is not shown again."
        actionLabel={copied ? "Copied" : "Copy link"}
        onPress={copy}
      />
      {waiting ? (
        <PairingLinkQr
          link={made.link}
          testID="team-invite-qr"
          accessibilityLabel="Invite link QR code"
        />
      ) : null}
      <SettingsRow label={inviteState(team, made.inviteId)} />
    </>
  );
}

function PendingInvite({
  team,
  busy,
  run,
  invite,
}: Pick<InviteProps, "team" | "busy" | "run"> & { invite: Organization["invites"][number] }) {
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
      label={invite.email ?? "Open invite link"}
      hint={`${ROLE_LABELS[invite.role]} · expires ${new Date(invite.expiresAt).toLocaleString()}`}
      actionLabel="Cancel invite"
      onPress={cancel}
      disabled={busy}
    />
  );
}
