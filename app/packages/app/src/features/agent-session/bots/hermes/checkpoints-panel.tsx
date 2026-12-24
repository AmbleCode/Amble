import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BotCheckpointChange,
  BotCheckpointSettings,
  BotCheckpointSummary,
} from "@getpaseo/protocol/bot-checkpoints";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { SettingsRow } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { formatTimeAgo } from "@/utils/time";
import { PanelNote, PanelRow } from "./panel-shell";

export interface BotsHermesClient {
  botCheckpoints: (
    request: import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsRequest,
  ) => Promise<import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsResult>;
  botCurator: (
    request: import("@getpaseo/protocol/bot-curator").BotCuratorRequest,
  ) => Promise<import("@getpaseo/protocol/bot-curator").BotCuratorResult>;
  botProactivity: (
    request: import("@getpaseo/protocol/bot-proactivity").BotProactivityRequest,
  ) => Promise<import("@getpaseo/protocol/bot-proactivity").BotProactivitySettings>;
  botImport: (
    request: import("@getpaseo/protocol/bot-import").BotImportRequest,
  ) => Promise<import("@getpaseo/protocol/bot-import").BotImportResult>;
}

export interface CheckpointBotChoice {
  agentId: string;
  name: string;
}

const TRIGGER_KEYS = {
  manual: "botCheckpoints.triggerManual",
  before_restore: "botCheckpoints.triggerBeforeRestore",
  turn_start: "botCheckpoints.triggerTurnStart",
  daily: "botCheckpoints.triggerDaily",
} as const;

/**
 * Owner-only. Checkpoints are undo convenience, not a sandbox. The host snapshots at turn start
 * because it has no before-write hook; the panel says so instead of implying a live trap.
 */
