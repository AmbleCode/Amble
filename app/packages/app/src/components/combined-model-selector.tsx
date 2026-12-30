// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Keyboard, Pressable, Text, View, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { AgentProfile, AgentProfilePicker, AgentProfileSeed } from "@/agent-profiles";
import { ComboboxTrigger } from "@/components/ui/combobox-trigger";
import type { ComboboxProps } from "@/components/ui/combobox";
import {
  AdaptiveModalSheet,
  type SheetHeader,
  type SheetKeyboard,
} from "@/components/adaptive-modal-sheet";
import { ToolbarNote } from "@/composer/agent-controls/toolbar-notes";
import { ModelProviderGlyph, useModelBrowser } from "@/components/model-browser";
import { MODEL_BROWSER_KEYBOARD_KEYS } from "@/components/model-browser-view";
import { DesktopModelPicker, type ModelPickerActions } from "@/components/model-browser-panes";
import {
  getSheetSearchFooterStyle,
  handleMobileModelPageKeyDown,
  MobileModelPageView,
  SheetSearchDock,
  useMobileModelPage,
} from "@/components/mobile-model-page";
import { MOBILE_MODEL_PAGE_KEYBOARD_KEYS } from "@/components/mobile-model-page-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useCreateProviderConnection } from "@/features/connections/direct-provider-connections";
import {
  useCompactPickerPage,
  useModelPickerPages,
  type ModelPickerSwitching,
} from "@/features/models/model-picker";
import { RoutingHealthBadge, useRoutingSelectorState } from "@/features/routing/amble-routing";
import { useHostFeature } from "@/runtime/host-features";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { ICON_SIZE } from "@/styles/theme";
import {
  TOOLBAR_GLYPH_SIZES,
  toolbarContentSlot,
  type ToolbarGlyph,
} from "@/components/ui/control-geometry";

import {
  KeyboardToggleClose,
  useKeyboardToggle,
  type KeyboardToggleAction,
} from "@/hooks/use-keyboard-toggle";

const DEFAULT_TRIGGER_DECORATION = { showCaret: true, tooltip: undefined };
function noop() {}
const SHEET_SNAP_POINTS = ["80%", "90%"];
const COMPACT_SHEET_KEYS = ["Escape", ...MOBILE_MODEL_PAGE_KEYBOARD_KEYS] as const;
const PAGE_KEYS = ["Escape", ...MODEL_BROWSER_KEYBOARD_KEYS] as const;

interface CombinedModelSelectorProps extends Omit<ModelPickerSwitching, "onCreateConnection"> {
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  onSelect: (provider: AgentProvider, modelId: string) => void;
  isLoading: boolean;
  profiles?: AgentProfilePicker | null;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  renderTrigger?: (input: {
    selectedModelLabel: string;
    onPress: () => void;
    disabled: boolean;
    isOpen: boolean;
    hovered: boolean;
    pressed: boolean;
  }) => React.ReactNode;
  toggleAction?: KeyboardToggleAction;
  onOpen?: () => void;
  onClose?: () => void;
  onRetryProvider?: (provider: AgentProvider) => void;
  isRetryingProvider?: boolean;
  disabled?: boolean;
  serverId?: string | null;
  desktopPlacement?: ComboboxProps["desktopPlacement"];
  /** Open as soon as it is shown, for a page that exists only to pick a model. */
  defaultOpen?: boolean;
  /**
   * Render the custom trigger as a full-width form field: the outer Pressable
   * becomes a transparent passthrough that stretches its child edge-to-edge and
   * stops painting its own hover/pressed background and rounded corners. The
   * trigger itself owns the field visuals and reads hovered/pressed to show its
   * active state. Without this the trigger stays a content-width toolbar chip
   * (the composer's layout).
   */
  triggerFill?: boolean;
  /** Open on the provider list even when a provider/model is already selected. */
  alwaysShowProviders?: boolean;
  toolbar?: {
    glyph: ToolbarGlyph;
    showCaret: boolean;
    tooltip?: ReactNode;
    /** The toolbar row that takes this control's status note; see `ToolbarWithNotes`. */
    noteHost?: string | null;
  };
}

export function CombinedModelSelector(props: CombinedModelSelectorProps) {
  const isCompact = useIsCompactFormFactor();
  // One frame per form factor: a sheet that drills into providers, or a two-pane popover.
  return isCompact ? (
    <CompactCombinedModelSelector {...props} />
  ) : (
    <DesktopCombinedModelSelector {...props} />
  );
}

