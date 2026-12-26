// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { AmbleRoutingSettingsAction, RoutingPickerView } from "@/features/routing/amble-routing";
import { connectionUsageLabel } from "@/usage/connection-usage";
import { modelCatalogueLabel } from "@/provider-selection/model-catalogue-label";
import {
  selectAutomaticKeys,
  type AutomaticKeySelection,
} from "@getpaseo/protocol/automatic-key-selection";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  FlatList,
  Pressable,
  ScrollView,
  Text,
  View,
  type AccessibilityActionEvent,
  type FocusEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  FlatList as SheetFlatList,
  ScrollView as SheetScrollView,
} from "@/components/ui/scroll-view";
import {
  IndependentScrollBoundary,
  useIndependentScrollGesture,
} from "@/components/ui/independent-scroll-boundary";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import AlertTriangle from "lucide-react-native/icons/triangle-alert";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Monitor from "lucide-react-native/icons/monitor";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import Settings from "lucide-react-native/icons/settings";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import { distinctSwitchingProviders } from "@getpaseo/protocol/provider-switching";
import { orderAutomaticKeys } from "@getpaseo/protocol/agent-labels";
import {
  AutomaticKeyOrder,
  automaticKeySource,
  buildAutomaticKeyProviders,
  modelSwitchingSource as providerSwitchingSource,
  prepareAutomaticConnections,
  useConnectionModelSelect,
} from "@/features/connections/direct-provider-connections/automatic";
import {
  AgentProfileGlyph,
  type AgentProfile,
  type AgentProfilePicker,
  type AgentProfilePickerRow as AgentProfilePickerRowModel,
  type AgentProfileSeed,
} from "@/agent-profiles";
import { SheetHeaderIconButton, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useProviderIcon } from "@/components/provider-icons";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import { useHosts } from "@/runtime/host-runtime";
import { isNative } from "@/constants/platform";
import { usesDesktopPopoverSpacing } from "@/constants/presentation";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";
import {
  hasSoftwareKeyboard,
  useHardwareKeyboardPresent,
  type KeyboardInputEvent,
} from "@/keyboard";
import {
  buildProviderQualifiedDescription,
  buildSelectedTriggerLabel,
  filterAndRankModelRows,
  getAllProviderModelRows,
  getProviderModelRows,
  resolveSelectedModelLabel,
  type ProviderSelectionModelRow,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { useProviderSettingsStore } from "@/stores/provider-settings-store";
import { useCurrentOverlayLayer } from "@/lib/overlay-root";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import {
  filterAndRankProfileRows,
  groupProfilesByProviderModel,
  resolveInitialModelBrowserView,
  resolveModelBrowserAllView,
  type ModelBrowserView,
} from "@/components/model-browser-view";
import {
  focusCameFromKeyboard,
  focusedModelBrowserControlOwnsEnter,
} from "@/components/model-browser-focus";
import {
  MODEL_BROWSER_CREATE_PROFILE_KEY,
  MODEL_BROWSER_KEYBOARD_KEYS,
  modelBrowserModelKey,
  modelBrowserProfileKey,
  modelBrowserProviderKey,
  resolveActiveModelBrowserKey,
  resolveModelBrowserKeyCommand,
  type ModelBrowserNavItem,
} from "@/components/model-browser-view";
import {
  useInitialFlatListScroll,
  useRevealActiveFlatListRow,
  useRevealActiveItem,
} from "@/components/ui/scroll-reveal";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import type { SheetKeyboard } from "@/components/adaptive-modal-sheet";
import {
  PROVIDER_FAMILIES,
  directKeyGroupLabel,
  familySourceRank,
  groupBrowserProviders,
  providerConnectionSource,
  providerFamily,
  viewHeaderProvider,
  viewHeaderTitle,
  viewSearchKey,
} from "@/features/connections/direct-provider-connections";

const DESKTOP_PROVIDER_VIEW_MIN_HEIGHT = 220;
const DESKTOP_PROVIDER_VIEW_MAX_HEIGHT = 400;
const DESKTOP_PROVIDER_VIEW_BASE_HEIGHT = 80;
const DESKTOP_MODEL_ROW_HEIGHT = 40;
/** Rows a picker page shows at least, used to open it with the selected model in view. */
const PAGE_VISIBLE_ROW_COUNT = 6;

/** Fixed picker row heights so virtualized lists can mount directly at the selected row via `getItemLayout`. */
export const MODEL_PICKER_ROW_HEIGHT = usesDesktopPopoverSpacing ? 36 : 44;
export const MODEL_PICKER_HEADING_HEIGHT = 32;
const EMPTY_KEY_ORDER: string[] = [];

const ThemedAlertTriangle = withUnistyles(AlertTriangle);
const ThemedCheck = withUnistyles(Check);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedPencil = withUnistyles(Pencil);
const ThemedPlus = withUnistyles(Plus);
const ThemedSearch = withUnistyles(Search);

function ProviderSettingsAction({
  label,
  provider,
  serverId,
}: {
  label: string;
  provider: string;
  serverId: string | null;
}) {
  const overlayParentLayer = useCurrentOverlayLayer();
  const handlePress = useCallback(() => {
    if (!serverId) return;
    useProviderSettingsStore.getState().open({ serverId, provider, overlayParentLayer });
  }, [overlayParentLayer, provider, serverId]);

  return (
    <SheetHeaderIconButton
      icon={Settings}
      label={label}
      onPress={handlePress}
      disabled={!serverId}
      testID={`selector-header-settings-${provider}`}
    />
  );
}

/**
 * An icon button that explains itself in a tooltip on desktop hover. Tooltips
 * need a hovering pointer, so a touch screen renders the shared gesture-aware pressable
 * instead of a plain Pressable: inside the model list's independent scroll
 * viewport (Android, wide windows) the native scroll gesture cancels a plain
 * Pressable's touches and the button would never fire.
 */
function IconActionButton({
  accessibilityLabel,
  testID,
  onPress,
  style,
  children,
}: {
  accessibilityLabel: string;
  testID: string;
  onPress: () => void;
  style?:
    | StyleProp<ViewStyle>
    | ((state: PressableStateCallbackType & { hovered?: boolean }) => StyleProp<ViewStyle>);
  children: React.ReactNode;
}) {
  const { finePointer } = usePointerCapabilities();
  if (!finePointer) {
    return (
      <ModelBrowserPressable
        onPress={onPress}
        hitSlop={8}
        style={style}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      >
        {children}
      </ModelBrowserPressable>
    );
  }
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Pressable
          onPress={onPress}
          hitSlop={8}
          style={style}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          testID={testID}
        >
          {children}
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="top" align="center" offset={8}>
        <Text style={styles.tooltipText}>{accessibilityLabel}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function AgentProfilesEditAction({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <IconActionButton
      onPress={onPress}
      style={iconButtonStyle}
      accessibilityLabel={t("modelSelector.editProfilesLabel")}
      testID="model-profiles-edit"
    >
      <ThemedPencil size={ICON_SIZE.xs} uniProps={foregroundExtraMutedMapping} />
    </IconActionButton>
  );
}

const ROW_DATASET = { modelBrowserRow: "true" };
const ACTIVE_ROW_DATASET = { modelBrowserRow: "true", active: "true" };

interface ModelBrowserNavContextValue {
  activeKey: string | null;
  onActivateKey: (key: string) => void;
  activeItemRef?: RefObject<View | null>;
  onActiveLayout?: () => void;
  /** Position of the active row in the keyboard order, and a key that changes with that order. */
  activeNavIndex: number;
  listKey: string;
  /** Scroll to the active row only after keyboard navigation, never on first open. */
  shouldReveal: boolean;
}

const ModelBrowserNavContext = createContext<ModelBrowserNavContextValue>({
  activeKey: null,
  onActivateKey: () => {},
  activeNavIndex: -1,
  listKey: "",
  shouldReveal: false,
});

const foregroundMutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const foregroundExtraMutedMapping = (theme: Theme) => ({
  color: theme.colors.foregroundExtraMuted,
});

interface ModelBrowserInput {
  providers: ProviderSelectorProvider[];
  autoKeyFailover?: boolean;
  keyOrder?: string[];
  keySelection?: AutomaticKeySelection | null;
  includeApiKeys?: boolean;
  selectedProvider: string;
  selectedModel: string;
  isLoading: boolean;
  autoFocusSearch?: boolean;
  /** Multi-select flows can require provider choice even when only one source is eligible. */
  alwaysShowProviders?: boolean;
  /** Pinned above the provider list on the root view. `null` hides the section. */
  profiles?: AgentProfilePicker | null;
  serverId?: string | null;
}

export interface ModelBrowserState {
  serverId: string | null;
  includeApiKeys: boolean;
  providers: ProviderSelectorProvider[];
  keyOrder: string[];
  keySelection?: AutomaticKeySelection | null;
  selectedProvider: string;
  selectedModel: string;
  profiles: AgentProfilePicker | null;
  view: ModelBrowserView;
  searchQuery: string;
  isSearchFocused: boolean;
  header: SheetHeader;
  selectedModelLabel: string;
  triggerLabel: string;
  desktopFixedHeight: number | undefined;
  isProviderView: boolean;
  prepareToOpen: () => void;
  keyboard: SheetKeyboard;
  explicitActiveKey: string | null;
  preferredActiveKey: string | null;
  setActiveKey: (key: string | null) => void;
  focusSearchInput: () => void;
  registerKeyboardHandler: (handler: ((event: KeyboardInputEvent) => boolean) | null) => void;
  showAll: (fromProviderId?: string) => void;
  reset: () => void;
  drillDown: (providerId: string, providerLabel: string) => void;
}

interface ModelBrowserProps {
  onCreateConnection?: () => void;
  keyOrderScope?: "conversation" | "device";
  state: ModelBrowserState;
  onSelect: (provider: string, modelId: string) => void;
  autoKeyFailover?: boolean;
  onAutoKeyFailoverChange?: (enabled: boolean) => void | Promise<void>;
  keyOrder?: string[];
  keySelection?: AutomaticKeySelection | null;
  onKeyOrderChange?: (ids: string[]) => void | Promise<void>;
  onKeySelectionChange?: (source: string, ids: string[]) => void | Promise<void>;
  /**
   * Multi-select browsers mark every selected row by `favoriteKey` instead of
   * comparing single `selectedProvider`/`selectedModel` values.
   */
  selectedKeys?: ReadonlySet<string>;
  /** Applying a profile resolves the pick and dismisses, exactly like a model row. */
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  onRetryProvider?: (provider: AgentProvider) => void;
  isRetryingProvider?: boolean;
  scrolling?: "sheet" | "independent";
  /** Empty focused search shows all model rows instead of the browse root. */
  searchAllOnFocus?: boolean;
  /** Replaces provider rows only while the all-provider search is empty. */
  rootBrowseContent?: React.ReactNode;
  /** Hide the pinned Profiles section while still using rows for model matching. */
  showProfilesSection?: boolean;
}

interface ModelBrowserContentProps extends Omit<ModelBrowserProps, "state" | "scrolling"> {
  serverId: string | null;
  view: ModelBrowserView;
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  searchQuery: string;
  isSearchFocused: boolean;
  profiles: AgentProfilePicker | null;
  explicitActiveKey: string | null;
  preferredActiveKey: string | null;
  onActivateKey: (key: string | null) => void;
  onFocusSearchInput: () => void;
  registerKeyboardHandler: (handler: ((event: KeyboardInputEvent) => boolean) | null) => void;
  onShowAll: (fromProviderId?: string) => void;
  onDrillDown: (providerId: string, providerLabel: string) => void;
  scrolling: "sheet" | "independent";
  searchAllOnFocus: boolean;
  rootBrowseContent?: React.ReactNode;
}

type ProviderGlyphTone = "muted" | "foreground";

export function ModelProviderGlyph({
  provider,
  serverId,
  sourceServerId,
  size,
  strokeWidth,
  tone = "muted",
}: {
  provider: string;
  serverId: string | null;
  sourceServerId?: string;
  size: number;
  strokeWidth?: number;
  tone?: ProviderGlyphTone;
}) {
  const hosts = useHosts();
  const source = sourceServerId
    ? hosts.find((host) => host.serverId === sourceServerId)
    : undefined;
  const ProviderIcon = useProviderIcon(provider, serverId);
  const Icon = sourceServerId ? resolveHostPlatformIcon(source?.platform, Monitor) : ProviderIcon;
  const color =
    tone === "foreground" ? styles.providerIconForeground.color : styles.providerIconMuted.color;
  return <Icon size={size} strokeWidth={strokeWidth} color={color} />;
}

function iconButtonStyle({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) {
  return [
    styles.rowIconButton,
    Boolean(hovered) && styles.rowIconButtonHovered,
    pressed && styles.rowIconButtonPressed,
  ];
}

function countModelsInView(view: ModelBrowserView, providers: ProviderSelectorProvider[]): number {
  if (view.kind === "all") {
    return getAllProviderModelRows(providers).length;
  }
  if (view.kind === "family") {
    const sources = new Set(
      providers
        .map((entry) => providerConnectionSource(entry))
        .filter(
          (sourceId): sourceId is string =>
            !!sourceId && providerFamily(sourceId)?.id === view.familyId,
        ),
    );
    return sources.size;
  }
  if (view.kind === "keys") {
    return providers.filter((entry) => providerConnectionSource(entry) === view.sourceId).length;
  }
  const provider = providers.find((entry) => entry.id === view.providerId);
  const modelCount =
    provider?.modelSelection.kind === "models" ? getProviderModelRows(provider).length : 0;
  const automaticSource = automaticKeySource(view.providerId);
  return automaticSource
    ? modelCount +
        providers.filter((entry) => providerSwitchingSource(entry) === automaticSource).length +
        2
    : modelCount;
}

function resolveDesktopFixedHeight(
  view: ModelBrowserView,
  providers: ProviderSelectorProvider[],
): number {
  const modelCount = countModelsInView(view, providers);
  return Math.min(
    Math.max(
      DESKTOP_PROVIDER_VIEW_MIN_HEIGHT,
      DESKTOP_PROVIDER_VIEW_BASE_HEIGHT + modelCount * DESKTOP_MODEL_ROW_HEIGHT,
    ),
    DESKTOP_PROVIDER_VIEW_MAX_HEIGHT,
  );
}

/** The selected model's full label and the shorter one a trigger shows. */
export function useSelectedModelLabels({
  providers,
  selectedProvider,
  selectedModel,
  isLoading,
}: {
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  isLoading: boolean;
}): { selectedModelLabel: string; triggerLabel: string } {
  const { t } = useTranslation();
  const selectedModelLabel = useMemo(
    () => resolveSelectedModelLabel({ providers, selectedProvider, selectedModel, isLoading }),
    [isLoading, providers, selectedModel, selectedProvider],
  );
  const triggerLabel = useMemo(() => {
    const isPlaceholder =
      selectedModelLabel === t("modelSelector.loading") ||
      selectedModelLabel === t("modelSelector.selectModel");
    return isPlaceholder ? selectedModelLabel : buildSelectedTriggerLabel(selectedModelLabel);
  }, [selectedModelLabel, t]);
  return { selectedModelLabel, triggerLabel };
}

export function useModelBrowser({
  providers: originalProviders,
  autoKeyFailover,
  keyOrder = EMPTY_KEY_ORDER,
  keySelection: savedKeySelection,
  includeApiKeys = false,
  selectedProvider,
  selectedModel,
  isLoading,
  autoFocusSearch = !hasSoftwareKeyboard,
  alwaysShowProviders = false,
  profiles = null,
  serverId = null,
}: ModelBrowserInput): ModelBrowserState {
  const { t } = useTranslation();
  const connections = useMemo(
    () =>
      includeApiKeys
        ? prepareAutomaticConnections(originalProviders, savedKeySelection, selectedProvider)
        : { providers: originalProviders, selection: savedKeySelection },
    [includeApiKeys, originalProviders, savedKeySelection, selectedProvider],
  );
  const sourceProviders = connections.providers;
  const keySelection = connections.selection;
  const automaticLabel = t("modelSelector.automaticKeySwitching");
  const automaticAccountLabel = t(
    includeApiKeys
      ? "modelSelector.automaticConnectionSwitching"
      : "modelSelector.automaticAccountSwitching",
  );
  const providers = useMemo(
    () =>
      autoKeyFailover === undefined
        ? sourceProviders
        : [
            ...sourceProviders,
            ...buildAutomaticKeyProviders(
              sourceProviders,
              keyOrder,
              automaticLabel,
              automaticAccountLabel,
              keySelection,
            ),
          ],
    [
      autoKeyFailover,
      keyOrder,
      keySelection,
      sourceProviders,
      automaticLabel,
      automaticAccountLabel,
    ],
  );
  const selectedConnection = sourceProviders.find((entry) => entry.id === selectedProvider);
  const automaticProvider = autoKeyFailover && providerSwitchingSource(selectedConnection);
  const selectedAutomaticProvider = automaticProvider
    ? providers.find((entry) => automaticKeySource(entry.id) === automaticProvider)
    : undefined;
  const [view, setView] = useState<ModelBrowserView>({ kind: "all" });
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchResetKey, bumpSearchResetKey] = useReducer((key: number) => key + 1, 0);
  const [explicitActiveKey, setExplicitActiveKey] = useState<string | null>(null);
  const [preferredActiveKey, setPreferredActiveKey] = useState<string | null>(null);
  const searchInputRef = useRef<EditingTextInputHandle | null>(null);
  const keyboardHandlerRef = useRef<((event: KeyboardInputEvent) => boolean) | null>(null);
  const focusSearchInput = useCallback(() => {
    if (!autoFocusSearch) return;
    searchInputRef.current?.focus();
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  }, [autoFocusSearch]);
  const hasProfiles = (profiles?.rows.length ?? 0) > 0;

  const initialView = useMemo(() => {
    if (selectedAutomaticProvider)
      return {
        kind: "provider",
        providerId: selectedAutomaticProvider.id,
        providerLabel: selectedAutomaticProvider.label,
      } as const;
    if (alwaysShowProviders) return { kind: "all" } as const;
    return resolveInitialModelBrowserView({
      providers,
      selectedProvider,
      selectedModel,
      hasProfiles,
    });
  }, [
    alwaysShowProviders,
    hasProfiles,
    providers,
    selectedModel,
    selectedProvider,
    selectedAutomaticProvider,
  ]);

  const prepareToOpen = useCallback(() => {
    setView(initialView);
    setExplicitActiveKey(null);
    setPreferredActiveKey(null);
    focusSearchInput();
  }, [focusSearchInput, initialView]);

  const reset = useCallback(() => {
    setSearchQuery("");
    setIsSearchFocused(false);
    setExplicitActiveKey(null);
    setPreferredActiveKey(null);
    bumpSearchResetKey();
  }, []);

  const showAll = useCallback(
    (fromProviderId?: string) => {
      setView({ kind: "all" });
      reset();
      setPreferredActiveKey(fromProviderId ? modelBrowserProviderKey(fromProviderId) : null);
      focusSearchInput();
    },
    [focusSearchInput, reset],
  );

  const drillDown = useCallback(
    (providerId: string, providerLabel: string) => {
      if (providerId.startsWith("provider-family:")) {
        setView({
          kind: "family",
          familyId: providerId.slice("provider-family:".length),
          familyLabel: providerLabel,
        });
        reset();
        focusSearchInput();
        return;
      }
      const keySource = providerId.startsWith("direct-key-source:")
        ? providerId.slice("direct-key-source:".length)
        : null;
      setView(
        keySource
          ? { kind: "keys", sourceId: keySource, sourceLabel: providerLabel }
          : { kind: "provider", providerId, providerLabel },
      );
      reset();
      focusSearchInput();
    },
    [focusSearchInput, reset],
  );

  const handleSearchQueryChange = useCallback((value: string) => {
    setSearchQuery(value);
    setExplicitActiveKey(null);
    setPreferredActiveKey(null);
  }, []);

  const setActiveKey = useCallback((key: string | null) => {
    setExplicitActiveKey(key);
    setPreferredActiveKey(null);
  }, []);

  const registerKeyboardHandler = useCallback(
    (handler: ((event: KeyboardInputEvent) => boolean) | null) => {
      keyboardHandlerRef.current = handler;
    },
    [],
  );

  const keyboard = useMemo<SheetKeyboard>(
    () => ({
      keys: MODEL_BROWSER_KEYBOARD_KEYS,
      onKeyDown: (event) => keyboardHandlerRef.current?.(event) ?? false,
    }),
    [],
  );

  const singleProviderView = sourceProviders.length === 1 && !alwaysShowProviders;
  const viewProvider = useMemo(
    () =>
      view.kind === "provider"
        ? providers.find((provider) => provider.id === view.providerId)
        : undefined,
    [providers, view],
  );
  // An automatic key source has no settings surface to open from its provider sheet.
  const providerViewIsManaged = Boolean(
    view.kind === "provider" && automaticKeySource(view.providerId),
  );
  const header = useMemo<SheetHeader>(() => {
    if (view.kind === "all") {
      return {
        title: t("modelSelector.title"),
        search: {
          onChange: handleSearchQueryChange,
          onFocus: () => setIsSearchFocused(true),
          onBlur: () => setIsSearchFocused(false),
          resetKey: `all:${searchResetKey}`,
          placeholder: t("modelSelector.searchAllPlaceholder"),
          autoFocus: autoFocusSearch,
          inputRef: searchInputRef,
          testID: "model-search-all-input",
        },
      };
    }
    return {
      title: viewHeaderTitle(view),
      leading: (
        <ModelProviderGlyph
          provider={viewHeaderProvider(view, viewProvider)}
          serverId={viewProvider?.iconServerId ?? serverId}
          sourceServerId={viewProvider?.iconSourceServerId}
          size={ICON_SIZE.md}
          tone="foreground"
        />
      ),
      back: singleProviderView
        ? undefined
        : {
            onPress:
              view.kind === "provider" &&
              viewProvider &&
              providerConnectionSource(viewProvider) &&
              providers.filter(
                (entry) =>
                  providerConnectionSource(entry) === providerConnectionSource(viewProvider),
              ).length > 1
                ? () => {
                    setView({
                      kind: "keys",
                      sourceId: providerConnectionSource(viewProvider)!,
                      sourceLabel:
                        providers
                          .find((entry) => entry.id === providerConnectionSource(viewProvider))
                          ?.label.replace(/ CLI$/, "") ??
                        directKeyGroupLabel(providerConnectionSource(viewProvider)!),
                    });
                    reset();
                  }
                : () => showAll(view.kind === "provider" ? view.providerId : undefined),
          },
      actions:
        view.kind === "keys" || view.kind === "family" || providerViewIsManaged ? undefined : (
          <View style={styles.headerActionRow}>
            <ProviderSettingsAction
              serverId={serverId}
              provider={view.kind === "provider" ? view.providerId : ""}
              label={t("modelSelector.openProviderSettings", {
                provider: view.kind === "provider" ? view.providerLabel : "",
              })}
            />
          </View>
        ),
      search: {
        onChange: handleSearchQueryChange,
        onFocus: () => setIsSearchFocused(true),
        onBlur: () => setIsSearchFocused(false),
        resetKey: `${viewSearchKey(view)}:${searchResetKey}`,
        placeholder: t(resolveProviderSearchPlaceholder(view)),
        autoFocus: autoFocusSearch,
        inputRef: searchInputRef,
        testID: "model-search-input",
      },
    };
  }, [
    autoFocusSearch,
    handleSearchQueryChange,
    providerViewIsManaged,
    providers,
    reset,
    searchResetKey,
    serverId,
    singleProviderView,
    showAll,
    t,
    view,
    viewProvider,
  ]);

  const { selectedModelLabel, triggerLabel: modelTriggerLabel } = useSelectedModelLabels({
    providers,
    selectedProvider,
    selectedModel,
    isLoading,
  });

  // The live provider owns the current connection. Pool membership/catalog
  // changes may remove the synthetic automatic row without changing that provider.
  const keyLabel = selectedConnection?.label;
  const triggerLabel =
    automaticProvider && keyLabel
      ? `${t("modelSelector.automaticKeysShort")} · ${keyLabel} · ${modelTriggerLabel}`
      : modelTriggerLabel;

  const desktopFixedHeight = useMemo(
    () => resolveDesktopFixedHeight(view, providers),
    [providers, view],
  );

  return {
    serverId,
    includeApiKeys,
    providers,
    keyOrder,
    keySelection,
    selectedProvider,
    selectedModel,
    profiles,
    view,
    searchQuery,
    isSearchFocused,
    header,
    keyboard,
    selectedModelLabel,
    triggerLabel,
    desktopFixedHeight,
    isProviderView: view.kind === "provider",
    explicitActiveKey,
    preferredActiveKey,
    setActiveKey,
    focusSearchInput,
    registerKeyboardHandler,
    prepareToOpen,
    showAll,
    reset,
    drillDown,
  };
}

function normalizeSearchQuery(value: string): string {
  return value.trim().toLowerCase();
}

interface ModelBrowserPressableProps {
  children: React.ReactNode | ((state: PressableStateCallbackType) => React.ReactNode);
  style?:
    | StyleProp<ViewStyle>
    | ((state: PressableStateCallbackType & { hovered?: boolean }) => StyleProp<ViewStyle>);
  onPress: () => void;
  onFocus?: () => void;
  navRow?: boolean;
  active?: boolean;
  rowRef?: RefObject<View | null>;
  onLayout?: () => void;
  hitSlop?: number;
  accessibilityLabel?: string;
  /** Only rows that can express selection pass this; the rest stay unannotated. */
  accessibilitySelected?: boolean;
  testID?: string;
}

function ModelBrowserPressable({
  children,
  style,
  onPress,
  onFocus,
  navRow = false,
  active = false,
  rowRef,
  onLayout,
  hitSlop,
  accessibilityLabel,
  accessibilitySelected,
  testID,
}: ModelBrowserPressableProps) {
  const independentScrollGesture = useIndependentScrollGesture();
  const [pressed, setPressed] = useState(false);
  // Android's scroll handler must keep the pointer stream until release so a
  // fling survives leaving the short viewport. A simultaneous Tap keeps rows
  // interactive, while maxDistance makes a real scroll fail instead of select.
  const tapGesture = useMemo(() => {
    const gesture = Gesture.Tap()
      .maxDistance(8)
      .shouldCancelWhenOutside(true)
      .runOnJS(true)
      .onBegin(() => setPressed(true))
      .onEnd((_event, success) => {
        if (success) onPress();
      })
      .onFinalize(() => setPressed(false));
    if (hitSlop !== undefined) gesture.hitSlop(hitSlop);
    if (independentScrollGesture) {
      gesture.simultaneousWithExternalGesture(independentScrollGesture);
    }
    return gesture;
  }, [hitSlop, independentScrollGesture, onPress]);
  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation();
      onPress();
    },
    [onPress],
  );
  const handleFocus = useCallback(
    (event: FocusEvent) => {
      if (onFocus && focusCameFromKeyboard(event.target)) onFocus();
    },
    [onFocus],
  );
  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === "activate") onPress();
    },
    [onPress],
  );
  const accessibilityState = useMemo(
    () => (accessibilitySelected === undefined ? undefined : { selected: accessibilitySelected }),
    [accessibilitySelected],
  );

  let dataSet: typeof ROW_DATASET | typeof ACTIVE_ROW_DATASET | undefined;
  if (navRow) {
    dataSet = active ? ACTIVE_ROW_DATASET : ROW_DATASET;
  }

  if (!independentScrollGesture) {
    return (
      <Pressable
        ref={rowRef}
        onLayout={onLayout}
        onFocus={handleFocus}
        dataSet={dataSet}
        onPress={handlePress}
        hitSlop={hitSlop}
        style={style}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        aria-selected={accessibilitySelected}
        testID={testID}
      >
        {children}
      </Pressable>
    );
  }

  const state = { pressed };
  const resolvedStyle = typeof style === "function" ? style(state) : style;
  const resolvedChildren = typeof children === "function" ? children(state) : children;
  return (
    <GestureDetector gesture={tapGesture}>
      <View
        ref={rowRef}
        onLayout={onLayout}
        dataSet={dataSet}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        aria-selected={accessibilitySelected}
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={handleAccessibilityAction}
        style={resolvedStyle}
        testID={testID}
      >
        {resolvedChildren}
      </View>
    </GestureDetector>
  );
}

