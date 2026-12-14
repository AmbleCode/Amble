import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import type {
  EventWorkflowAction,
  EventWorkflowSnapshot,
} from "@getpaseo/protocol/event-responsibilities";

import {
  invalidWorkflowDraft,
  matchesReviewedDraft,
  openWorkflowForm,
  editWorkflowForm,
} from "./validation";
export interface EventWorkflowPanelProps {
  scopeLabel: string;
  snapshot: EventWorkflowSnapshot;
  conversations: Array<{ id: string; title: string; provider: string; model: string }>;
  onAction(action: EventWorkflowAction): Promise<void>;
  onOpen(agentId: string): Promise<void>;
  onRefresh(): Promise<void>;
}
export function EventWorkflowPanel({
  scopeLabel,
  snapshot,
  conversations,
  onAction,
  onOpen,
  onRefresh,
}: EventWorkflowPanelProps) {
  const [form, setForm] = useState(() => openWorkflowForm(snapshot));
  const { conversationId, prompt, seconds, cost } = form;
  const setPrompt = useCallback(
    (value: string) => setForm((current) => editWorkflowForm(current, "prompt", value)),
    [],
  );
  const setSeconds = useCallback(
    (value: string) => setForm((current) => editWorkflowForm(current, "seconds", value)),
    [],
  );
  const setCost = useCallback(
    (value: string) => setForm((current) => editWorkflowForm(current, "cost", value)),
    [],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const selected = conversations.find((conversation) => conversation.id === conversationId);
  const numericSeconds = Number(seconds);
  const numericCost = cost.trim() ? Number(cost) : null;
  const invalid = invalidWorkflowDraft({
    conversationSelected: Boolean(selected),
    provider: selected?.provider,
    prompt,
    seconds,
    cost,
  });
  const saved = snapshot.reviewed;
  const unchanged = matchesReviewedDraft(
    saved,
    conversationId,
    prompt,
    numericSeconds,
    numericCost,
  );
  const display = useMemo(() => (selected ? { label: selected.title } : null), [selected]);
  const perform = useCallback(
    async (action: EventWorkflowAction) => {
      if (lock.current) return;
      lock.current = true;
      setPending(true);
      setError(null);
      try {
        await onAction(action);
      } catch {
        setError(
          "Workflow outcome unknown or unavailable. Refresh and reconcile existing tasks before trying another manual repair.",
        );
      } finally {
        lock.current = false;
        setPending(false);
      }
    },
    [onAction],
  );
  const review = useCallback(() => {
    if (!invalid)
      void perform({
        action: "review",
        input: {
          conversationId,
          prompt,
          runningSeconds: numericSeconds,
          reportedCostUsd: numericCost,
        },
      });
  }, [invalid, perform, conversationId, prompt, numericSeconds, numericCost]);
  const enable = useCallback(() => {
    if (saved && (snapshot.enabled || unchanged))
      void perform({ action: "enable", enabled: !snapshot.enabled, reviewHash: saved.reviewHash });
  }, [perform, saved, snapshot.enabled, unchanged]);
  const select = useCallback(
    (value: string) => setForm((current) => editWorkflowForm(current, "conversationId", value)),
    [],
  );
  const refresh = useCallback(() => {
    void onRefresh().catch(() =>
      setError("Workflow status unavailable. Reconnect and reopen this control."),
    );
  }, [onRefresh]);
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Reviewed failure workflow</Text>
      <Text style={styles.text}>{scopeLabel}</Text>
      <Text style={styles.text}>
        Uses the selected conversation’s account/provider profile and provider permission policy.
        Custom provider options and per-conversation MCP settings use the manual repair path.
      </Text>
      <Text style={styles.text}>
        Each observed failure creates a new bounded task using the reviewed conversation
        configuration. The original conversation and manual drafts are preserved.
      </Text>
      <SelectField
        label="Configuration from conversation"
        value={conversationId || null}
        selectedDisplay={display}
        options={conversations.map((conversation) => ({
          id: conversation.id,
          value: conversation.id,
          label: conversation.title,
          description: `${conversation.provider} · ${conversation.model}`,
        }))}
        onChange={select}
        placeholder="Choose a conversation in this workspace"
        emptyText="Open a configured conversation in this workspace first"
        disabled={pending}
      />
      <Field label="Workflow prompt">
        <FormTextInput
          accessibilityLabel="Workflow prompt"
          multiline
          initialValue={prompt}
          onChangeText={setPrompt}
          editable={!pending}
        />
      </Field>
      <Field
        label="Maximum running seconds"
        hint="Required: 1–86400 seconds, including permission waits."
      >
        <FormTextInput
          accessibilityLabel="Maximum running seconds"
          initialValue={seconds}
          onChangeText={setSeconds}
          editable={!pending}
          keyboardType="numeric"
        />
      </Field>
      <Field
        label="Reported cost stop in USD (optional)"
        hint={
          selected?.provider === "lyre-ai"
            ? "Completed managed request deltas only; excludes helpers, unknown and in-flight spend. This is not a billing hard cap."
            : "Native cost stops are unsupported. Leave blank to use the running-time bound."
        }
      >
        <FormTextInput
          accessibilityLabel="Reported cost stop in USD"
          initialValue={cost}
          onChangeText={setCost}
          editable={!pending}
          keyboardType="decimal-pad"
        />
      </Field>
      {invalid && (
        <Text style={styles.text}>
          Choose a configured conversation, enter a prompt and valid running limit. Cost stops
          require a managed lyre-ai conversation.
        </Text>
      )}
      <Button variant="outline" disabled={pending || invalid} onPress={review}>
        Save workflow for review
      </Button>
      {saved && (
        <WorkflowReview
          snapshot={snapshot}
          unchanged={unchanged}
          pending={pending}
          enable={enable}
        />
      )}
      {snapshot.results.map((result) => (
        <WorkflowResult
          key={result.proposalId}
          result={result}
          pending={pending}
          perform={perform}
          onOpen={onOpen}
          onError={setError}
        />
      ))}
      {error && (
        <Text accessibilityRole="alert" style={styles.text}>
          {error}
        </Text>
      )}
      <Button variant="outline" disabled={pending} onPress={refresh}>
        Refresh workflow status
      </Button>
      <Text style={styles.text}>
        Connected-session monitoring only. Reopen after reconnecting or changing project/script
        settings. Missed offline failures are unknown and are not replayed.
      </Text>
      <Text style={styles.text}>
        Disabling stops new failure tasks. Admitted tasks retain their limits and ordinary Stop
        controls.
      </Text>
    </View>
  );
}

