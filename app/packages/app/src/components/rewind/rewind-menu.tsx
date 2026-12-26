// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { memo, useCallback, useMemo, useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import FileText from "lucide-react-native/icons/file-text";
import Layers from "lucide-react-native/icons/layers";
import MessageSquare from "lucide-react-native/icons/message-square";
import Undo2 from "lucide-react-native/icons/undo-2";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { useIsCompactFormFactor } from "@/constants/layout";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type RewindMode, useRewindMenuItems } from "./use-rewind-capabilities";
import type { AgentCapabilityFlags } from "@getpaseo/protocol/agent-types";
import { RestoreReview } from "./restore-review";
import type { AgentRewindPreview } from "@getpaseo/protocol/messages";
import {
  AgentUndoWorkflowTarget,
  type AgentUndoIdentity,
} from "@/features/agent-session/agent-app-actions/workspace/index";

interface RewindMenuProps {
  capabilities: AgentCapabilityFlags;
  rewoundText: string;
  onRewind: (input: {
    mode: RewindMode;
    rewoundText: string;
    reviewToken?: string;
    providerRestore?: boolean;
  }) => Promise<void> | void;
  /** The computer can run the provider's own file rewind when a review is refused. */
  providerRestore?: boolean;
  onPreview?: (mode: "files" | "both") => Promise<AgentRewindPreview>;
  onAlternative?: (target: "tab" | "workspace") => Promise<void> | void;
  isPending?: boolean;
  testID?: string;
  targetKey?: string;
  workflowIdentity?: AgentUndoIdentity;
}

const ThemedMessageSquare = withUnistyles(MessageSquare);
const ThemedFileText = withUnistyles(FileText);
const ThemedLayers = withUnistyles(Layers);
const ThemedUndo = withUnistyles(Undo2);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function getIcon(mode: RewindMode): ReactElement {
  switch (mode) {
    case "conversation":
      return <ThemedMessageSquare size={16} uniProps={foreground} />;
    case "files":
      return <ThemedFileText size={16} uniProps={foreground} />;
    case "both":
      return <ThemedLayers size={16} uniProps={foreground} />;
  }
}

/** Offered only beside a refused review, and only where this computer can do it. */
function offeredWhenRefused(
  supported: boolean,
  preview: { refused?: boolean } | null,
  restore: () => void,
): (() => void) | undefined {
  return supported && preview?.refused ? restore : undefined;
}

const RewindTrigger = memo(function RewindTrigger({
  compact,
  isLocked,
  testID,
}: {
  compact: boolean;
  isLocked: boolean;
  testID: string;
}) {
  const { t } = useTranslation();
  const triggerStyle = useCallback(
    () => [
      styles.trigger,
      compact && styles.touchTrigger,
      isLocked ? styles.triggerDisabled : null,
    ],
    [compact, isLocked],
  );
  const tooltipContent = useMemo(
    () => (
      <TooltipContent side="top" align="center" offset={8}>
        <Text style={styles.tooltipText}>{t("rewind.tooltip")}</Text>
      </TooltipContent>
    ),
    [t],
  );
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <View style={styles.triggerSlot} collapsable={false}>
          <DropdownMenuTrigger
            accessibilityLabel={t("rewind.tooltip")}
            accessibilityRole="button"
            disabled={isLocked}
            style={triggerStyle}
            testID={`${testID}-trigger`}
          >
            {({ hovered, open }) => (
              <ThemedUndo size={16} uniProps={hovered || open ? foreground : muted} />
            )}
          </DropdownMenuTrigger>
        </View>
      </TooltipTrigger>
      {tooltipContent}
    </Tooltip>
  );
});