export type ModelBrowserRowTone = "default" | "elevated" | "drillDown";

export function ModelBrowserRow({
  label,
  description,
  descriptionLayout = "inline",
  leadingSlot,
  trailingSlot,
  selected = false,
  active = false,
  onFocus,
  activeItemRef,
  onActiveLayout,
  selectionIndicator = false,
  tone = "default",
  labelMuted = false,
  spacing = "model",
  onPress,
  testID,
}: {
  label: string;
  description?: string;
  descriptionLayout?: "inline" | "stacked";
  leadingSlot: React.ReactNode;
  trailingSlot?: React.ReactNode;
  selected?: boolean;
  active?: boolean;
  onFocus?: () => void;
  activeItemRef?: RefObject<View | null>;
  onActiveLayout?: () => void;
  selectionIndicator?: boolean;
  tone?: ModelBrowserRowTone;
  /** For rows that offer an action rather than name a thing you can pick. */
  labelMuted?: boolean;
  spacing?: "model" | "provider";
  onPress: () => void;
  testID?: string;
}) {
  const stacked = descriptionLayout === "stacked" && Boolean(description);
  const pressableStyle = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.browserRow,
      stacked && styles.browserRowStacked,
      spacing === "model" && styles.browserModelRow,
      (Boolean(hovered) || active) &&
        (tone === "elevated" ? styles.browserRowHoveredElevated : styles.browserRowHovered),
      pressed && (tone === "default" ? styles.browserRowPressed : styles.browserRowPressedElevated),
    ],
    [active, spacing, stacked, tone],
  );
  const contentStyle = useMemo(
    () => [
      styles.browserRowText,
      description && descriptionLayout === "inline" && styles.browserRowTextInline,
    ],
    [description, descriptionLayout],
  );
  const isCompact = useIsCompactFormFactor();
  const hasTrailing = selected || trailingSlot;

  return (
    <ModelBrowserPressable
      onPress={onPress}
      style={pressableStyle}
      // A profile row is an action, not a selection, so it carries no selection
      // state at all — only rows that draw the checkmark claim one.
      accessibilitySelected={selectionIndicator ? selected : undefined}
      onFocus={onFocus}
      navRow
      active={active}
      rowRef={active ? activeItemRef : undefined}
      onLayout={active ? onActiveLayout : undefined}
      testID={testID}
    >
      <View
        style={[
          styles.browserRowContent,
          isCompact ? styles.browserRowContentCompact : styles.browserRowContentWide,
        ]}
      >
        <View style={styles.browserRowLeading}>{leadingSlot}</View>
        <View style={contentStyle}>
          <Text
            numberOfLines={1}
            style={labelMuted ? styles.browserRowLabelMuted : styles.browserRowLabel}
          >
            {label}
          </Text>
          {description ? (
            <Text
              numberOfLines={descriptionLayout === "stacked" ? undefined : 1}
              style={styles.browserRowDescription}
            >
              {description}
            </Text>
          ) : null}
        </View>
        {hasTrailing ? (
          <View style={styles.browserRowTrailing}>
            {selectionIndicator ? (
              <View style={styles.browserRowSelection}>
                {selected ? (
                  <ThemedCheck size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
                ) : null}
              </View>
            ) : null}
            {trailingSlot}
          </View>
        ) : null}
      </View>
    </ModelBrowserPressable>
  );
}

