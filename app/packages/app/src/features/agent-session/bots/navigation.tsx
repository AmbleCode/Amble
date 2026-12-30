import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Text, View } from "react-native";
import BookOpen from "lucide-react-native/icons/book-open";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Library from "lucide-react-native/icons/library";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import Settings from "lucide-react-native/icons/settings";
import { Button } from "@/components/ui/button";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  /** Bots settings, listed under More. */
  settings?(): void;
  /** Every chat. */
  chats?(): void;
  /** Every Space. */
  spaces?(): void;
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

interface MoreTool {
  label: string;
  icon: typeof Settings;
  onPress(): void;
  testID: string;
}

/** The last icon of the foot: a menu on desktop and a sheet on a phone, holding the other tools. */
function FooterMore({ items, touch }: { items: readonly MoreTool[]; touch: boolean }) {
  const styles = useChordsStyles();
  const { t } = useBotsStrings();
  const [open, setOpen] = useState(false);
  const label = t("More");
  return (
    <DropdownMenu open={open} onOpenChange={setOpen} compactMode="sheet">
      <Tooltip delayDuration={300} enabledOnDesktop={!open} enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <View style={styles.navFooterMore}>
            <DropdownMenuTrigger
              style={styles.navFooterMoreTrigger}
              accessibilityRole="button"
              accessibilityLabel={label}
              testID="bot-footer-more"
            >
              {({ hovered }) => (
                <DensityIcon
                  icon={Ellipsis}
                  size={touch ? "md" : "sm"}
                  color={hovered || open ? "foreground" : "foregroundMuted"}
                />
              )}
            </DropdownMenuTrigger>
          </View>
        </TooltipTrigger>
        <TooltipContent side="top">
          <Text style={styles.navTooltipText}>{label}</Text>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        side="top"
        align="end"
        minWidth={200}
        maxWidth={320}
        sheetTitle={label}
        testID="bot-footer-more-menu"
      >
        {items.map((item) => (
          <FooterMoreItem key={item.testID} item={item} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FooterMoreItem({ item }: { item: MoreTool }): ReactElement {
  const leading = useMemo(
    () => <DensityIcon icon={item.icon} size="sm" color="foregroundMuted" />,
    [item.icon],
  );
  return (
    <DropdownMenuItem testID={item.testID} leading={leading} onSelect={item.onPress}>
      {item.label}
    </DropdownMenuItem>
  );
}

/**
 * One evenly spaced row on every device: Chats, Scheduled & activity and Memories & research as
 * icons, and every other tool behind More.
 */
export function BotsNavigationFooter({ tools }: { tools: BotsNavigationTools }) {
  const styles = useChordsStyles();
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const touch = compact || isNative;
  const more: MoreTool[] = [];
  if (tools.spaces) {
    more.push({
      label: t("Spaces"),
      icon: Library,
      onPress: tools.spaces,
      testID: "bot-footer-spaces",
    });
  }
  if (tools.settings) {
    more.push({
      label: t("Bots settings"),
      icon: Settings,
      onPress: tools.settings,
      testID: "bot-footer-settings",
    });
  }
  return (
    <View style={styles.navFooter} testID="bot-navigation-footer">
      {tools.chats && (
        <FooterAction
          touch={touch}
          label={t("Chats")}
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
      {more.length > 0 && <FooterMore items={more} touch={touch} />}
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
  footerNotice,
  mainMenu,
  data,
  selectDot,
  reorderMessages,
  sharedSpecialists,
  openProject,
  newProject,
  newDot,
  browseTemplates,
  newGroup,
  roster,
  listing,
}: {
  active?: boolean;
  destination?: "bots" | "projects" | "room" | null;
  openProject?(id: string): void;
  newProject?(): void;
  newDot?(): void;
  browseTemplates?(): void;
  newGroup?(): void;
  showOverview?(): void;
  tools: BotsNavigationTools;
  /** A notice kept above the footer. */
  footerNotice?: ReactNode;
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
            browseTemplates={browseTemplates}
            newGroup={newGroup}
            reorderMessages={reorderMessages}
            roster={roster}
            listing={listing}
          />
          {sharedSpecialists?.(active)}
        </BotsPrimaryNavigation>
      </View>
      {footerNotice}
      <BotsNavigationFooter tools={tools} />
    </View>
  );
}
