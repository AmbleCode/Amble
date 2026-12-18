// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/chatExport.ts and src/main/index.ts (saveChatExport) at 400e2399, and
// github.com/kaishi00/hermes-conduit, Conduit/Services/AppState+ChatExport.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: reads the chat over the app's connection to its computer, and saves through
// Amble's device file save (save dialog, browser download or share sheet).
import { Alert } from "react-native";
import { isNative } from "@/constants/platform";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import { i18n } from "@/i18n/i18next";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { chatExportJson, chatExportName } from "./export-file";
import { fetchChatHistory, type ChatExportClient } from "./history";

export interface ChatExportPorts {
  client(agentId: string, serverId?: string): ChatExportClient | null;
  save: typeof saveFileToDevice;
  tell(message: string): void;
}

function clientFor(agentId: string, serverId?: string): ChatExportClient | null {
  if (serverId) return getHostRuntimeStore().getClient(serverId);
  // A tab names its agent only; the computer that owns it is the session holding the agent.
  for (const [id, session] of Object.entries(useSessionStore.getState().sessions))
    if (session.agents.has(agentId) || session.agentDetails.has(agentId))
      return getHostRuntimeStore().getClient(id);
  return null;
}

function tell(message: string) {
  if (isNative) Alert.alert(message);
  else globalThis.alert?.(message);
}

const defaultPorts: ChatExportPorts = { client: clientFor, save: saveFileToDevice, tell };
const running = new Set<string>();

/**
 * Export Chat: the chat's row and every message as JSON, saved where the person picks on desktop
 * and offered in the share sheet on a phone. A failure is told; a cancelled save says nothing.
 */
export async function exportChat(
  agentId: string,
  serverId?: string,
  ports: ChatExportPorts = defaultPorts,
) {
  // One export of a chat at a time: a second press while a long chat is read would race the first.
  if (running.has(agentId)) return;
  running.add(agentId);
  try {
    const client = ports.client(agentId, serverId);
    if (!client) throw new Error("CHAT_EXPORT_NOT_CONNECTED");
    const { agent, entries } = await fetchChatHistory(client, agentId);
    const json = chatExportJson(
      {
        id: agentId,
        title: agent.title,
        provider: agent.runtimeInfo?.provider ?? agent.provider,
        model: agent.runtimeInfo?.model ?? agent.model,
        cwd: agent.cwd,
        createdAt: agent.createdAt,
      },
      entries,
    );
    await ports.save(new TextEncoder().encode(json), chatExportName(agent.title ?? "", agentId), {
      isActive: () => true,
      unbounded: true,
      mimeType: "application/json",
    });
  } catch (error) {
    const gone = error instanceof Error && error.message === "CHAT_EXPORT_NOT_FOUND";
    ports.tell(i18n.t(gone ? "chatExport.gone" : "chatExport.failed"));
  } finally {
    running.delete(agentId);
  }
}
