// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform, type View } from "react-native";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useDismissKeyboardOnOpen } from "@/components/ui/keyboard-dismiss";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  closeSubPage,
  goBack as goBackPath,
  MENU_ROOT_PATH,
  openSubPage,
  pruneMissingPages,
  type MenuPath,
} from "./menu-navigation";
import type { Rect } from "../anchor";
import { useDismissibleOverlay } from "../overlay-dismissal";

/**
 * How a menu draws itself once it is open.
 *
 * `popover` anchors a floating surface to the trigger and opens submenus as flyouts beside it.
 * `sheet` presents from the bottom edge and opens submenus by replacing the page in place.
 * The choice is made from form factor, not platform, so a tablet in a narrow split view sheets
 * the same way a phone does.
 */
export type MenuPresentation = "popover" | "sheet" | "inline";

/** What a menu does on a compact screen. Wide screens are always a popover. */
export type MenuCompactMode = "popover" | "sheet";

export interface MenuContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Runs an item's action, closing the menu first when the item asks for it. */
  selectItem: (onSelect: (() => void) | undefined, closeOnSelect: boolean) => void;
  /** Called by the retained native presenter after dismissal has completed. */
  onSurfaceDismiss: () => void;
  triggerRef: React.RefObject<View | null>;
  /** Point anchor for menus opened from a gesture rather than a trigger box. */
  anchorRect: Rect | null;
  setAnchorRect: (rect: Rect | null) => void;
  presentation: MenuPresentation;
  path: MenuPath;
  openSub: (sub: { id: string; depth: number }) => void;
  closeSub: (depth: number) => void;
  /** Pops the open page. False at the root, where Back is the surface's to answer. */
  goBack: () => boolean;
  /** Closes any open page that no longer has a definition, falling back to its parent. */
  prunePages: (hasPage: (id: string) => boolean) => void;
}

const MenuContext = createContext<MenuContextValue | null>(null);

export const MenuContextProvider = MenuContext.Provider;

/** The menu this component sits in, if any: for a host that wraps a menu row in a root of its own. */
export function useEnclosingMenu(): MenuContextValue | null {
  return useContext(MenuContext);
}

export function useMenuContext(componentName: string): MenuContextValue {
  const ctx = useContext(MenuContext);
  if (!ctx) {
    throw new Error(`${componentName} must be used within a menu root`);
  }
  return ctx;
}

/**
 * How many submenu pages sit above the component reading it. A trigger on the root page is
 * depth 0. Each open submenu re-provides this one higher, which is what lets a submenu trigger
 * know whether it should nest below the current page or replace a sibling branch.
 */
const MenuDepthContext = createContext(0);

export const MenuDepthProvider = MenuDepthContext.Provider;

export function useMenuDepth(): number {
  return useContext(MenuDepthContext);
}

function useControllableOpenState({
  open,
  defaultOpen,
  onOpenChange,
}: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}): [boolean, (next: boolean) => void] {
  const [internalOpen, setInternalOpen] = useState(Boolean(defaultOpen));
  const isControlled = typeof open === "boolean";
  const value = isControlled ? open : internalOpen;
  const setValue = useCallback(
    (next: boolean) => {
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );
  return [value, setValue];
}

/**
 * Everything one menu knows about itself. Both menu shapes build on this; they differ only in
 * what opens them, which is why the trigger is the wrapper's job and nothing here.
 */
export function useMenuState({
  open,
  defaultOpen,
  onOpenChange,
  compactMode = "popover",
  inlinePages = false,
}: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  compactMode?: MenuCompactMode;
  inlinePages?: boolean;
}): MenuContextValue {
  const triggerRef = useRef<View>(null);
  const [anchorRect, setAnchorRect] = useState<Rect | null>(null);
  const [path, setPath] = useState<MenuPath>(MENU_ROOT_PATH);
  const isCompact = useIsCompactFormFactor();
  let presentation: MenuPresentation = "popover";
  if (isCompact && compactMode === "sheet") presentation = "sheet";
  else if (inlinePages) presentation = "inline";

  const [isOpen, setIsOpenState] = useControllableOpenState({ open, defaultOpen, onOpenChange });
  const active = useRetainedPanelActive();
  const [isDismissing, setIsDismissing] = useState(false);
  const owner = useRef({ mounted: false, active, open: isOpen });
  const pendingAction = useRef<(() => void) | null>(null);
  const dismissing = useRef(false);
  const visible = active && isOpen && !isDismissing;
  useDismissKeyboardOnOpen(visible);

  useLayoutEffect(() => {
    owner.current = { mounted: true, active, open: isOpen };
    if (!active) {
      pendingAction.current = null;
      if (isOpen) setIsOpenState(false);
    }
  }, [active, isOpen, setIsOpenState]);

  useLayoutEffect(
    () => () => {
      owner.current.mounted = false;
      pendingAction.current = null;
    },
    [],
  );
  useDismissibleOverlay(isOpen, () => setOpen(false));

  // A menu always reopens on its root page, against a freshly measured anchor. Keeping either
  // would reopen the surface three levels deep, or at the coordinates of the last right click.
  const setOpen = useCallback(
    (next: boolean) => {
      // Reopening cancels the old selection. Keep the presenter closed until its
      // outstanding dismissal finishes before showing the newly requested menu.
      if (next || !dismissing.current) pendingAction.current = null;
      if (!next) {
        setPath(MENU_ROOT_PATH);
        setAnchorRect(null);
      }
      setIsOpenState(next);
    },
    [setIsOpenState],
  );

  const onSurfaceDismiss = useCallback(() => {
    const action = pendingAction.current;
    pendingAction.current = null;
    dismissing.current = false;
    if (!owner.current.mounted) return;
    setIsDismissing(false);
    if (owner.current.active && !owner.current.open) action?.();
  }, []);

  const selectItem = useCallback(
    (onSelect: (() => void) | undefined, closeOnSelect: boolean) => {
      console.log(
        `MODALDBG selectItem mounted=${owner.current.mounted} active=${owner.current.active} open=${owner.current.open} dismissing=${dismissing.current}`,
      );
      if (
        !owner.current.mounted ||
        !owner.current.active ||
        !owner.current.open ||
        dismissing.current
      )
        return;
      if (!closeOnSelect) {
        onSelect?.();
        return;
      }

      setOpen(false);
      if (!onSelect) return;

      if (Platform.OS === "ios") {
        dismissing.current = true;
        pendingAction.current = onSelect;
        setIsDismissing(true);
        return;
      }

      onSelect();
    },
    [setOpen],
  );

  const openSub = useCallback((sub: { id: string; depth: number }) => {
    setPath((current) => openSubPage(current, sub));
  }, []);

  const closeSub = useCallback((depth: number) => {
    setPath((current) => closeSubPage(current, depth));
  }, []);

  const goBack = useCallback(() => {
    if (path.length === 0) return false;
    setPath((current) => goBackPath(current));
    return true;
  }, [path.length]);

  const prunePages = useCallback((hasPage: (id: string) => boolean) => {
    setPath((current) => pruneMissingPages(current, hasPage));
  }, []);

  return useMemo(
    () => ({
      open: visible,
      setOpen,
      selectItem,
      onSurfaceDismiss,
      triggerRef,
      anchorRect,
      setAnchorRect,
      presentation,
      path,
      openSub,
      closeSub,
      goBack,
      prunePages,
    }),
    [
      visible,
      setOpen,
      selectItem,
      onSurfaceDismiss,
      anchorRect,
      presentation,
      path,
      openSub,
      closeSub,
      goBack,
      prunePages,
    ],
  );
}
