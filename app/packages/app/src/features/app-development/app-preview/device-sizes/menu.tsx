import { useCallback, useMemo, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Crop from "lucide-react-native/icons/crop";
import Plus from "lucide-react-native/icons/plus";
import X from "lucide-react-native/icons/x";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  DropdownMenuContent,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSubTrigger,
  useDropdownMenuClose,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import { MenuTextField } from "@/components/ui/menu";
import { createFixedBrowserViewport, type BrowserViewport } from "@/desktop/browser/store";
import type { PreviewDimensions } from "../dimensions";
import { DEVICE_TYPES, type DeviceSizePreset } from "./catalog";
import { useCustomSizeStore } from "./custom-store";
import type { CustomSize } from "./custom-model";

const ThemedCrop = withUnistyles(Crop);
const ThemedPlus = withUnistyles(Plus);
const iconMapping = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

export function PresetOption({
  preset,
  selected,
  onSelect,
}: {
  preset: DeviceSizePreset;
  selected: boolean;
  onSelect(id: string): void;
}) {
  const select = useCallback(() => onSelect(preset.id), [onSelect, preset.id]);
  const Icon = useMemo(() => withUnistyles(preset.icon), [preset.icon]);
  const leading = useMemo(() => <Icon size={16} uniProps={iconMapping} />, [Icon]);
  return (
    <DropdownMenuItem
      onSelect={select}
      selected={selected}
      showSelectedCheck
      leading={leading}
      textStyle={styles.optionText}
      labelNumberOfLines={2}
      testID={`studio-preset-${preset.id}`}
    >
      {preset.width && preset.height
        ? `${preset.name} · ${preset.width}×${preset.height}`
        : preset.name}
    </DropdownMenuItem>
  );
}

function SavedSizeOption({
  size,
  selected,
  onSelect,
}: {
  size: CustomSize;
  selected: boolean;
  onSelect(size: CustomSize): void;
}) {
  const select = useCallback(() => onSelect(size), [onSelect, size]);
  const isCompact = useIsCompactFormFactor();
  const remove = useCallback(() => useCustomSizeStore.getState().remove(size.id), [size.id]);
  const leading = useMemo(() => <ThemedCrop size={16} uniProps={iconMapping} />, []);
  return (
    <View style={styles.savedRow}>
      <View style={styles.savedChoice}>
        <DropdownMenuItem
          onSelect={select}
          leading={leading}
          selected={selected}
          labelNumberOfLines={2}
          description={`${size.width} × ${size.height} px`}
          textStyle={styles.optionText}
          testID={`studio-saved-${size.id}`}
        >
          {size.name}
        </DropdownMenuItem>
      </View>
      <Button
        variant="ghost"
        size={isCompact ? "md" : "sm"}
        leftIcon={X}
        accessibilityLabel={`Remove saved size ${size.name}`}
        onPress={remove}
        testID={`studio-remove-${size.id}`}
      />
    </View>
  );
}

/** Uses the shared menu's inline pages to keep every level in the same bounded surface. */
export function DeviceSizeMenuContent({
  dimensions,
  onChange,
}: {
  dimensions: PreviewDimensions;
  onChange(viewport: BrowserViewport): void;
}) {
  const { presets, viewport, selected, customSelected, selectCustom, selectPreset } = dimensions;
  const isCompact = useIsCompactFormFactor();
  const { width: windowWidth } = useWindowDimensions();
  const sizes = useCustomSizeStore((state) => state.sizes);
  const close = useDropdownMenuClose();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(() => ({
    name: "",
    width: String(viewport.mode === "fixed" ? viewport.width : 390),
    height: String(viewport.mode === "fixed" ? viewport.height : 844),
  }));
  const [error, setError] = useState<string | null>(null);
  const setName = useCallback((name: string) => setDraft((value) => ({ ...value, name })), []);
  const setWidth = useCallback((width: string) => setDraft((value) => ({ ...value, width })), []);
  const setHeight = useCallback(
    (height: string) => setDraft((value) => ({ ...value, height })),
    [],
  );
  const applySavedSize = useCallback(
    (size: CustomSize) => {
      selectCustom();
      onChange(createFixedBrowserViewport(size.width, size.height));
    },
    [selectCustom, onChange],
  );
  const save = useCallback(() => {
    const result = useCustomSizeStore.getState().add(draft);
    if (!result.size) {
      setError(result.error);
      return;
    }
    setError(null);
    applySavedSize(result.size);
    close();
  }, [draft, applySavedSize, close]);
  const savedSelected = useCallback(
    (size: CustomSize) =>
      customSelected &&
      viewport.mode === "fixed" &&
      ((viewport.width === size.width && viewport.height === size.height) ||
        (viewport.width === size.height && viewport.height === size.width)),
    [customSelected, viewport],
  );
  const options = useCallback(
    (items: readonly DeviceSizePreset[]) =>
      items.map((preset) => (
        <PresetOption
          key={preset.id}
          preset={preset}
          selected={!customSelected && selected?.id === preset.id}
          onSelect={selectPreset}
        />
      )),
    [customSelected, selected?.id, selectPreset],
  );
  const types = DEVICE_TYPES.map((type) => ({
    id: type.id,
    name: type.name,
    items: presets.filter((preset) => preset.category === type.id),
  })).filter((type) => type.items.length);
  const pages: MenuPageDefinition[] = [];
  for (const type of types) {
    const manufacturers = [
      ...new Set(type.items.map((preset) => preset.manufacturer ?? "Common sizes")),
    ];
    pages.push({
      id: `devices-${type.id}`,
      title: type.name,
      hoverIntent: false,
      content: (
        <>
          <DropdownMenuHint>Choose a manufacturer</DropdownMenuHint>
          {manufacturers.map((manufacturer) => (
            <DropdownMenuSubTrigger
              key={manufacturer}
              id={`devices-${type.id}-${manufacturer}`}
              value={String(
                type.items.filter(
                  (preset) => (preset.manufacturer ?? "Common sizes") === manufacturer,
                ).length,
              )}
              testID={`studio-brand-${type.id}-${manufacturer}`}
            >
              {manufacturer}
            </DropdownMenuSubTrigger>
          ))}
        </>
      ),
    });
    for (const manufacturer of manufacturers)
      pages.push({
        id: `devices-${type.id}-${manufacturer}`,
        title: `${type.name} · ${manufacturer}`,
        hoverIntent: false,
        content: options(
          type.items.filter((preset) => (preset.manufacturer ?? "Common sizes") === manufacturer),
        ),
      });
  }
  const savedOptions = sizes.map((size) => (
    <SavedSizeOption
      key={size.id}
      size={size}
      selected={savedSelected(size)}
      onSelect={applySavedSize}
    />
  ));
  const plus = useMemo(() => <ThemedPlus size={16} uniProps={iconMapping} />, []);
  const crop = useMemo(() => <ThemedCrop size={16} uniProps={iconMapping} />, []);
  pages.push({
    id: "saved-sizes",
    title: "Saved sizes",
    hoverIntent: false,
    content: (
      <>
        {sizes.length ? savedOptions : <DropdownMenuHint>No saved sizes yet</DropdownMenuHint>}
        <DropdownMenuSeparator />
        <DropdownMenuSubTrigger id="add-size" leading={plus} testID="studio-add-size">
          Add custom size
        </DropdownMenuSubTrigger>
      </>
    ),
  });
  pages.push({
    id: "add-size",
    title: "Add custom size",
    hoverIntent: false,
    content: (
      <>
        <DropdownMenuLabel>Name</DropdownMenuLabel>
        <MenuTextField
          initialValue={draft.name}
          onChangeText={setName}
          placeholder="e.g. Checkout kiosk"
          accessibilityLabel="Custom size name"
          testID="studio-save-name"
        />
        <View style={styles.sizeFields}>
          <View style={styles.sizeField}>
            <DropdownMenuLabel>Width (px)</DropdownMenuLabel>
            <MenuTextField
              initialValue={draft.width}
              onChangeText={setWidth}
              placeholder="390"
              accessibilityLabel="Saved size width"
              testID="studio-save-width"
            />
          </View>
          <View style={styles.sizeField}>
            <DropdownMenuLabel>Height (px)</DropdownMenuLabel>
            <MenuTextField
              initialValue={draft.height}
              onChangeText={setHeight}
              placeholder="844"
              accessibilityLabel="Saved size height"
              testID="studio-save-height"
            />
          </View>
        </View>
        <DropdownMenuHint>160–3840 CSS pixels per side · saved on this device</DropdownMenuHint>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={save}
          closeOnSelect={false}
          leading={plus}
          testID="studio-save-size"
        >
          Save and use size
        </DropdownMenuItem>
      </>
    ),
  });
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = presets.filter((preset) =>
    tokens.every((token) =>
      `${preset.name} ${preset.manufacturer ?? ""} ${preset.category ?? ""} ${preset.width} ${preset.height}`
        .toLowerCase()
        .includes(token),
    ),
  );
  const savedMatches = sizes.filter((size) =>
    tokens.every((token) =>
      `${size.name} custom saved ${size.width} ${size.height}`.toLowerCase().includes(token),
    ),
  );
  return (
    <DropdownMenuContent
      align="center"
      width={Math.min(340, Math.max(160, windowWidth - 24))}
      maxWidth={420}
      maxHeight={520}
      scrollable
      pages={pages}
      sheetTitle="Device size"
      testID="studio-device-menu"
    >
      <View style={styles.summary}>
        {!isCompact ? <Text style={styles.summaryTitle}>Device size</Text> : null}
        <Text style={styles.summaryValue}>
          {viewport.mode === "fixed"
            ? `${viewport.width} × ${viewport.height} px`
            : "Fit the available space"}
        </Text>
        <Text style={styles.summaryHint}>CSS pixels · layout preview</Text>
      </View>
      <MenuTextField
        initialValue={query}
        onChangeText={setQuery}
        placeholder="Search devices, brands or sizes…"
        accessibilityLabel="Search device sizes"
        testID="studio-device-search"
      />
      <DropdownMenuSeparator />
      {tokens.length ? (
        <>
          <DropdownMenuLabel>{matches.length + savedMatches.length} results</DropdownMenuLabel>
          {options(matches)}
          {savedMatches.map((size) => (
            <SavedSizeOption
              key={size.id}
              size={size}
              selected={savedSelected(size)}
              onSelect={applySavedSize}
            />
          ))}
          {!matches.length && !savedMatches.length ? (
            <DropdownMenuHint>No matching sizes. Try a brand or dimension.</DropdownMenuHint>
          ) : null}
        </>
      ) : (
        <>
          {options(presets.filter((preset) => !preset.category && preset.id === "responsive"))}
          <DropdownMenuItem
            onSelect={selectCustom}
            selected={customSelected}
            showSelectedCheck
            leading={crop}
            textStyle={styles.optionText}
            testID="studio-custom-option"
          >
            Custom
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Browse by device</DropdownMenuLabel>
          {types.map((type) => (
            <DropdownMenuSubTrigger
              key={type.id}
              id={`devices-${type.id}`}
              value={String(type.items.length)}
              testID={`studio-type-${type.id}`}
            >
              {type.name}
            </DropdownMenuSubTrigger>
          ))}
          {options(presets.filter((preset) => !preset.category && preset.id !== "responsive"))}
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuSubTrigger
        id="saved-sizes"
        value={String(sizes.length)}
        testID="studio-saved-sizes"
      >
        Saved sizes
      </DropdownMenuSubTrigger>
    </DropdownMenuContent>
  );
}

const styles = StyleSheet.create((theme) => ({
  optionText: { fontSize: theme.fontSize.lg },
  summary: {
    paddingHorizontal: theme.spacing[3],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[3],
    gap: theme.spacing[1],
  },
  summaryTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  summaryValue: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  summaryHint: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  savedRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  savedChoice: { flex: 1, minWidth: 0 },
  sizeFields: { flexDirection: "row" },
  sizeField: { flex: 1, minWidth: 0 },
  error: {
    padding: theme.spacing[3],
    fontSize: theme.fontSize.sm,
    color: theme.colors.destructive,
  },
}));
