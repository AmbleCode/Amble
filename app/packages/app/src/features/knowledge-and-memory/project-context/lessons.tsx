import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSessionStore, type Agent } from "@/stores/session-store";
import {
  openProjectLessons,
  type LessonEvidence,
  type ProjectLessonsRequest,
} from "@/features/knowledge-and-memory/project-lessons";
import type { MemoryCaptureSource } from "@/features/knowledge-and-memory/project-memory";
import type { EngineeringClient } from "./task-preparation";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";

/** Resolve only the explicitly displayed source IDs to host-owned evidence revisions. */
export function useContextLessons(input: {
  serverId: string;
  projectId: string;
  workspaceId?: string;
  cwd: string;
  agent: Agent | null;
  client: Partial<EngineeringClient> | null;
  active: boolean;
  sources: MemoryCaptureSource[];
}) {
  const enabled = useSessionStore((state) => {
    const info = state.sessions[input.serverId]?.serverInfo;
    return (
      info?.features?.agentEngineering === true &&
      info.permissions?.includes("daemon.manage") === true
    );
  });
  const [model] = useState(() =>
    openProjectLessons(`${input.serverId}:${input.projectId}:${input.cwd}`, input.projectId),
  );
  const [evidence, setEvidence] = useState<{ reference: LessonEvidence; label: string }[]>([]);
  const generation = useRef(0);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const workspaceId = input.workspaceId ?? input.agent?.workspaceId;
  const agentId = input.agent?.id;
  const agentWorkspaceId = input.agent?.workspaceId;
  const agentCwd = input.agent?.cwd;
  const uiCwd = normalizeWorkspacePath(input.cwd);
  const scope = useMemo(
    () =>
      agentId !== undefined &&
      workspaceId &&
      agentCwd !== undefined &&
      uiCwd !== null &&
      normalizeWorkspacePath(agentCwd) === uiCwd &&
      agentWorkspaceId === workspaceId
        ? { projectId: input.projectId, workspaceId, agentId, cwd: agentCwd }
        : null,
    [input.projectId, workspaceId, agentId, agentCwd, agentWorkspaceId, uiCwd],
  );
  const client = input.client;
  const port = useMemo(
    () =>
      enabled && scope && client?.agentEngineering
        ? {
            async execute(request: ProjectLessonsRequest) {
              const result = await client.agentEngineering!({
                ...scope,
                input: { action: "project.lessons", request },
              });
              if (result.action !== "project.lessons")
                throw new Error("PROJECT_LESSONS_SCOPE_CHANGED");
              return result.result;
            },
          }
        : null,
    [enabled, scope, client],
  );
  useLayoutEffect(() => {
    model.configure({ scopeKey: model.scopeKey, port, active: input.active });
    return () => model.configure({ scopeKey: model.scopeKey, port: null, active: false });
  }, [model, port, input.active]);
  const committedSources = input.sources.filter(
    (row) => row.messageId && row.conversationId === scope?.agentId,
  );
  const sourceIds = committedSources.map((row) => row.messageId).join("\0");
  useLayoutEffect(() => {
    const owner = generation;
    owner.current++;
    setEvidence([]);
    setLoadingEvidence(false);
    setEvidenceError(null);
    return () => {
      owner.current++;
    };
  }, [scope, client, input.active, enabled, sourceIds]);
  const loadEvidence = async () => {
    if (
      !input.active ||
      !enabled ||
      !scope ||
      !client?.agentEngineering ||
      !committedSources.length
    )
      return;
    const owned = ++generation.current;
    setLoadingEvidence(true);
    setEvidenceError(null);
    try {
      const result = await client.agentEngineering({
        ...scope,
        input: {
          action: "project.evidence",
          conversationId: scope.agentId,
          messageIds: [...new Set(committedSources.map((row) => row.messageId!))].slice(0, 20),
        },
      });
      if (owned !== generation.current || result.action !== "project.evidence") return;
      setEvidence(
        result.evidence.map((reference) => {
          const message = committedSources.find((row) => row.messageId === reference.id);
          const preview = message?.text.replace(/\s+/g, " ").slice(0, 100);
          return {
            reference,
            label: `${reference.kind === "user-correction" ? "User message" : "Assistant message"} · ${preview ?? reference.id} · ${message?.timestamp ?? reference.revision}`,
          };
        }),
      );
    } catch {
      if (owned === generation.current) {
        setEvidence([]);
        setEvidenceError(
          "Lesson evidence is unavailable. Retry while this conversation is connected.",
        );
      }
    } finally {
      if (owned === generation.current) setLoadingEvidence(false);
    }
  };
  return {
    model,
    evidence,
    loadEvidence,
    loadingEvidence,
    evidenceError,
    canLoad: !!port && committedSources.length > 0 && !loadingEvidence,
  };
}