function ModelRowProfileAction({
  hovered,
  onPress,
  label,
  testID,
  children,
}: {
  hovered: boolean;
  onPress: () => void;
  label: string;
  testID: string;
  children: React.ReactNode;
}) {
  const revealsWithoutHover = useRevealsWithoutHover();
  const visible = hovered || revealsWithoutHover;
  const pressableStyle = useCallback(
    ({ hovered: buttonHovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.rowIconButton,
      Boolean(buttonHovered) && styles.rowIconButtonHovered,
      pressed && styles.rowIconButtonPressed,
      !visible && styles.profileActionHidden,
    ],
    [visible],
  );
  return (
    <IconActionButton
      onPress={onPress}
      style={pressableStyle}
      accessibilityLabel={label}
      testID={testID}
    >
      {children}
    </IconActionButton>
  );
}

export function ModelRow({
  row,
  serverId,
  isSelected,
  isActive = false,
  onFocus,
  activeItemRef,
  onActiveLayout,
  showProviderLabel = false,
  tag,
  onPress,
  profiledRows,
  onCreateProfile,
  onEditProfile,
  onEditProfiles,
}: {
  row: ProviderSelectionModelRow;
  serverId: string | null;
  isSelected: boolean;
  isActive?: boolean;
  onFocus?: () => void;
  activeItemRef?: RefObject<View | null>;
  onActiveLayout?: () => void;
  showProviderLabel?: boolean;
  /** A short note beside the label, such as the fold a search result comes from. */
  tag?: string;
  onPress: () => void;
  profiledRows: AgentProfilePickerRowModel[];
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}) {
  const { t } = useTranslation();
  const [isHovered, setIsHovered] = useState(false);
  const leadingSlot = useMemo(
    () => (
      <ModelProviderGlyph
        provider={row.iconProvider ?? row.provider}
        serverId={row.iconServerId ?? serverId}
        sourceServerId={row.iconSourceServerId}
        size={ICON_SIZE.sm}
      />
    ),
    [row.iconProvider, row.iconServerId, row.iconSourceServerId, row.provider, serverId],
  );

  const baseDescription = showProviderLabel
    ? buildProviderQualifiedDescription(row)
    : row.description;
  const usage = connectionUsageLabel(row.usage, Date.now(), t);
  const catalogue = modelCatalogueLabel(row, Date.now(), t);
  const description = [baseDescription, catalogue, usage].filter(Boolean).join(" · ") || undefined;
  const primary = profiledRows[profiledRows.length - 1];

  const handleCreateProfile = useCallback(() => {
    onCreateProfile?.({ provider: row.provider, modelId: row.modelId, name: row.modelLabel });
  }, [onCreateProfile, row.modelId, row.modelLabel, row.provider]);

  const handleEditProfile = useCallback(() => {
    onEditProfile?.(primary.id);
  }, [onEditProfile, primary]);

  const handleEditProfiles = useCallback(() => {
    onEditProfiles?.();
  }, [onEditProfiles]);

  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);

  const profileAction = useMemo(() => {
    if (row.modelId.length === 0) {
      return null;
    }
    if (profiledRows.length === 0) {
      if (!onCreateProfile) {
        return null;
      }
      return (
        <ModelRowProfileAction
          hovered={isHovered}
          onPress={handleCreateProfile}
          label={t("modelSelector.createProfileFromModel")}
          testID={`model-create-profile-${row.provider}-${row.modelId}`}
        >
          <ThemedPlus size={ICON_SIZE.xs} uniProps={foregroundMutedMapping} />
        </ModelRowProfileAction>
      );
    }
    if (profiledRows.length === 1) {
      if (!onEditProfile) {
        return null;
      }
      return (
        <ModelRowProfileAction
          hovered={isHovered}
          onPress={handleEditProfile}
          label={t("modelSelector.editProfileLabel", { name: primary.name })}
          testID={`model-edit-profile-${row.provider}-${row.modelId}`}
        >
          <AgentProfileGlyph
            icon={primary.icon}
            color={primary.color}
            provider={primary.provider}
            serverId={serverId}
            size={ICON_SIZE.xs}
          />
        </ModelRowProfileAction>
      );
    }
    if (!onEditProfiles) {
      return null;
    }
    return (
      <ModelRowProfileAction
        hovered={isHovered}
        onPress={handleEditProfiles}
        label={t("modelSelector.editProfilesCount", { count: profiledRows.length })}
        testID={`model-edit-profiles-${row.provider}-${row.modelId}`}
      >
        <AgentProfileGlyph
          icon={primary.icon}
          color={primary.color}
          provider={primary.provider}
          serverId={serverId}
          size={ICON_SIZE.xs}
        />
      </ModelRowProfileAction>
    );
  }, [
    handleCreateProfile,
    handleEditProfile,
    handleEditProfiles,
    isHovered,
    onCreateProfile,
    onEditProfile,
    onEditProfiles,
    primary,
    profiledRows,
    row.modelId,
    row.provider,
    serverId,
    t,
  ]);

  const pressableStyle = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.browserRow,
      (Boolean(hovered) || isActive) && styles.browserRowHovered,
      pressed && styles.browserRowPressed,
    ],
    [isActive],
  );

  const isCompact = useIsCompactFormFactor();
  return (
    <View
      style={[styles.modelRowHoverBoundary, styles.browserModelRow]}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <ModelBrowserPressable
        onPress={onPress}
        style={pressableStyle}
        accessibilitySelected={isSelected}
        onFocus={onFocus}
        navRow
        active={isActive}
        rowRef={isActive ? activeItemRef : undefined}
        onLayout={isActive ? onActiveLayout : undefined}
        testID={`model-row-${row.provider}-${row.modelId}`}
      >
        <View
          style={[
            styles.browserRowContent,
            isCompact ? styles.browserRowContentCompact : styles.browserRowContentWide,
          ]}
        >
          <View style={styles.browserRowLeading}>{leadingSlot}</View>
          <View style={[styles.browserRowText, description && styles.browserRowTextInline]}>
            <Text numberOfLines={1} style={styles.browserRowLabel}>
              {row.modelLabel}
            </Text>
            {tag ? (
              <View style={styles.browserRowTag}>
                <Text numberOfLines={1} style={styles.browserRowTagText}>
                  {tag}
                </Text>
              </View>
            ) : null}
            {description ? (
              <Text numberOfLines={1} style={styles.browserRowDescription}>
                {description}
              </Text>
            ) : null}
          </View>
          <View style={styles.browserRowTrailing}>
            <View style={styles.browserRowSelection}>
              {isSelected ? (
                <ThemedCheck size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
              ) : null}
            </View>
            {profileAction ? <View style={styles.rowIconButton} /> : null}
          </View>
        </View>
      </ModelBrowserPressable>
      {/* The row renders a <button> on web, so its profile action sits beside it,
          over the slot reserved above, rather than inside it. */}
      {profileAction ? (
        <View
          style={[
            styles.modelRowProfileActionSlot,
            isCompact
              ? styles.modelRowProfileActionSlotCompact
              : styles.modelRowProfileActionSlotWide,
          ]}
          pointerEvents="box-none"
        >
          {profileAction}
        </View>
      ) : null}
    </View>
  );
}

