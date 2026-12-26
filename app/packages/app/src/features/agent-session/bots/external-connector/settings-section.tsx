// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Bot from "lucide-react-native/icons/bot";
import { SettingsBlock, SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsServiceRow } from "@/components/settings/service-row";
import { SettingsSubpage, useSettingsSubpages } from "@/components/settings/subpage";
import { Button } from "@/components/ui/button";
import { BotsStyleScope } from "@/features/agent-session/bots/style-scope";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { diagnosticSummary, toggleStatus } from "@/features/chat-agents/status";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";

const PAGE = "external-bots";
const ThemedBot = withUnistyles(Bot);
const botProps = (theme: Theme) => ({ size: theme.iconSize.md, color: theme.colors.foreground });
const botMark = <ThemedBot uniProps={botProps} />;

interface ExternalBotSummary {
  id: string;
  name: string;
  vendor: string;
  paused: boolean;
  wakeMethod: string;
  lastSeenAt: string | null;
  nextCheckInAt: string | null;
}

interface ConnectorStatus {
  enabled: boolean;
  publicBaseUrl: string | null;
  connectorUrl: string | null;
  routePath: string;
  bots: ExternalBotSummary[];
  needsYou: number;
}

interface ConnectorQuestion {
  id: string;
  botName: string;
  taskTitle: string | null;
  question: string;
  context: string | null;
  choices: string[];
}

interface ShownCredentials {
  botName: string;
  token: string;
  consentKey: string;
}

type HostClient = NonNullable<ReturnType<typeof useHostRuntimeClient>>;
type RunAction = (work: () => Promise<void>, fallback: string) => Promise<void>;
type ControlSize = "sm" | "md";

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

const VENDORS = [
  { id: "grok", value: "grok-bot", label: "Grok Bot" },
  { id: "chatgpt", value: "chatgpt", label: "ChatGPT dots" },
  { id: "gemini", value: "gemini", label: "Gemini" },
  { id: "muse", value: "muse", label: "Meta Muse" },
  { id: "claude-duet", value: "claude-duet", label: "Claude Duet" },
  { id: "claude-routine", value: "claude-code-routine", label: "Claude Code routines" },
  { id: "other", value: "other", label: "Other" },
] as const;

function BotRows({
  client,
  bots,
  busy,
  run,
  onCredentials,
  size,
}: {
  client: HostClient;
  bots: ExternalBotSummary[];
  busy: boolean;
  run: RunAction;
  onCredentials: (credentials: ShownCredentials) => void;
  size: ControlSize;
}) {
  if (bots.length === 0) return null;
  return (
    <>
      {bots.map((bot) => (
        <SettingsRow
          key={bot.id}
          label={`${bot.name} (${bot.vendor})`}
          stackOnCompact
          hint={`${bot.wakeMethod} - ${bot.paused ? "paused" : "active"}${
            bot.lastSeenAt ? ` - seen ${bot.lastSeenAt}` : " - not connected yet"
          }`}
        >
          <Button
            variant="outline"
            size={size}
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await client.requestExternalBots({
                  action: "set_paused",
                  botId: bot.id,
                  paused: !bot.paused,
                });
              }, "Could not change this Bot.")
            }
          >
            {bot.paused ? "Resume" : "Pause"}
          </Button>
          <Button
            variant="outline"
            size={size}
            disabled={busy}
            onPress={() =>
              void run(async () => {
                const rotated = await client.requestExternalBots({
                  action: "rotate_tokens",
                  botId: bot.id,
                });
                const result = rotated.result as {
                  bot: ExternalBotSummary;
                  token: string;
                  consentKey: string;
                };
                onCredentials({
                  botName: result.bot.name,
                  token: result.token,
                  consentKey: result.consentKey,
                });
              }, "Could not rotate credentials.")
            }
          >
            Rotate credentials
          </Button>
          <Button
            variant="outline"
            size={size}
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await client.requestExternalBots({ action: "remove_bot", botId: bot.id });
              }, "Could not remove this Bot.")
            }
          >
            Remove
          </Button>
        </SettingsRow>
      ))}
    </>
  );
}

