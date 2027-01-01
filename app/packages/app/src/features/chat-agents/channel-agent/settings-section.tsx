import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { v4 as uuid } from "uuid";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import {
  type ChannelAgentPlatform,
  type ChannelAgentConnectionStatus,
} from "@getpaseo/protocol/channel-agent";
import { SettingsBlock, SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsRowMark } from "@/components/settings/service-row";
import {
  SettingsSubpage,
  SettingsSubpageOverview,
  useSettingsSubpages,
} from "@/components/settings/subpage";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { SelectField } from "@/components/ui/select-field";
import { ChatAppsOfflineNotice } from "../offline-notice";
import { diagnosticSummary } from "../status";
import { ChannelBotFields } from "./bot-fields";
import { loadChannelBotChoices } from "./bot-choices";
import { ConnectionPage, connectionPageId, ConnectionRow } from "./connection-pages";
import { channelPlatformName, PlatformMark, platforms } from "./platforms";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import {
  draftUsesCallback,
  openChannelSetupForm,
  type ChannelSetupDependencies,
  type ChannelDraft,
  type ChannelSetupForm,
  type DmPolicy,
  type GroupPolicy,
} from "./setup-model";

export { channelPlatformName };

const EDITOR_PAGE = "channel:editor";
// Named on the overview before the platform list is opened.
const NAMED_PLATFORMS = 7;
const EMPTY_MARK = <SettingsRowMark>{null}</SettingsRowMark>;

const platformOptions = [...platforms];
/** What an older host can set up: it rejects a platform it does not know. */
// Hosts older than 0.2.10 refuse these three.
const platformOptionsWithoutImessage = platformOptions.filter(
  (entry) => !["imessage", "wecom", "qq"].includes(entry.id),
);
const ThemedLeadIcon = withUnistyles(MessagesSquare);
const leadIconProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foreground,
});
const modeOptions = [
  { id: "chat", value: "chat" as const, label: "General chat" },
  { id: "project", value: "project" as const, label: "Project work" },
];
const botModeOption = { id: "bot", value: "bot" as const, label: "A Bot" };
function targetLabel(mode: "chat" | "project", toBot: boolean) {
  if (toBot) return "A Bot";
  return mode === "chat" ? "General chat" : "Project work";
}
const dmPolicyOptions = [
  { id: "allowlist", value: "allowlist" as const, label: "Only listed people" },
  {
    id: "pairing",
    value: "pairing" as const,
    label: "Listed people and new people by pairing code",
  },
  { id: "disabled", value: "disabled" as const, label: "Ignore direct messages" },
];
const groupPolicyOptions = [
  { id: "allowlist", value: "allowlist" as const, label: "Only listed channels" },
  { id: "disabled", value: "disabled" as const, label: "Ignore groups and channels" },
];
export function ChannelAgentSection({ serverId }: { serverId: string | null }) {
  const supported = useHostFeature(serverId, "channelAgents");
  const client = useHostRuntimeClient(serverId ?? "");
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const deps = useMemo<ChannelSetupDependencies | null>(
    () =>
      client
        ? {
            newId: uuid,
            configure: (connection) =>
              client
                .configureChannelAgentConnection(connection)
                .then((result) => result.connection),
            remove: (id) => client.removeChannelAgentConnection(id),
            ...(client.supportsChannelBotTarget()
              ? { bots: () => loadChannelBotChoices(client) }
              : {}),
            accessPolicy: client.supportsChannelAgentAccessPolicy(),
            pairing: {
              list: (id) => client.listChannelPairing(id),
              approve: (id, code) => client.approveChannelPairing(id, code),
              clear: (id) => client.clearChannelPairing(id).then((result) => result.cleared),
            },
            ...(client.supportsChannelAgentTelegramTopics()
              ? {
                  topics: {
                    list: (id: string) => client.listChannelTopics(id).then((r) => r.topics),
                    ensure: (id: string, chatId: string, name: string) =>
                      client.ensureChannelTopic(id, chatId, name),
                    rename: (id: string, chatId: string, threadId: number, name: string) =>
                      client.renameChannelTopic(id, chatId, threadId, name),
                  },
                }
              : {}),
            load: async () => {
              const [connections, projects, providers] = await Promise.all([
                client.listChannelAgentConnections(),
                client.listProjects(),
                client.listAvailableProviders(),
              ]);
              return {
                connections: connections.connections,
                projects: projects.projects.map((project) => ({
                  id: project.projectId,
                  name: project.projectCustomName ?? project.projectDisplayName,
                })),
                providers: providers.providers
                  .filter((provider) => provider.available)
                  .map((provider) => provider.provider),
              };
            },
          }
        : null,
    [client],
  );
  // The same host provider list the composer's model picker reads, so a provider has one name
  // everywhere. The connection still stores only the provider id.
  const catalog = useProvidersSnapshot(serverId, { cwd: null, enabled: supported });
  const providerLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const entry of buildSelectableProviderSelectorProviders(catalog.entries, {
      isConnected: online,
      selectedProvider: null,
    }))
      labels[entry.id] = entry.label;
    return labels;
  }, [catalog.entries, online]);
  if (!supported || !deps) return null;
  return (
    <ConnectedChannelSettings
      key={serverId}
      serverId={serverId}
      deps={deps}
      online={online}
      providerLabels={providerLabels}
    />
  );
}

function ConnectedChannelSettings({
  serverId,
  deps,
  online,
  providerLabels,
}: {
  serverId: string | null;
  deps: ChannelSetupDependencies;
  online: boolean;
  providerLabels: Record<string, string>;
}) {
  const [model] = useState(() => openChannelSetupForm(deps, online));
  const [lifetime] = useState(() => ({ mount: 0 }));
  useEffect(() => {
    const mount = ++lifetime.mount;
    return () =>
      queueMicrotask(() => {
        if (lifetime.mount === mount) model.close();
      });
  }, [lifetime, model]);
  useEffect(() => {
    model.setOnline(online);
    if (online) void model.refresh();
  }, [model, online]);
  return (
    <ChannelAgentSettingsForm serverId={serverId} model={model} providerLabels={providerLabels} />
  );
}

