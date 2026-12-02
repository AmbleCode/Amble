import { useEffect, useMemo, useRef } from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import type { DotsData } from "./model";
import {
  createBotsRuntimeModel,
  BotsRuntimeControls,
  BotsRuntimePreflightError,
  type BotsRuntimeHost,
} from "./runtime/index";
import {
  requestBotsOwnerApprovals,
  requestBotsRuntime,
  supportsBotsOwnerApprovals,
} from "./host-capabilities";
import { generateDraftId } from "@/stores/draft-keys";

const STORAGE_KEY = "amble-song-runtime-v1";
// ADR-0108: the owner approves agent-prepared changes here, per computer.
const approvalPorts = { supported: supportsBotsOwnerApprovals, request: requestBotsOwnerApprovals };
/** Device intent survives reconnect; only host acknowledgements describe enforced pause. */
export function BotsRuntimeSettings({
  data,
  hosts,
}: {
  data: DotsData;
  hosts: readonly BotsRuntimeHost[];
}) {
  const current = useRef(data);
  current.current = data;
  const model = useMemo(
    () =>
      createBotsRuntimeModel({
        newId: generateDraftId,
        storage: {
          load: async () => {
            const raw = await AsyncStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
          },
          save: (value) => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value)),
        },
        request: async (hostId, request) => {
          if (request.action === "set_paused") {
            const chats = current.current.chats.filter(
              (chat) => chat.serverId === hostId && chat.agentId && chat.workspaceId,
            );
            const seen = new Set<string>();
            try {
              for (const chat of chats) {
                if (seen.has(chat.agentId!)) continue;
                seen.add(chat.agentId!);
                await requestBotsRuntime(hostId, {
                  action: "enroll_agent",
                  agentId: chat.agentId!,
                  dotId: chat.dotId,
                });
              }
            } catch (error) {
              // The pause/resume command is never sent when re-enrollment aborts.
              // Report that specific pre-request reason rather than a generic
              // failure so the person can see why nothing was written.
              throw new BotsRuntimePreflightError(
                error instanceof Error ? error.message : "SONG_RUNTIME_UNAVAILABLE",
              );
            }
          }
          return requestBotsRuntime(hostId, request);
        },
      }),
    [],
  );
  useEffect(() => {
    void model.load().then(() => model.refresh());
    return () => model.dispose();
  }, [model]);
  useEffect(() => {
    model.setHosts([...hosts]);
  }, [model, hosts]);
  return <BotsRuntimeControls model={model} approvalPorts={approvalPorts} />;
}
