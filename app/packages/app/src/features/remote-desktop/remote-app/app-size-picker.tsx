import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  APP_SIZE_MAX,
  APP_SIZE_MIN,
  APP_SIZE_OPTIONS,
  openAppSizeForm,
  type AppSize,
  type AppSizeOption,
  type ApplyAppSize,
} from "./app-size-model";

export type { AppSize, AppSizeRequest, AppSizeResult } from "./app-size-model";

export interface AppSizePickerProps {
  visible: boolean;
  onClose: () => void;
  scopeKey: string;
  safeSize: AppSize;
  fullSize: AppSize;
  disabledReason?: string;
  onApply: ApplyAppSize;
}

const HEADER = { title: "App size" };
const SNAP_POINTS = ["80%", "95%"];

/** Keep mounted across show/hide to retain this source's custom draft. */
export function AppSizePicker(props: AppSizePickerProps) {
  return <ScopedAppSizePicker key={props.scopeKey} {...props} />;
}

function useAppSizeForm({ safeSize, fullSize, disabledReason }: AppSizePickerProps) {
  const [model] = useState(() => openAppSizeForm({ safeSize, fullSize, disabledReason }));
  useEffect(() => {
    model.attach();
    return () => model.close();
  }, [model]);
  useEffect(() => {
    model.applyInputs({ safeSize, fullSize, disabledReason });
  }, [model, safeSize, fullSize, disabledReason]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  return { model, state };
}

function ScopedAppSizePicker(props: AppSizePickerProps) {
  const { visible, onClose, onApply, disabledReason } = props;
  const { model, state } = useAppSizeForm(props);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  // The prop gates the buttons immediately, even before the model's input adapter runs.
  const blocked = Boolean(disabledReason) || Boolean(state.pending);
  const options = useMemo(
    () =>
      APP_SIZE_OPTIONS.map((option) => ({
        value: option.value,
        label: option.label,
        disabled: Boolean(state.pending),
        testID: `app-size-option-${option.value}`,
      })),
    [state.pending],
  );
  const select = useCallback((option: AppSizeOption) => model.select(option), [model]);
  const setWidth = useCallback((value: string) => model.setDimension("width", value), [model]);
  const setHeight = useCallback((value: string) => model.setDimension("height", value), [model]);
  const apply = useCallback(() => {
    if (disabledReason) return;
    void model.submit("resize", onApply);
  }, [disabledReason, model, onApply]);
  const restore = useCallback(() => {
    if (disabledReason) return;
    void model.submit("restore", onApply);
  }, [disabledReason, model, onApply]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button
          variant="ghost"
          size={size}
          disabled={blocked || !state.canRestore}
          loading={state.pending === "restore"}
          onPress={restore}
          testID="app-size-restore"
        >
          {state.pending === "restore" ? "Restoring..." : "Restore original size"}
        </Button>
        <Button
          variant="default"
          size={size}
          disabled={blocked || !state.canApply}
          loading={state.pending === "resize"}
          onPress={apply}
          testID="app-size-apply"
        >
          {state.pending === "resize" ? "Applying..." : "Apply size"}
        </Button>
      </View>
    ),
    [apply, blocked, restore, size, state.canApply, state.canRestore, state.pending],
  );

  return (
    <AdaptiveModalSheet
      header={HEADER}
      visible={visible}
      onClose={onClose}
      footer={footer}
      snapPoints={SNAP_POINTS}
      testID="app-size-picker"
    >
      <Field label="Resolution">
        <SegmentedControl
          options={options}
          value={state.option}
          onValueChange={select}
          size={size}
          style={styles.options}
          testID="app-size-options"
        />
      </Field>
      {state.option === "custom" ? (
        <View style={styles.custom} testID="app-size-custom">
          <Field label="Width" error={state.widthError} testID="app-size-width-field">
            <FormTextInput
              accessibilityLabel="App width"
              initialValue={state.draft.width}
              onChangeText={setWidth}
              editable={!state.pending}
              inputMode="numeric"
              autoCorrect={false}
              size={size}
              testID="app-size-width"
            />
          </Field>
          <Field label="Height" error={state.heightError} testID="app-size-height-field">
            <FormTextInput
              accessibilityLabel="App height"
              initialValue={state.draft.height}
              onChangeText={setHeight}
              editable={!state.pending}
              inputMode="numeric"
              autoCorrect={false}
              size={size}
              testID="app-size-height"
            />
          </Field>
          <Text style={styles.context}>
            {APP_SIZE_MIN}–{APP_SIZE_MAX} per side
          </Text>
        </View>
      ) : null}
      <View style={styles.dimensions} accessibilityLiveRegion="polite">
        <Text style={styles.value} testID="app-size-requested">
          {state.size
            ? `Requested: ${state.size.width} × ${state.size.height}`
            : "Enter a valid size to apply"}
        </Text>
        {state.confirmedSize ? (
          <Text style={styles.value} testID="app-size-confirmed">
            {state.confirmedKind === "restore"
              ? "Restored on computer"
              : "Last confirmed on computer"}
            : {state.confirmedSize.width} × {state.confirmedSize.height}
          </Text>
        ) : null}
        <Text style={styles.context}>
          Uses logical pixels to resize the app window on the computer. Some apps limit their window
          size.
        </Text>
      </View>
      {disabledReason || state.unavailableReason || state.error ? (
        <Text accessibilityRole="alert" style={styles.error} testID="app-size-error">
          {disabledReason || state.unavailableReason || state.error}
        </Text>
      ) : null}
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  options: {
    flexWrap: "wrap",
  },
  custom: {
    gap: theme.spacing[4],
  },
  dimensions: {
    gap: theme.spacing[2],
  },
  value: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  context: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: Math.round(theme.fontSize.sm * 1.4),
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.base,
  },
  footer: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
}));
