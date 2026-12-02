import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BotCuratorArchived,
  BotCuratorCandidate,
  BotCuratorSettings,
} from "@getpaseo/protocol/song-bot-curator";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SettingsRow } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { PanelNote, PanelRow } from "./panel-shell";
import type { BotsHermesClient } from "./checkpoints-panel";

/**
 * Owner-only. Shows what the curator would do and what it submitted. Archival is a reviewed
 * proposal: nothing is deleted, and an archived skill keeps its content for restore.
 */
export function BotCuratorPanel({ client }: { client: BotsHermesClient }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<BotCuratorSettings | null>(null);
  const [candidates, setCandidates] = useState<BotCuratorCandidate[]>([]);
  const [skipped, setSkipped] = useState<Array<{ skillName: string; reason: string }>>([]);
  const [archived, setArchived] = useState<BotCuratorArchived[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pinned, setPinned] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const [settingsResult, preview, archivedResult] = await Promise.all([
        client.songBotCurator({ action: "get_settings" }),
        client.songBotCurator({ action: "preview" }),
        client.songBotCurator({ action: "list_archived" }),
      ]);
      if (settingsResult.type === "settings") setSettings(settingsResult.settings);
      if (preview.type === "preview") {
        setSettings(preview.settings);
        setCandidates(preview.candidates);
        setSkipped(preview.skipped);
        setPinned(Object.fromEntries(preview.candidates.map((row) => [row.skillName, row.pinned])));
      }
      setArchived(archivedResult.type === "archived" ? archivedResult.items : []);
    } catch {
      setError(t("botCurator.unavailable"));
    } finally {
      setBusy(false);
    }
  }, [client, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveEnabled = useCallback(
    async (enabled: boolean) => {
      setBusy(true);
      setError("");
      try {
        const result = await client.songBotCurator({ action: "save_settings", enabled });
        if (result.type === "settings") setSettings(result.settings);
      } catch {
        setError(t("botCurator.unavailable"));
      } finally {
        setBusy(false);
      }
    },
    [client, t],
  );

  const run = useCallback(async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await client.songBotCurator({ action: "run" });
      if (result.type === "run")
        setNotice(t("botCurator.proposed", { count: result.proposed.length }));
      await load();
    } catch {
      setError(t("botCurator.unavailable"));
    } finally {
      setBusy(false);
    }
  }, [client, load, t]);

  const togglePin = useCallback(
    async (candidate: BotCuratorCandidate) => {
      const next = !(pinned[candidate.skillName] ?? candidate.pinned);
      setPinned((current) => ({ ...current, [candidate.skillName]: next }));
      try {
        await client.songBotCurator({
          action: next ? "pin" : "unpin",
          skillName: candidate.skillName,
          projectId: candidate.projectId,
          scope: candidate.scope,
        });
        await load();
      } catch {
        setPinned((current) => ({ ...current, [candidate.skillName]: !next }));
        setError(t("botCurator.unavailable"));
      }
    },
    [client, load, pinned, t],
  );

  const restore = useCallback(
    async (proposalId: string) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await client.songBotCurator({ action: "request_restore", proposalId });
        setNotice(t("botCurator.restoreQueued"));
        await load();
      } catch {
        setError(t("botCurator.unavailable"));
      } finally {
        setBusy(false);
      }
    },
    [client, load, t],
  );

  return (
    <>
      <SettingsRow label={t("botCurator.enable")} hint={t("botCurator.enableHint")}>
        <Switch
          value={settings?.enabled === true}
          disabled={busy || !settings}
          onValueChange={(value) => void saveEnabled(value)}
          accessibilityLabel={t("botCurator.enable")}
          testID="bot-curator-enabled"
        />
      </SettingsRow>
      <PanelRow>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onPress={() => void load()}
            testID="bot-curator-preview"
          >
            {t("botCurator.preview")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || settings?.enabled !== true}
            onPress={() => void run()}
            testID="bot-curator-run"
          >
            {t("botCurator.run")}
          </Button>
        </View>
      </PanelRow>
      {error ? <PanelNote text={error} error /> : null}
      {notice ? <PanelNote text={notice} /> : null}
      {candidates.length === 0 ? (
        <PanelNote text={t("botCurator.empty")} />
      ) : (
        candidates.map((candidate) => (
          <PanelRow key={`${candidate.projectId}:${candidate.skillName}`}>
            <Text style={settingsStyles.rowTitle}>{candidate.skillName}</Text>
            <Text style={settingsStyles.rowHint}>
              {candidate.state === "archive"
                ? t("botCurator.archiveAfter", { days: Math.floor(candidate.ageDays) })
                : t("botCurator.staleAfter", { days: Math.floor(candidate.ageDays) })}
            </Text>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onPress={() => void togglePin(candidate)}
            >
              {pinned[candidate.skillName] ? t("botCurator.unpin") : t("botCurator.pin")}
            </Button>
          </PanelRow>
        ))
      )}
      {skipped.length ? (
        <PanelNote
          text={t("botCurator.skipped", {
            count: skipped.length,
          })}
        />
      ) : null}
      {archived.length ? (
        <PanelRow>
          <Text style={settingsStyles.rowTitle}>{t("botCurator.archived")}</Text>
          {archived.map((item) => (
            <View key={item.proposalId} style={{ gap: 4 }}>
              <Text style={settingsStyles.rowHint}>{item.skillName}</Text>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onPress={() => void restore(item.proposalId)}
              >
                {t("botCurator.restore")}
              </Button>
            </View>
          ))}
        </PanelRow>
      ) : null}
    </>
  );
}
