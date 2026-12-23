import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import RotateCwSquare from "lucide-react-native/icons/rotate-cw-square";
import Scaling from "lucide-react-native/icons/scaling";
import { Button } from "@/components/ui/button";
import {
  CONTROL_HEIGHTS,
  controlIconSize,
  createControlGeometry,
} from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import { FormTextInput } from "@/components/ui/form-field";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { createFixedBrowserViewport, type BrowserViewport } from "@/desktop/browser/store";

import { DeviceSizeMenuContent } from "./device-sizes/menu";
import { useCustomSizeStore, type DeviceSizePreset } from "./device-sizes";
export type DimensionPreset = DeviceSizePreset;

/**
 * The Custom selection is owned outside the picker so a toolbar can compose the selector
 * and width/height fields in one wrapping row without changing their state owners.
 */
export interface PreviewDimensions {
  scopeKey: string;
  viewport: BrowserViewport;
  presets: readonly DimensionPreset[];
  selectedId: string | null;
  /** The preset the label names; a rotated fixed size still resolves to its preset. */
  selected: DimensionPreset | undefined;
  customSelected: boolean;
  selectCustom(): void;
  selectPreset(id: string): void;
}

function findSelectedPreset(
  viewport: BrowserViewport,
  presets: readonly DimensionPreset[],
  selectedId: string | null,
) {
  return (
    presets.find((preset) => preset.id === selectedId) ??
    presets.find(
      (preset) =>
        viewport.mode === "fixed" &&
        preset.width === viewport.height &&
        preset.height === viewport.width,
    )
  );
}

/** `scopeKey` identifies the browser; another browser does not inherit this one's Custom state. */
export function usePreviewDimensions({
  scopeKey,
  viewport,
  presets,
  selectedId,
  onSelectPreset,
  rememberedPresetId,
  onSelectCustom,
}: {
  scopeKey: string;
  viewport: BrowserViewport;
  presets: readonly DimensionPreset[];
  selectedId: string | null;
  onSelectPreset(id: string): void;
  /** The owner's saved choice: a device name, or null for Custom. */
  rememberedPresetId?: string | null;
  onSelectCustom?(): void;
}): PreviewDimensions {
  const resolved = findSelectedPreset(viewport, presets, selectedId);
  const [local, setState] = useState({ scopeKey, custom: !resolved, presetId: selectedId });
  const state =
    rememberedPresetId === undefined
      ? local
      : { scopeKey, custom: rememberedPresetId === null, presetId: rememberedPresetId };
  // Equal sizes can belong to different devices. Keep the explicitly chosen name through rotation.
  const chosen =
    state.scopeKey === scopeKey && !state.custom
      ? presets.find((preset) => preset.id === state.presetId)
      : undefined;
  const chosenMatches =
    chosen &&
    (viewport.mode === "responsive"
      ? chosen.id === "responsive"
      : (chosen.width === viewport.width && chosen.height === viewport.height) ||
        (chosen.width === viewport.height && chosen.height === viewport.width));
  const selected = chosenMatches ? chosen : resolved;
  const custom = state.scopeKey === scopeKey ? state.custom : !selected;
  const selectCustom = useCallback(() => {
    setState({ scopeKey, custom: true, presetId: null });
    onSelectCustom?.();
  }, [scopeKey, onSelectCustom]);
  const selectPreset = useCallback(
    (id: string) => {
      setState({ scopeKey, custom: false, presetId: id });
      onSelectPreset(id);
    },
    [scopeKey, onSelectPreset],
  );
  return {
    scopeKey,
    viewport,
    presets,
    selectedId,
    selected,
    customSelected: custom || !selected,
    selectCustom,
    selectPreset,
  };
}

const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedScaling = withUnistyles(Scaling);
const iconMapping = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

function CustomDimensions({
  viewport,
  onChange,
}: {
  viewport: BrowserViewport;
  onChange(viewport: BrowserViewport): void;
}) {
  const isCompact = useIsCompactFormFactor();
  const [width, setWidth] = useState(String(viewport.mode === "fixed" ? viewport.width : 390));
  const [height, setHeight] = useState(String(viewport.mode === "fixed" ? viewport.height : 844));
  const [invalid, setInvalid] = useState(false);
  const apply = useCallback(() => {
    const valid = [width, height].every(
      (value) => /^\d+$/.test(value) && Number(value) >= 160 && Number(value) <= 3840,
    );
    setInvalid(!valid);
    if (valid) onChange(createFixedBrowserViewport(Number(width), Number(height)));
  }, [width, height, onChange]);
  return (
    <View
      style={isCompact ? [styles.custom, styles.compactCustom] : styles.custom}
      testID="studio-custom-dimensions"
    >
      <View style={isCompact ? styles.field : styles.inlineField}>
        <Text style={isCompact ? styles.fieldLabel : styles.inlineLabel}>Width (px)</Text>
        <View style={isCompact ? undefined : styles.inlineInput}>
          <FormTextInput
            size="md"
            initialValue={width}
            onChangeText={setWidth}
            accessibilityLabel="Preview width"
            testID="studio-width"
            keyboardType="number-pad"
            onSubmitEditing={apply}
          />
        </View>
      </View>
      <View style={isCompact ? styles.field : styles.inlineField}>
        <Text style={isCompact ? styles.fieldLabel : styles.inlineLabel}>Height (px)</Text>
        <View style={isCompact ? undefined : styles.inlineInput}>
          <FormTextInput
            size="md"
            initialValue={height}
            onChangeText={setHeight}
            accessibilityLabel="Preview height"
            testID="studio-height"
            keyboardType="number-pad"
            onSubmitEditing={apply}
          />
        </View>
      </View>
      <Button size="md" testID="studio-size-apply" onPress={apply}>
        Apply size
      </Button>
      {invalid ? (
        <Text accessibilityRole="alert" style={styles.error} testID="studio-size-error">
          RUNTIME_PROFILE_UNSUPPORTED · Use whole dimensions from 160 to 3840 pixels.
        </Text>
      ) : null}
    </View>
  );
}

