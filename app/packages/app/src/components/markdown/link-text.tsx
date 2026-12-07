// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useStableEvent } from "@/hooks/use-stable-event";
import { markdownLinkTextStyle } from "./link-children";
import { isWeb } from "@/constants/platform";

const anchorChildStyle: CSSProperties = { display: "contents" };

interface MarkdownLinkTextProps {
  style: StyleProp<TextStyle>;
  dataSet?: Record<string, string>;
  onPress(): void;
  onHoverIn?(): void;
  /** The surrounding web anchor owns activation and keyboard focus. */
  anchorChild?: boolean;
  children?: ReactNode;
}

export function MarkdownLinkText({
  style,
  dataSet,
  onPress,
  onHoverIn,
  anchorChild = false,
  children,
}: MarkdownLinkTextProps) {
  const [hovered, setHovered] = useState(false);
  const handleHoverIn = useStableEvent(() => {
    setHovered(true);
    onHoverIn?.();
  });
  const handleHoverOut = useStableEvent(() => setHovered(false));
  const textStyle = useMemo(() => markdownLinkTextStyle(style, hovered), [hovered, style]);

  if (anchorChild && isWeb) {
    return (
      <span style={anchorChildStyle} onMouseEnter={handleHoverIn} onMouseLeave={handleHoverOut}>
        <Text dataSet={dataSet} style={textStyle}>
          {children}
        </Text>
      </span>
    );
  }

  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
    >
      <Text dataSet={dataSet} style={textStyle}>
        {children}
      </Text>
    </Pressable>
  );
}
