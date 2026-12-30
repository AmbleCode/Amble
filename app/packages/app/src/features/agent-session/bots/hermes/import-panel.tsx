import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotImportDraft } from "@getpaseo/protocol/bot-import";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { settingsStyles } from "@/styles/settings";
import { PanelNote, PanelRow } from "./panel-shell";
import type { BotsHermesClient } from "./client";

/**
 * Owner-only preview. It parses bounded package text into a paused draft and creates nothing:
 * creating the Bot, enabling a schedule, installing a skill and granting a connection stay with
 * their existing owners and approvals.
 */
export function BotImportPanel({ client }: { client: BotsHermesClient }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<BotImportDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const preview = useCallback(async () => {
    if (!text.trim()) {
      setError(t("botImport.empty"));
      return;
    }
    setBusy(true);
    setError("");
    setDraft(null);
    try {
      const result = await client.botImport({ action: "preview", json: text });
      if (result.type === "draft") setDraft(result.draft);
    } catch {
      setError(t("botImport.invalid"));
    } finally {
      setBusy(false);
    }
  }, [client, t, text]);
  const runPreview = useCallback(() => {
    void preview();
  }, [preview]);

  return (
    <>
      <PanelRow>
        <FormTextInput
          multiline
          numberOfLines={6}
          monospace
          size="sm"
          initialValue=""
          onChangeText={setText}
          placeholder={t("botImport.placeholder")}
          accessibilityLabel={t("botImport.placeholder")}
          testID="bot-import-json"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onPress={runPreview}
          testID="bot-import-preview"
        >
          {t("botImport.preview")}
        </Button>
      </PanelRow>
      {error ? <PanelNote text={error} error /> : null}
      {draft ? (
        <PanelRow>
          <Text style={settingsStyles.rowTitle}>{draft.name}</Text>
          <Text style={settingsStyles.rowHint}>
            {t("botImport.paused", { count: draft.schedules.length })}
          </Text>
          {draft.look ? (
            <Text style={settingsStyles.rowHint} testID="bot-import-look">
              {t("botImport.look", {
                defaultValue: "Look: {{look}}",
                look: [draft.look.avatarEmoji, draft.look.avatarColor].filter(Boolean).join(" "),
              })}
            </Text>
          ) : null}
          {draft.schedules.map((schedule) => (
            <Text key={`schedule:${schedule.name}`} style={settingsStyles.rowHint}>
              {schedule.name} · {schedule.cron} · {t("botImport.disabled")}
            </Text>
          ))}
          {draft.skills.map((skill) => (
            <Text key={`skill:${skill.name}`} style={settingsStyles.rowHint}>
              {skill.name} · {t("botImport.pendingReview")}
            </Text>
          ))}
          {draft.connections.map((connection) => (
            <Text
              key={`connection:${connection.provider}:${connection.name ?? ""}`}
              style={settingsStyles.rowHint}
            >
              {connection.provider} · {t("botImport.connectionNeedsOwner")}
            </Text>
          ))}
          {draft.files.map((file) => (
            <Text key={`file:${file}`} style={settingsStyles.rowHint}>
              {file}
            </Text>
          ))}
          {draft.team?.map((project) => (
            <Text key={`team:${project.project}`} style={settingsStyles.rowHint}>
              {t("botImport.teamProject", {
                defaultValue: "{{project}} team: {{bots}}",
                project: project.project,
                bots:
                  project.bots.join(", ") ||
                  t("botImport.onlyThisBot", { defaultValue: "this Bot only" }),
              })}
            </Text>
          ))}
          {draft.memory?.length ? (
            <Text style={settingsStyles.rowHint}>
              {t("botImport.memoryCount", {
                defaultValue: "{{count}} memories will be reviewed separately",
                count: draft.memory.length,
              })}
            </Text>
          ) : null}
          {draft.toolSettings?.policy ? (
            <Text style={settingsStyles.rowHint}>
              {t("botImport.toolSettings", {
                defaultValue: "Tool settings are listed but grant no permissions",
              })}
            </Text>
          ) : null}
          {draft.excluded.length ? (
            <Text style={settingsStyles.rowError}>
              {t("botImport.excluded", { count: draft.excluded.length })}
            </Text>
          ) : null}
          <Text style={settingsStyles.rowHint}>{t("botImport.nothingCreated")}</Text>
        </PanelRow>
      ) : null}
    </>
  );
}
