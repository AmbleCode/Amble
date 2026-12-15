// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Text } from "react-native";
import {
  forwardRef,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import type {
  CodeBlockRendererProps,
  LinkRendererProps,
  MarkdownRenderers,
} from "react-native-enriched-markdown";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AssistantFileLinkMenu } from "@/assistant-file-links";
import { MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE } from "@/assistant-selection-copy/markup";
import { useStableEvent } from "@/hooks/use-stable-event";
import { getIsElectron } from "@/constants/platform";
import { isHttpUrl } from "@/utils/http-url";
import { isSafeMarkdownLink } from "./link-safety";
import { useForgeShorthand } from "@/git/forge-shorthand";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { HighlightedCodeBlock } from "@/components/highlighted-code-block";
import type { Theme } from "@/styles/theme";
import { useOpenLinkMenu } from "./link-menu";
import { MermaidFence } from "./fence/mermaid";
import { isRecognizedLink, markdownLinkSource } from "./source";
import { PENDING_MARKDOWN_LINK } from "./streaming";
import { MarkdownStreamingContext } from "./streaming-context";
import {
  MarkdownMathContext,
  MATH_FENCE_LANGUAGE,
  MATH_LINK_SCHEME,
  MathFormula,
  type MarkdownMath,
} from "./math";
import { WebBlockquote } from "./quote-block.web";

const ThemedCodeBlock = withUnistyles(HighlightedCodeBlock);
const codeStyle = (theme: Theme) => ({
  inheritedStyles: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  textStyle: { backgroundColor: theme.colors.surface2, padding: 12, borderRadius: 8 },
});
/** The formula a placeholder stands for, or nothing for an ordinary link or code block. */
function placeholderFormula(math: MarkdownMath, index: string) {
  return /^\d+$/.test(index) ? math.formulas[Number(index)] : undefined;
}

// A formula on its own lines has no paragraph around it to take its size and colour from.
const mathBlockStyle = (compact: boolean, muted: boolean) => (theme: Theme) => ({
  textStyle: {
    fontSize: compact ? theme.fontSize.base : theme.fontSize.content,
    color: muted ? theme.colors.foregroundMuted : theme.colors.foreground,
  },
});
// Not named `style`: the theming wrapper keeps that prop for itself and will not map it.
const ThemedMathBlock = withUnistyles(function MathBlockText({
  textStyle,
  children,
}: {
  textStyle?: CSSProperties;
  children: ReactNode;
}) {
  return <div style={textStyle}>{children}</div>;
});

function WebCodeBlock({ code, language }: CodeBlockRendererProps) {
  const math = useContext(MarkdownMathContext);
  if (language?.toLowerCase() === "mermaid") return <MermaidFence code={code} />;
  const formula =
    language === MATH_FENCE_LANGUAGE ? placeholderFormula(math, code.trim()) : undefined;
  if (formula) {
    return (
      <ThemedMathBlock uniProps={mathBlockStyle(math.compact, math.muted)}>
        <MathFormula {...formula} block />
      </ThemedMathBlock>
    );
  }
  return <ThemedCodeBlock code={code} language={language} uniProps={codeStyle} />;
}

// The library styles links inline, so a stylesheet :hover rule cannot underline them.
const LINK_HOVER_STYLE = { textDecoration: "underline" } as const;

function PendingWebLink({
  anchorProps,
  children,
}: Pick<LinkRendererProps, "anchorProps" | "children">) {
  const style = useMemo(
    () => ({ ...anchorProps.style, overflowWrap: "anywhere" as const }),
    [anchorProps.style],
  );
  return <span style={style}>{children}</span>;
}

function WebLink(props: LinkRendererProps) {
  const streaming = useContext(MarkdownStreamingContext);
  const math = useContext(MarkdownMathContext);
  const formula = props.link.url.startsWith(MATH_LINK_SCHEME)
    ? placeholderFormula(math, props.link.url.slice(MATH_LINK_SCHEME.length))
    : undefined;
  if (formula) return <MathFormula {...formula} block={false} />;
  if (streaming && props.link.url === PENDING_MARKDOWN_LINK) {
    return <PendingWebLink anchorProps={props.anchorProps}>{props.children}</PendingWebLink>;
  }
  return <InteractiveWebLink {...props} />;
}

