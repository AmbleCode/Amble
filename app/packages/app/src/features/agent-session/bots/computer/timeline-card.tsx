import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { SongComputerActionResultSchema } from "@getpaseo/protocol/song-computer";
import { Button } from "@/components/ui/button";
import { styles } from "../styles";
import { botsComputerActionLabel } from "./labels";
import { BotsLiveBrowserView, type LiveBrowserPorts } from "./live-browser";

export type BotsComputerCardStatus = "executing" | "running" | "completed" | "failed" | "canceled";
export type BotsCredentialHandoffAnswer = "did" | "decline";
export function isBotsComputerTool(toolName: string): boolean {
  return /(?:^|__|[.:/])(?:music_browser|computer)_(?:navigate|read|snapshot|screenshot|click|type|key|scroll)$/.test(
    toolName,
  );
}
export function isBotsBrowserHelpTool(toolName: string): boolean {
  return /(?:^|__|[.:/])request_browser_help$/.test(toolName);
}
function unwrap(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.structuredContent) return record.structuredContent;
  if (Array.isArray(record.content) && record.content.length === 1)
    return unwrap(record.content[0]?.text);
  return value;
}
export function botsComputerCardModel(
  toolName: string,
  status: BotsComputerCardStatus,
  detail?: ToolCallDetail,
) {
  if (!isBotsComputerTool(toolName)) return null;
  const output = detail?.type === "unknown" ? unwrap(detail.output) : null;
  const result = SongComputerActionResultSchema.safeParse(output);
  let state = "Completed";
  if (status === "running" || status === "executing") state = "Working";
  else if (status === "canceled") state = "Interrupted";
  else if (status === "failed") state = "Needs attention";
  if (status === "completed" && output && typeof output === "object" && "code" in output) {
    const code = String(output.code);
    if (code === "SONG_COMPUTER_PAUSED" || code === "SONG_COMPUTER_CANCELLED")
      state = "Interrupted";
    else if (/^SONG_COMPUTER_[A-Z_]+$/.test(code)) state = "Needs attention";
  }
  return {
    state,
    action: toolName
      .split(/__|[:/.]/)
      .pop()!
      .replace(/^(?:music_browser|computer)_/, ""),
    result: result.success ? result.data : null,
  };
}
/**
 * The host refused a website credential change as the Owner's to do and returned
 * BOT_ACTION_CREDENTIAL_HANDOFF. The card is a client view of that refusal; it holds no
 * authority and the Bot still never types the password.
 */
export function botsCredentialHandoff(
  toolName: string,
  status: BotsComputerCardStatus,
  detail?: ToolCallDetail,
): { host?: string } | null {
  if (!isBotsComputerTool(toolName)) return null;
  // A host-refused action arrives as an error result, which providers report as completed or
  // failed. Only an unfinished or cancelled call has no answer to show yet.
  if (status === "executing" || status === "running" || status === "canceled") return null;
  const output = detail?.type === "unknown" ? unwrap(detail.output) : null;
  if (!output || typeof output !== "object") return null;
  const record = output as Record<string, unknown>;
  if (record.code !== "BOT_ACTION_CREDENTIAL_HANDOFF") return null;
  const held = record.detail;
  if (!held || typeof held !== "object") return null;
  const entry = held as Record<string, unknown>;
  if (entry.status !== "owner_must_do") return null;
  const planned = entry.planned;
  const host =
    planned &&
    typeof planned === "object" &&
    typeof (planned as { host?: unknown }).host === "string"
      ? (planned as { host: string }).host
      : undefined;
  return { ...(host ? { host } : {}) };
}

