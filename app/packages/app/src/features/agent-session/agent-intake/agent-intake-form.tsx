import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveTextInput } from "@/components/adaptive-text-input";
import { Button } from "@/components/ui/button";
import {
  createAgentTaskFromSource,
  type AgentIntakeClient,
  type AgentIntakeUnavailable,
} from "@/features/agent-session/agent-intake";

/** Copy lives with the feature (its resolver already owns literal messages). */
export const AGENT_INTAKE_FORM_TITLE = "Create a task from a link or message";
export const AGENT_INTAKE_FORM_PLACEHOLDER =
  "Paste an issue, change request or message to turn into a task";
export const AGENT_INTAKE_FORM_SUBMIT = "Create task";
export const AGENT_INTAKE_FORM_SUBMITTING = "Creating...";
export const AGENT_INTAKE_FORM_CREATE_FAILED =
  "Could not create the task. Check the host connection and try again.";

export interface AgentIntakeFormProps {
  /** The host client; the daemon client already satisfies this surface. */
  client: AgentIntakeClient | null;
  /** Enabled providers an ordinary agent task may be created with. */
  providers: readonly AgentProvider[];
  providerLabels?: ReadonlyMap<string, string>;
  /** Workspace checkout the reference is anchored to. */
  cwd: string | null;
  workspaceId?: string | null;
  /** Workspace origin remote; required to anchor a pasted forge link. */
  remoteUrl?: string | null;
  onCreated: (agentId: string) => void;
  testID?: string;
}

/**
 * Bounded "create a task from a link or message" affordance.
 *
 * It composes the existing `createAgentTaskFromSource` entry: a pasted forge
 * link resolves through the host's forge search, plain text becomes a message
 * task, and either way the created agent is an ordinary agent task seeded only
 * with the source reference and a bounded summary. No grant, label, capability
 * or credential is attached. Every failure is the feature's typed denial and is
 * shown as-is, so an unsupported provider is never silent.
 */
export function AgentIntakeForm({
  client,
  providers,
  providerLabels,
  cwd,
  workspaceId,
  remoteUrl,
  onCreated,
  testID = "agent-intake-form",
}: AgentIntakeFormProps) {
  const [text, setText] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [failure, setFailure] = useState<AgentIntakeUnavailable | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<AgentProvider | null>(
    providers[0] ?? null,
  );

  // A host snapshot that settles after mount (or narrows) must not leave a
  // provider selected that the user can no longer create with.
  useEffect(() => {
    setSelectedProvider((current) =>
      current && providers.includes(current) ? current : (providers[0] ?? null),
    );
  }, [providers]);

  const canSubmit =
    Boolean(client && cwd && selectedProvider && text.trim().length > 0) && !isSubmitting;

  const handleSubmit = useCallback(async () => {
    if (!client || !cwd || !selectedProvider) {
      return;
    }
    const value = text.trim();
    if (!value) {
      return;
    }
    setIsSubmitting(true);
    setFailure(null);
    try {
      const result = await createAgentTaskFromSource(client, {
        config: { provider: selectedProvider, cwd },
        cwd,
        ...(workspaceId ? { workspaceId } : {}),
        text: value,
        remoteUrl: remoteUrl ?? null,
      });
      if (result.status === "created") {
        setText("");
        setResetKey((current) => current + 1);
        onCreated(result.agentId);
        return;
      }
      setFailure(result);
    } catch {
      setFailure({
        status: "unavailable",
        code: "create_failed",
        message: AGENT_INTAKE_FORM_CREATE_FAILED,
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [client, cwd, onCreated, remoteUrl, selectedProvider, text, workspaceId]);

  const providerOptions = useMemo(
    () =>
      providers.map((provider) => ({
        provider,
        label: providerLabels?.get(provider) ?? provider,
      })),
    [providerLabels, providers],
  );

  const handleChangeText = useCallback((value: string) => {
    setText(value);
  }, []);

  return (
    <View style={styles.container} testID={testID}>
      <Text style={styles.title}>{AGENT_INTAKE_FORM_TITLE}</Text>
      <AdaptiveTextInput
        testID={`${testID}-input`}
        accessibilityLabel={AGENT_INTAKE_FORM_TITLE}
        placeholder={AGENT_INTAKE_FORM_PLACEHOLDER}
        initialValue=""
        resetKey={resetKey}
        onChangeText={handleChangeText}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />
      {providerOptions.length > 1 ? (
        <View style={styles.providers} testID={`${testID}-providers`}>
          {providerOptions.map((option) => (
            <ProviderChip
              key={option.provider}
              label={option.label}
              provider={option.provider}
              selected={option.provider === selectedProvider}
              testID={`${testID}-provider-${option.provider}`}
              onPress={setSelectedProvider}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button
          size="sm"
          disabled={!canSubmit}
          loading={isSubmitting}
          onPress={handleSubmit}
          testID={`${testID}-submit`}
        >
          {isSubmitting ? AGENT_INTAKE_FORM_SUBMITTING : AGENT_INTAKE_FORM_SUBMIT}
        </Button>
      </View>
      {failure ? (
        <Text style={styles.failure} accessibilityRole="alert" testID={`${testID}-failure`}>
          {failure.message}
        </Text>
      ) : null}
    </View>
  );
}

function ProviderChip({
  provider,
  label,
  selected,
  testID,
  onPress,
}: {
  provider: AgentProvider;
  label: string;
  selected: boolean;
  testID: string;
  onPress: (provider: AgentProvider) => void;
}) {
  const handlePress = useCallback(() => onPress(provider), [onPress, provider]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const pressableStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.chip,
      selected && styles.chipSelected,
      Boolean(hovered) && !selected && styles.chipHovered,
      pressed && !selected && styles.chipPressed,
    ],
    [selected],
  );
  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      accessibilityLabel={label}
      testID={testID}
      style={pressableStyle}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]} numberOfLines={1}>
        {selected ? `✓ ${label}` : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[3],
    marginBottom: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  input: {
    minHeight: 64,
  },
  providers: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1.5],
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  chip: {
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  chipSelected: {
    backgroundColor: theme.colors.surface3,
    borderColor: theme.colors.borderAccent,
  },
  chipHovered: {
    backgroundColor: theme.colors.surface2,
  },
  chipPressed: {
    backgroundColor: theme.colors.surface3,
  },
  chipLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  chipLabelSelected: {
    color: theme.colors.foreground,
  },
  failure: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
}));