/** The width/height fields for a Custom size; compose inline with the toolbar controls. */
export function PreviewCustomDimensions({
  dimensions,
  onChange,
}: {
  dimensions: PreviewDimensions;
  onChange(viewport: BrowserViewport): void;
}) {
  const { scopeKey, viewport, customSelected } = dimensions;
  if (!customSelected) return null;
  const viewportKey =
    viewport.mode === "fixed" ? `${viewport.width}:${viewport.height}` : "responsive";
  return (
    <CustomDimensions key={`${scopeKey}:${viewportKey}`} viewport={viewport} onChange={onChange} />
  );
}

/** Presentation only: the browser owner supplies presets and persists each viewport change. */
export function PreviewDimensionsPicker(props: {
  dimensions: PreviewDimensions;
  onChange(viewport: BrowserViewport): void;
  label: string;
  showLabel?: boolean;
}) {
  return <ScopedPreviewDimensionsPicker key={props.dimensions.scopeKey} {...props} />;
}

function ScopedPreviewDimensionsPicker({
  dimensions,
  onChange,
  label,
  showLabel = true,
}: {
  dimensions: PreviewDimensions;
  onChange(viewport: BrowserViewport): void;
  label: string;
  showLabel?: boolean;
}) {
  const { viewport, selected, customSelected } = dimensions;
  const isCompact = useIsCompactFormFactor();
  const controlSize = isCompact ? "md" : "sm";
  const iconSize = controlIconSize[controlSize];
  const rotate = useCallback(() => {
    if (viewport.mode === "fixed") {
      onChange(createFixedBrowserViewport(viewport.height, viewport.width));
    }
  }, [viewport, onChange]);
  const saved = useCustomSizeStore((state) => state.sizes).find(
    (size) =>
      viewport.mode === "fixed" &&
      ((size.width === viewport.width && size.height === viewport.height) ||
        (size.width === viewport.height && size.height === viewport.width)),
  );
  let selectionLabel =
    saved && customSelected && viewport.mode === "fixed"
      ? `${saved.name} · ${viewport.width}×${viewport.height}`
      : "Custom";
  if (selected && !customSelected) {
    selectionLabel =
      viewport.mode === "fixed"
        ? `${selected.name} · ${viewport.width}×${viewport.height}`
        : selected.name;
  }
  return (
    <View style={styles.container}>
      <View style={styles.selectorRow} testID="studio-dimensions-selector-row">
        <DropdownMenu compactMode="sheet">
          <DropdownMenuTrigger
            accessibilityLabel={label}
            style={isCompact ? [styles.selector, styles.compactSelector] : styles.selector}
            testID="studio-dimensions"
          >
            {showLabel ? (
              <Text style={isCompact ? [styles.label, styles.compactLabel] : styles.label}>
                {selectionLabel}
              </Text>
            ) : (
              <ThemedScaling size={iconSize} uniProps={iconMapping} />
            )}
            <ThemedChevronDown size={iconSize} uniProps={iconMapping} />
          </DropdownMenuTrigger>
          <DeviceSizeMenuContent dimensions={dimensions} onChange={onChange} />
        </DropdownMenu>
        <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size={controlSize}
              leftIcon={RotateCwSquare}
              accessibilityLabel="Rotate preview"
              testID="studio-rotate"
              disabled={viewport.mode !== "fixed"}
              onPress={rotate}
            />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <Text style={styles.label}>Rotate preview</Text>
          </TooltipContent>
        </Tooltip>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { maxWidth: "100%", flexShrink: 1 },
  selectorRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  selector: {
    ...createControlGeometry(theme).buttonSm,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  compactSelector: { minHeight: CONTROL_HEIGHTS.md },
  compactLabel: { fontSize: theme.fontSize.base },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  // Desktop dimensions share the compact row tier; touch layouts retain full-size fields.
  custom: {
    maxWidth: "100%",
    minWidth: 0,
    flexShrink: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  compactCustom: { alignItems: "flex-end" },
  field: { width: 128, maxWidth: "100%", flexShrink: 0, gap: theme.spacing[2] },
  fieldLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  inlineField: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: theme.spacing[1],
  },
  inlineLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  inlineInput: { width: theme.spacing[20] },
  error: {
    flexBasis: "100%",
    color: theme.colors.destructive,
    fontSize: theme.fontSize.base,
  },
}));
