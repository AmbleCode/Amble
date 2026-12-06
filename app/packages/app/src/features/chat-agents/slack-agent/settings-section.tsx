import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SlackAgentConnectionStatus } from "@getpaseo/protocol/slack-agent";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSwitch } from "@/components/settings";
import { SlackMarkIcon } from "@/components/icons/message-integration-icons";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldDisplay } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { createSlackSetupClient, slackSetupEndpoint } from "./setup-client";
import {
  openSlackPromptAppForm,
  type SlackPromptAppDependencies,
  type SlackPromptAppForm as SlackPromptAppFormModel,
} from "./prompt-app-model";
import {
  openSlackSetupForm,
  type SlackSetupDependencies,
  type SlackSetupForm,
} from "./setup-model";

const SETUP_URL = "https://www.amblecode.com/slack";
const slackMark = <SlackMarkIcon size={24} branded />;
function SlackProgressMark() {
  const { t } = useTranslation();
  return (
    <>
      {slackMark}
      <StatusBadge label={t("settings.integrations.beta")} />
    </>
  );
}
const slackProgressMark = <SlackProgressMark />;
const openSlackWebsite = () => void openExternalUrl(SETUP_URL);
export function SlackAgentSection({ serverId }: { serverId: string | null }) {
  const supported = useHostFeature(serverId, "slackAgent");
  const promptAppSupported = useHostFeature(serverId, "slackPromptApp");
  const client = useHostRuntimeClient(serverId ?? "");
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const endpoint = slackSetupEndpoint();
  const deps = useMemo<SlackSetupDependencies | null>(() => {
    if (!endpoint || !client) return null;
    return {
      endpoint,
      ...createSlackSetupClient(endpoint),
      configure: (config) => client.configureSlackAgentConnection(config).then((r) => r.connection),
      remove: (id) => client.removeSlackAgentConnection(id),
      load: async () => {
        const [connections, projects, providers] = await Promise.all([
          client.listSlackAgentConnections(),
          client.listProjects(),
          client.listAvailableProviders(),
        ]);
        return {
          connections: connections.connections,
          projects: projects.projects.map((p) => ({
            id: p.projectId,
            name: p.projectCustomName ?? p.projectDisplayName,
          })),
          providers: providers.providers.filter((p) => p.available).map((p) => p.provider),
        };
      },
    };
  }, [client, endpoint]);
  if (!supported || !client) return null;
  if (!endpoint)
    return (
      <SettingsCard>
        <SettingsRow
          label="Amble in Slack"
          labelAccessory={slackProgressMark}
          stackOnCompact
          error="The Slack service is not configured for this build. (SLACK_SERVICE_UNAVAILABLE)"
        />
      </SettingsCard>
    );
  const promptApp = {
    supported: promptAppSupported,
    deps: {
      set: (connectionId, app) => client.setSlackPromptApp(connectionId, app).then((r) => r.status),
      status: () => client.listSlackPromptApps().then((r) => r.apps),
    } satisfies SlackPromptAppDependencies,
  };
  return (
    <ConnectedSlackSettings key={serverId} online={online} deps={deps!} promptApp={promptApp} />
  );
}

export interface SlackPromptAppSupport {
  /** The host advertises `slackPromptApp`. Without it the rows only explain the update. */
  supported: boolean;
  deps: SlackPromptAppDependencies;
}

export function ConnectedSlackSettings({
  deps,
  online,
  promptApp,
}: {
  deps: SlackSetupDependencies;
  online: boolean;
  promptApp?: SlackPromptAppSupport;
}) {
  const [model] = useState(() => openSlackSetupForm(deps));
  const [lifetime] = useState(() => ({ mount: 0 }));
  useEffect(() => {
    const mount = ++lifetime.mount;
    void model.refresh();
    // StrictMode replays effects on the same form instance. A real unmount closes
    // it after that replay opportunity, before later asynchronous work can resume.
    return () =>
      queueMicrotask(() => {
        if (lifetime.mount === mount) model.close();
      });
  }, [lifetime, model]);
  return <SlackAgentSettingsForm model={model} online={online} promptApp={promptApp} />;
}

