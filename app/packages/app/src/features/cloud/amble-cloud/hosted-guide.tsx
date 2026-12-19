import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SetupStep } from "./setup-steps";

const FACTS = ["hours", "storage", "plan"] as const;

/** What Amble Cloud is and what it includes, before there is a cloud computer to show. */
function Included() {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  return (
    <View
      style={[styles.facts, compact && styles.factsCompact]}
      testID="amble-cloud-included-facts"
    >
      {FACTS.map((fact, index) => (
        <View
          key={fact}
          style={[
            compact ? styles.factCompact : styles.fact,
            index > 0 && (compact ? styles.factBelow : styles.factBeside),
          ]}
        >
          <Text style={styles.factValue}>{t(`ambleCloud.setup.${fact}Value`)}</Text>
          <Text style={styles.factLabel}>{t(`ambleCloud.setup.${fact}Label`)}</Text>
        </View>
      ))}
    </View>
  );
}

type SetupStage = "sign-in" | "plan" | "turn-on";
const STAGES: readonly SetupStage[] = ["sign-in", "plan", "turn-on"];

/**
 * Hosted Amble Cloud until the account has a cloud computer: what it is, what is included and the
 * steps to a running computer. `action` is the control for the current step; its owner decides what
 * it does, so this never signs in, sells or creates anything itself. Without a stage the steps are
 * replaced by `action`, for a build that cannot offer them.
 */
export function HostedCloudGuide({
  stage,
  planConfirmed = true,
  action,
}: {
  stage: SetupStage | null;
  /** False while billing cannot be read: the plan step is then not marked done. */
  planConfirmed?: boolean;
  action: ReactNode;
}) {
  const { t } = useTranslation();
  const current = stage ? STAGES.indexOf(stage) : -1;
  const step = (index: number) => {
    const name = STAGES[index]!;
    const key = { "sign-in": "signIn", plan: "plan", "turn-on": "turnOn" }[name];
    let state: "todo" | "current" | "done" = "todo";
    if (index < current) state = name === "plan" && !planConfirmed ? "todo" : "done";
    else if (index === current) state = "current";
    return (
      <SetupStep
        key={name}
        number={index + 1}
        label={t(`ambleCloud.setup.${key}`)}
        hint={state === "done" ? undefined : t(`ambleCloud.setup.${key}Hint`)}
        state={state}
        testID={`amble-cloud-step-${name}`}
      >
        {state === "current" ? action : null}
      </SetupStep>
    );
  };
  return (
    <SettingsSection title={t("ambleCloud.title")} heading={false} testID="amble-cloud-guide">
      <View style={styles.guide}>
        <Text style={styles.intro}>{t("ambleCloud.setup.intro")}</Text>
        <Included />
        {stage ? (
          <View>
            {STAGES.map((_, index) => step(index))}
            <SetupStep
              number={STAGES.length + 1}
              label={t("ambleCloud.setup.phone")}
              hint={t("ambleCloud.setup.phoneHint")}
              last
              testID="amble-cloud-step-phone"
            />
          </View>
        ) : (
          action
        )}
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  guide: {
    gap: theme.spacing[6],
    marginHorizontal: theme.spacing[1],
  },
  intro: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
  },
  facts: {
    flexDirection: "row",
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  factsCompact: {
    flexDirection: "column",
  },
  fact: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
    padding: theme.spacing[4],
  },
  factCompact: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  factBeside: {
    borderLeftWidth: theme.borderWidth[1],
    borderLeftColor: theme.colors.border,
  },
  factBelow: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  factValue: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  factLabel: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
