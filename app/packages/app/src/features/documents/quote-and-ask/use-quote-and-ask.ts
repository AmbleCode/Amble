import { useCallback, useState } from "react";
import { useSessionStore } from "@/stores/session-store";
import { useFormPreferences } from "@/hooks/use-form-preferences";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { openWorkspaceTargetAtLocation } from "@/workspace-tabs/open-beside";
import {
  buildQuoteAndAskPrompt,
  chooseQuoteAndAskModel,
  normalizeQuote,
  type RecentAgentChoice,
} from "./seed";

export type QuoteAndAskFailure = "noModel" | "disconnected" | "failed";

export interface QuoteAndAsk {
  /** Sends the quote and the document path to a new chat beside the document. */
  ask(selection: string): Promise<boolean>;
  busy: boolean;
  failure: QuoteAndAskFailure | null;
  clearFailure(): void;
}

/**
 * Starts a side chat about a selected passage through the ordinary agent-creation path. Nothing is
 * sent until `ask` runs, and what is sent is the passage and the document's workspace path only.
 */
export function useQuoteAndAsk(input: {
  serverId: string;
  workspaceId: string;
  /** The document's path relative to the workspace. */
  path: string;
}): QuoteAndAsk {
  const { serverId, workspaceId, path } = input;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<QuoteAndAskFailure | null>(null);
  const { preferences } = useFormPreferences();

  const ask = useCallback(
    async (selection: string) => {
      const quote = normalizeQuote(selection);
      if (!quote) return false;
      const session = useSessionStore.getState().sessions[serverId];
      const client = session?.client;
      if (!session || !client) {
        setFailure("disconnected");
        return false;
      }
      const defaultProvider = preferences.provider;
      const chosen = chooseQuoteAndAskModel({
        workspaceId,
        agents: [...session.agents.values()].map(
          (agent): RecentAgentChoice => ({
            provider: agent.provider,
            model: agent.model,
            updatedAt: agent.lastActivityAt ?? agent.updatedAt,
            workspaceId: agent.workspaceId,
            archivedAt: agent.archivedAt,
            background: agent.background,
          }),
        ),
        defaults: {
          provider: defaultProvider,
          model: defaultProvider
            ? preferences.providerPreferences?.[defaultProvider]?.model
            : undefined,
        },
      });
      const workspaceDirectory = session.workspaces.get(workspaceId)?.workspaceDirectory;
      if (!chosen || !workspaceDirectory) {
        setFailure("noModel");
        return false;
      }
      setBusy(true);
      setFailure(null);
      try {
        const agent = await client.createAgent({
          config: {
            provider: chosen.provider,
            cwd: workspaceDirectory,
            ...(chosen.model ? { model: chosen.model } : {}),
          },
          workspaceId,
          initialPrompt: buildQuoteAndAskPrompt({ path, quote }),
          confirmRemoteAgent: true,
        });
        const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
        if (workspaceKey) {
          openWorkspaceTargetAtLocation({
            workspaceKey,
            target: { kind: "agent", agentId: agent.id },
            location: "side",
          });
        }
        return true;
      } catch {
        setFailure("failed");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [path, preferences, serverId, workspaceId],
  );

  const clearFailure = useCallback(() => setFailure(null), []);
  return { ask, busy, failure, clearFailure };
}