function DesktopCombinedModelSelector(props: CombinedModelSelectorProps) {
  const {
    providers,
    selectedProvider,
    selectedModel,
    onSelect,
    profiles = null,
    onApplyProfile,
    onEditProfiles,
    onCreateProfile,
    onEditProfile,
    renderTrigger,
    toggleAction,
    onOpen,
    onClose,
    onRetryProvider,
    isRetryingProvider = false,
    disabled = false,
    serverId = null,
    desktopPlacement,
    triggerFill = false,
    toolbar,
  } = props;
  const anchorRef = useRef<View>(null);
  const [isOpen, setIsOpen] = useState(false);
  const resetRef = useRef<() => void>(noop);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      setIsOpen(open);
      if (open) {
        onOpen?.();
        return;
      }
      resetRef.current();
      onClose?.();
    },
    [onClose, onOpen],
  );
  const handleTriggerPress = useCallback(() => {
    handleOpenChange(!isOpen);
  }, [handleOpenChange, isOpen]);
  const handleClose = useCallback(() => handleOpenChange(false), [handleOpenChange]);
  const { source, routing, labels } = useSelectorSource(props, handleClose);
  resetRef.current = source.browser.reset;
  const actions = useModelSelectorActions({
    onOpenChange: handleOpenChange,
    onSelect,
    onApplyProfile,
    onEditProfiles,
    onCreateProfile,
    onEditProfile,
  });
  const pickerActions: ModelPickerActions = {
    onSelect: actions.handleSelect,
    onApplyProfile: actions.handleApplyProfile,
    onEditProfiles: onEditProfiles ? actions.handleEditProfiles : undefined,
    onCreateProfile: onCreateProfile ? actions.handleCreateProfile : undefined,
    onEditProfile: onEditProfile ? actions.handleEditProfile : undefined,
    onRetryProvider,
    isRetryingProvider,
  };
  const pages = useModelPickerPages(source, pickerActions);

  useDefaultOpen(props.defaultOpen, handleOpenChange);

  useKeyboardToggle({
    action: toggleAction,
    disabled,
    open: isOpen,
    // The search field holds focus for as long as the popover is open.
    searchFocused: isOpen,
    onToggle: handleTriggerPress,
  });

  return (
    <>
      <ModelSelectorTrigger
        anchorRef={anchorRef}
        isOpen={isOpen}
        disabled={disabled}
        onPress={handleTriggerPress}
        labels={labels}
        selectedProvider={selectedProvider}
        serverId={serverId}
        renderTrigger={renderTrigger}
        triggerFill={triggerFill}
        toolbar={toolbar}
      />
      {serverId ? (
        <ToolbarNote host={toolbar?.noteHost}>
          <RoutingHealthBadge state={routing} />
        </ToolbarNote>
      ) : null}
      <DesktopModelPicker
        open={isOpen}
        onOpenChange={handleOpenChange}
        anchorRef={anchorRef}
        desktopPlacement={desktopPlacement}
        providers={providers}
        selectedProvider={selectedProvider}
        selectedModel={selectedModel}
        profiles={profiles}
        serverId={serverId}
        pages={pages}
        {...pickerActions}
        onSelect={pages.select}
        toggleActionId={toggleAction?.id}
      />
    </>
  );
}