export const RewindMenu = memo(function RewindMenu({
  capabilities,
  rewoundText,
  onRewind,
  onPreview,
  onAlternative,
  providerRestore = false,
  isPending: isPendingProp = false,
  testID = "rewind-menu",
  targetKey = rewoundText,
  workflowIdentity,
}: RewindMenuProps) {
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const items = useRewindMenuItems(capabilities);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const requestSerial = useRef(0);
  const applying = useRef(false);
  const [preview, setPreview] = useState<{
    target: string;
    mode: RewindMode;
    value?: AgentRewindPreview;
    error?: string;
    /** The review itself was refused; a failed restore is not offered another way. */
    refused?: boolean;
  } | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<RewindMode | null>(null);
  const [review, setReview] = useState<{ mode: RewindMode; text: string; target: string } | null>(
    null,
  );
  const reviewedMode =
    review?.text === rewoundText &&
    review.target === targetKey &&
    items.some((item) => item.mode === review.mode)
      ? review.mode
      : null;
  const reviewedPreview = preview?.target === targetKey ? preview : null;
  const handleAlternative = useCallback(
    (target: "tab" | "workspace") => {
      requestSerial.current++;
      setIsOpen(false);
      setReview(null);
      setPreview(null);
      void onAlternative?.(target);
    },
    [onAlternative],
  );
  const backToChoices = useCallback(() => {
    requestSerial.current++;
    setReview(null);
    setPreview(null);
  }, []);
  const isLocked = isPendingProp || pendingMode !== null;
  const restoreWithProvider = useCallback(async () => {
    if (isLocked || applying.current || !reviewedMode) return;
    applying.current = true;
    setPendingMode(reviewedMode);
    try {
      await onRewind({ mode: reviewedMode, rewoundText, providerRestore: true });
      if (currentTarget.current === targetKey) {
        setReview(null);
        setIsOpen(false);
      }
    } catch {
      // The toast says what happened. Back leaves the choice without trying again.
    } finally {
      applying.current = false;
      setPendingMode(null);
    }
  }, [isLocked, reviewedMode, onRewind, rewoundText, targetKey]);
  const onProviderRestore = offeredWhenRefused(
    providerRestore,
    reviewedPreview,
    restoreWithProvider,
  );

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && pendingMode !== null) return;
      if (!next) {
        requestSerial.current++;
        setReview(null);
        setPreview(null);
      }
      setIsOpen(next);
    },
    [pendingMode],
  );
  const openWorkflowChoices = useCallback(() => {
    if (isLocked || applying.current) return false;
    handleOpenChange(true);
    return true;
  }, [isLocked, handleOpenChange]);

  const handleSelect = useCallback(
    (mode: RewindMode) => async () => {
      if (isLocked || applying.current || (mode !== "conversation" && preview?.error)) return;
      applying.current = true;
      setPendingMode(mode);
      let restored = false;
      try {
        if (
          mode !== "conversation" &&
          (!preview?.value || preview.target !== targetKey || preview.mode !== mode)
        )
          return;
        await onRewind({
          mode,
          rewoundText,
          ...(mode !== "conversation" ? { reviewToken: preview!.value!.reviewToken } : {}),
        });
        restored = true;
      } catch {
        // useRewindAgentMutation owns the toast; the menu only owns flow state.
        if (mode !== "conversation" && currentTarget.current === targetKey)
          setPreview((previous) =>
            previous?.target === targetKey
              ? {
                  ...previous,
                  error: t("contextControls.restoreStopped"),
                }
              : previous,
          );
      } finally {
        applying.current = false;
        setPendingMode(null);
        if ((restored || mode === "conversation") && currentTarget.current === targetKey) {
          setReview(null);
          setIsOpen(false);
        }
      }
    },
    [isLocked, onRewind, rewoundText, preview, targetKey, t],
  );
  const reviewMode = useCallback(
    (mode: RewindMode) => async () => {
      if (isLocked) return;
      const serial = ++requestSerial.current;
      setReview({ mode, text: rewoundText, target: targetKey });
      setPreview(null);
      if (mode === "conversation") return;
      setPendingMode(mode);
      try {
        if (!onPreview)
          throw new Error("Protected file restoration is unavailable on this computer.");
        const value = await onPreview(mode);
        if (serial === requestSerial.current && currentTarget.current === targetKey)
          setPreview({ target: targetKey, mode, value });
      } catch (error) {
        if (serial === requestSerial.current && currentTarget.current === targetKey)
          setPreview({
            target: targetKey,
            mode,
            error: error instanceof Error ? error.message : "Protected restoration is unavailable.",
            refused: true,
          });
      } finally {
        setPendingMode(null);
      }
    },
    [isLocked, rewoundText, targetKey, onPreview],
  );

  if (items.length === 0) {
    return null;
  }

  return (
    <>
      {workflowIdentity ? (
        <AgentUndoWorkflowTarget
          identity={workflowIdentity}
          available={!isLocked}
          open={openWorkflowChoices}
        />
      ) : null}
      <DropdownMenu open={isOpen} onOpenChange={handleOpenChange}>
        <RewindTrigger compact={compact} isLocked={isLocked} testID={testID} />
        <DropdownMenuContent
          scrollable
          align="end"
          minWidth={220}
          side="bottom"
          testID={`${testID}-content`}
        >
          <View style={styles.warningHeader}>
            <Text style={styles.warningText}>{t("rewind.warning")}</Text>
            {items.some((item) => item.mode !== "conversation") ? (
              <Text style={styles.warningText}>{t("rewind.scopeWarning")}</Text>
            ) : null}
          </View>
          <DropdownMenuSeparator />
          {reviewedMode ? (
            <RestoreReview
              mode={reviewedMode}
              preview={reviewedPreview?.value}
              error={reviewedPreview?.error}
              busy={isLocked}
              compact={compact}
              onRestore={handleSelect(reviewedMode)}
              onBack={backToChoices}
              onProviderRestore={onProviderRestore}
              onAlternative={onAlternative ? handleAlternative : undefined}
            />
          ) : (
            items.map((item) => (
              <DropdownMenuItem
                key={item.mode}
                closeOnSelect={false}
                disabled={isLocked && pendingMode !== item.mode}
                leading={getIcon(item.mode)}
                description={t(`rewind.descriptions.${item.mode}`)}
                onSelect={reviewMode(item.mode)}
                status={pendingMode === item.mode ? "pending" : undefined}
                testID={item.testID}
              >
                {item.label}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
});

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    gap: theme.spacing[1],
    padding: theme.spacing[1],
    paddingTop: theme.spacing[1],
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  triggerDisabled: {
    opacity: theme.opacity[50],
  },
  touchTrigger: { minWidth: CONTROL_HEIGHTS.md, minHeight: CONTROL_HEIGHTS.md },
  triggerSlot: {
    alignSelf: "center",
  },
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  warningHeader: {
    paddingHorizontal: theme.spacing[3],
    paddingTop: theme.spacing[2],
    paddingBottom: theme.spacing[2],
  },
  warningText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
