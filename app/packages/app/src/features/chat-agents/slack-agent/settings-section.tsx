import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { SlackAgentConnectionStatus } from "@getpaseo/protocol/slack-agent";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Hash from "lucide-react-native/icons/hash";
import {
  SettingsBlock,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from "@/components/settings";
import {
  SettingsRowMark,
  SettingsServiceRow,
  type ServiceStatus,
} from "@/components/settings/service-row";
import {
  SettingsSubpage,
  SettingsSubpageOverview,
  useSettingsSubpages,
} from "@/components/settings/subpage";
import { SlackMarkIcon } from "@/components/icons/message-integration-icons";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldDisplay } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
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
import { diagnosticSummary, lastKnownStatus } from "../status";

const SETUP_URL = "https://www.amblecode.com/slack";
const slackMark = <SlackMarkIcon size={24} branded />;
const slackRowMark = <SettingsRowMark>{slackMark}</SettingsRowMark>;
const ThemedHash = withUnistyles(Hash);
const hashProps = (theme: Theme) => ({ size: theme.iconSize.md, color: theme.colors.foreground });
const workspaceMark = <ThemedHash uniProps={hashProps} />;
const workspaceRowMark = <SettingsRowMark>{workspaceMark}</SettingsRowMark>;
const SETUP_PAGE = "slack:setup";
const connectionPageId = (connectionId: string) => `slack:conn:${connectionId}`;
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
  if (!endpoint) return <SlackServiceUnavailable />;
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