export function SlackAgentSettingsForm({
  model,
  online,
  promptApp,
}: {
  model: SlackSetupForm;
  online: boolean;
  promptApp?: SlackPromptAppSupport;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const busy = state.phase === "loading" || state.phase === "saving";
  const unavailable = busy || !online;
  const startSetup = useCallback(() => {
    model.startSetup();
    openSlackWebsite();
  }, [model]);
  const review = useCallback(() => void model.review(), [model]);
  const enable = useCallback(() => void model.enable(), [model]);
  const refresh = useCallback(() => void model.refresh(), [model]);
  const setProvider = useCallback(
    (value: string, display: SelectFieldDisplay) => model.setProvider(value, display.label),
    [model],
  );
  const setChannel = useCallback(
    (value: string, display: SelectFieldDisplay) => model.setChannel(value, display.label),
    [model],
  );
  const setProject = useCallback(
    (value: string, display: SelectFieldDisplay) => model.setProject(value || null, display.label),
    [model],
  );
  const providerDisplay = useMemo(
    () => ({ label: state.providerDisplay }),
    [state.providerDisplay],
  );
  const channelDisplay = useMemo(
    () => (state.channelDisplay ? { label: state.channelDisplay } : null),
    [state.channelDisplay],
  );
  const projectDisplay = useMemo(
    () => (state.projectDisplay ? { label: state.projectDisplay } : null),
    [state.projectDisplay],
  );
  return (
    <View style={styles.section}>
      <SettingsCard>
        <SettingsRow
          label="Amble in Slack"
          labelAccessory={slackProgressMark}
          stackOnCompact
          hint="Mention @Amble for general chat or work on an approved project."
        >
          <Button variant="outline" size={size} onPress={startSetup}>
            Add to Slack
          </Button>
        </SettingsRow>
        {state.setupStarted || !online ? (
          <View style={styles.form}>
            {state.setupStarted ? (
              <>
                <Field label="Setup code" error={!state.preview ? state.error : undefined}>
                  <FormTextInput
                    key={state.phase === "ready" ? "saved" : "draft"}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!unavailable}
                    size={size}
                    accessibilityLabel="Slack setup code"
                    onChangeText={model.setCode}
                  />
                </Field>
                {!state.preview ? (
                  <Button size={size} variant="outline" disabled={unavailable} onPress={review}>
                    {busy ? "Checking…" : "Review connection"}
                  </Button>
                ) : null}
                {state.preview ? (
                  <>
                    <Text style={settingsStyles.rowTitle}>
                      Slack workspace {state.preview.teamId} · person {state.preview.userId}
                    </Text>
                    <SelectField
                      label="Agent provider"
                      size={size}
                      value={state.provider}
                      selectedDisplay={providerDisplay}
                      options={state.providers.map((value) => ({ id: value, value, label: value }))}
                      onChange={setProvider}
                      placeholder="Choose provider"
                      emptyText="No agent provider is available"
                      disabled={unavailable}
                    />
                    <SelectField
                      label="Slack channel"
                      size={size}
                      value={state.channelId}
                      selectedDisplay={channelDisplay}
                      options={state.preview.availableChannels.map((c) => ({
                        id: c.channelId,
                        value: c.channelId,
                        label: c.channelId.startsWith("D") ? c.name : `#${c.name}`,
                      }))}
                      onChange={setChannel}
                      placeholder="Choose an approved channel"
                      emptyText="Invite Amble to a channel, then create another setup code"
                      disabled={unavailable}
                      searchable
                    />
                    <SelectField
                      label="Project on this computer"
                      size={size}
                      value={state.projectId}
                      selectedDisplay={projectDisplay}
                      options={[
                        { id: "chat-only", value: "", label: "General chat only" },
                        ...state.projects.map((p) => ({ id: p.id, value: p.id, label: p.name })),
                      ]}
                      onChange={setProject}
                      placeholder="General chat only"
                      emptyText="Add a project to this computer first"
                      disabled={unavailable}
                      searchable
                    />
                    {state.error ? (
                      <Text accessibilityRole="alert" style={settingsStyles.rowError}>
                        {state.error}
                      </Text>
                    ) : null}
                    <Button size={size} disabled={unavailable} onPress={enable}>
                      {state.phase === "saving" ? "Enabling…" : "Enable on this computer"}
                    </Button>
                  </>
                ) : null}
              </>
            ) : null}
            {!online ? (
              <Text accessibilityRole="alert" style={settingsStyles.rowError}>
                This computer is disconnected. Reconnect to change Slack access.
              </Text>
            ) : null}
            {state.phase === "ready" ? (
              <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
                Slack is enabled on this computer.
              </Text>
            ) : null}
          </View>
        ) : null}
        {state.preview ? (
          <SettingsSwitch
            label="Allow general chat"
            value={state.chatEnabled}
            onValueChange={model.setChatEnabled}
            disabled={unavailable}
          />
        ) : null}
        {state.connections.map((connection) => (
          <SlackConnectionRow
            key={connection.connectionId}
            connection={connection}
            model={model}
            size={size}
            disabled={unavailable}
            promptApp={promptApp}
          />
        ))}
        {state.phase === "failed" && !state.preview ? (
          <SettingsRow label="Connection unavailable" error={state.error ?? undefined}>
            <Button variant="outline" size={size} disabled={unavailable} onPress={refresh}>
              Retry
            </Button>
          </SettingsRow>
        ) : null}
      </SettingsCard>
    </View>
  );
}
function SlackConnectionRow({
  connection,
  model,
  size,
  disabled,
  promptApp,
}: {
  connection: SlackAgentConnectionStatus;
  model: SlackSetupForm;
  size: "sm" | "md";
  disabled: boolean;
  promptApp?: SlackPromptAppSupport;
}) {
  const disconnect = useCallback(
    () => void model.remove(connection.connectionId),
    [model, connection.connectionId],
  );
  return (
    <>
      <SettingsRow
        label={`${connection.teamId} · ${connection.userId}`}
        labelAccessory={slackMark}
        hint={`${connection.channels.length} approved channels${
          connection.chatEnabled ? " · General chat" : ""
        }`}
        stackOnCompact
      >
        <Button size={size} variant="outline" disabled={disabled} onPress={disconnect}>
          Disconnect
        </Button>
      </SettingsRow>
      {promptApp ? (
        promptApp.supported ? (
          <SlackPromptAppRows
            connectionId={connection.connectionId}
            deps={promptApp.deps}
            size={size}
            disabled={disabled}
          />
        ) : (
          <SettingsRow
            label="Code prompts in Slack"
            stackOnCompact
            error="Update Amble on this computer to set up code prompts in Slack. (SLACK_HOST_UPDATE_REQUIRED)"
          />
        )
      ) : null}
    </>
  );
}

