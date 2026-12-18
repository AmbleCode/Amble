import { useCallback, useMemo, useSyncExternalStore } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import { pendingDraftHash } from "@/features/navigation/pending-input/drafts/persistence";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { dotsRepository } from "../device-store";
import {
  BarChartCard,
  ChecklistCard,
  LineChartCard,
  MetricsCard,
  NoticeCard,
  PieChartCard,
  ProgressCard,
  QuoteCard,
  RecordCard,
  TableCard,
} from "./cards";
import { createFormDraftJournal, type FormDraftRemote } from "./drafts";
import { answerAfter, repliedAfter } from "./model";
import { ImageCard } from "./image";
import { PageCard } from "./page";
import { PlacesCard } from "./places/card";
import { ChoicesCard, FormCard, type AnswerPort } from "./questions";
import { ReviewCard } from "./review-card";
import { ActivityReportCard, type ActivityReportPort } from "./report-card";
import { FloatCardButton } from "../floating-live-card/float-button";
import { isFloatEligible } from "../floating-live-card/model";

export interface GenerativeRowProps {
  result: GenerativeResult;
  serverId: string | null | undefined;
  agentId: string;
  active: boolean;
  readOnly: boolean;
  /** The call's own detail, which identifies it in the conversation. */
  detail: unknown;
}

type QuestionResult = Extract<
  GenerativeResult,
  { component: "show_choices" | "show_review" | "show_form" }
>;

const formDrafts = createFormDraftJournal(AsyncStorage);

function Question({ result, serverId, agentId, active, readOnly, detail }: GenerativeRowProps) {
  const client = useHostRuntimeClient(serverId ?? "");
  const question = result as QuestionResult;
  const answer = useSessionStore((state) => {
    const session = serverId ? state.sessions[serverId] : undefined;
    if (!session) return null;
    return answerAfter(
      [
        ...(session.agentStreamTail.get(agentId) ?? []),
        ...(session.agentStreamHead.get(agentId) ?? []),
      ],
      detail,
      question,
    );
  });
  const hosted = useSessionStore((state) =>
    Boolean(serverId && state.sessions[serverId]?.serverInfo?.features?.agentFormDrafts),
  );
  const formKey =
    question.component === "show_form" ? pendingDraftHash(JSON.stringify(question.value)) : null;
  const drafts = useMemo(() => {
    if (!formKey || !serverId || readOnly) return undefined;
    const remote: FormDraftRemote | null =
      client && hosted
        ? {
            get: async () => {
              const { values, ageMs } = await client.getAgentFormDraft(agentId, formKey);
              return values && ageMs !== null ? { values, at: Date.now() - ageMs } : null;
            },
            set: async (values) => void (await client.setAgentFormDraft(agentId, formKey, values)),
          }
        : null;
    return formDrafts(JSON.stringify([serverId, agentId, formKey]), remote);
  }, [client, hosted, serverId, agentId, formKey, readOnly]);
  const replied = useSessionStore((state) => {
    const session = serverId ? state.sessions[serverId] : undefined;
    if (!session) return false;
    return repliedAfter(
      [
        ...(session.agentStreamTail.get(agentId) ?? []),
        ...(session.agentStreamHead.get(agentId) ?? []),
      ],
      detail,
    );
  });
  const send = useCallback(
    async (message: string) => {
      if (!client) throw new Error("BOT_CAPABILITY_UNAVAILABLE");
      await client.sendAgentMessage(agentId, message, {
        messageId: crypto.randomUUID(),
        images: [],
        attachments: [],
      });
    },
    [client, agentId],
  );
  const port = useMemo<AnswerPort>(
    () => ({
      interactive: !readOnly && active && Boolean(client),
      replied,
      answer,
      drafts,
      send,
    }),
    [readOnly, active, client, replied, answer, drafts, send],
  );
  if (question.component === "show_choices")
    return <ChoicesCard value={question.value} port={port} />;
  if (question.component === "show_review")
    return <ReviewCard value={question.value} port={port} />;
  return <FormCard value={question.value} port={port} />;
}

const now = () => Date.now();

function Report({
  value,
  serverId,
  readOnly,
}: {
  value: Extract<GenerativeResult, { component: "show_activity_report" }>["value"];
  serverId: string | null | undefined;
  readOnly: boolean;
}) {
  const client = useHostRuntimeClient(serverId ?? "");
  const allowed = useSessionStore((state) => {
    const info = serverId ? state.sessions[serverId]?.serverInfo : undefined;
    return (
      info?.features?.botRunAudit === true && info.permissions?.includes("daemon.manage") === true
    );
  });
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  const read = useMemo<ActivityReportPort["read"]>(
    () => (client && allowed && !readOnly ? (request) => client.botRunAudit(request) : null),
    [client, allowed, readOnly],
  );
  const botName = useCallback(
    (botId: string) => {
      const chat = snapshot.data.chats.find(
        (entry) => entry.serverId === serverId && entry.agentId === botId,
      );
      return snapshot.data.dots.find((dot) => dot.id === chat?.dotId)?.name ?? botId;
    },
    [snapshot.data, serverId],
  );
  const port = useMemo<ActivityReportPort>(() => ({ read, botName, now }), [read, botName]);
  return <ActivityReportCard value={value} port={port} />;
}

/**
 * The card under a Bot's drawing call. Display cards need only the checked result. A question can be
 * answered only in the live conversation, and the report is read with the person's own authority.
 */
export function GenerativeResultCard(props: GenerativeRowProps) {
  const { result, serverId, agentId } = props;
  const card = renderCard(props);
  if (!isFloatEligible(result) || !serverId) return card;
  return (
    <View style={styles.floatable}>
      {card}
      <FloatCardButton result={result} source={{ serverId, agentId }} />
    </View>
  );
}

function renderCard(props: GenerativeRowProps) {
  const { result } = props;
  switch (result.component) {
    case "show_bar_chart":
      return <BarChartCard value={result.value} />;
    case "show_line_chart":
      return <LineChartCard value={result.value} />;
    case "show_pie_chart":
      return <PieChartCard value={result.value} />;
    case "show_progress":
      return <ProgressCard value={result.value} />;
    case "show_table":
      return <TableCard value={result.value} />;
    case "show_record":
      return <RecordCard value={result.value} />;
    case "show_metrics":
      return <MetricsCard value={result.value} />;
    case "show_checklist":
      return <ChecklistCard value={result.value} />;
    case "show_notice":
      return <NoticeCard value={result.value} />;
    case "show_quote":
      return <QuoteCard value={result.value} />;
    case "show_choices":
    case "show_review":
    case "show_form":
      return <Question {...props} />;
    case "show_places":
      return <PlacesCard value={result.value} />;
    case "show_page":
      return <PageCard value={result.value} serverId={props.serverId} readOnly={props.readOnly} />;
    case "show_image":
      return <ImageCard value={result.value} serverId={props.serverId} />;
    case "show_activity_report":
      return <Report value={result.value} serverId={props.serverId} readOnly={props.readOnly} />;
  }
}

const styles = StyleSheet.create(() => ({
  floatable: { position: "relative" },
}));
