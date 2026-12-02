import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { SongComputerWhatIf } from "@getpaseo/protocol/song-computer";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import {
  checkAddress,
  type BotComputerRulesPort,
  type RulesPolicyInput,
  type RulesWhatIfInput,
} from "./rules-model";
import { RULES_UNSUPPORTED } from "./rules-port";
import { styles } from "../styles";

type Step = RulesWhatIfInput["step"];
type State =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "failed"; code: string }
  | { phase: "done"; asked: string; answer: SongComputerWhatIf };

const STEPS: readonly Step[] = ["navigate", "click", "type"];

/**
 * "What if": one described action, answered by the host control by control. Owner only, read only:
 * nothing is opened, asked or recorded.
 */
export function ComputerWhatIf({
  port,
  draft,
  blocked,
  busy,
}: {
  port: BotComputerRulesPort;
  /** The Owner's valid unsaved rules, when there are any. */
  draft: RulesPolicyInput | undefined;
  blocked: boolean;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [address, setAddress] = useState("");
  const [label, setLabel] = useState("");
  const [step, setStep] = useState<Step>("navigate");
  const [state, setState] = useState<State>({ phase: "idle" });
  const url = checkAddress(address);
  const text = step === "navigate" ? "" : label.trim();
  const asked = JSON.stringify([step, url, text, draft ?? null]);
  const run = useCallback(async () => {
    if (!url || blocked || !port.whatIf) return;
    setState({ phase: "checking" });
    try {
      const answer = await port.whatIf({
        step,
        url,
        ...(text ? { label: text } : {}),
        ...(draft ? { policy: draft } : {}),
      });
      setState({ phase: "done", asked, answer });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setState({
        phase: "failed",
        code: /^SONG_[A-Z_]+$/.test(code) ? code : "SONG_COMPUTER_UNAVAILABLE",
      });
    }
  }, [url, blocked, port, step, text, draft, asked]);
  if (!port.whatIf) return null;
  // An answer to an earlier question is never shown beside a changed one.
  const answer = state.phase === "done" && state.asked === asked ? state.answer : null;
  return (
    <View style={styles.section} accessibilityLabel={t("botsStanding.whatIf.title")}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("botsStanding.whatIf.title")}
      </Text>
      <Text style={styles.muted}>{t("botsStanding.whatIf.hint")}</Text>
      <View style={styles.row} accessibilityLabel={t("botsStanding.whatIf.stepLabel")}>
        {STEPS.map((id) => (
          <StepButton key={id} step={id} selected={step === id} onSelect={setStep} />
        ))}
      </View>
      <Field label={t("botsStanding.whatIf.address")}>
        <FormTextInput
          accessibilityLabel={t("botsStanding.whatIf.address")}
          testID="what-if-address"
          placeholder="https://example.com/page"
          onChangeText={setAddress}
          maxLength={2048}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
        />
      </Field>
      {step !== "navigate" && (
        <Field label={t("botsStanding.whatIf.label")}>
          <FormTextInput
            accessibilityLabel={t("botsStanding.whatIf.label")}
            testID="what-if-label"
            onChangeText={setLabel}
            maxLength={200}
            editable={!busy}
          />
        </Field>
      )}
      <View style={styles.row}>
        <Button
          variant="outline"
          disabled={busy || blocked || !url || state.phase === "checking"}
          testID="what-if-run"
          onPress={run}
        >
          {state.phase === "checking"
            ? t("botsStanding.whatIf.checking")
            : t("botsStanding.whatIf.run")}
        </Button>
      </View>
      {state.phase === "failed" && (
        <Text accessibilityRole="alert" style={styles.error} testID="what-if-failed">
          {state.code === RULES_UNSUPPORTED
            ? t("botsStanding.whatIf.unsupported")
            : t("botsStanding.whatIf.failed", { code: state.code })}
        </Text>
      )}
      {answer && (
        <View accessibilityLiveRegion="polite" style={styles.section} testID="what-if-answer">
          <Text style={answer.verdict === "runs" ? styles.title : styles.error}>
            {t(`botsStanding.whatIf.verdict.${answer.verdict}`)}
          </Text>
          {answer.steps.map((entry) => (
            <Text key={entry.control} style={styles.muted} testID={`what-if-${entry.control}`}>
              {t(`botsStanding.whatIf.control.${entry.control}`)}:{" "}
              {t(`botsStanding.whatIf.result.${entry.result}`)}
              {entry.ruleIndex === undefined
                ? ""
                : ` (${t("botsStanding.whatIf.rule", { n: entry.ruleIndex + 1 })})`}
            </Text>
          ))}
          {answer.verdict === "asks" && (
            <Text style={styles.muted}>{t("botsStanding.whatIf.limit")}</Text>
          )}
        </View>
      )}
    </View>
  );
}

function StepButton({
  step,
  selected,
  onSelect,
}: {
  step: Step;
  selected: boolean;
  onSelect(step: Step): void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => onSelect(step), [onSelect, step]);
  const checked = useMemo(() => ({ checked: selected }), [selected]);
  const name = t(`botsStanding.whatIf.step.${step}`);
  return (
    <Button
      variant={selected ? "default" : "outline"}
      accessibilityRole="checkbox"
      accessibilityState={checked}
      accessibilityLabel={name}
      testID={`what-if-step-${step}`}
      onPress={press}
    >
      {name}
    </Button>
  );
}