/** Canonical timeline status and original tool details remain their existing owners. */
export function BotsComputerActionCard({
  toolName,
  status,
  detail,
  errorText,
  onOpenComputer,
  onHandoffAnswer,
  live,
}: {
  toolName: string;
  status: BotsComputerCardStatus;
  detail?: ToolCallDetail;
  errorText?: string;
  onOpenComputer?(): void;
  /** Tells the Bot the Owner's answer to a credential hand-off. */
  onHandoffAnswer?(answer: BotsCredentialHandoffAnswer): Promise<void>;
  /**
   * COMPAT(songLiveBrowser): present only when the host advertises the live view. Absent keeps
   * the static card exactly as before.
   */
  live?: LiveBrowserPorts;
}) {
  const { t } = useTranslation();
  const model = botsComputerCardModel(toolName, status, detail);
  const handoff = botsCredentialHandoff(toolName, status, detail);
  const help = isBotsBrowserHelpTool(toolName);
  // A help request opens the live view itself; other actions open it on request.
  const [watching, setWatching] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffSent, setHandoffSent] = useState<BotsCredentialHandoffAnswer | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const toggleWatching = useCallback(() => setWatching((open) => !open), []);
  const answerHandoff = useCallback(
    async (answer: BotsCredentialHandoffAnswer) => {
      if (!onHandoffAnswer || handoffBusy) return;
      setHandoffBusy(true);
      setHandoffError(null);
      try {
        await onHandoffAnswer(answer);
        setHandoffSent(answer);
      } catch (error) {
        setHandoffError(
          error instanceof Error && error.message ? error.message : "SONG_UNAVAILABLE",
        );
      } finally {
        setHandoffBusy(false);
      }
    },
    [handoffBusy, onHandoffAnswer],
  );
  if (!model && !help && !handoff) return null;
  // Only a request that is still open mounts the view; finished ones stay static, so history
  // never polls the host.
  const helpOpen = help && (status === "running" || status === "executing");
  const showLive = !!live && (helpOpen || (!help && watching));
  if (handoff)
    return (
      <View style={styles.section} testID="song-credential-handoff-card">
        <Text style={styles.text}>{t("botsHandoffCard.eyebrow")}</Text>
        <Text style={styles.text}>
          {handoff.host
            ? t("botsHandoffCard.title", { host: handoff.host })
            : t("botsHandoffCard.titleNoHost")}
        </Text>
        <Text style={styles.muted}>{t("botsHandoffCard.body")}</Text>
        {handoffSent ? (
          <Text style={styles.muted} testID="song-credential-handoff-sent">
            {t("botsHandoffCard.sent")}
          </Text>
        ) : (
          <>
            <Button
              variant="default"
              disabled={handoffBusy || !onHandoffAnswer}
              onPress={() => void answerHandoff("did")}
              testID="song-credential-handoff-did"
            >
              {t("botsHandoffCard.did")}
            </Button>
            <Button
              variant="outline"
              disabled={handoffBusy || !onHandoffAnswer}
              onPress={() => void answerHandoff("decline")}
              testID="song-credential-handoff-decline"
            >
              {t("botsHandoffCard.decline")}
            </Button>
          </>
        )}
        {!!handoffError && (
          <Text style={styles.error} accessibilityRole="alert">
            {t("botsHandoffCard.failed", { code: handoffError })}
          </Text>
        )}
      </View>
    );
  return (
    <View style={styles.section} testID="song-computer-action-card">
      <Text style={styles.text}>
        {help
          ? t(helpLabel(status))
          : `${t("Computer")} · ${t(botsComputerActionLabel(model!.action))} · ${t(model!.state)}`}
      </Text>
      <CardResult result={model?.result?.result} />
      {!!errorText && (
        <Text style={styles.error} accessibilityRole="alert">
          {errorText}
        </Text>
      )}
      {showLive && !!live && <BotsLiveBrowserView ports={live} compact />}
      {!!live && !help && (
        <Button variant="outline" onPress={toggleWatching}>
          {watching ? t("Stop watching") : t("Watch live")}
        </Button>
      )}
      {onOpenComputer && (
        <Button variant="outline" onPress={onOpenComputer}>
          {t("Open computer")}
        </Button>
      )}
    </View>
  );
}
type CardResultData = NonNullable<ReturnType<typeof botsComputerCardModel>>["result"];
function helpLabel(status: BotsComputerCardStatus): string {
  if (status === "running" || status === "executing") return "Needs you in the browser";
  if (status === "completed") return "Browser help finished";
  if (status === "canceled") return "Browser help interrupted";
  return "Browser help needs attention";
}
function CardResult({ result }: { result: NonNullable<CardResultData>["result"] | undefined }) {
  const { t } = useTranslation();
  const screenshot = result?.command === "screenshot" ? result.dataBase64 : null;
  const imageSource = useMemo(
    () => ({ uri: screenshot ? `data:image/png;base64,${screenshot}` : "" }),
    [screenshot],
  );
  if (result?.command === "snapshot")
    return (
      <Text style={styles.muted} numberOfLines={8}>
        {result.snapshot}
      </Text>
    );
  if (result?.command !== "screenshot") return null;
  return (
    <>
      <Text style={styles.muted}>
        {t("Screenshot captured")} · {result.width} × {result.height}
      </Text>
      <Image
        accessibilityLabel={t("Browser screenshot")}
        source={imageSource}
        style={cardStyles.screenshot}
        resizeMode="contain"
      />
    </>
  );
}
const cardStyles = StyleSheet.create({ screenshot: { width: "100%", height: 220 } });
