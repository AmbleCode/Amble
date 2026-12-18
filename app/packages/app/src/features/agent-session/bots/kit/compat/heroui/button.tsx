import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import { Button as AppButton } from "@/components/ui/button";
import { pressedByPerson } from "../../../seams/person";
import { classStyleOf } from "../class-style";
import { translateChildren, translateLabel, useBotsLocale } from "../../strings";

type Variant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "outline"
  | "ghost"
  | "danger"
  | "danger-soft";

const VARIANT = {
  primary: "default",
  secondary: "secondary",
  tertiary: "secondary",
  outline: "outline",
  ghost: "ghost",
  danger: "destructive",
  "danger-soft": "destructive",
} as const satisfies Record<Variant, string>;

const CLOSED = { expanded: false };
const OPEN = { expanded: true };
function expandedState(expanded: boolean | undefined) {
  if (expanded === undefined) return undefined;
  return expanded ? OPEN : CLOSED;
}

const CHOSEN = { selected: true };
const NOT_CHOSEN = { selected: false };
function chosenState(selected: boolean) {
  return selected ? CHOSEN : NOT_CHOSEN;
}

/** A button's words, when a button holds more than words. */
function Label({ children }: { children: ReactNode; className?: string }) {
  return children;
}

/** The button's words and the first glyph beside them, from what it holds. */
function parts(children: ReactNode): { label: ReactNode; leading: ReactElement | null } {
  const words: ReactNode[] = [];
  let leading: ReactElement | null = null;
  Children.forEach(children, (child) => {
    if (typeof child === "string" || typeof child === "number") words.push(child);
    else if (isValidElement<{ children?: ReactNode }>(child) && child.type === Label) {
      words.push(child.props.children);
    } else if (isValidElement(child) && !leading) leading = child;
  });
  return { label: words.length ? words : null, leading };
}

/**
 * A button as the component library describes it, drawn by the app's `<Button>`: its variants
 * map onto Amble's, `isDisabled` disables it and the first glyph it holds leads its label.
 */
function ButtonRoot({
  variant = "primary",
  size = "md",
  isDisabled,
  onPress,
  className,
  children,
  accessibilityLabel,
  expanded,
  selected,
  testID,
}: {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  isDisabled?: boolean;
  isIconOnly?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  className?: string;
  children?: ReactNode;
  accessibilityLabel?: string;
  /** For a button that opens or closes something: whether it is open now. */
  expanded?: boolean;
  /** For one choice out of several: whether it is the chosen one. */
  selected?: boolean;
  testID?: string;
}) {
  const locale = useBotsLocale();
  const { label, leading } = parts(children);
  return (
    <AppButton
      variant={VARIANT[variant]}
      size={size === "sm" ? "sm" : "md"}
      disabled={isDisabled}
      onPress={pressedByPerson(onPress)}
      leftIcon={leading}
      accessibilityLabel={translateLabel(accessibilityLabel, locale)}
      style={classStyleOf(className)}
      accessibilityState={selected === undefined ? expandedState(expanded) : chosenState(selected)}
      testID={testID}
    >
      {translateChildren(label, locale)}
    </AppButton>
  );
}

export const Button = Object.assign(ButtonRoot, { Label });
