/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Model rows and the guidance field bind their own state. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { styles } from "../styles";
import {
  AUTOREVIEW_ACK,
  AUTOREVIEW_GUIDANCE_MAX,
  AUTOREVIEW_REPLAY_DEFAULT,
  type AutoReviewStatus,
  type BotAutoReviewPort,
} from "./autoreview-model";

interface Props {
  /** Null when this computer has no auto-review request; the control then renders nothing. */
  port: BotAutoReviewPort | null;
  /** Retained panels pass false while hidden; nothing is loaded then. */
  active: boolean;
}

type Notice = { kind: "info" | "error"; text: string } | null;
const code = (error: unknown) =>
  error instanceof Error && /^(SONG_|BOT_)[A-Z_]+$/.test(error.message)
    ? error.message
    : "SONG_COMPUTER_UNAVAILABLE";
const WOULD_KEYS = {
  approve: "botsStanding.autoReview.replayWouldProceed",
  deny: "botsStanding.autoReview.replayWouldDeny",
  escalate: "botsStanding.autoReview.replayWouldAsk",
} as const;
const SELECTED_STATE = { selected: true } as const;
const UNSELECTED_STATE = { selected: false } as const;

/**
 * "Auto-review" (ADR-0160 Part B), for the Owner only. Manual until the Owner turns it on.
 * It shows exactly what the reviewer reads, the warnings for smart approvals,
 * lets the Owner choose one of their own configured models, checks the guidance before saving it,
 * replays it over recent real decisions, and lists the decisions. The host enforces everything;
 * this only asks. Hidden on an older host, for a refused caller and on any failure to ask, so
 * nothing is shown that cannot be acted on.
 */
