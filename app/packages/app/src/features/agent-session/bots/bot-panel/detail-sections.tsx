import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Eraser from "lucide-react-native/icons/eraser";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Pencil from "lucide-react-native/icons/pencil";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Glyph, PanelRow, StaticRow, ValueRow } from "./parts";
import { useTimeText } from "./backups-section";
import {
  formatCount,
  newestFirst,
  type BotPanelActivity,
  type BotPanelActivityKind,
  type BotPanelCapability,
  type BotPanelEarlierChat,
  type BotPanelRow,
  type BotPanelSettingsGroup,
} from "./model";
import { styles } from "./styles";

interface ComputerRowProps {
  row: BotPanelRow;
  compact: boolean;
  divider: boolean;
  onOpen: (group: BotPanelSettingsGroup) => void;
}

const ComputerRow = memo(function ComputerRow({ row, compact, divider, onOpen }: ComputerRowProps) {
  const press = useCallback(() => onOpen(row.group), [onOpen, row.group]);
  return (
    <ValueRow
      label={row.label}
      value={row.value}
      onPress={press}
      compact={compact}
      divider={divider}
      testID={`bot-panel-row-${row.id}`}
    />
  );
});

export function ComputerSection({
  rows,
  compact,
  onOpenSettings,
}: {
  rows: BotPanelRow[];
  compact: boolean;
  onOpenSettings: (group: BotPanelSettingsGroup) => void;
}) {
  const { t } = useTranslation();
  if (rows.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.emptyText}>{t("No computer or sources linked")}</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <ComputerRow
          key={row.id}
          row={row}
          compact={compact}
          divider={index > 0}
          onOpen={onOpenSettings}
        />
      ))}
    </View>
  );
}

export function CapabilitiesSection({
  capabilities,
  compact,
  onEdit,
}: {
  capabilities: BotPanelCapability[];
  compact: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.card} role="list" aria-label={t("Capability limits")}>
        {capabilities.map((capability, index) => (
          <StaticRow
            key={capability.id}
            label={capability.label}
            value={capability.value}
            compact={compact}
            divider={index > 0}
            testID={`bot-panel-capability-${capability.id}`}
          />
        ))}
      </View>
      <Button
        variant="ghost"
        size={compact ? "md" : "sm"}
        style={styles.rightAction}
        leftIcon={Pencil}
        onPress={onEdit}
        accessibilityLabel={t("Edit capability limits")}
        testID="bot-panel-edit-capabilities"
      >
        {t("Edit")}
      </Button>
    </>
  );
}

interface ActivityRowProps {
  kind: BotPanelActivityKind;
  label: string;
  count: number | null;
  compact: boolean;
  divider: boolean;
  onOpen: (kind: BotPanelActivityKind) => void;
}

const ActivityRow = memo(function ActivityRow({
  kind,
  label,
  count,
  compact,
  divider,
  onOpen,
}: ActivityRowProps) {
  const press = useCallback(() => onOpen(kind), [onOpen, kind]);
  const text = formatCount(count);
  return (
    <PanelRow
      onPress={press}
      accessibilityLabel={`${label}: ${text}`}
      compact={compact}
      divider={divider}
      testID={`bot-panel-activity-${kind}`}
    >
      <Text style={styles.rowLabelFill} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.rowCount}>{text}</Text>
      <Glyph icon={ChevronRight} />
    </PanelRow>
  );
});

export function ActivitySection({
  activity,
  compact,
  onOpenActivity,
}: {
  activity: BotPanelActivity;
  compact: boolean;
  onOpenActivity: (kind: BotPanelActivityKind) => void;
}) {
  const { t } = useTranslation();
  const rows: { kind: BotPanelActivityKind; label: string; count: number | null }[] = [
    { kind: "running", label: t("Running work"), count: activity.running },
    { kind: "schedules", label: t("Schedules"), count: activity.schedules },
    { kind: "responsibilities", label: t("Responsibilities"), count: activity.responsibilities },
    { kind: "memories", label: t("Memories"), count: activity.memories },
  ];
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <ActivityRow
          key={row.kind}
          kind={row.kind}
          label={row.label}
          count={row.count}
          compact={compact}
          divider={index > 0}
          onOpen={onOpenActivity}
        />
      ))}
    </View>
  );
}

interface EarlierRowProps {
  chat: BotPanelEarlierChat;
  when: string;
  compact: boolean;
  onOpen: (id: string) => void;
  onDelete?: (id: string) => void;
}

