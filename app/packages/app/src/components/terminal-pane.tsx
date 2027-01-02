// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { requestTerminalAutofocus } from "./terminal-autofocus";
import { TerminalFind, type TerminalPaneFindHandle } from "@/terminal/find";
import type { TerminalFindResult } from "@/terminal/runtime/terminal-emulator-runtime";
import type { TerminalCharacterWidths } from "@/terminal/character-widths";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { resolveTerminalAppearance } from "@/features/workspaces/terminal-appearance";
import * as Clipboard from "expo-clipboard";
import { Text, View, type LayoutChangeEvent } from "react-native";
import Animated, { runOnJS, useAnimatedReaction } from "react-native-reanimated";
import { StyleSheet, useUnistyles, withUnistyles } from "react-native-unistyles";
import EllipsisIcon from "lucide-react-native/icons/ellipsis";
import {
  DEFAULT_TERMINAL_INPUT_MODE_STATE,
  type TerminalInputModeState,
} from "@getpaseo/protocol/terminal-input-mode";
import { useTranslation } from "react-i18next";
import {
  useHostRuntimeClient,
  useHostRuntimeHelloRejection,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { useHostFeatureAvailability } from "@/runtime/host-features";
import { hasSoftwareKeyboard } from "@/keyboard";
import { useKeyboardShiftStyle } from "@/keyboard/shift";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { useStableEvent } from "@/hooks/use-stable-event";
import {
  type TerminalDataInput,
  hasPendingTerminalModifiers,
  resolvePendingModifierDataInput,
} from "@/utils/terminal-keys";
import {
  createTerminalKeyInput,
  dispatchTerminalKeyInput,
  EMPTY_TERMINAL_KEY_MODIFIERS,
  type TerminalKeyModifierState,
} from "@/terminal/runtime/terminal-key-dispatch";
import {
  getTerminalVirtualKeyboardControlId,
  resolveTerminalKeyBarRows,
  shouldShowTerminalVirtualKeyBar,
  shouldShowTerminalFloatingCopyAction,
  shouldShowTerminalPasteAction,
  type TerminalKeyBarControl,
} from "@/terminal/runtime/terminal-virtual-keyboard";
import { encodeTerminalPaste, pasteTerminalClipboard } from "@/terminal/runtime/terminal-paste";
import {
  TerminalFilePasteQueue,
  TerminalFileTooLargeError,
  terminalFileFromBase64,
  type TerminalFile,
} from "@/terminal/file-paste";
import { useToast } from "@/contexts/toast-context";
import type { DismissToast } from "@/components/toast-host";
import { FileDropZone } from "@/components/file-drop/file-drop-zone";
import { useFileDrop } from "@/components/file-drop/use-file-drop";
import type { DroppedItem } from "@/components/file-drop/types";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { getDesktopHost } from "@/desktop/host";
import { routeTerminalDrop } from "@/terminal/drop/terminal-file-drop";
import { prepareDroppedPathsForTerminal } from "@/terminal/drop/terminal-path";
import { toErrorMessage } from "@/utils/error-messages";
import {
  EMPTY_FOCUS_CLAIM_STATE,
  EMPTY_PALETTE_SYNC_STATE,
  canRequestFocusClaim,
  reconcileFocusClaim,
  resolveTerminalPaletteSync,
  resolveTerminalResizeClaim,
  settleFocusClaim,
} from "./terminal-pane-focus-claim";
import {
  terminalDefaultColorsFromTheme,
  terminalDefaultColorsKey,
} from "@/utils/terminal-default-colors";
import {
  INITIAL_TERMINAL_CONNECTION,
  resolveTerminalConnectionView,
  updateTerminalConnection,
} from "@/terminal/runtime/terminal-connection";
import { TerminalStreamController } from "@/terminal/runtime/terminal-stream-controller";
import { resolveTerminalRestoreOptions } from "@/terminal/runtime/terminal-restore-options";
import { selectPresentedMobilePanel, usePanelStore } from "@/stores/panel-store";
import { useBlockMobilePanelOpenGestures } from "@/mobile-panels/provider";
import { useSessionStore } from "@/stores/session-store";
import { toXtermTheme } from "@/utils/to-xterm-theme";
import TerminalEmulator, { type TerminalEmulatorHandle } from "./terminal-emulator";
import { PanelProgressToast } from "./panel-progress-toast";
import { Button } from "@/components/ui/button";
import {
  queuePendingTerminalInput,
  retryPendingTerminal,
  takePendingTerminalInput,
  usePendingTerminalStore,
  type PendingTerminalInput,
} from "@/terminal/pending-terminals";
import { TerminalFloatingCopyAction, TerminalPasteAction } from "./terminal-copy-paste-actions";
import {
  KeyboardToggleKey,
  VirtualKeyBar,
  VirtualKeyButton,
  VirtualKeyRow,
} from "./virtual-key-bar";
import {
  createTerminalResizeDebouncer,
  type TerminalResizeRequest,
} from "./terminal-resize-debouncer";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useKeyboardFocusSurface } from "@/keyboard";
import { isWeb } from "@/constants/platform";
import {
  applyTerminalRendererReadyChange,
  resolveTerminalStreamTarget,
  shouldShowTerminalLoadingOverlay,
  type TerminalRendererReadyChange,
} from "@/utils/terminal-renderer-readiness";
import { useAppSettings } from "@/hooks/use-settings";
import { classifyForResolution, fetchDaemonResolution } from "@/assistant-file-links/resolver";
import type {
  TerminalLocalFileLinkSource,
  TerminalLocalFileLinkTarget,
} from "@/terminal/local-links/terminal-local-link-provider";
import type { OpenFileDisposition } from "@/workspace/file-open";
import { shouldRouteWorkspaceUrlToProxiedBrowser } from "@/desktop/browser/proxy";
import { openExternalUrl } from "@/utils/open-external-url";

