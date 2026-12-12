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

/** Explicit metadata retirement. Project files/skills are never a cleanup destination. */
export function BotsKnowledgeCleanup({
  target,
  model,
  ports,
  disabled,
  notify,
}: {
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
              {t("Computer")}: {computer} · {t("All your Bots specialists on this computer")} ·{" "}
              {t("Request generation")}: {preview.generation}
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
            {[...preview.memories, ...preview.proposals, ...preview.captures].map((row) => (
              <Text selectable key={row.id} style={styles.text}>
                {"draft" in row ? row.draft.title : row.title} · {row.id} · {row.origin.dotId}
              </Text>
            ))}
            <View style={styles.row}>
              <Button size="sm" variant="outline" onPress={toggleDetails}>
                {details ? t("Hide exact records") : t("Show exact records")}
              </Button>
              <Button size="sm" variant="outline" onPress={exportRecords}>
                {t("Export cleanup records")}
              </Button>
            </View>
            {details && (
              <Text selectable style={styles.text}>
                {JSON.stringify(preview, null, 2)}
              </Text>
            )}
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