function CompactCombinedModelSelector(props: CombinedModelSelectorProps) {
  const {
    selectedProvider,
    selectedModel,
    onSelect,
    profiles = null,
    onApplyProfile,
    onEditProfiles,
    onCreateProfile,
    onEditProfile,
    renderTrigger,
    toggleAction,
    onOpen,
    onClose,
    onRetryProvider,
    isRetryingProvider = false,
    disabled = false,
    serverId = null,
    triggerFill = false,
    alwaysShowProviders = false,
    toolbar,
  } = props;
  const { t } = useTranslation();
  const anchorRef = useRef<View>(null);
  const [isOpen, setIsOpen] = useState(false);
  const closeRef = useRef<() => void>(noop);
  const handleClose = useCallback(() => closeRef.current(), []);
  const { source, routing, labels } = useSelectorSource(props, handleClose);

  const openChangeRef = useRef<(open: boolean) => void>(noop);
  const handleOpenChange = useCallback((open: boolean) => openChangeRef.current(open), []);
  const actions = useModelSelectorActions({
    onOpenChange: handleOpenChange,
    onSelect,
    onApplyProfile,
    onEditProfiles,
    onCreateProfile,
    onEditProfile,
  });
  const pageActions = useMemo<ModelPickerActions>(
    () => ({
      onSelect: actions.handleSelect,
      onApplyProfile: actions.handleApplyProfile,
      onEditProfiles: onEditProfiles ? actions.handleEditProfiles : undefined,
      onCreateProfile: onCreateProfile ? actions.handleCreateProfile : undefined,
      onEditProfile: onEditProfile ? actions.handleEditProfile : undefined,
      onRetryProvider,
      isRetryingProvider,
    }),
    [actions, isRetryingProvider, onCreateProfile, onEditProfile, onEditProfiles, onRetryProvider],
  );
  const pages = useModelPickerPages(source, pageActions);
  const compact = useCompactPickerPage(pages, profiles !== null);
  const pickerActions = useMemo<ModelPickerActions>(
    () => ({ ...pageActions, onSelect: pages.select }),
    [pageActions, pages.select],
  );
  const page = useMobileModelPage({
    providers: pages.entries,
    searchProviders: pages.searchProviders,
    selectedEntryId: pages.selectedEntryId,
    profiles: profiles?.rows ?? null,
    canCreateProfile: Boolean(onEditProfiles),
    selectedProvider: pages.selectedProvider,
    selectedModel,
  });
  const { reset, clearQuery } = page;

  openChangeRef.current = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      reset();
      if (alwaysShowProviders) compact.reset();
      else compact.openSelection();
      onOpen?.();
      return;
    }
    Keyboard.dismiss();
    compact.reset();
    source.browser.reset();
    onClose?.();
  };
  closeRef.current = () => handleOpenChange(false);
  const handleTriggerPress = useCallback(() => {
    handleOpenChange(!isOpen);
  }, [handleOpenChange, isOpen]);

  useDefaultOpen(props.defaultOpen, handleOpenChange);

  useKeyboardToggle({
    action: toggleAction,
    disabled,
    open: isOpen,
    searchFocused: source.browser.isSearchFocused,
    onToggle: handleTriggerPress,
  });

  // Escape clears the search first, then closes the sheet; arrows and Enter pick rows.
  const query = page.query;
  const pageOpen = compact.entryId !== null;
  const { handleKey } = pages;
  const keyboard = useMemo<SheetKeyboard>(
    () => ({
      keys: pageOpen ? PAGE_KEYS : COMPACT_SHEET_KEYS,
      onKeyDown: (event) => {
        if (pageOpen) return handleKey(event);
        if (event.key !== "Escape") {
          return handleMobileModelPageKeyDown(page, event, pickerActions);
        }
        if (query.trim().length === 0) return false;
        clearQuery();
        return true;
      },
    }),
    [clearQuery, handleKey, page, pageOpen, pickerActions, query],
  );
  const { header: pageHeader } = pages;
  const header = useMemo<SheetHeader>(
    () =>
      compact.entryId
        ? pageHeader(compact.entryId, compact.close)
        : { title: t("modelSelector.selectModel") },
    [compact.close, compact.entryId, pageHeader, t],
  );
  const footer = useMemo(() => {
    if (pageOpen) return null;
    let placeholder = t("modelSelector.searchPlaceholder");
    if (profiles && profiles.rows.length > 0) {
      placeholder = t("modelSelector.searchModelsAndProfilesPlaceholder");
    } else if (pages.entries.length > 1) {
      placeholder = t("modelSelector.searchAllPlaceholder");
    }
    return (
      <SheetSearchDock
        query={page.query}
        searchKey={page.searchKey}
        onChangeText={page.setQuery}
        placeholder={placeholder}
        testID="model-search-all-input"
      />
    );
  }, [page.query, page.searchKey, page.setQuery, pageOpen, pages.entries.length, profiles, t]);

  return (
    <>
      <ModelSelectorTrigger
        anchorRef={anchorRef}
        isOpen={isOpen}
        disabled={disabled}
        onPress={handleTriggerPress}
        labels={labels}
        selectedProvider={selectedProvider}
        serverId={serverId}
        renderTrigger={renderTrigger}
        triggerFill={triggerFill}
        toolbar={toolbar}
      />
      {serverId ? (
        <ToolbarNote host={toolbar?.noteHost}>
          <RoutingHealthBadge state={routing} />
        </ToolbarNote>
      ) : null}
      <AdaptiveModalSheet
        header={header}
        visible={isOpen}
        onClose={handleClose}
        snapPoints={SHEET_SNAP_POINTS}
        desktopHeight="80%"
        scrollable={false}
        footer={footer}
        footerContainerStyle={getSheetSearchFooterStyle()}
        keyboard={keyboard}
        contentStyle={styles.sheetBody}
        testID="model-selector-sheet"
      >
        <KeyboardToggleClose actionId={toggleAction?.id} onClose={handleClose} />
        <MobileModelPageView
          page={page}
          selectedProvider={pages.selectedProvider}
          selectedModel={selectedModel}
          serverId={serverId}
          profiles={profiles?.rows ?? null}
          actions={pickerActions}
          compact={compact}
        />
      </AdaptiveModalSheet>
    </>
  );
}

