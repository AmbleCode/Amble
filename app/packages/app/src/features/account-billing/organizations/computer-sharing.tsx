// What a computer's owner chooses: which teammates reach which chats on it. The computer keeps
// and enforces these; the account service has no say in them.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import type { Organization, OrganizationCommand } from "@getpaseo/protocol/account-organizations";
import {
  decodeTeamComputerLink,
  type TeamChatLevel,
  type TeamMemberAccessCommand,
  type TeamMemberAccessState,
} from "@getpaseo/protocol/team-member";
import {
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { useHostProjects } from "@/projects/host-projects";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHosts } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { ACCESS_LABELS, ACCESS_OPTIONS, READ_NOTE, SEND_WARNING } from "./access";
import { InviteCard } from "./invite";
import { offerFor } from "./invite-store";
import { canManagePeople } from "./policy";

interface SharingProps {
  /** The team on screen, or null when this account has none. */
  team: Organization | null;
  userId: string;
  /** Every team this account is in, from a list that loaded. */
  teamIds: readonly string[];
}

export function ComputerSharing({ team, userId, teamIds }: SharingProps) {
  const hosts = useHosts();
  return (
    <>
      {hosts.map((host) => (
        <HostSharing
          key={host.serverId}
          serverId={host.serverId}
          name={host.label}
          team={team}
          userId={userId}
          teamIds={teamIds}
        />
      ))}
    </>
  );
}

/** Present where the owner can also invite from the computer itself. */
export interface HostInvite {
  busy: boolean;
  run(command: OrganizationCommand): Promise<boolean>;
  refresh(): void;
}

interface HostProps extends SharingProps {
  serverId: string;
  name: string;
  invite?: HostInvite;
  /** Projects ticked to begin with for someone who has no access yet. */
  preselected?: readonly string[];
}

const NOTHING: readonly string[] = [];

export function HostSharing(props: HostProps) {
  const client = useHostRuntimeClient(props.serverId);
  const supported = useHostFeature(props.serverId, "teamMemberAccess");
  // An older computer, or a connection that does not own it, shows nothing.
  if (!client || !supported) return null;
  return <SupportedHost {...props} send={client.teamMemberAccess.bind(client)} />;
}

type Send = (command: TeamMemberAccessCommand) => Promise<TeamMemberAccessState>;
type Run = (command: TeamMemberAccessCommand) => Promise<void>;

function useAccess(send: Send) {
  const [state, setState] = useState<TeamMemberAccessState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback<Run>(
    async (command) => {
      setBusy(true);
      setError(null);
      try {
        setState(await send(command));
      } catch {
        setError("That change was not saved. Check the list and try again.");
        setState(await send({ kind: "get" }).catch(() => null));
      } finally {
        setBusy(false);
      }
    },
    // `send` is a fresh bound function each render; the host's id keys this component.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    void run({ kind: "get" });
  }, [run]);
  return { state, busy, error, run };
}

/**
 * Takes away what the team no longer supports: sharing with a team this account has left, and the
 * access of people who are no longer members. Removing never waits for a question.
 */
function useRetireStale(
  state: TeamMemberAccessState | null,
  { team, teamIds }: Pick<SharingProps, "team" | "teamIds">,
  busy: boolean,
  run: Run,
) {
  const left = !!state?.orgId && !teamIds.includes(state.orgId);
  const gone =
    state && team && state.orgId === team.id
      ? state.people.find(
          (person) =>
            !team.members.some(
              (m) => m.userId === person.accountId && m.memberRef === person.memberRef,
            ),
        )
      : undefined;
  const goneId = gone?.accountId;
  // Each is asked once: a computer that does not accept it must not be asked in a loop.
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (busy) return;
    const stale = left ? "unlink" : goneId;
    if (!stale || asked.current.has(stale)) return;
    asked.current.add(stale);
    void run(left ? { kind: "unlink" } : { kind: "revoke", accountId: stale });
  }, [busy, goneId, left, run]);
}