interface TerminalPaneProps {
  serverId: string;
  cwd: string;
  terminalId: string;
  isWorkspaceFocused: boolean;
  isPaneFocused: boolean;
  onOpenFileExplorer: () => void;
  onOpenPath: (target: TerminalLocalFileLinkTarget, disposition: OpenFileDisposition) => void;
  readOnly?: boolean; // watch only: no input reaches the shell
  onOpenBrowserUrl?: (url: string) => void;
}

const TERMINAL_REFIT_DELAYS_MS = [0, 48, 144, 320];
const TERMINAL_RESIZE_DEBOUNCE_MS = 100;

const MODIFIER_LABELS = {
  ctrl: "Ctrl",
  shift: "Shift",
  alt: "Alt",
} as const;

const EMPTY_MODIFIERS = EMPTY_TERMINAL_KEY_MODIFIERS;

type ModifierState = TerminalKeyModifierState;

async function readNativeClipboardImage(): Promise<TerminalFile | null> {
  const image = await Clipboard.getImageAsync({ format: "png" });
  if (!image) {
    return null;
  }
  return terminalFileFromBase64({
    fileName: "clipboard.png",
    mimeType: "image/png",
    data: image.data.slice(image.data.indexOf(",") + 1),
  });
}

/** Receives files dropped on the pane's FileDropZone; the pane routes them by host locality. */
function TerminalFileDropSink({ onFiles }: { onFiles: (items: DroppedItem[]) => void }) {
  useFileDrop({ onGenericFiles: onFiles });
  return null;
}

function terminalScopeKey(input: { serverId: string; cwd: string }): string {
  return `${input.serverId}:${input.cwd}`;
}

interface TerminalModifierButtonProps {
  modifier: keyof ModifierState;
  active: boolean;
  disabled: boolean;
  onToggle: (modifier: keyof ModifierState) => void;
}

function TerminalModifierButton({
  modifier,
  active,
  disabled,
  onToggle,
}: TerminalModifierButtonProps) {
  const handlePress = useCallback(() => onToggle(modifier), [onToggle, modifier]);
  return (
    <VirtualKeyButton
      label={MODIFIER_LABELS[modifier]}
      accessibilityLabel={MODIFIER_LABELS[modifier]}
      testID={`terminal-key-${modifier}`}
      selected={active}
      disabled={disabled}
      onPress={handlePress}
    />
  );
}

interface TerminalKeyButtonProps {
  id: string;
  label: string;
  keyValue: string;
  disabled: boolean;
  onSend: (key: string) => void;
  /** Spoken name, where the drawn label is an abbreviation. */
  name?: string;
  /** Present on keys that repeat while held. */
  onHoldKey?: (key: string) => () => void;
}

function TerminalKeyButton({
  id,
  label,
  keyValue,
  disabled,
  onSend,
  name,
  onHoldKey,
}: TerminalKeyButtonProps) {
  const handlePress = useCallback(() => onSend(keyValue), [onSend, keyValue]);
  const handleHold = useMemo(
    () => (onHoldKey ? () => onHoldKey(keyValue) : undefined),
    [onHoldKey, keyValue],
  );
  return (
    <VirtualKeyButton
      label={label}
      accessibilityLabel={name ?? label}
      onHold={handleHold}
      testID={`terminal-key-${id}`}
      disabled={disabled}
      onPress={handlePress}
    />
  );
}

const ThemedMoreKeysIcon = withUnistyles(EllipsisIcon, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

function TerminalMoreKeysButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <VirtualKeyButton
      accessibilityLabel="More keys"
      testID="terminal-key-more"
      selected={open}
      onPress={onToggle}
    >
      <ThemedMoreKeysIcon size={16} />
    </VirtualKeyButton>
  );
}

function TerminalErrorRow({
  terminalId,
  startError,
  streamError,
}: {
  terminalId: string;
  /** The host did not start the terminal; this one can be tried again. */
  startError: string | null;
  streamError: string | null;
}) {
  const { t } = useTranslation();
  const handleRetry = useCallback(() => retryPendingTerminal(terminalId), [terminalId]);
  const error = startError ?? streamError;
  if (!error) return null;
  return (
    <View style={styles.errorRow} testID="terminal-stream-error">
      <Text style={styles.statusError} numberOfLines={2}>
        {error}
      </Text>
      {startError ? (
        <Button size="sm" variant="outline" onPress={handleRetry}>
          {t("common.actions.retry")}
        </Button>
      ) : null}
    </View>
  );
}

/** The colors this terminal draws, and the key that changes when they do. */
function useTerminalPalette(
  xtermTheme: { foreground?: string; background?: string; cursor?: string },
  theme: { colors: { terminal: { foreground: string; background: string; cursor: string } } },
) {
  const foreground = xtermTheme.foreground ?? theme.colors.terminal.foreground;
  const background = xtermTheme.background ?? theme.colors.terminal.background;
  const cursor = xtermTheme.cursor ?? theme.colors.terminal.cursor;
  const terminalDefaultColors = useMemo(
    () => terminalDefaultColorsFromTheme({ foreground, background, cursor }),
    [background, cursor, foreground],
  );
  const terminalPaletteKey = useMemo(
    () => terminalDefaultColorsKey(terminalDefaultColors),
    [terminalDefaultColors],
  );
  return { terminalDefaultColors, terminalPaletteKey };
}