function CreateBotForm({
  client,
  busy,
  run,
  onCredentials,
  size,
}: {
  client: HostClient;
  busy: boolean;
  run: RunAction;
  onCredentials: (credentials: ShownCredentials) => void;
  size: ControlSize;
}) {
  const [name, setName] = useState("");
  const [vendor, setVendor] = useState<string>("grok-bot");
  const [instructions, setInstructions] = useState("");
  const [formVersion, setFormVersion] = useState(0);

  const createBot = async () => {
    await run(async () => {
      const created = await client.requestExternalBots({
        action: "create_bot",
        name: name.trim(),
        vendor: vendor as never,
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
      });
      const result = created.result as {
        bot: ExternalBotSummary;
        token: string;
        consentKey: string;
      };
      onCredentials({
        botName: result.bot.name,
        token: result.token,
        consentKey: result.consentKey,
      });
      setName("");
      setInstructions("");
      setFormVersion((value) => value + 1);
    }, "Could not create this external Bot.");
  };

  return (
    <View style={styles.form}>
      <Field label="Bot name">
        <FormTextInput
          size={size}
          initialValue={name}
          resetKey={`name:${formVersion}`}
          onChangeText={setName}
          accessibilityLabel="External Bot name"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </Field>
      <SelectField
        label="Hosted agent"
        size={size}
        value={vendor}
        selectedDisplay={{
          label: VENDORS.find((entry) => entry.value === vendor)?.label ?? "Select",
        }}
        options={VENDORS.map((entry) => ({
          id: entry.id,
          value: entry.value,
          label: entry.label,
        }))}
        onChange={setVendor}
        disabled={busy}
        placeholder="Select a hosted agent"
        emptyText="No hosted agent vendors"
      />
      <Field label="Instructions (optional)">
        <FormTextInput
          size={size}
          initialValue={instructions}
          resetKey={`instructions:${formVersion}`}
          onChangeText={setInstructions}
          accessibilityLabel="External Bot instructions"
          multiline
        />
      </Field>
      <Button size={size} disabled={busy || name.trim() === ""} onPress={() => void createBot()}>
        Create Bot and show credentials once
      </Button>
    </View>
  );
}

function AssignTaskForm({
  client,
  bots,
  busy,
  run,
  size,
}: {
  client: HostClient;
  bots: ExternalBotSummary[];
  busy: boolean;
  run: RunAction;
  size: ControlSize;
}) {
  const [selectedBotId, setSelectedBotId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskInstructions, setTaskInstructions] = useState("");
  const [formVersion, setFormVersion] = useState(0);
  const botOptions = useMemo(
    () =>
      bots.map((bot) => ({
        id: bot.id,
        value: bot.id,
        label: `${bot.name} (${bot.vendor})`,
      })),
    [bots],
  );
  const selected = botOptions.some((option) => option.value === selectedBotId)
    ? selectedBotId
    : (botOptions[0]?.value ?? "");

  const assignTask = async () => {
    await run(async () => {
      await client.requestExternalBots({
        action: "assign_task",
        botId: selected,
        title: taskTitle.trim(),
        instructions: taskInstructions.trim(),
      });
      setTaskTitle("");
      setTaskInstructions("");
      setFormVersion((value) => value + 1);
    }, "Could not assign this task.");
  };

  return (
    <View style={styles.form}>
      <SelectField
        label="External Bot"
        size={size}
        value={selected}
        selectedDisplay={{
          label:
            botOptions.find((option) => option.value === selected)?.label ?? "Create a Bot first",
        }}
        options={botOptions}
        onChange={setSelectedBotId}
        disabled={busy || botOptions.length === 0}
        placeholder="Select a Bot"
        emptyText="No external Bots yet"
      />
      <Field label="Task title">
        <FormTextInput
          size={size}
          initialValue={taskTitle}
          resetKey={`taskTitle:${formVersion}`}
          onChangeText={setTaskTitle}
          accessibilityLabel="Task title"
          autoCapitalize="none"
        />
      </Field>
      <Field label="Instructions">
        <FormTextInput
          size={size}
          initialValue={taskInstructions}
          resetKey={`taskInstructions:${formVersion}`}
          onChangeText={setTaskInstructions}
          accessibilityLabel="Task instructions"
          multiline
        />
      </Field>
      <Button
        size={size}
        disabled={
          busy || selected === "" || taskTitle.trim() === "" || taskInstructions.trim() === ""
        }
        onPress={() => void assignTask()}
      >
        Assign task
      </Button>
    </View>
  );
}

