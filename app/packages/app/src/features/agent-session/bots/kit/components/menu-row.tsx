import { ChevronsUpDown } from "lucide-react-native";
import { Fragment, useCallback } from "react";
import { StyleSheet } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MenuTriggerState } from "@/components/ui/menu";
import { notePersonPress } from "../../seams/person";
import { botsColor } from "../tokens";
import { Icon, type KitIcon } from "./icon";
import { Row } from "./rows";

/** One choice in a row's menu: `on` marks the current answer. */
export interface MenuChoice {
  id: string;
  title: string;
  on?: boolean;
  destructive?: boolean;
}

/** A group of choices, a section of the menu with a heading where it has one. */
export interface MenuGroup {
  title?: string;
  choices: MenuChoice[];
}

const CHOOSER = <Icon icon={ChevronsUpDown} size={14} color="muted-foreground" />;

function triggerStyle({ hovered, pressed, open }: MenuTriggerState) {
  return hovered || pressed || open ? styles.active : undefined;
}

function ChoiceItem({
  choice,
  onPick,
  testID,
}: {
  choice: MenuChoice;
  onPick: (id: string) => void;
  testID?: string;
}) {
  const pick = useCallback(() => {
    notePersonPress();
    onPick(choice.id);
  }, [choice.id, onPick]);
  return (
    <DropdownMenuItem
      selected={Boolean(choice.on)}
      showSelectedCheck
      destructive={choice.destructive}
      onSelect={pick}
      testID={testID ? `${testID}-${choice.id}` : undefined}
    >
      {choice.title}
    </DropdownMenuItem>
  );
}

/**
 * A row whose answer is picked from a menu: the row states the current answer, and pressing it
 * opens the app's dropdown menu (a sheet on phones). With nothing to pick, or while `disabled`,
 * it is a plain row that opens nothing.
 */
export function MenuRow({
  icon,
  title,
  description,
  menuTitle,
  groups,
  onPick,
  disabled,
  testID,
}: {
  icon?: KitIcon;
  title: string;
  description?: string;
  menuTitle?: string;
  groups: MenuGroup[];
  onPick: (id: string) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const editable = groups.some((group) => group.choices.length > 0) && !disabled;
  if (!editable) {
    return <Row icon={icon} title={title} description={description} testID={testID} />;
  }
  return (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={description ? `${title}, ${description}` : title}
        accessibilityHint={menuTitle ?? title}
        testID={testID}
        style={triggerStyle}
      >
        <Row icon={icon} title={title} description={description} trailing={CHOOSER} />
      </DropdownMenuTrigger>
      <DropdownMenuContent sheetTitle={menuTitle ?? title} align="end">
        {groups.map((group, index) => (
          <Fragment key={group.title ?? index}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            {group.title ? <DropdownMenuLabel>{group.title}</DropdownMenuLabel> : null}
            {group.choices.map((choice) => (
              <ChoiceItem key={choice.id} choice={choice} onPick={onPick} testID={testID} />
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  active: { backgroundColor: botsColor(theme, "fill-hover") },
}));
