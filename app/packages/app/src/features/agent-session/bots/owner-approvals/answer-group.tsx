import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export type ApprovalChoice = "once" | "conversation" | "always";
export type ApprovalAnswer = ApprovalChoice | "deny";

const VARIANT = {
  once: "default",
  conversation: "secondary",
  always: "secondary",
  deny: "ghost",
} as const;

function ChoiceButton({
  choice,
  busy,
  variant,
  testIdPrefix,
  onAnswer,
}: {
  choice: ApprovalAnswer;
  busy: boolean;
  variant: "default" | "secondary" | "ghost";
  testIdPrefix: string;
  onAnswer: (choice: ApprovalAnswer) => void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => onAnswer(choice), [onAnswer, choice]);
  return (
    <Button
      size="sm"
      variant={variant}
      disabled={busy}
      onPress={press}
      testID={`${testIdPrefix}-${choice}`}
    >
      {t(`botsApprovalCard.answer.${choice}`)}
    </Button>
  );
}

/**
 * The answers to an approval request. Allow once and Deny come first; Allow for this conversation
 * and Always allow here, which keep a standing answer, sit under More choices. All four stay one
 * press or two away and each does exactly what it did. Nothing is selected, focused or expanded to
 * begin with, and when the host offers no Allow once the other allows are shown rather than hidden.
 * The order in the document is the order of the keyboard and of a screen reader.
 */
export function ApprovalAnswerGroup({
  choices,
  busy,
  held = false,
  onAnswer,
  testIdPrefix,
  hints,
  denyVariant = VARIANT.deny,
}: {
  /** The allows the host offers, in the host's order. */
  choices: readonly ApprovalChoice[];
  busy: boolean;
  /** Holds the answers, not More choices, just after the card appears. */
  held?: boolean;
  onAnswer: (choice: ApprovalAnswer) => void;
  testIdPrefix: string;
  /** Say what each standing answer does under its button. */
  hints: boolean;
  denyVariant?: "secondary" | "ghost";
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const hasOnce = choices.includes("once");
  const visible = hasOnce ? choices.filter((choice) => choice === "once") : choices;
  const more = hasOnce ? choices.filter((choice) => choice !== "once") : [];
  const expanded = useMemo(() => ({ expanded: open }), [open]);
  if (!hasOnce) {
    // No Allow once to lead with, so the standing allows are the first level. They stack, each with
    // what it keeps, so a thumb cannot hit the wrong one and nobody agrees to something unexplained.
    return (
      <View style={styles.root} testID={`${testIdPrefix}-group`}>
        <View style={styles.more} testID={`${testIdPrefix}-first-level`}>
          {visible.map((choice) => (
            <View key={choice} style={styles.choice}>
              <ChoiceButton
                choice={choice}
                busy={busy || held}
                variant={VARIANT[choice]}
                testIdPrefix={testIdPrefix}
                onAnswer={onAnswer}
              />
              <Text style={styles.hint}>{t(`botsApprovalCard.answer.${choice}Hint`)}</Text>
            </View>
          ))}
          <View style={styles.choice}>
            <ChoiceButton
              choice="deny"
              busy={busy || held}
              variant={denyVariant}
              testIdPrefix={testIdPrefix}
              onAnswer={onAnswer}
            />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.root} testID={`${testIdPrefix}-group`}>
      <View style={styles.row}>
        {visible.map((choice) => (
          <ChoiceButton
            key={choice}
            choice={choice}
            busy={busy || held}
            variant={VARIANT[choice]}
            testIdPrefix={testIdPrefix}
            onAnswer={onAnswer}
          />
        ))}
        <ChoiceButton
          choice="deny"
          busy={busy || held}
          variant={denyVariant}
          testIdPrefix={testIdPrefix}
          onAnswer={onAnswer}
        />
        {more.length > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onPress={toggle}
            accessibilityState={expanded}
            testID={`${testIdPrefix}-more`}
          >
            {t("botsApprovalCard.answer.more")}
          </Button>
        ) : null}
      </View>
      {open && more.length > 0 ? (
        <View style={styles.more} testID={`${testIdPrefix}-more-choices`}>
          {more.map((choice) => (
            <View key={choice} style={styles.choice}>
              <ChoiceButton
                choice={choice}
                busy={busy || held}
                variant={VARIANT[choice]}
                testIdPrefix={testIdPrefix}
                onAnswer={onAnswer}
              />
              {hints ? (
                <Text style={styles.hint}>{t(`botsApprovalCard.answer.${choice}Hint`)}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "100%",
  },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  more: { gap: theme.spacing[2] },
  choice: { alignItems: "flex-start", gap: theme.spacing[1], maxWidth: "100%" },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
