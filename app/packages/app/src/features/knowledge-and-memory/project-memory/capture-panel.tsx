import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { capturedDecisionText, type MemoryCaptureSource } from "./capture";
import type { ProjectMemoryModel } from "./model";

export function MemoryCapturePanel({
  sources,
  model,
  disabled,
  size,
}: {
  sources: readonly MemoryCaptureSource[];
  model: ProjectMemoryModel;
  disabled: boolean;
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const source = sources.find((item) => item.id === selectedId) ?? sources[0];
  const options = useMemo(
    () =>
      sources.map((item) => ({
        id: item.id,
        value: item.id,
        label: `${t(`projectMemory.capture.${item.role}`, { defaultValue: item.role === "user" ? "You" : "Agent" })}: ${item.text.trim().slice(0, 100)}`,
        description: item.timestamp,
      })),
    [sources, t],
  );
  const capture = useCallback(() => {
    if (source) model.capture(source);
  }, [source, model]);
  if (!source)
    return (
      <Text style={styles.body}>
        {t("projectMemory.capture.empty", {
          defaultValue:
            "Open a project conversation to capture one of its messages, or write a decision below.",
        })}
      </Text>
    );
  return (
    <View style={styles.container} testID="project-memory-capture">
      <SelectField
        label={t("projectMemory.capture.source", { defaultValue: "Conversation message" })}
        value={source.id}
        options={options}
        selectedDisplay={options.find((item) => item.id === source.id) ?? null}
        onChange={setSelectedId}
        placeholder={t("projectMemory.capture.choose", { defaultValue: "Choose a message" })}
        emptyText={t("projectMemory.capture.emptyMessages", { defaultValue: "No messages" })}
        disabled={disabled}
        size={size}
        triggerTestID="memory-capture-source"
      />
      <Button variant="outline" size={size} disabled={disabled} onPress={capture}>
        {t("projectMemory.capture.start", { defaultValue: "Save project decision" })}
      </Button>
      <Text style={styles.body}>
        {t("projectMemory.capture.review", {
          defaultValue:
            "Choose a message, then edit the exact entry below before saving. Only the latest 20 messages are listed.",
        })}
      </Text>
      {!capturedDecisionText(source).startsWith(source.text) ? (
        <Text style={styles.body}>
          {t("projectMemory.capture.shortened", {
            defaultValue:
              "This message is longer than the saved-entry limit. The proposal includes its beginning and source; edit it to retain the decision you need.",
          })}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[3] },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
