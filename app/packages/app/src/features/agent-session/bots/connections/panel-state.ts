import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SongConnectionAction } from "@getpaseo/protocol/song-connections";
import {
  standingFailure,
  standingList,
  standingToolKey,
  type StandingEntry,
  type StandingFailure,
} from "./standing-model";
import type { BotsConnectionsPanelPorts } from "./panel";
import type { BotsConnectionsTarget } from "./model";
import { useBotsConnectionsModel } from "./use-model";

type Confirmation = Parameters<BotsConnectionsPanelPorts["confirm"]>[0];

function useConnectionActivity(
  ports: BotsConnectionsPanelPorts,
  active: boolean,
  serverId: string,
) {
  const activity = useRef({ active, revision: 0, ports });
  const mounted = useRef(true);
  if (activity.current.active !== active) activity.current.revision++;
  activity.current.active = active;
  activity.current.ports = ports;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isActive = useCallback(
    () => mounted.current && activity.current.active && activity.current.ports.supports(serverId),
    [serverId],
  );
  const confirm = useCallback(
    async (input: Confirmation) => {
      if (!isActive()) return false;
      const revision = activity.current.revision;
      const accepted = await activity.current.ports.confirm(input);
      return accepted && isActive() && revision === activity.current.revision;
    },
    [isActive],
  );
  return { activity, isActive, confirm };
}

/** Presentation only: the existing exact-target model still owns requests, polling and decision recovery. */
export function useConnectionPresentation(
  target: BotsConnectionsTarget,
  ports: BotsConnectionsPanelPorts,
  active: boolean,
) {
  const { t } = useTranslation();
  const { model, state } = useBotsConnectionsModel(
    target,
    { request: ports.request, isCurrent: () => ports.supports(target.serverId) },
    active,
  );
  const { activity, isActive, confirm } = useConnectionActivity(ports, active, target.serverId);
  const [showSchema, setShowSchema] = useState(false);
  const [notice, setNotice] = useState("");
  const scope = useMemo(
    () => ({ agentId: target.agentId, dotId: target.dotId, workspaceId: target.workspaceId }),
    [target.agentId, target.dotId, target.workspaceId],
  );
  const snapshot = state.snapshot;
  const standing = useMemo(() => standingList(snapshot), [snapshot]);
  const [turningOff, setTurningOff] = useState<string | null>(null);
  const [standingNote, setStandingNote] = useState<{
    toolKey: string;
    kind: "off" | StandingFailure;
    code: string;
  } | null>(null);
  const sourcesSupported = ports.supportsSources?.(target.serverId) === true;
  const available =
    !!snapshot?.binding &&
    snapshot.nativeMcpSuppressed &&
    snapshot.binding.pageBindingRevision === snapshot.currentPageBindingRevision;
  const enabled = available && snapshot.global.enabled && snapshot.specialist.enabled;
  const disabled = !active || state.busy || !!state.pending;
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const retryDecision = useCallback(() => {
    void model.retryDecision();
  }, [model]);
  const recoverBinding = useCallback(() => {
    void model.recoverBinding();
  }, [model]);
  const recoverHistory = useCallback(() => {
    void model.recoverHistory();
  }, [model]);
  const selectServer = useCallback(
    (name: string) => {
      void model.selectServer(name);
    },
    [model],
  );
  const selectAction = useCallback(
    (id: string) => {
      setShowSchema(false);
      void model.selectAction(id);
    },
    [model],
  );
  const toggleSchema = useCallback(() => {
    if (isActive()) setShowSchema((current) => !current);
  }, [isActive]);
  const manageTools = useCallback(() => {
    if (isActive()) activity.current.ports.manageTools?.(target.serverId);
  }, [activity, isActive, target.serverId]);
  const continueConversation = useCallback(
    (action: SongConnectionAction) => {
      if (!isActive()) return;
      const revision = activity.current.revision;
      void activity.current.ports.continueConversation?.(target, action).catch(() => {
        if (isActive() && revision === activity.current.revision)
          setNotice(t("Could not prepare the conversation. The action was not replayed."));
      });
    },
    [activity, isActive, target, t],
  );
  const turnOffStanding = useCallback(
    async (entry: StandingEntry) => {
      if (!isActive() || model.getSnapshot().busy) return;
      const toolKey = standingToolKey(entry.serverName, entry.toolName);
      setTurningOff(entry.id);
      setStandingNote(null);
      const result = await model.execute({
        action: "revoke_standing",
        target: scope,
        standingId: entry.id,
      });
      setTurningOff(null);
      if (result?.type === "snapshot") setStandingNote({ toolKey, kind: "off", code: "" });
      else {
        const code = model.getSnapshot().error ?? "SONG_CONNECTIONS_UNAVAILABLE";
        setStandingNote({ toolKey, kind: standingFailure(code), code });
      }
    },
    [isActive, model, scope],
  );
  return useMemo(
    () => ({
      target,
      standing,
      turningOff,
      standingNote,
      turnOffStanding,
      scope,
      model,
      state,
      active,
      disabled,
      enabled,
      showSchema,
      notice,
      hasManageTools: !!ports.manageTools,
      hasContinueConversation: !!ports.continueConversation,
      sourcesSupported,
      isActive,
      confirm,
      refresh,
      retryDecision,
      recoverBinding,
      recoverHistory,
      selectServer,
      selectAction,
      toggleSchema,
      manageTools,
      continueConversation,
      setNotice,
    }),
    [
      target,
      standing,
      turningOff,
      standingNote,
      turnOffStanding,
      scope,
      model,
      state,
      active,
      disabled,
      enabled,
      showSchema,
      notice,
      ports.manageTools,
      ports.continueConversation,
      sourcesSupported,
      isActive,
      confirm,
      refresh,
      retryDecision,
      recoverBinding,
      recoverHistory,
      selectServer,
      selectAction,
      toggleSchema,
      manageTools,
      continueConversation,
    ],
  );
}
export type ConnectionPresentation = ReturnType<typeof useConnectionPresentation>;
