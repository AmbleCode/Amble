import { useMemo } from "react";
import { Text, View } from "react-native";
import type { AccountUsageMeter } from "@getpaseo/protocol/account-usage";
import { settingsStyles } from "@/styles/settings";
import { UsageMeter } from "@/usage";
import {
  formatUsage,
  formatUsageInstant,
  usageAmounts,
  usageHeadline,
  usageLabels,
  usagePercent,
  usageReset,
  usageTone,
} from "./presentation";
import { styles } from "./styles";

function UsageBar({ meter }: { meter: AccountUsageMeter }) {
  const percent = usagePercent(meter);
  const value = useMemo(
    () => ({
      min: 0,
      max: 100,
      now: Math.round(percent),
      text: `${formatUsage(meter.id, meter.used!)} used, ${formatUsage(meter.id, meter.remaining!)} remaining${meter.held ? `, ${formatUsage(meter.id, meter.held)} pending` : ""}`,
    }),
    [meter, percent],
  );
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`${usageLabels[meter.id]} allowance`}
      accessibilityValue={value}
      aria-valuemin={value.min}
      aria-valuemax={value.max}
      aria-valuenow={value.now}
      aria-valuetext={value.text}
    >
      <UsageMeter percent={percent} tone={usageTone(percent)} style={styles.usageBar} />
    </View>
  );
}

export function UsageRow({
  meter,
  timeRemaining = false,
}: {
  meter: AccountUsageMeter;
  timeRemaining?: boolean;
}) {
  const amounts = usageAmounts(meter);
  const reset = usageReset(meter);
  return (
    <View style={styles.meter} testID={`account-usage-${meter.id}`}>
      <View style={styles.wrapRow}>
        <Text style={settingsStyles.rowTitle}>{usageLabels[meter.id]}</Text>
        <Text style={styles.value}>{usageHeadline(meter, timeRemaining)}</Text>
      </View>
      {meter.state === "available" ? <UsageBar meter={meter} /> : null}
      <View style={styles.wrapRow}>
        {amounts ? <Text style={styles.hint}>{amounts}</Text> : null}
        {reset ? <Text style={styles.hint}>{reset}</Text> : null}
      </View>
      {meter.lastKnownAt ? (
        <Text style={styles.hint}>Last known: {formatUsageInstant(meter.lastKnownAt)}</Text>
      ) : null}
    </View>
  );
}