function SupportedHost(props: HostProps & { send: Send }) {
  const { serverId, name, team, teamIds, userId, send, invite } = props;
  const preselected = props.preselected ?? NOTHING;
  const { state, busy, error, run } = useAccess(send);
  useRetireStale(state, { team, teamIds }, busy, run);
  const [copied, setCopied] = useState(false);
  const shared = !!team && state?.orgId === team.id;
  const toggle = useCallback(
    async (next: boolean) => {
      if (next) return team && run({ kind: "link", orgId: team.id, ownerId: userId });
      const confirmed = await confirmDialog({
        title: `Stop sharing ${name}?`,
        message: "Everyone is disconnected and their access on this computer is removed.",
        confirmLabel: "Stop sharing",
        destructive: true,
      });
      if (confirmed) await run({ kind: "unlink" });
    },
    [name, run, team, userId],
  );
  const copy = useCallback(async () => {
    if (!state?.computerLink) return;
    await Clipboard.setStringAsync(state.computerLink);
    setCopied(true);
  }, [state?.computerLink]);
  if (!state || !team) return null;
  const others = team.members.filter((member) => member.userId !== userId);
  return (
    <SettingsCard testID="team-computer-sharing">
      <SettingsSwitch
        label={`Share ${name} with ${team.name}`}
        hint="Sharing gives nobody anything until you choose what each person gets."
        error={error ?? undefined}
        value={shared}
        onValueChange={toggle}
        disabled={busy}
      />
      {shared && state.computerLink ? (
        <SettingsAction
          label="Computer link"
          hint="Send this to a teammate so their app can find this computer. It grants nothing by itself."
          actionLabel={copied ? "Copied" : "Copy link"}
          onPress={copy}
        />
      ) : null}
      {shared && state.computerLink === null ? (
        <SettingsRow label="Turn on Remote access or local network access so teammates can reach this computer." />
      ) : null}
      {shared
        ? others.map((member) => (
            <Person
              key={member.userId}
              serverId={serverId}
              accountId={member.userId}
              memberRef={member.memberRef}
              name={member.name}
              email={member.email ?? null}
              inviteId={member.inviteId ?? null}
              preselected={preselected}
              access={state.people.find((person) => person.accountId === member.userId)}
              busy={busy}
              run={run}
            />
          ))
        : null}
      {shared && invite && canManagePeople(team.role) && state.computerLink ? (
        <HostInviteCard
          serverId={serverId}
          computerLink={state.computerLink}
          preselected={preselected}
          team={team}
          invite={invite}
        />
      ) : null}
      {shared ? <Activity state={state} team={team} /> : null}
    </SettingsCard>
  );
}

function HostInviteCard({
  serverId,
  computerLink,
  preselected,
  team,
  invite,
}: {
  serverId: string;
  computerLink: string;
  preselected: readonly string[];
  team: Organization;
  invite: HostInvite;
}) {
  const serverIds = useMemo(() => [serverId], [serverId]);
  const projects = useHostProjects(serverIds);
  const computer = useMemo(
    () => ({
      serverId,
      link: decodeTeamComputerLink(computerLink),
      preselected,
      projects: projects.map((project) => ({
        key: project.viewKey,
        name: project.projectName,
        ids: project.hosts
          .filter((host) => host.serverId === serverId)
          .map((host) => host.projectId),
      })),
    }),
    [computerLink, preselected, projects, serverId],
  );
  return (
    <InviteCard
      team={team}
      busy={invite.busy}
      run={invite.run}
      refresh={invite.refresh}
      computer={computer}
    />
  );
}

