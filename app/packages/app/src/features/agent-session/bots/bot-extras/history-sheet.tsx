import { useCallback, useState, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { formatTimeAgo } from "@/utils/time";
import { dotsRepository } from "../device-store";
import { styles } from "./fields";
import { restoreVersion } from "./history";
import type { BotVersion } from "./model";
import { useBotExtras } from "./store";

const SNAP_POINTS = ["90%"];
const NONE: BotVersion[] = [];

/** Earlier wording of a Bot. Restoring writes the words back and changes nothing else. */
export function HistorySheet({ dotId, onClose }: { dotId: string; onClose(): void }) {
  const { t } = useTranslation();
  const versions = useBotExtras().history[dotId] ?? NONE;
  const [restored, setRestored] = useState(false);
  const restore = useCallback(
    (version: BotVersion) => {
      setRestored(
        dotsRepository.change((data) => ({
          ...data,
          dots: data.dots.map((dot) => (dot.id === dotId ? restoreVersion(dot, version) : dot)),
        })),
      );
    },
    [dotId],
  );
  const header = useMemo(() => ({ title: t("botExtras.history.title") }), [t]);
  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={onClose}
      snapPoints={SNAP_POINTS}
      testID="bot-history-sheet"
    >
      <View style={styles.body}>
        <Text style={styles.note}>{t("botExtras.history.info")}</Text>
        {restored && <Text style={styles.note}>{t("botExtras.history.restored")}</Text>}
        {versions.length === 0 ? (
          <Text style={styles.note}>{t("botExtras.history.empty")}</Text>
        ) : (
          <SettingsCard>
            {versions.toReversed().map((version) => (
              <VersionRow key={version.at} version={version} restore={restore} />
            ))}
          </SettingsCard>
        )}
      </View>
    </AdaptiveModalSheet>
  );
}

function VersionRow({
  version,
  restore,
}: {
  version: BotVersion;
  restore(version: BotVersion): void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => restore(version), [restore, version]);
  return (
    <SettingsRow
      label={`${version.name || t("botExtras.history.unnamed")} · ${formatTimeAgo(new Date(version.at))}`}
      hint={version.instructions.trim().slice(0, 140) || t("botExtras.history.noInstructions")}
    >
      <Button size="sm" variant="outline" onPress={press}>
        {t("botExtras.history.restore")}
      </Button>
    </SettingsRow>
  );
}
