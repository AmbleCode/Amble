import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Plus from "lucide-react-native/icons/plus";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { createControlGeometry } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { settingsStyles } from "@/styles/settings";
import {
  TEMPORARY_CONTAINER_TTL_OPTIONS,
  type TemporaryContainerFieldError,
  type TemporaryContainersErrorCode,
  type TemporaryContainersState,
} from "./model";

const ThemedChevronDown = withUnistyles(ChevronDown);

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function ttlLabelKey(minutes: number): string {
  switch (minutes) {
    case 15:
      return "settings.containers.form.ttlOptions.minutes15";
    case 60:
      return "settings.containers.form.ttlOptions.minutes60";
    case 240:
      return "settings.containers.form.ttlOptions.minutes240";
    default:
      return "settings.containers.form.ttlOptions.minutes1440";
  }
}

function fieldErrorKey(
  field: "image" | "name",
  error: TemporaryContainerFieldError | undefined,
): string | null {
  if (!error) return null;
  if (error === "required") return "settings.containers.form.imageRequired";
  return field === "image"
    ? "settings.containers.form.imageInvalid"
    : "settings.containers.form.nameInvalid";
}

function operationErrorKey(error: TemporaryContainersErrorCode): string {
  switch (error) {
    case "create":
      return "settings.containers.temporary.errorCreate";
    case "remove":
      return "settings.containers.temporary.errorRemove";
    case "unavailable":
      return "settings.containers.temporary.errorUnavailable";
    default:
      return "settings.containers.temporary.errorLoad";
  }
}

function TtlMenuItem({
  minutes,
  selected,
  onSelect,
}: {
  minutes: number;
  selected: boolean;
  onSelect: (minutes: number) => void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => {
    onSelect(minutes);
  }, [minutes, onSelect]);
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {t(ttlLabelKey(minutes))}
    </DropdownMenuItem>
  );
}

/**
 * The one creation surface for disposable containers. It keeps the existing form
 * owner's validation, draft handling and create command, and explains once that
 * the container removes itself.
 */
export function CreateContainerPanel({
  state,
  isConnected,
  canCreate,
  onImageChange,
  onNameChange,
  onTtlSelect,
  onCreate,
}: {
  state: TemporaryContainersState;
  isConnected: boolean;
  canCreate: boolean;
  onImageChange: (image: string) => void;
  onNameChange: (name: string) => void;
  onTtlSelect: (minutes: number) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const fieldSize = isCompact ? "md" : "sm";
  const imageError = fieldErrorKey("image", state.fieldErrors.image);
  const nameError = fieldErrorKey("name", state.fieldErrors.name);
  const errorText =
    state.error === "create" || state.error === "unavailable"
      ? t(operationErrorKey(state.error))
      : null;

  return (
    <SettingsSection
      title={t("settings.containers.create.title")}
      info={t("settings.containers.create.info")}
      testID="containers-create-section"
    >
      {isConnected ? (
        <View style={settingsStyles.card} testID="containers-create-panel">
          <View style={styles.form}>
            <Field
              label={t("settings.containers.form.image")}
              hint={t("settings.containers.create.imageHint")}
              error={imageError ? t(imageError) : null}
              testID="containers-create-image"
            >
              <FormTextInput
                size={fieldSize}
                initialValue={state.image}
                resetKey={state.formResetKey}
                onChangeText={onImageChange}
                placeholder="alpine:latest"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!state.isCreating}
                accessibilityLabel={t("settings.containers.form.image")}
                testID="temporary-containers-image-input"
              />
            </Field>
            <Field
              label={t("settings.containers.form.name")}
              error={nameError ? t(nameError) : null}
              testID="containers-create-name"
            >
              <FormTextInput
                size={fieldSize}
                initialValue={state.name}
                resetKey={state.formResetKey}
                onChangeText={onNameChange}
                placeholder={t("settings.containers.form.namePlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!state.isCreating}
                accessibilityLabel={t("settings.containers.form.name")}
                testID="temporary-containers-name-input"
              />
            </Field>
            <Field
              label={t("settings.containers.form.ttl")}
              hint={t("settings.containers.form.ttlHint")}
              testID="containers-create-ttl"
            >
              <DropdownMenu>
                <DropdownMenuTrigger
                  accessibilityRole="button"
                  accessibilityLabel={t("settings.containers.form.ttl")}
                  disabled={state.isCreating}
                  style={isCompact ? styles.selectTriggerMd : styles.selectTriggerSm}
                  testID="containers-create-ttl-trigger"
                >
                  <Text style={styles.selectValue}>{t(ttlLabelKey(state.ttlMinutes))}</Text>
                  <ThemedChevronDown size={ICON_SIZE.sm} uniProps={mutedMapping} />
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" width={220}>
                  {TEMPORARY_CONTAINER_TTL_OPTIONS.map((minutes) => (
                    <TtlMenuItem
                      key={minutes}
                      minutes={minutes}
                      selected={state.ttlMinutes === minutes}
                      onSelect={onTtlSelect}
                    />
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </Field>
            {errorText ? (
              <Text
                accessibilityRole="alert"
                style={settingsStyles.rowError}
                testID="containers-create-error"
              >
                {errorText}
              </Text>
            ) : null}
            <Button
              variant="default"
              size="md"
              leftIcon={Plus}
              loading={state.isCreating}
              disabled={!canCreate}
              onPress={onCreate}
              style={styles.submit}
              testID="temporary-containers-create"
            >
              {state.isCreating
                ? t("settings.containers.create.creating")
                : t("settings.containers.create.action")}
            </Button>
          </View>
        </View>
      ) : (
        <View style={settingsStyles.card}>
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowHint} testID="containers-create-offline">
                {t("settings.containers.temporary.offline")}
              </Text>
            </View>
          </View>
        </View>
      )}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => {
  const geometry = createControlGeometry(theme);
  return {
    form: {
      gap: theme.spacing[4],
      padding: theme.spacing[4],
    },
    selectTriggerSm: {
      ...geometry.fieldControlSm,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: theme.spacing[2],
      backgroundColor: theme.colors.surface2,
    },
    selectTriggerMd: {
      ...geometry.fieldControlMd,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: theme.spacing[2],
      backgroundColor: theme.colors.surface2,
    },
    selectValue: {
      flexShrink: 1,
      minWidth: 0,
      color: theme.colors.foreground,
      fontSize: theme.fontSize.base,
    },
    submit: {
      alignSelf: "stretch",
    },
  };
});
