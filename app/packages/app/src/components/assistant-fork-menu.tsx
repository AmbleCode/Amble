// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import ArrowRightLeft from "lucide-react-native/icons/arrow-right-left";
import Share2 from "lucide-react-native/icons/share-2";
import Split from "lucide-react-native/icons/split";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useInviteToChatAction } from "@/features/conversations/workspace-share/invite-action/index";
import { useForkChatDestination, useForkHidden, useForkMove } from "@/hooks/fork-chat-destination";
import { ICON_SIZE, type Theme } from "@/styles/theme";

export type AssistantForkTarget = "tab" | "workspace";

interface AssistantForkMenuProps {
  onFork: (target: AssistantForkTarget) => Promise<void> | void;
  testID?: string;
}

const ThemedSplit = withUnistyles(Split);
const ThemedShare = withUnistyles(Share2);
const ThemedMove = withUnistyles(ArrowRightLeft);

const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const foregroundMutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export const AssistantForkMenu = memo(function AssistantForkMenu({
  onFork,
  testID = "assistant-fork-menu",
}: AssistantForkMenuProps) {
  const { t } = useTranslation();
  const forksIntoChat = useForkChatDestination() !== null;
  // One-chat surfaces (a Bot's chat) offer only what moves the chat: no second chat, no share.
  const forkHidden = useForkHidden();
  const moveChat = useForkMove();
  const inviteToChat = useInviteToChatAction();
  const [isOpen, setIsOpen] = useState(false);
  const [pendingTarget, setPendingTarget] = useState<AssistantForkTarget | null>(null);
  const isLocked = pendingTarget !== null;
  // Where the only entry moves the whole chat, "from here" would be wrong.
  const menuTitle =
    forkHidden && moveChat ? t("botsMoveChat.title") : t("message.actions.forkMenu");

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && pendingTarget !== null) return;
      setIsOpen(next);
    },
    [pendingTarget],
  );

  const handleSelect = useCallback(
    (target: AssistantForkTarget) => async () => {
      if (isLocked) return;
      setPendingTarget(target);
      try {
        await onFork(target);
      } finally {
        setPendingTarget(null);
        setIsOpen(false);
      }
    },
    [isLocked, onFork],
  );

  const triggerStyle = useCallback(
    () => [styles.trigger, isLocked ? styles.triggerDisabled : null],
    [isLocked],
  );

  const tooltipContent = useMemo(
    () => (
      <TooltipContent side="top" align="center" offset={8}>
        <Text style={styles.tooltipText}>{menuTitle}</Text>
      </TooltipContent>
    ),
    [menuTitle],
  );

  const forkIcon = useMemo(
    () => <ThemedSplit size={ICON_SIZE.sm} uniProps={foregroundColorMapping} />,
    [],
  );

  // One Share entry opens the one Share dialog: access, lifetime, then the link.
  const shareIcon = useMemo(
    () => <ThemedShare size={ICON_SIZE.sm} uniProps={foregroundColorMapping} />,
    [],
  );

  const moveIcon = useMemo(
    () => <ThemedMove size={ICON_SIZE.sm} uniProps={foregroundColorMapping} />,
    [],
  );

  return (
    <DropdownMenu open={isOpen} onOpenChange={handleOpenChange} compactMode="sheet">
      <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <View style={styles.triggerSlot} collapsable={false}>
            <DropdownMenuTrigger
              accessibilityLabel={menuTitle}
              accessibilityRole="button"
              disabled={isLocked}
              style={triggerStyle}
              testID={`${testID}-trigger`}
            >
              {({ hovered, open }) => (
                <ThemedSplit
                  size={ICON_SIZE.sm}
                  uniProps={hovered || open ? foregroundColorMapping : foregroundMutedColorMapping}
                />
              )}
            </DropdownMenuTrigger>
          </View>
        </TooltipTrigger>
        {tooltipContent}
      </Tooltip>
      <DropdownMenuContent
        align="start"
        minWidth={220}
        side="bottom"
        sheetTitle={menuTitle}
        testID={`${testID}-content`}
      >
        {forkHidden ? null : (
          <>
            <DropdownMenuItem
              closeOnSelect={false}
              disabled={isLocked && pendingTarget !== "tab"}
              leading={forkIcon}
              onSelect={handleSelect("tab")}
              status={pendingTarget === "tab" ? "pending" : undefined}
              testID={`${testID}-new-tab`}
            >
              {forksIntoChat
                ? t("message.actions.forkInNewChat")
                : t("message.actions.forkInNewTab")}
            </DropdownMenuItem>
            {!forksIntoChat && (
              <DropdownMenuItem
                closeOnSelect={false}
                disabled={isLocked && pendingTarget !== "workspace"}
                leading={forkIcon}
                onSelect={handleSelect("workspace")}
                status={pendingTarget === "workspace" ? "pending" : undefined}
                testID={`${testID}-new-workspace`}
              >
                {t("message.actions.forkInNewWorkspace")}
              </DropdownMenuItem>
            )}
            {inviteToChat ? (
              <DropdownMenuItem
                disabled={isLocked}
                leading={shareIcon}
                onSelect={inviteToChat}
                testID={`${testID}-share`}
              >
                {t("chatShare.shareEntry")}
              </DropdownMenuItem>
            ) : null}
          </>
        )}
        {moveChat ? (
          <DropdownMenuItem
            disabled={isLocked}
            leading={moveIcon}
            onSelect={moveChat.onMove}
            testID={`${testID}-move`}
          >
            {moveChat.label}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

const styles = StyleSheet.create((theme) => ({
  trigger: {
    padding: theme.spacing[1],
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  triggerDisabled: {
    opacity: theme.opacity[50],
  },
  triggerSlot: {
    alignSelf: "center",
  },
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
