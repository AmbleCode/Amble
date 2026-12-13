import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { CalendarClock, BookOpen, MessagesSquare, Settings } from "lucide-react-native";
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
  /** Opens the Amble tools menu; offered in the board's add menu, not as a footer icon. */
  menu?(): void;
}

function FooterAction({
  label,
  icon,
  onPress,
  testID,
  touch,
  round,
}: {
  label: string;
  icon: typeof Settings;
  onPress(): void;
  testID: string;
  /** Phones and tablets get the larger icon; their tooltips stay off. */
  touch: boolean;
  /** A round button in a phone's header, instead of an equal share of the foot. */
  round?: boolean;
}) {
  const styles = useChordsStyles();
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          size={touch ? "md" : "sm"}
          variant="ghost"
          leftIcon={icon}
          style={round ? styles.navHeaderIcon : styles.navFooterIcon}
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

/**
 * One row of icons opening the same utility owners on every device: evenly spaced under the list,
 * or, on a phone, round beside the list's "+".
 */
export function BotsNavigationFooter({
  tools,
  header = false,
}: {
  tools: BotsNavigationTools;
  header?: boolean;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const bots = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const touch = compact || isNative;
  return (
    <View
      style={header ? styles.navHeaderTools : styles.navFooter}
      testID={header ? "bot-navigation-header-tools" : "bot-navigation-footer"}
    >
      {tools.chats && (
        <FooterAction
          touch={touch}
          round={header}
          label={bots.t("Chats")}
          icon={MessagesSquare}
          onPress={tools.chats}
          testID="bot-footer-chats"
        />
      )}
      {tools.schedules && (
        <FooterAction
          touch={touch}
          round={header}
          label={t("Scheduled & activity")}
          icon={CalendarClock}
          onPress={tools.schedules}
          testID="bot-footer-schedules"
        />
      )}
      {tools.knowledge && (
        <FooterAction
          touch={touch}
          round={header}
          label={t("Memories & research")}
          icon={BookOpen}
          onPress={tools.knowledge}
          testID="bot-footer-knowledge"
        />
      )}
      {tools.settings && (
        <FooterAction
          touch={touch}
          round={header}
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
  // The new layout's phone list shares the window with its tab bar: no second bar above that one.
  const toolsInHeader = useIsCompactFormFactor() && Boolean(listing);
  const headerTools = useMemo(
    () => (toolsInHeader ? <BotsNavigationFooter tools={tools} header /> : undefined),
    [toolsInHeader, tools],
  );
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
            openTools={tools.menu}
            headerActions={headerTools}
          />
          {sharedSpecialists?.(active)}
        </BotsPrimaryNavigation>
      </View>
      {toolsInHeader ? null : <BotsNavigationFooter tools={tools} />}
    </View>
  );
}
