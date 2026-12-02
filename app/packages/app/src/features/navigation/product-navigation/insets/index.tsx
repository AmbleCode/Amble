import { createContext, useContext, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const NavigationOwnsBottomInset = createContext(false);

export function MobileNavigationInsetScope({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <NavigationOwnsBottomInset.Provider value={enabled}>
      {children}
    </NavigationOwnsBottomInset.Provider>
  );
}

/**
 * The retained navigation dock owns the bottom inset while it is on screen. It steps aside for
 * the composer keyboard, whose own translation already clears the home indicator.
 */
export function useComposerBottomInset() {
  const navigation = useContext(NavigationOwnsBottomInset);
  const insets = useSafeAreaInsets();
  return navigation ? 0 : insets.bottom;
}