export function ChannelAgentSettingsForm({
  serverId = null,
  model,
  providerLabels,
}: {
  serverId?: string | null;
  model: ChannelSetupForm;
  providerLabels?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const { openEditor, addConnection, addButton, cancel } = useConnectionEditor(model, state);
  const imessage = useHostFeature(serverId ?? null, "channelAgentImessage");
  const panels = useMemo(
    () => ({ pairing: <PairingPanel model={model} />, topics: <TopicsPanel model={model} /> }),
    [model],
  );
  const unavailable = !state.online || state.phase === "saving";
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const isReplace = state.connections.some(
    (connection) => connection.connectionId === state.draft.connectionId,
  );
  let editorTitle = t(isReplace ? "chatApps.replaceCredentials" : "chatApps.addConnection");
  if (state.reviewed) editorTitle = t("chatApps.reviewAccess");
  return (
    <>
      <SettingsSubpageOverview>
        <SettingsCard testID="chat-apps-other">
          <OtherAppsRow
            phase={state.phase}
            unavailable={unavailable}
            addButton={addButton}
            onAdd={addConnection}
            onRefresh={refresh}
          />
          {state.phase === "loading" ? <SettingsRow hint={t("chatApps.refreshing")} /> : null}
          {state.error ? (
            <View style={styles.form}>
              <Text accessibilityRole="alert" style={settingsStyles.rowError}>
                {diagnosticSummary(state.error, t("chatApps.couldNotLoad"))}
              </Text>
              {!state.editing ? (
                <View style={styles.actions}>
                  <Button variant="outline" disabled={unavailable} onPress={refresh}>
                    {t("common.actions.retry")}
                  </Button>
                </View>
              ) : null}
            </View>
          ) : null}
          {state.loaded && !state.error && state.connections.length === 0 ? (
            <SettingsRow
              leading={EMPTY_MARK}
              label={t("chatApps.noConnections")}
              hint={t("chatApps.noConnectionsHint", { count: platforms.length - NAMED_PLATFORMS })}
            />
          ) : null}
          {state.connections.map((connection) => (
            <ConnectionRow key={connection.connectionId} connection={connection} model={model} />
          ))}
        </SettingsCard>
      </SettingsSubpageOverview>
      {state.connections.map((connection) => (
        <ConnectionPage
          key={connection.connectionId}
          serverId={serverId}
          connection={connection}
          model={model}
          onReplace={openEditor}
          panels={panels}
        />
      ))}
      <SettingsSubpage id={EDITOR_PAGE} title={editorTitle}>
        {!state.online ? (
          <SettingsBlock>
            <ChatAppsOfflineNotice />
          </SettingsBlock>
        ) : null}
        {state.editing ? (
          <ChannelConnectionEditor
            key={`${state.draft.connectionId}:${state.draft.platform}`}
            model={model}
            providerLabels={providerLabels}
            onCancel={cancel}
            imessage={imessage}
          />
        ) : null}
      </SettingsSubpage>
    </>
  );
}

/**
 * Moving between the overview, a connection and its setup form. Going back keeps what was typed;
 * Cancel puts it away as before.
 */
function useConnectionEditor(
  model: ChannelSetupForm,
  state: ReturnType<ChannelSetupForm["getState"]>,
) {
  const pages = useSettingsSubpages();
  const addButton = useRef<View>(null);
  const { openId, close, open } = pages;
  // The setup page has nothing to show once setup ends, nor a connection page once it is removed.
  useEffect(() => {
    if (openId === EDITOR_PAGE && !state.editing) close();
    const orphaned =
      openId?.startsWith(connectionPageId("")) &&
      !state.connections.some((entry) => connectionPageId(entry.connectionId) === openId);
    if (orphaned) close();
  }, [openId, close, state.editing, state.connections]);
  // A form left earlier comes back as it was, with its secrets hidden again.
  const resume = useCallback(() => {
    if (model.getState().revealed) model.toggleReveal();
  }, [model]);
  const addConnection = useCallback(() => {
    const { editing, draft, connections } = model.getState();
    const adding =
      editing && !connections.some((entry) => entry.connectionId === draft.connectionId);
    if (adding) resume();
    else model.open();
    open(EDITOR_PAGE, addButton);
  }, [model, open, resume]);
  const openEditor = useCallback(
    (connection: ChannelAgentConnectionStatus) => {
      const { editing, draft } = model.getState();
      if (editing && draft.connectionId === connection.connectionId) resume();
      else model.replace(connection);
      open(EDITOR_PAGE);
    },
    [model, open, resume],
  );
  const cancel = useCallback(() => {
    const { draft, connections } = model.getState();
    const replaced = connections.find((entry) => entry.connectionId === draft.connectionId);
    model.cancel();
    if (replaced) open(connectionPageId(replaced.connectionId));
    else close();
  }, [model, open, close]);
  return { openEditor, addConnection, addButton, cancel };
}

function OtherAppsRow({
  phase,
  unavailable,
  addButton,
  onAdd,
  onRefresh,
}: {
  phase: "idle" | "loading" | "saving";
  unavailable: boolean;
  addButton: React.RefObject<View | null>;
  onAdd: () => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const mark = useMemo(
    () => (
      <SettingsRowMark>
        <ThemedLeadIcon uniProps={leadIconProps} />
      </SettingsRowMark>
    ),
    [],
  );
  const beta = useMemo(() => <StatusBadge label={t("settings.integrations.beta")} />, [t]);
  return (
    <SettingsRow
      leading={mark}
      label={t("chatApps.otherApps")}
      labelAccessory={beta}
      hint={t("chatApps.otherAppsHint")}
      stackOnCompact
    >
      <View style={styles.actions}>
        <Button
          variant="ghost"
          size={size}
          leftIcon={RefreshCw}
          disabled={unavailable || phase === "loading"}
          onPress={onRefresh}
        >
          {t("chatApps.refresh")}
        </Button>
        <View ref={addButton} collapsable={false}>
          <Button
            variant="default"
            size={size}
            leftIcon={Plus}
            disabled={unavailable}
            onPress={onAdd}
          >
            {t("chatApps.addConnection")}
          </Button>
        </View>
      </View>
    </SettingsRow>
  );
}

function PairingPanel({ model }: { model: ChannelSetupForm }) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const pairing = state.pairing;
  const disabled = !state.online || pairing.busy;
  const setCode = useCallback((value: string) => model.setPairingCode(value), [model]);
  const approve = useCallback(() => {
    void model.approvePairing();
  }, [model]);
  const clear = useCallback(() => {
    void model.clearPairing();
  }, [model]);
  const close = useCallback(() => model.closePairing(), [model]);
  return (
    <View style={styles.form}>
      <Text style={settingsStyles.rowTitle}>Approve a new person</Text>
      <Text style={settingsStyles.rowHint}>
        Ask the person for the 8 character code the bot sent them, then type it here. Codes expire
        after an hour.
      </Text>
      {pairing.pending.length ? (
        pairing.pending.map((item) => (
          <Text key={item.userId + item.requestedAt} selectable style={settingsStyles.rowHint}>
            {item.userId} asked at {new Date(item.requestedAt).toLocaleTimeString()}
          </Text>
        ))
      ) : (
        <Text style={settingsStyles.rowHint}>No requests are waiting.</Text>
      )}
      {pairing.lockedUntil ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          Approvals are locked after too many wrong codes. (CHANNEL_PAIRING_LOCKED)
        </Text>
      ) : null}
      <Field label="Pairing code">
        <FormTextInput
          size={size}
          initialValue={pairing.code}
          onChangeText={setCode}
          editable={!disabled}
          accessibilityLabel="Pairing code"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          maxLength={8}
        />
      </Field>
      {pairing.notice ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowHint}>
          {pairing.notice}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button size={size} disabled={disabled} loading={pairing.busy} onPress={approve}>
          Approve code
        </Button>
        <Button
          size={size}
          variant="outline"
          disabled={disabled || pairing.pending.length === 0}
          onPress={clear}
        >
          Clear requests
        </Button>
        <Button size={size} variant="ghost" disabled={pairing.busy} onPress={close}>
          Close
        </Button>
      </View>
    </View>
  );
}

