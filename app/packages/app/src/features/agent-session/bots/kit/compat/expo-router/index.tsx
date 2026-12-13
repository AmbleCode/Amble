// `expo-router` as shared Bots screens import it, over the shared navigation stack
// (`navigation.ts`) and `/dots` links (`locations.ts`). Layout stacks draw nothing: the new Bots
// frame decides where a screen shows.
import { useEffect, type ReactNode } from "react";
import { useSharedNavigation, router } from "./navigation";
import { useScreenState, type ScreenOptions } from "./screen";
import type { Href, SharedLocation } from "./locations";

export { router, sharedNavigation, useSharedNavigation } from "./navigation";
export {
  locationOfHref,
  readSharedLocation,
  sharedLocationHref,
  SHARED_VIEWS,
  viewOfPath,
  type Href,
  type SharedLocation,
  type SharedView,
} from "./locations";
export {
  screenPresentation,
  SharedScreen,
  SharedScreenHeader,
  type HeaderItem,
  type ScreenOptions,
} from "./screen";

function useCurrentLocation(): SharedLocation {
  const screen = useScreenState();
  const { stack } = useSharedNavigation();
  return screen?.location ?? stack.at(-1)!;
}

export function useRouter() {
  return router;
}

/** The parameters of the screen this is called in. */
export function useLocalSearchParams<
  Params extends Record<string, string | undefined> = Record<string, string | undefined>,
>(): Params {
  return useCurrentLocation().params as Params;
}

/** The parameters of the screen on top of the stack. */
export function useGlobalSearchParams<
  Params extends Record<string, string | undefined> = Record<string, string | undefined>,
>(): Params {
  const { stack } = useSharedNavigation();
  return stack.at(-1)!.params as Params;
}

export function usePathname(): string {
  return `/${useCurrentLocation().view}`;
}

/** Whether the screen this is called in is the one the person is looking at. */
export function useIsFocused(): boolean {
  return useScreenState()?.focused ?? true;
}

/** Runs `effect` while the screen is focused, and its cleanup when it is not. */
export function useFocusEffect(effect: () => void | (() => void)) {
  const focused = useIsFocused();
  useEffect(() => (focused ? effect() : undefined), [effect, focused]);
}

/** Goes to `href` in place of the screen that renders it. */
export function Redirect({ href }: { href: Href }) {
  useEffect(() => {
    router.replace(href);
  }, [href]);
  return null;
}

function ScreenOptionsReporter({ options }: { options?: ScreenOptions }) {
  const screen = useScreenState();
  const setOptions = screen?.setOptions;
  useEffect(() => {
    if (setOptions && options) setOptions(options);
  }, [options, setOptions]);
  return null;
}

function StackScreen({ options }: { name?: string; options?: ScreenOptions }) {
  return <ScreenOptionsReporter options={options} />;
}

/**
 * A stack. In a layout it only lists its screens, which the frame shows; in a screen,
 * `Stack.Screen options` sets that screen's header.
 */
function StackRoot(_props: { children?: ReactNode; screenOptions?: ScreenOptions }) {
  return null;
}

export const Stack = Object.assign(StackRoot, { Screen: StackScreen });
