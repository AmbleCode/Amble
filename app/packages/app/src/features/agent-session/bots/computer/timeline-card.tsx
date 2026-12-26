import {
  BOT_BROWSER_TOOL_NAME_PATTERN,
  botsWireNamesDeep,
} from "@getpaseo/protocol/bots-compat-aliases";
import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { BotComputerActionResultSchema } from "@getpaseo/protocol/bot-computer";
import { Button } from "@/components/ui/button";
import { styles } from "../styles";
import { botsComputerActionLabel } from "./labels";
import { BotsLiveBrowserView, type LiveBrowserPorts } from "./live-browser";

export type BotsComputerCardStatus = "executing" | "running" | "completed" | "failed" | "canceled";
export type BotsCredentialHandoffAnswer = "did" | "decline";
export function isBotsComputerTool(toolName: string): boolean {
  return new RegExp(
    `(?:^|__|[.:/])(?:${BOT_BROWSER_TOOL_NAME_PATTERN}|computer)_(?:navigate|read|snapshot|screenshot|click|type|key|scroll)$`,
  ).test(toolName);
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
  // COMPAT(botsWireNames): a saved timeline holds the result as an older host wrote it.
  const output =
    detail?.type === "unknown" ? botsWireNamesDeep(unwrap(detail.output), "current") : null;
  const result = BotComputerActionResultSchema.safeParse(output);
  let state = "Completed";
  if (status === "running" || status === "executing") state = "Working";
  else if (status === "canceled") state = "Interrupted";
  else if (status === "failed") state = "Needs attention";
  if (status === "completed" && output && typeof output === "object" && "code" in output) {
    const code = String(output.code);
    if (code === "BOT_COMPUTER_PAUSED" || code === "BOT_COMPUTER_CANCELLED") state = "Interrupted";
    else if (/^BOT_COMPUTER_[A-Z_]+$/.test(code)) state = "Needs attention";
  }
  return {
    state,
    action: toolName
      .split(/__|[:/.]/)
      .pop()!
      .replace(new RegExp(`^(?:${BOT_BROWSER_TOOL_NAME_PATTERN}|computer)_`), ""),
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
  return host ? { host } : {};
}

/** The Bot's worded reason from the tool call it made; bounded by the tool schema. */
export function botsBrowserHelpReason(toolName: string, detail?: ToolCallDetail): string | null {
  if (!isBotsBrowserHelpTool(toolName) || detail?.type !== "unknown") return null;
  const raw =
    typeof detail.input === "string"
      ? (() => {
          try {
            return JSON.parse(detail.input) as unknown;
          } catch {
            return null;
          }
        })()
      : detail.input;
  if (!raw || typeof raw !== "object") return null;
  const reason = (raw as { reason?: unknown }).reason;
  return typeof reason === "string" && reason.trim() ? reason.trim() : null;
}

export type BotsBrowserHelpOutcome =
  | "handed_back"
  | "expired"
  | "cancelled"
  | "interrupted"
  | "unavailable";

/** The host's answer to a finished help request, or null while the call is still open. */
export function botsBrowserHelpOutcome(
  toolName: string,
  status: BotsComputerCardStatus,
  detail?: ToolCallDetail,
): BotsBrowserHelpOutcome | null {
  if (!isBotsBrowserHelpTool(toolName) || status === "running" || status === "executing")
    return null;
  if (status === "canceled") return "interrupted";
  if (status === "failed") return "unavailable";
  const output = detail?.type === "unknown" ? unwrap(detail.output) : null;
  if (!output || typeof output !== "object") return null;
  const value = (output as { status?: unknown }).status;
  return value === "handed_back" ||
    value === "expired" ||
    value === "cancelled" ||
    value === "interrupted"
    ? value
    : null;
}

/** Canonical timeline status and original tool details remain their existing owners. */
// oxlint-disable-next-line complexity -- one Owner-facing card: computer actions, credential hand-off, browser help states and the live view.
export function BotsComputerActionCard({
  toolName,
  status,
  detail,
  errorText,
  onOpenComputer,
  onOpenBrowser,
  onHandoffAnswer,
  live,
}: {
  toolName: string;
  status: BotsComputerCardStatus;
  detail?: ToolCallDetail;
  errorText?: string;
  onOpenComputer?(): void;
  /** Opens the Bot's live browser beside its conversation. Absent: fall back to the computer page. */
  onOpenBrowser?(): void;
  /** Tells the Bot the Owner's answer to a credential hand-off. */
  onHandoffAnswer?(answer: BotsCredentialHandoffAnswer): Promise<void>;
  /**
   * COMPAT(botLiveBrowser): present only when the host advertises the live view. Absent keeps
   * the static card exactly as before.
   */
  live?: LiveBrowserPorts;
}) {
  const { t } = useTranslation();
  const model = botsComputerCardModel(toolName, status, detail);
  const handoff = botsCredentialHandoff(toolName, status, detail);
  const help = isBotsBrowserHelpTool(toolName);
  const reason = help ? botsBrowserHelpReason(toolName, detail) : null;
  const outcome = help ? botsBrowserHelpOutcome(toolName, status, detail) : null;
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
          error instanceof Error && error.message ? error.message : "BOT_UNAVAILABLE",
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
  // A help request opens the Bot's own browser beside the chat, not its settings page, whenever
  // the chat has that pane. The live-view flag only decides whether the view is embedded here:
  // a device browser has no live view yet still has the pane.
  // While the live view is embedded, its Take control / Cancel request replace Open browser.
  const openBrowser = help && onOpenBrowser && !showLive ? onOpenBrowser : undefined;
  const openComputer = help && showLive ? undefined : openBrowser ? undefined : onOpenComputer;
  if (handoff)
    return (
      <View style={styles.section} testID="bot-credential-handoff-card">
        <Text style={styles.text}>{t("botsHandoffCard.eyebrow")}</Text>
        <Text style={styles.text}>
          {handoff.host
            ? t("botsHandoffCard.title", { host: handoff.host })
            : t("botsHandoffCard.titleNoHost")}
        </Text>
        <Text style={styles.muted}>{t("botsHandoffCard.body")}</Text>
        {handoffSent ? (
          <Text style={styles.muted} testID="bot-credential-handoff-sent">
            {t("botsHandoffCard.sent")}
          </Text>
        ) : (
          <>
            <Button
              variant="default"
              disabled={handoffBusy || !onHandoffAnswer}
              onPress={() => void answerHandoff("did")}
              testID="bot-credential-handoff-did"
            >
              {t("botsHandoffCard.did")}
            </Button>
            <Button
              variant="outline"
              disabled={handoffBusy || !onHandoffAnswer}
              onPress={() => void answerHandoff("decline")}
              testID="bot-credential-handoff-decline"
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
    <View style={styles.section} testID="bot-computer-action-card">
      <Text style={styles.text}>
        {help
          ? t(helpLabel(status, outcome))
          : `${t("Computer")} · ${t(botsComputerActionLabel(model!.action))} · ${t(model!.state)}`}
      </Text>
      {help && !!reason && (
        <Text style={styles.muted} testID="bot-browser-help-reason">
          {reason}
        </Text>
      )}
      {help && ((helpOpen && !live) || status === "failed") && (
        <Text style={styles.muted} testID="bot-browser-help-unavailable">
          {t(
            "Live browser control is unavailable on this device. Open the Bot's computer to check it.",
          )}
        </Text>
      )}
      <CardResult result={model?.result?.result} />
      {!!errorText && (
        <Text style={styles.error} accessibilityRole="alert">
          {errorText}
        </Text>
      )}
      {showLive && !!live && <BotsLiveBrowserView ports={live} compact showReason={!reason} />}
      {!!live && !help && (
        <Button variant="outline" onPress={toggleWatching}>
          {watching ? t("Stop watching") : t("Watch live")}
        </Button>
      )}
      {(openBrowser || openComputer) && (
        <Button variant="outline" onPress={openBrowser ?? openComputer}>
          {openBrowser ? t("Open browser") : t("Open computer")}
        </Button>
      )}
    </View>
  );
}
type CardResultData = NonNullable<ReturnType<typeof botsComputerCardModel>>["result"];
function helpLabel(status: BotsComputerCardStatus, outcome: BotsBrowserHelpOutcome | null): string {
  if (status === "running" || status === "executing") return "Needs you in the browser";
  if (outcome === "handed_back") return "Browser help finished";
  if (outcome === "expired") return "Browser help expired";
  if (outcome === "cancelled") return "Browser help cancelled";
  if (outcome === "interrupted") return "Browser help interrupted";
  if (status === "canceled") return "Browser help interrupted";
  if (status === "completed") return "Browser help finished";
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