function TopicsPanel({ model }: { model: ChannelSetupForm }) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const topics = state.topics;
  const disabled = !state.online || topics.busy;
  const setters = useMemo(
    () => ({
      chatId: (value: string) => model.setTopicField("chatId", value),
      name: (value: string) => model.setTopicField("name", value),
      threadId: (value: string) => model.setTopicField("threadId", value),
    }),
    [model],
  );
  const save = useCallback(() => {
    void model.saveTopic();
  }, [model]);
  const close = useCallback(() => model.closeTopics(), [model]);
  return (
    <View style={styles.form}>
      <Text style={settingsStyles.rowTitle}>Forum topics</Text>
      <Text style={settingsStyles.rowHint}>
        Leave the topic ID empty to create a topic; the bot reuses one it already made with that
        name. Enter a topic ID to rename it.
      </Text>
      {topics.topics.length ? (
        topics.topics.map((topic) => (
          <Text key={topic.chatId + ":" + topic.threadId} selectable style={settingsStyles.rowHint}>
            {topic.name} · topic {topic.threadId} in {topic.chatId}
          </Text>
        ))
      ) : (
        <Text style={settingsStyles.rowHint}>The bot has not made any topics yet.</Text>
      )}
      <Field label="Chat ID">
        <FormTextInput
          size={size}
          initialValue={topics.chatId}
          onChangeText={setters.chatId}
          editable={!disabled}
          accessibilityLabel="Topic chat ID"
          autoCorrect={false}
          autoComplete="off"
          maxLength={21}
        />
      </Field>
      <Field label="Topic name">
        <FormTextInput
          size={size}
          initialValue={topics.name}
          onChangeText={setters.name}
          editable={!disabled}
          accessibilityLabel="Topic name"
          maxLength={128}
        />
      </Field>
      <Field label="Topic ID (to rename)">
        <FormTextInput
          size={size}
          initialValue={topics.threadId}
          onChangeText={setters.threadId}
          editable={!disabled}
          accessibilityLabel="Topic ID to rename"
          autoCorrect={false}
          autoComplete="off"
          maxLength={16}
        />
      </Field>
      {topics.notice ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowHint}>
          {topics.notice}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button size={size} disabled={disabled} loading={topics.busy} onPress={save}>
          {topics.threadId ? "Rename topic" : "Create topic"}
        </Button>
        <Button size={size} variant="ghost" disabled={topics.busy} onPress={close}>
          Close
        </Button>
      </View>
    </View>
  );
}

