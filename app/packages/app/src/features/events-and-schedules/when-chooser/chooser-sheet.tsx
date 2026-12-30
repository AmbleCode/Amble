import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react-native";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Terminal from "lucide-react-native/icons/terminal";
import Webhook from "lucide-react-native/icons/webhook";
import Zap from "lucide-react-native/icons/zap";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { whenChooserResources } from "@/i18n/resources/when-chooser";
import { EventTriggerForm, EventTriggerList } from "../event-triggers/editor";
import { useEventTriggers } from "../event-triggers/use-event-triggers";
import { FailedScriptsPanel } from "./failed-scripts-panel";
import {
  buildScriptTriggerOptions,
  headerTitleKeyForChoice,
  TRIGGER_CHOICES,
  VENDOR_TRIGGER_SOURCES,
  WEBHOOK_TRIGGER_SOURCES,
  type TriggerChoiceDefinition,
  type TriggerChoiceId,
  type WorkspaceScriptSource,
} from "./model";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = whenChooserResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`whenChooser.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

const CHOICE_ICONS: Record<TriggerChoiceId, LucideIcon> = {
  timer: CalendarClock,
  event: Zap,
  failed_script: Terminal,
  webhook: Webhook,
};

export interface WhenChooserSheetProps {
  visible: boolean;
  onClose(): void;
  /** Opens the existing `ScheduleFormSheet` for timer triggers. */
  onChooseTimer(): void;
  /** Optional host filter matching the active Schedules screen filter. */
  selectedHostId?: string | null;
}

/**
 * One "When should this happen?" chooser covering Amble's four existing trigger mechanisms:
 * timers (schedules), outside events (GitHub, Linear, Sentry), failed workspace scripts, and
 * webhooks. Reuses each trigger's existing editor, capabilities and authority checks.
 */
export function WhenChooserSheet({
  visible,
  onClose,
  onChooseTimer,
  selectedHostId,
}: WhenChooserSheetProps): ReactElement | null {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<TriggerChoiceId | null>(null);

  useEffect(() => {
    if (!visible) setChoice(null);
  }, [visible]);

  const selectChoice = useCallback(
    (id: TriggerChoiceId) => {
      if (id === "timer") {
        onClose();
        onChooseTimer();
        return;
      }
      setChoice(id);
    },
    [onChooseTimer, onClose],
  );

  const goBack = useCallback(() => setChoice(null), []);

  const header = useMemo<SheetHeader>(
    () => ({
      title: tx(t, headerTitleKeyForChoice(choice)),
      subtitle: choice === null ? tx(t, "subtitle") : undefined,
      titleTestID: "when-chooser-title",
      ...(choice !== null
        ? {
            back: {
              onPress: goBack,
              accessibilityLabel: tx(t, "back"),
            },
          }
        : {}),
    }),
    [choice, goBack, t],
  );

  if (!visible) return null;

  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      testID="when-chooser-sheet"
    >
      <View style={styles.body}>
        {choice === null ? (
          <View style={styles.choiceList} testID="when-chooser-options">
            {TRIGGER_CHOICES.map((item) => (
              <TriggerChoiceRow key={item.id} item={item} onSelect={selectChoice} />
            ))}
          </View>
        ) : null}
        {choice === "event" ? (
          <EventOrWebhookStep kind="event" selectedHostId={selectedHostId} />
        ) : null}
        {choice === "webhook" ? (
          <EventOrWebhookStep kind="webhook" selectedHostId={selectedHostId} />
        ) : null}
        {choice === "failed_script" ? <FailedScriptStep selectedHostId={selectedHostId} /> : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function TriggerChoiceRow({
  item,
  onSelect,
}: {
  item: TriggerChoiceDefinition;
  onSelect(id: TriggerChoiceId): void;
}) {
  const { t } = useTranslation();
  const Icon = CHOICE_ICONS[item.id];
  const handlePress = useCallback(() => onSelect(item.id), [item.id, onSelect]);
  return (
    <Pressable
      onPress={handlePress}
      style={styles.choiceRow}
      accessibilityRole="button"
      testID={item.testID}
    >
      <View style={styles.choiceIcon}>
        <Icon size={styles.iconSize.width} color={styles.iconSize.color} />
      </View>
      <View style={styles.choiceCopy}>
        <Text style={styles.choiceTitle}>{tx(t, item.titleKey)}</Text>
        <Text style={styles.choiceHint}>{tx(t, item.descriptionKey)}</Text>
      </View>
      <ChevronRight size={styles.chevron.width} color={styles.chevron.color} />
    </Pressable>
  );
}

function EventOrWebhookStep({
  kind,
  selectedHostId,
}: {
  kind: "event" | "webhook";
  selectedHostId?: string | null;
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const { agents } = useAggregatedAgents({ includeArchived: false });
  const eligibleHosts = useMemo(
    () => (selectedHostId ? hosts.filter((host) => host.serverId === selectedHostId) : hosts),
    [hosts, selectedHostId],
  );
  const [serverId, setServerId] = useState<string | null>(() => eligibleHosts[0]?.serverId ?? null);
  const activeServerId = useMemo(() => {
    if (serverId && eligibleHosts.some((host) => host.serverId === serverId)) return serverId;
    return eligibleHosts[0]?.serverId ?? null;
  }, [eligibleHosts, serverId]);

  const hostAgents = useMemo(
    () => (activeServerId ? agents.filter((agent) => agent.serverId === activeServerId) : []),
    [activeServerId, agents],
  );
  const [agentId, setAgentId] = useState<string | null>(null);
  const activeAgentId = useMemo(() => {
    if (agentId && hostAgents.some((agent) => agent.id === agentId)) return agentId;
    return hostAgents[0]?.id ?? null;
  }, [agentId, hostAgents]);

  const hostOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      eligibleHosts.map((host) => ({ id: host.serverId, value: host.serverId, label: host.label })),
    [eligibleHosts],
  );
  const hostDisplay = useMemo(() => {
    const found = eligibleHosts.find((host) => host.serverId === activeServerId);
    return found ? { label: found.label } : null;
  }, [activeServerId, eligibleHosts]);

  const agentOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      hostAgents.map((agent) => ({
        id: agent.id,
        value: agent.id,
        label: agent.title?.trim() || agent.id,
      })),
    [hostAgents],
  );
  const agentDisplay = useMemo(() => {
    const found = hostAgents.find((agent) => agent.id === activeAgentId);
    return found ? { label: found.title?.trim() || found.id } : null;
  }, [activeAgentId, hostAgents]);

  const supported = useHostFeature(activeServerId, "eventTriggers");
  const limitsSenders = useHostFeature(activeServerId, "eventTriggerSenders");
  const client = useHostRuntimeClient(activeServerId);

  if (!activeServerId) {
    return (
      <Text accessibilityRole="alert" style={styles.hint} testID="when-chooser-no-host">
        {tx(t, "noConnectedHost")}
      </Text>
    );
  }

  return (
    <View style={styles.step} testID={`when-chooser-${kind}-step`}>
      <Text style={styles.hint}>
        {tx(t, kind === "webhook" ? "webhookStepIntro" : "eventStepIntro")}
      </Text>
      {eligibleHosts.length > 1 ? (
        <SelectField
          label={tx(t, "fieldComputer")}
          size="sm"
          value={activeServerId}
          selectedDisplay={hostDisplay}
          options={hostOptions}
          onChange={setServerId}
          placeholder={tx(t, "computerPlaceholder")}
          emptyText={tx(t, "noConnectedHost")}
          testID="when-chooser-host"
          triggerTestID="when-chooser-host-button"
        />
      ) : null}
      {!supported ? (
        <Text accessibilityRole="alert" style={styles.hint} testID="when-chooser-event-unavailable">
          {tx(t, "eventUnavailableHost")}
        </Text>
      ) : hostAgents.length === 0 ? (
        <Text style={styles.hint} testID="when-chooser-no-agents">
          {tx(t, "noConversations")}
        </Text>
      ) : (
        <>
          <SelectField
            label={tx(t, "fieldConversation")}
            size="sm"
            value={activeAgentId}
            selectedDisplay={agentDisplay}
            options={agentOptions}
            onChange={setAgentId}
            placeholder={tx(t, "conversationPlaceholder")}
            emptyText={tx(t, "noConversations")}
            testID="when-chooser-conversation"
            triggerTestID="when-chooser-conversation-button"
          />
          {activeAgentId ? (
            <EventTriggerHostEditor
              key={`${activeServerId}:${activeAgentId}:${kind}`}
              client={client}
              agentId={activeAgentId}
              limitsSenders={limitsSenders}
              kind={kind}
            />
          ) : null}
        </>
      )}
      {kind === "webhook" ? (
        <Text style={styles.note} testID="when-chooser-webhook-ipc-note">
          {tx(t, "webhookExistingScheduleNote")}
        </Text>
      ) : null}
    </View>
  );
}

function EventTriggerHostEditor({
  client,
  agentId,
  limitsSenders,
  kind,
}: {
  client: ReturnType<typeof useHostRuntimeClient>;
  agentId: string;
  limitsSenders: boolean;
  kind: "event" | "webhook";
}) {
  const { t } = useTranslation();
  const model = useEventTriggers(client, agentId, undefined, limitsSenders);
  const [showForm, setShowForm] = useState(true);
  const hideForm = useCallback(() => setShowForm(false), []);
  const reopenForm = useCallback(() => setShowForm(true), []);

  // Keep EventTriggerList mounted when `issued` is present so one-time credentials stay visible.
  const canShowForm = showForm && !model.issued && model.phase === "ready";

  return (
    <View style={styles.step}>
      <EventTriggerList model={model} />
      {canShowForm ? (
        <EventTriggerForm
          model={model}
          agentId={agentId}
          initialSource={kind === "webhook" ? "webhook" : undefined}
          allowedSources={kind === "webhook" ? WEBHOOK_TRIGGER_SOURCES : VENDOR_TRIGGER_SOURCES}
          onDone={hideForm}
          onCancel={hideForm}
        />
      ) : null}
      {!showForm && !model.issued && model.phase === "ready" ? (
        <Pressable
          onPress={reopenForm}
          style={styles.inlineLink}
          accessibilityRole="button"
          testID="when-chooser-add-another"
        >
          <Text style={styles.inlineLinkText}>
            {tx(t, kind === "webhook" ? "addAnotherWebhook" : "addAnotherEvent")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function FailedScriptStep({ selectedHostId }: { selectedHostId?: string | null }) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const sessions = useSessionStore((state) => state.sessions);
  const eligibleHosts = useMemo(
    () => (selectedHostId ? hosts.filter((host) => host.serverId === selectedHostId) : hosts),
    [hosts, selectedHostId],
  );
  const [serverId, setServerId] = useState<string | null>(() => eligibleHosts[0]?.serverId ?? null);
  const activeServerId = useMemo(() => {
    if (serverId && eligibleHosts.some((host) => host.serverId === serverId)) return serverId;
    return eligibleHosts[0]?.serverId ?? null;
  }, [eligibleHosts, serverId]);

  const workspaceSources = useMemo<WorkspaceScriptSource[]>(() => {
    if (!activeServerId) return [];
    const host = eligibleHosts.find((entry) => entry.serverId === activeServerId);
    const session = sessions[activeServerId];
    if (!host || !session) return [];
    const list: WorkspaceScriptSource[] = [];
    for (const workspace of session.workspaces.values()) {
      list.push({
        serverId: activeServerId,
        serverName: host.label,
        projectId: workspace.projectId,
        workspaceId: workspace.id,
        workspaceName: workspace.title?.trim() || workspace.name,
        scripts: workspace.scripts,
      });
    }
    return list;
  }, [activeServerId, eligibleHosts, sessions]);

  const scriptOptions = useMemo(
    () => buildScriptTriggerOptions(workspaceSources, activeServerId),
    [activeServerId, workspaceSources],
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const activeOption = useMemo(() => {
    if (selectedKey) {
      const found = scriptOptions.find((option) => option.key === selectedKey);
      if (found) return found;
    }
    return scriptOptions[0] ?? null;
  }, [scriptOptions, selectedKey]);

  const hostOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      eligibleHosts.map((host) => ({ id: host.serverId, value: host.serverId, label: host.label })),
    [eligibleHosts],
  );
  const hostDisplay = useMemo(() => {
    const found = eligibleHosts.find((host) => host.serverId === activeServerId);
    return found ? { label: found.label } : null;
  }, [activeServerId, eligibleHosts]);

  const selectOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      scriptOptions.map((option) => ({
        id: option.key,
        value: option.key,
        label: `${option.workspaceName} · ${option.scope.scriptName}`,
      })),
    [scriptOptions],
  );
  const selectDisplay = useMemo(
    () =>
      activeOption
        ? { label: `${activeOption.workspaceName} · ${activeOption.scope.scriptName}` }
        : null,
    [activeOption],
  );

  const supported = useHostFeature(activeServerId, "eventResponsibilities");
  const client = useHostRuntimeClient(activeServerId);

  if (!activeServerId) {
    return (
      <Text accessibilityRole="alert" style={styles.hint} testID="when-chooser-no-host">
        {tx(t, "noConnectedHost")}
      </Text>
    );
  }

  return (
    <View style={styles.step} testID="when-chooser-failed-script-step">
      <Text style={styles.hint}>{tx(t, "scriptStepIntro")}</Text>
      {eligibleHosts.length > 1 ? (
        <SelectField
          label={tx(t, "fieldComputer")}
          size="sm"
          value={activeServerId}
          selectedDisplay={hostDisplay}
          options={hostOptions}
          onChange={setServerId}
          placeholder={tx(t, "computerPlaceholder")}
          emptyText={tx(t, "noConnectedHost")}
          testID="when-chooser-script-host"
          triggerTestID="when-chooser-script-host-button"
        />
      ) : null}
      {!supported ? (
        <Text
          accessibilityRole="alert"
          style={styles.hint}
          testID="when-chooser-scripts-unavailable"
        >
          {tx(t, "scriptUnavailableHost")}
        </Text>
      ) : scriptOptions.length === 0 ? (
        <Text style={styles.hint} testID="when-chooser-no-scripts">
          {tx(t, "scriptNoneConfigured")}
        </Text>
      ) : (
        <>
          <SelectField
            label={tx(t, "fieldScript")}
            size="sm"
            value={activeOption?.key ?? null}
            selectedDisplay={selectDisplay}
            options={selectOptions}
            onChange={setSelectedKey}
            placeholder={tx(t, "scriptPlaceholder")}
            emptyText={tx(t, "scriptNoneConfigured")}
            testID="when-chooser-script"
            triggerTestID="when-chooser-script-button"
          />
          {activeOption ? (
            <FailedScriptsPanel
              client={client}
              supported={supported}
              scope={activeOption.scope}
              scriptLabel={`${activeOption.workspaceName} · ${activeOption.scope.scriptName}`}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: {
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  choiceList: {
    gap: theme.spacing[2],
  },
  choiceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
  },
  choiceIcon: {
    width: 36,
    height: 36,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
  },
  choiceCopy: {
    flex: 1,
    gap: theme.spacing[1],
  },
  choiceTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  choiceHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  iconSize: {
    width: theme.iconSize.md,
    color: theme.colors.foreground,
  },
  chevron: {
    width: theme.iconSize.sm,
    color: theme.colors.foregroundMuted,
  },
  step: {
    gap: theme.spacing[3],
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[2],
  },
  inlineLink: {
    alignSelf: "flex-start",
    paddingVertical: theme.spacing[1],
  },
  inlineLinkText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    textDecorationLine: "underline",
  },
}));
