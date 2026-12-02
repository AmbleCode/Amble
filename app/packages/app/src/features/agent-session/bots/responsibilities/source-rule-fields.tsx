import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import type { ResponsibilityModel, ResponsibilityState } from "./model";
import { styles } from "./styles";

interface Props {
  model: ResponsibilityModel;
  state: ResponsibilityState;
  disabled: boolean;
  size: "sm" | "md";
  supported: boolean;
}
export function SourceRuleFields(props: Props) {
  const { t } = useTranslation(),
    { model, state, disabled, size, supported } = props;
  const choose = useCallback((value: string) => model.setText("sourceRuleMode", value), [model]);
  const selectedDisplay = useMemo(
    () => ({
      label:
        state.form.sourceRuleMode === "source-change"
          ? t("When connected sources change")
          : t("One scheduled check"),
    }),
    [state.form.sourceRuleMode, t],
  );
  if (!supported && state.form.sourceRuleMode === "manual") return null;
  return (
    <View style={styles.section}>
      <SelectField
        label={t("Check policy")}
        size={size}
        disabled={disabled || !supported}
        value={state.form.sourceRuleMode}
        onChange={choose}
        selectedDisplay={selectedDisplay}
        placeholder={t("Choose a check policy")}
        emptyText={t("No check policies available")}
        options={[
          { id: "manual", value: "manual", label: t("One scheduled check") },
          {
            id: "source-change",
            value: "source-change",
            label: t("When connected sources change"),
          },
        ]}
      />
      {state.form.sourceRuleMode === "source-change" && (
        <>
          {!supported && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {t(
                "Update this computer for scheduled source-change support. Saved rules and drafts are retained.",
              )}
            </Text>
          )}
          <SourceNumber {...props} field="everyMinutes" label={t("Check interval (minutes)")} />
          <SourceNumber
            {...props}
            field="maxUnchangedMinutes"
            label={t("Maximum unchanged interval (minutes)")}
          />
          <SourceNumber
            {...props}
            field="maxCheckSeconds"
            label={t("Source collection deadline (seconds)")}
          />
          <Text style={styles.muted}>
            {t(
              "The first complete check saves a quiet baseline. Later unchanged checks back off; changed snapshots return to the base interval after the agent finishes.",
            )}
          </Text>
          <Text style={styles.muted}>
            {t(
              "Uses this conversation and model. Compares fixed query snapshots; brief changes between checks may be missed. This does not subscribe to live source events.",
            )}
          </Text>
        </>
      )}
    </View>
  );
}
function SourceNumber({
  field,
  label,
  model,
  state,
  size,
  disabled,
  supported,
}: Props & {
  field: "everyMinutes" | "maxUnchangedMinutes" | "maxCheckSeconds";
  label: string;
}) {
  const change = useCallback((value: string) => model.setText(field, value), [model, field]);
  return (
    <Field label={label}>
      <FormTextInput
        accessibilityLabel={label}
        size={size}
        initialValue={state.form[field]}
        onChangeText={change}
        editable={!disabled && supported}
        maxLength={8}
      />
    </Field>
  );
}