function ChannelConnectionEditor({
  model,
  providerLabels,
  onCancel,
  imessage,
}: {
  imessage: boolean;
  model: ChannelSetupForm;
  providerLabels?: Record<string, string>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !state.online || state.phase === "saving";
  const draft = state.draft;
  const setters = useDraftSetters(model);
  const displays = useMemo(
    () => ({
      platform: { label: channelPlatformName(draft.platform) },
      mode: { label: targetLabel(draft.mode, draft.toBot) },
      bot: draft.botAgentId
        ? {
            label:
              state.bots.find((bot) => bot.agentId === draft.botAgentId)?.name ?? "Unavailable Bot",
          }
        : null,
      project: draft.projectId
        ? {
            label:
              state.projects.find((project) => project.id === draft.projectId)?.name ??
              draft.projectId,
          }
        : null,
      provider: { label: providerLabels?.[draft.provider] ?? draft.provider },
      dmPolicy: { label: dmPolicyOptions.find((o) => o.value === draft.dmPolicy)!.label },
      groupPolicy: { label: groupPolicyOptions.find((o) => o.value === draft.groupPolicy)!.label },
    }),
    [
      draft.platform,
      draft.mode,
      draft.toBot,
      draft.botAgentId,
      state.bots,
      draft.projectId,
      draft.provider,
      draft.dmPolicy,
      draft.groupPolicy,
      state.projects,
      providerLabels,
    ],
  );
  const targetOptions = useMemo(
    () => (state.botTarget ? [...modeOptions, botModeOption] : modeOptions),
    [state.botTarget],
  );
  const botOptions = useMemo(
    () => state.bots.map((bot) => ({ id: bot.agentId, value: bot.agentId, label: bot.name })),
    [state.bots],
  );
  const projectOptions = useMemo(
    () =>
      state.projects.map((project) => ({ id: project.id, value: project.id, label: project.name })),
    [state.projects],
  );
  const providerOptions = useMemo(
    () =>
      state.providers.map((provider) => ({
        id: provider,
        value: provider,
        label: providerLabels?.[provider] ?? provider,
      })),
    [state.providers, providerLabels],
  );
  const changePlatform = useCallback(
    (value: ChannelAgentPlatform) => model.setPlatform(value),
    [model],
  );
  const changeMode = useCallback(
    (value: "chat" | "project" | "bot") => model.setMode(value),
    [model],
  );
  const changeBot = useCallback((value: string) => model.setField("botAgentId", value), [model]);
  const changeOwnSenders = useCallback(
    (value: boolean) => model.setField("ownSendersOnly", value),
    [model],
  );
  const guide = platforms.find((entry) => entry.value === draft.platform)!.guide;
  const guideLink = useMemo(() => ({ href: guide, label: t("chatApps.setupGuide") }), [guide, t]);
  const platformMark = useMemo(() => <PlatformMark platform={draft.platform} />, [draft.platform]);
  return (
    <View>
      <SettingsSection title={t("chatApps.credentials")} link={guideLink}>
        <SettingsCard>
          <View style={styles.form}>
            <SelectField
              label="Platform"
              size={size}
              value={draft.platform}
              selectedDisplay={displays.platform}
              triggerLeading={platformMark}
              options={imessage ? platformOptions : platformOptionsWithoutImessage}
              placeholder="Select a platform"
              emptyText="No platforms available"
              disabled={disabled}
              onChange={changePlatform}
            />
            <ChannelCredentialFields model={model} />
          </View>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.destination")}>
        <SettingsCard>
          <View style={styles.form}>
            <SelectField
              label="Allow"
              size={size}
              value={draft.toBot ? "bot" : draft.mode}
              selectedDisplay={displays.mode}
              options={targetOptions}
              placeholder="Select access"
              emptyText="No access modes available"
              disabled={disabled}
              onChange={changeMode}
            />
            {draft.toBot ? (
              <ChannelBotFields
                size={size}
                disabled={disabled}
                value={draft.botAgentId}
                display={displays.bot}
                options={botOptions}
                ownSendersOnly={draft.ownSendersOnly}
                onChange={changeBot}
                onOwnSendersChange={changeOwnSenders}
              />
            ) : null}
            {draft.mode === "project" ? (
              <SelectField
                label="Project on this computer"
                size={size}
                value={draft.projectId}
                selectedDisplay={displays.project}
                options={projectOptions}
                onChange={setters.projectId}
                disabled={disabled}
                placeholder="Select a project"
                emptyText="Add a project to this computer first"
                searchable
              />
            ) : null}
            {draft.mode === "chat" && !draft.toBot ? (
              <Text style={settingsStyles.rowHint}>
                General chat uses the qualified Claude profile with tools disabled.
              </Text>
            ) : null}
            {draft.toBot ? null : (
              <SelectField
                label="Agent software"
                size={size}
                value={draft.provider}
                selectedDisplay={displays.provider}
                options={providerOptions}
                placeholder="Select agent software"
                emptyText="No agent software available"
                onChange={setters.provider}
                disabled={disabled}
              />
            )}
          </View>
        </SettingsCard>
      </SettingsSection>
      <ReachSection
        draft={draft}
        accessPolicy={state.accessPolicy}
        size={size}
        disabled={disabled}
        setters={setters}
        displays={displays}
      />
      {state.accessPolicy ? (
        <PermissionsSection draft={draft} size={size} disabled={disabled} setters={setters} />
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={[settingsStyles.rowError, styles.pageError]}>
          {state.error}
        </Text>
      ) : null}
      {state.reviewed ? (
        <ReviewSection
          model={model}
          reviewed={state.reviewed}
          botName={displays.bot?.label ?? ""}
          onCancel={onCancel}
        />
      ) : (
        <View style={styles.pageActions}>
          <Button
            size={size}
            variant="ghost"
            disabled={state.phase === "saving"}
            onPress={onCancel}
          >
            {t("common.actions.cancel")}
          </Button>
          <Button size={size} disabled={disabled} onPress={model.review}>
            Review connection
          </Button>
        </View>
      )}
    </View>
  );
}

function useDraftSetters(model: ChannelSetupForm) {
  return useMemo(
    () => ({
      projectId: (value: string) => model.setField("projectId", value),
      provider: (value: string) => model.setField("provider", value),
      userIds: (value: string) => model.setField("userIds", value),
      channelIds: (value: string) => model.setField("channelIds", value),
      botUserIds: (value: string) => model.setField("botUserIds", value),
      approverUserIds: (value: string) => model.setField("approverUserIds", value),
      ownerUserIds: (value: string) => model.setField("ownerUserIds", value),
      homeChannelIds: (value: string) => model.setField("homeChannelIds", value),
      senderRules: (value: string) => model.setField("senderRules", value),
      replyAnchor: (value: boolean) => model.setField("replyAnchor", value),
      dmPolicy: (value: DmPolicy) => model.setField("dmPolicy", value),
      groupPolicy: (value: GroupPolicy) => model.setField("groupPolicy", value),
    }),
    [model],
  );
}

type DraftSetters = ReturnType<typeof useDraftSetters>;
type ControlSize = "sm" | "md";

/** Who may reach the bot, and from where. */
function ReachSection({
  draft,
  accessPolicy,
  size,
  disabled,
  setters,
  displays,
}: {
  draft: ChannelDraft;
  accessPolicy: boolean;
  size: ControlSize;
  disabled: boolean;
  setters: DraftSetters;
  displays: { dmPolicy: { label: string }; groupPolicy: { label: string } };
}) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("chatApps.reach")}>
      <SettingsCard>
        <View style={styles.form}>
          <View style={styles.columns}>
            <View style={styles.column}>
              <Field
                label="Allowed user IDs"
                hint="Comma-separated platform IDs. Only these people may use this connection."
              >
                <FormTextInput
                  size={size}
                  initialValue={draft.userIds}
                  onChangeText={setters.userIds}
                  editable={!disabled}
                  accessibilityLabel="Allowed user IDs"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Field>
            </View>
            <View style={styles.column}>
              <Field
                label="Allowed channel IDs"
                hint="Comma-separated channel or private-chat IDs. Every conversation needs explicit approval."
              >
                <FormTextInput
                  size={size}
                  initialValue={draft.channelIds}
                  onChangeText={setters.channelIds}
                  editable={!disabled}
                  accessibilityLabel="Allowed channel IDs"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Field>
            </View>
            {accessPolicy ? (
              <>
                <View style={styles.column}>
                  <SelectField
                    label="Direct messages"
                    size={size}
                    value={draft.dmPolicy}
                    selectedDisplay={displays.dmPolicy}
                    options={dmPolicyOptions}
                    placeholder="Select a policy"
                    emptyText="No policies available"
                    disabled={disabled}
                    onChange={setters.dmPolicy}
                  />
                </View>
                <View style={styles.column}>
                  <SelectField
                    label="Groups and channels"
                    size={size}
                    value={draft.groupPolicy}
                    selectedDisplay={displays.groupPolicy}
                    options={groupPolicyOptions}
                    placeholder="Select a policy"
                    emptyText="No policies available"
                    disabled={disabled}
                    onChange={setters.groupPolicy}
                  />
                </View>
              </>
            ) : null}
          </View>
          {accessPolicy && draft.dmPolicy === "pairing" ? (
            <Text style={settingsStyles.rowHint}>
              A new person who messages the bot is sent a one-time code. They read it to you and you
              approve it here. Without your approval nothing they write reaches the agent.
            </Text>
          ) : null}
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

