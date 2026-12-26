import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Check from "lucide-react-native/icons/check";
import Circle from "lucide-react-native/icons/circle";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleOff from "lucide-react-native/icons/circle-off";
import Clock from "lucide-react-native/icons/clock";
import KeyRound from "lucide-react-native/icons/key-round";
import Route from "lucide-react-native/icons/route";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import type { LucideIcon } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Glyph, type GlyphTone } from "./parts";
import {
  backupsView,
  canMoveEntry,
  describeTime,
  type BotBackupEntry,
  type BotBackupEntryState,
  type BotBackupMode,
  type BotPanelBackups,
  type BotPanelSettingsGroup,
  type BotPanelTime,
} from "./model";
import { styles } from "./styles";

export function useTimeText(now: number) {
  const { t } = useTranslation();
  return useCallback(
    (at: number) => {
      const time: BotPanelTime = describeTime(at, now);
      switch (time.kind) {
        case "now":
          return t("just now");
        case "minutes":
          return t("{{count}} min ago", { count: time.count });
        case "hours":
          return t("{{count}} h ago", { count: time.count });
        case "days":
          return t("{{count}} d ago", { count: time.count });
        default:
          return new Date(time.at).toLocaleDateString();
      }
    },
    [now, t],
  );
}

const STATE_GLYPH: Record<BotBackupEntryState, { icon: LucideIcon; tone: GlyphTone }> = {
  active: { icon: Check, tone: "foreground" },
  standby: { icon: Circle, tone: "muted" },
  failed: { icon: TriangleAlert, tone: "danger" },
  cooldown: { icon: Clock, tone: "warning" },
};

// Read at render time so the theme applies. Words and glyphs carry the state, colour only echoes it.
function stateTone(state: BotBackupEntryState) {
  if (state === "failed") return styles.entryStateFailed;
  if (state === "cooldown") return styles.entryStateCooldown;
  if (state === "standby") return styles.entryStateStandby;
  return undefined;
}

function useStateWord() {
  const { t } = useTranslation();
  return useCallback(
    (state: BotBackupEntryState) => {
      switch (state) {
        case "active":
          return t("Active");
        case "failed":
          return t("Failed");
        case "cooldown":
          return t("Cooling down");
        default:
          return t("Standby");
      }
    },
    [t],
  );
}

interface EntryRowProps {
  entry: BotBackupEntry;
  index: number;
  canUp: boolean;
  canDown: boolean;
  editable: boolean;
  compact: boolean;
  divider: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onMove: (id: string, direction: "up" | "down") => void;
}

