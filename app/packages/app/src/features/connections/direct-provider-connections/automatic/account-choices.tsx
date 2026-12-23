import { Text, View } from "react-native";
import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const ThemedChevron = withUnistyles(ChevronRight);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const navigationChevron = <ThemedChevron size={ICON_SIZE.sm} uniProps={mutedIcon} />;

export function AutomaticAccountChoices({
  available,
  atLimit,
  busy,
  onAdd,
  onCreateConnection,
}: {
  available: readonly ProviderSelectorProvider[];
  atLimit: boolean;
  busy: boolean;
  onAdd: (entry: ProviderSelectorProvider) => void;
  onCreateConnection?: () => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  let content: ReactNode;
  if (atLimit) content = <Text style={styles.hint}>{t("modelSelector.switchingLimit")}</Text>;
  else if (available.length === 0)
    content = <Text style={styles.hint}>{t("modelSelector.noMoreSwitchingConnections")}</Text>;
  else
    content = available.map((entry) => (
      <AccountChoiceRow key={entry.id} entry={entry} busy={busy} onAdd={onAdd} />
    ));
  return (
    <View style={styles.choices} testID="automatic-key-add-choices">
      <Text style={styles.heading}>{t("modelSelector.connectedSwitchingKeys")}</Text>
      {content}
      <View style={styles.newConnection}>
        {onCreateConnection ? (
          <Button
            variant="ghost"
            size={compact ? "md" : "sm"}
            style={styles.navigationRow}
            textStyle={styles.navigationLabel}
            leftIcon={Plus}
            trailing={navigationChevron}
            disabled={busy}
            onPress={onCreateConnection}
            testID="automatic-key-new-connection"
          >
            {t("modelSelector.createSwitchingConnection")}
          </Button>
        ) : (
          <Text style={styles.hint}>{t("modelSelector.switchingConnectionOwnerOnly")}</Text>
        )}
      </View>
    </View>
  );
}

function AccountChoiceRow({
  entry,
  busy,
  onAdd,
}: {
  entry: ProviderSelectorProvider;
  busy: boolean;
  onAdd: (entry: ProviderSelectorProvider) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const add = useCallback(() => onAdd(entry), [onAdd, entry]);
  return (
    <View style={styles.accountRow}>
      <Text style={styles.name} numberOfLines={2}>
        {entry.label}
      </Text>
      <Button
        variant="ghost"
        size={compact ? "md" : "sm"}
        disabled={busy}
        accessibilityLabel={t("modelSelector.addToSwitching", { key: entry.label })}
        onPress={add}
        testID={`automatic-key-add-${entry.id}`}
      >
        {t("modelSelector.addSwitchingConnection")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  choices: { gap: theme.spacing[1], marginTop: theme.spacing[2] },
  heading: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foregroundMuted,
  },
  hint: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  accountRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  name: { flex: 1, minWidth: 0, fontSize: theme.fontSize.base, color: theme.colors.foreground },
  newConnection: {
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    marginTop: theme.spacing[2],
    paddingTop: theme.spacing[2],
  },
  navigationRow: { justifyContent: "flex-start" },
  navigationLabel: { flex: 1, minWidth: 0, textAlign: "left" },
}));
