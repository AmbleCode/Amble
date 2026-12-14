import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import {
  BookOpen,
  CalendarClock,
  DatabaseBackup,
  Library,
  MessagesSquare,
  Phone,
  Settings,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative } from "@/constants/platform";
import { useBotsStrings } from "./kit/strings";
import type { DotsData } from "./model";
import { BotsBoardList, type BoardListing } from "./board-list";
import type { BotRosterActions } from "./roster-menu";
import { useChordsStyles } from "./styles";

function BotsPrimaryNavigation({
  children,
  snapOffsets,
}: {
  children: ReactNode;
  /** Row tops; scrolling settles on one so no row rests half-hidden behind the footer. */
  snapOffsets?: number[];
}) {
  const styles = useChordsStyles();
  return (
    <View style={styles.navPrimary}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        snapToOffsets={snapOffsets}
        snapToAlignment="start"
        snapToEnd
        decelerationRate="fast"
        testID="bot-primary-navigation"
      >
        <View style={styles.navListContent}>{children}</View>
      </ScrollView>
    </View>
  );
}

/** Below this window width the Bots side list is hidden; the home then shows its utility rows. */
export const BOTS_BOARD_MIN_WIDTH = 900;

export interface BotsNavigationTools {
  schedules?(): void;
  knowledge?(): void;
  /** The current layout's gear; the new layout leaves it out. */
  settings?(): void;
  /** Every chat, in the new layout. */
  chats?(): void;
  /** Every Space, in the new layout. */
  spaces?(): void;
  /** A live call with the Bot in view, in the new layout. */
  call?(): void;
  /** Backups, connections and advanced, in the new layout. */
  backups?(): void;
}

function FooterAction({
  label,
  icon,
  onPress,
  testID,
  touch,
}: {
  label: string;
  icon: typeof Settings;
  onPress(): void;
  testID: string;
  /** Phones and tablets get the larger icon; their tooltips stay off. */
  touch: boolean;
}) {
  const styles = useChordsStyles();
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          size={touch ? "md" : "sm"}
          variant="ghost"
          leftIcon={icon}
          style={styles.navFooterIcon}
          accessibilityLabel={label}
          onPress={onPress}
          testID={testID}
        />
      </TooltipTrigger>
      <TooltipContent side="top">
        <Text style={styles.navTooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

/** One evenly spaced row of icons opening the same utility owners on every device. */
export function BotsNavigationFooter({ tools }: { tools: BotsNavigationTools }) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const bots = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const touch = compact || isNative;
  return (
    <View style={styles.navFooter} testID="bot-navigation-footer">
      {tools.chats && (
        <FooterAction
          touch={touch}
          label={bots.t("Chats")}
          icon={MessagesSquare}
          onPress={tools.chats}
          testID="bot-footer-chats"
        />
      )}
      {tools.schedules && (
        <FooterAction
          touch={touch}
          label={t("Scheduled & activity")}
          icon={CalendarClock}
          onPress={tools.schedules}
          testID="bot-footer-schedules"
        />
      )}
      {tools.knowledge && (
        <FooterAction
          touch={touch}
          label={t("Memories & research")}
          icon={BookOpen}
          onPress={tools.knowledge}
          testID="bot-footer-knowledge"
        />
      )}
      {tools.spaces && (
        <FooterAction
          touch={touch}
          label={bots.t("Spaces")}
          icon={Library}
          onPress={tools.spaces}
          testID="bot-footer-spaces"
        />
      )}
      {tools.call && (
        <FooterAction
          touch={touch}
          label={bots.t("Live call")}
          icon={Phone}
          onPress={tools.call}
          testID="bot-footer-call"
        />
      )}
      {tools.backups && (
        <FooterAction
          touch={touch}
          label={bots.t("Backups, connections and advanced")}
          icon={DatabaseBackup}
          onPress={tools.backups}
          testID="bot-footer-backups"
        />
      )}
      {tools.settings && (
        <FooterAction
          touch={touch}
          label={t("Bots settings")}
          icon={Settings}
          onPress={tools.settings}
          testID="bot-footer-settings"
        />
      )}
    </View>
  );
}

/**
 * The one sidebar: every bot, project and space. An open bot stays highlighted here; its model,
 * permissions and other settings live in the bot's own Explorer panel, so no per-bot sidebar
 * replaces this list.
 */
export function DotsNavigation({
  active = true,
  destination,
  showOverview,
  tools,
  mainMenu,
  data,
  selectDot,
  reorderMessages,
  sharedSpecialists,
  openProject,
  newProject,
  newDot,
  roster,
  listing,
}: {
  active?: boolean;
  destination?: "bots" | "projects" | "room" | null;
  openProject?(id: string): void;
  newProject?(): void;
  newDot?(): void;
  showOverview?(): void;
  tools: BotsNavigationTools;
  mainMenu?: ReactNode;
  data: DotsData;
  selectDot?(id: string): void;
  /** Persist a dragged Messages order; no row, host grant or conversation changes. */
  reorderMessages?(order: readonly string[]): void;
  sharedSpecialists?(active: boolean): ReactNode;
  roster?: BotRosterActions;
  listing?: BoardListing;
}) {
  const styles = useChordsStyles();
  const [snapOffsets, setSnapOffsets] = useState<number[]>();
  return (
    <View style={styles.scopeNavigation} testID="bot-navigation">
      {mainMenu && <View style={styles.navMainMenu}>{mainMenu}</View>}
      <View style={styles.navSections}>
        <BotsPrimaryNavigation snapOffsets={snapOffsets}>
          <BotsBoardList
            onSnapOffsets={setSnapOffsets}
            data={data}
            destination={destination}
            selectBot={selectDot}
            openProject={openProject}
            showOverview={showOverview}
            newBot={newDot}
            newProject={newProject}
            reorderMessages={reorderMessages}
            roster={roster}
            listing={listing}
          />
          {sharedSpecialists?.(active)}
        </BotsPrimaryNavigation>
      </View>
      <BotsNavigationFooter tools={tools} />
    </View>
  );
}