function PermissionsSection({
  draft,
  size,
  disabled,
  setters,
}: {
  draft: ChannelDraft;
  size: ControlSize;
  disabled: boolean;
  setters: DraftSetters;
}) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("chatApps.permissions")}>
      <SettingsCard>
        <View style={styles.form}>
          <Field
            label="Approvers"
            hint="People from the list above who may also answer a permission request that someone else started."
          >
            <FormTextInput
              size={size}
              initialValue={draft.approverUserIds}
              onChangeText={setters.approverUserIds}
              editable={!disabled}
              accessibilityLabel="Approver IDs"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          <Field
            label="Restart owner"
            hint="The person from the list above who may send /restart in an approved chat to restart Amble on this computer. Leave empty to turn chat restart off."
          >
            <FormTextInput
              size={size}
              initialValue={draft.ownerUserIds}
              onChangeText={setters.ownerUserIds}
              editable={!disabled}
              accessibilityLabel="Restart owner ID"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          <Field
            label="Home channels"
            hint="Chats that hear “Amble is back online” after this computer restarts. Each must be an approved channel (on WhatsApp, an approved person)."
          >
            <FormTextInput
              size={size}
              initialValue={draft.homeChannelIds}
              onChangeText={setters.homeChannelIds}
              editable={!disabled}
              accessibilityLabel="Home channel IDs"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          <Field
            label="Other bots"
            hint="Listed people who are bots. Their messages are rate limited so two bots cannot talk forever."
          >
            <FormTextInput
              size={size}
              initialValue={draft.botUserIds}
              onChangeText={setters.botUserIds}
              editable={!disabled}
              accessibilityLabel="Bot user IDs"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          <Field
            label="Per-chat sender rules"
            hint={
              draft.platform === "telegram"
                ? "Narrow who may talk in one chat or topic: chat-id: user, user; chat-id#topic: user. A rule never adds people."
                : "Narrow who may talk in one chat: chat-id: user, user; other-chat: user. A rule never adds people."
            }
          >
            <FormTextInput
              size={size}
              initialValue={draft.senderRules}
              onChangeText={setters.senderRules}
              editable={!disabled}
              accessibilityLabel="Sender rules"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          {draft.platform === "telegram" ? (
            <SettingsRow
              label="Reply to the message"
              hint="Answer each request as a reply to the message that started it."
              stackOnCompact
            >
              <Switch
                value={draft.replyAnchor}
                onValueChange={setters.replyAnchor}
                disabled={disabled}
                accessibilityLabel="Reply to the message that started the request"
              />
            </SettingsRow>
          ) : null}
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

