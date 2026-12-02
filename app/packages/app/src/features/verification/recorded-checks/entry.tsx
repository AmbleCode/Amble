import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import { getIsElectron } from "@/constants/platform";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspace } from "@/stores/session-store-hooks";
import { useProjectTestsAction } from "@/features/app-development/app-preview";
import {
  buildTerminalsQueryKey,
  upsertCreatedTerminalPayload,
  type ListTerminalsPayload,
} from "@/screens/workspace/terminals/state";
import { recordingTarget } from "./contracts";
import {
  canRetainRecordingDraft,
  readRecordingDraft,
  recordedDraftKey,
  retainRecordingDraft,
} from "./drafts";
import { openRecording } from "./model";
import { RecordedChecksSheet } from "./sheet";

export interface RecordedChecksInput {
  serverId: string;
  workspaceId: string;
  url: string;
  active: boolean;
  privatePreview?: boolean;
}

function recordingDisabledReason(
  targetReason: string | null,
  cwd: string,
  client: unknown,
  draftKey: string,
): string | null {
  if (targetReason !== null) return targetReason;
  if (!cwd || !client) return "The current workspace is unavailable.";
  if (!canRetainRecordingDraft(draftKey))
    return "Save existing recording drafts before starting another.";
  return null;
}

/** Compose the returned sheet outside a menu portal's lifetime. Opening starts no process. */
export function useRecordedChecks({
  serverId,
  workspaceId,
  url,
  active,
  privatePreview = false,
}: RecordedChecksInput) {
  const host = useHostRuntimeSnapshot(serverId);
  const localServer = useLocalDaemonServerId();
  const workspace = useWorkspace(serverId, workspaceId);
  const canWrite = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write") === true,
  );
  const tests = useProjectTestsAction({ serverId, workspaceId });
  const query = useQueryClient();
  const cwd = workspace?.workspaceDirectory ?? "";
  const target = recordingTarget({
    local: getIsElectron() && localServer === serverId,
    active,
    connected: host?.connectionStatus === "online",
    writable: canWrite,
    privatePreview,
    url,
    scripts: workspace?.scripts ?? [],
  });
  const draftKey = recordedDraftKey(serverId, workspaceId, cwd, url);
  const key = JSON.stringify([draftKey, host?.clientGeneration, host?.connectionEpoch]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const reason = recordingDisabledReason(target.reason, cwd, host?.client, draftKey);
  const latest = useRef({ key, allowed: !reason, openKey, run: tests.runSelected });
  latest.current = { key, allowed: !reason, openKey, run: tests.runSelected };
  const client = host?.client;
  const model = useMemo(
    () =>
      client && cwd
        ? openRecording({
            client,
            cwd,
            workspaceId,
            url: target.url ?? url,
            createId: () => randomUUID().replace(/-/g, ""),
            draft: readRecordingDraft(draftKey),
            retain: (draft) => retainRecordingDraft(draftKey, draft),
            current: () =>
              latest.current.key === key &&
              latest.current.allowed &&
              latest.current.openKey === key,
            run: (file, hash, current) => latest.current.run(file, hash, current),
            terminalCreated: (terminal) =>
              query.setQueryData<ListTerminalsPayload>(
                buildTerminalsQueryKey(serverId, cwd, workspaceId),
                (previous) =>
                  upsertCreatedTerminalPayload({
                    current: previous,
                    terminal,
                    workspaceDirectory: cwd,
                  }),
              ),
          })
        : null,
    [client, cwd, workspaceId, target.url, url, draftKey, key, query, serverId],
  );
  useEffect(() => {
    model?.activate();
    return () => model?.dispose();
  }, [model]);
  useEffect(() => {
    if (reason) {
      model?.close();
      setOpenKey(null);
    }
  }, [reason, model]);
  useEffect(() => {
    setOpenKey((previous) => (previous === key ? previous : null));
  }, [key]);
  const open = useCallback(() => {
    if (!reason && model) setOpenKey(key);
  }, [reason, model, key]);
  const close = useCallback(() => {
    model?.close();
    setOpenKey(null);
  }, [model]);
  return {
    available: !reason && Boolean(model),
    disabledReason: reason,
    open,
    sheet: model ? (
      <RecordedChecksSheet
        key={key}
        model={model}
        visible={openKey === key && active && canWrite}
        context={`${serverId} · ${workspaceId} · ${url}`}
        disabledReason={reason}
        onClose={close}
      />
    ) : null,
  };
}
