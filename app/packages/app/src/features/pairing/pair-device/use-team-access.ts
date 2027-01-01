import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import type { PairDevicePreview } from "./services";
import { teamInvitationLink } from "@/features/mobile-viewer/client-preview/team-invitation";
import { shareableInvitationLink } from "@/features/pairing/invitation-link/relay-link";
import type { UserTarget } from "./batch-access";
import type { TeamBanEntry, TeamListEntry } from "./access-management";
import type { RunAccessAction } from "./access-management";

export type TeamExpiryPreset = "1h" | "24h" | "7d" | "custom";

const TEAM_EXPIRY_PRESET_MS: Record<Exclude<TeamExpiryPreset, "custom">, number> = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

export function teamExpiryMs(preset: TeamExpiryPreset, customHours: string): number | null {
  if (preset !== "custom") return TEAM_EXPIRY_PRESET_MS[preset];
  const hours = Number(customHours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 720) return null;
  return Math.round(hours * 3_600_000);
}

export interface TeamInviteResult {
  teamId: string;
  name: string;
  /** Clickable https landing link, used for the QR code and the copy field. */
  shareLink: string;
  expiresAt: number;
}

/**
 * One host-configured live stream, display only. The host's `targetRef` is a host
 * path and is never display or authority here; `displayLabel` is the only name, and
 * the id is the fallback.
 */
export interface TeamStreamSource {
  id: string;
  displayLabel?: string;
}

/**
 * What the host could tell us about its live streams. `unsupported` and a `ready`
 * list that happens to be empty are different faults: the first is a host too old
 * to name a stream at all, the second is a host with none configured, and the UI
 * must not present them the same way.
 */
export type TeamStreamSourceState =
  | { status: "loading" }
  | { status: "unsupported" }
  | { status: "unavailable" }
  | { status: "ready"; sources: readonly TeamStreamSource[] };

interface UseTeamAccessInput {
  clientPreview: PairDevicePreview | undefined;
  targets: UserTarget[];
  selectedTargets: string[];
  busy: boolean;
  buildDownloadsSupported?: boolean;
  run: RunAccessAction;
  /** Run before a link is made: it travels over Relay. */
  turnOnRelay: () => Promise<void>;
  setStatus: (message: string) => void;
}