function SelectableModelRow({
  row,
  serverId,
  isSelected,
  showProviderLabel,
  onSelect,
  profiledRows,
  onCreateProfile,
  onEditProfile,
  onEditProfiles,
}: {
  row: ProviderSelectionModelRow;
  serverId: string | null;
  isSelected: boolean;
  showProviderLabel?: boolean;
  onSelect: (provider: string, modelId: string) => void;
  profiledRows: AgentProfilePickerRowModel[];
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}) {
  const { activeKey, onActivateKey } = useContext(ModelBrowserNavContext);
  const rowKey = modelBrowserModelKey(row.favoriteKey);
  const handlePress = useCallback(() => {
    onSelect(row.provider, row.modelId);
  }, [onSelect, row.modelId, row.provider]);
  const handleFocus = useCallback(() => onActivateKey(rowKey), [onActivateKey, rowKey]);
  return (
    <ModelRow
      row={row}
      serverId={serverId}
      isSelected={isSelected}
      isActive={activeKey === rowKey}
      onFocus={handleFocus}
      showProviderLabel={showProviderLabel}
      onPress={handlePress}
      profiledRows={profiledRows}
      onCreateProfile={onCreateProfile}
      onEditProfile={onEditProfile}
      onEditProfiles={onEditProfiles}
    />
  );
}

function AgentProfilePickerRowView({
  row,
  serverId,
  onApply,
}: {
  row: AgentProfilePickerRowModel;
  serverId: string | null;
  onApply: (profileId: string) => void;
}) {
  const { activeKey, onActivateKey, activeItemRef, onActiveLayout } =
    useContext(ModelBrowserNavContext);
  const rowKey = modelBrowserProfileKey(row.id);
  const handlePress = useCallback(() => onApply(row.id), [onApply, row.id]);
  const handleFocus = useCallback(() => onActivateKey(rowKey), [onActivateKey, rowKey]);
  const leadingSlot = useMemo(
    () => (
      <AgentProfileGlyph
        icon={row.icon}
        color={row.color}
        provider={row.provider}
        serverId={serverId}
        size={ICON_SIZE.sm}
      />
    ),
    [row.color, row.icon, row.provider, serverId],
  );
  return (
    <ModelBrowserRow
      label={row.name}
      description={row.summary}
      tone="elevated"
      active={activeKey === rowKey}
      activeItemRef={activeItemRef}
      onActiveLayout={onActiveLayout}
      onFocus={handleFocus}
      onPress={handlePress}
      leadingSlot={leadingSlot}
      testID={`model-profile-row-${row.id}`}
    />
  );
}

/**
 * Pinned above the provider list. Rows are actions, not selections: applying a
 * profile writes its values into the composer and nothing stays bound to it, so
 * there is no checkmark and no active row to show.
 */
function AgentProfilesPickerSection({
  rows,
  serverId,
  onApplyProfile,
  onEditProfiles,
}: {
  rows: AgentProfilePickerRowModel[];
  serverId: string | null;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const handleApply = useCallback(
    (profileId: string) => onApplyProfile?.(profileId),
    [onApplyProfile],
  );
  return (
    <View style={styles.profilesContainer}>
      <View
        style={[
          styles.sectionHeading,
          isCompact ? styles.sectionHeadingCompact : styles.sectionHeadingWide,
        ]}
      >
        <Text style={styles.sectionHeadingText}>{t("modelSelector.profiles")}</Text>
        {onEditProfiles ? (
          <View style={styles.sectionHeadingAction}>
            <AgentProfilesEditAction onPress={onEditProfiles} />
          </View>
        ) : null}
      </View>
      {rows.map((row) => (
        <AgentProfilePickerRowView
          key={row.id}
          row={row}
          serverId={serverId}
          onApply={handleApply}
        />
      ))}
    </View>
  );
}

function CreateAgentProfileRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { activeKey, onActivateKey, activeItemRef, onActiveLayout } =
    useContext(ModelBrowserNavContext);
  const handleFocus = useCallback(
    () => onActivateKey(MODEL_BROWSER_CREATE_PROFILE_KEY),
    [onActivateKey],
  );
  const leadingSlot = useMemo(
    () => (
      <View testID="model-profiles-create-icon">
        <ThemedPlus size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
      </View>
    ),
    [],
  );
  return (
    <ModelBrowserRow
      label={t("modelSelector.createProfile")}
      labelMuted
      active={activeKey === MODEL_BROWSER_CREATE_PROFILE_KEY}
      activeItemRef={activeItemRef}
      onActiveLayout={onActiveLayout}
      onFocus={handleFocus}
      leadingSlot={leadingSlot}
      onPress={onPress}
      testID="model-profiles-empty"
    />
  );
}

function AgentProfilesPickerContent({
  rows,
  serverId,
  onApplyProfile,
  onEditProfiles,
}: {
  rows: AgentProfilePickerRowModel[];
  serverId: string | null;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}) {
  if (rows.length === 0) {
    return onEditProfiles ? <CreateAgentProfileRow onPress={onEditProfiles} /> : null;
  }
  return (
    <AgentProfilesPickerSection
      rows={rows}
      serverId={serverId}
      onApplyProfile={onApplyProfile}
      onEditProfiles={onEditProfiles}
    />
  );
}

/**
 * Profiles that match a search, above the matching models. The models get their
 * own heading so they don't read as part of the profiles section.
 */
function ProfileSearchResultsHeader({
  rows,
  serverId,
  hasModelRows,
  onApplyProfile,
  onEditProfiles,
}: {
  rows: AgentProfilePickerRowModel[];
  serverId: string | null;
  hasModelRows: boolean;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  return (
    <View>
      <AgentProfilesPickerSection
        rows={rows}
        serverId={serverId}
        onApplyProfile={onApplyProfile}
        onEditProfiles={onEditProfiles}
      />
      {hasModelRows ? (
        <View
          style={[
            styles.sectionHeading,
            isCompact ? styles.sectionHeadingCompact : styles.sectionHeadingWide,
          ]}
        >
          <Text style={styles.sectionHeadingText}>{t("modelSelector.models")}</Text>
        </View>
      ) : null}
    </View>
  );
}

function GroupProviderButton({
  provider,
  serverId,
  onDrillDown,
  keyCount,
  connectionCount,
}: {
  provider: ProviderSelectorProvider;
  serverId: string | null;
  onDrillDown: (providerId: string, providerLabel: string) => void;
  keyCount?: number;
  connectionCount?: number;
}) {
  const { t } = useTranslation();
  const { activeKey, onActivateKey, activeItemRef, onActiveLayout } =
    useContext(ModelBrowserNavContext);
  const rowKey = modelBrowserProviderKey(provider.id);
  const handleFocus = useCallback(() => onActivateKey(rowKey), [onActivateKey, rowKey]);
  const selection = provider.modelSelection;
  let description: string | undefined;
  if (selection.kind === "error") {
    description = selection.message;
    if (provider.reportedState === "unavailable" && provider.id !== LYRE_ROUTING_PROVIDER_ID) {
      description = t("providerSelection.notCheckedReason");
    }
  }
  const handlePress = useCallback(() => {
    onDrillDown(provider.id, provider.label);
  }, [onDrillDown, provider.id, provider.label]);

  const stateNode = useMemo(() => {
    if (connectionCount !== undefined) {
      return (
        <Text style={styles.drillDownCount}>
          {t(
            connectionCount === 1
              ? "modelSelector.connectionCount"
              : "modelSelector.connectionCountPlural",
            { count: connectionCount },
          )}
        </Text>
      );
    }
    if (keyCount !== undefined) {
      return (
        <Text style={styles.drillDownCount}>
          {t(keyCount === 1 ? "modelSelector.keyCount" : "modelSelector.keyCountPlural", {
            count: keyCount,
          })}
        </Text>
      );
    }
    if (selection.kind === "models") {
      const count = selection.rows.length;
      const usageLabel = connectionUsageLabel(provider.usage, Date.now(), t);
      if (usageLabel) return <Text style={styles.drillDownCount}>{usageLabel}</Text>;
      return (
        <Text style={styles.drillDownCount}>
          {t(count === 1 ? "modelSelector.modelCount" : "modelSelector.modelCountPlural", {
            count,
          })}
        </Text>
      );
    }
    if (selection.kind === "loading") {
      return (
        <View style={styles.rowStateInline}>
          <View style={styles.rowSpinner}>
            <ThemedLoadingSpinner size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
          </View>
          <Text style={styles.drillDownCount}>{t("modelSelector.loadingShort")}</Text>
        </View>
      );
    }
    return (
      <View style={styles.rowStateInline}>
        {provider.reportedState !== "unavailable" ? (
          <ThemedAlertTriangle size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
        ) : null}
        <Text style={styles.drillDownCount}>
          {provider.reportedStatus ?? t("modelSelector.error")}
        </Text>
      </View>
    );
  }, [
    connectionCount,
    keyCount,
    provider.reportedState,
    provider.reportedStatus,
    provider.usage,
    selection,
    t,
  ]);
  const leadingSlot = useMemo(
    () => (
      <ModelProviderGlyph
        provider={provider.iconProvider ?? provider.id}
        serverId={provider.iconServerId ?? serverId}
        sourceServerId={provider.iconSourceServerId}
        size={ICON_SIZE.sm}
      />
    ),
    [
      provider.iconProvider,
      provider.iconServerId,
      provider.iconSourceServerId,
      provider.id,
      serverId,
    ],
  );
  const trailingSlot = useMemo(
    () => (
      <View style={styles.drillDownTrailing}>
        {stateNode}
        <ThemedChevronRight size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
      </View>
    ),
    [stateNode],
  );

  return (
    <ModelBrowserRow
      label={provider.label}
      descriptionLayout="stacked"
      description={description}
      leadingSlot={leadingSlot}
      trailingSlot={trailingSlot}
      tone="drillDown"
      spacing="provider"
      active={activeKey === rowKey}
      activeItemRef={activeItemRef}
      onActiveLayout={onActiveLayout}
      onFocus={handleFocus}
      onPress={handlePress}
      testID={`model-provider-${provider.id}`}
    />
  );
}

function GroupedProviderRows({
  providers,
  serverId,
  onDrillDown,
  keyCounts,
  connectionCounts,
}: {
  providers: ProviderSelectorProvider[];
  serverId: string | null;
  onDrillDown: (providerId: string, providerLabel: string) => void;
  keyCounts?: ReadonlyMap<string, number>;
  connectionCounts?: ReadonlyMap<string, number>;
}) {
  return (
    <View>
      {providers.map((provider, index) => (
        <View key={provider.id}>
          {index > 0 ? <View style={styles.separator} /> : null}
          <GroupProviderButton
            provider={provider}
            serverId={serverId}
            onDrillDown={onDrillDown}
            keyCount={keyCounts?.get(provider.id)}
            connectionCount={connectionCounts?.get(provider.id)}
          />
        </View>
      ))}
    </View>
  );
}

function resolveModelListRevealTarget({
  shouldRevealActive,
  hasActiveHeaderItem,
  activeModelIndex,
}: {
  shouldRevealActive: boolean;
  hasActiveHeaderItem: boolean;
  activeModelIndex: number;
}): number | "top" | null {
  if (!shouldRevealActive) return null;
  if (hasActiveHeaderItem) return "top";
  return activeModelIndex >= 0 ? activeModelIndex : null;
}

function modelRowOffset(index: number): number {
  return index * MODEL_PICKER_ROW_HEIGHT;
}

function getModelRowLayout(
  _data: ArrayLike<ProviderSelectionModelRow> | null | undefined,
  index: number,
) {
  return { length: MODEL_PICKER_ROW_HEIGHT, offset: modelRowOffset(index), index };
}

function IndependentModelList({
  rows,
  selectedIndex,
  renderItem,
  header,
  emptyContent,
}: {
  rows: ProviderSelectionModelRow[];
  /** Null when rows are not at fixed offsets, so the list opens at the top. */
  selectedIndex: number | null;
  renderItem: ({ item }: { item: ProviderSelectionModelRow }) => React.ReactElement;
  header?: React.ReactElement;
  emptyContent?: React.ReactElement;
}) {
  const { activeKey, shouldReveal } = useContext(ModelBrowserNavContext);
  const listRef = useRef<FlatList<ProviderSelectionModelRow>>(null);
  const activeModelIndex = rows.findIndex(
    (row) => modelBrowserModelKey(row.favoriteKey) === activeKey,
  );
  const { initialScrollIndex, contentOffset, initialVisibleRange } = useInitialFlatListScroll({
    listRef,
    selectedIndex,
    itemCount: rows.length,
    visibleCount: PAGE_VISIBLE_ROW_COUNT,
    offsetForIndex: modelRowOffset,
  });
  const reveal = useRevealActiveFlatListRow({
    listRef,
    initialVisibleRange,
    itemCount: rows.length,
    activeIndex: resolveModelListRevealTarget({
      shouldRevealActive: shouldReveal,
      hasActiveHeaderItem: activeKey !== null && activeModelIndex < 0,
      activeModelIndex,
    }),
    hasHeader: Boolean(header),
    listKey: rows,
  });
  return (
    <IndependentScrollBoundary>
      <FlatList
        ref={listRef}
        extraData={activeKey}
        onScrollToIndexFailed={reveal.onScrollToIndexFailed}
        onViewableItemsChanged={reveal.onViewableItemsChanged}
        viewabilityConfig={reveal.viewabilityConfig}
        data={rows}
        renderItem={renderItem}
        getItemLayout={selectedIndex === null ? undefined : getModelRowLayout}
        initialScrollIndex={initialScrollIndex}
        contentOffset={contentOffset}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyContent}
        keyExtractor={getModelRowKey}
        style={styles.virtualizedModelList}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={MODEL_LIST_KEYBOARD_DISMISS_MODE}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.virtualizedModelListContent}
        nestedScrollEnabled
        testID="compact-model-list"
      />
    </IndependentScrollBoundary>
  );
}

