import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ChevronRight, Settings, X } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SettingsCard, SettingsDetailRow, SettingsSection } from "@/components/settings";
import { BackupsSection } from "./backups-section";
import {
  ActivitySection,
  CapabilitiesSection,
  ChatSection,
  ComputerSection,
} from "./detail-sections";
import { ModelSection } from "./model-section";
import {
  backupsSummaryCount,
  formatCount,
  initialDisclosure,
  initialLetter,
  type BotBackupMode,
  type BotPanelDisclosureKey,
  type BotPanelDisclosureState,
  type BotPanelProps,
} from "./model";
import { Glyph, PanelRow } from "./parts";
import { Section } from "./section";
import { styles } from "./styles";

function Avatar({ name, avatar }: { name: string; avatar?: ReactNode }) {
  return (
    <View style={styles.avatar} accessibilityElementsHidden aria-hidden>
      {avatar ?? <Text style={styles.avatarLetter}>{initialLetter(name)}</Text>}
    </View>
  );
}

/**
 * The Chords Bot panel: model, backups, computer and sources, capabilities, activity and chat
 * controls for one bot, beside the chat on wide layouts and as sheet content on compact ones.
 *
 * It owns only disclosure state. That state is kept here, not in props or in the sections, so
 * opening a section, the provider list or Earlier conversations survives data refreshes, bot
 * switches that keep this component mounted, and collapsing the section that contains it.
 */