const EarlierRow = memo(function EarlierRow({
  chat,
  when,
  compact,
  onOpen,
  onDelete,
}: EarlierRowProps) {
  const { t } = useTranslation();
  const press = useCallback(() => onOpen(chat.id), [onOpen, chat.id]);
  const remove = useCallback(() => onDelete?.(chat.id), [onDelete, chat.id]);
  const title = chat.title.trim() || t("Untitled conversation");
  const open = (
    <PanelRow
      onPress={press}
      accessibilityLabel={t("Open earlier conversation: {{title}}", { title })}
      compact={compact}
      divider={!onDelete}
      testID={`bot-panel-earlier-${chat.id}`}
    >
      <Text style={styles.rowLabelFill} numberOfLines={1} ellipsizeMode="tail">
        {title}
      </Text>
      <Text style={styles.muted} numberOfLines={1}>
        {when}
      </Text>
    </PanelRow>
  );
  if (!onDelete) return open;
  return (
    <View style={styles.earlierFrame}>
      <View style={styles.earlierOpen}>{open}</View>
      <DropdownMenu>
        <DropdownMenuTrigger
          accessibilityRole="button"
          accessibilityLabel={t("Chat options: {{title}}", { title })}
          style={compact ? styles.earlierMenuTouch : styles.earlierMenu}
          testID={`bot-panel-earlier-options-${chat.id}`}
        >
          <Glyph icon={MoreHorizontal} size={16} />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="end" width={180}>
          <DropdownMenuItem onSelect={remove} testID={`bot-panel-earlier-delete-${chat.id}`}>
            {t("Delete chat")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
});

export interface ChatSectionProps {
  compact: boolean;
  now: number;
  onClearContext?: () => void;
  clearContextUnavailableReason?: string;
  earlierChats: BotPanelEarlierChat[];
  earlierOpen: boolean;
  onEarlierOpenChange: (open: boolean) => void;
  onOpenEarlierChat: (id: string) => void;
  onDeleteEarlierChat?: (id: string) => void;
}

export function ChatSection({
  compact,
  now,
  onClearContext,
  clearContextUnavailableReason,
  earlierChats,
  earlierOpen,
  onEarlierOpenChange,
  onOpenEarlierChat,
  onDeleteEarlierChat,
}: ChatSectionProps) {
  const { t } = useTranslation();
  const timeText = useTimeText(now);
  const toggleEarlier = useCallback(
    () => onEarlierOpenChange(!earlierOpen),
    [earlierOpen, onEarlierOpenChange],
  );
  const reason = clearContextUnavailableReason?.trim();
  const sorted = newestFirst(earlierChats);
  return (
    <>
      {onClearContext ? (
        <Button
          variant="outline"
          size={compact ? "md" : "sm"}
          style={styles.fullButton}
          leftIcon={Eraser}
          disabled={Boolean(reason)}
          onPress={onClearContext}
          testID="bot-panel-clear-context"
        >
          {t("Clear context")}
        </Button>
      ) : null}
      {reason ? (
        <Text style={styles.hint} testID="bot-panel-clear-context-reason">
          {reason}
        </Text>
      ) : null}
      <View style={styles.card}>
        <PanelRow
          onPress={toggleEarlier}
          accessibilityLabel={t("Earlier conversations: {{count}}", { count: sorted.length })}
          compact={compact}
          expanded={earlierOpen}
          testID="bot-panel-earlier-toggle"
        >
          <Text style={styles.rowLabelFill} numberOfLines={1}>
            {t("Earlier conversations")}
          </Text>
          <Text style={styles.muted}>{formatCount(sorted.length)}</Text>
          <Glyph icon={earlierOpen ? ChevronUp : ChevronDown} />
        </PanelRow>
        {earlierOpen && sorted.length === 0 ? (
          <Text style={[styles.emptyText, styles.divider]} testID="bot-panel-earlier-empty">
            {t("No earlier conversations")}
          </Text>
        ) : null}
        {earlierOpen
          ? sorted.map((chat) => (
              <EarlierRow
                key={chat.id}
                chat={chat}
                when={timeText(chat.updatedAt)}
                compact={compact}
                onOpen={onOpenEarlierChat}
                onDelete={onDeleteEarlierChat}
              />
            ))
          : null}
      </View>
    </>
  );
}