function useDefaultOpen(defaultOpen: boolean | undefined, open: (open: boolean) => void): void {
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (defaultOpen) openRef.current(true);
  }, [defaultOpen]);
}

/**
 * The selection both frames show: the browser behind Amble's pages, the label with its automatic
 * connection or route, and adding a connection.
 */
function useSelectorSource(props: CombinedModelSelectorProps, close: () => void) {
  const {
    providers,
    selectedProvider,
    selectedModel,
    isLoading,
    profiles = null,
    serverId = null,
    alwaysShowProviders = false,
    autoKeyFailover,
    keyOrder,
    keySelection,
  } = props;
  const includeApiKeys = useHostFeature(serverId, "providerConnectionSwitching");
  const browser = useModelBrowser({
    includeApiKeys,
    providers,
    autoKeyFailover,
    keyOrder,
    keySelection,
    selectedProvider,
    selectedModel,
    isLoading,
    profiles,
    serverId,
    alwaysShowProviders,
  });
  const routing = useRoutingSelectorState(serverId, selectedProvider, browser.triggerLabel);
  const onCreateConnection = useCreateProviderConnection(serverId, close);
  const source = {
    browser,
    autoKeyFailover,
    onAutoKeyFailoverChange: props.onAutoKeyFailoverChange,
    keyOrder,
    keySelection,
    keyOrderScope: props.keyOrderScope,
    onKeyOrderChange: props.onKeyOrderChange,
    onKeySelectionChange: props.onKeySelectionChange,
    onCreateConnection,
  };
  return {
    source,
    routing,
    labels: { selectedModelLabel: routing.label, triggerLabel: routing.label },
  };
}

/**
 * Every pick resolves the selector and closes it. A 1-tap `+` saves the profile, selects its model
 * immediately, and closes the picker; useAgentProfileEditor surfaces a toast with Edit and Undo.
 */
function useModelSelectorActions({
  onOpenChange,
  onSelect,
  onApplyProfile,
  onEditProfiles,
  onCreateProfile,
  onEditProfile,
}: Pick<
  CombinedModelSelectorProps,
  "onSelect" | "onApplyProfile" | "onEditProfiles" | "onCreateProfile" | "onEditProfile"
> & { onOpenChange: (open: boolean) => void }) {
  const handleSelect = useCallback(
    (provider: string, modelId: string) => {
      onSelect(provider, modelId);
      onOpenChange(false);
    },
    [onOpenChange, onSelect],
  );
  const handleApplyProfile = useCallback(
    (profileId: string) => {
      onApplyProfile?.(profileId);
      onOpenChange(false);
    },
    [onApplyProfile, onOpenChange],
  );
  const handleEditProfiles = useCallback(() => {
    onOpenChange(false);
    onEditProfiles?.();
  }, [onEditProfiles, onOpenChange]);
  const handleCreateProfile = useCallback(
    (seed: AgentProfileSeed) => {
      if (seed.modelId) {
        onSelect(seed.provider, seed.modelId);
      }
      onOpenChange(false);
      void onCreateProfile?.(seed);
    },
    [onCreateProfile, onOpenChange, onSelect],
  );
  const handleEditProfile = useCallback(
    (profileId: string) => {
      onOpenChange(false);
      onEditProfile?.(profileId);
    },
    [onEditProfile, onOpenChange],
  );
  return {
    handleSelect,
    handleApplyProfile,
    handleEditProfiles,
    handleCreateProfile,
    handleEditProfile,
  };
}

