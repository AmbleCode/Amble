import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ModelBrowser, useModelBrowser } from "@/components/model-browser";
import { resolveModelBrowserScrolling } from "@/components/model-browser-view";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { ComboboxTrigger } from "@/components/ui/combobox-trigger";
import { createControlGeometry } from "@/components/ui/control-geometry";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const EMPTY_OPTIONS: ComboboxOption[] = [];
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function noop() {}

/**
 * The Remote models selector: the same model browser the composer opens, with
 * providers discovered from the other connected computers. Choosing a model
 * toggles it and keeps the browser open, because remote selection is bounded
 * multi-select rather than one pick that dismisses.
 */
export function RemoteModelSelector({
  providers,
  selectedKeys,
  selectedCount,
  maxSelections,
  singleSelect = false,
  triggerLabel,
  /** A row trigger for a composer, or a real button for a settings card. */
  appearance = "inline",
  block = false,
  testID = "remote-models-selector",
  accessibilityLabel = "Choose remote models",
  disabled = false,
  onToggle,
}: {
  providers: ProviderSelectorProvider[];
  selectedKeys: ReadonlySet<string>;
  selectedCount: number;
  maxSelections: number;
  /**
   * One model instead of a bounded set. The browser is the same control either
   * way; only the trigger label and the meaning of a tap differ, so a surface
   * that starts one agent does not need a second model picker.
   */
  singleSelect?: boolean;
  /** Replaces the count label; required for the single-select shape. */
  triggerLabel?: string;
  /**
   * `inline` is the quiet composer trigger; `button` reuses the button's own
   * geometry and tokens for a settings row that has to read as an action.
   */
  appearance?: "inline" | "button";
  /** Fill the trigger's width, so it can sit under a summary on compact. */
  block?: boolean;
  /** One selector per computer needs a per-computer id. */
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  onToggle: (providerId: string, modelId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const scrolling = resolveModelBrowserScrolling({ isNative, isCompact });
  const anchorRef = useRef<View>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isContentReady, setIsContentReady] = useState(isWeb);
  const browser = useModelBrowser({
    providers,
    selectedProvider: "",
    selectedModel: "",
    isLoading: false,
    alwaysShowProviders: true,
    profiles: null,
    serverId: null,
  });
  const { prepareToOpen, reset } = browser;

  const handleOpenChange = useCallback(
    (open: boolean) => {
      setIsOpen(open);
      if (open) {
        prepareToOpen();
        return;
      }
      reset();
    },
    [prepareToOpen, reset],
  );

  useEffect(() => {
    if (isWeb) return () => {};
    if (!isOpen) {
      setIsContentReady(false);
      return () => {};
    }
    const frame = requestAnimationFrame(() => {
      setIsContentReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const handleTriggerPress = useCallback(() => {
    handleOpenChange(!isOpen);
  }, [handleOpenChange, isOpen]);

  // A bounded selection keeps the browser open; one pick dismisses it, like every
  // other single-choice model picker in the app.
  const handleSelect = useCallback(
    (providerId: string, modelId: string) => {
      onToggle(providerId, modelId);
      if (singleSelect) handleOpenChange(false);
    },
    [handleOpenChange, onToggle, singleSelect],
  );

  const triggerStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) =>
      appearance === "button"
        ? [
            styles.buttonTrigger,
            (Boolean(hovered) || isOpen) && styles.buttonTriggerHovered,
            pressed && styles.triggerPressed,
            disabled && styles.triggerDisabled,
          ]
        : [
            styles.trigger,
            (Boolean(hovered) || isOpen) && styles.triggerHovered,
            pressed && styles.triggerPressed,
            disabled && styles.triggerDisabled,
          ],
    [appearance, disabled, isOpen],
  );

  const label =
    triggerLabel ?? (selectedCount > 0 ? `${selectedCount} of ${maxSelections}` : "Choose models");

  return (
    <>
      <ComboboxTrigger
        ref={anchorRef}
        collapsable={false}
        block={block}
        disabled={disabled}
        onPress={handleTriggerPress}
        style={triggerStyle}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      >
        <Text
          style={
            appearance === "button"
              ? [styles.buttonTriggerText, block ? styles.buttonTriggerTextBlock : null]
              : styles.triggerText
          }
          numberOfLines={1}
        >
          {label}
        </Text>
      </ComboboxTrigger>
      <Combobox
        options={EMPTY_OPTIONS}
        value=""
        onSelect={noop}
        open={isOpen}
        onOpenChange={handleOpenChange}
        anchorRef={anchorRef}
        desktopPlacement="bottom-start"
        desktopMinWidth={360}
        desktopLockWidth
        desktopFixedHeight={browser.desktopFixedHeight}
        desktopChildrenScrollEnabled={false}
        header={browser.header}
        mobileChildrenScrollEnabled={!browser.isProviderView || !isNative}
        mobileChildrenContentContainerStyle={styles.mobileContent}
      >
        {isContentReady ? (
          <ModelBrowser
            state={browser}
            onSelect={handleSelect}
            selectedKeys={selectedKeys}
            scrolling={scrolling}
          />
        ) : (
          <View style={styles.loadingState}>
            <ThemedLoadingSpinner size={ICON_SIZE.sm} uniProps={mutedMapping} />
            <Text style={styles.loadingText}>{t("modelSelector.loadingSelector")}</Text>
          </View>
        )}
      </Combobox>
    </>
  );
}

const styles = StyleSheet.create((theme) => {
  // The button trigger reuses the shared button geometry and surfaces, so a
  // combobox trigger that has to read as a button matches a `<Button size="sm">`
  // next to it instead of approximating one.
  const geometry = createControlGeometry(theme);
  return {
    trigger: {
      height: 28,
      minWidth: 0,
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "transparent",
      gap: theme.spacing[1],
      paddingHorizontal: theme.spacing[2],
      borderRadius: theme.borderRadius["2xl"],
    },
    triggerHovered: {
      backgroundColor: theme.colors.surface2,
    },
    triggerPressed: {
      backgroundColor: theme.colors.surface0,
    },
    triggerDisabled: {
      opacity: 0.5,
    },
    triggerText: {
      minWidth: 0,
      flexShrink: 1,
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.base,
      fontWeight: theme.fontWeight.normal,
    },
    buttonTrigger: {
      ...geometry.buttonSm,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.colors.surface3,
      borderWidth: 1,
      borderColor: theme.colors.surface3,
    },
    buttonTriggerHovered: {
      backgroundColor: theme.colors.interactionHighlight,
    },
    buttonTriggerText: {
      minWidth: 0,
      flexShrink: 1,
      color: theme.colors.foreground,
      ...geometry.buttonTextSm,
      fontWeight: theme.fontWeight.normal,
    },
    // A full-width trigger reads as a button, so its label centres like one.
    buttonTriggerTextBlock: { flexGrow: 1, textAlign: "center" },
    mobileContent: {
      paddingHorizontal: 0,
    },
    loadingState: {
      minHeight: 160,
      justifyContent: "center",
      alignItems: "center",
      gap: theme.spacing[2],
    },
    loadingText: {
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.base,
    },
  };
});
