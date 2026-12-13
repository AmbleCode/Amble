// The platform menu a shared screen opens from a row or a button, drawn by the app's dropdown menu
// (a sheet on phones). Actions with `subactions` and `displayInline` become labelled groups.
import { Fragment, useCallback, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { notePersonPress } from "../../../../seams/person";

export interface MenuAction {
  id: string;
  title: string;
  state?: "on" | "off" | "mixed";
  attributes?: { destructive?: boolean; disabled?: boolean; hidden?: boolean };
  displayInline?: boolean;
  subactions?: MenuAction[];
}

export interface MenuPressEvent {
  nativeEvent: { event: string };
}

function Item({ action, onPick }: { action: MenuAction; onPick: (id: string) => void }) {
  const pick = useCallback(() => {
    notePersonPress();
    onPick(action.id);
  }, [action.id, onPick]);
  return (
    <DropdownMenuItem
      selected={action.state === "on"}
      showSelectedCheck
      destructive={action.attributes?.destructive}
      disabled={action.attributes?.disabled}
      onSelect={pick}
    >
      {action.title}
    </DropdownMenuItem>
  );
}

function Actions({ actions, onPick }: { actions: MenuAction[]; onPick: (id: string) => void }) {
  return actions
    .filter((action) => !action.attributes?.hidden)
    .map((action, index) =>
      action.subactions ? (
        <Fragment key={action.id}>
          {index > 0 ? <DropdownMenuSeparator /> : null}
          {action.title ? <DropdownMenuLabel>{action.title}</DropdownMenuLabel> : null}
          <Actions actions={action.subactions} onPick={onPick} />
        </Fragment>
      ) : (
        <Item key={action.id} action={action} onPick={onPick} />
      ),
    );
}

export default function MenuView({
  title,
  actions,
  onPressAction,
  children,
  testID,
}: {
  title?: string;
  actions: MenuAction[];
  onPressAction?: (event: MenuPressEvent) => void;
  children: ReactNode;
  shouldOpenOnLongPress?: boolean;
  testID?: string;
}) {
  const pick = useCallback(
    (id: string) => onPressAction?.({ nativeEvent: { event: id } }),
    [onPressAction],
  );
  return (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger accessibilityRole="button" accessibilityHint={title} testID={testID}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent sheetTitle={title} align="end">
        <Actions actions={actions} onPick={pick} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
