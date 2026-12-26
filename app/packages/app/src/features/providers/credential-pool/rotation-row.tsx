import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { CREDENTIAL_POOL_STRATEGIES } from "@getpaseo/protocol/credential-pool";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";

export type PoolStrategy = (typeof CREDENTIAL_POOL_STRATEGIES)[number];
type Strategy = PoolStrategy;

const STRATEGY_KEYS: Record<Strategy, "fillFirst" | "roundRobin" | "leastUsed" | "random"> = {
  fill_first: "fillFirst",
  round_robin: "roundRobin",
  least_used: "leastUsed",
  random: "random",
};

const ThemedChevron = withUnistyles(ChevronDown, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

function StrategyItem({
  strategy,
  selected,
  onChoose,
}: {
  strategy: Strategy;
  selected: boolean;
  onChoose: (strategy: Strategy) => void;
}) {
  const { t } = useTranslation();
  const key = STRATEGY_KEYS[strategy];
  const select = useCallback(() => onChoose(strategy), [onChoose, strategy]);
  return (
    <DropdownMenuItem
      selected={selected}
      description={t(`credentialPool.rotation.${key}Hint`)}
      labelNumberOfLines={2}
      testID={`credential-pool-strategy-${strategy}`}
      onSelect={select}
    >
      {t(`credentialPool.rotation.${key}`)}
    </DropdownMenuItem>
  );
}

export function RotationRow({
  provider,
  title,
  strategy,
  disabled,
  onChange,
}: {
  provider: string;
  title: string;
  strategy: Strategy;
  disabled: boolean;
  onChange: (provider: string, strategy: Strategy) => void;
}) {
  const { t } = useTranslation();
  const choose = useCallback(
    (next: Strategy) => {
      if (next !== strategy) onChange(provider, next);
    },
    [onChange, provider, strategy],
  );
  const key = STRATEGY_KEYS[strategy];
  return (
    <View style={styles.wrap} testID={`credential-pool-rotation-${provider}`}>
      <View style={styles.header}>
        <Text style={settingsStyles.rowTitle}>{t("credentialPool.rotation.title")}</Text>
        <DropdownMenu>
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={t("credentialPool.rotation.label", { provider: title })}
            disabled={disabled}
            style={styles.trigger}
            testID={`credential-pool-rotation-trigger-${provider}`}
          >
            <Text style={styles.triggerText}>{t(`credentialPool.rotation.${key}`)}</Text>
            <ThemedChevron size={16} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" width={280}>
            {CREDENTIAL_POOL_STRATEGIES.map((candidate) => (
              <StrategyItem
                key={candidate}
                strategy={candidate}
                selected={candidate === strategy}
                onChoose={choose}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
      <Text style={styles.muted}>{t(`credentialPool.rotation.${key}Hint`)}</Text>
      <Text style={styles.muted}>{t("credentialPool.rotation.cacheNote")}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrap: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  trigger: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  triggerText: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