function ModelSelectorTrigger({
  anchorRef,
  isOpen,
  disabled,
  onPress,
  labels,
  selectedProvider,
  serverId,
  renderTrigger,
  triggerFill,
  toolbar,
}: {
  anchorRef: RefObject<View | null>;
  isOpen: boolean;
  disabled: boolean;
  onPress: () => void;
  labels: { selectedModelLabel: string; triggerLabel: string };
  selectedProvider: string;
  serverId: string | null;
  renderTrigger: CombinedModelSelectorProps["renderTrigger"];
  triggerFill: boolean;
  toolbar: CombinedModelSelectorProps["toolbar"];
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const touchToolbar = Boolean(toolbar) && isCompact;
  const triggerStyle = useCallback(
    ({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => {
      if (triggerFill) {
        return [
          styles.trigger,
          styles.customTriggerWrapper,
          styles.triggerFill,
          disabled && styles.triggerDisabled,
        ];
      }
      return [
        styles.trigger,
        touchToolbar && styles.touchToolbarTrigger,
        Boolean(hovered) && styles.triggerHovered,
        (pressed || isOpen) && styles.triggerPressed,
        disabled && styles.triggerDisabled,
        renderTrigger ? styles.customTriggerWrapper : null,
      ];
    },
    [disabled, isOpen, renderTrigger, touchToolbar, triggerFill],
  );
  const accessibilityLabel = t("modelSelector.selectedModel", {
    model: labels.selectedModelLabel,
  });
  const { showCaret, tooltip } = toolbar ?? DEFAULT_TRIGGER_DECORATION;

  if (renderTrigger) {
    return (
      <Pressable
        ref={anchorRef}
        collapsable={false}
        disabled={disabled}
        onPress={onPress}
        style={triggerStyle}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID="combined-model-selector"
      >
        {({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) =>
          renderTrigger({
            selectedModelLabel: labels.triggerLabel,
            onPress,
            disabled,
            isOpen,
            hovered: Boolean(hovered),
            pressed,
          })
        }
      </Pressable>
    );
  }
  return (
    <ComboboxTrigger
      ref={anchorRef}
      collapsable={false}
      disabled={disabled}
      onPress={onPress}
      style={triggerStyle}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID="combined-model-selector"
      chevron={showCaret === false ? null : undefined}
      tooltip={tooltip}
    >
      {selectedProvider.trim().length > 0 ? (
        <View style={toolbar ? styles.toolbarGlyph : styles.glyph}>
          <ModelProviderGlyph
            provider={selectedProvider}
            serverId={serverId}
            size={toolbar?.glyph.size ?? ICON_SIZE.md}
            strokeWidth={toolbar?.glyph.strokeWidth}
            tone={toolbar?.glyph.tone}
          />
        </View>
      ) : null}
      <Text style={styles.triggerText} numberOfLines={1} ellipsizeMode="tail">
        {labels.triggerLabel}
      </Text>
    </ComboboxTrigger>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheetBody: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    gap: 0,
  },
  trigger: {
    minWidth: 0,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "transparent",
    gap: theme.spacing[1],
    ...toolbarContentSlot(),
    borderRadius: theme.borderRadius.full,
  },
  triggerHovered: {
    backgroundColor: theme.colors.surface2,
  },
  touchToolbarTrigger: {
    minWidth: 44,
    minHeight: 44,
  },
  glyph: {
    width: ICON_SIZE.md,
    height: ICON_SIZE.md,
    flexShrink: 0,
  },
  toolbarGlyph: {
    width: TOOLBAR_GLYPH_SIZES.label,
    height: TOOLBAR_GLYPH_SIZES.label,
    flexShrink: 0,
  },
  triggerPressed: {
    backgroundColor: theme.colors.surface2,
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
  // A custom trigger, such as a form field, owns its own box: none of the toolbar slot applies.
  customTriggerWrapper: {
    paddingHorizontal: 0,
    paddingVertical: 0,
    height: "auto",
  },
  triggerFill: {
    alignSelf: "stretch",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "stretch",
    backgroundColor: "transparent",
    borderRadius: 0,
  },
}));