const EntryRow = memo(function EntryRow({
  entry,
  index,
  canUp,
  canDown,
  editable,
  compact,
  divider,
  onToggle,
  onMove,
}: EntryRowProps) {
  const { t } = useTranslation();
  const stateWord = useStateWord();
  const glyph = STATE_GLYPH[entry.state];
  const active = entry.state === "active";
  const toggle = useCallback((value: boolean) => onToggle(entry.id, value), [onToggle, entry.id]);
  const up = useCallback(() => onMove(entry.id, "up"), [onMove, entry.id]);
  const down = useCallback(() => onMove(entry.id, "down"), [onMove, entry.id]);
  const buttonStyle = compact ? styles.iconButton : styles.iconButtonTight;
  return (
    <View
      role="listitem"
      style={[
        styles.entry,
        compact ? styles.entryCompact : styles.entryWide,
        divider && styles.divider,
        active && styles.entryActive,
      ]}
      testID={`bot-panel-entry-${entry.id}`}
    >
      <Text style={styles.entryIndex} accessibilityElementsHidden aria-hidden>
        {index + 1}
      </Text>
      <View style={styles.entryBody}>
        <Text
          style={[
            styles.entryLabel,
            active && styles.entryLabelActive,
            !entry.enabled && styles.entryLabelOff,
          ]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {entry.label}
        </Text>
        <View style={styles.entryMeta}>
          <Glyph icon={glyph.icon} tone={glyph.tone} size={12} />
          <Text style={[styles.entryState, stateTone(entry.state)]}>{stateWord(entry.state)}</Text>
          <Text style={styles.entryProvider} numberOfLines={1} ellipsizeMode="tail">
            {`· ${entry.providerLabel}`}
          </Text>
        </View>
        {entry.note ? (
          <Text style={styles.entryNote} numberOfLines={2} ellipsizeMode="tail">
            {entry.note}
          </Text>
        ) : null}
      </View>
      <View style={styles.entryControls}>
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          leftIcon={ArrowUp}
          style={buttonStyle}
          disabled={!editable || !canUp}
          onPress={up}
          accessibilityLabel={t("Move {{name}} up", { name: entry.label })}
          testID={`bot-panel-entry-${entry.id}-up`}
        />
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          leftIcon={ArrowDown}
          style={buttonStyle}
          disabled={!editable || !canDown}
          onPress={down}
          accessibilityLabel={t("Move {{name}} down", { name: entry.label })}
          testID={`bot-panel-entry-${entry.id}-down`}
        />
        <Switch
          value={entry.enabled}
          onValueChange={toggle}
          disabled={!editable}
          style={compact ? styles.switchTouch : undefined}
          accessibilityLabel={t("Use {{name}} as a backup", { name: entry.label })}
          testID={`bot-panel-entry-${entry.id}-switch`}
        />
      </View>
    </View>
  );
});

const MODE_GLYPH: Record<BotBackupMode, { icon: LucideIcon; tone: GlyphTone }> = {
  routing: { icon: Route, tone: "foreground" },
  automatic: { icon: KeyRound, tone: "foreground" },
  off: { icon: CircleOff, tone: "muted" },
  unavailable: { icon: CircleAlert, tone: "muted" },
};

/** Switches between the host Routing list and this Bot's own ordered subset. */
function ScopeButton({ backups, compact }: { backups: BotPanelBackups; compact: boolean }) {
  const { t } = useTranslation();
  if (backups.mode !== "routing" || !backups.onToggleScope) return null;
  return (
    <Button
      variant="outline"
      size={compact ? "md" : "sm"}
      style={styles.fullButton}
      onPress={backups.onToggleScope}
      testID="bot-panel-toggle-backup-scope"
    >
      {backups.scope === "bot"
        ? t("Use the computer's backup list")
        : t("Save this order as this Bot's backups")}
    </Button>
  );
}

export interface BackupsSectionProps {
  backups: BotPanelBackups;
  compact: boolean;
  now: number;
  onToggleEntry: (id: string, enabled: boolean) => void;
  onMoveEntry: (id: string, direction: "up" | "down") => void;
  onSetMode?: (mode: "routing") => void;
  onOpenSettings?: (group: BotPanelSettingsGroup) => void;
}

export function BackupsSection({
  backups,
  compact,
  now,
  onToggleEntry,
  onMoveEntry,
  onSetMode,
  onOpenSettings,
}: BackupsSectionProps) {
  const { t } = useTranslation();
  const timeText = useTimeText(now);
  const view = backupsView(backups, Boolean(onSetMode));
  const glyph = MODE_GLYPH[backups.mode];
  const enableRouting = useCallback(() => onSetMode?.("routing"), [onSetMode]);
  const openModels = useCallback(() => onOpenSettings?.("models"), [onOpenSettings]);

  let modeText: string;
  switch (backups.mode) {
    case "routing":
      modeText = t("Amble Routing is on for this chat");
      break;
    case "automatic":
      modeText = t("Automatic key switching is on, which replaces Routing");
      break;
    case "off":
      modeText = t("Backups are off");
      break;
    default:
      modeText = t("Backups are unavailable");
  }
  const reason = backups.reason?.trim();
  const failover = backups.failoverHappened;

  return (
    <>
      <View style={[styles.card, styles.cardPadded]}>
        <View style={styles.modeLine}>
          <View style={styles.messageIcon}>
            <Glyph icon={glyph.icon} tone={glyph.tone} />
          </View>
          <Text style={styles.modeText} testID="bot-panel-backup-mode">
            {modeText}
          </Text>
        </View>
        {reason ? (
          <Text style={styles.muted} testID="bot-panel-backup-reason">
            {reason}
          </Text>
        ) : null}
        {view.action ? (
          <Button
            variant="outline"
            size={compact ? "md" : "sm"}
            style={styles.fullButton}
            onPress={enableRouting}
            testID="bot-panel-enable-routing"
          >
            {view.action === "enable" ? t("Turn on Amble Routing") : t("Use Amble Routing instead")}
          </Button>
        ) : null}
        <ScopeButton backups={backups} compact={compact} />
      </View>

      {view.showList ? (
        <View style={styles.card} role="list" aria-label={t("Backup order")}>
          {backups.entries.map((entry, index) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              index={index}
              canUp={canMoveEntry(backups.entries, entry.id, "up")}
              canDown={canMoveEntry(backups.entries, entry.id, "down")}
              editable={view.listEditable}
              compact={compact}
              divider={index > 0}
              onToggle={onToggleEntry}
              onMove={onMoveEntry}
            />
          ))}
          {view.showFailover && failover ? (
            <View style={[styles.noteRow, styles.divider]} testID="bot-panel-failover">
              <Glyph icon={ArrowRight} tone="foreground" />
              <Text style={styles.noteText}>
                {t("Switched from {{from}} to {{to}} {{when}}", {
                  from: failover.from,
                  to: failover.to,
                  when: timeText(failover.at),
                })}
              </Text>
            </View>
          ) : null}
          {view.listEditable ? null : (
            <View style={[styles.noteRow, styles.divider]}>
              <Text style={styles.noteText}>
                {t("Saved order. It applies when Amble Routing is on.")}
              </Text>
            </View>
          )}
        </View>
      ) : null}
      {!view.showList && backups.mode !== "unavailable" ? (
        <View style={[styles.card, styles.cardPadded]} testID="bot-panel-backups-empty">
          <Text style={styles.muted}>{t("No backups in the list yet")}</Text>
          {onOpenSettings ? (
            <Button
              variant="ghost"
              size={compact ? "md" : "sm"}
              style={styles.rightAction}
              onPress={openModels}
              testID="bot-panel-backups-open-models"
            >
              {t("Open model settings")}
            </Button>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
