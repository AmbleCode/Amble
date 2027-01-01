import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { PressChoices } from "./choices";
import type {
  BrowserPressAllowance,
  BrowserPressGuardChange,
  BrowserPressGuardSettings,
  BrowserPressLevel,
} from "./model";

type OwnerRequest = (input?: BrowserPressGuardChange) => Promise<BrowserPressGuardSettings>;
type RenderRows = (rows: ReactNode) => ReactNode;

/**
 * How much the browser asks before an agent's press, and the sites it always allows. Only the host
 * owner, over local IPC, reads or changes it, so it renders nothing for a paired client.
 */
export function BrowserPressGuardSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  const request = isLocal ? getElectronHost()?.remoteOwner?.browserPressGuard : undefined;
  if (!request) return renderRows?.(null) ?? null;
  return <LocalSettings key={serverId} request={request} renderRows={renderRows} />;
}

function LocalSettings({
  request,
  renderRows,
}: {
  request: OwnerRequest;
  renderRows?: RenderRows;
}) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<BrowserPressGuardSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const apply = useCallback(
    async (change?: BrowserPressGuardChange) => {
      if (busy.current) return;
      busy.current = true;
      try {
        setSettings(await request(change));
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        busy.current = false;
      }
    },
    [request],
  );

  useEffect(() => {
    void apply();
  }, [apply]);

  const changeLevel = useCallback(
    (level: BrowserPressLevel) => {
      if (level !== "never") {
        void apply({ level });
        return;
      }
      void confirmDialog({
        title: t("browserPressGuard.confirmTitle"),
        message: t("browserPressGuard.confirmMessage"),
        confirmLabel: t("browserPressGuard.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
        defaultCancel: true,
      }).then((confirmed) => {
        if (confirmed) void apply({ level });
        return undefined;
      });
    },
    [apply, t],
  );

  const options = useMemo(
    () =>
      (["ask", "every", "never"] as const).map((value) => ({
        value,
        label: t(`browserPressGuard.${value}`),
        testID: `browser-press-guard-${value}`,
      })),
    [t],
  );

  const changeAskUnattended = useCallback(
    (askUnattended: boolean) => {
      void apply({ askUnattended });
    },
    [apply],
  );

  const changeParentAnswers = useCallback(
    (parentAnswers: boolean) => {
      void apply({ parentAnswers });
    },
    [apply],
  );

  const forget = useCallback(
    (entry: BrowserPressAllowance) => {
      void apply({ forget: { site: entry.site, kind: entry.kind } });
    },
    [apply],
  );

  const level = settings?.level ?? "ask";
  const hints = {
    ask: t("browserPressGuard.hintAsk"),
    every: t("browserPressGuard.hintEvery"),
    never: t("browserPressGuard.hintNever"),
  };
  const rows = (
    <View testID="browser-press-guard-settings">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("browserPressGuard.label")}</Text>
          <Text
            style={failed ? settingsStyles.rowError : settingsStyles.rowHint}
            accessibilityRole={failed ? "alert" : "text"}
          >
            {failed ? t("browserPressGuard.failed") : hints[level]}
          </Text>
          <View style={styles.levels}>
            <SegmentedControl
              options={options}
              value={level}
              onValueChange={changeLevel}
              size="sm"
            />
          </View>
        </View>
      </View>
      {level === "ask" && settings?.askUnattended !== undefined ? (
        <UnattendedRow value={settings.askUnattended} onChange={changeAskUnattended} />
      ) : null}
      {level !== "never" && settings?.parentAnswers !== undefined ? (
        <ParentAnswersRow value={settings.parentAnswers} onChange={changeParentAnswers} />
      ) : null}
      {settings?.unasked !== undefined ? (
        <PressChoices settings={settings} onChange={apply} />
      ) : null}
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("browserPressGuard.sitesTitle")}</Text>
          {settings && settings.always.length === 0 ? (
            <Text style={settingsStyles.rowHint}>{t("browserPressGuard.sitesEmpty")}</Text>
          ) : null}
        </View>
      </View>
      {settings?.always.map((entry) => (
        <AllowedSiteRow key={`${entry.site} ${entry.kind}`} entry={entry} onRemove={forget} />
      ))}
    </View>
  );
  return renderRows?.(rows) ?? rows;
}

function UnattendedRow({ value, onChange }: { value: boolean; onChange(value: boolean): void }) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("browserPressGuard.unattendedTitle")}</Text>
        <Text style={settingsStyles.rowHint}>{t("browserPressGuard.unattendedHint")}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={t("browserPressGuard.unattendedTitle")}
        testID="browser-press-guard-unattended"
      />
    </View>
  );
}

function ParentAnswersRow({ value, onChange }: { value: boolean; onChange(value: boolean): void }) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("browserPressGuard.parentTitle")}</Text>
        <Text style={settingsStyles.rowHint}>{t("browserPressGuard.parentHint")}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={t("browserPressGuard.parentTitle")}
        testID="browser-press-guard-parent-answers"
      />
    </View>
  );
}

function AllowedSiteRow({
  entry,
  onRemove,
}: {
  entry: BrowserPressAllowance;
  onRemove(entry: BrowserPressAllowance): void;
}) {
  const { t } = useTranslation();
  const remove = useCallback(() => onRemove(entry), [entry, onRemove]);
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{entry.site}</Text>
        <Text style={settingsStyles.rowHint}>{t(`browserPressGuard.kind.${entry.kind}`)}</Text>
      </View>
      <Button
        variant="outline"
        size="sm"
        onPress={remove}
        accessibilityLabel={t("browserPressGuard.removeSite", { site: entry.site })}
      >
        {t("browserPressGuard.remove")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  levels: { alignSelf: "flex-start", marginTop: theme.spacing[2] },
}));
