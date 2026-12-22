import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Check from "lucide-react-native/icons/check";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import type { Theme } from "@/styles/theme";
import { extraAllowedApps, filterApps, parseAllowlist } from "./allowlist";

const ThemedCheck = withUnistyles(Check);
const checkColor = (theme: Theme) => ({ color: theme.colors.foreground });

type Installed = { status: "loading" } | { status: "failed" } | { status: "ready"; apps: string[] };

export interface AppPickerProps {
  visible: boolean;
  onClose: () => void;
  /** The allowlist text being edited. The picker changes it; Save stays the only write. */
  draft: string;
  onToggle: (app: string) => void;
  loadInstalledApps: () => Promise<{ apps: string[] }>;
}

/**
 * Browse the applications installed on this computer and tick the ones agents may control.
 * Names are suggestions from launcher files; the text box stays the place to correct one.
 */
export function ComputerUseAppPicker({
  visible,
  onClose,
  draft,
  onToggle,
  loadInstalledApps,
}: AppPickerProps) {
  const { t } = useTranslation();
  const [installed, setInstalled] = useState<Installed>({ status: "loading" });
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!visible) return;
    let disposed = false;
    setInstalled({ status: "loading" });
    void loadInstalledApps()
      .then((result) => {
        if (!disposed) setInstalled({ status: "ready", apps: result.apps });
        return undefined;
      })
      .catch(() => {
        if (!disposed) setInstalled({ status: "failed" });
      });
    return () => {
      disposed = true;
    };
  }, [visible, loadInstalledApps]);

  const header = useMemo(
    () => ({
      title: t("settings.ambleTools.computerUse.browseTitle"),
      search: {
        placeholder: t("settings.ambleTools.computerUse.browseSearch"),
        onChange: setQuery,
        resetKey: visible ? "open" : "closed",
        autoFocus: true,
        testID: "computer-use-app-search",
      },
    }),
    [t, visible],
  );

  const allowed = useMemo(() => parseAllowlist(draft), [draft]);
  const allowedKeys = useMemo(() => new Set(allowed.map((app) => app.toLowerCase())), [allowed]);
  const apps = useMemo(() => (installed.status === "ready" ? installed.apps : []), [installed]);
  const matching = useMemo(() => filterApps(apps, query), [apps, query]);
  const others = useMemo(
    () => filterApps(extraAllowedApps(allowed, apps), query),
    [allowed, apps, query],
  );

  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button size="sm" onPress={onClose} testID="computer-use-app-picker-done">
          {t("settings.ambleTools.computerUse.browseDone")}
        </Button>
      </View>
    ),
    [onClose, t],
  );

  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="computer-use-app-picker"
    >
      <View style={styles.content}>
        {installed.status === "loading" ? (
          <Text style={styles.note}>{t("settings.ambleTools.computerUse.browseLoading")}</Text>
        ) : null}
        {installed.status === "failed" ? (
          <Text style={styles.note} accessibilityRole="alert">
            {t("settings.ambleTools.computerUse.browseFailed")}
          </Text>
        ) : null}
        {installed.status === "ready" && matching.length === 0 && others.length === 0 ? (
          <Text style={styles.note}>{t("settings.ambleTools.computerUse.browseEmpty")}</Text>
        ) : null}
        <ScrollView style={styles.list} nestedScrollEnabled>
          {matching.map((app) => (
            <AppRow
              key={app}
              app={app}
              checked={allowedKeys.has(app.toLowerCase())}
              onToggle={onToggle}
            />
          ))}
          {others.length > 0 ? (
            <Text style={styles.sectionLabel}>
              {t("settings.ambleTools.computerUse.browseOther")}
            </Text>
          ) : null}
          {others.map((app) => (
            <AppRow key={`other:${app}`} app={app} checked onToggle={onToggle} />
          ))}
        </ScrollView>
      </View>
    </AdaptiveModalSheet>
  );
}

function AppRow({
  app,
  checked,
  onToggle,
}: {
  app: string;
  checked: boolean;
  onToggle: (app: string) => void;
}) {
  const handlePress = useCallback(() => onToggle(app), [onToggle, app]);
  const accessibilityState = useMemo(() => ({ checked }), [checked]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={accessibilityState}
      accessibilityLabel={app}
      onPress={handlePress}
      style={styles.row}
      testID={`computer-use-app-${app}`}
    >
      <View style={[styles.box, checked ? styles.boxChecked : null]}>
        {checked ? <ThemedCheck size={14} uniProps={checkColor} /> : null}
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {app}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[3] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  list: { minHeight: 0 },
  sectionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[3],
    marginBottom: theme.spacing[1],
  },
  row: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: { backgroundColor: theme.colors.surface2, borderColor: theme.colors.foreground },
  name: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  footer: { padding: theme.spacing[3], alignItems: "flex-end" },
}));
