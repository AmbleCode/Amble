import { createContext, type ComponentProps, type ReactNode } from "react";
import { useWindowDimensions } from "react-native";
import { SPACING } from "@/styles/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const VoiceMenuContext = createContext(false);

export function VoiceControlsMenu({
  label,
  icon,
  style,
  children,
}: {
  label: string;
  icon: ReactNode;
  style: ComponentProps<typeof DropdownMenuTrigger>["style"];
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const menuWidth = Math.min(320, width - SPACING[4] * 2);
  return (
    <DropdownMenu compactMode="popover">
      <DropdownMenuTrigger
        style={style}
        accessibilityLabel={label}
        testID="message-input-voice-options"
      >
        {icon}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" width={menuWidth}>
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <VoiceMenuContext.Provider value={true}>{children}</VoiceMenuContext.Provider>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