function Person({
  serverId,
  accountId,
  memberRef,
  name,
  email,
  inviteId,
  access,
  preselected,
  busy,
  run,
}: {
  serverId: string;
  accountId: string;
  memberRef: string | undefined;
  name: string;
  email: string | null;
  inviteId: string | null;
  access: TeamMemberAccessState["people"][number] | undefined;
  preselected: readonly string[];
  busy: boolean;
  run: Run;
}) {
  const serverIds = useMemo(() => [serverId], [serverId]);
  const projects = useHostProjects(serverIds);
  // Someone with no access yet: what will be given when the owner taps Give access.
  const [draft, setDraft] = useState<{ level: TeamChatLevel; projectIds: string[] } | null>(null);
  const [offered, setOffered] = useState<{ level: TeamChatLevel; projectIds: string[] } | null>(
    null,
  );
  useEffect(() => {
    if (!inviteId) return;
    void offerFor(inviteId, serverId).then(setOffered);
  }, [inviteId, serverId]);
  const waiting = !access;
  const chats = access?.chats ??
    draft ??
    offered ?? { level: "read" as const, projectIds: [...preselected] };
  const { level, projectIds } = chats;

  const confirmSend = useCallback(
    () =>
      confirmDialog({
        title: `Let ${name} send messages?`,
        message: SEND_WARNING,
        confirmLabel: "Allow sending",
        destructive: true,
      }),
    [name],
  );
  const save = useCallback(
    (next: { level: TeamChatLevel; projectIds: string[] }) =>
      run({
        kind: "set",
        accountId,
        label: name,
        memberRef,
        revision: access?.revision ?? null,
        chats: { ...next, chatIds: access?.chats.chatIds ?? [] },
      }),
    [access, accountId, memberRef, name, run],
  );
  const choose = useCallback(
    async (next: TeamChatLevel) => {
      if (next === level) return;
      if (waiting) return setDraft({ level: next, projectIds });
      if (next === "off") return void run({ kind: "revoke", accountId });
      if (next === "send" && !(await confirmSend())) return;
      await save({ level: next, projectIds });
    },
    [accountId, confirmSend, level, projectIds, run, save, waiting],
  );
  const setProject = useCallback(
    (ids: string[], allowed: boolean) => {
      const next = allowed
        ? [...new Set([...projectIds, ...ids])]
        : projectIds.filter((id) => !ids.includes(id));
      if (waiting) return setDraft({ level, projectIds: next });
      void save({ level, projectIds: next });
    },
    [level, projectIds, save, waiting],
  );
  const give = useCallback(async () => {
    if (level === "send" && !(await confirmSend())) return;
    await save({ level, projectIds });
  }, [confirmSend, level, projectIds, save]);
  const who = email ? `${name} (${email})` : name;
  return (
    <>
      <SettingsSelect
        label={who}
        hint={
          waiting
            ? "Waiting for access"
            : level === "send"
              ? SEND_WARNING
              : level === "read"
                ? READ_NOTE
                : undefined
        }
        value={level}
        options={ACCESS_OPTIONS}
        onValueChange={choose}
        disabled={busy}
      />
      {level === "off"
        ? null
        : projects.map((project) => {
            const ids = project.hosts
              .filter((host) => host.serverId === serverId)
              .map((host) => host.projectId);
            return (
              <ProjectSwitch
                key={project.viewKey}
                label={`${name}: chats in ${project.projectName}`}
                ids={ids}
                allowed={ids.some((id) => projectIds.includes(id))}
                busy={busy}
                change={setProject}
              />
            );
          })}
      {waiting && level !== "off" ? (
        <SettingsAction
          label={`Give ${name} access`}
          hint={projectIds.length ? ACCESS_LABELS[level] : "Choose at least one project."}
          actionLabel="Give access"
          onPress={give}
          disabled={busy || projectIds.length === 0}
        />
      ) : null}
    </>
  );
}

function ProjectSwitch({
  label,
  ids,
  allowed,
  busy,
  change,
}: {
  label: string;
  ids: string[];
  allowed: boolean;
  busy: boolean;
  change(ids: string[], allowed: boolean): void;
}) {
  const toggle = useCallback((next: boolean) => change(ids, next), [change, ids]);
  return (
    <SettingsSwitch
      label={label}
      value={allowed}
      onValueChange={toggle}
      disabled={busy || ids.length === 0}
    />
  );
}

const ACTIONS: Record<string, string> = {
  linked: "Sharing turned on",
  unlinked: "Sharing turned off",
  granted: "Access changed",
  revoked: "Access removed",
  admitted: "Connected",
  allowed: "Used",
  refused: "Refused",
};

function Activity({ state, team }: { state: TeamMemberAccessState; team: Organization }) {
  const names = new Map(team.members.map((member) => [member.userId, member.name]));
  if (state.activity.length === 0) return null;
  const lines = state.activity.slice(0, 8).map((entry) => {
    const who = entry.accountId ? (names.get(entry.accountId) ?? "Former member") : "You";
    const what = entry.action === "allowed" || entry.action === "refused" ? entry.resource : "";
    return `${new Date(entry.at).toLocaleString()} · ${who} · ${ACTIONS[entry.action] ?? entry.action}${what ? ` ${what.split(" ").slice(0, 2).join(" ")}` : ""}`;
  });
  return <SettingsRow label="Recent activity" hint={lines.join("\n")} />;
}