function NeedsYouSection({
  client,
  questions,
  busy,
  run,
  size,
}: {
  client: HostClient;
  questions: ConnectorQuestion[];
  busy: boolean;
  run: RunAction;
  size: ControlSize;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [formVersion, setFormVersion] = useState(0);

  const answer = async (questionId: string) => {
    const text = answers[questionId]?.trim() ?? "";
    if (!text) return;
    await run(async () => {
      await client.requestExternalBots({
        action: "answer_question",
        questionId,
        answer: text,
      });
      setAnswers((current) => ({ ...current, [questionId]: "" }));
      setFormVersion((value) => value + 1);
    }, "Could not send this answer.");
  };

  return (
    <View style={styles.form}>
      {questions.length === 0 ? (
        <Text style={settingsStyles.rowHint}>No external Bot questions are waiting.</Text>
      ) : (
        questions.map((question) => (
          <View key={question.id} style={styles.question}>
            <Text style={settingsStyles.rowTitle}>
              {question.botName}
              {question.taskTitle ? ` - ${question.taskTitle}` : ""}
            </Text>
            <Text selectable style={settingsStyles.rowHint}>
              {question.question}
            </Text>
            {question.context ? (
              <Text selectable style={settingsStyles.rowHint}>
                {question.context}
              </Text>
            ) : null}
            {question.choices.length > 0 ? (
              <Text style={settingsStyles.rowHint}>
                Suggested choices: {question.choices.join(", ")}
              </Text>
            ) : null}
            <FormTextInput
              size={size}
              initialValue={answers[question.id] ?? ""}
              resetKey={`answer:${question.id}:${formVersion}`}
              onChangeText={(text) =>
                setAnswers((current) => ({ ...current, [question.id]: text }))
              }
              accessibilityLabel={`Answer for ${question.botName}`}
              placeholder="Write an answer"
            />
            <Button
              size={size}
              disabled={busy || (answers[question.id]?.trim() ?? "") === ""}
              onPress={() => void answer(question.id)}
            >
              Send answer
            </Button>
          </View>
        ))
      )}
    </View>
  );
}

/** The external Bots overview row and its detail page, or `null` when this computer has none. */
export function useExternalBots(serverId: string | null) {
  const supported = useHostFeature(serverId, "externalBots");
  const client = useHostRuntimeClient(serverId ?? "");
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const [status, setStatus] = useState<ConnectorStatus | null>(null);
  const [questions, setQuestions] = useState<ConnectorQuestion[]>([]);
  const [url, setUrl] = useState("");
  const [credentials, setCredentials] = useState<ShownCredentials | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      const [nextStatus, needsYou] = await Promise.all([
        client.requestExternalBots({ action: "status" }),
        client.requestExternalBots({ action: "needs_you" }),
      ]);
      const parsedStatus = nextStatus.result as ConnectorStatus;
      const parsedQuestions = (needsYou.result as ConnectorQuestion[]) ?? [];
      setStatus(parsedStatus);
      setQuestions(parsedQuestions);
      setUrl(parsedStatus.publicBaseUrl ?? "");
    } catch (cause) {
      setError(errorMessage(cause, "Could not load the external Bot connector."));
    } finally {
      setBusy(false);
    }
  }, [client]);

  useEffect(() => {
    if (supported && online) void refresh();
  }, [refresh, supported, online]);

  if (!supported || !client) return null;

  const run: RunAction = async (work, fallback) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  };

  const save = async (enabled: boolean) => {
    await run(async () => {
      await client.requestExternalBots({
        action: "configure",
        enabled,
        ...(url.trim() ? { publicBaseUrl: url.trim() } : {}),
      });
    }, "Could not save the connector.");
  };

  const view: ConnectorView = {
    client,
    status,
    questions,
    online,
    busy,
    error,
    url,
    credentials,
    setUrl,
    setCredentials,
    run,
    save: (enabled) => void save(enabled),
    retry: () => void refresh(),
  };
  return {
    row: (
      <BotsStyleScope serverId={serverId}>
        <ConnectorRow view={view} />
      </BotsStyleScope>
    ),
    page: (
      <BotsStyleScope serverId={serverId}>
        <ConnectorPage view={view} />
      </BotsStyleScope>
    ),
  };
}

interface ConnectorView {
  client: HostClient;
  status: ConnectorStatus | null;
  questions: ConnectorQuestion[];
  online: boolean;
  busy: boolean;
  error: string;
  url: string;
  credentials: ShownCredentials | null;
  setUrl: (value: string) => void;
  setCredentials: (credentials: ShownCredentials) => void;
  run: RunAction;
  save: (enabled: boolean) => void;
  retry: () => void;
}