export function BotCheckpointsPanel({
  client,
  bots,
  dailyCopies = false,
}: {
  client: BotsHermesClient;
  bots: CheckpointBotChoice[];
  /** The host keeps daily copies and understands a request for them. */
  dailyCopies?: boolean;
}) {
  const { t } = useTranslation();
  const [agentId, setAgentId] = useState(bots[0]?.agentId ?? "");
  const [settings, setSettings] = useState<BotCheckpointSettings | null>(null);
  const [items, setItems] = useState<BotCheckpointSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shown, setShown] = useState<{
    checkpoint: BotCheckpointSummary;
    changes: BotCheckpointChange[];
    truncated: boolean;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const selected = useMemo(
    () => bots.find((bot) => bot.agentId === agentId) ?? null,
    [agentId, bots],
  );
  const options = useMemo(
    () => bots.map((bot) => ({ id: bot.agentId, value: bot.agentId, label: bot.name })),
    [bots],
  );

  const load = useCallback(
    async (target: string) => {
      setBusy(true);
      setError("");
      try {
        const settingsResult = await client.botCheckpoints({ action: "get_settings" });
        if (settingsResult.type === "settings") setSettings(settingsResult.settings);
        if (!target) {
          setItems([]);
          return;
        }
        const list = await client.botCheckpoints({
          action: "list",
          botId: target,
          ...(dailyCopies ? { includeDaily: true as const } : {}),
        });
        setItems(list.type === "checkpoints" ? list.checkpoints : []);
      } catch {
        setError(t("botCheckpoints.unavailable"));
      } finally {
        setBusy(false);
      }
    },
    [client, dailyCopies, t],
  );

  useEffect(() => {
    void load(agentId);
  }, [agentId, load]);

  const saveEnabled = useCallback(
    async (enabled: boolean) => {
      setBusy(true);
      setError("");
      try {
        const result = await client.botCheckpoints({ action: "save_settings", enabled });
        if (result.type === "settings") setSettings(result.settings);
      } catch {
        setError(t("botCheckpoints.unavailable"));
      } finally {
        setBusy(false);
      }
    },
    [client, t],
  );

  const snapshot = useCallback(async () => {
    if (!agentId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await client.botCheckpoints({ action: "snapshot", botId: agentId });
      setNotice(
        result.type === "snapshot" && result.created
          ? t("botCheckpoints.saved")
          : t("botCheckpoints.unchanged"),
      );
      await load(agentId);
    } catch {
      setError(t("botCheckpoints.unavailable"));
    } finally {
      setBusy(false);
    }
  }, [agentId, client, load, t]);

  const show = useCallback(
    async (checkpointId: string) => {
      if (!agentId) return;
      setBusy(true);
      setError("");
      setConfirming(false);
      try {
        const result = await client.botCheckpoints({
          action: "show",
          botId: agentId,
          checkpointId,
          ...(dailyCopies ? { includeDaily: true as const } : {}),
        });
        setShown(result.type === "checkpoint" ? result : null);
      } catch {
        setError(t("botCheckpoints.unavailable"));
      } finally {
        setBusy(false);
      }
    },
    [agentId, client, dailyCopies, t],
  );

  const restore = useCallback(async () => {
    if (!agentId || !shown) return;
    setBusy(true);
    setError("");
    setNotice(t("botCheckpoints.restoring"));
    try {
      const result = await client.botCheckpoints({
        action: "restore",
        botId: agentId,
        checkpointId: shown.checkpoint.id,
        confirm: true,
      });
      if (result.type === "restored") {
        setNotice(t("botCheckpoints.restored", { count: result.changedFiles }));
        setConfirming(false);
        setShown(null);
        await load(agentId);
      }
    } catch {
      setNotice("");
      setError(t("botCheckpoints.unavailable"));
    } finally {
      setBusy(false);
    }
  }, [agentId, client, load, shown, t]);

  if (!bots.length) return <PanelNote text={t("botCheckpoints.noBots")} />;

  return (
    <>
      <SelectField
        label={t("botCheckpoints.bot")}
        value={agentId}
        selectedDisplay={{ label: selected?.name ?? t("botCheckpoints.bot") }}
        placeholder={t("botCheckpoints.bot")}
        emptyText={t("botCheckpoints.noBots")}
        options={options}
        onChange={setAgentId}
      />
      <SettingsRow label={t("botCheckpoints.enable")} hint={t("botCheckpoints.enableHint")}>
        <Switch
          value={settings?.enabled === true}
          disabled={busy || !settings}
          onValueChange={(value) => void saveEnabled(value)}
          accessibilityLabel={t("botCheckpoints.enable")}
          testID="bot-checkpoints-enabled"
        />
      </SettingsRow>
      <PanelRow>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || settings?.enabled !== true || !agentId}
          onPress={() => void snapshot()}
          testID="bot-checkpoints-snapshot"
        >
          {t("botCheckpoints.take")}
        </Button>
      </PanelRow>
      {dailyCopies ? <PanelNote text={t("botCheckpoints.dailyHint")} /> : null}
      {error ? <PanelNote text={error} error /> : null}
      {notice ? <PanelNote text={notice} /> : null}
      {settings?.enabled !== true ? <PanelNote text={t("botCheckpoints.off")} /> : null}
      {items.length === 0 ? (
        <PanelNote text={t("botCheckpoints.empty")} />
      ) : (
        items.map((checkpoint) => (
          <PanelRow key={checkpoint.id}>
            <Text style={settingsStyles.rowTitle}>
              {new Date(checkpoint.createdAt).toLocaleString()}
            </Text>
            <Text style={settingsStyles.rowHint}>
              {t(TRIGGER_KEYS[checkpoint.trigger])} ·{" "}
              {t("botCheckpoints.files", { files: checkpoint.files })} ·{" "}
              {formatTimeAgo(new Date(checkpoint.createdAt))}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onPress={() => void show(checkpoint.id)}
                testID={`bot-checkpoint-show-${checkpoint.id}`}
              >
                {t("botCheckpoints.show")}
              </Button>
            </View>
            {shown?.checkpoint.id === checkpoint.id ? (
              <View style={{ gap: 4 }}>
                <Text style={settingsStyles.rowHint}>
                  {t("botCheckpoints.wouldChange", { count: shown.changes.length })}
                </Text>
                {shown.changes.slice(0, 20).map((change) => (
                  <Text key={`${change.status}:${change.path}`} style={settingsStyles.rowHint}>
                    {change.status} · {change.path}
                  </Text>
                ))}
                {shown.truncated ? <PanelNote text={t("botCheckpoints.truncated")} /> : null}
                {confirming ? (
                  <>
                    <Text style={settingsStyles.rowError}>
                      {t("botCheckpoints.confirmRestore")}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onPress={() => void restore()}
                        testID="bot-checkpoint-restore-confirm"
                      >
                        {t("botCheckpoints.restoreConfirm")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onPress={() => setConfirming(false)}
                      >
                        {t("botCheckpoints.cancel")}
                      </Button>
                    </View>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onPress={() => setConfirming(true)}
                    testID="bot-checkpoint-restore"
                  >
                    {t("botCheckpoints.restore")}
                  </Button>
                )}
              </View>
            ) : null}
          </PanelRow>
        ))
      )}
    </>
  );
}
