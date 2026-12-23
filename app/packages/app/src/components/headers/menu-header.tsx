// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ReactNode } from "react";
import { StyleSheet } from "react-native-unistyles";
import { ScreenHeader } from "./screen-header";
import { ScreenTitle } from "./screen-title";
import { CompactHeader } from "./compact-header";
import { SidebarMenuToggle } from "./sidebar-menu-toggle";
import { useIsCompactFormFactor } from "@/constants/layout";

interface MenuHeaderProps {
  title?: string;
  /** A title shown only in the compact header, where nothing else names the screen. */
  compactTitle?: string;
  rightContent?: ReactNode;
  borderless?: boolean;
  testID?: string;
}

export function MenuHeader({
  title,
  compactTitle,
  rightContent,
  borderless,
  testID,
}: MenuHeaderProps) {
  const isCompact = useIsCompactFormFactor();
  if (isCompact) {
    return (
      <CompactHeader
        navigation="menu"
        title={title ?? compactTitle}
        actions={rightContent}
        testID={testID}
      />
    );
  }
  return (
    <ScreenHeader
      left={
        <>
          <SidebarMenuToggle />
          {title && <ScreenTitle>{title}</ScreenTitle>}
        </>
      }
      right={rightContent}
      leftStyle={styles.left}
      borderless={borderless}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  left: {
    gap: theme.spacing[2],
  },
}));
