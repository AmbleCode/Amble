import { Text as NativeText, type TextProps } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { classStyleOf } from "../compat/class-style";
import { translateChildren, useBotsLocale } from "../strings";
import { botsColor } from "../tokens";

/**
 * - `title`: a screen's own heading.
 * - `heading`: a section, or a name at the top of a page.
 * - `body`: what a person reads in a row or a card.
 * - `label`: a control's or a row's name.
 * - `caption`: a time, a count, a Bot's name over a line.
 */
export type TextVariantName = "title" | "heading" | "body" | "label" | "caption";
export type TextTone = "default" | "muted" | "danger" | "success" | "warning";
export interface TextVariant {
  variant?: TextVariantName;
  tone?: TextTone;
  /** The class names a shared screen gives it, drawn through the class table. */
  className?: string;
}

/**
 * Text on the app's type scale (`DESIGN.md` §3 Type): interface text is `fontSize.base`, captions
 * `fontSize.sm`; names of surfaces and groups are medium, everything inside them normal.
 */
export function Text({
  variant = "body",
  tone = "default",
  className,
  style,
  children,
  ...props
}: TextProps & TextVariant) {
  const locale = useBotsLocale();
  return (
    <NativeText
      accessibilityRole={variant === "title" || variant === "heading" ? "header" : undefined}
      {...props}
      style={[
        styles.base,
        styles[variant],
        tone === "default" ? null : styles[tone],
        classStyleOf(className),
        style,
      ]}
    >
      {translateChildren(children, locale)}
    </NativeText>
  );
}

const styles = StyleSheet.create((theme) => ({
  base: {
    color: botsColor(theme, "foreground"),
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  title: { fontSize: theme.fontSize["2xl"], fontWeight: theme.fontWeight.medium },
  heading: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.medium },
  body: { fontSize: theme.fontSize.base },
  label: { fontSize: theme.fontSize.base, fontWeight: theme.fontWeight.medium },
  caption: { fontSize: theme.fontSize.sm },
  muted: { color: botsColor(theme, "muted-foreground") },
  danger: { color: botsColor(theme, "destructive") },
  success: { color: botsColor(theme, "success") },
  warning: { color: botsColor(theme, "warning") },
}));
