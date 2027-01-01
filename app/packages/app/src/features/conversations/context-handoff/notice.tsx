import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import type { Theme } from "@/styles/theme";
import {
  HANDOFF_ACCEPT,
  HANDOFF_SUGGESTION,
  HANDOFF_SUGGESTION_DISMISSED,
  HANDOFF_SUGGESTION_ID,
  readHandoffSuggestion,
  readPreservedHandoff,
  suggestionTitle,
  type PreservedHandoff,
} from "./view";

export function ContextHandoffNotice({ serverId, agentId }: { serverId: string; agentId: string }) {
  return <AgentNotice key={`${serverId}:${agentId}`} serverId={serverId} agentId={agentId} />;
}

function reciprocalLink(
  agent: Agent | undefined,
  target: Agent | undefined,
  targetId: string | undefined,
  backlink: string,
): string | undefined {
  if (
    !agent?.workspaceId ||
    !target ||
    target.id === agent.id ||
    target.workspaceId !== agent.workspaceId ||
    target.labels[backlink] !== agent.id
  )
    return undefined;
  return targetId;
}

function noticeDescription(
  state: string | undefined,
  preparing: boolean,
  retainedSuccessor: boolean,
): string {
  if (preparing) return "Preparing a handoff and fresh context...";
  if (state === "continued_here")
    return "Continued here with a fresh context and handoff summary. Earlier messages remain in this chat.";
  if (state === "failed")
    return "Automatic handoff needs review. Your conversation is retained. Check any linked agent before continuing, or start a new chat with the handoff summary. (CONTEXT_HANDOFF_FAILED)";
  if (retainedSuccessor)
    return "Automatic handoff was canceled. The new agent is retained for you to inspect.";
  if (state === "continued") return "Work continues in a new agent with the handoff summary.";
  return "This agent continues from a handoff summary. Earlier conversation history stays in the previous chat.";
}

function currentDescription(input: {
  state: string | undefined;
  preparing: boolean;
  retainedSuccessor: boolean;
  suggestion: ReturnType<typeof readHandoffSuggestion>;
  accepting: boolean;
}): string | undefined {
  if (input.state) return noticeDescription(input.state, input.preparing, input.retainedSuccessor);
  if (!input.suggestion) return undefined;
  if (input.accepting) return "Starting a handoff with a fresh context...";
  return suggestionTitle(input.suggestion.kind);
}