function getModelRowKey(row: ProviderSelectionModelRow): string {
  return row.favoriteKey;
}

function IndependentProviderList({
  scrollRef,
  onLayout,
  onScroll,
  children,
}: {
  scrollRef?: RefObject<ScrollView | null>;
  onLayout?: (event: LayoutChangeEvent) => void;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  children: React.ReactNode;
}) {
  return (
    <IndependentScrollBoundary>
      <ScrollView
        ref={scrollRef}
        style={styles.virtualizedModelList}
        contentContainerStyle={[
          styles.virtualizedModelListContent,
          styles.virtualizedProviderListContent,
        ]}
        onLayout={onLayout}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={MODEL_LIST_KEYBOARD_DISMISS_MODE}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        testID="compact-provider-list"
      >
        {children}
      </ScrollView>
    </IndependentScrollBoundary>
  );
}

function ModelRowList({
  rows,
  serverId,
  selectedProvider,
  selectedModel,
  selectedKeys,
  onSelect,
  showProviderLabel = false,
  header,
  emptyContent,
  scrolling,
  profiledLookup,
  onCreateProfile,
  onEditProfile,
  onEditProfiles,
}: {
  rows: ProviderSelectionModelRow[];
  serverId: string | null;
  selectedProvider: string;
  selectedModel: string;
  selectedKeys?: ReadonlySet<string>;
  onSelect: (provider: string, modelId: string) => void;
  showProviderLabel?: boolean;
  header?: React.ReactElement;
  emptyContent?: React.ReactElement;
  scrolling: "sheet" | "independent";
  profiledLookup: Map<string, AgentProfilePickerRowModel[]>;
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}) {
  const isCompact = useIsCompactFormFactor();
  const { activeKey } = useContext(ModelBrowserNavContext);
  const renderItem = useCallback(
    ({ item }: { item: ProviderSelectionModelRow }) => (
      <SelectableModelRow
        row={item}
        serverId={serverId}
        isSelected={
          selectedKeys
            ? selectedKeys.has(item.favoriteKey)
            : item.provider === selectedProvider && item.modelId === selectedModel
        }
        showProviderLabel={showProviderLabel}
        onSelect={onSelect}
        profiledRows={profiledLookup.get(`${item.provider}:${item.modelId}`) ?? []}
        onCreateProfile={automaticKeySource(item.provider) ? undefined : onCreateProfile}
        onEditProfile={onEditProfile}
        onEditProfiles={onEditProfiles}
      />
    ),
    [
      onEditProfile,
      onEditProfiles,
      onCreateProfile,
      onSelect,
      profiledLookup,
      selectedKeys,
      selectedModel,
      selectedProvider,
      serverId,
      showProviderLabel,
    ],
  );
  const keyExtractor = useCallback((row: ProviderSelectionModelRow) => row.favoriteKey, []);

  if (scrolling === "independent") {
    return (
      <IndependentModelList
        rows={rows}
        selectedIndex={
          header
            ? null
            : rows.findIndex(
                (row) => row.provider === selectedProvider && row.modelId === selectedModel,
              )
        }
        renderItem={renderItem}
        header={header}
        emptyContent={emptyContent}
      />
    );
  }

  if (isCompact && isNative) {
    return (
      <SheetFlatList
        extraData={activeKey}
        data={rows}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyContent}
        keyExtractor={keyExtractor}
        style={styles.virtualizedModelList}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.virtualizedModelListContent}
      />
    );
  }

  return (
    <View>
      {header}
      {rows.length === 0 ? emptyContent : null}
      {rows.map((row) => (
        <View key={row.favoriteKey}>{renderItem({ item: row })}</View>
      ))}
    </View>
  );
}

export function ProviderErrorEmptyState({
  providerId,
  serverId = null,
  message,
  onRetryProvider,
  isRetryingProvider,
}: {
  providerId: string;
  serverId?: string | null;
  message: string;
  onRetryProvider?: (provider: AgentProvider) => void;
  isRetryingProvider: boolean;
}) {
  const { t } = useTranslation();
  const handleRetry = useCallback(() => {
    onRetryProvider?.(providerId);
  }, [onRetryProvider, providerId]);
  return (
    <View style={styles.emptyState}>
      <ThemedAlertTriangle size={ICON_SIZE.md} uniProps={foregroundMutedMapping} />
      <Text style={styles.emptyStateText}>{message}</Text>
      {onRetryProvider ? (
        <Button variant="default" onPress={handleRetry} disabled={isRetryingProvider}>
          {isRetryingProvider ? t("modelSelector.retrying") : t("modelSelector.retry")}
        </Button>
      ) : null}
      {providerId === LYRE_ROUTING_PROVIDER_ID && serverId ? (
        <AmbleRoutingSettingsAction serverId={serverId} />
      ) : null}
    </View>
  );
}

export function ModelBrowserLoadingState() {
  const { t } = useTranslation();
  return (
    <View style={styles.emptyState}>
      <View style={styles.rowSpinner}>
        <ThemedLoadingSpinner size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
      </View>
      <Text style={styles.emptyStateText}>{t("modelSelector.loadingShort")}</Text>
    </View>
  );
}

export function ModelBrowserNoProviders() {
  const { t } = useTranslation();
  return (
    <View style={styles.emptyState} testID="model-browser-no-providers">
      <ThemedAlertTriangle size={ICON_SIZE.md} uniProps={foregroundMutedMapping} />
      <Text style={styles.emptyStateText}>{t("providerSelection.readiness.noProviders")}</Text>
    </View>
  );
}

export function ModelSearchNoMatches({ query }: { query: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.emptyState} testID="model-search-empty">
      <ThemedSearch size={ICON_SIZE.md} uniProps={foregroundMutedMapping} />
      <Text style={styles.emptyStateText}>{t("modelSelector.noMatchesForQuery", { query })}</Text>
    </View>
  );
}

/** A muted label above a group of rows, with an optional action on its right. */
export function ModelBrowserSectionHeading({
  title,
  action,
}: {
  title: string;
  action?: React.ReactNode;
}) {
  const isCompact = useIsCompactFormFactor();
  return (
    <View
      style={[
        styles.sectionHeading,
        isCompact ? styles.sectionHeadingCompact : styles.sectionHeadingWide,
      ]}
    >
      <Text style={styles.sectionHeadingText}>{title}</Text>
      {action ? <View style={styles.sectionHeadingAction}>{action}</View> : null}
    </View>
  );
}

function ModelSearchEmptyState({ kind = "models" }: { kind?: "models" | "connections" }) {
  const { t } = useTranslation();
  return (
    <View style={styles.emptyState}>
      <ThemedSearch size={ICON_SIZE.md} uniProps={foregroundMutedMapping} />
      <Text style={styles.emptyStateText}>
        {t(kind === "connections" ? "modelSelector.noConnectionsMatch" : "modelSelector.noMatches")}
      </Text>
    </View>
  );
}

// React Native Web blurs the focused input on every scroll in "on-drag" mode, including wheel
// scrolls and the scroll that reveals an arrowed-to row. That moves focus out of search, so
// typing stops and Enter lands on the header's Back button. Only a native keyboard needs it.
const MODEL_LIST_KEYBOARD_DISMISS_MODE = hasSoftwareKeyboard ? "on-drag" : "none";