function SlackServiceUnavailable() {
  const { t } = useTranslation();
  const { open } = useSettingsSubpages();
  const pageId = "slack:unavailable";
  const openDetails = useCallback((row: View | null) => open(pageId, { current: row }), [open]);
  const message = t("chatApps.slackConfigUnavailable");
  const title = t("chatApps.slack");
  return (
    <>
      <SettingsSubpageOverview>
        <SettingsCard>
          <SettingsServiceRow
            title={title}
            mark={slackMark}
            hint={message}
            status={{ label: t("settings.integrations.beta"), variant: "muted" }}
            onOpen={openDetails}
          />
        </SettingsCard>
      </SettingsSubpageOverview>
      <SettingsSubpage id={pageId} title={title}>
        <SettingsBlock>
          <SettingsCard>
            <SettingsRow label={message} error="SLACK_SERVICE_UNAVAILABLE" />
          </SettingsCard>
        </SettingsBlock>
      </SettingsSubpage>
    </>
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
  const unavailable = state.phase === "loading" || state.phase === "saving" || !online;
  const { openId, close } = useSettingsSubpages();
  useEffect(() => {
    const orphaned =
      openId?.startsWith(connectionPageId("")) &&
      !state.connections.some((entry) => connectionPageId(entry.connectionId) === openId);
    if (orphaned) close();
  }, [openId, close, state.connections]);
  return (
    <>
      <SettingsSubpageOverview>
        <SlackOverview model={model} online={online} unavailable={unavailable} />
      </SettingsSubpageOverview>
      <SlackSetupPage model={model} online={online} />
      {state.connections.map((connection) => (
        <SlackConnectionPage
          key={connection.connectionId}
          connection={connection}
          model={model}
          online={online}
          disabled={unavailable}
          promptApp={promptApp}
        />
      ))}
    </>
  );
}

/** Starts the one-time setup on the Slack account page and shows where its code goes. */
function useStartSlackSetup(model: SlackSetupForm) {
  const pages = useSettingsSubpages();
  const button = useRef<View>(null);
  const { open } = pages;
  const start = useCallback(() => {
    model.startSetup();
    openSlackWebsite();
    open(SETUP_PAGE, button);
  }, [model, open]);
  return { button, start };
}

function SlackOverview({
  model,
  online,
  unavailable,
}: {
  model: SlackSetupForm;
  online: boolean;
  unavailable: boolean;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { button, start } = useStartSlackSetup(model);
  const checking =
    state.phase === "loading" && !state.loaded && !state.setupStarted && !state.preview;
  const beta = useMemo(() => <StatusBadge label={t("settings.integrations.beta")} />, [t]);
  return (
    <SettingsCard testID="chat-apps-slack">
      <SettingsRow
        leading={slackRowMark}
        label={t("chatApps.slack")}
        labelAccessory={beta}
        stackOnCompact
        hint={t("chatApps.slackHint")}
      >
        <View ref={button} collapsable={false}>
          <Button variant="outline" size={size} onPress={start}>
            {t("chatApps.addToSlack")}
          </Button>
        </View>
      </SettingsRow>
      {checking ? <SettingsRow hint={t("chatApps.checkingSlack")} /> : null}
      {state.loaded && state.connections.length === 0 ? (
        <SettingsRow leading={workspaceRowMark} label={t("chatApps.noSlack")} />
      ) : null}
      {state.connections.map((connection) => (
        <SlackWorkspaceRow key={connection.connectionId} connection={connection} online={online} />
      ))}
      <SlackUnavailableRow model={model} disabled={unavailable} summary />
      {!online ? <SlackOfflineNotice /> : null}
      {state.phase === "ready" ? <SlackEnabledNotice /> : null}
    </SettingsCard>
  );
}

function slackGrant(t: TFunction, connection: SlackAgentConnectionStatus) {
  const channels = t("chatApps.approvedChannels", { count: connection.channels.length });
  return connection.chatEnabled ? `${channels} · ${t("chatApps.generalChat")}` : channels;
}

function SlackWorkspaceRow({
  connection,
  online,
}: {
  connection: SlackAgentConnectionStatus;
  online: boolean;
}) {
  const { t } = useTranslation();
  const { open } = useSettingsSubpages();
  const openPage = useCallback(
    (row: View | null) => open(connectionPageId(connection.connectionId), { current: row }),
    [open, connection.connectionId],
  );
  return (
    <SettingsServiceRow
      title={`${connection.teamId} · ${connection.userId}`}
      mark={workspaceMark}
      hint={slackGrant(t, connection)}
      status={lastKnownStatus(t, { label: t("chatApps.saved"), variant: "muted" }, online)}
      onOpen={openPage}
      testID={`slack-workspace-${connection.connectionId}`}
    />
  );
}

/** A load or disconnect that failed, with the way to try again. */
function SlackUnavailableRow({
  model,
  disabled,
  summary,
}: {
  model: SlackSetupForm;
  disabled: boolean;
  summary?: boolean;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const refresh = useCallback(() => void model.refresh(), [model]);
  if (state.phase !== "failed" || state.preview) return null;
  const fallback = t("chatApps.connectionUnavailable");
  const error = summary && state.error ? diagnosticSummary(state.error, fallback) : state.error;
  return (
    <SettingsRow label={fallback} error={error ?? undefined}>
      <Button variant="outline" size={size} disabled={disabled} onPress={refresh}>
        {t("common.actions.retry")}
      </Button>
    </SettingsRow>
  );
}

function SlackOfflineNotice() {
  const { t } = useTranslation();
  return <SettingsRow error={t("chatApps.slackDisconnected")} />;
}

function SlackEnabledNotice() {
  const { t } = useTranslation();
  return (
    <View accessibilityLiveRegion="polite">
      <SettingsRow hint={t("chatApps.slackEnabled")} />
    </View>
  );
}

function SlackSetupPage({ model, online }: { model: SlackSetupForm; online: boolean }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const { openId, close } = useSettingsSubpages();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const busy = state.phase === "loading" || state.phase === "saving";
  const unavailable = busy || !online;
  // Once enabled there is nothing left to do here; the overview says so.
  const previousPhase = useRef(state.phase);
  useEffect(() => {
    const enabled = previousPhase.current !== "ready" && state.phase === "ready";
    previousPhase.current = state.phase;
    const empty = !state.setupStarted && !state.preview;
    if (openId === SETUP_PAGE && (enabled || empty)) close();
  }, [state.phase, state.setupStarted, state.preview, openId, close]);
  const startSetup = useCallback(() => {
    model.startSetup();
    openSlackWebsite();
  }, [model]);
  const review = useCallback(() => void model.review(), [model]);
  const beta = useMemo(() => <StatusBadge label={t("settings.integrations.beta")} />, [t]);
  const title = t(state.preview ? "chatApps.reviewSlack" : "chatApps.addToSlack");
  return (
    <SettingsSubpage id={SETUP_PAGE} title={title}>
      {state.setupStarted ? (
        <>
          <SettingsSection title={t("chatApps.slackSetup")}>
            <SettingsCard>
              <SettingsRow
                leading={slackRowMark}
                label="Amble in Slack"
                labelAccessory={beta}
                stackOnCompact
                hint={t("chatApps.slackHint")}
              >
                <Button variant="outline" size={size} onPress={startSetup}>
                  {t("chatApps.addToSlack")}
                </Button>
              </SettingsRow>
              <View style={styles.form}>
                <Field label="Setup code">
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
                {!state.preview && state.error ? (
                  <Text accessibilityRole="alert" style={settingsStyles.rowError}>
                    {state.error}
                  </Text>
                ) : null}
                {!state.preview ? (
                  <Button size={size} variant="outline" disabled={unavailable} onPress={review}>
                    {busy ? "Checking…" : "Review connection"}
                  </Button>
                ) : null}
              </View>
              {!online ? <SlackOfflineNotice /> : null}
            </SettingsCard>
          </SettingsSection>
          {state.preview ? <SlackReview model={model} disabled={unavailable} /> : null}
        </>
      ) : null}
    </SettingsSubpage>
  );
}

/** Who and what is about to be allowed, chosen before the code is used. */
function SlackReview({ model, disabled }: { model: SlackSetupForm; disabled: boolean }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const enable = useCallback(() => void model.enable(), [model]);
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
  if (!state.preview) return null;
  return (
    <SettingsSection title={t("chatApps.reviewConnection")}>
      <SettingsCard>
        <View style={styles.form}>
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
            disabled={disabled}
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
            disabled={disabled}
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
            disabled={disabled}
            searchable
          />
          {state.error ? (
            <Text accessibilityRole="alert" style={settingsStyles.rowError}>
              {state.error}
            </Text>
          ) : null}
        </View>
        <SettingsSwitch
          label="Allow general chat"
          value={state.chatEnabled}
          onValueChange={model.setChatEnabled}
          disabled={disabled}
        />
        <View style={styles.form}>
          <Button size={size} disabled={disabled} onPress={enable}>
            {state.phase === "saving" ? "Enabling…" : "Enable on this computer"}
          </Button>
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

/** One connected workspace: disconnect it, or set up its private code form. */
function SlackConnectionPage({
  connection,
  model,
  online,
  disabled,
  promptApp,
}: {
  connection: SlackAgentConnectionStatus;
  model: SlackSetupForm;
  online: boolean;
  disabled: boolean;
  promptApp?: SlackPromptAppSupport;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disconnect = useCallback(
    () => void model.remove(connection.connectionId),
    [model, connection.connectionId],
  );
  return (
    <SettingsSubpage
      id={connectionPageId(connection.connectionId)}
      title={t("chatApps.slackSettings")}
    >
      <SettingsBlock>
        <SettingsCard>
          <SettingsRow
            leading={workspaceRowMark}
            label={`${connection.teamId} · ${connection.userId}`}
            hint={slackGrant(t, connection)}
            stackOnCompact
          >
            <Button size={size} variant="outline" disabled={disabled} onPress={disconnect}>
              {t("chatApps.disconnect")}
            </Button>
          </SettingsRow>
          <SlackUnavailableRow model={model} disabled={disabled} />
          {!online ? <SlackOfflineNotice /> : null}
        </SettingsCard>
      </SettingsBlock>
      {promptApp?.supported ? (
        <SlackPromptAppRows
          connectionId={connection.connectionId}
          deps={promptApp.deps}
          size={size}
          disabled={disabled}
        />
      ) : null}
      {promptApp && !promptApp.supported ? (
        <SettingsSection title={t("chatApps.codePrompts")}>
          <SettingsCard>
            <SettingsRow
              label={t("chatApps.privateCodeForm")}
              stackOnCompact
              error="Update Amble on this computer to set up code prompts in Slack. (SLACK_HOST_UPDATE_REQUIRED)"
            />
          </SettingsCard>
        </SettingsSection>
      ) : null}
    </SettingsSubpage>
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
  const { t } = useTranslation();
  const status = promptAppStatus(t, state);
  const labelAccessory = useMemo(
    () => <StatusBadge label={status.label} variant={status.variant} />,
    [status.label, status.variant],
  );
  return (
    <SettingsSection title={t("chatApps.codePrompts")}>
      <SettingsCard>
        <SettingsRow
          label={t("chatApps.privateCodeForm")}
          labelAccessory={labelAccessory}
          hint="Optional. Use your own Slack app so one-time codes go into a private form instead of the chat. The code still passes through Slack servers. In your app, turn on Socket Mode, Interactivity and the chat:write scope, then invite it to the channel."
          stackOnCompact
        />
        <View style={styles.form}>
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
      </SettingsCard>
    </SettingsSection>
  );
}

function promptAppStatus(
  t: TFunction,
  state: { configured: boolean; connected: boolean },
): ServiceStatus {
  if (!state.configured) return { label: t("chatApps.notSetUp"), variant: "muted" };
  return state.connected
    ? { label: t("chatApps.connected"), variant: "success" }
    : { label: t("chatApps.savedNotConnected"), variant: "warning" };
}
const styles = StyleSheet.create((theme) => ({
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
