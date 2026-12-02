import { useHostOutdatedFor } from "@/features/host-presence/update-notices";
import { useEffect, useMemo, useState } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { openSkillEffectiveness, type SkillEffectivenessPort, type SkillVersion } from "./model";
import { SkillEffectivenessPanel } from "./panel";
import { useSessionStore } from "@/stores/session-store";

export function HostSkillEffectiveness(props: {
  serverId: string;
  projectId: string;
  skillId?: string;
  currentSkill?: SkillVersion;
  versions?: { skill: SkillVersion; label: string }[];
  runId?: string;
  active: boolean;
}) {
  return (
    <ScopedSkillEffectiveness
      key={`${props.serverId}:${props.projectId}:${props.skillId ?? "all"}`}
      {...props}
    />
  );
}
function ScopedSkillEffectiveness({
  serverId,
  projectId,
  skillId,
  currentSkill,
  versions = [],
  runId,
  active,
}: Parameters<typeof HostSkillEffectiveness>[0]) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "skillEffectiveness");
  const needsUpdate = useHostOutdatedFor(serverId, "skillEffectiveness");
  const agents = useSessionStore((state) => state.sessions[serverId]?.agents);
  const workspaces = useSessionStore((state) => state.sessions[serverId]?.workspaces);
  const sources = useMemo(
    () =>
      [...(agents?.values() ?? [])]
        .filter(
          (agent) =>
            !agent.archivedAt &&
            !!agent.workspaceId &&
            workspaces?.get(agent.workspaceId)?.projectId === projectId,
        )
        .map((agent) => ({
          id: agent.id,
          label: agent.title ?? agent.id,
          provider: agent.provider,
          model: agent.model,
        })),
    [agents, workspaces, projectId],
  );
  const [model] = useState(() =>
    openSkillEffectiveness(`${serverId}:${projectId}:${skillId ?? "all"}`),
  );
  const port = useMemo<SkillEffectivenessPort | null>(
    () =>
      client && connected && supported
        ? {
            execute: async (request) => {
              const result = await client.skillEffectiveness({ projectId, request });
              return result.type === "outcomes" && skillId
                ? { ...result, outcomes: result.outcomes.filter((row) => row.skill.id === skillId) }
                : result;
            },
          }
        : null,
    [client, connected, supported, projectId, skillId],
  );
  useEffect(() => {
    model.configure({ active, port });
    return () => model.configure({ active: false, port: null });
  }, [model, active, port]);
  useEffect(() => {
    model.setSources(sources);
  }, [model, sources]);
  return (
    <SkillEffectivenessPanel
      model={model}
      versions={versions}
      currentSkill={currentSkill}
      runId={runId}
      needsUpdate={needsUpdate}
    />
  );
}

/** Song workspace identity is resolved from canonical host state, never inferred from its page ID. */
export function PublishedSkillEffectiveness({
  serverId,
  workspaceId,
  skill,
  versions = [skill],
  active,
}: {
  serverId: string;
  workspaceId: string;
  skill: { id: string; digest: string; publishedAt: number; name: string };
  versions?: { id: string; digest: string; publishedAt: number; name: string }[];
  active: boolean;
}) {
  const projectId = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces.get(workspaceId)?.projectId ?? null,
  );
  const currentSkill = useMemo(
    () => ({ id: skill.id, version: String(skill.publishedAt), digest: skill.digest }),
    [skill.id, skill.publishedAt, skill.digest],
  );
  if (!projectId) return null;
  return (
    <HostSkillEffectiveness
      serverId={serverId}
      projectId={projectId}
      skillId={skill.id}
      currentSkill={currentSkill}
      versions={versions.map((row) => ({
        skill: { id: row.id, version: String(row.publishedAt), digest: row.digest },
        label: `${row.name} · ${row.publishedAt}`,
      }))}
      active={active}
    />
  );
}