/** Team invite state and bridge calls for the User access sheet. */
export function useTeamAccess({
  clientPreview,
  targets,
  selectedTargets,
  busy,
  buildDownloadsSupported = false,
  run,
  turnOnRelay,
  setStatus,
}: UseTeamAccessInput) {
  const { t } = useTranslation();
  const [allowBuildDownloads, setAllowBuildDownloads] = useState(false);
  const chosenTargets = targets.filter((item) =>
    selectedTargets.includes(`${item.workspaceId}:${item.scriptName}`),
  );
  const allPublished =
    buildDownloadsSupported &&
    chosenTargets.length === selectedTargets.length &&
    chosenTargets.length > 0 &&
    chosenTargets.every((item) => item.publishedBuild === true);
  const downloadsEligible =
    allPublished && chosenTargets.every((item) => item.buildDownloads === true);
  useEffect(() => {
    setAllowBuildDownloads(false);
  }, [selectedTargets]);
  useEffect(() => {
    if (!downloadsEligible) setAllowBuildDownloads(false);
  }, [downloadsEligible]);
  const [teamName, setTeamName] = useState("");
  const [teamExpiry, setTeamExpiry] = useState<TeamExpiryPreset>("24h");
  const [teamCustomHours, setTeamCustomHours] = useState("48");
  const [teamResult, setTeamResult] = useState<TeamInviteResult | null>(null);
  // One stream source for the whole team, chosen by the owner. Required from
  // 0.1.5: a team with no source can only be viewed on the host machine.
  const [teamStreamSourceId, setTeamStreamSourceId] = useState("");
  // Loaded by the host refresh alongside targets, devices and teams.
  const [teamStreamSources, setTeamStreamSources] = useState<TeamStreamSourceState>({
    status: "loading",
  });
  const [teams, setTeams] = useState<TeamListEntry[]>([]);

  const setTeamEntries = useCallback(
    (
      listed: {
        id: string;
        name: string;
        memberCount: number;
        inviteExpiresAt: number;
        targets: { workspaceId: string; scriptName: string }[];
        invitationActive: boolean;
      }[],
    ) => {
      setTeams(
        listed.map((team) => ({
          id: team.id,
          label: team.name,
          memberCount: team.memberCount,
          expiresAt: team.inviteExpiresAt,
          targets: team.targets.map((target) => ({ ...target })),
          invitationActive: team.invitationActive,
        })),
      );
    },
    [],
  );

  // The choice must still name a source this host currently reports, so a refresh
  // that retired it disables Create again instead of asking the host to refuse it.
  const chosenStreamSourceAvailable =
    teamStreamSources.status === "ready" &&
    teamStreamSources.sources.some((source) => source.id === teamStreamSourceId);

  const canCreateTeam =
    !busy &&
    !!teamName.trim() &&
    selectedTargets.length > 0 &&
    (allPublished || chosenStreamSourceAvailable) &&
    teamExpiryMs(teamExpiry, teamCustomHours) !== null;

  const approveTeam = useCallback(
    (refresh: () => Promise<unknown>) => {
      if (!clientPreview || !teamName.trim()) return;
      if (!selectedTargets.length) return;
      // Stated rather than defaulted: the host would refuse it anyway, and a
      // team that cannot be used off the host machine is worse than no team.
      if (!allPublished && !teamStreamSourceId) {
        setStatus(t("deviceList.team.chooseStream"));
        return;
      }
      const expiresInMs = teamExpiryMs(teamExpiry, teamCustomHours);
      if (!expiresInMs) {
        setStatus(t("deviceList.team.invalidExpiry"));
        return;
      }
      if (!clientPreview.teamCreate || !clientPreview.teamInvitation) {
        setStatus(t("deviceList.team.streamUnsupported"));
        return;
      }
      void run(async (publish) => {
        await turnOnRelay();
        const name = teamName.trim();
        const chosen = targets.filter((item) =>
          selectedTargets.includes(`${item.workspaceId}:${item.scriptName}`),
        );
        publish(() => setTeamResult(null));
        const created = (await clientPreview.teamCreate?.({
          name,
          expiresInMs,
          targets: chosen.map((item) => ({
            workspaceId: item.workspaceId,
            scriptName: item.scriptName,
          })),
          ...(!allPublished ? { streamSourceId: teamStreamSourceId } : {}),
          ...(allowBuildDownloads && downloadsEligible
            ? { allowBuildDownloads: true as const }
            : {}),
        }))!;
        const invitation = (await clientPreview.teamInvitation?.({ teamId: created.team.id }))!;
        const link = teamInvitationLink({
          code: invitation.code,
          teamId: invitation.teamId,
          expiresAt: invitation.expiresAt,
          offer: invitation.offer,
        });
        publish(() => {
          setTeamResult({
            teamId: created.team.id,
            name: created.team.name,
            shareLink: shareableInvitationLink(link),
            expiresAt: invitation.expiresAt,
          });
          setStatus(t("deviceList.team.ready", { name }));
        });
        await refresh();
      });
    },
    [
      run,
      turnOnRelay,
      clientPreview,
      teamName,
      teamExpiry,
      teamCustomHours,
      teamStreamSourceId,
      allPublished,
      allowBuildDownloads,
      downloadsEligible,
      selectedTargets,
      targets,
      setStatus,
      t,
    ],
  );

  const loadTeamMembers = useCallback(
    async (teamId: string) => {
      const result = await clientPreview?.teamMembers?.({ teamId });
      return (result?.members ?? []).map((member) => ({
        id: member.id,
        label: member.label,
        app:
          targets.find(
            (target) =>
              target.workspaceId === member.workspaceId && target.scriptName === member.scriptName,
          )?.title ?? member.scriptName,
      }));
    },
    [clientPreview, targets],
  );

  const kickTeamMembers = useCallback(
    async (teamId: string, deviceIds: string[]) => {
      if (!clientPreview?.teamKick) throw new Error("PAIR_DEVICE_FAILED");
      for (const deviceId of deviceIds) await clientPreview.teamKick({ teamId, deviceId });
    },
    [clientPreview],
  );

  const banTeamMembers = useCallback(
    async (teamId: string, deviceIds: string[]) => {
      if (!clientPreview?.teamBan) throw new Error("PAIR_DEVICE_FAILED");
      for (const deviceId of deviceIds) await clientPreview.teamBan({ teamId, deviceId });
    },
    [clientPreview],
  );

  const loadTeamBans = useCallback(
    async (teamId: string): Promise<TeamBanEntry[]> => {
      const result = await clientPreview?.teamBans?.({ teamId });
      return (result?.bans ?? []).map((ban) => {
        const entry: TeamBanEntry = {
          publicKey: ban.publicKey,
          label:
            ban.label ?? t("deviceList.team.identityFallback", { id: ban.publicKey.slice(0, 8) }),
          scope: ban.scope,
        };
        if (ban.teamId) entry.teamId = ban.teamId;
        return entry;
      });
    },
    [clientPreview, t],
  );

  const unbanTeamBans = useCallback(
    async (input: { teamId?: string; publicKey: string }) => {
      if (!clientPreview?.teamUnban) throw new Error("PAIR_DEVICE_FAILED");
      await clientPreview.teamUnban(input);
    },
    [clientPreview],
  );

  const deleteTeam = useCallback(
    async (teamId: string) => {
      if (!clientPreview?.teamDelete) throw new Error("PAIR_DEVICE_FAILED");
      await clientPreview.teamDelete({ teamId });
    },
    [clientPreview],
  );

  /** Mint the team's one live link on demand and copy it. Replaces any prior code. */
  const createTeamLink = useCallback(
    (teamId: string, name: string, refresh: () => Promise<unknown>) => {
      if (!clientPreview?.teamInvitation) {
        setStatus(t("deviceList.team.streamUnsupported"));
        return;
      }
      void run(async (publish) => {
        await turnOnRelay();
        const invitation = (await clientPreview.teamInvitation!({ teamId }))!;
        const link = teamInvitationLink({
          code: invitation.code,
          teamId: invitation.teamId,
          expiresAt: invitation.expiresAt,
          offer: invitation.offer,
        });
        await Clipboard.setStringAsync(shareableInvitationLink(link));
        publish(() => setStatus(t("deviceList.team.linkCopiedFor", { name })));
        await refresh();
      });
    },
    [run, turnOnRelay, clientPreview, setStatus, t],
  );

  const copyTeamLink = useCallback(() => {
    if (!teamResult) return;
    const link = teamResult.shareLink;
    void run(async (publish) => {
      await Clipboard.setStringAsync(link);
      publish(() => setStatus(t("deviceList.team.linkCopied")));
    });
  }, [run, teamResult, setStatus, t]);

  return {
    teamName,
    setTeamName,
    allPublished,
    downloadsEligible,
    allowBuildDownloads,
    setAllowBuildDownloads,
    teamExpiry,
    setTeamExpiry,
    teamCustomHours,
    setTeamCustomHours,
    teamResult,
    teams,
    setTeamEntries,
    canCreateTeam,
    teamStreamSourceId,
    setTeamStreamSourceId,
    teamStreamSources,
    setTeamStreamSources,
    approveTeam,

    loadTeamMembers,
    kickTeamMembers,
    banTeamMembers,
    loadTeamBans,
    unbanTeamBans,
    deleteTeam,
    createTeamLink,
    copyTeamLink,
  };
}
