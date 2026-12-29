// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { HOSTED_CHAT_MESSAGE_LIMIT } from "@getpaseo/protocol/external-bots";
import { randomUUID } from "expo-crypto";
import { type Href, useRouter } from "expo-router";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { MenuHeader } from "@/components/headers/menu-header";
import { SettingsCard, SettingsDetailRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import {
  hostedError,
  hostedProviderHint,
  useHostedAction,
  useHostedQuery,
  vendors,
  type HostedChat,
  type HostedChatSummary,
  type HostedQuestion,
  type HostedStatus,
  type HostedTask,
} from "./state";

const REFRESH_MS = 5000;

function chatHref(serverId: string, botId: string, chatId: string | null): Href {
  return {
    pathname: "/h/[serverId]/hosted-chat",
    params: { serverId, botId, chatId: chatId ?? "earlier" },
  };
}

export function HostedChatPickerSlot({
  serverId,
  terminal,
  fullscreen,
}: {
  serverId: string;
  terminal: boolean;
  fullscreen: boolean;
}) {
  if (terminal || fullscreen) return null;
  return <HostedChatPicker serverId={serverId} />;
}

export function HostedChatPicker({ serverId }: { serverId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { data: status } = useHostedQuery<HostedStatus>(serverId, { action: "status" });
  const recent = useHostedQuery<HostedChatSummary[]>(
    serverId,
    { action: "list_hosted_chats" },
    open && Boolean(status?.hostedChats),
  );
  if (!status?.hostedChats || !status.bots.length) return null;

  const providers = status.bots.filter(
    (provider) => status.enabled && provider.enabled && !provider.paused,
  );
  const launch = (botId: string, id: string | null) => {
    setOpen(false);
    router.push(chatHref(serverId, botId, id));
  };
  return (
    <>
      <Button size="sm" variant="ghost" onPress={() => setOpen(true)} testID="hosted-chat-picker">
        Hosted agents
      </Button>
      <AdaptiveModalSheet
        visible={open}
        header={{ title: "Hosted agents" }}
        onClose={() => setOpen(false)}
        desktopMaxWidth={580}
        snapPoints={["65%", "90%"]}
      >
        <View style={styles.stack}>
          <SettingsSection title="New chat">
            {providers.length ? (
              <SettingsCard>
                {providers.map((provider) => (
                  <SettingsDetailRow
                    key={provider.id}
                    label={provider.name}
                    hint={
                      vendors[provider.vendor].label +
                      " \u00b7 " +
                      hostedProviderHint(provider, true)
                    }
                    onPress={() => launch(provider.id, randomUUID())}
                  />
                ))}
              </SettingsCard>
            ) : (
              <Text style={styles.hint}>Enable a hosted provider in Settings to start a chat.</Text>
            )}
          </SettingsSection>
          {recent.data?.length ? (
            <SettingsSection title="Recent chats">
              <SettingsCard>
                {recent.data.map((chat) => (
                  <SettingsDetailRow
                    key={chat.chatId ?? chat.botId}
                    label={chat.title}
                    hint={status.bots.find((provider) => provider.id === chat.botId)?.name}
                    onPress={() => launch(chat.botId, chat.chatId)}
                  />
                ))}
              </SettingsCard>
            </SettingsSection>
          ) : null}
          {recent.isError ? (
            <Button variant="outline" onPress={() => void recent.refetch()}>
              Retry loading chats
            </Button>
          ) : null}
        </View>
      </AdaptiveModalSheet>
    </>
  );
}

function HostedQuestionCard({
  serverId,
  question,
  showProvider = false,
}: {
  serverId: string;
  question: HostedQuestion;
  showProvider?: boolean;
}) {
  const [answer, setAnswer] = useState("");
  const response = useHostedAction(serverId);
  return (
    <View style={styles.question} testID={"hosted-question-" + question.id}>
      <Text style={styles.heading}>
        {showProvider ? question.botName + " asks" : "Question from hosted provider"}
      </Text>
      <Text selectable style={styles.text}>
        {question.question}
      </Text>
      {question.context ? (
        <Text selectable style={styles.hint}>
          {question.context}
        </Text>
      ) : null}
      {question.status === "open" ? (
        <>
          {question.choices.length ? (
            <Text selectable style={styles.hint}>
              Suggested answers: {question.choices.join(" \u00b7 ")}
            </Text>
          ) : null}
          <FormTextInput
            initialValue=""
            onChangeText={setAnswer}
            maxLength={4000}
            editable={!response.isPending}
            placeholder="Write an answer"
            accessibilityLabel="Answer hosted provider"
          />
          <View style={styles.actions}>
            <Button
              size="sm"
              disabled={!answer.trim() || response.isPending}
              onPress={() =>
                response.mutate({
                  action: "answer_question",
                  questionId: question.id,
                  answer: answer.trim(),
                })
              }
            >
              Send answer
            </Button>
          </View>
          {response.isError ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {hostedError(response.error, "Could not send this answer.")}
            </Text>
          ) : null}
        </>
      ) : null}
      {question.answer ? (
        <Text selectable style={styles.text}>
          You: {question.answer}
        </Text>
      ) : null}
      {question.status === "canceled" ? <Text style={styles.hint}>Question closed</Text> : null}
    </View>
  );
}

export function useHostedNeedsYouCount(serverId: string): number {
  const { data } = useHostedQuery<HostedQuestion[]>(
    serverId,
    { action: "needs_you" },
    true,
    REFRESH_MS,
  );
  return data?.length ?? 0;
}

export function HostedNeedsYou({ serverId }: { serverId: string }) {
  const { data, isError, available, refetch } = useHostedQuery<HostedQuestion[]>(
    serverId,
    { action: "needs_you" },
    true,
    REFRESH_MS,
  );
  if (!available || (!data?.length && !isError)) return null;
  return (
    <View style={styles.stack} testID="hosted-needs-you">
      {data?.map((question) => (
        <HostedQuestionCard
          key={question.id}
          serverId={serverId}
          question={question}
          showProvider
        />
      ))}
      {isError ? (
        <Button variant="outline" onPress={() => void refetch()}>
          Retry loading hosted questions
        </Button>
      ) : null}
    </View>
  );
}

function taskStatus(task: HostedTask, wake: string, canSend: boolean) {
  switch (task.status) {
    case "queued":
      if (!canSend) return "Queued";
      return wake === "check-in"
        ? "Waiting for next check-in"
        : "Queued \u00b7 awaiting provider claim";
    case "in_progress":
      return "In progress";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "canceled":
      return "Canceled";
  }
}

function HostedTaskCard({
  serverId,
  task,
  questions,
  canSend,
  wake,
  legacy,
}: {
  serverId: string;
  task: HostedTask;
  questions: HostedQuestion[];
  canSend: boolean;
  wake: string;
  legacy: boolean;
}) {
  const events: Array<{ at: string; key: string; body: ReactNode }> = [];
  for (const [index, progress] of task.progress.entries()) {
    events.push({
      at: progress.at,
      key: "progress-" + index,
      body: (
        <Text selectable style={styles.text}>
          {progress.text}
        </Text>
      ),
    });
  }
  for (const question of questions) {
    events.push({
      at: question.createdAt,
      key: question.id,
      body: <HostedQuestionCard serverId={serverId} question={question} />,
    });
  }
  if (task.result) {
    events.push({
      at: task.result.at,
      key: "result",
      body: (
        <Text selectable style={styles.text}>
          {task.result.text}
        </Text>
      ),
    });
  }
  events.sort((left, right) => left.at.localeCompare(right.at));
  return (
    <View style={styles.turn}>
      <View style={styles.message}>
        <Text style={styles.heading}>{legacy ? task.title : "You"}</Text>
        <Text selectable style={styles.text}>
          {task.instructions}
        </Text>
      </View>
      <View style={styles.stack}>
        <Text style={styles.hint}>{taskStatus(task, wake, canSend)}</Text>
        {events.map((event) => (
          <View key={event.key}>{event.body}</View>
        ))}
      </View>
    </View>
  );
}

export function HostedChatScreen({
  serverId,
  botId,
  chatId,
}: {
  serverId: string;
  botId: string;
  chatId: string | null;
}) {
  const router = useRouter();
  const chat = useHostedQuery<HostedChat>(
    serverId,
    { action: "read_hosted_chat", botId, chatId },
    true,
    REFRESH_MS,
  );
  const action = useHostedAction(serverId);
  const [draft, setDraft] = useState("");
  const [revision, setRevision] = useState(0);
  const attempt = useRef<{ id: string; text: string } | null>(null);

  function send() {
    const text = draft.trim();
    if (!chatId || !text || action.isPending) return;
    const messageId = attempt.current?.text === text ? attempt.current.id : randomUUID();
    attempt.current = { id: messageId, text };
    action.mutate(
      { action: "send_hosted_message", botId, chatId, messageId, text },
      {
        onSuccess: () => {
          attempt.current = null;
          setDraft("");
          setRevision((value) => value + 1);
        },
      },
    );
  }
  const backButton = useMemo(
    () => (
      <Button
        variant="ghost"
        onPress={() =>
          router.canGoBack()
            ? router.back()
            : router.replace({ pathname: "/h/[serverId]", params: { serverId } })
        }
      >
        Back
      </Button>
    ),
    [router, serverId],
  );
  const data = chat.data;
  return (
    <View style={styles.screen} testID="hosted-chat">
      <MenuHeader rightContent={backButton} />
      <View style={styles.header}>
        <Text style={styles.title}>{data?.providerName ?? "Hosted chat"}</Text>
        {data ? (
          <Text style={styles.hint}>
            {vendors[data.vendor].label} &middot; Replies and progress arrive when the provider
            checks in.
          </Text>
        ) : null}
      </View>
      <ScrollView style={styles.timeline} contentContainerStyle={styles.timelineContent}>
        {!chat.available ? (
          <Text style={styles.hint}>Connect to the owner computer to view this chat.</Text>
        ) : null}
        {chat.isError ? (
          <>
            <Text accessibilityRole="alert" style={styles.error}>
              {hostedError(chat.error, "Could not load this chat.")}
            </Text>
            <Button variant="outline" onPress={() => void chat.refetch()}>
              Retry
            </Button>
          </>
        ) : null}
        {chat.isPending && chat.available ? <Text style={styles.hint}>Loading chat...</Text> : null}
        {data?.tasks.map((task) => (
          <HostedTaskCard
            key={task.id}
            serverId={serverId}
            task={task}
            questions={data.questions.filter((question) => question.taskId === task.id)}
            canSend={data.canSend}
            wake={data.wakeMethod}
            legacy={chatId === null}
          />
        ))}
        {data && !data.tasks.length && data.canSend ? (
          <Text style={styles.hint}>
            Messages in this chat are sent to your hosted provider account.
          </Text>
        ) : null}
      </ScrollView>
      {data?.canSend ? (
        <View style={styles.composer}>
          <FormTextInput
            key={revision}
            initialValue=""
            onChangeText={setDraft}
            maxLength={HOSTED_CHAT_MESSAGE_LIMIT}
            multiline
            editable={!action.isPending}
            accessibilityLabel="Hosted chat message"
            placeholder="Message your hosted provider"
          />
          <View style={styles.actions}>
            <Button
              disabled={!draft.trim() || action.isPending}
              loading={action.isPending}
              onPress={send}
            >
              Send
            </Button>
          </View>
          {action.isError ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {hostedError(
                action.error,
                "Could not confirm this message. Retry to check the same send.",
              )}
            </Text>
          ) : null}
        </View>
      ) : data ? (
        <View style={styles.composer}>
          <Text style={styles.hint}>
            {chatId ? "Enable this provider in Settings to send messages." : "Earlier assignments"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: { flex: 1, backgroundColor: theme.colors.surface0 },
  header: {
    padding: theme.spacing[4],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: { color: theme.colors.foreground, fontSize: 20, fontWeight: "600" },
  heading: { color: theme.colors.foreground, fontWeight: "600" },
  text: { color: theme.colors.foreground, lineHeight: 22 },
  hint: { color: theme.colors.foregroundMuted, lineHeight: 20 },
  error: { color: theme.colors.statusDanger },
  timeline: { flex: 1 },
  timelineContent: {
    padding: theme.spacing[4],
    gap: theme.spacing[4],
    width: "100%",
    maxWidth: 800,
    alignSelf: "center",
  },
  turn: { gap: theme.spacing[3] },
  stack: { gap: theme.spacing[2] },
  message: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
  },
  question: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  composer: {
    gap: theme.spacing[2],
    padding: theme.spacing[4],
    width: "100%",
    maxWidth: 800,
    alignSelf: "center",
  },
  actions: { flexDirection: "row", justifyContent: "flex-end" },
}));
