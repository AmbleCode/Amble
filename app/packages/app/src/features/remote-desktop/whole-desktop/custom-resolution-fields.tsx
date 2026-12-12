import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dimensions, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type {
  StreamVirtualDisplayCustomCapability,
  StreamVirtualDisplayCustomRefreshCapability,
  StreamDesktopScreen,
  StreamDesktopAvailability,
} from "@getpaseo/protocol/whole-desktop";
import {
  aspectRatioLabel,
  openCustomResolutionModel,
  type CustomResolutionModel,
} from "./custom-resolution-model";
import { styles } from "./styles";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { devicePixelResolution } from "./device-resolution";

export function useCustomResolutionModel(
  width: number,
  height: number,
  capability: StreamVirtualDisplayCustomCapability | undefined,
  provided?: CustomResolutionModel,
  refreshCapability?: StreamVirtualDisplayCustomRefreshCapability,
  refreshHz = 60,
) {
  const [model] = useState(
    () =>
      provided ??
      openCustomResolutionModel({ width, height, capability, refreshCapability, refreshHz }),
  );
  useEffect(() => model.setCapability(capability), [model, capability]);
  useEffect(() => model.setRefreshCapability(refreshCapability), [model, refreshCapability]);
  return model;
}

export function CustomResolutionFields({
  model,
  disabled = false,
  resettable = false,
}: {
  model: CustomResolutionModel;
  disabled?: boolean;
  /** Offer a way back to the size the form opened with, and name the shape being typed. */
  resettable?: boolean;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const widthRef = useRef<EditingTextInputHandle>(null);
  const heightRef = useRef<EditingTextInputHandle>(null);
  const refreshRef = useRef<EditingTextInputHandle>(null);
  useEffect(
    () =>
      model.attachEditingSnapshot(() => ({
        width: widthRef.current?.getText() ?? model.getState().width,
        height: heightRef.current?.getText() ?? model.getState().height,
        refreshHz: refreshRef.current?.getText() ?? model.getState().refreshHz,
      })),
    [model],
  );
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const width = useCallback((value: string) => model.setWidth(value), [model]);
  const height = useCallback((value: string) => model.setHeight(value), [model]);
  const matchDevice = useCallback(() => {
    const measured = devicePixelResolution(Dimensions.get("screen"));
    if (measured) model.setDimensions(measured.width, measured.height);
  }, [model]);
  const refresh = useCallback((value: string) => model.setRefresh(value), [model]);
  const reset = useCallback(() => model.reset(), [model]);
  const shape = state.mode ? aspectRatioLabel(state.mode.width, state.mode.height) : null;
  return (
    <>
      <View style={styles.customFields}>
        <View style={styles.customField}>
          <Field label="Width (pixels)" error={state.widthError}>
            <FormTextInput
              ref={widthRef}
              key={`width-${state.revision}`}
              initialValue={state.width}
              onChangeText={width}
              accessibilityLabel="Virtual Screen width"
              keyboardType="number-pad"
              editable={!disabled}
              size={size}
            />
          </Field>
        </View>
        <View style={styles.customField}>
          <Field label="Height (pixels)" error={state.heightError}>
            <FormTextInput
              ref={heightRef}
              key={`height-${state.revision}`}
              initialValue={state.height}
              onChangeText={height}
              accessibilityLabel="Virtual Screen height"
              keyboardType="number-pad"
              editable={!disabled}
              size={size}
            />
          </Field>
        </View>
        <View style={styles.customField}>
          <Field label="Refresh rate (Hz)" error={state.refreshError}>
            <FormTextInput
              ref={refreshRef}
              key={`refresh-${state.revision}`}
              initialValue={state.refreshHz}
              onChangeText={refresh}
              accessibilityLabel="Virtual Screen refresh rate"
              keyboardType="number-pad"
              editable={!disabled}
              size={size}
            />
          </Field>
        </View>
      </View>
      <View style={styles.customActions}>
        <Button size={size} variant="outline" disabled={disabled} onPress={matchDevice}>
          Use this device size
        </Button>
        {resettable ? (
          <Button size={size} variant="ghost" disabled={disabled} onPress={reset}>
            Reset
          </Button>
        ) : null}
        {resettable && shape && state.mode ? (
          <Text style={styles.note} testID="custom-resolution-shape">
            {shape} · {state.mode.width} × {state.mode.height}
          </Text>
        ) : null}
      </View>
      {!state.refreshEditable && (
        <Text style={styles.note}>
          This computer supports 60 Hz only. Update Amble on the computer for custom refresh rates.
        </Text>
      )}
      {state.error && (
        <Text style={styles.note} accessibilityRole="alert">
          {state.error}
        </Text>
      )}
    </>
  );
}

export function useScreenResolutionModel(
  screen: StreamDesktopScreen,
  capability: StreamDesktopAvailability["virtualDisplay"],
  provided?: CustomResolutionModel,
) {
  return useCustomResolutionModel(
    screen.width,
    screen.height,
    capability?.customMode,
    provided,
    capability?.customRefreshRate,
    Math.round(screen.refreshHz ?? 60),
  );
}
