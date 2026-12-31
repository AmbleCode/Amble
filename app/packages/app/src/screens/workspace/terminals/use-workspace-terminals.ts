// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { TerminalProfile } from "@getpaseo/protocol/messages";
import { createTerminalId } from "@getpaseo/protocol/terminal-id";
import { useShallow } from "zustand/shallow";
import { useHostFeature } from "@/runtime/host-features";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import {
  selectPendingTerminalIds,
  startPendingTerminal,
  usePendingTerminalStore,
} from "@/terminal/pending-terminals";
import { resolveTerminalProfileLaunch } from "@getpaseo/protocol/terminal-profiles";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { useTranslation } from "react-i18next";
import { useReplicaQuery } from "@/data/query";
import { workspaceTerminalsPushRoute } from "@/data/push-router";
import { getActiveTerminalDefaultColors } from "@/utils/terminal-default-colors";
import {
  buildTerminalsQueryKey,
  canCreateWorkspaceTerminal,
  collectKnownTerminalIds,
  collectScriptTerminalIds,
  collectStandaloneTerminalIds,
  reconcilePendingScriptTerminals,
  type ListTerminalsPayload,
  upsertCreatedTerminalPayload,
} from "@/screens/workspace/terminals/state";

export type TerminalTabDestination =
  | { kind: "open"; paneId?: string }
  | { kind: "replace"; tabId: string };

interface PendingTerminalCreateInput {
  destination: TerminalTabDestination;
  profile?: TerminalProfile;
}

interface UseWorkspaceTerminalsInput {
  client: DaemonClient | null;
  isConnected: boolean;
  isRouteFocused: boolean;
  normalizedServerId: string;
  normalizedWorkspaceId: string;
  workspaceDirectory: string | null;
  workspaceScripts: WorkspaceDescriptor["scripts"];
  hasHydratedWorkspaces: boolean;
  isMissingWorkspaceDirectory: boolean;
  onTerminalCreated: (input: { terminalId: string; destination: TerminalTabDestination }) => void;
  onScriptTerminalSelected: (terminalId: string, background?: boolean) => void;
  onWorkspacePathUnavailable: () => void;
  onTerminalCreateQueued: () => void;
  onTerminalCreateFailed: (reason: string) => void;
}