function InteractiveWebLink({ link, anchorProps, children }: LinkRendererProps) {
  const forgeShorthand = useForgeShorthand();
  // A forge reference like `#12` carries its web URL so hover, copy and new-tab opens work.
  const forgeUrl = link.sourceType === "text" ? forgeShorthand?.resolve(link.url) : null;
  const [hovered, setHovered] = useState(false);
  const handleMouseEnter = useCallback(() => setHovered(true), []);
  const handleMouseLeave = useCallback(() => setHovered(false), []);
  const anchorStyle = useMemo(
    () => ({
      ...anchorProps.style,
      overflowWrap: "anywhere" as const,
      ...(hovered ? LINK_HOVER_STYLE : null),
    }),
    [anchorProps.style, hovered],
  );
  const onClick = useStableEvent((event: MouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    anchorProps.onClick?.(event);
  });
  const onAuxClick = useStableEvent((event: MouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    // A middle-click on a web address is the browser's own to handle. The desktop app allows
    // no new window, so there it opens the way a click does. Every other link stays put.
    if (event.button === 1 && isHttpUrl(forgeUrl ?? anchorProps.href ?? "")) {
      if (getIsElectron()) {
        event.preventDefault();
        anchorProps.onClick?.(event);
      }
      return;
    }
    event.preventDefault();
  });
  // Selection copy pastes a link the app recognized as the text the reply showed.
  const recognized = isRecognizedLink(link);
  const copyAnchorProps = useMemo(
    () =>
      recognized
        ? { ...anchorProps, [MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE]: "true" }
        : anchorProps,
    [anchorProps, recognized],
  );
  const openLinkMenu = useOpenLinkMenu();
  const handleContextMenu = useStableEvent((event: MouseEvent) => {
    const point = { x: event.pageX, y: event.pageY };
    if (!openLinkMenu?.({ url: link.url, sourceType: link.sourceType }, point)) return;
    event.preventDefault();
    event.stopPropagation();
  });
  // Executable URL schemes render as plain text, never as an anchor. This stays after every
  // hook above so the hook order does not depend on the link.
  if (!isSafeMarkdownLink(link.url)) return children;
  const anchor = (
    <a
      {...copyAnchorProps}
      href={forgeUrl ?? anchorProps.href}
      style={anchorStyle}
      onClick={onClick}
      onAuxClick={onAuxClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={handleContextMenu}
    >
      {children}
    </a>
  );
  const source = forgeUrl
    ? markdownLinkSource(forgeUrl)
    : markdownLinkSource(link.url, link.sourceType);
  return (
    <AssistantFileLinkMenu source={source}>
      {({ tooltipPath, onHoverIn, onContextMenu }) => (
        <Tooltip delayDuration={400}>
          <TooltipTrigger asChild onHoverIn={onHoverIn}>
            <InlineLinkTrigger onContextMenu={onContextMenu}>{anchor}</InlineLinkTrigger>
          </TooltipTrigger>
          {forgeUrl || tooltipPath ? (
            <TooltipContent side="top" align="start" maxWidth={520}>
              <Text selectable={false} style={styles.tooltipPath}>
                {forgeUrl ?? tooltipPath}
              </Text>
            </TooltipContent>
          ) : null}
        </Tooltip>
      )}
    </AssistantFileLinkMenu>
  );
}
// TooltipTrigger also supplies native Pressable handlers; forward only DOM events.
// A View renders a div, which is invalid inside the library's prose paragraphs.
const InlineLinkTrigger = forwardRef<HTMLSpanElement, ComponentProps<"span">>(
  function InlineLinkTrigger(
    { children, onMouseEnter, onMouseLeave, onFocus, onBlur, onContextMenu },
    ref,
  ) {
    return (
      <span
        ref={ref}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onFocus={onFocus}
        onBlur={onBlur}
        onContextMenu={onContextMenu}
      >
        {children}
      </span>
    );
  },
);
const styles = StyleSheet.create((theme) => ({
  tooltipPath: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
  },
}));

export const WEB_RENDERERS: MarkdownRenderers = {
  codeBlock: WebCodeBlock,
  link: WebLink,
  blockquote: WebBlockquote,
};
