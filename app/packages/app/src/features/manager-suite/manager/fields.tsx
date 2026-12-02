import { useTranslation } from "react-i18next";
import { useCallback, useMemo } from "react";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { ManagerResourceSelection } from "@getpaseo/protocol/manager";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { Platform, View } from "react-native";
import { managerStyles as styles } from "./styles";

export function ManagerTextField({
  label,
  text,
  onChange,
  multiline = false,
  editable = true,
  error,
}: {
  label: string;
  text: string;
  onChange(value: string): void;
  multiline?: boolean;
  editable?: boolean;
  error?: string | null;
}) {
  const compact = useIsCompactFormFactor();
  return (
    <Field label={label} error={error}>
      <FormTextInput
        accessibilityLabel={label}
        initialValue={text}
        onChangeText={onChange}
        multiline={multiline}
        editable={editable}
        size={compact ? "md" : "sm"}
      />
    </Field>
  );
}

export function ManagerResourceField({
  serverId,
  value,
  onChange,
  disabled,
}: {
  serverId: string;
  value: ManagerResourceSelection;
  onChange(provider: string, model: string): void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const catalog = useProvidersSnapshot(serverId);
  const entries = (catalog.entries ?? []).filter(
    (entry) =>
      entry.enabled &&
      entry.status === "ready" &&
      !entry.notInstalled &&
      !entry.remoteSourceServerId,
  );
  const selected = entries.find((entry) => entry.provider === value.provider);
  const providers = entries.map((entry) => ({
    id: entry.provider,
    value: entry.provider,
    label: entry.provider,
  }));
  const models = (selected?.models ?? [])
    .filter((model) => model.isSelectable !== false)
    .map((model) => ({
      id: model.id,
      value: model.id,
      label: model.label || model.id,
    }));
  const providerDisplay = useMemo(() => ({ label: value.provider }), [value.provider]);
  const modelDisplay = useMemo(() => (value.model ? { label: value.model } : null), [value.model]);
  const selectProvider = useCallback((provider: string) => onChange(provider, ""), [onChange]);
  const selectModel = useCallback(
    (model: string) => onChange(value.provider, model),
    [onChange, value.provider],
  );
  return (
    <View style={styles.stack}>
      <SelectField
        label={t("manager.provider")}
        value={value.provider}
        selectedDisplay={providerDisplay}
        options={providers}
        placeholder={t("manager.provider")}
        emptyText={t("manager.unavailable")}
        compactMode={Platform.OS === "web" ? "popover" : "sheet"}
        disabled={disabled}
        loading={catalog.isLoading}
        size={compact ? "md" : "sm"}
        onChange={selectProvider}
      />
      <SelectField
        label={t("manager.model")}
        value={value.model || null}
        selectedDisplay={modelDisplay}
        options={models}
        placeholder={t("manager.model")}
        emptyText={t("manager.unavailable")}
        compactMode={Platform.OS === "web" ? "popover" : "sheet"}
        disabled={disabled || !selected}
        loading={catalog.isLoading}
        size={compact ? "md" : "sm"}
        onChange={selectModel}
      />
    </View>
  );
}
