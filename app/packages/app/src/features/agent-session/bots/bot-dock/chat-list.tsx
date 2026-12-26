import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Archive from "lucide-react-native/icons/archive";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Folder from "lucide-react-native/icons/folder";
import GitBranch from "lucide-react-native/icons/git-branch";
import Trash2 from "lucide-react-native/icons/trash";
import type { LucideIcon } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Theme } from "@/styles/theme";
import type { BotChatRow } from "./data";

const ThemedGitBranch = withUnistyles(GitBranch);
const ThemedFolder = withUnistyles(Folder);
const ThemedChevronUp = withUnistyles(ChevronUp);
const ThemedChevronDown = withUnistyles(ChevronDown);
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const EXPANDED_STATE = { expanded: true };
const COLLAPSED_STATE = { expanded: false };

function ChatAction({
  label,
  icon,
  compact,
  onPress,
  testID,
}: {
  label: string;
  icon: LucideIcon;
  compact: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          leftIcon={icon}
          style={compact ? styles.actionCompact : styles.action}
          accessibilityLabel={label}
          onPress={onPress}
          testID={testID}
        />
      </TooltipTrigger>
      <TooltipContent side="top" align="center" offset={8}>
        <Text style={styles.tooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const ChatRow = memo(function ChatRow({
  row,
  compact,
  divider,
  onOpen,
  onArchive,
  onDelete,
}: {
  row: BotChatRow;
  compact: boolean;
  divider: boolean;
  onOpen(row: BotChatRow): void;
  onArchive(row: BotChatRow): void;
  onDelete(row: BotChatRow): void;
}) {
  const { t } = useTranslation();
  const title = row.title || t("Untitled conversation");
  const open = useCallback(() => onOpen(row), [onOpen, row]);
  const archive = useCallback(() => onArchive(row), [onArchive, row]);
  const remove = useCallback(() => onDelete(row), [onDelete, row]);
  const meta = row.branch ?? row.workspaceLabel ?? row.hostLabel ?? t("No computer linked");
  const MetaIcon = row.branch ? ThemedGitBranch : ThemedFolder;
  return (
    <View
      style={[
        styles.row,
        compact ? styles.rowCompact : styles.rowWide,
        divider && styles.divider,
        row.current && styles.rowCurrent,
      ]}
      testID={`bot-chat-row-${row.id}`}
    >
      <View style={styles.dotFrame} accessibilityElementsHidden aria-hidden>
        <View style={[styles.dot, row.current && styles.dotCurrent]} />
      </View>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={
          row.current
            ? t("Open current chat: {{title}}", { title })
            : t("Open chat: {{title}}", { title })
        }
        onPress={open}
        style={styles.open}
        testID={`bot-chat-open-${row.id}`}
      >
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
              {title}
            </Text>
            {row.current ? <Text style={styles.statusWord}>{t("Current")}</Text> : null}
            {row.archived ? <Text style={styles.statusWord}>{t("Archived")}</Text> : null}
          </View>
          <View style={styles.metaRow}>
            <MetaIcon size={12} uniProps={muted} />
            <Text style={styles.meta} numberOfLines={1} ellipsizeMode="tail">
              {meta}
            </Text>
          </View>
        </View>
      </PressHighlight>
      {!row.archived ? (
        <ChatAction
          label={t("Archive {{title}}", { title })}
          icon={Archive}
          compact={compact}
          onPress={archive}
          testID={`bot-chat-archive-${row.id}`}
        />
      ) : null}
      <ChatAction
        label={t("Delete {{title}}", { title })}
        icon={Trash2}
        compact={compact}
        onPress={remove}
        testID={`bot-chat-delete-${row.id}`}
      />
    </View>
  );
});

export interface ChatListSectionProps {
  rows: readonly BotChatRow[];
  compact: boolean;
  showArchived: boolean;
  archivedCount: number;
  onToggleArchived(): void;
  onOpen(row: BotChatRow): void;
  onArchive(row: BotChatRow): void;
  onDelete(row: BotChatRow): void;
}

/** Every saved chat of the bot as one flat list; the current chat stays marked. */
export function ChatListSection({
  rows,
  compact,
  showArchived,
  archivedCount,
  onToggleArchived,
  onOpen,
  onArchive,
  onDelete,
}: ChatListSectionProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.card} testID="bot-settings-chats">
      {rows.length === 0 ? (
        <Text style={styles.empty}>{t("No chats yet")}</Text>
      ) : (
        rows.map((row, index) => (
          <ChatRow
            key={row.id}
            row={row}
            compact={compact}
            divider={index > 0}
            onOpen={onOpen}
            onArchive={onArchive}
            onDelete={onDelete}
          />
        ))
      )}
      {archivedCount > 0 ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityState={showArchived ? EXPANDED_STATE : COLLAPSED_STATE}
          accessibilityLabel={showArchived ? t("Hide archived chats") : t("Show archived chats")}
          onPress={onToggleArchived}
          style={[styles.archivedToggle, rows.length > 0 && styles.divider]}
          testID="bot-settings-toggle-archived"
        >
          <Text style={styles.archivedText}>
            {showArchived ? t("Hide archived") : t("Show archived")}
          </Text>
          <Text style={styles.archivedCount}>{archivedCount}</Text>
          {showArchived ? (
            <ThemedChevronUp size={14} uniProps={muted} />
          ) : (
            <ThemedChevronDown size={14} uniProps={muted} />
          )}
        </PressHighlight>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  rowWide: { minHeight: 52 },
  rowCompact: { minHeight: 60 },
  rowCurrent: { backgroundColor: theme.colors.surface2 },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  dotFrame: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.foregroundExtraMuted,
  },
  dotCurrent: { backgroundColor: theme.colors.primary },
  open: { flex: 1, minWidth: 0 },
  body: { flex: 1, minWidth: 0, paddingVertical: theme.spacing[2], gap: 2 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
  },
  title: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  statusWord: {
    flexShrink: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    minWidth: 0,
  },
  meta: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  action: {
    width: 32,
    minWidth: 32,
    paddingHorizontal: 0,
    flexShrink: 0,
  },
  actionCompact: {
    width: 44,
    minWidth: 44,
    paddingHorizontal: 0,
    flexShrink: 0,
  },
  empty: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  archivedToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[4],
  },
  archivedText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  archivedCount: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
