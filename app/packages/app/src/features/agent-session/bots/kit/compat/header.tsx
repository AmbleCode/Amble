// The shared screens' header helpers, on the frame's header (`expo-router/screen.tsx`). A screen's
// buttons become header buttons with their kit icon; the platform header styling they set
// natively has no counterpart here, so it is empty.
import type { KitIcon } from "../components/icon";
import { Text } from "../components/text";
import type { HeaderItem, ScreenOptions } from "./expo-router/screen";

const HEADER_OPTIONS: ScreenOptions = {};

/** Every stack's header options: the frame's header already draws in Amble's colors. */
export function useHeaderOptions(): ScreenOptions {
  return HEADER_OPTIONS;
}

/** A button in a header: its name for a screen reader, and its glyph. */
export interface HeaderAction {
  label: string;
  /** The platform symbol a native header would draw; the kit icon is drawn instead. */
  sf: string;
  icon: KitIcon;
  onPress: () => void;
}

/** Buttons at the end of a header. */
export function headerActions(actions: HeaderAction[]) {
  return {
    unstable_headerRightItems: (): HeaderItem[] =>
      actions.map((action) => ({
        type: "button",
        label: action.label,
        icon: action.icon,
        onPress: action.onPress,
      })),
  };
}

/** A tab's own screen: its title, and its buttons at the end of the header. */
export function tabRoot(title: string, actions: HeaderAction[] = []) {
  return { title, ...headerActions(actions) };
}

/** A tab's title as a heading, for a list drawn as a column beside a conversation. */
export function TabHeading({ title }: { title: string; inBar?: boolean }) {
  return (
    <Text variant="title" numberOfLines={1}>
      {title}
    </Text>
  );
}

/** A sheet's header: no way back in it. */
export const NO_HEADER_LEFT = {
  headerLeft: () => null,
  unstable_headerLeftItems: (): HeaderItem[] => [],
} as const;