function ProviderModelBrowserContent({
  serverId,
  view,
  provider,
  profiles,
  selectedProvider,
  selectedModel,
  selectedKeys,
  normalizedQuery,
  onSelect,
  onApplyProfile,
  onEditProfiles,
  onCreateProfile,
  onEditProfile,
  profiledLookup,
  showProfilesSection = true,
  onRetryProvider,
  isRetryingProvider,
  scrolling,
  extraHeader,
  emptyMessage,
}: {
  serverId: string | null;
  view: Extract<ModelBrowserView, { kind: "provider" }>;
  provider: ProviderSelectorProvider | null;
  profiles: AgentProfilePicker | null;
  selectedProvider: string;
  selectedModel: string;
  selectedKeys?: ReadonlySet<string>;
  normalizedQuery: string;
  onSelect: (provider: string, modelId: string) => void;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  profiledLookup: Map<string, AgentProfilePickerRowModel[]>;
  showProfilesSection?: boolean;
  onRetryProvider?: (provider: AgentProvider) => void;
  isRetryingProvider: boolean;
  scrolling: "sheet" | "independent";
  extraHeader?: React.ReactElement;
  emptyMessage?: string;
}) {
  const { t } = useTranslation();
  const visibleRows = useMemo(
    () => (provider ? filterAndRankModelRows(getProviderModelRows(provider), normalizedQuery) : []),
    [normalizedQuery, provider],
  );
  const providerProfileRows = useMemo(
    () =>
      profiles?.rows.filter(
        (row) =>
          row.provider === view.providerId ||
          (provider?.modelSelection.kind === "models" &&
            provider.modelSelection.rows.some((model) => model.provider === row.provider)),
      ) ?? [],
    [profiles, provider, view.providerId],
  );
  const matchedProfileRows = useMemo(
    () => filterAndRankProfileRows(providerProfileRows, normalizedQuery),
    [normalizedQuery, providerProfileRows],
  );
  const profileHeader = useMemo(() => {
    if (!showProfilesSection || !profiles) return undefined;
    if (normalizedQuery.length === 0) {
      return (
        <AgentProfilesPickerContent
          rows={providerProfileRows}
          serverId={serverId}
          onApplyProfile={onApplyProfile}
          onEditProfiles={onEditProfiles}
        />
      );
    }
    return matchedProfileRows.length > 0 ? (
      <ProfileSearchResultsHeader
        rows={matchedProfileRows}
        serverId={serverId}
        hasModelRows={visibleRows.length > 0}
        onApplyProfile={onApplyProfile}
        onEditProfiles={onEditProfiles}
      />
    ) : undefined;
  }, [
    matchedProfileRows,
    normalizedQuery,
    onApplyProfile,
    onEditProfiles,
    profiles,
    providerProfileRows,
    serverId,
    showProfilesSection,
    visibleRows.length,
  ]);

  const routingHeader =
    view.providerId === LYRE_ROUTING_PROVIDER_ID && serverId && normalizedQuery.length === 0 ? (
      <RoutingPickerView serverId={serverId} />
    ) : undefined;
  const header =
    routingHeader && profileHeader ? (
      <>
        {routingHeader}
        {profileHeader}
      </>
    ) : (
      (routingHeader ?? profileHeader)
    );

  if (!provider) return <ModelSearchEmptyState />;
  const selection = provider.modelSelection;
  let emptyContent: React.ReactElement | undefined;
  if (selection.kind === "loading") {
    emptyContent = <ModelBrowserLoadingState />;
  }
  if (selection.kind === "error") {
    emptyContent = (
      <ProviderErrorEmptyState
        providerId={view.providerId}
        serverId={serverId}
        message={selection.message}
        onRetryProvider={onRetryProvider}
        isRetryingProvider={isRetryingProvider}
      />
    );
  }
  if (!emptyContent && visibleRows.length === 0) {
    if (extraHeader) {
      emptyContent = (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>
            {normalizedQuery
              ? t("modelSelector.noMatches")
              : (emptyMessage ?? t("modelSelector.noMatches"))}
          </Text>
        </View>
      );
    } else if (!profileHeader) {
      emptyContent = <ModelSearchEmptyState />;
    }
    // Profile-only results still go through the list: it owns scrolling.
  }
  // Keep the editable header mounted when membership changes the catalog state.
  if (!extraHeader && emptyContent) return emptyContent;
  return (
    <ModelRowList
      serverId={serverId}
      rows={visibleRows}
      selectedProvider={selectedProvider}
      selectedModel={selectedModel}
      selectedKeys={selectedKeys}
      onSelect={onSelect}
      header={extraHeader ?? header}
      emptyContent={emptyContent}
      scrolling={scrolling}
      profiledLookup={profiledLookup}
      onCreateProfile={onCreateProfile}
      onEditProfile={onEditProfile}
      onEditProfiles={onEditProfiles}
    />
  );
}

