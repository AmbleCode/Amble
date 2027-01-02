// Team access on one computer's Devices page: the same switch, people and invite as
// Settings > Account > Team, beside the paired devices.
import { useMemo, useState } from "react";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { useAccountUserId } from "@/features/account-billing/account/session/signed-in";
import { useHostFeature } from "@/runtime/host-features";
import { useHosts } from "@/runtime/host-runtime";
import { HostSharing } from "./computer-sharing";
import { sharedProject } from "./shared-project";
import { exchangeOrganization } from "./transport";
import { useTeam, type OrganizationExchange } from "./use-team";

export function ComputerTeamSection({ serverId }: { serverId: string }) {
  const userId = useAccountUserId();
  const supported = useHostFeature(serverId, "teamMemberAccess");
  if (!userId || !supported) return null;
  return <ComputerTeam key={`${userId}:${serverId}`} serverId={serverId} userId={userId} />;
}

export function ComputerTeam({
  serverId,
  userId,
  exchange = exchangeOrganization,
}: {
  serverId: string;
  userId: string;
  exchange?: OrganizationExchange;
}) {
  const { reply, error, busy, run, refresh } = useTeam(userId, exchange);
  const name = useHosts().find((host) => host.serverId === serverId)?.label ?? "this computer";
  const [project] = useState(() => sharedProject(serverId));
  const preselected = useMemo(() => (project ? [project] : []), [project]);
  const teamIds = useMemo(() => (reply?.organizations ?? []).map((team) => team.id), [reply]);
  const invite = useMemo(() => ({ busy, run, refresh }), [busy, run, refresh]);
  // Hidden until the account service answers, like the rest of Team.
  if (!reply) return null;
  const team = reply.organization;
  return (
    <SettingsSection title="Team" testID="computer-team">
      {team ? null : (
        <SettingsCard>
          <SettingsRow label="Create or join a team in Settings > Account." />
        </SettingsCard>
      )}
      {error ? (
        <SettingsCard>
          <SettingsRow label={error} />
        </SettingsCard>
      ) : null}
      <HostSharing
        serverId={serverId}
        name={name}
        team={team}
        userId={userId}
        teamIds={teamIds}
        invite={invite}
        preselected={preselected}
      />
    </SettingsSection>
  );
}
