// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";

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

const VENDORS = [
  { id: "grok", value: "grok-bot", label: "Grok Bot" },
  { id: "chatgpt", value: "chatgpt", label: "ChatGPT dots" },
  { id: "gemini", value: "gemini", label: "Gemini" },
  { id: "muse", value: "muse", label: "Meta Muse" },
  { id: "claude-duet", value: "claude-duet", label: "Claude Duet" },
  { id: "claude-routine", value: "claude-code-routine", label: "Claude Code routines" },
  { id: "other", value: "other", label: "Other" },
] as const;

export function ExternalBotsSection({ serverId }: { serverId: string | null }) {
  const supported = useHostFeature(serverId, "externalBots");
  const client = useHostRuntimeClient(serverId ?? "");
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [status, setStatus] = useState<ConnectorStatus | null>(null);
  const [questions, setQuestions] = useState<ConnectorQuestion[]>([]);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [vendor, setVendor] = useState<string>("grok-bot");
  const [instructions, setInstructions] = useState("");
  const [selectedBotId, setSelectedBotId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskInstructions, setTaskInstructions] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [formVersion, setFormVersion] = useState(0);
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
      setSelectedBotId((current) => {
        if (current && parsedStatus.bots.some((bot) => bot.id === current)) return current;
        return parsedStatus.bots[0]?.id ?? "";
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load the external Bot connector.",
      );
    } finally {
      setBusy(false);
    }
  }, [client]);

  useEffect(() => {
    if (supported && online) void refresh();
  }, [refresh, supported, online]);

  const botOptions = useMemo(
    () =>
      (status?.bots ?? []).map((bot) => ({
        id: bot.id,
        value: bot.id,
        label: `${bot.name} (${bot.vendor})`,
      })),
    [status?.bots],
  );

  if (!supported || !client) return null;

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback);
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
      setCredentials({
        botName: result.bot.name,
        token: result.token,
        consentKey: result.consentKey,
      });
      setName("");
      setInstructions("");
      setFormVersion((value) => value + 1);
    }, "Could not create this external Bot.");
  };

  const assignTask = async () => {
    await run(async () => {
      await client.requestExternalBots({
        action: "assign_task",
        botId: selectedBotId,
        title: taskTitle.trim(),
        instructions: taskInstructions.trim(),
      });
      setTaskTitle("");
      setTaskInstructions("");
      setFormVersion((value) => value + 1);
    }, "Could not assign this task.");
  };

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
          onPress={() => void save(!(status?.enabled ?? false))}
        >
          {status?.enabled ? "Turn off connector" : "Turn on connector"}
        </Button>
      </SettingsRow>
      {status ? (
        <>
          <SettingsRow
            label="Connector public address"
            stackOnCompact
            hint="Your tunnel's public HTTPS origin. Hosted agents call the connector URL below."
          >
            <Field label="Public HTTPS origin">
              <FormTextInput
                size={size}
                initialValue={url}
                resetKey={`url:${formVersion}`}
                onChangeText={setUrl}
                accessibilityLabel="Connector public HTTPS origin"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Field>
            <Button size={size} disabled={busy} onPress={() => void save(status.enabled)}>
              Save address
            </Button>
            {status.connectorUrl ? (
              <Text selectable style={settingsStyles.rowHint}>
                Connector URL: {status.connectorUrl}
              </Text>
            ) : null}
          </SettingsRow>

          {status.bots.map((bot) => (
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
                    setCredentials({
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

          <View style={styles.form}>
            <Text style={settingsStyles.rowTitle}>Add a hosted Bot</Text>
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
            <Button
              size={size}
              disabled={busy || name.trim() === ""}
              onPress={() => void createBot()}
            >
              Create Bot and show credentials once
            </Button>
          </View>

          <View style={styles.form}>
            <Text style={settingsStyles.rowTitle}>Assign a task</Text>
            <SelectField
              label="External Bot"
              size={size}
              value={selectedBotId}
              selectedDisplay={{
                label:
                  botOptions.find((option) => option.value === selectedBotId)?.label ??
                  "Create a Bot first",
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
                busy ||
                selectedBotId === "" ||
                taskTitle.trim() === "" ||
                taskInstructions.trim() === ""
              }
              onPress={() => void assignTask()}
            >
              Assign task
            </Button>
          </View>

          <View style={styles.form}>
            <Text style={settingsStyles.rowTitle}>Needs you</Text>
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
        </>
      ) : null}
      {error ? (
        <View style={styles.form}>
          <Text accessibilityRole="alert" style={settingsStyles.rowError}>
            {error}
          </Text>
          <Button size={size} variant="outline" disabled={busy} onPress={() => void refresh()}>
            Retry
          </Button>
        </View>
      ) : null}
    </SettingsCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  question: { gap: theme.spacing[2] },
}));