function AgentNotice({ serverId, agentId }: { serverId: string; agentId: string }) {
  const client = useHostRuntimeClient(serverId);
  const agent = useSessionStore(
    (state) =>
      state.sessions[serverId]?.agents.get(agentId) ??
      state.sessions[serverId]?.agentDetails.get(agentId),
  );
  const [error, setError] = useState<"cancel" | "suggestion" | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const labels = agent?.labels ?? {};
  const state = labels["amble.context-handoff.state"];
  const next = labels["amble.context-handoff.next"];
  const previous = labels["amble.context-handoff.previous"];
  const suggestion = state ? undefined : readHandoffSuggestion(labels);
  const accepting = Boolean(suggestion && labels[HANDOFF_ACCEPT] === suggestion.id);
  const preserved = readPreservedHandoff(labels);
  const nextAgent = useSessionStore((store) =>
    next
      ? (store.sessions[serverId]?.agents.get(next) ??
        store.sessions[serverId]?.agentDetails.get(next))
      : undefined,
  );
  const previousAgent = useSessionStore((store) =>
    previous
      ? (store.sessions[serverId]?.agents.get(previous) ??
        store.sessions[serverId]?.agentDetails.get(previous))
      : undefined,
  );
  const validNext = reciprocalLink(agent, nextAgent, next, "amble.context-handoff.previous");
  const validPrevious = reciprocalLink(
    agent,
    previousAgent,
    previous,
    "amble.context-handoff.next",
  );
  const open = useCallback(
    (target: string | undefined) => {
      if (target && agent?.workspaceId)
        navigateToAgent({ serverId, agentId: target, workspaceId: agent.workspaceId });
    },
    [agent?.workspaceId, serverId],
  );
  const openNext = useCallback(() => open(validNext), [open, validNext]);
  const openPrevious = useCallback(() => open(validPrevious), [open, validPrevious]);
  const patchLabels = useCallback(
    async (patch: Record<string, string>, failure: "cancel" | "suggestion") => {
      if (!client || !agent || pending.current) return;
      pending.current = true;
      setSaving(true);
      setError(null);
      try {
        await client.updateAgent(agentId, { labels: patch });
      } catch {
        setError(failure);
      } finally {
        pending.current = false;
        setSaving(false);
      }
    },
    [client, agent, agentId],
  );
  const cancel = useCallback(
    () => patchLabels({ "amble.context-handoff.state": "canceled" }, "cancel"),
    [patchLabels],
  );
  const acceptSuggestion = useCallback(() => {
    if (!suggestion) return;
    return patchLabels({ [HANDOFF_ACCEPT]: suggestion.id }, "suggestion");
  }, [patchLabels, suggestion]);
  const dismissSuggestion = useCallback(() => {
    if (!suggestion) return;
    return patchLabels(
      {
        [HANDOFF_SUGGESTION]: "",
        [HANDOFF_SUGGESTION_ID]: "",
        [HANDOFF_SUGGESTION_DISMISSED]: suggestion.id,
      },
      "suggestion",
    );
  }, [patchLabels, suggestion]);

  const preparing = state === "preparing" || state === "creating";
  const failed = state === "failed";
  const canceledWithSuccessor = state === "canceled" && Boolean(validNext);
  if (!noticeVisible(state, previous, canceledWithSuccessor, Boolean(suggestion))) return null;
  const description = currentDescription({
    state,
    preparing,
    retainedSuccessor: canceledWithSuccessor,
    suggestion,
    accepting,
  });
  return (
    <View style={styles.notice} testID="context-handoff-notice">
      {description ? (
        <Text style={styles.text} accessibilityRole={failed ? "alert" : undefined}>
          {description}
        </Text>
      ) : null}
      {suggestion ? (
        <>
          <Text style={styles.meta}>
            Advisory only. Nothing runs until you choose Start handoff.
          </Text>
          <View style={styles.actions}>
            <Button
              size="sm"
              variant="ghost"
              onPress={acceptSuggestion}
              disabled={!client || saving || accepting}
            >
              Start handoff
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onPress={dismissSuggestion}
              disabled={!client || saving || accepting}
            >
              Dismiss
            </Button>
          </View>
        </>
      ) : null}
      {preparing ? (
        <Button size="sm" variant="ghost" onPress={cancel} disabled={!client || saving}>
          Cancel handoff
        </Button>
      ) : null}
      {!preparing && validNext ? (
        <Button size="sm" variant="ghost" onPress={openNext}>
          {state === "continued" ? "Open continuing agent" : "Open new agent"}
        </Button>
      ) : null}
      {validPrevious ? (
        <Button size="sm" variant="ghost" onPress={openPrevious}>
          Previous conversation
        </Button>
      ) : null}
      {preserved && !preparing ? <PreservedRecord preserved={preserved} /> : null}
      {error ? (
        <Text style={styles.text} accessibilityRole="alert">
          {error === "cancel"
            ? "Could not cancel handoff. Use Stop to stop the agent. (CONTEXT_HANDOFF_CANCEL_FAILED)"
            : "Could not start the handoff. Check the connection and try again. (CONTEXT_HANDOFF_SUGGESTION_FAILED)"}
        </Text>
      ) : null}
    </View>
  );
}

function PreservedRecord({ preserved }: { preserved: PreservedHandoff }) {
  return (
    <View style={styles.preserved} testID="context-handoff-preserved">
      <Text style={styles.preservedTitle}>Preserved handoff</Text>
      <Text style={styles.text}>{preserved.summary}</Text>
      {preserved.plan ? <Text style={styles.text}>Plan: {preserved.plan}</Text> : null}
      {preserved.assignments ? (
        <Text style={styles.text}>Assignments: {preserved.assignments}</Text>
      ) : null}
      {preserved.pendingChecks ? (
        <Text style={styles.text}>Pending checks: {preserved.pendingChecks}</Text>
      ) : null}
      <Text style={styles.meta}>Full handoff text remains in this conversation.</Text>
    </View>
  );
}

function noticeVisible(
  state: string | undefined,
  previous: string | undefined,
  canceledWithSuccessor: boolean,
  suggestion: boolean,
): boolean {
  return (
    ["preparing", "creating", "failed", "continued", "continued_here"].includes(state ?? "") ||
    Boolean(previous) ||
    canceledWithSuccessor ||
    suggestion
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  notice: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  preserved: {
    gap: theme.spacing[1],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  preservedTitle: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  text: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