export function TerminalPane({
  serverId,
  cwd,
  terminalId,
  isWorkspaceFocused,
  isPaneFocused,
  onOpenFileExplorer,
  onOpenPath,
  readOnly = false,
  onOpenBrowserUrl,
}: TerminalPaneProps) {
  const { t } = useTranslation();
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const retainedPanelActive = useRetainedPanelActive();
  const isAppActivelyVisible = useAppActivelyVisible();
  const { theme } = useUnistyles();
  const { settings } = useAppSettings();
  const terminalAppearance = useMemo(
    () =>
      resolveTerminalAppearance({
        theme: toXtermTheme(theme.colors.terminal),
        appearance: settings.terminalAppearance,
        monoFontFamily: settings.monoFontFamily,
        codeFontSize: settings.codeFontSize,
      }),
    [theme, settings.terminalAppearance, settings.monoFontFamily, settings.codeFontSize],
  );
  const xtermTheme = terminalAppearance.xtermTheme;
  const terminalFontFamily = terminalAppearance.fontFamily;
  // The host answers color queries with what this terminal actually draws, including a
  // Terminal Appearance override.
  const { terminalDefaultColors, terminalPaletteKey } = useTerminalPalette(xtermTheme, theme);
  const isMobile = useIsCompactFormFactor();
  const showVirtualKeyBar = shouldShowTerminalVirtualKeyBar({
    hasSoftwareKeyboard,
    isCompact: isMobile,
  });
  const [keyBarWidth, setKeyBarWidth] = useState(0);
  const [moreKeysOpen, setMoreKeysOpen] = useState(false);
  const virtualKeyboardRows = resolveTerminalKeyBarRows({
    isCompact: isMobile,
    availableWidth: keyBarWidth,
    moreOpen: moreKeysOpen,
  });
  const mobileView = usePanelStore(selectPresentedMobilePanel);
  const showMobileAgentList = usePanelStore((state) => state.showMobileAgentList);
  const swipeGesturesEnabled = isMobile;
  const { shift: keyboardShift, style: keyboardPaddingStyle } = useKeyboardShiftStyle({
    mode: "padding",
    enabled: hasSoftwareKeyboard || isMobile,
  });
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const isConnectionRefused = useHostRuntimeHelloRejection(serverId) !== null;
  const isTerminalPresented = retainedPanelActive && isWorkspaceFocused;
  const supportsTerminalRestoreModes = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.["terminal-restore-modes"] === true,
  );
  const supportsTerminalInputModeReplay = useHostFeatureAvailability(
    serverId,
    "terminal-input-mode-replay",
  );
  const supportsTerminalSizeOwnership = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.["terminal-size-ownership"] === true,
  );
  const supportsTerminalPaletteOwnership = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.["terminal-palette-ownership"] === true,
  );
  const characterWidths: TerminalCharacterWidths = useSessionStore((state) =>
    state.sessions[serverId]?.serverInfo?.features?.["terminal-grapheme-widths"] === true
      ? "graphemes"
      : "legacy",
  );
  const setFocusedTerminalId = useSessionStore((state) => state.setFocusedTerminalId);

  const scopeKey = useMemo(() => terminalScopeKey({ serverId, cwd }), [serverId, cwd]);
  const terminalStreamKey = useMemo(() => `${scopeKey}:${terminalId}`, [scopeKey, terminalId]);
  // Keep the latest measured size for whichever client currently owns the pane,
  // but only dedupe resizes that this specific client has already pushed.
  const measuredTerminalSizeRef = useRef<{ rows: number; cols: number } | null>(null);
  const lastSentTerminalSizeRef = useRef<{ rows: number; cols: number } | null>(null);
  const streamControllerRef = useRef<TerminalStreamController | null>(null);
  const [connection, updateConnection] = useReducer(
    updateTerminalConnection,
    INITIAL_TERMINAL_CONNECTION,
  );
  const {
    isReconnecting,
    isAttaching,
    acceptsInput,
    error: streamError,
  } = resolveTerminalConnectionView({ connection, isConnected, isConnectionRefused });
  // Set while the tab is ahead of the host: keys are queued, and nothing is subscribed until
  // the terminal exists.
  const pendingStatus = usePendingTerminalStore(
    (state) => state.terminals[terminalId]?.status ?? null,
  );
  const startError = usePendingTerminalStore((state) => state.terminals[terminalId]?.error ?? null);
  const awaitingHost = pendingStatus === "creating" || pendingStatus === "failed";
  const canType = acceptsInput || pendingStatus !== null;
  const [rendererReadyStreamKey, setRendererReadyStreamKey] = useState<string | null>(null);
  const [modifiers, setModifiers] = useState<ModifierState>(EMPTY_MODIFIERS);
  const [hasSelection, setHasSelection] = useState(false);
  const [hasClipboardText, setHasClipboardText] = useState(false);
  const [hasClipboardImage, setHasClipboardImage] = useState(false);
  const [isKeyboardToggleVisible, setIsKeyboardToggleVisible] = useState(false);
  const [focusRequestToken, setFocusRequestToken] = useState(0);
  const [resizeRequestToken, setResizeRequestToken] = useState(0);
  const toast = useToast();
  const dismissUploadingToastRef = useRef<DismissToast | null>(null);
  const showFileUploading = useStableEvent((uploading: boolean) => {
    dismissUploadingToastRef.current?.();
    dismissUploadingToastRef.current = uploading
      ? toast.show(t("workspace.terminal.uploadingFile"), {
          durationMs: null,
          testID: "terminal-file-uploading",
        })
      : null;
  });
  const reportFileUploaded = useStableEvent(() => {
    toast.show(t("workspace.terminal.fileUploaded"), { variant: "success" });
  });
  const reportFilePasteFailure = useStableEvent((error: unknown) => {
    const reason =
      error instanceof TerminalFileTooLargeError
        ? t("composer.errors.fileTooLarge", { size: "50MB", fileName: error.fileName })
        : toErrorMessage(error);
    toast.error(t("workspace.terminal.pasteFileFailed", { reason }));
  });
  const [filePastes] = useState(
    () =>
      new TerminalFilePasteQueue({
        onUploadingChange: showFileUploading,
        onUploaded: reportFileUploaded,
        onFailure: reportFilePasteFailure,
      }),
  );
  useEffect(() => () => void filePastes.cancel(), [filePastes, terminalStreamKey]);
  useEffect(() => {
    if (!isConnected && filePastes.cancel()) {
      reportFilePasteFailure(new Error(t("workspace.terminal.hostDisconnected")));
    }
  }, [filePastes, isConnected, reportFilePasteFailure, t]);
  // Only the desktop app's own daemon can read files on this machine by path.
  const isLocalHost = useIsLocalDaemon(serverId);
  useBlockMobilePanelOpenGestures(isMobile && isWorkspaceFocused && isPaneFocused && hasSelection);
  const emulatorRef = useRef<TerminalEmulatorHandle>(null);
  const findRef = useRef<TerminalPaneFindHandle>(null);
  const handleFindRequest = useCallback(() => findRef.current?.open(), []);
  const handleFindResult = useCallback(
    (result: TerminalFindResult) => findRef.current?.update(result),
    [],
  );
  const terminalIdRef = useRef<string>(terminalId);
  const terminalPresentedRef = useRef(isTerminalPresented);
  terminalPresentedRef.current = isTerminalPresented;
  const inputModeRef = useRef<TerminalInputModeState>(DEFAULT_TERMINAL_INPUT_MODE_STATE);
  const keyboardRefitTimeoutsRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const lastAutoFocusKeyRef = useRef<string | null>(null);
  const paneFocusResizeClaimRef = useRef(EMPTY_FOCUS_CLAIM_STATE);
  const panePaletteSyncRef = useRef(EMPTY_PALETTE_SYNC_STATE);

  useEffect(() => {
    terminalIdRef.current = terminalId;
    inputModeRef.current = DEFAULT_TERMINAL_INPUT_MODE_STATE;
    setHasSelection(false);
  }, [terminalId]);

  const refreshClipboardAvailability = useCallback(async () => {
    if (!showVirtualKeyBar) {
      setHasClipboardText(false);
      return;
    }
    try {
      const [hasText, hasImage] = await Promise.all([
        Clipboard.hasStringAsync(),
        Clipboard.hasImageAsync(),
      ]);
      setHasClipboardText(hasText);
      setHasClipboardImage(hasImage);
    } catch {
      setHasClipboardText(false);
      setHasClipboardImage(false);
    }
  }, [showVirtualKeyBar]);

  useEffect(() => {
    void refreshClipboardAvailability();
  }, [refreshClipboardAvailability, isAppActivelyVisible]);

  useEffect(() => {
    void refreshClipboardAvailability();
  }, [keyboardInset, refreshClipboardAvailability]);

  useEffect(() => {
    setIsKeyboardToggleVisible(isKeyboardVisible);
  }, [isKeyboardVisible]);

  const handleSelectionChange = useCallback((nextHasSelection: boolean) => {
    setHasSelection(nextHasSelection);
  }, []);

  const requestTerminalFocus = useCallback(() => {
    setFocusRequestToken((current) => current + 1);
  }, []);
  const requestTerminalReflow = useCallback(() => {
    setResizeRequestToken((current) => current + 1);
  }, []);
  useEffect(() => {
    if (!isMobile || !isWorkspaceFocused || mobileView === "agent") {
      return;
    }
    emulatorRef.current?.blur();
  }, [isMobile, isWorkspaceFocused, mobileView]);
  const handleRendererReadyChange = useCallback(
    (change: TerminalRendererReadyChange) => {
      if (!change.isReady && change.streamKey === terminalStreamKey) findRef.current?.reset();
      setRendererReadyStreamKey((current) => applyTerminalRendererReadyChange(current, change));
    },
    [terminalStreamKey],
  );

  useEffect(() => {
    if (isMobile || !isPaneFocused || !isTerminalPresented || !terminalId) {
      lastAutoFocusKeyRef.current = null;
      if (!isTerminalPresented || !isPaneFocused) setFocusRequestToken(0);
      return;
    }
    if (rendererReadyStreamKey !== terminalStreamKey) {
      return;
    }
    const focusKey = `${scopeKey}:${terminalId}`;
    if (lastAutoFocusKeyRef.current === focusKey) return;
    function focus() {
      requestTerminalFocus();
      lastAutoFocusKeyRef.current = focusKey;
    }
    if (isWeb) return requestTerminalAutofocus(focus);
    focus();
  }, [
    isMobile,
    isPaneFocused,
    isTerminalPresented,
    rendererReadyStreamKey,
    requestTerminalFocus,
    scopeKey,
    terminalId,
    terminalStreamKey,
  ]);

  useKeyboardFocusSurface("terminal", isTerminalPresented && isPaneFocused && terminalId != null);

  useEffect(() => {
    const canRequest = canRequestFocusClaim({
      isWorkspaceFocused: isTerminalPresented,
      isPaneFocused,
      isAppActivelyVisible,
      isClientReady: client !== null,
      isConnected,
      isRendererReady: rendererReadyStreamKey === terminalStreamKey,
    });
    const step = reconcileFocusClaim(paneFocusResizeClaimRef.current, {
      key: !isPaneFocused || !terminalId ? null : `${scopeKey}:${terminalId}`,
      canRequest,
    });
    paneFocusResizeClaimRef.current = step.state;
    if (step.shouldRequest) {
      lastSentTerminalSizeRef.current = null;
      requestTerminalReflow();
      emulatorRef.current?.claimSize();
    }
  }, [
    client,
    isAppActivelyVisible,
    isConnected,
    isPaneFocused,
    isTerminalPresented,
    rendererReadyStreamKey,
    requestTerminalReflow,
    scopeKey,
    terminalId,
    terminalStreamKey,
  ]);

  const syncTerminalPalette = useStableEvent((options?: { forceClaim?: boolean }) => {
    const step = resolveTerminalPaletteSync(panePaletteSyncRef.current, {
      terminalKey: terminalId ? `${scopeKey}:${terminalId}` : null,
      paletteKey: terminalPaletteKey,
      forceClaim: options?.forceClaim,
      supportsTerminalPaletteOwnership,
      readiness: {
        isWorkspaceFocused: isTerminalPresented,
        isPaneFocused,
        isAppActivelyVisible,
        isClientReady: client !== null,
        isConnected,
      },
    });
    panePaletteSyncRef.current = step.state;
    if (step.shouldSend && client && terminalId) {
      client.sendTerminalInput(terminalId, {
        type: "palette",
        defaultColors: terminalDefaultColors,
        intent: step.intent,
      });
    }
  });

  useEffect(() => {
    syncTerminalPalette();
  }, [
    client,
    isAppActivelyVisible,
    isConnected,
    isPaneFocused,
    isTerminalPresented,
    scopeKey,
    supportsTerminalPaletteOwnership,
    syncTerminalPalette,
    terminalId,
    terminalPaletteKey,
  ]);

  const handleTerminalFocus = useCallback(() => {
    if (isWorkspaceFocused && isPaneFocused) {
      setFocusedTerminalId(serverId, terminalId);
    }
    lastSentTerminalSizeRef.current = null;
    syncTerminalPalette({ forceClaim: true });
    requestTerminalReflow();
    emulatorRef.current?.claimSize();
  }, [
    isPaneFocused,
    isWorkspaceFocused,
    requestTerminalReflow,
    serverId,
    setFocusedTerminalId,
    syncTerminalPalette,
    terminalId,
  ]);

  const clearKeyboardRefitTimeouts = useCallback(() => {
    if (keyboardRefitTimeoutsRef.current.length === 0) {
      return;
    }
    for (const handle of keyboardRefitTimeoutsRef.current) {
      clearTimeout(handle);
    }
    keyboardRefitTimeoutsRef.current = [];
  }, []);

  const pulseKeyboardRefits = useCallback(() => {
    clearKeyboardRefitTimeouts();
    requestTerminalReflow();
    keyboardRefitTimeoutsRef.current = TERMINAL_REFIT_DELAYS_MS.map((delayMs, index) =>
      setTimeout(() => {
        requestTerminalReflow();
        if (index === TERMINAL_REFIT_DELAYS_MS.length - 1) {
          emulatorRef.current?.claimSize();
        }
      }, delayMs),
    );
  }, [clearKeyboardRefitTimeouts, requestTerminalReflow]);

  const handleKeyboardChange = useCallback(
    (nextShift: number) => {
      setKeyboardInset(hasSoftwareKeyboard || isMobile ? nextShift : 0);
      setIsKeyboardVisible(nextShift > 0);
      pulseKeyboardRefits();
    },
    [isMobile, pulseKeyboardRefits],
  );

  useEffect(() => {
    return () => clearKeyboardRefitTimeouts();
  }, [clearKeyboardRefitTimeouts]);

  useAnimatedReaction(
    () => Math.round(keyboardShift.value),
    (next, prev) => {
      if (next === prev) {
        return;
      }
      runOnJS(handleKeyboardChange)(next);
    },
    [handleKeyboardChange],
  );

  const handleStreamExit = useStableEvent((exitedTerminalId: string) => {
    if (terminalIdRef.current === exitedTerminalId) emulatorRef.current?.clear();
    setModifiers({ ...EMPTY_MODIFIERS });
  });

  useEffect(() => {
    measuredTerminalSizeRef.current = null;
    lastSentTerminalSizeRef.current = null;
  }, [scopeKey]);

  const getPreferredStreamSize = useStableEvent(() => {
    if (
      !canRequestFocusClaim({
        isWorkspaceFocused: terminalPresentedRef.current,
        isPaneFocused,
        isAppActivelyVisible,
        isClientReady: client !== null,
        isConnected,
        isRendererReady: rendererReadyStreamKey === terminalStreamKey,
      })
    ) {
      return null;
    }
    return measuredTerminalSizeRef.current;
  });

  const handleStreamOutput = useStableEvent(
    ({ terminalId: outputTerminalId, data }: { terminalId: string; data: Uint8Array }) => {
      if (terminalIdRef.current !== outputTerminalId) {
        return;
      }
      emulatorRef.current?.writeOutput(data);
    },
  );

  const getStreamRestoreOptions = useStableEvent(() =>
    resolveTerminalRestoreOptions({
      supportsTerminalRestoreModes,
      scrollbackLines: settings.terminalScrollbackLines,
      canClaimSize: canRequestFocusClaim({
        isWorkspaceFocused: terminalPresentedRef.current,
        isPaneFocused,
        isAppActivelyVisible,
        isClientReady: client !== null,
        isConnected,
        isRendererReady: rendererReadyStreamKey === terminalStreamKey,
      }),
      size: measuredTerminalSizeRef.current,
    }),
  );

  useEffect(() => {
    streamControllerRef.current?.dispose();
    streamControllerRef.current = null;

    if (!client || !isConnected) {
      updateConnection({ type: "disconnected" });
      return;
    }

    const controller = new TerminalStreamController({
      client,
      getPreferredSize: getPreferredStreamSize,
      onOutput: handleStreamOutput,
      onReplay: ({ terminalId: id, replay }) =>
        terminalIdRef.current === id ? emulatorRef.current?.replay(replay) : undefined,
      onExit: handleStreamExit,
      getRestoreOptions: getStreamRestoreOptions,
      onStatusChange: (stream) => updateConnection({ type: "stream", stream }),
    });

    streamControllerRef.current = controller;

    return () => {
      controller.dispose();
      if (streamControllerRef.current === controller) {
        streamControllerRef.current = null;
      }
    };
  }, [
    client,
    getPreferredStreamSize,
    getStreamRestoreOptions,
    handleStreamOutput,
    handleStreamExit,
    isConnected,
  ]);

  useEffect(() => {
    const nextTerminalId = resolveTerminalStreamTarget({
      terminalId,
      terminalStreamKey,
      rendererReadyStreamKey,
      isWorkspaceFocused,
    });
    streamControllerRef.current?.setTerminal({
      terminalId: awaitingHost ? null : nextTerminalId,
    });
  }, [
    awaitingHost,
    client,
    isConnected,
    isWorkspaceFocused,
    rendererReadyStreamKey,
    terminalId,
    terminalStreamKey,
  ]);

  const sendInput = useStableEvent((entry: PendingTerminalInput) => {
    if (readOnlyRef.current) return; // watch only: dropped
    if (queuePendingTerminalInput(terminalIdRef.current, entry)) return;
    if (!client || !acceptsInput) return;
    const sendData = (data: string) =>
      client.sendTerminalInput(terminalIdRef.current, { type: "input", data });
    if (entry.type === "data") {
      sendData(entry.data);
      return;
    }
    dispatchTerminalKeyInput({
      keyInput: entry.input,
      inputMode: inputModeRef.current,
      sendData,
    });
  });

  useEffect(() => {
    if (pendingStatus !== "created" || !acceptsInput) return;
    // The size sent while the terminal did not exist went nowhere.
    lastSentTerminalSizeRef.current = null;
    for (const entry of takePendingTerminalInput(terminalId)) sendInput(entry);
  }, [acceptsInput, pendingStatus, sendInput, terminalId]);

  const clearPendingModifiers = useCallback(() => {
    setModifiers({ ...EMPTY_MODIFIERS });
  }, []);

  const sendTerminalKey = useCallback(
    (input: { key: string; ctrl: boolean; shift: boolean; alt: boolean; meta?: boolean }) => {
      if (input.ctrl && input.key.toLowerCase() === "c") {
        filePastes.cancel();
      }
      sendInput({
        type: "key",
        input: createTerminalKeyInput({
          key: input.key,
          modifiers: { ctrl: input.ctrl, shift: input.shift, alt: input.alt },
          meta: input.meta,
        }),
      });
    },
    [filePastes, sendInput],
  );

  const handleTerminalData = useCallback(
    async (input: TerminalDataInput) => {
      const { data } = input;
      if (data.length === 0 || !canType) {
        return;
      }
      // Ctrl+C abandons file pastes that have not landed yet.
      if (data.includes("\x03")) {
        filePastes.cancel();
      }

      if (hasPendingTerminalModifiers(modifiers)) {
        const pendingResolution = resolvePendingModifierDataInput({
          ...input,
          pendingModifiers: modifiers,
        });
        if (pendingResolution.mode === "key") {
          sendTerminalKey({
            key: pendingResolution.key,
            ctrl: modifiers.ctrl,
            shift: modifiers.shift,
            alt: modifiers.alt,
            meta: false,
          });
          clearPendingModifiers();
          return;
        }

        if (pendingResolution.clearPendingModifiers) {
          clearPendingModifiers();
        }
      }

      sendInput({ type: "data", data });
    },
    [canType, clearPendingModifiers, filePastes, modifiers, sendInput, sendTerminalKey],
  );

  const pasteTerminalText = useStableEvent((text: string) => {
    sendInput({
      type: "data",
      data: encodeTerminalPaste({
        text,
        bracketedPaste: inputModeRef.current.bracketedPaste ?? false,
      }),
    });
  });

  const handleFilePaste = useStableEvent((file: Promise<TerminalFile | null>) => {
    filePastes.add(file, {
      upload: async (upload) => {
        if (!client || !acceptsInput) {
          throw new Error(t("workspace.terminal.hostDisconnected"));
        }
        const response = await client.uploadFile(upload);
        if (!response.file) {
          throw new Error(response.error ?? "Upload failed");
        }
        return response.file.path;
      },
      paste: pasteTerminalText,
    });
  });

  const handleDroppedFiles = useStableEvent((items: DroppedItem[]) => {
    if (!acceptsInput) {
      return;
    }
    const bridge = getDesktopHost();
    const paths: string[] = [];
    for (const item of items) {
      const delivery = routeTerminalDrop(item, { hostIsLocal: isLocalHost, bridge });
      if (delivery.kind === "path") {
        paths.push(delivery.path);
      } else {
        handleFilePaste(delivery.read());
      }
    }
    if (paths.length > 0) {
      pasteTerminalText(prepareDroppedPathsForTerminal(paths));
    }
    requestTerminalFocus();
  });

  const sendTerminalResize = useStableEvent((input: TerminalResizeRequest) => {
    const nextSize = { rows: input.rows, cols: input.cols };
    const claim = resolveTerminalResizeClaim({
      size: nextSize,
      previousSentSize: lastSentTerminalSizeRef.current,
      shouldClaim: input.shouldClaim,
      forceClaim: input.forceClaim ?? false,
      supportsTerminalSizeOwnership,
      readiness: {
        isWorkspaceFocused: isTerminalPresented,
        isPaneFocused,
        isAppActivelyVisible,
        isClientReady: client !== null,
        isConnected,
        isRendererReady: rendererReadyStreamKey === terminalStreamKey,
      },
    });
    let sent = false;
    if (client && terminalId && claim.shouldSend) {
      lastSentTerminalSizeRef.current = nextSize;
      client.sendTerminalInput(terminalId, {
        type: "resize",
        rows: input.rows,
        cols: input.cols,
        intent: claim.intent,
      });
      sent = true;
    }
    const requestedKey = paneFocusResizeClaimRef.current.requestedKey;
    if (requestedKey && claim.intent === "claim") {
      paneFocusResizeClaimRef.current = settleFocusClaim(paneFocusResizeClaimRef.current, {
        key: requestedKey,
        sent,
      });
    }
  });

  const terminalResizeDebouncer = useMemo(
    () =>
      createTerminalResizeDebouncer({
        delayMs: TERMINAL_RESIZE_DEBOUNCE_MS,
        emit: sendTerminalResize,
      }),
    [sendTerminalResize],
  );

  useEffect(
    () => () => terminalResizeDebouncer.cancel(),
    [terminalResizeDebouncer, terminalStreamKey],
  );

  const handleTerminalResize = useStableEvent((input: TerminalResizeRequest) => {
    if (input.rows <= 0 || input.cols <= 0) {
      return;
    }
    const nextResize = {
      ...input,
      rows: Math.floor(input.rows),
      cols: Math.floor(input.cols),
    };
    measuredTerminalSizeRef.current = { rows: nextResize.rows, cols: nextResize.cols };
    terminalResizeDebouncer.schedule(nextResize);
  });

  const handleTerminalKey = useCallback(
    async (input: { key: string; ctrl: boolean; shift: boolean; alt: boolean; meta: boolean }) => {
      sendTerminalKey(input);
    },
    [sendTerminalKey],
  );

  const handlePendingModifiersConsumed = useCallback(() => {
    clearPendingModifiers();
  }, [clearPendingModifiers]);

  const handleTerminalPaste = useCallback(() => {
    if (!acceptsInput) {
      return;
    }
    requestTerminalReflow();
    const image = pasteTerminalClipboard({
      clipboard: { readText: () => Clipboard.getStringAsync() },
      terminal: { paste: (text) => emulatorRef.current?.paste(text) },
    })
      .catch(() => false)
      .then((pastedText) => (pastedText ? null : readNativeClipboardImage()));
    handleFilePaste(image);
    void image.catch(() => null).then(() => refreshClipboardAvailability());
  }, [acceptsInput, handleFilePaste, requestTerminalReflow, refreshClipboardAvailability]);

  const handleTerminalCopy = useCallback(() => {
    void emulatorRef.current
      ?.copySelection({
        writeText: async (text: string) => {
          await Clipboard.setStringAsync(text);
        },
      })
      .then(() => refreshClipboardAvailability());
  }, [refreshClipboardAvailability]);

  const handleKeyboardToggle = useCallback(() => {
    if (isKeyboardToggleVisible) {
      setIsKeyboardToggleVisible(false);
      emulatorRef.current?.blur();
      requestTerminalReflow();
      return;
    }

    setIsKeyboardToggleVisible(true);
    emulatorRef.current?.showKeyboard();
    requestTerminalReflow();
  }, [isKeyboardToggleVisible, requestTerminalReflow]);

  const handleInputModeChange = useCallback((state: TerminalInputModeState) => {
    inputModeRef.current = state;
  }, []);
  const handleResolveLocalFileLink = useCallback(
    async (source: TerminalLocalFileLinkSource): Promise<TerminalLocalFileLinkTarget | null> => {
      const resolution = classifyForResolution(
        { href: source.text, text: source.text, sourceType: "inline-code" },
        { workspaceRoot: cwd },
      );
      if (resolution.kind === "resolved") {
        return resolution.value.kind === "file" ? resolution.value.target : null;
      }
      if (!client) {
        return null;
      }
      try {
        return await fetchDaemonResolution({
          ambiguousQuery: resolution.ambiguousQuery,
          token: resolution.token,
          target: resolution.target,
          workspaceRoot: cwd,
          getDirectorySuggestions: (input) => client.getDirectorySuggestions(input),
        });
      } catch {
        return null;
      }
    },
    [client, cwd],
  );
  const toggleModifier = useCallback(
    (modifier: keyof ModifierState) => {
      setModifiers((current) => ({ ...current, [modifier]: !current[modifier] }));
      requestTerminalFocus();
      requestTerminalReflow();
    },
    [requestTerminalFocus, requestTerminalReflow],
  );

  const sendVirtualKey = useCallback(
    (key: string) => {
      sendTerminalKey({
        key,
        ctrl: modifiers.ctrl,
        shift: modifiers.shift,
        alt: modifiers.alt,
        meta: false,
      });
      clearPendingModifiers();
      requestTerminalFocus();
      requestTerminalReflow();
    },
    [
      clearPendingModifiers,
      modifiers.alt,
      modifiers.ctrl,
      modifiers.shift,
      requestTerminalFocus,
      requestTerminalReflow,
      sendTerminalKey,
    ],
  );

  // A held key keeps the modifiers it started with, including a one-shot one.
  const holdVirtualKey = useCallback(
    (key: string) => {
      const held = { key, ...modifiers, meta: false };
      sendVirtualKey(key);
      return () => sendTerminalKey(held);
    },
    [modifiers, sendTerminalKey, sendVirtualKey],
  );

  const toggleMoreKeys = useCallback(() => {
    setMoreKeysOpen((open) => !open);
    requestTerminalFocus();
    requestTerminalReflow();
  }, [requestTerminalFocus, requestTerminalReflow]);

  const containerStyle = useMemo(
    () => [styles.container, keyboardPaddingStyle],
    [keyboardPaddingStyle],
  );

  const handleKeyBarLayout = useCallback((event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0) setKeyBarWidth(width);
  }, []);

  const handleSwipeRight = useCallback(() => {
    if (!swipeGesturesEnabled) return;
    emulatorRef.current?.blur();
    showMobileAgentList();
  }, [swipeGesturesEnabled, showMobileAgentList]);

  const handleSwipeLeft = useCallback(() => {
    if (!swipeGesturesEnabled) return;
    emulatorRef.current?.blur();
    onOpenFileExplorer();
  }, [swipeGesturesEnabled, onOpenFileExplorer]);
  const showPasteAction = shouldShowTerminalPasteAction({ hasSoftwareKeyboard });
  const showFloatingCopyAction = shouldShowTerminalFloatingCopyAction({
    hasSelection,
    hasSoftwareKeyboard,
  });

  const renderVirtualKeyboardControl = (control: TerminalKeyBarControl) => {
    const controlId = getTerminalVirtualKeyboardControlId(control);
    switch (control.type) {
      case "key":
        return (
          <TerminalKeyButton
            key={controlId}
            id={control.button.id}
            label={control.button.label}
            keyValue={control.button.key}
            disabled={!canType}
            onSend={sendVirtualKey}
            name={"name" in control.button ? control.button.name : undefined}
            onHoldKey={control.button.key.startsWith("Arrow") ? holdVirtualKey : undefined}
          />
        );
      case "modifier":
        return (
          <TerminalModifierButton
            key={controlId}
            modifier={control.modifier}
            active={modifiers[control.modifier]}
            disabled={!canType}
            onToggle={toggleModifier}
          />
        );
      case "paste":
        return showPasteAction ? (
          <TerminalPasteAction
            key={controlId}
            disabled={!acceptsInput || !(hasClipboardText || hasClipboardImage)}
            onPaste={handleTerminalPaste}
          />
        ) : null;
      case "keyboardToggle":
        return (
          <KeyboardToggleKey
            key={controlId}
            isKeyboardVisible={isKeyboardToggleVisible}
            onToggle={handleKeyboardToggle}
            showLabel="Show keyboard"
            hideLabel="Hide keyboard"
            testID="terminal-keyboard-toggle"
          />
        );
      case "more":
        return (
          <TerminalMoreKeysButton key={controlId} open={moreKeysOpen} onToggle={toggleMoreKeys} />
        );
    }
  };
  const showLoadingOverlay = shouldShowTerminalLoadingOverlay({
    isWorkspaceFocused: isTerminalPresented,
    isReconnecting,
    hasStreamError: Boolean(streamError),
    isAttaching,
    rendererReadyStreamKey,
    terminalStreamKey,
  });

  const handleOpenExternalUrl = useCallback(
    async (url: string) => {
      if (onOpenBrowserUrl && shouldRouteWorkspaceUrlToProxiedBrowser({ serverId, url })) {
        onOpenBrowserUrl(url);
        return;
      }
      await openExternalUrl(url);
    },
    [onOpenBrowserUrl, serverId],
  );

  return (
    <Animated.View style={containerStyle}>
      <FileDropZone style={styles.outputContainer}>
        <TerminalFileDropSink onFiles={handleDroppedFiles} />
        <View style={styles.terminalGestureContainer}>
          <TerminalEmulator
            ref={emulatorRef}
            dom={TERMINAL_EMULATOR_DOM_PROPS}
            streamKey={terminalStreamKey}
            supportsTerminalInputModeReplay={supportsTerminalInputModeReplay}
            characterWidths={characterWidths}
            testId="terminal-surface"
            xtermTheme={xtermTheme}
            scrollbackLines={settings.terminalScrollbackLines}
            fontFamily={terminalFontFamily}
            fontSize={terminalAppearance.fontSize}
            keyboardInset={keyboardInset}
            isKeyboardVisible={isKeyboardVisible}
            swipeGesturesEnabled={swipeGesturesEnabled}
            onRendererReadyChange={handleRendererReadyChange}
            onSwipeRight={handleSwipeRight}
            onSwipeLeft={handleSwipeLeft}
            onFindRequest={handleFindRequest}
            onFindResult={handleFindResult}
            onInput={handleTerminalData}
            onFocus={handleTerminalFocus}
            onResize={handleTerminalResize}
            onTerminalKey={handleTerminalKey}
            onFilePaste={handleFilePaste}
            onInputModeChange={handleInputModeChange}
            onSelectionChange={handleSelectionChange}
            onResolveLocalFileLink={handleResolveLocalFileLink}
            onOpenLocalFileLink={onOpenPath}
            onOpenExternalUrl={handleOpenExternalUrl}
            onPendingModifiersConsumed={handlePendingModifiersConsumed}
            pendingModifiers={modifiers}
            focusRequestToken={focusRequestToken}
            resizeRequestToken={resizeRequestToken}
          />
        </View>

        <TerminalFind
          key={terminalStreamKey}
          ref={findRef}
          terminal={emulatorRef}
          active={
            isTerminalPresented && isPaneFocused && rendererReadyStreamKey === terminalStreamKey
          }
          focusTerminal={requestTerminalFocus}
        />

        {showLoadingOverlay ? (
          <View style={styles.attachOverlay} pointerEvents="none" testID="terminal-attach-loading">
            <LoadingSpinner size="small" color={theme.colors.foregroundMuted} />
          </View>
        ) : null}

        {showFloatingCopyAction ? (
          <View pointerEvents="box-none" style={styles.floatingCopyContainer}>
            <TerminalFloatingCopyAction hasSelection={hasSelection} onCopy={handleTerminalCopy} />
          </View>
        ) : null}

        <PanelProgressToast panel="terminal" progress={isReconnecting ? "reconnecting" : null} />
      </FileDropZone>

      <TerminalErrorRow terminalId={terminalId} startError={startError} streamError={streamError} />

      {showVirtualKeyBar ? (
        <VirtualKeyBar
          onRowsLayout={handleKeyBarLayout}
          testID="terminal-virtual-keyboard"
          rowsTestID={
            hasSoftwareKeyboard && !isMobile ? "terminal-virtual-keyboard-native-wide" : undefined
          }
        >
          {virtualKeyboardRows.map((row) => (
            <VirtualKeyRow key={row.map(getTerminalVirtualKeyboardControlId).join(":")}>
              {row.map(renderVirtualKeyboardControl)}
            </VirtualKeyRow>
          ))}
        </VirtualKeyBar>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surface0,
  },
  outputContainer: {
    flex: 1,
    minHeight: 0,
    position: "relative",
    backgroundColor: theme.colors.background,
  },
  terminalGestureContainer: {
    flex: 1,
    minHeight: 0,
  },
  attachOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.16)",
  },
  floatingCopyContainer: {
    position: "absolute",
    right: theme.spacing[3],
    bottom: theme.spacing[12],
    zIndex: 2,
  },
  errorRow: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  statusError: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[4],
  },
  stateText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));

const TERMINAL_EMULATOR_DOM_PROPS = {
  style: { flex: 1 },
  matchContents: false,
  scrollEnabled: true,
  nestedScrollEnabled: true,
  overScrollMode: "never" as const,
  bounces: false,
  automaticallyAdjustContentInsets: false,
  contentInsetAdjustmentBehavior: "never" as const,
};