/**
 * Your own Slack app, for one-time-code prompts that stay out of the chat (ADR-0197). Both
 * fields are write-only: they are emptied on submit and the host never sends them back.
 */
function SlackPromptAppRows({
  connectionId,
  deps,
  size,
  disabled,
}: {
  connectionId: string;
  deps: SlackPromptAppDependencies;
  size: "sm" | "md";
  disabled: boolean;
}) {
  const [model] = useState(() => openSlackPromptAppForm(connectionId, deps));
  const [lifetime] = useState(() => ({ mount: 0 }));
  useEffect(() => {
    const mount = ++lifetime.mount;
    void model.refresh();
    return () =>
      queueMicrotask(() => {
        if (lifetime.mount === mount) model.close();
      });
  }, [lifetime, model]);
  return <SlackPromptAppForm model={model} size={size} disabled={disabled} />;
}

export function SlackPromptAppForm({
  model,
  size,
  disabled,
}: {
  model: SlackPromptAppFormModel;
  size: "sm" | "md";
  disabled: boolean;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const busy = state.phase === "loading" || state.phase === "saving";
  const locked = disabled || busy;
  const save = useCallback(() => void model.save(), [model]);
  const remove = useCallback(() => void model.remove(), [model]);
  const status = state.configured
    ? state.connected
      ? "Connected"
      : "Saved, not connected"
    : "Not set up";
  const labelAccessory = useMemo(() => <StatusBadge label={status} />, [status]);
  return (
    <View style={styles.form}>
      <SettingsRow
        label="Code prompts in Slack"
        labelAccessory={labelAccessory}
        hint="Optional. Use your own Slack app so one-time codes go into a private form instead of the chat. The code still passes through Slack servers. In your app, turn on Socket Mode, Interactivity and the chat:write scope, then invite it to the channel."
        stackOnCompact
      />
      <Field label="Bot token (xoxb-)">
        <FormTextInput
          key={`bot-${state.fieldKey}`}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!locked}
          size={size}
          accessibilityLabel="Slack bot token"
          placeholder={state.configured ? "Saved. Enter a new token to replace it." : undefined}
          onChangeText={model.setBotToken}
        />
      </Field>
      <Field label="App-level token (xapp-)">
        <FormTextInput
          key={`app-${state.fieldKey}`}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!locked}
          size={size}
          accessibilityLabel="Slack app-level token"
          placeholder={state.configured ? "Saved. Enter a new token to replace it." : undefined}
          onChangeText={model.setAppToken}
        />
      </Field>
      {state.error ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          {state.error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button size={size} disabled={locked || !state.hasBot || !state.hasApp} onPress={save}>
          {state.phase === "saving" ? "Saving…" : "Save tokens"}
        </Button>
        {state.configured ? (
          <Button size={size} variant="outline" disabled={locked} onPress={remove}>
            Remove tokens
          </Button>
        ) : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