// oxlint-disable-next-line complexity -- one Owner panel with explicit manual, smart, reading and replay states.
export function BotAutoReview({ port, active }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AutoReviewStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState("");
  const [guidance, setGuidance] = useState("");
  const [checked, setChecked] = useState<{ text: string; ok: boolean } | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    if (!port || !active) return;
    const mine = ++generation.current;
    setStatus(null);
    void (async () => {
      try {
        const next = await port.load();
        if (generation.current !== mine) return;
        setStatus(next);
        setGuidance(next.guidance?.text ?? "");
        setProvider(next.setting?.provider ?? "");
        setModel(next.setting?.model ?? "");
      } catch {
        if (generation.current === mine) setStatus(null);
      }
    })();
    return () => {
      generation.current += 1;
    };
  }, [port, active]);

  const run = useCallback(
    async (work: () => Promise<AutoReviewStatus>, done: string) => {
      if (busy) return;
      setBusy(true);
      setNotice(null);
      try {
        const next = await work();
        setStatus(next);
        setProvision(next);
        setNotice({ kind: "info", text: t(done) });
      } catch (error) {
        setNotice({
          kind: "error",
          text: t("botsStanding.autoReview.failed", { code: code(error) }),
        });
      } finally {
        setBusy(false);
      }
    },
    [busy, t],
  );

  const setProvision = (next: AutoReviewStatus) => {
    setProvider(next.setting?.provider ?? "");
    setModel(next.setting?.model ?? "");
  };

  const choose = useCallback((nextProvider: string, nextModel: string) => {
    setProvider(nextProvider);
    setModel(nextModel);
  }, []);

  const turnOn = useCallback(() => {
    if (!port || !provider || !model) return;
    void run(
      () =>
        port.enable({
          provider,
          model,
          guidance: guidance.trim() ? guidance.trim() : null,
          acknowledgement: AUTOREVIEW_ACK,
        }),
      "botsStanding.autoReview.turnedOn",
    );
  }, [port, provider, model, guidance, run]);
  const turnOff = useCallback(() => {
    if (port) void run(() => port.disable(), "botsStanding.autoReview.turnedOff");
  }, [port, run]);
  const killAll = useCallback(() => {
    if (port) void run(() => port.killAll(), "botsStanding.autoReview.killed");
  }, [port, run]);
  const check = useCallback(() => {
    if (!port) return;
    setBusy(true);
    setNotice(null);
    void (async () => {
      try {
        const next = await port.checkGuidance(guidance);
        setStatus(next);
        setChecked({ text: guidance, ok: next.reading?.ok === true });
      } catch (error) {
        setNotice({
          kind: "error",
          text: t("botsStanding.autoReview.failed", { code: code(error) }),
        });
      } finally {
        setBusy(false);
      }
    })();
  }, [port, guidance, t]);
  const saveGuidance = useCallback(() => {
    if (port) void run(() => port.saveGuidance(guidance), "botsStanding.autoReview.guidanceSaved");
  }, [port, guidance, run]);
  const replayNow = useCallback(() => {
    if (port)
      void run(() => port.replay(AUTOREVIEW_REPLAY_DEFAULT), "botsStanding.autoReview.replayDone");
  }, [port, run]);

  if (!port || !status) return null;
  const time = (at: number) => new Date(at).toLocaleString();
  const checkedText = checked?.text === guidance;
  const canEnable = !!provider && !!model && (!guidance.trim() || (checkedText && checked?.ok));
  const unique = new Map<string, { provider: string; model: string; label: string }>();
  for (const row of status.models) unique.set(`${row.provider}/${row.model}`, row);

  return (
    <View
      style={styles.section}
      accessibilityLabel={t("botsStanding.autoReview.title")}
      testID="auto-review"
    >
      <Text accessibilityRole="header" style={styles.title}>
        {t("botsStanding.autoReview.title")}
      </Text>
      <Text style={styles.muted}>{t("botsStanding.autoReview.hint")}</Text>
      <Text style={styles.warning} testID="auto-review-warning">
        {t("botsStanding.autoReview.warningGeneral")}
      </Text>
      {!status.chainOk && (
        <Text accessibilityRole="alert" style={styles.error} testID="auto-review-chain">
          {t("botsStanding.autoReview.chainBad", { code: "BOT_AUTOREVIEW_UNAVAILABLE" })}
        </Text>
      )}
      {status.setting ? (
        <>
          <Text style={styles.title} testID="auto-review-mode">
            {t("botsStanding.autoReview.smart")}
          </Text>
          <Text style={styles.title} testID="auto-review-on">
            {t("botsStanding.autoReview.on", {
              provider: status.setting.provider,
              model: status.setting.model,
            })}
          </Text>
          <Text style={styles.warning} testID="auto-review-warning-smart">
            {t("botsStanding.autoReview.warningSmart")}
          </Text>
          <View style={styles.row}>
            <Button variant="outline" disabled={busy} testID="auto-review-off" onPress={turnOff}>
              {t("botsStanding.autoReview.turnOff")}
            </Button>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.title} testID="auto-review-mode">
            {t("botsStanding.autoReview.manual")}
          </Text>
          <Text style={styles.muted} testID="auto-review-manual-hint">
            {t("botsStanding.autoReview.manualHint")}
          </Text>
          <Text style={styles.warning} testID="auto-review-warning-smart">
            {t("botsStanding.autoReview.warningSmart")}
          </Text>
          <Text style={styles.muted}>{t("botsStanding.autoReview.modelHint")}</Text>
          {status.models.length === 0 && (
            <Text style={styles.error} testID="auto-review-no-models">
              {t("botsStanding.autoReview.noModels")}
            </Text>
          )}
          <View style={styles.row}>
            {[...unique.values()].slice(0, 40).map((row) => {
              const selected = row.provider === provider && row.model === model;
              return (
                <Button
                  key={`${row.provider}/${row.model}`}
                  variant={selected ? "default" : "outline"}
                  accessibilityState={selected ? SELECTED_STATE : UNSELECTED_STATE}
                  disabled={busy}
                  onPress={() => choose(row.provider, row.model)}
                >
                  {row.label}
                </Button>
              );
            })}
          </View>
          <Field label={t("botsStanding.autoReview.guidanceLabel")}>
            <FormTextInput
              accessibilityLabel={t("botsStanding.autoReview.guidanceLabel")}
              onChangeText={(text) => {
                setGuidance(text);
                setChecked(null);
              }}
              maxLength={AUTOREVIEW_GUIDANCE_MAX}
              multiline
              editable={!busy}
            />
          </Field>
          <Text style={styles.muted}>{t("botsStanding.autoReview.guidanceHint")}</Text>
          <View style={styles.row}>
            <Button variant="outline" disabled={busy || !guidance.trim()} onPress={check}>
              {t("botsStanding.autoReview.checkGuidance")}
            </Button>
            {checkedText && (
              <Button
                variant="outline"
                disabled={
                  busy || checked?.ok !== true || guidance === (status.guidance?.text ?? "")
                }
                onPress={saveGuidance}
              >
                {t("botsStanding.autoReview.saveGuidance")}
              </Button>
            )}
          </View>
          {checkedText && checked && (
            <Text
              accessibilityRole={checked.ok ? undefined : "alert"}
              style={checked.ok ? styles.muted : styles.error}
              testID="auto-review-reading"
            >
              {checked.ok
                ? t("botsStanding.autoReview.guidanceOk")
                : t("botsStanding.autoReview.guidanceRefused", {
                    reason: status.reading?.error ?? "",
                  })}
            </Text>
          )}
          <Text style={styles.muted}>{t("botsStanding.autoReview.ackHint")}</Text>
          <View style={styles.row}>
            <Button disabled={busy || !canEnable} testID="auto-review-on-button" onPress={turnOn}>
              {t("botsStanding.autoReview.turnOn")}
            </Button>
          </View>
        </>
      )}
      <View style={styles.row}>
        <Button variant="outline" disabled={busy} testID="auto-review-kill" onPress={killAll}>
          {t("botsStanding.autoReview.killAll")}
        </Button>
      </View>
      {notice && (
        <Text
          accessibilityRole={notice.kind === "error" ? "alert" : undefined}
          accessibilityLiveRegion="polite"
          style={notice.kind === "error" ? styles.error : styles.muted}
          testID="auto-review-notice"
        >
          {notice.text}
        </Text>
      )}
      <Text accessibilityRole="header" style={styles.title}>
        {t("botsStanding.autoReview.replayTitle")}
      </Text>
      <Text style={styles.muted}>{t("botsStanding.autoReview.replayHint")}</Text>
      <View style={styles.row}>
        <Button disabled={busy || !status.enabled} onPress={replayNow}>
          {t("botsStanding.autoReview.replayRun")}
        </Button>
      </View>
      {status.replay && (
        <View testID="auto-review-replay">
          <Text style={styles.muted}>
            {t("botsStanding.autoReview.replaySummary", {
              agreed: status.replay.agreed,
              reviewed: status.replay.reviewed,
              letThrough: status.replay.letThroughDenied,
              asked: status.replay.askedAllowed,
              denied: status.replay.deniedAllowed,
              unreviewed: status.replay.unreviewed,
            })}
          </Text>
          {status.replay.rows.length === 0 && (
            <Text style={styles.muted}>{t("botsStanding.autoReview.replayNone")}</Text>
          )}
          {status.replay.rows.map((row) => (
            <Text key={`${row.at}-${row.surface}-${row.summary}`} style={styles.muted}>
              {t("botsStanding.autoReview.replayRow", {
                summary: row.summary,
                owner:
                  row.ownerAnswer === "allow"
                    ? t("botsStanding.autoReview.replayOwnerAllow")
                    : t("botsStanding.autoReview.replayOwnerDeny"),
                would: t(WOULD_KEYS[row.would]),
                reason: row.reason,
              })}
            </Text>
          ))}
        </View>
      )}
      <Text accessibilityRole="header" style={styles.title}>
        {t("botsStanding.autoReview.recentTitle")}
      </Text>
      {status.recent.length === 0 ? (
        <Text style={styles.muted} testID="auto-review-recent-empty">
          {t("botsStanding.autoReview.recentNone")}
        </Text>
      ) : (
        status.recent.map((entry) => (
          <Text
            key={`${entry.at}-${entry.event}-${entry.digest ?? ""}`}
            style={styles.muted}
            testID="auto-review-recent"
          >
            {entry.event === "allow" ||
            entry.event === "deny" ||
            entry.event === "ask" ||
            entry.event === "error"
              ? t(`botsStanding.autoReview.recent.${entry.event}`, {
                  time: time(entry.at),
                  reason: entry.reason ?? "",
                })
              : t("botsStanding.autoReview.recent.control", {
                  time: time(entry.at),
                  event: t(`botsStanding.autoReview.event.${entry.event}`),
                })}
          </Text>
        ))
      )}
    </View>
  );
}