function ConnectorRow({ view }: { view: ConnectorView }) {
  const { t } = useTranslation();
  const { open } = useSettingsSubpages();
  const openPage = useCallback((row: View | null) => open(PAGE, { current: row }), [open]);
  const { status, questions, online, error } = view;
  const hint = status
    ? [
        t("chatApps.connectorName"),
        t("chatApps.botCount", { count: status.bots.length }),
        t("chatApps.questionCount", { count: questions.length }),
      ].join(" · ")
    : t("chatApps.botsHint");
  return (
    <>
      <SettingsServiceRow
        title={t("chatApps.botsTitle")}
        mark={botMark}
        hint={hint}
        status={toggleStatus(t, {
          enabled: status?.enabled,
          failed: Boolean(error),
          connected: online,
        })}
        onOpen={openPage}
        testID="chat-apps-external-bots"
      />
      {error ? <ConnectorError view={view} summary /> : null}
    </>
  );
}

function ConnectorError({ view, summary }: { view: ConnectorView; summary?: boolean }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <SettingsRow
      error={summary ? diagnosticSummary(view.error, t("chatApps.couldNotLoad")) : view.error}
    >
      <Button size={size} variant="outline" disabled={view.busy} onPress={view.retry}>
        {t("common.actions.retry")}
      </Button>
    </SettingsRow>
  );
}

function ConnectorPage({ view }: { view: ConnectorView }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { status, online, busy, error } = view;
  return (
    <SettingsSubpage id={PAGE} title={t("chatApps.botsTitle")}>
      <SettingsBlock>
        <SettingsCard>
          <SettingsRow
            label="External hosted Bots (Amble Connector)"
            stackOnCompact
            hint="Hosted agents on your own vendor accounts join as external Bots. Off by default. They see only tasks assigned to them, ask questions through Needs you, and can never approve actions or read chats, files or connected accounts. Point your own HTTPS tunnel at this computer's connector route; the daemon does not open itself to the internet."
          >
            <Button
              variant="outline"
              size={size}
              disabled={!online || busy}
              onPress={() => view.save(!(status?.enabled ?? false))}
            >
              {status?.enabled ? "Turn off connector" : "Turn on connector"}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsBlock>
      {status ? <ConnectorSetup view={view} status={status} /> : null}
      {error ? (
        <SettingsBlock>
          <SettingsCard>
            <ConnectorError view={view} />
          </SettingsCard>
        </SettingsBlock>
      ) : null}
    </SettingsSubpage>
  );
}

function ConnectorSetup({ view, status }: { view: ConnectorView; status: ConnectorStatus }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { client, busy, run, credentials } = view;
  return (
    <>
      <SettingsSection title={t("chatApps.needsYou")}>
        <SettingsCard>
          <NeedsYouSection
            client={client}
            questions={view.questions}
            busy={busy}
            run={run}
            size={size}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.connectorAddress")}>
        <SettingsCard>
          <SettingsRow
            layout="stacked"
            hint="Your tunnel's public HTTPS origin. Hosted agents call the connector URL below."
          >
            <View style={styles.fields}>
              <Field label="Public HTTPS origin">
                <FormTextInput
                  size={size}
                  initialValue={view.url}
                  onChangeText={view.setUrl}
                  accessibilityLabel="Connector public HTTPS origin"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Field>
              <Button size={size} disabled={busy} onPress={() => view.save(status.enabled)}>
                Save address
              </Button>
              {status.connectorUrl ? (
                <Text selectable style={settingsStyles.rowHint}>
                  Connector URL: {status.connectorUrl}
                </Text>
              ) : null}
            </View>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.hostedBots")}>
        <SettingsCard>
          {status.bots.length === 0 ? <SettingsRow label={t("chatApps.noBots")} /> : null}
          <BotRows
            client={client}
            bots={status.bots}
            busy={busy}
            run={run}
            onCredentials={view.setCredentials}
            size={size}
          />
          {credentials ? (
            <SettingsRow
              label={`Credentials for ${credentials.botName}`}
              stackOnCompact
              hint="Shown once. Store them in the hosted agent's connector settings; they cannot be read again."
            >
              <Text selectable style={settingsStyles.rowHint}>
                Connector token: {credentials.token}
              </Text>
              <Text selectable style={settingsStyles.rowHint}>
                Consent key (OAuth approval): {credentials.consentKey}
              </Text>
            </SettingsRow>
          ) : null}
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.addBot")}>
        <SettingsCard>
          <CreateBotForm
            client={client}
            busy={busy}
            run={run}
            onCredentials={view.setCredentials}
            size={size}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.assignTask")}>
        <SettingsCard>
          <AssignTaskForm client={client} bots={status.bots} busy={busy} run={run} size={size} />
        </SettingsCard>
      </SettingsSection>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  question: { gap: theme.spacing[2] },
  fields: { gap: theme.spacing[3] },
}));