export function useWorkspaceTerminals(input: UseWorkspaceTerminalsInput) {
  const {
    client,
    isConnected,
    isRouteFocused,
    normalizedServerId,
    normalizedWorkspaceId,
    workspaceDirectory,
    workspaceScripts,
    hasHydratedWorkspaces,
    isMissingWorkspaceDirectory,
    onTerminalCreated,
    onScriptTerminalSelected,
    onWorkspacePathUnavailable,
    onTerminalCreateQueued,
    onTerminalCreateFailed,
  } = input;
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [pendingCreateInput, setPendingCreateInput] = useState<PendingTerminalCreateInput | null>(
    null,
  );
  const canCreateNow = useMemo(
    () => canCreateWorkspaceTerminal({ isRouteFocused, client, isConnected, workspaceDirectory }),
    [isRouteFocused, client, isConnected, workspaceDirectory],
  );
  const queryKey = useMemo(
    () =>
      buildTerminalsQueryKey(normalizedServerId, workspaceDirectory, normalizedWorkspaceId || null),
    [normalizedServerId, normalizedWorkspaceId, workspaceDirectory],
  );
  const paneWorkspaceId = normalizedWorkspaceId || undefined;

  const query = useReplicaQuery({
    queryKey,
    enabled: canCreateNow,
    pushEvent: "terminals_changed",
    meta: workspaceTerminalsPushRoute({
      enabled: canCreateNow,
      serverId: normalizedServerId,
      cwd: workspaceDirectory ?? "",
      ...(paneWorkspaceId ? { workspaceId: paneWorkspaceId } : {}),
    }),
    queryFn: async () => {
      if (!client || !workspaceDirectory) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (paneWorkspaceId) {
        return await client.listTerminals(workspaceDirectory, undefined, {
          workspaceId: paneWorkspaceId,
        });
      }
      return await client.listTerminals(workspaceDirectory, undefined, {});
    },
  });
  const terminals = useMemo(() => query.data?.terminals ?? [], [query.data]);
  const liveTerminalIds = useMemo(() => terminals.map((terminal) => terminal.id), [terminals]);
  const [pendingScriptTerminalIds, setPendingScriptTerminalIds] = useState<Map<string, number>>(
    () => new Map(),
  );

  useEffect(() => {
    setPendingScriptTerminalIds(new Map());
  }, [normalizedServerId, normalizedWorkspaceId]);

  const dataUpdatedAt = query.dataUpdatedAt;
  useEffect(() => {
    setPendingScriptTerminalIds(reconcilePendingScriptTerminals(liveTerminalIds, dataUpdatedAt));
  }, [liveTerminalIds, dataUpdatedAt]);

  // A tab opened ahead of the host must not be pruned before the list names its terminal.
  const openingTerminalIds = usePendingTerminalStore(
    useShallow((state) =>
      selectPendingTerminalIds(state.terminals, normalizedServerId, normalizedWorkspaceId),
    ),
  );
  const knownTerminalIds = useMemo(
    () =>
      Array.from(
        new Set([
          ...collectKnownTerminalIds({ liveTerminalIds, pendingScriptTerminalIds }),
          ...openingTerminalIds,
        ]),
      ),
    [liveTerminalIds, pendingScriptTerminalIds, openingTerminalIds],
  );
  const scriptTerminalIds = useMemo(
    () => collectScriptTerminalIds({ pendingScriptTerminalIds, scripts: workspaceScripts }),
    [pendingScriptTerminalIds, workspaceScripts],
  );
  const standaloneTerminalIds = useMemo(
    () => collectStandaloneTerminalIds({ terminals, scriptTerminalIds }),
    [scriptTerminalIds, terminals],
  );

  const createMutation = useMutation({
    mutationFn: async (_input: PendingTerminalCreateInput) => {
      if (!client || !workspaceDirectory) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const profile = _input.profile ? resolveTerminalProfileLaunch(_input.profile, "") : undefined;
      const defaultColors = getActiveTerminalDefaultColors();
      const payload = profile
        ? await client.createTerminal(workspaceDirectory, profile.name, undefined, {
            command: profile.command,
            args: profile.args,
            workspaceId: normalizedWorkspaceId || undefined,
            defaultColors,
          })
        : await client.createTerminal(workspaceDirectory, undefined, undefined, {
            workspaceId: normalizedWorkspaceId || undefined,
            defaultColors,
          });
      // The daemon reports a failed spawn (e.g. a profile command that isn't
      // installed) via payload.error with a null terminal. Surface it instead
      // of silently treating the create as a no-op success.
      if (!payload.terminal && payload.error) {
        throw new Error(payload.error);
      }
      return payload;
    },
    onSuccess: (payload, createInput) => {
      const createdTerminal = payload.terminal;
      if (createdTerminal) {
        queryClient.setQueryData<ListTerminalsPayload>(queryKey, (current) =>
          upsertCreatedTerminalPayload({
            current,
            terminal: createdTerminal,
            workspaceDirectory,
          }),
        );
      }

      void queryClient.invalidateQueries({ queryKey });
      if (createdTerminal) {
        onTerminalCreated({
          terminalId: createdTerminal.id,
          destination: createInput.destination,
        });
      }
    },
    onError: (error: unknown) => {
      onTerminalCreateFailed(error instanceof Error ? error.message : String(error));
    },
  });
  // useMutation returns a new object on every render; depend on its stable
  // mutate and its pending flag so createTerminal keeps its identity.
  const { mutate: mutateCreate, isPending: isCreatePending } = createMutation;
  useEffect(() => {
    if (!pendingCreateInput) {
      return;
    }

    if (canCreateNow && !isCreatePending) {
      const pendingInput = pendingCreateInput;
      setPendingCreateInput(null);
      mutateCreate(pendingInput);
      return;
    }

    if (hasHydratedWorkspaces && isMissingWorkspaceDirectory) {
      setPendingCreateInput(null);
      onWorkspacePathUnavailable();
    }
  }, [
    canCreateNow,
    hasHydratedWorkspaces,
    isCreatePending,
    isMissingWorkspaceDirectory,
    mutateCreate,
    onWorkspacePathUnavailable,
    pendingCreateInput,
  ]);

  const supportsClientId = useHostFeature(normalizedServerId, "terminalCreateWithId");

  /** Opens the tab at once and lets the host catch up. Needs a host that takes our id. */
  const openTerminalNow = useCallback(
    (createInput: PendingTerminalCreateInput, directory: string) => {
      const terminalId = createTerminalId();
      const workspaceId = normalizedWorkspaceId || undefined;
      const launch = createInput.profile
        ? resolveTerminalProfileLaunch(createInput.profile, "")
        : undefined;
      const getClient = () => getHostRuntimeStore().getClient(normalizedServerId) ?? client;
      startPendingTerminal(
        { terminalId, serverId: normalizedServerId, workspaceId: normalizedWorkspaceId },
        {
          create: async () => {
            const current = getClient();
            if (!current) {
              return { kind: "failed", reason: t("workspace.terminal.hostDisconnected") };
            }
            const payload = await current.createTerminal(directory, launch?.name, undefined, {
              terminalId,
              ...(launch ? { command: launch.command, args: launch.args } : {}),
              workspaceId,
              defaultColors: getActiveTerminalDefaultColors(),
            });
            const createdTerminal = payload.terminal;
            // "In use" answers a retry whose first attempt did reach the host.
            if (!createdTerminal && payload.error !== "terminal_id_in_use") {
              return {
                kind: "failed",
                reason: payload.error ?? t("workspace.terminal.hostDisconnected"),
              };
            }
            if (createdTerminal) {
              queryClient.setQueryData<ListTerminalsPayload>(queryKey, (cached) =>
                upsertCreatedTerminalPayload({
                  current: cached,
                  terminal: createdTerminal,
                  workspaceDirectory: directory,
                }),
              );
            }
            void queryClient.invalidateQueries({ queryKey });
            return { kind: "created" };
          },
          discard: () => {
            void getClient()
              ?.killTerminal(terminalId)
              .catch(() => undefined)
              .finally(() => void queryClient.invalidateQueries({ queryKey }));
          },
        },
      );
      onTerminalCreated({ terminalId, destination: createInput.destination });
    },
    [
      client,
      normalizedServerId,
      normalizedWorkspaceId,
      onTerminalCreated,
      queryClient,
      queryKey,
      t,
    ],
  );

  const createTerminal = useCallback(
    (createInput: PendingTerminalCreateInput) => {
      if (isCreatePending || pendingCreateInput) {
        return;
      }

      if (canCreateNow) {
        if (supportsClientId && workspaceDirectory) {
          openTerminalNow(createInput, workspaceDirectory);
          return;
        }
        mutateCreate(createInput);
        return;
      }

      if (hasHydratedWorkspaces && isMissingWorkspaceDirectory) {
        onWorkspacePathUnavailable();
        return;
      }

      setPendingCreateInput(createInput);
      onTerminalCreateQueued();
    },
    [
      canCreateNow,
      hasHydratedWorkspaces,
      isCreatePending,
      isMissingWorkspaceDirectory,
      mutateCreate,
      onTerminalCreateQueued,
      onWorkspacePathUnavailable,
      openTerminalNow,
      pendingCreateInput,
      supportsClientId,
      workspaceDirectory,
    ],
  );

  const handleScriptTerminalStarted = useCallback(
    (terminalId: string, background?: boolean) => {
      setPendingScriptTerminalIds((pendingTerminalIds) => {
        if (pendingTerminalIds.get(terminalId) === query.dataUpdatedAt) {
          return pendingTerminalIds;
        }
        const nextTerminalIds = new Map(pendingTerminalIds);
        nextTerminalIds.set(terminalId, query.dataUpdatedAt);
        return nextTerminalIds;
      });
      onScriptTerminalSelected(terminalId, background);
      void queryClient.invalidateQueries({ queryKey });
    },
    [onScriptTerminalSelected, query.dataUpdatedAt, queryClient, queryKey],
  );

  const handleViewScriptTerminal = useCallback(
    (terminalId: string) => {
      onScriptTerminalSelected(terminalId);
    },
    [onScriptTerminalSelected],
  );

  return {
    canCreateNow,
    createMutation,
    createTerminal,
    handleScriptTerminalStarted,
    handleViewScriptTerminal,
    hasSettled: query.isSuccess || query.isError,
    knownTerminalIds,
    liveTerminalIds,
    pendingCreateInput,
    query,
    queryKey,
    standaloneTerminalIds,
    terminals,
  };
}
