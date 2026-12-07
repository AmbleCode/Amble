// The parts of Bots settings that Backups and Advanced are made of, drawn the same way wherever they
// are mounted: the current layout's settings page and the new layout's Backups and advanced place.
// They hold no state about the Bots of their own and grant nothing; each button hands its press to
// the owner the caller names (the computer's Connections page, the guarded restore, the clearing of
// saved chat links, the import of computer Spaces).
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { useChordsStyles } from "./styles";

/** Where Bots' connections are managed: on the computer a Bot runs on. */
export function BotsConnectionsBlock({
  onManage,
  onChoose,
}: {
  onManage?(): void;
  onChoose?(): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {t("Connections")}
      </Text>
      <View style={styles.section} testID="song-settings-connections">
        <Text style={styles.muted}>
          {t(
            "Bots use the connections set up on the computer they run on. Manage them there, then choose what Bots may use.",
          )}
        </Text>
        {onManage && (
          <Button variant="outline" onPress={onManage}>
            {t("Manage connections")}
          </Button>
        )}
        {onChoose && (
          <Button variant="outline" onPress={onChoose}>
            {t("Choose what Bots can use")}
          </Button>
        )}
      </View>
    </>
  );
}

export interface BotsAdvancedRowsProps {
  hosts?: readonly { serverId: string; label: string; available?: boolean }[];
  /** Backup and restore, drawn by the guarded restore panel. */
  restoreControls?: ReactNode;
  hasChats: boolean;
  onClearChatLinks?(): void;
  importHostSpaces?(serverId: string): Promise<void>;
}

/** Backup & restore, Clear chat links and the import of computer Spaces, where each has an owner. */
export function BotsAdvancedRows({
  hosts,
  restoreControls,
  hasChats,
  onClearChatLinks,
  importHostSpaces,
}: BotsAdvancedRowsProps) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const [hostId, setHostId] = useState("");
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const display = useMemo(
    () => ({
      label: hosts?.find((host) => host.serverId === hostId)?.label || t("Choose a computer"),
    }),
    [hosts, hostId, t],
  );
  const options = useMemo(
    () =>
      (hosts ?? [])
        .filter((host) => host.available)
        .map((host) => ({ id: host.serverId, value: host.serverId, label: host.label })),
    [hosts],
  );
  const importSpaces = useCallback(async () => {
    setImporting(true);
    try {
      await importHostSpaces!(hostId);
      setNotice(
        t(
          "Computer Space links imported. Open a Space and refresh its pages to copy them to this device.",
        ),
      );
    } catch {
      setNotice(
        t(
          "Could not import computer Spaces. Existing device data is unchanged. DOTS_HOST_READ_FAILED",
        ),
      );
    } finally {
      setImporting(false);
    }
  }, [hostId, importHostSpaces, t]);
  return (
    <>
      {restoreControls ? (
        <SettingsDisclosureRow title={t("Backup & restore")} testID="chords-settings-backup">
          {restoreControls}
        </SettingsDisclosureRow>
      ) : null}
      {onClearChatLinks && hasChats ? (
        <Button variant="outline" onPress={onClearChatLinks} testID="song-settings-clear-links">
          {t("Clear chat links…")}
        </Button>
      ) : null}
      {importHostSpaces ? (
        <>
          <SelectField
            label={t("Computer Spaces")}
            value={hostId}
            selectedDisplay={display}
            placeholder={t("Choose a computer")}
            emptyText={t("No computers with Bots page support")}
            options={options}
            onChange={setHostId}
          />
          <Button variant="outline" disabled={!hostId || importing} onPress={importSpaces}>
            {importing ? t("Importing…") : t("Import computer Spaces")}
          </Button>
          {!!notice && (
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {notice}
            </Text>
          )}
        </>
      ) : null}
    </>
  );
}
