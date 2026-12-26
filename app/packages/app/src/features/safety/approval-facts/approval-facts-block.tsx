import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { approvalFactsOf } from "@getpaseo/protocol/approval-facts";
import { approvalFactLines } from "./lines";

/**
 * What the host says about a request: where it runs, who it sends to, who can answer in a shared
 * chat. Every line comes from the host's own report on `request.metadata`, never from the agent's
 * text. Renders nothing when the host attached no facts.
 */
export function ApprovalFactsBlock({
  metadata,
}: {
  metadata: Record<string, unknown> | undefined;
}) {
  const { t } = useTranslation();
  const lines = useMemo(() => {
    const facts = approvalFactsOf(metadata);
    return facts ? approvalFactLines(facts) : [];
  }, [metadata]);
  if (lines.length === 0) return null;
  return (
    <View testID="permission-request-facts" style={styles.block}>
      {lines.map((line) => (
        <Text key={line.id} testID={`permission-request-fact-${line.id}`} style={styles.line}>
          {t(line.key, {
            defaultValue: line.defaultValue,
            ...line.values,
            interpolation: { escapeValue: false },
          })}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[1],
  },
  line: {
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
    color: theme.colors.foregroundMuted,
  },
}));
