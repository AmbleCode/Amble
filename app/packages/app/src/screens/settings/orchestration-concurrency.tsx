import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { settingsStyles } from "@/styles/settings";

export function parseWorkerConcurrency(text: string): number | null {
  if (!/^[1-9]\d*$/.test(text.trim())) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

function ConcurrencyEditor({
  initialLimit,
  disabled,
  onSave,
  onCancel,
}: {
  initialLimit: number | null;
  disabled: boolean;
  onSave: (value: number) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(String(initialLimit ?? 10));
  const submitting = useRef(false);
  const value = parseWorkerConcurrency(draft);
  const save = useCallback(async () => {
    if (value === null || disabled || submitting.current) return;
    submitting.current = true;
    try {
      if (await onSave(value)) onCancel();
    } finally {
      submitting.current = false;
    }
  }, [disabled, onCancel, onSave, value]);
  return (
    <Field
      label={t("settings.host.modelOrchestration.customConcurrency", {
        defaultValue: "Maximum concurrent workers",
      })}
      error={
        value === null
          ? t("settings.host.modelOrchestration.invalidConcurrency", {
              defaultValue: "Enter a positive whole number.",
            })
          : null
      }
      testID="orchestration-concurrency-editor"
    >
      <FormTextInput
        initialValue={draft}
        onChangeText={setDraft}
        onSubmitEditing={save}
        editable={!disabled}
        inputMode="numeric"
        keyboardType="number-pad"
        accessibilityLabel={t("settings.host.modelOrchestration.customConcurrency", {
          defaultValue: "Maximum concurrent workers",
        })}
        testID="orchestration-concurrency-input"
      />
      <Button
        onPress={save}
        disabled={disabled || value === null}
        testID="orchestration-concurrency-save"
      >
        {t("common.save", { defaultValue: "Save" })}
      </Button>
      <Button variant="ghost" onPress={onCancel} disabled={disabled}>
        {t("common.cancel", { defaultValue: "Cancel" })}
      </Button>
    </Field>
  );
}

export function OrchestrationConcurrency({
  limit,
  disabled,
  onChange,
}: {
  limit: number | null;
  disabled: boolean;
  onChange: (value: number | null) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const unlimitedLabel = t("settings.host.modelOrchestration.unlimitedConcurrency", {
    defaultValue: "No limit",
  });
  const options = useMemo(
    () => [
      {
        id: "unlimited",
        value: "unlimited",
        label: unlimitedLabel,
        testID: "orchestration-concurrency-unlimited",
      },
      {
        id: "custom",
        value: "custom",
        label: t("settings.host.modelOrchestration.setConcurrency", {
          defaultValue: "Set a limit…",
        }),
        testID: "orchestration-concurrency-custom",
      },
    ],
    [t, unlimitedLabel],
  );
  const change = useCallback(
    (next: string) => {
      if (next === "custom") setEditing(true);
      else void onChange(null);
    },
    [onChange],
  );
  const cancel = useCallback(() => setEditing(false), []);
  const display = useMemo(
    () => ({ label: limit === null ? unlimitedLabel : String(limit) }),
    [limit, unlimitedLabel],
  );
  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <SelectField
          testID="orchestration-worker-limit-field"
          triggerTestID="orchestration-worker-limit"
          label={t("settings.host.modelOrchestration.concurrentWorkers", {
            defaultValue: "Concurrent workers",
          })}
          hint={t("settings.host.modelOrchestration.concurrentWorkersHint", {
            defaultValue:
              "No limit by default. A saved limit applies to active Amble-managed helpers per coordinator. Running work continues.",
          })}
          value={limit === null ? "unlimited" : "custom"}
          selectedDisplay={display}
          options={options}
          onChange={change}
          disabled={disabled || editing}
          searchable={false}
          placeholder={unlimitedLabel}
          emptyText=""
        />
        {editing ? (
          <ConcurrencyEditor
            initialLimit={limit}
            disabled={disabled}
            onSave={onChange}
            onCancel={cancel}
          />
        ) : null}
      </View>
    </View>
  );
}
