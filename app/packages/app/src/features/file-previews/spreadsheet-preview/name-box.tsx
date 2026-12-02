import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { parseGridTarget, type GridRange } from "./reading-tools";

/** Incomplete input stays visible and never navigates to a previously valid address. */
export function useSpreadsheetNameBox({
  address,
  names,
  onGo,
}: {
  address: string;
  names: string[];
  onGo(range: GridRange, sheetName?: string): void;
}) {
  const [draft, setDraft] = useState(address);
  const [error, setError] = useState(false);
  const [observed, setObserved] = useState(address);
  if (address !== observed) {
    setObserved(address);
    setDraft(address);
    setError(false);
  }
  const change = useCallback((value: string) => {
    setDraft(value);
    setError(false);
  }, []);
  const go = useCallback(() => {
    const target = parseGridTarget(draft, names);
    setError(!target);
    if (target) onGo(target.range, target.sheetName);
  }, [draft, names, onGo]);
  return { draft, error, change, go, address };
}

export function SpreadsheetNameBox({ state }: { state: ReturnType<typeof useSpreadsheetNameBox> }) {
  const { t } = useTranslation();
  const { draft, error, change, go, address } = state;
  return (
    <View>
      <View style={styles.root}>
        <FormTextInput
          initialValue={draft}
          resetKey={address}
          onChangeText={change}
          onSubmitEditing={go}
          accessibilityLabel={t("spreadsheetReader.goTo", { defaultValue: "Go to cell or range" })}
          placeholder="A1:C5"
          autoCapitalize="characters"
          autoCorrect={false}
          size="sm"
          style={styles.input}
          testID="spreadsheet-name-box"
        />
        <Button
          size="sm"
          variant="ghost"
          onPress={go}
          accessibilityLabel={t("spreadsheetReader.goTo", { defaultValue: "Go to cell or range" })}
        >
          {t("spreadsheetReader.go", { defaultValue: "Go" })}
        </Button>
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("spreadsheetReader.addressError", {
            defaultValue: "Enter a cell or range within A1:GR10000",
          })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  input: { flex: 1, minWidth: 0 },
  error: {
    maxWidth: 168,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    padding: theme.spacing[1],
  },
  root: {
    width: 168,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[1],
  },
}));