function FamilyBrowserContent({
  familyId,
  providers,
  serverId,
  normalizedQuery,
  onDrillDown,
  scrolling,
}: {
  familyId: string;
  providers: ProviderSelectorProvider[];
  serverId: string | null;
  normalizedQuery: string;
  onDrillDown: (providerId: string, providerLabel: string) => void;
  scrolling: "independent" | "sheet";
}) {
  const family = PROVIDER_FAMILIES[familyId];
  const buckets = useMemo(() => {
    const grouped = new Map<string, ProviderSelectorProvider[]>();
    for (const provider of providers) {
      const sourceId = providerConnectionSource(provider);
      if (!sourceId || providerFamily(sourceId)?.id !== familyId) continue;
      const entries = grouped.get(sourceId) ?? [];
      entries.push(provider);
      grouped.set(sourceId, entries);
    }
    return [...grouped.entries()]
      .map(([sourceId, entries]) => ({
        sourceId,
        entries: distinctSwitchingProviders(entries),
      }))
      .sort((left, right) =>
        family
          ? familySourceRank(family, left.sourceId) - familySourceRank(family, right.sourceId) ||
            directKeyGroupLabel(left.sourceId).localeCompare(directKeyGroupLabel(right.sourceId))
          : left.sourceId.localeCompare(right.sourceId),
      );
  }, [family, familyId, providers]);
  const visibleBuckets = buckets.filter(
    (bucket) =>
      !normalizedQuery ||
      `${directKeyGroupLabel(bucket.sourceId)} ${bucket.sourceId}`
        .toLowerCase()
        .includes(normalizedQuery),
  );
  const rows = visibleBuckets.map((bucket) => ({
    ...bucket.entries[0]!,
    id: `direct-key-source:${bucket.sourceId}`,
    label: directKeyGroupLabel(bucket.sourceId),
    iconProvider: familyId,
    cliAccountSource: undefined,
    cliAccountService: undefined,
    cliAccountKey: undefined,
    directKeySource: undefined,
    modelSelection: { kind: "models" as const, rows: [] },
  }));
  const counts = new Map(rows.map((row, index) => [row.id, visibleBuckets[index]!.entries.length]));
  if (rows.length === 0) return <ModelSearchEmptyState kind="connections" />;
  const content = (
    <GroupedProviderRows
      providers={rows}
      serverId={serverId}
      onDrillDown={onDrillDown}
      connectionCounts={counts}
    />
  );
  return scrolling === "independent" ? (
    <IndependentProviderList>{content}</IndependentProviderList>
  ) : (
    <SheetScrollView
      style={styles.virtualizedModelList}
      contentContainerStyle={[
        styles.virtualizedModelListContent,
        styles.virtualizedProviderListContent,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={MODEL_LIST_KEYBOARD_DISMISS_MODE}
      showsVerticalScrollIndicator={false}
      testID="compact-family-list"
    >
      {content}
    </SheetScrollView>
  );
}

function SavedKeyBrowserContent({
  sourceId,
  providers,
  serverId,
  normalizedQuery,
  autoKeyFailover,
  selectedProvider,
  onDrillDown,
  scrolling,
}: {
  sourceId: string;
  providers: ProviderSelectorProvider[];
  serverId: string | null;
  normalizedQuery: string;
  autoKeyFailover: boolean;
  selectedProvider: string;
  onDrillDown: (providerId: string, providerLabel: string) => void;
  scrolling: "independent" | "sheet";
}) {
  const { t } = useTranslation();
  const automaticCopy = automaticSwitchingCopy(sourceId);
  const visibleConnections = providers.filter(
    (entry) =>
      !automaticKeySource(entry.id) &&
      providerConnectionSource(entry) === sourceId &&
      (!normalizedQuery || entry.label.toLowerCase().includes(normalizedQuery)),
  );
  const leadingSlot = useMemo(
    () => <ModelProviderGlyph provider={sourceId} serverId={serverId} size={ICON_SIZE.sm} />,
    [serverId, sourceId],
  );
  const automatic = providers.find((entry) => automaticKeySource(entry.id) === sourceId);
  const selectedSource = providerSwitchingSource(
    providers.find((entry) => entry.id === selectedProvider),
  );
  const handleAutoKeyFailover = useCallback(() => {
    if (automatic) onDrillDown(automatic.id, automatic.label);
  }, [automatic, onDrillDown]);
  const automaticTrailingSlot = useMemo(
    () => <ThemedChevronRight size={ICON_SIZE.sm} uniProps={foregroundExtraMutedMapping} />,
    [],
  );
  if (visibleConnections.length === 0) return <ModelSearchEmptyState kind="connections" />;
  const keyContent = (
    <View>
      {automatic ? (
        <>
          <ModelBrowserRow
            label={t(automaticCopy.label)}
            description={
              automaticCopy.accounts
                ? `${t(automaticCopy.hint)} ${t("multiAccountNotice.switching")}`
                : t(automaticCopy.hint)
            }
            descriptionLayout="stacked"
            leadingSlot={leadingSlot}
            selected={autoKeyFailover && selectedSource === sourceId}
            selectionIndicator
            trailingSlot={automaticTrailingSlot}
            spacing="provider"
            onPress={handleAutoKeyFailover}
            testID="model-key-auto-failover"
          />
          <View style={styles.separator} />
        </>
      ) : null}
      <GroupedProviderRows
        providers={visibleConnections}
        serverId={serverId}
        onDrillDown={onDrillDown}
      />
    </View>
  );
  return scrolling === "independent" ? (
    <IndependentProviderList>{keyContent}</IndependentProviderList>
  ) : (
    <SheetScrollView
      style={styles.virtualizedModelList}
      contentContainerStyle={[
        styles.virtualizedModelListContent,
        styles.virtualizedProviderListContent,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={MODEL_LIST_KEYBOARD_DISMISS_MODE}
      showsVerticalScrollIndicator={false}
      testID="compact-key-list"
    >
      {keyContent}
    </SheetScrollView>
  );
}

function automaticSwitchingCopy(source: string | null) {
  if (source?.startsWith("connections:")) {
    return {
      label: "modelSelector.automaticConnectionSwitching",
      hint: "modelSelector.automaticConnectionSwitchingHint",
      empty: "modelSelector.noSharedAccountModels",
      accounts: true,
    } as const;
  }
  if (source?.startsWith("cli:")) {
    return {
      label: "modelSelector.automaticAccountSwitching",
      hint: "modelSelector.automaticAccountSwitchingHint",
      empty: "modelSelector.noSharedAccountModels",
      accounts: true,
    } as const;
  }
  return {
    label: "modelSelector.automaticKeySwitching",
    hint: "modelSelector.automaticKeySwitchingHint",
    empty: "modelSelector.noSharedModels",
    accounts: false,
  } as const;
}

function resolveProviderSearchPlaceholder(view: ModelBrowserView) {
  if (view.kind === "keys" || view.kind === "family")
    return "modelSelector.searchConnectionsPlaceholder";
  if (view.kind === "provider" && automaticKeySource(view.providerId))
    return "modelSelector.searchSharedModelsPlaceholder";
  return "modelSelector.searchPlaceholder";
}

interface ModelBrowserKeyboardBinding {
  view: ModelBrowserView;
  navItems: readonly ModelBrowserNavItem[];
  activeKey: string | null;
  searchQuery: string;
  canGoBack: boolean;
  onActivateKey: (key: string | null) => void;
  onFocusSearchInput: () => void;
  onDrillDown: (providerId: string, providerLabel: string) => void;
  onShowAll: (fromProviderId?: string) => void;
  onSelect: (provider: string, modelId: string) => void;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
}

function dispatchModelBrowserKeyEvent(
  event: KeyboardInputEvent,
  current: ModelBrowserKeyboardBinding,
): boolean {
  const focusedOwnsEnter = focusedModelBrowserControlOwnsEnter();
  const command = resolveModelBrowserKeyCommand({
    event,
    view: current.view,
    items: current.navItems,
    activeKey: current.activeKey,
    searchQuery: current.searchQuery,
    canGoBack: current.canGoBack,
    focusedControlOwnsEnter: focusedOwnsEnter,
  });
  if (!command) return false;
  if (command.kind === "move") {
    // Moving through rows with arrows reclaims Enter from a secondary button such as Back.
    if (focusedOwnsEnter) current.onFocusSearchInput();
    current.onActivateKey(command.nextKey);
    return true;
  }
  if (command.kind === "drillDown") {
    current.onDrillDown(command.providerId, command.providerLabel);
    return true;
  }
  if (command.kind === "back") {
    current.onShowAll(command.providerId);
    return true;
  }
  const { item } = command;
  if (item.kind === "profile") {
    if (!current.onApplyProfile) return false;
    current.onApplyProfile(item.profileId);
    return true;
  }
  if (item.kind === "createProfile") {
    if (!current.onEditProfiles) return false;
    current.onEditProfiles();
    return true;
  }
  if (item.kind === "provider") {
    current.onDrillDown(item.providerId, item.providerLabel);
    return true;
  }
  current.onSelect(item.provider, item.modelId);
  return true;
}

function useModelBrowserKeyboard(
  registerKeyboardHandler: (handler: ((event: KeyboardInputEvent) => boolean) | null) => void,
  binding: ModelBrowserKeyboardBinding,
) {
  const bindingRef = useRef(binding);
  bindingRef.current = binding;

  useEffect(() => {
    registerKeyboardHandler((event) => dispatchModelBrowserKeyEvent(event, bindingRef.current));
    return () => registerKeyboardHandler(null);
  }, [registerKeyboardHandler]);
}

function resolveAmbleNavItems({
  view,
  allView,
  provider,
  groupedRows,
  profiles,
  canCreateProfileRow,
  normalizedQuery,
}: {
  view: ModelBrowserView;
  allView: ReturnType<typeof resolveModelBrowserAllView<AgentProfilePickerRowModel>>;
  provider: ProviderSelectorProvider | null;
  groupedRows: ProviderSelectorProvider[];
  profiles: AgentProfilePickerRowModel[] | null;
  canCreateProfileRow: boolean;
  normalizedQuery: string;
}): ModelBrowserNavItem[] {
  const toProfiles = (rows: readonly AgentProfilePickerRowModel[]): ModelBrowserNavItem[] =>
    rows.map((row) => ({
      key: modelBrowserProfileKey(row.id),
      kind: "profile",
      profileId: row.id,
    }));
  const toModels = (rows: readonly ProviderSelectionModelRow[]): ModelBrowserNavItem[] =>
    rows.map((row, modelIndex) => ({
      key: modelBrowserModelKey(row.favoriteKey),
      kind: "model",
      provider: row.provider,
      modelId: row.modelId,
      modelIndex,
    }));
  const toBrowseProfiles = (
    rows: readonly AgentProfilePickerRowModel[] | null,
  ): ModelBrowserNavItem[] => {
    if (rows === null) return [];
    if (rows.length > 0) return toProfiles(rows);
    return canCreateProfileRow
      ? [{ key: MODEL_BROWSER_CREATE_PROFILE_KEY, kind: "createProfile" }]
      : [];
  };

  if (view.kind === "family" || view.kind === "keys") return [];
  if (view.kind === "provider") {
    if (!provider || provider.modelSelection.kind !== "models") return [];
    const modelRows = provider.modelSelection.rows;
    const rows = filterAndRankModelRows(getProviderModelRows(provider), normalizedQuery);
    const own =
      profiles?.filter(
        (row) =>
          row.provider === view.providerId ||
          modelRows.some((model) => model.provider === row.provider),
      ) ?? null;
    const header = normalizedQuery
      ? toProfiles(filterAndRankProfileRows(own ?? [], normalizedQuery))
      : toBrowseProfiles(own);
    return [...header, ...toModels(rows)];
  }
  if (allView.kind === "noSearchMatches") return [];
  if (allView.kind === "searchResults") {
    return [...toProfiles(allView.profiles), ...toModels(allView.rows)];
  }
  return [
    ...toBrowseProfiles(profiles),
    ...groupedRows.map(
      (entry): ModelBrowserNavItem => ({
        key: modelBrowserProviderKey(entry.id),
        kind: "provider",
        providerId: entry.id,
        providerLabel: entry.label,
      }),
    ),
  ];
}

function ModelBrowserContent({
  onCreateConnection,
  serverId,
  view,
  providers,
  selectedProvider,
  selectedModel,
  selectedKeys,
  searchQuery,
  isSearchFocused,
  profiles,
  onSelect,
  autoKeyFailover = false,
  onAutoKeyFailoverChange,
  keyOrder = EMPTY_KEY_ORDER,
  keySelection,
  onKeyOrderChange,
  onKeySelectionChange,
  keyOrderScope,
  onApplyProfile,
  onEditProfiles,
  onCreateProfile,
  onEditProfile,
  onDrillDown,
  onRetryProvider,
  isRetryingProvider = false,
  scrolling,
  searchAllOnFocus,
  rootBrowseContent,
  showProfilesSection = true,
  explicitActiveKey,
  preferredActiveKey,
  onActivateKey,
  onFocusSearchInput,
  registerKeyboardHandler,
  onShowAll,
}: ModelBrowserContentProps) {
  const { t } = useTranslation();
  const hasHardwareKeyboard = useHardwareKeyboardPresent();
  const isCompact = useIsCompactFormFactor();
  const headingInset = isCompact ? styles.sectionHeadingCompact : styles.sectionHeadingWide;
  const normalizedQuery = useMemo(() => normalizeSearchQuery(searchQuery), [searchQuery]);
  const profiledLookup = useMemo(
    () => groupProfilesByProviderModel(profiles?.rows ?? []),
    [profiles],
  );
  const selectedViewProvider = useMemo(
    () =>
      view.kind === "provider"
        ? (providers.find((provider) => provider.id === view.providerId) ?? null)
        : null,
    [providers, view],
  );
  const searchableProfileRows = useMemo(
    () => (showProfilesSection ? (profiles?.rows ?? []) : []),
    [profiles, showProfilesSection],
  );
  const allView = useMemo(
    () =>
      resolveModelBrowserAllView({
        active: view.kind === "all",
        providers,
        profiles: searchableProfileRows,
        normalizedQuery,
        isSearchFocused: searchAllOnFocus && isSearchFocused,
      }),
    [
      isSearchFocused,
      normalizedQuery,
      providers,
      searchAllOnFocus,
      searchableProfileRows,
      view.kind,
    ],
  );
  const hasResults = profiles !== null || providers.length > 0 || rootBrowseContent != null;
  const searchResultsHeader = useMemo(
    () =>
      allView.kind === "searchResults" && allView.profiles.length > 0 ? (
        <ProfileSearchResultsHeader
          rows={allView.profiles}
          serverId={serverId}
          hasModelRows={allView.rows.length > 0}
          onApplyProfile={onApplyProfile}
          onEditProfiles={onEditProfiles}
        />
      ) : undefined,
    [allView, onApplyProfile, onEditProfiles, serverId],
  );
  const groupedProviders = useMemo(() => groupBrowserProviders(providers), [providers]);
  const automaticSource = view.kind === "provider" ? automaticKeySource(view.providerId) : null;
  const automaticCopy = useMemo(() => automaticSwitchingCopy(automaticSource), [automaticSource]);
  const automaticKeys = useMemo(
    () =>
      automaticSource
        ? distinctSwitchingProviders(
            selectAutomaticKeys(
              orderAutomaticKeys(
                providers.filter((entry) => providerSwitchingSource(entry) === automaticSource),
                keyOrder,
              ),
              automaticSource,
              keySelection,
            ),
          )
        : [],
    [automaticSource, providers, keyOrder, keySelection],
  );
  const handleDisableAutomatic = useCallback(() => {
    if (onAutoKeyFailoverChange)
      void Promise.resolve(onAutoKeyFailoverChange(false)).catch(() => undefined);
  }, [onAutoKeyFailoverChange]);
  const handleRetryAutomatic = useCallback(() => {
    if (onRetryProvider) automaticKeys.forEach((key) => onRetryProvider(key.id));
  }, [automaticKeys, onRetryProvider]);
  const automaticProviderSelected = useMemo(
    () =>
      Boolean(
        automaticSource &&
        autoKeyFailover &&
        providerSwitchingSource(providers.find((entry) => entry.id === selectedProvider)) ===
          automaticSource,
      ),
    [automaticSource, autoKeyFailover, providers, selectedProvider],
  );
  const automaticHeader = useMemo(
    () =>
      automaticSource ? (
        <View>
          <View style={[styles.sectionHeading, styles.automaticHeader, headingInset]}>
            <Text style={styles.browserRowDescription}>
              {t(automaticCopy.hint)}
              {automaticCopy.accounts ? ` ${t("multiAccountNotice.switching")}` : ""}
            </Text>
            {automaticProviderSelected && onAutoKeyFailoverChange ? (
              <Button
                variant="ghost"
                size="sm"
                onPress={handleDisableAutomatic}
                testID="automatic-key-turn-off"
              >
                {t("modelSelector.turnOffAutomaticKeys", {
                  key: providers.find((entry) => entry.id === selectedProvider)?.label,
                })}
              </Button>
            ) : null}
          </View>
          <AutomaticKeyOrder
            key={`${serverId}:${automaticSource}`}
            serverId={serverId}
            keys={automaticKeys}
            accounts={automaticCopy.accounts}
            order={keyOrder}
            onChange={onKeyOrderChange}
            scope={keyOrderScope}
            source={automaticSource}
            availableKeys={providers.filter(
              (entry) => providerSwitchingSource(entry) === automaticSource,
            )}
            onSelectionChange={onKeySelectionChange}
            onCreateConnection={onCreateConnection}
          />
          <View style={styles.separator} />
          <View style={[styles.sectionHeading, headingInset]}>
            <Text style={styles.sectionHeadingText}>{t("modelSelector.sharedModels")}</Text>
          </View>
        </View>
      ) : undefined,
    [
      handleDisableAutomatic,
      automaticSource,
      automaticCopy,
      automaticKeys,
      headingInset,
      onCreateConnection,
      automaticProviderSelected,
      providers,
      selectedProvider,
      onAutoKeyFailoverChange,
      serverId,
      keyOrder,
      onKeyOrderChange,
      onKeySelectionChange,
      keyOrderScope,
      t,
    ],
  );
  const handleSelect = useConnectionModelSelect({
    providers,
    autoKeyFailover,
    keyOrder,
    keySelection,
    keyOrderScope,
    selectedProvider,
    onAutoKeyFailoverChange,
    onKeySelectionChange,
    onSelect,
  });

  // The keyboard order mirrors what renders below. The family and saved-key pages have none.
  const navItems = useMemo(
    () =>
      resolveAmbleNavItems({
        view,
        allView,
        provider: selectedViewProvider,
        groupedRows: rootBrowseContent == null ? groupedProviders.rows : [],
        profiles: showProfilesSection ? (profiles?.rows ?? null) : null,
        canCreateProfileRow: Boolean(onEditProfiles),
        normalizedQuery,
      }),
    [
      allView,
      groupedProviders,
      normalizedQuery,
      onEditProfiles,
      profiles,
      rootBrowseContent,
      selectedViewProvider,
      showProfilesSection,
      view,
    ],
  );
  const activeKey = resolveActiveModelBrowserKey({
    explicitActiveKey,
    items: navItems,
    view,
    normalizedQuery,
    selectedProvider,
    selectedModel,
    preferredKey: preferredActiveKey,
    suppressInitialActive: isNative && !hasHardwareKeyboard,
  });
  const activeNavIndex = navItems.findIndex((item) => item.key === activeKey);
  const listKey = navItems.map((item) => item.key).join("\u0000");
  const navContext = useMemo<ModelBrowserNavContextValue>(
    () => ({
      activeKey,
      onActivateKey,
      activeNavIndex,
      listKey,
      shouldReveal: explicitActiveKey !== null,
    }),
    [activeKey, activeNavIndex, explicitActiveKey, listKey, onActivateKey],
  );
  useModelBrowserKeyboard(registerKeyboardHandler, {
    view,
    navItems,
    activeKey,
    searchQuery,
    canGoBack: providers.length > 1,
    onActivateKey,
    onFocusSearchInput,
    onDrillDown,
    onShowAll,
    onSelect: handleSelect,
    onApplyProfile,
    onEditProfiles,
  });
  const withNav = (node: React.ReactElement) => (
    <ModelBrowserNavContext.Provider value={navContext}>{node}</ModelBrowserNavContext.Provider>
  );

  if (view.kind === "family") {
    return withNav(
      <FamilyBrowserContent
        familyId={view.familyId}
        providers={providers}
        serverId={serverId}
        normalizedQuery={normalizedQuery}
        onDrillDown={onDrillDown}
        scrolling={scrolling}
      />,
    );
  }

  if (view.kind === "keys") {
    return withNav(
      <SavedKeyBrowserContent
        sourceId={view.sourceId}
        providers={providers}
        serverId={serverId}
        normalizedQuery={normalizedQuery}
        autoKeyFailover={autoKeyFailover}
        selectedProvider={selectedProvider}
        onDrillDown={onDrillDown}
        scrolling={scrolling}
      />,
    );
  }

  if (view.kind === "provider") {
    return withNav(
      <ProviderModelBrowserContent
        serverId={serverId}
        view={view}
        provider={selectedViewProvider}
        profiles={profiles}
        selectedProvider={automaticProviderSelected ? view.providerId : selectedProvider}
        selectedModel={selectedModel}
        selectedKeys={selectedKeys}
        normalizedQuery={normalizedQuery}
        onSelect={handleSelect}
        extraHeader={automaticHeader}
        emptyMessage={t(
          automaticSource && automaticKeys.length === 0
            ? "modelSelector.switchingEmptyModels"
            : automaticCopy.empty,
        )}
        onApplyProfile={onApplyProfile}
        onEditProfiles={onEditProfiles}
        onCreateProfile={onCreateProfile}
        onEditProfile={onEditProfile}
        profiledLookup={profiledLookup}
        showProfilesSection={showProfilesSection}
        onRetryProvider={
          automaticSource && onRetryProvider ? handleRetryAutomatic : onRetryProvider
        }
        isRetryingProvider={isRetryingProvider}
        scrolling={scrolling}
      />,
    );
  }

  if (allView.kind === "noSearchMatches") {
    return withNav(<ModelSearchNoMatches query={searchQuery.trim()} />);
  }

  if (allView.kind === "searchResults") {
    return withNav(
      <ModelRowList
        serverId={serverId}
        rows={allView.rows}
        selectedProvider={
          autoKeyFailover
            ? (providers.find(
                (entry) =>
                  automaticKeySource(entry.id) ===
                  providerSwitchingSource(
                    providers.find((provider) => provider.id === selectedProvider),
                  ),
              )?.id ?? selectedProvider)
            : selectedProvider
        }
        selectedModel={selectedModel}
        selectedKeys={selectedKeys}
        onSelect={handleSelect}
        showProviderLabel
        header={searchResultsHeader}
        scrolling={scrolling}
        profiledLookup={profiledLookup}
        onCreateProfile={onCreateProfile}
        onEditProfile={onEditProfile}
        onEditProfiles={onEditProfiles}
      />,
    );
  }

  return withNav(
    <AllProvidersBrowserContent
      profiles={profiles}
      showProfilesSection={showProfilesSection}
      rootBrowseContent={rootBrowseContent}
      providers={providers}
      groupedProviders={groupedProviders}
      serverId={serverId}
      onDrillDown={onDrillDown}
      onApplyProfile={onApplyProfile}
      onEditProfiles={onEditProfiles}
      hasResults={hasResults}
      scrolling={scrolling}
    />,
  );
}

function AllProvidersBrowserContent({
  profiles,
  showProfilesSection,
  rootBrowseContent,
  providers,
  groupedProviders,
  serverId,
  onDrillDown,
  onApplyProfile,
  onEditProfiles,
  hasResults,
  scrolling,
}: Pick<
  ModelBrowserContentProps,
  | "profiles"
  | "showProfilesSection"
  | "rootBrowseContent"
  | "providers"
  | "serverId"
  | "onDrillDown"
  | "onApplyProfile"
  | "onEditProfiles"
  | "scrolling"
> & {
  groupedProviders: ReturnType<typeof groupBrowserProviders>;
  hasResults: boolean;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const headingInset = isCompact ? styles.sectionHeadingCompact : styles.sectionHeadingWide;
  const nav = useContext(ModelBrowserNavContext);
  const browseScrollRef = useRef<ScrollView>(null);
  const browseReveal = useRevealActiveItem({
    activeIndex: nav.activeNavIndex,
    listKey: nav.listKey,
    scrollRef: browseScrollRef,
  });
  const browseNav = useMemo<ModelBrowserNavContextValue>(
    () => ({
      ...nav,
      activeItemRef: browseReveal.activeItemRef,
      onActiveLayout: browseReveal.onItemLayout,
    }),
    [browseReveal.activeItemRef, browseReveal.onItemLayout, nav],
  );
  const allProvidersContent = (
    <View ref={browseReveal.contentRef} collapsable={false}>
      {showProfilesSection && profiles ? (
        <AgentProfilesPickerContent
          rows={profiles.rows}
          serverId={serverId}
          onApplyProfile={onApplyProfile}
          onEditProfiles={onEditProfiles}
        />
      ) : null}
      {rootBrowseContent ??
        (providers.length > 0 ? (
          <View>
            {showProfilesSection && profiles ? (
              <View style={[styles.sectionHeading, headingInset]}>
                <Text style={styles.sectionHeadingText}>{t("modelSelector.providers")}</Text>
              </View>
            ) : null}
            <GroupedProviderRows
              providers={groupedProviders.rows}
              serverId={serverId}
              onDrillDown={onDrillDown}
              keyCounts={groupedProviders.keyCounts}
              connectionCounts={groupedProviders.connectionCounts}
            />
          </View>
        ) : null)}
      {!hasResults ? <ModelSearchEmptyState /> : null}
    </View>
  );

  const list =
    scrolling === "independent" ? (
      <IndependentProviderList
        scrollRef={browseScrollRef}
        onLayout={browseReveal.onViewportLayout}
        onScroll={browseReveal.onScroll}
      >
        {allProvidersContent}
      </IndependentProviderList>
    ) : (
      <SheetScrollView
        ref={browseScrollRef}
        onLayout={browseReveal.onViewportLayout}
        onScroll={browseReveal.onScroll}
        scrollEventThrottle={16}
        style={styles.virtualizedModelList}
        contentContainerStyle={[
          styles.virtualizedModelListContent,
          styles.virtualizedProviderListContent,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={MODEL_LIST_KEYBOARD_DISMISS_MODE}
        showsVerticalScrollIndicator={false}
        testID="compact-provider-list"
      >
        {allProvidersContent}
      </SheetScrollView>
    );
  return (
    <ModelBrowserNavContext.Provider value={browseNav}>{list}</ModelBrowserNavContext.Provider>
  );
}

export function ModelBrowser({
  onCreateConnection,
  state,
  onSelect,
  autoKeyFailover,
  onAutoKeyFailoverChange,
  keyOrder,
  keySelection,
  onKeyOrderChange,
  onKeySelectionChange,
  keyOrderScope,
  selectedKeys,
  onApplyProfile,
  onEditProfiles,
  onCreateProfile,
  onEditProfile,
  onRetryProvider,
  isRetryingProvider = false,
  scrolling = "sheet",
  searchAllOnFocus = false,
  rootBrowseContent,
  showProfilesSection,
}: ModelBrowserProps) {
  return (
    <ModelBrowserContent
      serverId={state.serverId}
      view={state.view}
      providers={state.providers}
      selectedProvider={state.selectedProvider}
      selectedModel={state.selectedModel}
      selectedKeys={selectedKeys}
      searchQuery={state.searchQuery}
      isSearchFocused={state.isSearchFocused}
      profiles={state.profiles}
      onSelect={onSelect}
      autoKeyFailover={autoKeyFailover}
      onAutoKeyFailoverChange={onAutoKeyFailoverChange}
      keyOrder={keyOrder ?? state.keyOrder}
      keySelection={
        state.includeApiKeys || keySelection === undefined ? state.keySelection : keySelection
      }
      onKeySelectionChange={onKeySelectionChange}
      onCreateConnection={onCreateConnection}
      onKeyOrderChange={onKeyOrderChange}
      keyOrderScope={keyOrderScope}
      onApplyProfile={onApplyProfile}
      onEditProfiles={onEditProfiles}
      onCreateProfile={onCreateProfile}
      onEditProfile={onEditProfile}
      explicitActiveKey={state.explicitActiveKey}
      preferredActiveKey={state.preferredActiveKey}
      onActivateKey={state.setActiveKey}
      onFocusSearchInput={state.focusSearchInput}
      registerKeyboardHandler={state.registerKeyboardHandler}
      onShowAll={state.showAll}
      onDrillDown={state.drillDown}
      onRetryProvider={onRetryProvider}
      isRetryingProvider={isRetryingProvider}
      scrolling={scrolling}
      searchAllOnFocus={searchAllOnFocus}
      rootBrowseContent={rootBrowseContent}
      showProfilesSection={showProfilesSection}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  headerActionRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  profilesContainer: {
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  separator: { height: 1, backgroundColor: theme.colors.border },
  sectionHeading: {
    height: MODEL_PICKER_HEADING_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  sectionHeadingCompact: {
    paddingHorizontal: theme.spacing[4],
  },
  sectionHeadingWide: {
    paddingHorizontal: theme.spacing[3],
  },
  sectionHeadingAction: { flexShrink: 0, alignItems: "center", justifyContent: "center" },
  automaticHeader: {
    height: "auto",
    flexDirection: "column",
    alignItems: "stretch",
    paddingVertical: theme.spacing[2],
  },
  sectionHeadingText: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foregroundMuted,
  },
  browserRow: { flexDirection: "row", alignItems: "center", height: MODEL_PICKER_ROW_HEIGHT },
  browserRowStacked: {
    height: "auto",
    minHeight: MODEL_PICKER_ROW_HEIGHT,
    paddingVertical: theme.spacing[2],
  },
  modelRowHoverBoundary: { position: "relative" },
  modelRowProfileActionSlot: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  modelRowProfileActionSlotCompact: {
    right: theme.spacing[4],
  },
  modelRowProfileActionSlotWide: {
    right: theme.spacing[3],
  },
  browserModelRow: {},
  browserRowHovered: {
    backgroundColor: theme.colors.surfaceSelected,
  },
  browserRowHoveredElevated: {
    backgroundColor: theme.colors.surface2,
  },
  browserRowPressed: {
    backgroundColor: theme.colors.surfaceSelected,
  },
  browserRowPressedElevated: {
    backgroundColor: theme.colors.surface2,
  },
  browserRowContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  browserRowContentCompact: {
    paddingHorizontal: theme.spacing[4],
  },
  browserRowContentWide: {
    paddingHorizontal: theme.spacing[3],
  },
  browserRowLeading: {
    width: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  browserRowText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  browserRowTextInline: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: theme.spacing[2],
  },
  browserRowLabel: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
    flexShrink: 1,
  },
  browserRowLabelMuted: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
    flexShrink: 1,
  },
  browserRowTag: {
    alignSelf: "center",
    flexShrink: 0,
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.base,
    backgroundColor: theme.colors.surface2,
  },
  browserRowTagText: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  browserRowDescription: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    // Zero flex-basis lets the label keep its exact natural width whenever it fits while the
    // description fills (and ellipsizes in) the remaining space; only an overlong label shrinks.
    flex: 1,
    minWidth: 0,
  },
  browserRowTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    marginLeft: "auto",
  },
  browserRowSelection: { width: 16, alignItems: "center", justifyContent: "center" },
  drillDownTrailing: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  drillDownCount: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  rowStateInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 1,
    minWidth: 0,
  },
  rowIconButton: {
    width: 24,
    height: 24,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  rowSpinner: { transform: [{ scale: 0.7 }] },
  rowIconButtonHovered: { backgroundColor: theme.colors.surface2 },
  rowIconButtonPressed: { backgroundColor: theme.colors.surface1 },
  // Hidden in style so every pressable branch that applies the style also stops taking taps.
  profileActionHidden: { opacity: 0, pointerEvents: "none" },
  emptyState: { padding: theme.spacing[4], alignItems: "center", gap: theme.spacing[2] },
  emptyStateText: { fontSize: theme.fontSize.base, color: theme.colors.foregroundMuted },
  tooltipText: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  virtualizedModelList: { flex: 1 },
  virtualizedModelListContent: { paddingTop: theme.spacing[1], paddingBottom: theme.spacing[8] },
  virtualizedProviderListContent: { paddingTop: 0 },
  providerIconMuted: { color: theme.colors.foregroundMuted },
  providerIconForeground: { color: theme.colors.foreground },
}));
