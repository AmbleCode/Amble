import { useMemo } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AssistantMarkdownLink } from "./link";
import type { PlainTextLinkSegment } from "./plain-text-links";
import { splitPromptLinkSegments } from "./prompt-links";
import { useAssistantFileLinkResolverContext } from "./provider";

interface LinkifiedTextProps {
  text: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

/** Keeps prompt text inline while giving its links the standard chat actions. */
export function LinkifiedText({ text, style, testID }: LinkifiedTextProps) {
  const { configRef } = useAssistantFileLinkResolverContext();
  const workspaceRoot = configRef.current.workspaceRoot;
  const segments = useMemo(
    () => splitPromptLinkSegments(text, { workspaceRoot }),
    [text, workspaceRoot],
  );
  // Without an explicit colour a bare Text falls back to black on dark surfaces.
  const textStyle = useMemo(() => [styles.text, style], [style]);
  const children = useMemo(() => {
    const occurrences = new Map<string, number>();
    return segments.map((segment) => {
      if (segment.kind === "text") return segment.text;
      const base = `${segment.href}:${segment.text}`;
      const occurrence = occurrences.get(base) ?? 0;
      occurrences.set(base, occurrence + 1);
      return <PromptLink key={`${base}:${occurrence}`} segment={segment} />;
    });
  }, [segments]);

  return (
    <Text testID={testID} style={textStyle}>
      {children}
    </Text>
  );
}

function PromptLink({ segment }: { segment: Extract<PlainTextLinkSegment, { kind: "link" }> }) {
  const source = useMemo(
    () => ({ href: segment.href, text: segment.text }),
    [segment.href, segment.text],
  );
  return (
    <AssistantMarkdownLink source={source} style={styles.link} inlineText>
      {segment.text}
    </AssistantMarkdownLink>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: {
    color: theme.colors.foreground,
  },
  link: {
    color: theme.colors.accent,
    textDecorationLine: "underline",
  },
}));
