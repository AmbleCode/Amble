import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotKnowledgeCleanupPreview } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import type { BotsKnowledgeModel, BotsKnowledgeTarget } from "./model";
import type { BotsKnowledgePanelPorts } from "./panel";
import { exportBotsKnowledge } from "./export";
import { styles } from "./styles";
import { useBotsKnowledgeText } from "./strings";

/** The records a cleanup would remove, as a person tells them apart. */
function cleanupRows(preview: BotKnowledgeCleanupPreview) {
  return [
    ...preview.memories.map((row) => ({
      id: row.id,
      kind: "cleanupMemory" as const,
      title: row.title,
      text: row.text,
      dotId: row.origin.dotId,
      at: row.updatedAt,
    })),
    ...preview.proposals.map((row) => ({
      id: row.id,
      kind: "cleanupProposal" as const,
      title: row.title,
      text: row.content,
      dotId: row.origin.dotId,
      at: row.decidedAt ?? row.origin.createdAt,
    })),
    ...preview.captures.map((row) => ({
      id: row.id,
      kind: "cleanupResearch" as const,
      title: row.draft.title,
      text: row.draft.brief,
      dotId: row.origin.dotId,
      at: row.origin.createdAt,
    })),
  ];
}

/** Explicit metadata retirement. Project files/skills are never a cleanup destination. */
export function BotsKnowledgeCleanup({
  target,
  model,
  ports,
  disabled,
  notify,
  botName,
}: {
  /** What the person calls the Bot a record belongs to. */
  botName?(dotId: string): string | undefined;
  target: BotsKnowledgeTarget;
  model: BotsKnowledgeModel;
  ports: BotsKnowledgePanelPorts;
  disabled: boolean;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const computer = ports.computerName?.(target.serverId) ?? k("computerSaved");
  const [preview, setPreview] = useState<BotKnowledgeCleanupPreview | null>(null);
  const [details, setDetails] = useState(false);
  const total = preview
    ? preview.memories.length + preview.proposals.length + preview.captures.length
    : 0;
  const review = useCallback(async () => {
    const result = await model.execute({ action: "preview_cleanup", agentId: target.agentId });
    if (result?.type === "cleanup-preview") setPreview(result.preview);
  }, [model, target.agentId]);
  const toggleDetails = useCallback(() => setDetails((shown) => !shown), []);
  const exportRecords = useCallback(() => {
    void exportBotsKnowledge(
      "Bots closed records before cleanup",
      JSON.stringify(preview, null, 2),
    ).catch(() => notify(t("Could not export cleanup records. (BOT_KNOWLEDGE_UNAVAILABLE)")));
  }, [preview, notify, t]);
  const remove = useCallback(async () => {
    if (
      !preview ||
      !(await ports.confirm({
        title: t("Remove reviewed closed Bots records?"),
        message: t(
          "Remove these exact metadata records across your specialists on this computer. Older research, memory-save and learning-proposal requests become retired and cannot replay automatically. Review any outstanding request outcome before explicitly creating a replacement.",
        ),
        confirmLabel: t("Remove reviewed records"),
        destructive: true,
      }))
    )
      return;
    const result = await model.execute({
      action: "cleanup_closed_records",
      agentId: target.agentId,
      expectedGeneration: preview.generation,
      expectedDigest: preview.digest,
    });
    if (result?.type === "cleanup-receipt") {
      setPreview(null);
      notify(
        t(
          "Closed records removed. Older creation requests are retired; refresh their outcomes before starting replacements.",
        ),
      );
    }
  }, [preview, ports, t, model, target.agentId, notify]);
  return (
    // Collapsed: housekeeping, not what a tab is about.
    <SettingsDisclosureRow title={t("Record storage")} testID="bot-record-storage">
      <View style={styles.accessBody}>
        <Button size="sm" variant="outline" disabled={disabled} onPress={review}>
          {t("Review closed-record cleanup")}
        </Button>
        {preview && (
          <View style={styles.section}>
            <Text style={styles.muted}>
              {t("Computer")}: {computer} · {t("All your Bots specialists on this computer")}
            </Text>
            <Text style={styles.text}>
              {t("Deleted memory records")}: {preview.memories.length} ·{" "}
              {t("Closed proposal records")}: {preview.proposals.length} ·{" "}
              {t("Older unarchived captures")}: {preview.captures.length}
            </Text>
            <Text style={styles.muted}>
              {t("Pending reviews retained")}: {preview.retainedPending} ·{" "}
              {t("Approved skills awaiting confirmed application retained")}:{" "}
              {preview.retainedUnappliedSkills}
            </Text>
            <Text style={styles.muted}>
              {t(
                "Cleanup removes the reviewed Bots metadata and retires older creation requests. Active memories, archived/latest evidence, pending reviews, and unconfirmed skill applications remain. Existing pages, project briefs and installed skill files keep their own owners.",
              )}
            </Text>
            {cleanupRows(preview).map((row) => {
              const bot = botName?.(row.dotId);
              return (
                <View key={row.id} style={styles.record} testID="cleanup-record">
                  <Text selectable style={styles.text}>
                    {k(row.kind)} · {row.title}
                  </Text>
                  <Text selectable style={styles.muted}>
                    {bot ? `${bot} · ` : ""}
                    {new Date(row.at).toLocaleString()}
                  </Text>
                  {details && (
                    <Text selectable style={styles.text}>
                      {row.text}
                    </Text>
                  )}
                </View>
              );
            })}
            <View style={styles.row}>
              <Button size="sm" variant="outline" onPress={toggleDetails}>
                {details ? t("Hide exact records") : t("Show exact records")}
              </Button>
              <Button size="sm" variant="outline" onPress={exportRecords}>
                {t("Export cleanup records")}
              </Button>
            </View>
            <Button variant="outline" disabled={disabled || total === 0} onPress={remove}>
              {t("Remove reviewed closed records")}
            </Button>
            {total === 0 && (
              <Text style={styles.muted}>
                {t(
                  "No closed records can be removed. Pending and unconfirmed work retains its identity.",
                )}
              </Text>
            )}
          </View>
        )}
      </View>
    </SettingsDisclosureRow>
  );
}