/** What is about to be enabled, before it is. */
function ReviewSection({
  model,
  reviewed,
  botName,
  onCancel,
}: {
  model: ChannelSetupForm;
  reviewed: NonNullable<ReturnType<ChannelSetupForm["getState"]>["reviewed"]>;
  botName: string;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !state.online || state.phase === "saving";
  const draft = state.draft;
  return (
    <SettingsSection title={t("chatApps.reviewConnection")}>
      <SettingsCard>
        <View style={styles.form}>
          <Text style={settingsStyles.rowTitle}>Review access on this computer</Text>
          <Text style={settingsStyles.rowHint}>
            {channelPlatformName(draft.platform)} ·{" "}
            {draft.toBot
              ? `Bot ${botName}, direct messages only`
              : `${draft.provider} · ${
                  draft.mode === "chat"
                    ? "General chat"
                    : state.projects.find((project) => project.id === draft.projectId)?.name
                }`}
          </Text>
          <Text selectable style={settingsStyles.rowHint}>
            People: {reviewed.allowedUserIds.join(", ")}
          </Text>
          <Text selectable style={settingsStyles.rowHint}>
            Channels: {reviewed.allowedChannelIds.join(", ")}
          </Text>
          {draftUsesCallback(draft) ? (
            <Text selectable style={settingsStyles.rowHint}>
              Callback: {draft.publicWebhookUrl}
            </Text>
          ) : null}
          <View style={styles.pageActions}>
            <Button
              size={size}
              variant="ghost"
              disabled={state.phase === "saving"}
              onPress={onCancel}
            >
              {t("common.actions.cancel")}
            </Button>
            <Button
              size={size}
              disabled={disabled}
              loading={state.phase === "saving"}
              onPress={model.enable}
            >
              Enable on this computer
            </Button>
          </View>
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const CREDENTIAL_KEYS = [
  "botToken",
  "applicationId",
  "appId",
  "appPassword",
  "tenantId",
  "publicWebhookUrl",
  "homeserverUrl",
  "matrixUserId",
  "accessToken",
  "serverUrl",
  "projectNumber",
  "serviceAccountEmail",
  "privateKey",
  "phoneNumberId",
  "appSecret",
  "verifyToken",
  "mailAddress",
  "mailUsername",
  "mailPassword",
  "imapHost",
  "imapPort",
  "smtpHost",
  "smtpPort",
  "smsAccountSid",
  "smsAuthToken",
  "smsNumber",
  "channelSecret",
  "channelAccessToken",
  "webexWebhookSecret",
  "zulipEmail",
  "zulipApiKey",
  "rcUserId",
  "rcAuthToken",
  "feishuAppId",
  "feishuAppSecret",
  "feishuVerificationToken",
  "feishuEncryptKey",
  "feishuRegion",
  "feishuMode",
  "dingClientId",
  "dingClientSecret",
  "wecomBotId",
  "wecomSecret",
  "qqAppId",
  "qqAppSecret",
  "ircServer",
  "ircPort",
  "ircNick",
  "ircServerPassword",
  "ircNickservPassword",
  "ncBaseUrl",
  "ncBotSecret",
  "ncBotName",
  "ncDmRooms",
  "synIncomingUrl",
  "synToken",
  "imPassword",
] as const;
type CredentialKey = (typeof CREDENTIAL_KEYS)[number];
interface CredentialField {
  key: CredentialKey;
  label: string;
  secret?: boolean;
}
const CALLBACK_NOTES: Partial<Record<ChannelAgentPlatform, string>> = {
  "microsoft-teams": " The bot must use this application and tenant.",
  "google-chat":
    " Set it as the Chat app's HTTP endpoint. Amble checks Google's signed token against the project number.",
  "whatsapp-cloud":
    " Set it as the webhook in Meta's app dashboard with the same verify token. Amble checks the app secret signature.",
  sms: " Set it as the number's incoming message webhook (HTTP POST). Amble checks Twilio's signature, which needs this exact URL.",
  line: " Set it as the webhook URL in the LINE Developers console and turn Use webhook on. Amble checks the channel secret signature.",
  webex:
    " Create a Webex webhook for messages created that points at this URL, using the same secret. Amble checks the signature before reading anything.",
  feishu:
    " Set it as the event request URL (HTTP callback) and subscribe to Receive message. Amble checks Feishu's signature with the encrypt key, and the verification token.",
  "nextcloud-talk":
    " Set it as the bot's webhook URL in Nextcloud (`occ talk:bot:install`). Amble checks the bot secret signature and posts replies through the bot message API.",
  "synology-chat":
    " Point Synology Chat's outgoing webhook at this URL with the same token. Replies use the incoming webhook URL above.",
};
const CALLBACK_FIELD: CredentialField = {
  key: "publicWebhookUrl",
  label: "Public HTTPS callback URL",
};
function credentialFields(platform: ChannelAgentPlatform): CredentialField[] {
  switch (platform) {
    case "microsoft-teams":
      return [
        { key: "appId", label: "Bot application ID" },
        { key: "tenantId", label: "Tenant ID" },
        { key: "appPassword", label: "Client secret", secret: true },
        CALLBACK_FIELD,
      ];
    case "matrix":
      return [
        { key: "homeserverUrl", label: "Homeserver URL (https)" },
        { key: "matrixUserId", label: "Bot user ID (@bot:server)" },
        { key: "accessToken", label: "Access token", secret: true },
      ];
    case "mattermost":
      return [
        { key: "serverUrl", label: "Server URL (https)" },
        { key: "botToken", label: "Bot token", secret: true },
      ];
    case "google-chat":
      return [
        { key: "projectNumber", label: "Google Cloud project number" },
        { key: "serviceAccountEmail", label: "Service account email" },
        { key: "privateKey", label: "Service account private key", secret: true },
        CALLBACK_FIELD,
      ];
    case "whatsapp-cloud":
      return [
        { key: "phoneNumberId", label: "Phone number ID" },
        { key: "accessToken", label: "Access token", secret: true },
        { key: "appSecret", label: "App secret", secret: true },
        { key: "verifyToken", label: "Webhook verify token", secret: true },
        CALLBACK_FIELD,
      ];
    case "email":
      return [
        { key: "mailAddress", label: "Mailbox address" },
        { key: "mailUsername", label: "Login name (blank: the address)" },
        { key: "mailPassword", label: "App password", secret: true },
        { key: "imapHost", label: "IMAP server (port 993 TLS, or 143 STARTTLS)" },
        { key: "imapPort", label: "IMAP port" },
        { key: "smtpHost", label: "SMTP server (port 465 TLS, or 587 STARTTLS)" },
        { key: "smtpPort", label: "SMTP port" },
      ];
    case "sms":
      return [
        { key: "smsAccountSid", label: "Twilio account SID" },
        { key: "smsAuthToken", label: "Twilio auth token", secret: true },
        { key: "smsNumber", label: "Twilio phone number (+15551234567)" },
        CALLBACK_FIELD,
      ];
    case "line":
      return [
        { key: "channelSecret", label: "Channel secret", secret: true },
        { key: "channelAccessToken", label: "Channel access token", secret: true },
        CALLBACK_FIELD,
      ];
    case "webex":
      return [
        { key: "botToken", label: "Bot access token", secret: true },
        { key: "webexWebhookSecret", label: "Webhook secret", secret: true },
        CALLBACK_FIELD,
      ];
    case "zulip":
      return [
        { key: "serverUrl", label: "Zulip URL (https)" },
        { key: "zulipEmail", label: "Bot email address" },
        { key: "zulipApiKey", label: "Bot API key", secret: true },
      ];
    case "rocketchat":
      return [
        { key: "serverUrl", label: "Rocket.Chat URL (https)" },
        { key: "rcUserId", label: "Bot user ID" },
        { key: "rcAuthToken", label: "Personal access token", secret: true },
      ];
    case "feishu":
      return [
        { key: "feishuAppId", label: "App ID" },
        { key: "feishuAppSecret", label: "App secret", secret: true },
        { key: "feishuVerificationToken", label: "Verification token", secret: true },
        { key: "feishuEncryptKey", label: "Encrypt key", secret: true },
        { key: "feishuRegion", label: "Region (feishu or lark)" },
        { key: "feishuMode", label: "Connection (webhook or websocket)" },
        CALLBACK_FIELD,
      ];
    case "dingtalk":
      return [
        { key: "dingClientId", label: "Client ID (AppKey)" },
        { key: "dingClientSecret", label: "Client secret (AppSecret)", secret: true },
      ];
    case "wecom":
      return [
        { key: "wecomBotId", label: "Bot ID" },
        { key: "wecomSecret", label: "Secret", secret: true },
      ];
    case "qq":
      return [
        { key: "qqAppId", label: "AppID" },
        { key: "qqAppSecret", label: "AppSecret", secret: true },
      ];
    case "irc":
      return [
        { key: "ircServer", label: "IRC server (TLS)" },
        { key: "ircPort", label: "Port (usually 6697)" },
        { key: "ircNick", label: "Bot nickname" },
        { key: "ircServerPassword", label: "Server password (optional)", secret: true },
        { key: "ircNickservPassword", label: "NickServ password (optional)", secret: true },
      ];
    case "nextcloud-talk":
      return [
        { key: "ncBaseUrl", label: "Nextcloud address (https)" },
        { key: "ncBotSecret", label: "Bot shared secret", secret: true },
        { key: "ncBotName", label: "Bot display name (for mentions)" },
        { key: "ncDmRooms", label: "Direct-message room tokens (comma separated, optional)" },
        CALLBACK_FIELD,
      ];
    case "synology-chat":
      return [
        { key: "synIncomingUrl", label: "Incoming webhook URL (https)", secret: true },
        { key: "synToken", label: "Outgoing webhook token", secret: true },
        CALLBACK_FIELD,
      ];
    case "imessage":
      return [
        { key: "serverUrl", label: "BlueBubbles server URL" },
        { key: "imPassword", label: "Server password", secret: true },
      ];
    case "discord":
      return [
        { key: "botToken", label: "Bot token", secret: true },
        { key: "applicationId", label: "Application ID" },
      ];
    default:
      return [{ key: "botToken", label: "Bot token", secret: true }];
  }
}

function RevealButton({
  revealed,
  size,
  disabled,
  onPress,
}: {
  revealed: boolean;
  size: "sm" | "md";
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.actions}>
      <Button
        size={size}
        variant="ghost"
        leftIcon={revealed ? EyeOff : Eye}
        disabled={disabled}
        onPress={onPress}
      >
        {revealed ? "Hide credentials" : "Show credentials"}
      </Button>
    </View>
  );
}

function ImessageHint({ platform }: { platform: ChannelAgentPlatform }) {
  if (platform !== "imessage") return null;
  return (
    <Text style={settingsStyles.rowHint}>
      This computer asks your BlueBubbles server for new messages; no public callback is needed. Use
      https, or http only on this computer or your private network. List people by the phone number
      or email they message from. List a group by its chat GUID; one-to-one chats need no channel
      ID. Text only.
    </Text>
  );
}

const SERVICE_HINTS: Partial<Record<string, string>> = {
  wecom:
    "No public callback is needed. Create a smart bot in long connection mode and list people by user ID. In a group it answers when mentioned.",
  qq: "No public callback is needed. IDs are QQ openids, so pairing is the easy way to add a person. QQ only allows replies for 60 minutes (groups: 5) after a message.",
};

function ServiceHint({ platform }: { platform: string }) {
  const hint = SERVICE_HINTS[platform];
  return hint ? <Text style={settingsStyles.rowHint}>{hint}</Text> : null;
}

function ChannelCredentialFields({ model }: { model: ChannelSetupForm }) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !state.online || state.phase === "saving";
  const draft = state.draft;
  const changeCredential = useMemo(() => {
    const setter = (key: CredentialKey) => (value: string) => model.setField(key, value);
    return Object.fromEntries(CREDENTIAL_KEYS.map((key) => [key, setter(key)])) as Record<
      CredentialKey,
      (value: string) => void
    >;
  }, [model]);
  const fields = credentialFields(draft.platform);
  return (
    <>
      {fields.map((field) => (
        <Field key={field.key} label={field.label}>
          <FormTextInput
            size={size}
            initialValue={draft[field.key]}
            onChangeText={changeCredential[field.key]}
            editable={!disabled}
            secureTextEntry={field.secret && !state.revealed}
            autoComplete="off"
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel={field.label}
          />
        </Field>
      ))}
      <RevealButton
        revealed={state.revealed}
        size={size}
        disabled={disabled}
        onPress={model.toggleReveal}
      />
      {draftUsesCallback(draft) ? (
        <Text selectable style={settingsStyles.rowHint}>
          Use your HTTPS ingress with the callback path /api/channel-agent/{draft.connectionId}.
          Configure that full URL in the platform and above.
          {CALLBACK_NOTES[draft.platform] ?? ""}
        </Text>
      ) : null}
      {draft.platform === "matrix" || draft.platform === "mattermost" ? (
        <Text style={settingsStyles.rowHint}>
          This computer connects out to your server; no public callback is needed.
          {draft.platform === "matrix" ? " Encrypted rooms are not supported." : ""} Use user IDs
          and room or channel IDs as your server shows them.
        </Text>
      ) : null}
      {draft.platform === "email" ? (
        <Text style={settingsStyles.rowHint}>
          This computer checks the mailbox for new mail and answers by email. List the sender
          addresses that may write; leave channel IDs empty. Only mail your provider has
          authenticated (DMARC or DKIM pass) is read, and replies go to that sender only. Use an app
          password for a dedicated mailbox. Encrypted connections only: ports 993 and 465 use TLS;
          143 and 587 upgrade with STARTTLS before any login.
        </Text>
      ) : null}
      {draft.platform === "sms" ? (
        <Text style={settingsStyles.rowHint}>
          Text messages to your Twilio number reach the agent only from listed phone numbers (E.164,
          such as +15551234567); channel IDs are not used. Texts are plain text and long answers are
          split. SMS is not private: your carrier and Twilio can read it.
        </Text>
      ) : null}
      {draft.platform === "line" ? (
        <Text style={settingsStyles.rowHint}>
          List LINE user IDs (U followed by 32 characters) as approved people. For a group, also
          list its group ID as a channel; the bot answers there only when it is mentioned. Replies
          are plain text.
        </Text>
      ) : null}
      {draft.platform === "webex" ? (
        <Text style={settingsStyles.rowHint}>
          List people by their Webex email address. Direct messages need no room entry; for a group
          space also list the room ID as a channel (the bot only sees messages that mention it).
          Answers are sent as Webex markdown.
        </Text>
      ) : null}
      {draft.platform === "zulip" ? (
        <Text style={settingsStyles.rowHint}>
          This computer connects out to your Zulip server; no public callback is needed. List people
          by their Zulip user ID (shown in their profile) and streams by stream ID. In a stream the
          bot answers only when it is mentioned, in the same topic. Group direct messages are
          ignored.
        </Text>
      ) : null}
      {draft.platform === "rocketchat" ? (
        <Text style={settingsStyles.rowHint}>
          This computer connects out to your server over its realtime connection; no public callback
          is needed. List people by their user ID (Administration, Users) and rooms by room ID. In a
          room the bot answers only when mentioned. Messages sent while Amble was off are answered
          when it starts again, if they are no more than ten minutes old.
        </Text>
      ) : null}
      {draft.platform === "feishu" ? (
        <Text style={settingsStyles.rowHint}>
          List people by their open ID (ou_...) as this app sees it. A direct chat needs only the
          person; for a group chat also list its chat ID (oc_...) as a channel, and the bot answers
          only when it is mentioned. Webhook mode (the default) needs both the encrypt key and the
          verification token and a public callback. Type websocket as the connection to have this
          computer connect out instead: no public URL, token or encrypt key is needed.
        </Text>
      ) : null}
      {draft.platform === "dingtalk" ? (
        <Text style={settingsStyles.rowHint}>
          This computer connects out to DingTalk in Stream mode; no public callback is needed.
          Create an enterprise robot, choose Stream mode for message receiving, and list people by
          staff ID. In a group the bot answers only when it is mentioned. DingTalk gives a reply
          address that lasts about two hours after each message, so a restart notice or a saved
          message is answered only within that time.
        </Text>
      ) : null}
      <ServiceHint platform={draft.platform} />
      {draft.platform === "irc" ? (
        <Text style={settingsStyles.rowHint}>
          This computer connects out over TLS; no public callback is needed. A nickname is not an
          identity, so list people by their network account name (what NickServ knows them as), not
          their nick: the network must support account-tag, and messages from anyone not logged in
          are ignored. List channels with the leading #; in a channel the bot answers only a line
          that starts with its nickname and a colon.
        </Text>
      ) : null}
      {draft.platform === "nextcloud-talk" ? (
        <Text style={settingsStyles.rowHint}>
          This computer receives signed webhook calls from your Nextcloud server; the callback is
          required. List people by their Nextcloud user ID (what appears after `users/`) and rooms
          by their Talk room token. A room answers only when the bot is mentioned by name; list
          direct-message room tokens above so Amble can tell those apart. Replies use Talk&apos;s
          bot message API.
        </Text>
      ) : null}
      {draft.platform === "synology-chat" ? (
        <Text style={settingsStyles.rowHint}>
          Synology Chat is direct messages only. Create an outgoing webhook with a token and an
          incoming webhook URL, point the outgoing webhook at this computer&apos;s callback, and
          list people by their numeric Synology user ID. No room IDs are needed.
        </Text>
      ) : null}
      <ImessageHint platform={draft.platform} />
      {draft.platform === "telegram" ? (
        <Text style={settingsStyles.rowHint}>
          This computer polls your bot. Existing webhooks are preserved; migrate them explicitly
          before enabling polling.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { gap: theme.spacing[2], flexWrap: "wrap", flexDirection: "row" },
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  columns: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  column: { flexGrow: 1, flexShrink: 1, flexBasis: 260, minWidth: 0 },
  pageActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  pageError: { marginBottom: theme.spacing[4] },
}));