export function BotPanel(props: BotPanelProps) {
  const { t } = useTranslation();
  const formFactorCompact = useIsCompactFormFactor();
  const compact = props.compact ?? formFactorCompact;
  const now = props.now ?? Date.now();
  const [disclosure, setDisclosure] = useState<BotPanelDisclosureState>(() =>
    initialDisclosure(props.defaultDisclosure),
  );
  const { onOpenSettings, onOpenActivity, onDisclosureChange } = props;
  useEffect(() => {
    onDisclosureChange?.(disclosure);
  }, [disclosure, onDisclosureChange]);

  const setOpen = useCallback((key: BotPanelDisclosureKey, open: boolean) => {
    setDisclosure((current) => (current[key] === open ? current : { ...current, [key]: open }));
  }, []);
  const toggle = useCallback((key: BotPanelDisclosureKey) => {
    setDisclosure((current) => ({ ...current, [key]: !current[key] }));
  }, []);
  const toggleModel = useCallback(() => toggle("model"), [toggle]);
  const toggleBackups = useCallback(() => toggle("backups"), [toggle]);
  const toggleComputer = useCallback(() => toggle("computer"), [toggle]);
  const toggleCapabilities = useCallback(() => toggle("capabilities"), [toggle]);
  const toggleActivity = useCallback(() => toggle("activity"), [toggle]);
  const toggleChat = useCallback(() => toggle("chat"), [toggle]);
  const setEarlierOpen = useCallback((open: boolean) => setOpen("earlier", open), [setOpen]);
  const editCapabilities = useCallback(() => onOpenSettings("capabilities"), [onOpenSettings]);
  const openAllSettings = useCallback(() => onOpenSettings("all"), [onOpenSettings]);

  const name = props.bot.name.trim() || t("Unnamed bot");
  const backupWord = backupModeSummary(props.backups.mode, t);
  const backupCount = backupsSummaryCount(props.backups);
  const backupSummary = backupCount === null ? backupWord : `${backupWord}, ${backupCount}`;
  const computerSummary = props.rows[0]?.value;
  const chatSummary =
    props.earlierChats.length > 0
      ? t("{{count}} earlier", { count: formatCount(props.earlierChats.length) })
      : undefined;
  const running = props.activity.running;
  const activitySummary =
    running !== null && running > 0
      ? t("{{count}} running", { count: formatCount(running) })
      : undefined;
  const rootStyle = useMemo(
    () => [styles.root, compact ? styles.rootSheet : styles.rootDocked],
    [compact],
  );

  return (
    <View
      style={rootStyle}
      role="complementary"
      aria-label={t("Bot panel: {{name}}", { name })}
      testID="bot-panel"
    >
      <View style={styles.header}>
        <Avatar name={name} avatar={props.bot.avatar} />
        <View style={styles.headerText}>
          <Text
            style={styles.name}
            numberOfLines={1}
            ellipsizeMode="tail"
            accessibilityRole="header"
          >
            {name}
          </Text>
          {props.bot.subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1} ellipsizeMode="tail">
              {props.bot.subtitle}
            </Text>
          ) : null}
        </View>
        {compact && props.onClose ? (
          <Button
            variant="ghost"
            size="md"
            leftIcon={X}
            style={styles.iconButton}
            onPress={props.onClose}
            accessibilityLabel={t("Close bot panel")}
            testID="bot-panel-close"
          />
        ) : null}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <Section
          id="model"
          title={t("Model")}
          summary={props.model.modelLabel}
          open={disclosure.model}
          onToggle={toggleModel}
          compact={compact}
          first
        >
          <ModelSection
            model={props.model}
            providers={props.providers}
            modelPicker={props.modelPicker}
            switchState={props.switchState}
            errorMessage={props.errorMessage}
            compact={compact}
            onContinueOn={props.onContinueOn}
            onSelectModel={props.onSelectModel}
            onConnectProvider={props.onConnectProvider}
          />
        </Section>
        <Section
          id="backups"
          title={t("Backups")}
          summary={backupSummary}
          open={disclosure.backups}
          onToggle={toggleBackups}
          compact={compact}
        >
          <BackupsSection
            backups={props.backups}
            compact={compact}
            now={now}
            onToggleEntry={props.onToggleBackupEntry}
            onMoveEntry={props.onMoveBackupEntry}
            onSetMode={props.onSetBackupMode}
            onOpenSettings={onOpenSettings}
          />
        </Section>
        <Section
          id="computer"
          title={t("Computer and sources")}
          summary={computerSummary}
          open={disclosure.computer}
          onToggle={toggleComputer}
          compact={compact}
        >
          <ComputerSection rows={props.rows} compact={compact} onOpenSettings={onOpenSettings} />
        </Section>
        <Section
          id="capabilities"
          title={t("Capabilities")}
          open={disclosure.capabilities}
          onToggle={toggleCapabilities}
          compact={compact}
        >
          <CapabilitiesSection
            capabilities={props.capabilities}
            compact={compact}
            onEdit={editCapabilities}
          />
        </Section>
        {props.onOpenLearning && props.onOpenApps && (
          <SettingsSection title={t("What it works on")} style={styles.workSection}>
            <SettingsCard>
              <SettingsDetailRow
                label={t("Memory")}
                hint={t("What this Bot remembers")}
                onPress={() => onOpenActivity("memories")}
              />
              <SettingsDetailRow
                label={t("Skills")}
                hint={t("What this Bot knows how to do")}
                onPress={props.onOpenLearning}
              />
              <SettingsDetailRow
                label={t("Apps")}
                hint={t("Connected apps on this computer")}
                onPress={props.onOpenApps}
              />
            </SettingsCard>
          </SettingsSection>
        )}
        <Section
          id="activity"
          title={t("Activity")}
          summary={activitySummary}
          open={disclosure.activity}
          onToggle={toggleActivity}
          compact={compact}
        >
          <ActivitySection
            activity={props.activity}
            compact={compact}
            onOpenActivity={onOpenActivity}
          />
        </Section>
        <Section
          id="chat"
          title={t("Chat")}
          summary={chatSummary}
          open={disclosure.chat}
          onToggle={toggleChat}
          compact={compact}
        >
          <ChatSection
            compact={compact}
            now={now}
            onClearContext={props.onClearContext}
            clearContextUnavailableReason={props.clearContextUnavailableReason}
            earlierChats={props.earlierChats}
            earlierOpen={disclosure.earlier}
            onEarlierOpenChange={setEarlierOpen}
            onOpenEarlierChat={props.onOpenEarlierChat}
            onDeleteEarlierChat={props.onDeleteEarlierChat}
          />
        </Section>
      </ScrollView>

      <View style={styles.footer}>
        <PanelRow
          frame="footer"
          onPress={openAllSettings}
          accessibilityLabel={t("Open all settings")}
          compact={compact}
          testID="bot-panel-open-settings"
        >
          <Glyph icon={Settings} />
          <Text style={styles.footerLabel} numberOfLines={1}>
            {t("Open all settings")}
          </Text>
          <Glyph icon={ChevronRight} />
        </PanelRow>
      </View>
    </View>
  );
}

function backupModeSummary(mode: BotBackupMode, t: (key: string) => string): string {
  switch (mode) {
    case "routing":
      return t("Routing");
    case "automatic":
      return t("Automatic");
    case "off":
      return t("Off");
    default:
      return t("Unavailable");
  }
}
