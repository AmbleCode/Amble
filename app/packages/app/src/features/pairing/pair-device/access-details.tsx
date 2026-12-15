import { Check, Minus } from "lucide-react-native";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

/** The opened device row: what it may do, then facts about it, as one block. */
export interface AccessItem {
  label: string;
  allowed: boolean;
}

export interface DeviceFact {
  label: string;
  value: string;
}

const AllowedIcon = withUnistyles(Check, (theme: Theme) => ({ color: theme.colors.foreground }));
const DeniedIcon = withUnistyles(Minus, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

export function AccessDetails({
  access,
  facts,
}: {
  access?: readonly AccessItem[];
  facts: readonly DeviceFact[];
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      {access ? (
        <View style={styles.section}>
          <Text style={styles.heading}>{t("deviceList.access")}</Text>
          {access.map((item) => (
            <View
              key={item.label}
              style={styles.item}
              accessible
              accessibilityLabel={t(
                item.allowed ? "deviceList.allowedName" : "deviceList.notAllowedName",
                { name: item.label },
              )}
            >
              {item.allowed ? <AllowedIcon size={16} /> : <DeniedIcon size={16} />}
              <Text style={item.allowed ? styles.value : styles.label}>{item.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {facts.length ? (
        <View style={styles.section}>
          {facts.map((fact) => (
            <View key={fact.label} style={styles.fact}>
              <Text style={styles.label}>{fact.label}</Text>
              <Text style={styles.factValue}>{fact.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  section: { gap: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  item: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[4] },
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  value: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  factValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
    textAlign: "right",
  },
}));