function WorkflowReview({
  snapshot,
  unchanged,
  pending,
  enable,
}: {
  snapshot: EventWorkflowSnapshot;
  unchanged: boolean;
  pending: boolean;
  enable(): void;
}) {
  const saved = snapshot.reviewed;
  if (!saved) return null;
  return (
    <View style={styles.review}>
      <Text style={styles.title}>
        Saved review · {saved.provider} · {saved.model}
      </Text>
      <Text style={styles.text}>{saved.prompt}</Text>
      <Text style={styles.text}>
        Account/provider profile: {saved.provider}. Uses this conversation’s reviewed provider
        permissions.
      </Text>
      <Text style={styles.text}>
        Mode: {saved.mode ?? "provider default"}. Bound: {saved.runningSeconds} seconds
        {saved.reportedCostUsd === null
          ? ". Cost stop off."
          : `; reported cost ${saved.reportedCostUsd}.`}
      </Text>
      <Text style={styles.text}>
        {snapshot.enabled
          ? "Enabled for observed failures in this connected session."
          : "Disabled. Explicit approval is required before automation runs."}
      </Text>
      {!unchanged && (
        <Text style={styles.text}>Your edits require a new saved review before enabling.</Text>
      )}
      {snapshot.reviewRequired && (
        <Text accessibilityRole="alert" style={styles.text}>
          The source or conversation configuration changed. Save and approve a new review.
        </Text>
      )}
      <Button
        disabled={pending || (!snapshot.enabled && (!unchanged || snapshot.reviewRequired))}
        onPress={enable}
      >
        {snapshot.enabled ? "Disable workflow" : "Approve and enable workflow"}
      </Button>
    </View>
  );
}
function WorkflowResult({
  result,
  pending,
  perform,
  onOpen,
  onError,
}: {
  result: EventWorkflowSnapshot["results"][number];
  pending: boolean;
  perform(action: EventWorkflowAction): Promise<void>;
  onOpen(agentId: string): Promise<void>;
  onError(message: string): void;
}) {
  const reconcile = useCallback(() => {
    void perform({ action: "reconcile", proposalId: result.proposalId });
  }, [perform, result.proposalId]);
  const open = useCallback(() => {
    void onOpen(result.agentId).catch(() =>
      onError("Task unavailable. Reconcile its retained identity first."),
    );
  }, [onOpen, onError, result.agentId]);
  return (
    <View style={styles.review}>
      <Text style={styles.title}>Failure task · {result.state}</Text>
      <Text style={styles.text}>
        {result.state === "started"
          ? "First turn dispatched. Follow its actual status in Activity or the conversation."
          : "Outcome is incomplete or unknown. Reconcile the retained task; no automatic retry."}
      </Text>
      <Button variant="outline" disabled={pending} onPress={reconcile}>
        Reconcile task
      </Button>
      <Button
        variant="outline"
        disabled={
          pending ||
          result.state === "claimed" ||
          result.state === "blocked" ||
          result.state === "unknown"
        }
        onPress={open}
      >
        Open task conversation
      </Button>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  panel: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
  },
  review: {
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
