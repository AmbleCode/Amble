import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRetainedPanelActive } from "@/components/retained-panel";
import type {
  SharedSongSpecialist,
  SongSpecialistsRequest,
} from "@getpaseo/protocol/song-specialists";
import type { Dot } from "../model";
import {
  sharingMutation,
  sharingReview,
  botsSharingError,
  type BotsSharingHost,
  type BotsSharingPorts,
} from "./model";

export function useBotsSharingSettings(
  dot: Dot,
  hosts: readonly BotsSharingHost[],
  ports: BotsSharingPorts,
  active: boolean,
) {
  const { t } = useTranslation();
  const parentActive = useRetainedPanelActive();
  const [serverId, setServerId] = useState("");
  const [audience, setAudience] = useState<"owner" | "developer">("owner");
  const [projectId, setProjectId] = useState("");
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [record, setRecord] = useState<SharedSongSpecialist | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const pending = useRef<SongSpecialistsRequest | null>(null);
  const epoch = useRef(0);
  const available =
    active && parentActive && hosts.some((host) => host.serverId === serverId && host.available);
  const selected = useRef({ serverId, available });
  selected.current = { serverId, available };
  const invalidate = useCallback(() => {
    epoch.current++;
  }, []);
  const refresh = useCallback(async () => {
    if (!serverId || !selected.current.available) return;
    const token = ++epoch.current;
    setBusy(true);
    setCanManage(false);
    setRecord(null);
    setNotice("");
    try {
      const result = await ports.request(serverId, { action: "read", id: dot.id });
      const list = result.canManage ? await ports.projects(serverId) : [];
      if (
        token !== epoch.current ||
        selected.current.serverId !== serverId ||
        !selected.current.available
      )
        return;
      const next = result.records.find((row) => row.id === dot.id) ?? null;
      setRecord(next);
      setCanManage(result.canManage);
      setProjects(list);
      setAudience(next?.minimumRole ?? "owner");
      setProjectId(next?.projectId ?? "");
      pending.current = null;
    } catch (error) {
      if (token === epoch.current) setNotice(t(botsSharingError(error)));
    } finally {
      if (token === epoch.current) setBusy(false);
    }
  }, [dot.id, ports, serverId, t]);
  useEffect(() => {
    if (available) void refresh();
    return invalidate;
  }, [available, refresh, invalidate]);
  const chooseHost = useCallback(
    (value: string) => {
      invalidate();
      pending.current = null;
      setCanManage(false);
      setRecord(null);
      setProjects([]);
      setNotice("");
      setBusy(false);
      setServerId(value);
    },
    [invalidate],
  );
  const publish = useCallback(
    async (stop: boolean) => {
      if (!available || !canManage || busy || pending.current) return;
      const token = ++epoch.current;
      const request = sharingMutation({
        dot,
        record,
        stop,
        audience,
        projectId,
        requestId: ports.createId(),
      });
      const review = sharingReview(
        stop,
        audience,
        hosts.find((host) => host.serverId === serverId)?.label ?? serverId,
        projects.find((project) => project.id === projectId)?.name ?? projectId,
      );
      setBusy(true);
      try {
        const approved = await ports.confirm({
          title: t(review.title),
          message: t(review.message, review.values),
          confirmLabel: t(review.confirmLabel),
          destructive: stop,
        });
        if (!approved || token !== epoch.current || !selected.current.available) return;
        pending.current = request;
        const result = await ports.request(serverId, request);
        if (token !== epoch.current || !selected.current.available) return;
        pending.current = null;
        setRecord(result.records.find((row) => row.id === dot.id) ?? null);
        setNotice(
          stop
            ? t("Sharing stopped. Private copies are retained.")
            : t("Specialist shared. Later local edits require Update shared specialist."),
        );
      } catch (error) {
        if (token === epoch.current) setNotice(t(botsSharingError(error)));
      } finally {
        if (token === epoch.current) setBusy(false);
      }
    },
    [
      audience,
      available,
      busy,
      canManage,
      dot,
      hosts,
      ports,
      projectId,
      projects,
      record,
      serverId,
      t,
    ],
  );
  const share = useCallback(() => {
    void publish(false);
  }, [publish]);
  const stop = useCallback(() => {
    void publish(true);
  }, [publish]);
  const changeAudience = useCallback(
    (value: string) => setAudience(value === "developer" ? "developer" : "owner"),
    [],
  );
  return {
    serverId,
    audience,
    projectId,
    projects,
    record,
    canManage,
    busy,
    notice,
    available,
    pending: pending.current !== null,
    chooseHost,
    changeAudience,
    setProjectId,
    refresh,
    share,
    stop,
  };
}
