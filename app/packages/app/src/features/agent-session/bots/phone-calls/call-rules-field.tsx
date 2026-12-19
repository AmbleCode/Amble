import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session-store";
import { FormTextInput } from "@/components/ui/form-field";

const MAX_RULES = 10;
const NO_RULES: readonly string[] = [];

/**
 * "Call me when": the sentences the Bot is reminded of each turn and calls about. The person can
 * also just tell the Bot, which saves them with its `call_rules` tool.
 */
export function CallRulesField({
  serverId,
  rules = NO_RULES,
  onChange,
}: {
  serverId: string | null | undefined;
  rules?: readonly string[];
  onChange(rules: string[]): void;
}) {
  const { t } = useTranslation();
  // An older computer would neither keep the rules nor remind the Bot of them.
  const supported = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.serverInfo?.features?.botCallRules === true : false,
  );
  const [draft, setDraft] = useState("");
  const [draftKey, setDraftKey] = useState(0);
  const add = useCallback(() => {
    const rule = draft.trim();
    if (!rule || rules.includes(rule) || rules.length >= MAX_RULES) return;
    onChange([...rules, rule]);
    setDraft("");
    setDraftKey((key) => key + 1);
  }, [draft, rules, onChange]);
  if (!supported) return null;
  return (
    <View style={styles.section} testID="bot-settings-call-rules">
      <Text style={styles.title}>{t("Call me when")}</Text>
      <Text style={styles.hint}>{t("You can also just tell the Bot in chat.")}</Text>
      {rules.map((rule) => (
        <CallRuleRow key={rule} rule={rule} rules={rules} onChange={onChange} />
      ))}
      {rules.length < MAX_RULES ? (
        <View style={styles.row}>
          <View style={styles.grow}>
            <FormTextInput
              key={draftKey}
              accessibilityLabel={t("Call me when")}
              placeholder={t("the nightly build fails")}
              initialValue=""
              maxLength={200}
              onChangeText={setDraft}
              onSubmitEditing={add}
            />
          </View>
          <Button variant="secondary" onPress={add} disabled={!draft.trim()}>
            {t("Add")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function CallRuleRow({
  rule,
  rules,
  onChange,
}: {
  rule: string;
  rules: readonly string[];
  onChange(rules: string[]): void;
}) {
  const { t } = useTranslation();
  const remove = useCallback(
    () => onChange(rules.filter((saved) => saved !== rule)),
    [rule, rules, onChange],
  );
  return (
    <View style={styles.row}>
      <Text style={styles.rule}>{rule}</Text>
      <Button
        variant="ghost"
        onPress={remove}
        accessibilityLabel={t("Remove rule: {{rule}}", { rule })}
      >
        {t("Remove")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  grow: { flex: 1 },
  rule: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
