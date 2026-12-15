import { useCallback, useState, type ComponentType } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { sharedPlanFeatures, UPGRADE_PLANS, type PlanFeature } from "./plans";

/**
 * Every limit of every plan and the rules behind them, closed until asked for so the plan
 * cards stay short.
 */
export function AllPlanLimits({
  Row,
  shared = false,
}: {
  /** The surface's own feature line, so the full list reads like its cards. */
  Row: ComponentType<{ feature: PlanFeature }>;
  shared?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const sharedLines = shared ? sharedPlanFeatures() : [];
  return (
    <View style={styles.all}>
      <View style={styles.toggle}>
        <Button variant="outline" size="sm" onPress={toggle} testID="plan-limits-toggle">
          {t(open ? "planCard.hideAll" : "planCard.seeAll")}
        </Button>
      </View>
      {open ? (
        <View style={styles.all} testID="plan-limits">
          {UPGRADE_PLANS.map((plan) => (
            <View key={plan.tier} style={styles.group} testID={`plan-limits-${plan.tier}`}>
              <Text style={styles.heading}>{plan.name}</Text>
              {plan.features.map((feature) => (
                <Row key={feature.key} feature={feature} />
              ))}
            </View>
          ))}
          {sharedLines.length ? (
            <View style={styles.group}>
              <Text style={styles.heading}>{t("planCard.sharedHeading")}</Text>
              {sharedLines.map((feature) => (
                <Row key={feature.key} feature={feature} />
              ))}
            </View>
          ) : null}
          <Text style={styles.finePrint}>{t("planCard.finePrint")}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  all: { gap: theme.spacing[3] },
  toggle: { alignSelf: "flex-start" },
  group: { gap: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  finePrint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
