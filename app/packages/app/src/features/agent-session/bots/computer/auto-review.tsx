/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Model rows and the guidance field bind their own state. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { AgentProvider, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { SelectFieldTrigger } from "@/components/ui/select-field";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import {
  buildSelectableProviderSelectorProviders,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { PaneText } from "../settings/pane-fields";
import { settingsStyles } from "@/styles/settings";
import { styles } from "../styles";
import {
  AUTOREVIEW_ACK,
  AUTOREVIEW_GUIDANCE_MAX,
  AUTOREVIEW_REPLAY_DEFAULT,
  type AutoReviewStatus,
  type BotAutoReviewPort,
} from "./autoreview-model";

interface Props {
  serverId: string;
  /** Null when this computer has no auto-review request; the control then renders nothing. */
  port: BotAutoReviewPort | null;
  /** Retained panels pass false while hidden; nothing is loaded then. */
  active: boolean;
}

/**
 * The host decides which configured provider/model pairs may review. Keep the composer's own
 * selector, but only its rows the host accepts. A missing snapshot entry falls back to the
 * host's bounded label so the choice remains reachable before the snapshot loads.
 */
function autoReviewProviders(
  models: AutoReviewStatus["models"],
  entries: ProviderSnapshotEntry[] | undefined,
  selectedProvider: string | null,
): ProviderSelectorProvider[] {
  const allowed = new Set(models.map((row) => `${row.provider}\0${row.model}`));
  const matched = new Set<string>();
  const providers: ProviderSelectorProvider[] = [];
  for (const provider of buildSelectableProviderSelectorProviders(entries, { selectedProvider })) {
    if (provider.modelSelection.kind !== "models") continue;
    const rows = provider.modelSelection.rows.filter((row) => {
      const key = `${row.provider}\0${row.modelId}`;
      if (!allowed.has(key)) return false;
      matched.add(key);
      return true;
    });
    if (rows.length > 0) providers.push({ ...provider, modelSelection: { kind: "models", rows } });
  }
  const missing = new Map<string, ProviderSelectorProvider>();
  for (const row of models) {
    const key = `${row.provider}\0${row.model}`;
    if (matched.has(key)) continue;
    const separator = row.label.indexOf(" · ");
    const providerLabel = separator > 0 ? row.label.slice(0, separator) : row.provider;
    const modelLabel = separator > 0 ? row.label.slice(separator + 3) : row.label;
    let provider = missing.get(row.provider);
    if (!provider) {
      provider = {
        id: row.provider,
        label: providerLabel,
        modelSelection: { kind: "models", rows: [] },
      };
      missing.set(row.provider, provider);
    }
    if (provider.modelSelection.kind === "models")
      provider.modelSelection.rows.push({
        favoriteKey: `${row.provider}:${row.model}`,
        provider: row.provider,
        providerLabel,
        modelId: row.model,
        modelLabel: modelLabel || row.model,
      });
  }
  return [...providers, ...missing.values()];
}

type Notice = { kind: "info" | "error"; text: string } | null;
const code = (error: unknown) =>
  error instanceof Error && /^BOT_[A-Z_]+$/.test(error.message)
    ? error.message
    : "BOT_COMPUTER_UNAVAILABLE";
const WOULD_KEYS = {
  approve: "botsStanding.autoReview.replayWouldProceed",
  deny: "botsStanding.autoReview.replayWouldDeny",
  escalate: "botsStanding.autoReview.replayWouldAsk",
} as const;

/**
 * "Auto-review" (ADR-0160 Part B), for the Owner only. Manual until the Owner turns it on.
 * It shows exactly what the reviewer reads, the warnings for smart approvals,
 * lets the Owner choose one of their own configured models, checks the guidance before saving it,
 * replays it over recent real decisions, and lists the decisions. The host enforces everything;
 * this only asks. Hidden on an older host, for a refused caller and on any failure to ask, so
 * nothing is shown that cannot be acted on.
 */
// oxlint-disable-next-line complexity -- one Owner panel with explicit manual, smart, reading and replay states.
export function BotAutoReview({ serverId, port, active }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AutoReviewStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState("");
  const [guidance, setGuidance] = useState("");
  const [checked, setChecked] = useState<{ text: string; ok: boolean } | null>(null);
  const generation = useRef(0);
  const catalog = useProvidersSnapshot(serverId, { cwd: null, enabled: active });
  const providers = useMemo(
    () => autoReviewProviders(status?.models ?? [], catalog.entries, provider || null),
    [catalog.entries, provider, status?.models],
  );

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

  const choose = useCallback((nextProvider: AgentProvider, nextModel: string) => {
    setProvider(nextProvider);
    setModel(nextModel);
  }, []);
  const handleSelectorOpen = useCallback(() => {
    catalog.refetchIfStale(provider || null);
  }, [catalog, provider]);
  const handleRetryProvider = useCallback(
    (nextProvider: AgentProvider) => catalog.refresh([nextProvider]),
    [catalog],
  );
  const renderModelTrigger = useCallback(
    ({
      selectedModelLabel,
      disabled,
      isOpen,
      hovered,
      pressed,
    }: {
      selectedModelLabel: string;
      onPress: () => void;
      disabled: boolean;
      isOpen: boolean;
      hovered: boolean;
      pressed: boolean;
    }): ReactNode => {
      const placeholder = t("Model");
      const selected = Boolean(provider && model);
      return (
        <SelectFieldTrigger
          label={selected ? selectedModelLabel : placeholder}
          isPlaceholder={!selected}
          placeholder={placeholder}
          disabled={disabled}
          active={hovered || pressed || isOpen}
          testID="auto-review-model"
        />
      );
    },
    [model, provider, t],
  );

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

  return (
    <View
      style={styles.section}
      accessibilityLabel={t("botsStanding.autoReview.title")}
      testID="auto-review"
    >
      <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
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
          {status.models.length === 0 && (
            <Text style={styles.error} testID="auto-review-no-models">
              {t("botsStanding.autoReview.noModels")}
            </Text>
          )}
          <SettingsCard>
            <SettingsRow
              label={t("Model")}
              hint={t("botsStanding.autoReview.modelHint")}
              layout="stacked"
            >
              <CombinedModelSelector
                providers={providers}
                selectedProvider={provider}
                selectedModel={model}
                onSelect={choose}
                isLoading={catalog.isLoading || catalog.isFetching}
                onOpen={handleSelectorOpen}
                onRetryProvider={handleRetryProvider}
                isRetryingProvider={catalog.isRefreshing}
                renderTrigger={renderModelTrigger}
                triggerFill
                disabled={busy || status.models.length === 0}
                serverId={serverId}
                desktopPlacement="bottom-start"
              />
            </SettingsRow>
            <PaneText
              label={t("botsStanding.autoReview.guidanceLabel")}
              hint={t("botsStanding.autoReview.guidanceHint")}
              onChangeText={(text) => {
                setGuidance(text);
                setChecked(null);
              }}
              maxLength={AUTOREVIEW_GUIDANCE_MAX}
              multiline
              editable={!busy}
            />
          </SettingsCard>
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
      <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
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
      <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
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
